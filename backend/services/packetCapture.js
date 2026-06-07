const { spawn } = require("child_process");
const EventEmitter = require("events");
const fs = require("fs");

class PacketCaptureService extends EventEmitter {
  constructor() {
    super();
    this.proc = null;
    this.running = false;
    this.buffer = "";
    this.recentPackets = [];
    this.flowMap = new Map();
    this.packetCount = 0;
    this.lastError = null;
    this.startedAt = null;
    this.stopRequested = false;
    this.simulationTimer = null;
    this.simulationScenario = null;
    this.simulationTick = 0;
  }

  start(interfaceName = "en0") {
    if (this.running) {
      return { ok: true, message: "Capture already running" };
    }

    const args = [
      "-l",
      "-n",
      "-i",
      interfaceName,
      "-T",
      "fields",
      "-E",
      "separator=\t",
      "-E",
      "quote=d",
      "-e",
      "frame.time_epoch",
      "-e",
      "ip.src",
      "-e",
      "ip.dst",
      "-e",
      "tcp.srcport",
      "-e",
      "tcp.dstport",
      "-e",
      "udp.srcport",
      "-e",
      "udp.dstport",
      "-e",
      "ip.proto",
      "-e",
      "frame.len",
    ];

    const captureBin = this.#resolveCaptureBinary();
    this.lastError = null;
    this.stopRequested = false;
    this.proc = spawn(captureBin, args, { stdio: ["ignore", "pipe", "pipe"] });
    this.running = true;
    this.startedAt = new Date().toISOString();

    this.proc.stdout.on("data", (chunk) => {
      this.buffer += chunk.toString();
      let newlineIndex = this.buffer.indexOf("\n");
      while (newlineIndex !== -1) {
        const line = this.buffer.slice(0, newlineIndex).trim();
        this.buffer = this.buffer.slice(newlineIndex + 1);
        if (line) this.#handleLine(line);
        newlineIndex = this.buffer.indexOf("\n");
      }
    });

    this.proc.stderr.on("data", (chunk) => {
      const msg = chunk.toString().trim();
      if (!msg) return;
      if (msg.toLowerCase().includes("capturing on")) return;
      if (/^\d+\s+packets captured$/i.test(msg)) return;
      this.lastError = msg;
      this.emit("capture_error", msg);
    });

    this.proc.on("error", (err) => {
      this.lastError = err?.message || "Failed to start packet capture binary";
      this.running = false;
      this.proc = null;
      this.emit("capture_error", this.lastError);
    });

    this.proc.on("close", (code) => {
      this.running = false;
      this.proc = null;
      this.buffer = "";
      if (this.stopRequested) {
        this.stopRequested = false;
        if (this.lastError && this.lastError.startsWith("tshark exited with code")) {
          this.lastError = null;
        }
      } else if (code !== 0 && !this.lastError) {
        this.lastError = code === null ? "tshark stopped unexpectedly" : `tshark exited with code ${code}`;
      }
      this.emit("close", code);
    });

    return { ok: true, message: `Capture started on ${interfaceName}` };
  }

  stop() {
    if (this.simulationTimer) {
      clearInterval(this.simulationTimer);
      this.simulationTimer = null;
      this.simulationScenario = null;
      this.simulationTick = 0;
      this.running = false;
      return { ok: true, message: "Simulation stopped" };
    }

    if (!this.proc) {
      this.running = false;
      this.stopRequested = false;
      return { ok: true, message: "Capture already stopped" };
    }

    this.stopRequested = true;
    this.proc.kill("SIGTERM");
    this.proc = null;
    this.running = false;
    return { ok: true, message: "Capture stopped" };
  }

  getStatus() {
    return {
      running: this.running,
      mode: this.simulationTimer ? "simulation" : (this.proc ? "live" : "idle"),
      simulationScenario: this.simulationScenario,
      packetCount: this.packetCount,
      lastError: this.lastError,
      startedAt: this.startedAt,
    };
  }

