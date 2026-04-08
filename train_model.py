from pathlib import Path

import joblib
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import classification_report
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder


def find_dataset_file(base_dir: Path) -> Path:
    candidates = [
        base_dir / "Data" / "KDDTrain+.txt",
        base_dir / "data" / "KDDTrain+.txt",
    ]
    for candidate in candidates:
        if candidate.exists():
            return candidate
    raise FileNotFoundError(
        "Could not find KDDTrain+.txt in ./Data or ./data. "
        "Expected path: Data/KDDTrain+.txt"
    )


def main() -> None:
    base_dir = Path(__file__).resolve().parent
    dataset_path = find_dataset_file(base_dir)
    print(f"Using dataset: {dataset_path}")

    data = pd.read_csv(dataset_path, header=None)

    # Last column is label. Keep 42 model-compatible features.
    x_data = data.iloc[:, :-1].copy()
    y_data = data.iloc[:, -1].copy()

    # Convert multi-class attacks into binary classes.
    y_data = y_data.apply(lambda value: "normal" if value == "normal" else "attack")

    # Encode non-numeric columns for RF training.
    for col in x_data.columns:
        if x_data[col].dtype == "object":
            x_data.loc[:, col] = LabelEncoder().fit_transform(x_data[col])

    x_train, x_test, y_train, y_test = train_test_split(
        x_data, y_data, test_size=0.2, random_state=42, stratify=y_data
    )

    model = RandomForestClassifier(n_estimators=100, random_state=42, n_jobs=-1)
    model.fit(x_train, y_train)

    predictions = model.predict(x_test)
    print(classification_report(y_test, predictions))

    root_model_path = base_dir / "netsentinel_model.pkl"
    ml_service_model_path = base_dir / "ml_service" / "netsentinel_model.pkl"

    joblib.dump(model, root_model_path)
    joblib.dump(model, ml_service_model_path)

    print(f"Saved model to: {root_model_path}")
    print(f"Saved model to: {ml_service_model_path}")


if __name__ == "__main__":
    main()
