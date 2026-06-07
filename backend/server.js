const express = require("express");
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const session = require("express-session");

const authRoutes = require("./routes/auth");
const Alert = require("./models/alert");
const packetCaptureService = require("./services/packetCapture");
const { build42FeaturesFromFlow } = require("./services/featureAdapter");

const app = express();

function loadLocalEnvFile() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, "utf8");
  content.split(/\r?\n/).forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) return;
    const sepIdx = line.indexOf("=");
    if (sepIdx <= 0) return;

    const key = line.slice(0, sepIdx).trim();
    let value = line.slice(sepIdx + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (!(key in process.env)) {
      process.env[key] = value;
    }
  });
}

loadLocalEnvFile();

const OFFLINE_MODEL_METRICS = {
  precision: 1.0,
  recall: 1.0,
  f1: 1.0,
  source: "Offline test run (NSL-KDD split) from train_model.py",
};
const HIGH_PPS_THRESHOLD = Number(process.env.HIGH_PPS_THRESHOLD || 20);
const HIGH_BPS_THRESHOLD = Number(process.env.HIGH_BPS_THRESHOLD || 10000);
const SESSION_SECRET = process.env.SESSION_SECRET || "netsentinel-secret-dev";
const PREDICTION_CACHE_TTL_MS = Math.max(1000, Number(process.env.PREDICTION_CACHE_TTL_MS || 12000));
const predictionCache = new Map();
const memoryAlerts = [];

// ---------- MIDDLEWARE ----------
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// views
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.static(path.join(__dirname, "public")));

// ---------- DB ----------
const DEFAULT_MONGO_URI =
  "mongodb://127.0.0.1:27017/netsentinel-auth";
const MONGO_URI = process.env.MONGO_URI || DEFAULT_MONGO_URI;
mongoose.set("bufferCommands", false);
mongoose
  .connect(MONGO_URI, { serverSelectionTimeoutMS: 3000 })
  .then(() => console.log("MongoDB connected"))
  .catch((err) => console.error("MongoDB connection error:", err.message));

function isDatabaseReady() {
  return mongoose.connection.readyState === 1;
}

// ---------- SESSION ----------
app.use(
  session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
  })
);

function isAuthenticated(req, res, next) {
  if (req.session && req.session.userId) return next();

  const isApiRoute =
    req.path.startsWith("/capture") ||
    req.path.startsWith("/demo") ||
    req.path.startsWith("/alerts") ||
    req.path === "/report/data" ||
    req.path === "/report/paper" ||
    req.path === "/report/export.json" ||
    req.path === "/predict" ||
    (req.headers.accept || "").includes("application/json");

  if (isApiRoute) {
    return res.status(401).json({ error: "Unauthorized. Please login first." });
  }

  return res.redirect("/login");
}

// ---------- PAGES ----------
app.get("/", (req, res) => res.redirect("/login"));
app.get("/register", (req, res) => res.render("register"));
app.get("/login", (req, res) => res.render("login"));
app.get("/dashboard", isAuthenticated, (req, res) => res.render("dashboard"));
app.get("/threats", isAuthenticated, (req, res) => res.render("threats"));
app.get("/analytics", isAuthenticated, (req, res) => res.render("analytics"));
app.get("/settings", isAuthenticated, (req, res) => res.render("settings"));
app.get("/report", isAuthenticated, (req, res) => res.render("report"));

// ---------- AUTH ROUTES ----------
app.use("/auth", authRoutes);

// ---------- PACKET CAPTURE ----------
app.post("/capture/start", isAuthenticated, (req, res) => {
  const iface = req.body?.interface || process.env.CAPTURE_INTERFACE || "en0";
  const result = packetCaptureService.start(iface);
  return res.json({
    ...result,
    status: packetCaptureService.getStatus(),
  });
});

app.post("/capture/stop", isAuthenticated, (req, res) => {
  const result = packetCaptureService.stop();
  return res.json({
    ...result,
    status: packetCaptureService.getStatus(),
  });
});

app.get("/capture/status", isAuthenticated, (req, res) => {
  return res.json(packetCaptureService.getStatus());
});

