from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer

OUTPUT = "output/pdf/NetSentinel_ML_Summary.pdf"

def main():
    doc = SimpleDocTemplate(OUTPUT, pagesize=A4, title="NetSentinel ML Summary")
    styles = getSampleStyleSheet()
    story = []

    story.append(Paragraph("NetSentinel ML Summary (For Paper Draft)", styles["Title"]))
    story.append(Spacer(1, 12))

    story.append(Paragraph("1) ML Model Used", styles["Heading2"]))
    story.append(Paragraph("Model: RandomForestClassifier (scikit-learn). Task: Binary classification (Normal vs Attack).", styles["BodyText"]))
    story.append(Paragraph("Reason: Robust baseline for tabular intrusion features, handles non-linear splits, interpretable feature importance.", styles["BodyText"]))
    story.append(Spacer(1, 10))

    story.append(Paragraph("2) Testing and Accuracy", styles["Heading2"]))
    story.append(Paragraph("Train/test split: 80/20 with random_state=42.", styles["BodyText"]))
    story.append(Paragraph("Evaluation: classification_report (precision, recall, F1, accuracy).", styles["BodyText"]))
    story.append(Paragraph("Observed in our run: accuracy ~1.00 on the held-out split.", styles["BodyText"]))
    story.append(Paragraph("Note: This may indicate overfitting or data leakage. For publication, include cross-validation and a strict test using NSL-KDD KDDTest+.", styles["BodyText"]))
    story.append(Spacer(1, 10))

    story.append(Paragraph("3) Dataset", styles["Heading2"]))
    story.append(Paragraph("Dataset file used: KDDTrain+.txt", styles["BodyText"]))
    story.append(Paragraph("Dataset name: NSL-KDD (improved version of KDD'99).", styles["BodyText"]))
    story.append(Paragraph("Labeling: all attacks mapped to 'attack', normal labeled as 'normal'.", styles["BodyText"]))
    story.append(Spacer(1, 10))

    story.append(Paragraph("4) Tools / Stack", styles["Heading2"]))
    story.append(Paragraph("Python: pandas, scikit-learn, numpy, joblib/pickle.", styles["BodyText"]))
    story.append(Paragraph("Backend: Node.js, Express.", styles["BodyText"]))
    story.append(Paragraph("Auth + storage: MongoDB (Atlas).", styles["BodyText"]))
    story.append(Paragraph("Frontend: EJS, CSS.", styles["BodyText"]))
    story.append(Paragraph("Live traffic (future): Wireshark/tshark or libpcap.", styles["BodyText"]))
    story.append(Paragraph("Not used currently: Kafka (can be added later for streaming).", styles["BodyText"]))
    story.append(Spacer(1, 10))

    story.append(Paragraph("Presentation-ready Summary", styles["Heading2"]))
    story.append(Paragraph(
        "NetSentinel uses a Random Forest classifier trained on NSL-KDD to detect anomalies. "
        "The model maps multi-class attacks to a binary Normal vs Attack task and achieves a strong baseline on a hold-out split. "
        "The system is integrated into a secure web dashboard with authentication and real-time inference.",
        styles["BodyText"],
    ))

    doc.build(story)

if __name__ == "__main__":
    main()