  startSimulation(scenario = "ddos") {
    if (this.running) {
      return { ok: false, message: "Stop the current capture or simulation first" };
    }

    const normalizedScenario = this.#normalizeScenario(scenario);
    this.running = true;
    this.lastError = null;
    this.startedAt = new Date().toISOString();
    this.simulationScenario = normalizedScenario;
    this.simulationTick = 0;

    this.#emitSimulationBurst();
    this.simulationTimer = setInterval(() => this.#emitSimulationBurst(), 1000);

    return {
      ok: true,
      message: `Controlled ${normalizedScenario} simulation started`,
      scenario: normalizedScenario,
    };
  }

  getRecentPackets(limit = 50) {
    const safeLimit = Math.max(1, Math.min(500, Number(limit) || 50));
    return this.recentPackets.slice(-safeLimit).reverse();
  }

  getRecentFlows(limit = 20) {
    const safeLimit = Math.max(1, Math.min(500, Number(limit) || 20));
    return Array.from(this.flowMap.values())
      .sort((a, b) => new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime())
      .slice(0, safeLimit)
      .map((flow) => {
        const durationSec = Math.max(
          1,
          (new Date(flow.lastSeen).getTime() - new Date(flow.firstSeen).getTime()) / 1000
        );
        return {
          ...flow,
          durationSec: Number(durationSec.toFixed(2)),
          packetsPerSec: Number((flow.packetCount / durationSec).toFixed(2)),
          bytesPerSec: Number((flow.totalBytes / durationSec).toFixed(2)),
        };
      });
  }

  #handleLine(line) {
    const cols = line
      .split("\t")
      .map((value) => value.replace(/^"|"$/g, "").trim());

    if (cols.length < 9) return;

    const epoch = Number(cols[0]);
    const srcIp = cols[1] || "";
    const dstIp = cols[2] || "";
    const tcpSrc = cols[3] || "";
    const tcpDst = cols[4] || "";
    const udpSrc = cols[5] || "";
    const udpDst = cols[6] || "";
    const protoNumber = cols[7] || "";
    const frameLen = Number(cols[8] || 0);

    const srcPort = tcpSrc || udpSrc || "";
    const dstPort = tcpDst || udpDst || "";

    const packet = {
      timestamp: Number.isFinite(epoch) ? new Date(epoch * 1000).toISOString() : new Date().toISOString(),
      srcIp,
      dstIp,
      srcPort,
      dstPort,
      protocol: this.#protocolName(protoNumber),
      frameLen,
    };

    this.#recordPacket(packet);
  }

