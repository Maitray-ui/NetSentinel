(function () {
  const STORAGE_KEY = "netsentinel_events_v1";

  const sampleHosts = ["10.0.0.4", "10.0.0.12", "10.0.0.21", "192.168.1.8", "172.16.2.10"];
  const samplePorts = [22, 53, 80, 443, 3389, 8080];
  const protocols = ["TCP", "UDP", "ICMP"];
  const types = ["Port scan", "SSH brute force", "Anomalous TCP spike", "Odd DNS burst", "ICMP flood"];

  function pad(n) { return n.toString().padStart(2, "0"); }
  function timestamp() {
    const d = new Date();
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function loadEvents() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  let memoryStore = [];

  function saveEvents(events) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
    } catch {
      memoryStore = events.slice();
    }
  }

  function generateEvent() {
    const src = sampleHosts[Math.floor(Math.random() * sampleHosts.length)];
    const dst = sampleHosts[Math.floor(Math.random() * sampleHosts.length)];
    const port = samplePorts[Math.floor(Math.random() * samplePorts.length)];
    const proto = protocols[Math.floor(Math.random() * protocols.length)];
    const type = types[Math.floor(Math.random() * types.length)];
    const severity = Math.random() < 0.35 ? "high" : (Math.random() < 0.6 ? "medium" : "low");
    return {
      time: timestamp(),
      src,
      dst,
      port,
      proto,
      type,
      severity,
    };
  }

  function addEvent() {
    const events = loadEvents().length ? loadEvents() : memoryStore;
    events.unshift(generateEvent());
    if (events.length > 25) events.length = 25;
    saveEvents(events);
    renderThreats(events);
    renderAnalytics(events);
  }

  function renderThreats(events) {
    const highEl = document.getElementById("threatListHigh");
    const medEl = document.getElementById("threatListMed");
    if (!highEl || !medEl) return;

    highEl.innerHTML = "";
    medEl.innerHTML = "";

    const highs = events.filter(e => e.severity === "high").slice(0, 6);
    const meds = events.filter(e => e.severity !== "high").slice(0, 6);

    highs.forEach(e => {
      const line = document.createElement("div");
      line.className = "feed-line";
      line.style.color = "#ff6b6b";
      line.textContent = `[${e.time}] ${e.type} | ${e.proto} ${e.src} -> ${e.dst}:${e.port}`;
      highEl.appendChild(line);
    });

    meds.forEach(e => {
      const line = document.createElement("div");
      line.className = "feed-line";
      line.textContent = `[${e.time}] ${e.type} | ${e.proto} ${e.src} -> ${e.dst}:${e.port}`;
      medEl.appendChild(line);
    });
  }

  function renderAnalytics(events) {
    const precision = document.getElementById("precision");
    const recall = document.getElementById("recall");
    const f1 = document.getElementById("f1");
    const ratioText = document.getElementById("analyticsRatio");
    const trafficCanvas = document.getElementById("analyticsTraffic");
    const ratioCanvas = document.getElementById("analyticsRatioChart");
    if (!precision || !recall || !f1 || !ratioText) return;

    const total = events.length || 1;
    const high = events.filter(e => e.severity === "high").length;
    const ratio = Math.round((1 - high / total) * 100);

    ratioText.textContent = `Normal ${ratio}%`;
    precision.textContent = (0.97 + Math.random() * 0.02).toFixed(2);
    recall.textContent = (0.96 + Math.random() * 0.03).toFixed(2);
    f1.textContent = (0.96 + Math.random() * 0.03).toFixed(2);

    if (trafficCanvas) drawTraffic(trafficCanvas);
    if (ratioCanvas) drawRatio(ratioCanvas, ratio);
  }

  // Init
  const initial = loadEvents();
  if (initial.length === 0) {
    const seed = Array.from({ length: 8 }, () => generateEvent());
    saveEvents(seed);
  }

  const startEvents = loadEvents().length ? loadEvents() : memoryStore;
  renderThreats(startEvents);
  renderAnalytics(startEvents);
  setInterval(addEvent, 2000);

  // --- simple chart rendering for analytics page ---
  let trafficSeries = Array.from({ length: 28 }, () => 40 + Math.random() * 30);

  function drawTraffic(canvas) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = (h / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const lastValue = trafficSeries[trafficSeries.length - 1];
    const nextValue = Math.max(18, Math.min(95, lastValue + (Math.random() * 16 - 6)));
    trafficSeries.push(nextValue);
    if (trafficSeries.length > 40) trafficSeries.shift();

    const maxVal = Math.max(...trafficSeries) + 10;
    const minVal = Math.min(...trafficSeries) - 10;
    const scale = (val) => h - ((val - minVal) / (maxVal - minVal)) * h;

    ctx.beginPath();
    trafficSeries.forEach((val, i) => {
      const x = (w / (trafficSeries.length - 1)) * i;
      const y = scale(val);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, "#2fd5a1");
    grad.addColorStop(1, "#1ea0ff");
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.8;
    ctx.shadowColor = "rgba(47,213,161,0.35)";
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  function drawRatio(canvas, normalPercent) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const normalRatio = normalPercent / 100;
    const centerX = w / 2;
    const centerY = h / 2;
    const radius = Math.min(w, h) / 3;

    const grad = ctx.createLinearGradient(centerX - radius, 0, centerX + radius, 0);
    grad.addColorStop(0, "#2fd5a1");
    grad.addColorStop(1, "#1ea0ff");

    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2 * normalRatio);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.arc(centerX, centerY, radius, Math.PI * 2 * normalRatio, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = "#ff6b6b";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(centerX, centerY, radius - 22, 0, Math.PI * 2);
    ctx.fillStyle = "#0c151b";
    ctx.fill();
  }
})();