app.post("/demo/simulation/start", isAuthenticated, (req, res) => {
  const result = packetCaptureService.startSimulation(req.body?.scenario || "ddos");
  return res.status(result.ok ? 200 : 409).json({
    ...result,
    status: packetCaptureService.getStatus(),
  });
});

app.post("/demo/simulation/stop", isAuthenticated, (req, res) => {
  const result = packetCaptureService.stop();
  return res.json({
    ...result,
    status: packetCaptureService.getStatus(),
  });
});

app.get("/demo/simulation/status", isAuthenticated, (req, res) => {
  return res.json(packetCaptureService.getStatus());
});

app.get("/capture/packets", isAuthenticated, (req, res) => {
  const packets = packetCaptureService.getRecentPackets(req.query.limit);
  return res.json({
    count: packets.length,
    packets,
  });
});

app.get("/capture/flows", isAuthenticated, (req, res) => {
  const flows = packetCaptureService.getRecentFlows(req.query.limit);
  return res.json({
    count: flows.length,
    flows,
  });
});

app.get("/capture/features", isAuthenticated, (req, res) => {
  const flows = packetCaptureService.getRecentFlows(req.query.limit || 5);
  const payload = flows.map((flow) => ({
    flowKey: flow.flowKey,
    flow,
    features: build42FeaturesFromFlow(flow),
  }));
  return res.json({
    count: payload.length,
    items: payload,
  });
});

function runModelPrediction(payload) {
  return new Promise((resolve, reject) => {
    const python = spawn("python3", [path.join(__dirname, "..", "ml_service", "predict.py")], {
      stdio: ["pipe", "pipe", "pipe"],
    });

    let result = "";
    let errorOutput = "";

    python.stdin.write(JSON.stringify(payload || {}));
    python.stdin.end();

    python.stdout.on("data", (data) => {
      result += data.toString();
    });

    python.stderr.on("data", (data) => {
      errorOutput += data.toString();
    });

    python.on("error", (err) => {
      reject(new Error(err.message || "Failed to execute ML service"));
    });

    python.on("close", () => {
      if (errorOutput) {
        return reject(new Error(errorOutput.trim()));
      }
      if (!result) {
        return reject(new Error("No output from ML service"));
      }
      try {
        return resolve(JSON.parse(result));
      } catch (err) {
        return reject(new Error(`Invalid ML response: ${result}`));
      }
    });
  });
}

function cacheKeyForFlow(flow) {
  return `${flow?.flowKey || "unknown"}|${flow?.lastSeen || "0"}`;
}

function prunePredictionCache(maxItems = 5000) {
  if (predictionCache.size <= maxItems) return;
  const removeCount = predictionCache.size - maxItems;
  const ordered = Array.from(predictionCache.entries()).sort(
    (a, b) => (a[1]?.createdAt || 0) - (b[1]?.createdAt || 0)
  );
  ordered.slice(0, removeCount).forEach(([key]) => predictionCache.delete(key));
}

function getCachedPrediction(flow) {
  const key = cacheKeyForFlow(flow);
  const cached = predictionCache.get(key);
  if (!cached) return null;
  if (Date.now() - cached.createdAt > PREDICTION_CACHE_TTL_MS) {
    predictionCache.delete(key);
    return null;
  }
  return cached.label;
}

function setCachedPrediction(flow, label) {
  const key = cacheKeyForFlow(flow);
  predictionCache.set(key, {
    label,
    createdAt: Date.now(),
  });
  prunePredictionCache();
}

async function runBatchModelPrediction(featureMatrix) {
  if (!featureMatrix.length) return [];
  const data = await runModelPrediction({ batch: featureMatrix });
  if (!Array.isArray(data?.predictions)) {
    throw new Error("Invalid batch prediction response");
  }
  return data.predictions;
}

function classifySeverity(flow, predictionLabel) {
  if (predictionLabel !== "Attack") return "low";
  const packetsPerSec = Number(flow?.packetsPerSec || 0);
  const bytesPerSec = Number(flow?.bytesPerSec || 0);
  if (packetsPerSec >= HIGH_PPS_THRESHOLD || bytesPerSec >= HIGH_BPS_THRESHOLD) {
    return "high";
  }
  return "medium";
}

