# NetSentinel Viva Script + QA

Use this for quick confident delivery.

## 90-Second Intro Script

"Our project is NetSentinel, an ML-powered network anomaly detection platform.
It combines live packet capture, flow analytics, model-based anomaly classification, and an authenticated dashboard in one system.
The pipeline is: capture packets using tshark, aggregate flows, convert each flow to a 42-feature vector, run Random Forest prediction, and display Normal/Attack results in real time.
We also persist attack alerts in MongoDB, and generate exportable evidence files and paper-draft content from the report module.
So this is not just a model notebook, it is an end-to-end deployable monitoring product prototype."

## Key Technical Points

1. Frontend: EJS pages (`dashboard`, `threats`, `analytics`, `settings`, `report`)
2. Backend: Node.js + Express + session auth
3. Capture: tshark/Wireshark interface capture
4. Flow processing: packet stats and rate-based features
5. ML: RandomForest binary classification (`Normal`, `Attack`)
6. Storage: MongoDB for users + persisted alerts
7. Exports: JSON / Markdown / CSV for documentation

## 10 Common Viva Questions and Crisp Answers

1. Q: What problem are you solving?
   A: Detecting suspicious network behavior in near real time and presenting it in an actionable dashboard.

2. Q: Why Random Forest?
   A: It is robust, interpretable enough for tabular features, fast for inference, and worked well on our dataset split.

3. Q: Is this real-time?
   A: Capture and dashboard updates are live/near real-time, with periodic polling intervals.

4. Q: What dataset did you use?
   A: NSL-KDD (`KDDTrain+.txt`) for model training baseline.

5. Q: What is novel in your work?
   A: End-to-end integration: live capture + feature adapter + ML + persistent alerts + report exports + paper draft generation.

6. Q: What are limitations?
   A: Feature adapter is deterministic and not full deep packet inspection; model retraining is offline currently.

7. Q: How is security handled?
   A: Session-based authentication, protected routes, and secrets configured through environment variables.

8. Q: Can it scale?
   A: Current version is prototype-scale; next step is worker-based ML inference and queue-based architecture.

9. Q: Where can this be used?
   A: SMB SOC teams, campus networks, labs, and internal monitoring pilots.

10. Q: Next improvements?
    A: Better feature parity, automated retraining pipeline, SIEM/webhook alerts, and cloud deployment.

## Demo Closing Line

"NetSentinel demonstrates a production-style workflow from traffic ingestion to actionable security reporting, which is the key contribution of our final year project."
