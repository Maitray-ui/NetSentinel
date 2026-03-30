const express = require("express");
const { spawn } = require("child_process");
const path = require("path");
const mongoose = require("mongoose");
const session = require("express-session");

const authRoutes = require("./routes/auth");
const packetCaptureService = require("./services/packetCapture");
const { build42FeaturesFromFlow } = require("./services/featureAdapter");

const app = express();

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
mongoose
  .connect(MONGO_URI)
  .then(() => console.log("MongoDB connected"))
  .catch((err) => console.error("MongoDB connection error:", err.message));

// ---------- SESSION ----------
app.use(
  session({
    secret: "netsentinel-secret",
    resave: false,
    saveUninitialized: false,
  })
);

function isAuthenticated(req, res, next) {
  if (req.session && req.session.userId) return next();

  const isApiRoute =
    req.path.startsWith("/capture") ||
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
    const python = spawn("python3", ["../ml_service/predict.py"], {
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
    return res.json({ count: 0, items: [] });
  }

  try {
    const items = await Promise.all(
      flows.map(async (flow) => {
        const features = build42FeaturesFromFlow(flow);
        const prediction = await runModelPrediction({ features });
        return {
          flowKey: flow.flowKey,
          flow,
          features,
          prediction,
        };
      })
    );

    return res.json({
      count: items.length,
      items,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ---------- SERVER ----------
const PORT = process.env.PORT || 8000;
app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});