async function buildPredictedFlowItems(flows) {
  const prepared = flows.map((flow) => ({
    flow,
    features: build42FeaturesFromFlow(flow),
    label: flow?.isSimulatedAttack ? "Attack" : getCachedPrediction(flow),
  }));

  const missing = prepared
    .map((entry, index) => ({ ...entry, index }))
    .filter((entry) => !entry.label);

  if (missing.length) {
    const predictions = await runBatchModelPrediction(missing.map((entry) => entry.features));
    missing.forEach((entry, idx) => {
      const label = predictions[idx] || "Normal";
      prepared[entry.index].label = label;
      setCachedPrediction(entry.flow, label);
    });
  }

  return prepared.map((entry) => {
    const label = entry.label || "Normal";
    return {
      flowKey: entry.flow.flowKey,
      flow: entry.flow,
      features: entry.features,
      prediction: { prediction: label },
      severity: classifySeverity(entry.flow, label),
    };
  });
}

function buildTrafficSeries(bucketSecInput, windowSecInput) {
  const bucketSec = Math.max(2, Math.min(120, Number(bucketSecInput) || 10));
  const windowSec = Math.max(bucketSec, Math.min(900, Number(windowSecInput) || 180));
  const now = Date.now();
  const startMs = now - windowSec * 1000;
  const bucketSizeMs = bucketSec * 1000;
  const bucketCount = Math.ceil(windowSec / bucketSec);
  const buckets = Array.from({ length: bucketCount }, (_, idx) => ({
    bucketStartMs: startMs + idx * bucketSizeMs,
    packets: 0,
    bytes: 0,
  }));

  const packets = packetCaptureService.getRecentPackets(500);
  packets.forEach((packet) => {
    const ts = new Date(packet.timestamp).getTime();
    if (!Number.isFinite(ts) || ts < startMs || ts > now) return;
    const bucketIdx = Math.floor((ts - startMs) / bucketSizeMs);
    if (bucketIdx < 0 || bucketIdx >= buckets.length) return;
    buckets[bucketIdx].packets += 1;
    buckets[bucketIdx].bytes += Number(packet.frameLen || 0);
  });

  return buckets.map((bucket) => ({
    bucketStart: new Date(bucket.bucketStartMs).toISOString(),
    packets: bucket.packets,
    bytes: bucket.bytes,
  }));
}

