const mongoose = require("mongoose");

const alertSchema = new mongoose.Schema(
  {
    flowKey: { type: String, required: true, index: true },
    severity: { type: String, enum: ["low", "medium", "high"], required: true },
    prediction: { type: String, required: true },
    attackType: { type: String, default: "" },
    srcIp: { type: String, default: "" },
    srcPort: { type: String, default: "" },
    dstIp: { type: String, default: "" },
    dstPort: { type: String, default: "" },
    protocol: { type: String, default: "UNKNOWN" },
    packetCount: { type: Number, default: 0 },
    totalBytes: { type: Number, default: 0 },
    packetsPerSec: { type: Number, default: 0 },
    bytesPerSec: { type: Number, default: 0 },
    firstSeen: { type: Date, default: null },
    lastSeen: { type: Date, default: null, index: true },
    detectedAt: { type: Date, default: Date.now, index: true },
  },
  { versionKey: false }
);

// Prevent duplicate inserts when the same flow snapshot is polled repeatedly.
alertSchema.index({ flowKey: 1, lastSeen: 1, prediction: 1 }, { unique: true });

module.exports = mongoose.model("Alert", alertSchema);