  #recordPacket(packet) {
    this.packetCount += 1;
    this.recentPackets.push(packet);
    if (this.recentPackets.length > 500) this.recentPackets.shift();
    this.#updateFlow(packet);
    this.emit("packet", packet);
  }

  #updateFlow(packet) {
    const flowKey = [
      packet.srcIp || "unknown",
      packet.dstIp || "unknown",
      packet.srcPort || "0",
      packet.dstPort || "0",
      packet.protocol || "UNKNOWN",
    ].join("|");

    const existing = this.flowMap.get(flowKey);
    if (!existing) {
      this.flowMap.set(flowKey, {
        flowKey,
        srcIp: packet.srcIp,
        dstIp: packet.dstIp,
        srcPort: packet.srcPort,
        dstPort: packet.dstPort,
        protocol: packet.protocol,
        firstSeen: packet.timestamp,
        lastSeen: packet.timestamp,
        packetCount: 1,
        totalBytes: packet.frameLen || 0,
        avgPacketBytes: packet.frameLen || 0,
        isSimulatedAttack: Boolean(packet.isSimulatedAttack),
        attackType: packet.attackType || "",
      });
      this.#pruneFlows();
      return;
    }

    existing.lastSeen = packet.timestamp;
    existing.packetCount += 1;
    existing.totalBytes += packet.frameLen || 0;
    existing.avgPacketBytes = Number((existing.totalBytes / existing.packetCount).toFixed(2));
    existing.isSimulatedAttack = existing.isSimulatedAttack || Boolean(packet.isSimulatedAttack);
    existing.attackType = existing.attackType || packet.attackType || "";
  }

  #normalizeScenario(scenario) {
    const value = String(scenario || "").trim().toLowerCase();
    if (["ddos", "port_scan", "ssh_bruteforce", "dns_burst", "icmp_flood"].includes(value)) {
      return value;
    }
    return "ddos";
  }

  #emitSimulationBurst() {
    this.simulationTick += 1;
    const scenario = this.simulationScenario || "ddos";
    const packets = this.#simulationPacketsForScenario(scenario);
    packets.forEach((packet) => this.#recordPacket(packet));
  }

  #baseSimulatedPacket(overrides = {}) {
    return {
      timestamp: new Date().toISOString(),
      srcIp: "10.10.30.45",
      dstIp: "10.10.10.20",
      srcPort: String(40000 + (this.simulationTick % 2000)),
      dstPort: "443",
      protocol: "TCP",
      frameLen: 900,
      isSimulatedAttack: true,
      attackType: "Controlled Attack Simulation",
      ...overrides,
    };
  }

  #simulationPacketsForScenario(scenario) {
    if (scenario === "port_scan") return this.#portScanPackets();
    if (scenario === "ssh_bruteforce") return this.#sshBruteforcePackets();
    if (scenario === "dns_burst") return this.#dnsBurstPackets();
    if (scenario === "icmp_flood") return this.#icmpFloodPackets();
    return this.#ddosPackets();
  }

  #ddosPackets() {
    return Array.from({ length: 80 }, (_, idx) =>
      this.#baseSimulatedPacket({
        srcIp: `10.10.30.${40 + (idx % 4)}`,
        srcPort: String(42000 + (idx % 4)),
        dstPort: "443",
        protocol: "TCP",
        frameLen: 1200,
        attackType: "DDoS Flood",
      })
    );
  }

  #portScanPackets() {
    const ports = [21, 22, 23, 25, 53, 80, 110, 139, 143, 443, 445, 3306, 3389, 5432, 5900, 8080];
    return ports.map((port, idx) =>
      this.#baseSimulatedPacket({
        srcIp: "10.10.30.77",
        srcPort: String(45000 + idx + this.simulationTick),
        dstPort: String(port),
        protocol: port === 53 ? "UDP" : "TCP",
        frameLen: 74,
        attackType: "Port Scan",
      })
    );
  }

  #sshBruteforcePackets() {
    return Array.from({ length: 36 }, (_, idx) =>
      this.#baseSimulatedPacket({
        srcIp: "10.10.30.88",
        srcPort: "46022",
        dstPort: "22",
        protocol: "TCP",
        frameLen: 180,
        attackType: "SSH Brute Force",
      })
    );
  }

  #dnsBurstPackets() {
    return Array.from({ length: 48 }, (_, idx) =>
      this.#baseSimulatedPacket({
        srcIp: `10.10.30.${100 + (idx % 8)}`,
        srcPort: String(47000 + idx),
        dstIp: "10.10.10.53",
        dstPort: "53",
        protocol: "UDP",
        frameLen: 220,
        attackType: "DNS Burst",
      })
    );
  }

  #icmpFloodPackets() {
    return Array.from({ length: 60 }, (_, idx) =>
      this.#baseSimulatedPacket({
        srcIp: `10.10.30.${120 + (idx % 10)}`,
        srcPort: "",
        dstPort: "",
        protocol: "ICMP",
        frameLen: 98,
        attackType: "ICMP Flood",
      })
    );
  }

  #pruneFlows(maxFlows = 2000) {
    if (this.flowMap.size <= maxFlows) return;

    const removeCount = this.flowMap.size - maxFlows;
    const oldest = Array.from(this.flowMap.entries())
      .sort((a, b) => new Date(a[1].lastSeen).getTime() - new Date(b[1].lastSeen).getTime())
      .slice(0, removeCount);

    oldest.forEach(([key]) => this.flowMap.delete(key));
  }

  #protocolName(protoNumber) {
    if (protoNumber === "6") return "TCP";
    if (protoNumber === "17") return "UDP";
    if (protoNumber === "1") return "ICMP";
    if (!protoNumber) return "UNKNOWN";
    return `IP-${protoNumber}`;
  }

  #resolveCaptureBinary() {
    if (process.env.CAPTURE_BIN) return process.env.CAPTURE_BIN;
    const macAppPath = "/Applications/Wireshark.app/Contents/MacOS/tshark";
    if (fs.existsSync(macAppPath)) return macAppPath;
    return "tshark";
  }
}

module.exports = new PacketCaptureService();
