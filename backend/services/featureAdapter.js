const PROTOCOL_MAP = {
  TCP: 0,
  UDP: 1,
  ICMP: 2,
  UNKNOWN: 3,
};

function numericPort(value) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

function safeNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function bucketService(dstPort) {
  if (dstPort === 80 || dstPort === 8080) return 1; // http-ish
  if (dstPort === 443) return 2; // https
  if (dstPort === 53) return 3; // dns
  if (dstPort === 22) return 4; // ssh
  if (dstPort === 21) return 5; // ftp
  return 0; // other
}

function build42FeaturesFromFlow(flow) {
  const srcPort = numericPort(flow.srcPort);
  const dstPort = numericPort(flow.dstPort);
  const durationSec = safeNumber(flow.durationSec, 1);
  const packetCount = safeNumber(flow.packetCount, 0);
  const totalBytes = safeNumber(flow.totalBytes, 0);
  const avgPacketBytes = safeNumber(flow.avgPacketBytes, 0);
  const packetsPerSec = safeNumber(flow.packetsPerSec, 0);
  const bytesPerSec = safeNumber(flow.bytesPerSec, 0);

  const proto = String(flow.protocol || "UNKNOWN").toUpperCase();
  const protocolId = PROTOCOL_MAP[proto] ?? 3;
  const serviceId = bucketService(dstPort);

  const sameHost = flow.srcIp && flow.dstIp && flow.srcIp === flow.dstIp ? 1 : 0;
  const lowDuration = durationSec < 2 ? 1 : 0;
  const highPacketRate = packetsPerSec > 50 ? 1 : 0;
  const highByteRate = bytesPerSec > 20000 ? 1 : 0;

  // 42-length deterministic vector. This is an adapter placeholder until
  // full KDD-equivalent feature extraction is implemented.
  const features = new Array(42).fill(0);

  features[0] = Number(durationSec.toFixed(2));
  features[1] = protocolId;
  features[2] = serviceId;
  features[3] = 0; // flag placeholder
  features[4] = Math.round(totalBytes); // src_bytes proxy
  features[5] = 0; // dst_bytes placeholder
  features[6] = 0; // land
  features[7] = 0; // wrong_fragment
  features[8] = 0; // urgent
  features[9] = Math.round(packetCount); // hot proxy
  features[10] = 0;
  features[11] = 0;
  features[12] = 0;
  features[13] = 0;
  features[14] = 0;
  features[15] = 0;
  features[16] = 0;
  features[17] = 0;
  features[18] = 0;
  features[19] = 0;
  features[20] = 0;
  features[21] = 0;
  features[22] = Math.round(packetCount); // count proxy
  features[23] = Math.round(packetCount); // srv_count proxy
  features[24] = lowDuration;
  features[25] = highPacketRate;
  features[26] = highByteRate;
  features[27] = sameHost;
  features[28] = Number((packetsPerSec / 100).toFixed(4));
  features[29] = Number((bytesPerSec / 100000).toFixed(4));
  features[30] = Number((avgPacketBytes / 1500).toFixed(4));
  features[31] = dstPort;
  features[32] = srcPort;
  features[33] = dstPort === 22 ? 1 : 0;
  features[34] = dstPort === 80 || dstPort === 8080 ? 1 : 0;
  features[35] = dstPort === 443 ? 1 : 0;
  features[36] = dstPort === 53 ? 1 : 0;
  features[37] = proto === "ICMP" ? 1 : 0;
  features[38] = proto === "UDP" ? 1 : 0;
  features[39] = proto === "TCP" ? 1 : 0;
  features[40] = Number((durationSec / 60).toFixed(4));
  features[41] = Number((totalBytes / 1000000).toFixed(6));

  return features;
}

module.exports = {
  build42FeaturesFromFlow,
};