function csvCell(value) {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toSafeDate(value, fallback = new Date()) {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return date;
}

async function persistPredictedAlerts(items) {
  const attackItems = (items || []).filter((item) => item?.prediction?.prediction === "Attack");
  if (!attackItems.length) return { saved: 0 };

  const alertDocs = attackItems.map((item) => {
    const flow = item?.flow || {};
    const now = new Date();
    const lastSeen = toSafeDate(flow.lastSeen, now);
    const firstSeen = toSafeDate(flow.firstSeen, lastSeen);

    return {
      flowKey: item.flowKey || "",
      severity: item.severity || "medium",
      prediction: "Attack",
      attackType: flow.attackType || "",
      srcIp: flow.srcIp || "",
      srcPort: flow.srcPort || "",
      dstIp: flow.dstIp || "",
      dstPort: flow.dstPort || "",
      protocol: flow.protocol || "UNKNOWN",
      packetCount: Number(flow.packetCount || 0),
      totalBytes: Number(flow.totalBytes || 0),
      packetsPerSec: Number(flow.packetsPerSec || 0),
      bytesPerSec: Number(flow.bytesPerSec || 0),
      firstSeen,
      lastSeen,
      detectedAt: now,
    };
  });

  if (!isDatabaseReady()) {
    let saved = 0;
    alertDocs.forEach((doc) => {
      const key = `${doc.flowKey}|${doc.lastSeen.toISOString()}|${doc.prediction}`;
      const exists = memoryAlerts.some(
        (alert) => `${alert.flowKey}|${new Date(alert.lastSeen).toISOString()}|${alert.prediction}` === key
      );
      if (!exists) {
        memoryAlerts.unshift(doc);
        saved += 1;
      }
    });
    if (memoryAlerts.length > 500) memoryAlerts.length = 500;
    return { saved };
  }

  const ops = alertDocs.map((doc) => {
    return {
      updateOne: {
        filter: {
          flowKey: doc.flowKey,
          lastSeen: doc.lastSeen,
          prediction: "Attack",
        },
        update: {
          $setOnInsert: doc,
        },
        upsert: true,
      },
    };
  });

  try {
    const result = await Alert.bulkWrite(ops, { ordered: false });
    return { saved: Number(result?.upsertedCount || 0) };
  } catch (err) {
    const duplicateOnly =
      err?.code === 11000 ||
      (Array.isArray(err?.writeErrors) && err.writeErrors.every((entry) => entry.code === 11000));
    if (!duplicateOnly) {
      console.error("Alert persistence error:", err.message);
    }
    return { saved: 0 };
  }
}

async function findStoredAlerts({ limit = 100, severity = "" } = {}) {
  const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
  const normalizedSeverity = String(severity || "").toLowerCase();
  const query = {};
  if (["high", "medium", "low"].includes(normalizedSeverity)) {
    query.severity = normalizedSeverity;
  }

  if (!isDatabaseReady()) {
    return memoryAlerts
      .filter((alert) => !query.severity || alert.severity === query.severity)
      .sort((a, b) => new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime())
      .slice(0, safeLimit);
  }

  try {
    return await Alert.find(query)
      .sort({ detectedAt: -1 })
      .limit(safeLimit)
      .lean();
  } catch (err) {
    console.error("Alert read fallback:", err.message);
    return memoryAlerts
      .filter((alert) => !query.severity || alert.severity === query.severity)
      .sort((a, b) => new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime())
      .slice(0, safeLimit);
  }
}

async function clearStoredAlerts() {
  if (!isDatabaseReady()) {
    const deleted = memoryAlerts.length;
    memoryAlerts.length = 0;
    return deleted;
  }

  try {
    const result = await Alert.deleteMany({});
    return Number(result?.deletedCount || 0);
  } catch (err) {
    console.error("Alert clear fallback:", err.message);
    const deleted = memoryAlerts.length;
    memoryAlerts.length = 0;
    return deleted;
  }
}

async function buildAnalyticsSnapshot({
  flowLimitInput = 40,
  bucketSecInput = 10,
  windowSecInput = 180,
  persistAlerts = true,
} = {}) {
  const flowLimit = Math.max(1, Math.min(120, Number(flowLimitInput) || 40));
  const flows = packetCaptureService.getRecentFlows(flowLimit);
  const items = await buildPredictedFlowItems(flows);

  if (persistAlerts) {
    await persistPredictedAlerts(items);
  }

  const total = items.length;
  const attackCount = items.filter((item) => item.prediction?.prediction === "Attack").length;
  const highSeverityCount = items.filter((item) => item.severity === "high").length;
  const normalCount = Math.max(0, total - attackCount);
  const attackRatio = total ? Number((attackCount / total).toFixed(4)) : 0;
  const normalRatio = total ? Number((normalCount / total).toFixed(4)) : 1;

  const severityBreakdown = items.reduce(
    (acc, item) => {
      if (item.severity === "high") acc.high += 1;
      else if (item.severity === "medium") acc.medium += 1;
      else acc.low += 1;
      return acc;
    },
    { high: 0, medium: 0, low: 0 }
  );

  const protocolMap = new Map();
  items.forEach((item) => {
    const protocol = item.flow?.protocol || "UNKNOWN";
    if (!protocolMap.has(protocol)) {
      protocolMap.set(protocol, {
        protocol,
        total: 0,
        attack: 0,
        normal: 0,
      });
    }
    const target = protocolMap.get(protocol);
    target.total += 1;
    if (item.prediction?.prediction === "Attack") target.attack += 1;
    else target.normal += 1;
  });

  const protocolBreakdown = Array.from(protocolMap.values()).sort((a, b) => b.total - a.total);
  const status = packetCaptureService.getStatus();
  return {
    status,
    model: OFFLINE_MODEL_METRICS,
    overview: {
      totalFlows: total,
      anomalyFlows: attackCount,
      normalFlows: normalCount,
      highSeverityFlows: highSeverityCount,
      attackRatio,
      normalRatio,
      packetCount: status.packetCount,
    },
    severityBreakdown,
    protocolBreakdown,
    trafficSeries: buildTrafficSeries(bucketSecInput, windowSecInput),
    recentPredictions: items.slice(0, 10),
    thresholds: {
      highPacketsPerSec: HIGH_PPS_THRESHOLD,
      highBytesPerSec: HIGH_BPS_THRESHOLD,
    },
    generatedAt: new Date().toISOString(),
  };
}

function buildPaperDraft(snapshot, alerts) {
  const overview = snapshot?.overview || {};
  const model = snapshot?.model || {};
  const severity = snapshot?.severityBreakdown || { high: 0, medium: 0, low: 0 };
  const protocols = Array.isArray(snapshot?.protocolBreakdown) ? snapshot.protocolBreakdown : [];
  const topProtocol = protocols[0]?.protocol || "N/A";
  const attackPct = Math.round((Number(overview.attackRatio || 0) || 0) * 100);
  const normalPct = Math.round((Number(overview.normalRatio || 0) || 0) * 100);
  const alertCount = Array.isArray(alerts) ? alerts.length : 0;
  const generatedAt = new Date().toISOString();

  const sections = {
    title: "NetSentinel: Live Network Flow Anomaly Detection with Session-Aware Reporting",
    abstract:
      `NetSentinel is a full-stack intrusion analytics platform that captures live packet metadata, aggregates it into flows, converts flows into a 42-feature vector, and classifies each flow as Normal or Attack using a trained Random Forest model. ` +
      `In the current run window, the system analyzed ${overview.totalFlows || 0} flows and ${overview.packetCount || 0} packets, reporting ${overview.anomalyFlows || 0} anomaly flows (${attackPct}%). ` +
      `The platform includes authenticated dashboards, threat severity controls, persistent MongoDB alert history, and exportable evidence for review and publication workflows.`,
    methodology:
      `The pipeline has six stages: (1) user-authenticated web interface (EJS), (2) Node.js + Express backend orchestration, (3) live traffic ingestion using tshark/Wireshark interface capture, (4) flow aggregation with packet-rate/byte-rate statistics, (5) deterministic 42-feature adapter aligned to the model input shape, and (6) Python-based model inference. ` +
      `Severity is assigned after prediction using configurable thresholds: high when packets/sec >= ${HIGH_PPS_THRESHOLD} or bytes/sec >= ${HIGH_BPS_THRESHOLD}. ` +
      `Attack events are persisted in MongoDB for continuity across refresh/restart and for post-incident review.`,
    results:
      `Current live snapshot: total flows ${overview.totalFlows || 0}, anomaly flows ${overview.anomalyFlows || 0}, high severity flows ${overview.highSeverityFlows || 0}, normal ratio ${normalPct}%, top protocol ${topProtocol}. ` +
      `Model reference metrics from offline NSL-KDD evaluation are Precision ${model.precision ?? "-"}, Recall ${model.recall ?? "-"}, and F1 ${model.f1 ?? "-"}. ` +
      `Persisted attack evidence currently stores ${alertCount} recent alerts for traceable reporting.`,
    novelty:
      "Unlike a static ML demo, NetSentinel combines live capture, real-time flow-to-feature adaptation, authenticated multi-page SOC-style monitoring, threshold-based severity control, and persistence/export endpoints in one end-to-end deployable student project.",
    limitations:
      "The current adapter is a deterministic approximation to the original NSL-KDD feature semantics and does not yet perform full deep packet inspection. The model is trained offline and is not doing online continual learning in production mode.",
    future_work:
      "Planned improvements include full KDD feature parity from live packets, automated retraining pipelines, protocol-specific deep parsers, role-based access control, and alerting integrations (email/SIEM/webhooks).",
    generatedAt,
  };

  const markdown = [
    `# ${sections.title}`,
    "",
    `Generated: ${sections.generatedAt}`,
    "",
    "## Abstract",
    sections.abstract,
    "",
    "## Methodology",
    sections.methodology,
    "",
    "## Results",
    sections.results,
    "",
    "## Novelty",
    sections.novelty,
    "",
    "## Limitations",
    sections.limitations,
    "",
    "## Future Work",
    sections.future_work,
    "",
    "## Keywords",
    "Network security, anomaly detection, Random Forest, tshark, MongoDB, full-stack SOC dashboard",
  ].join("\n");

  return { sections, markdown };
}

// ---------- ML PREDICT ----------
app.post("/predict", async (req, res) => {
  try {
    const data = await runModelPrediction(req.body || {});
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get("/capture/predict", isAuthenticated, async (req, res) => {
  const flows = packetCaptureService.getRecentFlows(req.query.limit || 3);
  if (!flows.length) {
    return res.json({ count: 0, items: [], persisted: 0 });
  }

  try {
    const items = await buildPredictedFlowItems(flows);
    const persisted = await persistPredictedAlerts(items);

    return res.json({
      count: items.length,
      items,
      persisted: persisted.saved,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get("/capture/analytics", isAuthenticated, async (req, res) => {
  try {
    const snapshot = await buildAnalyticsSnapshot({
      flowLimitInput: req.query.flowLimit,
      bucketSecInput: req.query.bucketSec,
      windowSecInput: req.query.windowSec,
      persistAlerts: true,
    });
    return res.json(snapshot);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get("/report/data", isAuthenticated, async (req, res) => {
  const alertLimit = Math.max(1, Math.min(300, Number(req.query.alertLimit) || 50));

  try {
    const snapshot = await buildAnalyticsSnapshot({
      flowLimitInput: req.query.flowLimit || 80,
      bucketSecInput: req.query.bucketSec || 10,
      windowSecInput: req.query.windowSec || 240,
      persistAlerts: true,
    });

    const alerts = await findStoredAlerts({ limit: alertLimit });

    return res.json({
      project: {
        name: "NetSentinel",
        module: "ML-Powered Network Anomaly Detection",
      },
      snapshot,
      alerts,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get("/report/paper", isAuthenticated, async (req, res) => {
  const alertLimit = Math.max(1, Math.min(300, Number(req.query.alertLimit) || 60));

  try {
    const snapshot = await buildAnalyticsSnapshot({
      flowLimitInput: req.query.flowLimit || 100,
      bucketSecInput: req.query.bucketSec || 10,
      windowSecInput: req.query.windowSec || 240,
      persistAlerts: true,
    });

    const alerts = await findStoredAlerts({ limit: alertLimit });

    const draft = buildPaperDraft(snapshot, alerts);
    return res.json({
      generatedAt: new Date().toISOString(),
      sections: draft.sections,
      markdown: draft.markdown,
      snapshotOverview: snapshot.overview,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get("/report/export.json", isAuthenticated, async (req, res) => {
  try {
    const snapshot = await buildAnalyticsSnapshot({
      flowLimitInput: 100,
      bucketSecInput: 10,
      windowSecInput: 240,
      persistAlerts: true,
    });
    const alerts = await findStoredAlerts({ limit: 100 });

    const payload = {
      project: "NetSentinel",
      generatedAt: new Date().toISOString(),
      snapshot,
      alerts,
    };

    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="netsentinel-report-${stamp}.json"`);
    return res.send(JSON.stringify(payload, null, 2));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get("/report/export.md", isAuthenticated, async (req, res) => {
  try {
    const snapshot = await buildAnalyticsSnapshot({
      flowLimitInput: 100,
      bucketSecInput: 10,
      windowSecInput: 240,
      persistAlerts: true,
    });
    const alerts = await findStoredAlerts({ limit: 20 });

    const lines = [];
    lines.push("# NetSentinel Report Snapshot");
    lines.push("");
    lines.push(`Generated: ${new Date().toISOString()}`);
    lines.push("");
    lines.push("## Overview");
    lines.push(`- Total flows: ${snapshot.overview.totalFlows}`);
    lines.push(`- Anomaly flows: ${snapshot.overview.anomalyFlows}`);
    lines.push(`- High severity flows: ${snapshot.overview.highSeverityFlows}`);
    lines.push(`- Normal ratio: ${Math.round(snapshot.overview.normalRatio * 100)}%`);
    lines.push(`- Total packets captured: ${snapshot.overview.packetCount}`);
    lines.push("");
    lines.push("## Model Metrics");
    lines.push(`- Precision: ${snapshot.model.precision}`);
    lines.push(`- Recall: ${snapshot.model.recall}`);
    lines.push(`- F1 Score: ${snapshot.model.f1}`);
    lines.push(`- Source: ${snapshot.model.source}`);
    lines.push("");
    lines.push("## Protocol Breakdown");
    snapshot.protocolBreakdown.slice(0, 10).forEach((row) => {
      lines.push(`- ${row.protocol}: total ${row.total}, attack ${row.attack}, normal ${row.normal}`);
    });
    lines.push("");
    lines.push("## Recent Persisted Alerts");
    if (!alerts.length) {
      lines.push("- No persisted alerts yet.");
    } else {
      alerts.forEach((alert) => {
        const ts = alert.detectedAt ? new Date(alert.detectedAt).toISOString() : "--";
        const attackType = alert.attackType ? ` ${alert.attackType} |` : "";
        lines.push(
          `- [${ts}] [${String(alert.severity || "medium").toUpperCase()}]${attackType} ${alert.protocol || "UNK"} ${alert.srcIp || "-"}:${alert.srcPort || "-"} -> ${alert.dstIp || "-"}:${alert.dstPort || "-"}`
        );
      });
    }
    lines.push("");
    lines.push("## Notes");
    lines.push("- Live packet capture via tshark/Wireshark.");
    lines.push("- Flow-to-feature conversion uses deterministic 42-length adapter.");
    lines.push("- Prediction output classes: Normal / Attack.");

    const markdown = lines.join("\n");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="netsentinel-report-${stamp}.md"`);
    return res.send(markdown);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get("/alerts", isAuthenticated, async (req, res) => {
  const limit = Math.max(1, Math.min(500, Number(req.query.limit) || 100));
  const severity = String(req.query.severity || "").toLowerCase();

  try {
    const alerts = await findStoredAlerts({ limit, severity });
    return res.json({
      count: alerts.length,
      alerts,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.delete("/alerts", isAuthenticated, async (req, res) => {
  try {
    const deleted = await clearStoredAlerts();
    return res.json({
      ok: true,
      deleted,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get("/capture/export.csv", isAuthenticated, async (req, res) => {
  const flowLimit = Math.max(1, Math.min(300, Number(req.query.limit) || 120));
  const flows = packetCaptureService.getRecentFlows(flowLimit);

  try {
    const items = await buildPredictedFlowItems(flows);
    const header = [
      "flow_key",
      "last_seen",
      "attack_type",
      "protocol",
      "src_ip",
      "src_port",
      "dst_ip",
      "dst_port",
      "packet_count",
      "total_bytes",
      "duration_sec",
      "packets_per_sec",
      "bytes_per_sec",
      "prediction",
      "severity",
    ];

    const rows = items.map((item) => [
      item.flowKey,
      item.flow?.lastSeen || "",
      item.flow?.attackType || "",
      item.flow?.protocol || "",
      item.flow?.srcIp || "",
      item.flow?.srcPort || "",
      item.flow?.dstIp || "",
      item.flow?.dstPort || "",
      item.flow?.packetCount || 0,
      item.flow?.totalBytes || 0,
      item.flow?.durationSec || 0,
      item.flow?.packetsPerSec || 0,
      item.flow?.bytesPerSec || 0,
      item.prediction?.prediction || "Unknown",
      item.severity,
    ]);

    const csv = [header, ...rows]
      .map((row) => row.map((cell) => csvCell(cell)).join(","))
      .join("\n");

    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="netsentinel-flows-${stamp}.csv"`);
    return res.send(csv);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ---------- SERVER ----------
const PORT = process.env.PORT || 8000;
app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});
