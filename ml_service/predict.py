import json
import os
import sys
import warnings

import joblib
import numpy as np
from sklearn.exceptions import InconsistentVersionWarning

warnings.filterwarnings("ignore", category=InconsistentVersionWarning)

EXPECTED_FEATURES = 41


def to_label(value):
    text = str(value).lower()
    if text in ("attack", "1"):
        return "Attack"
    return "Normal"


def normalize_features(features):
    if not isinstance(features, list):
        raise ValueError("features must be a list")

    if len(features) < EXPECTED_FEATURES:
        features = features + [0] * (EXPECTED_FEATURES - len(features))

    features = features[:EXPECTED_FEATURES]
    return [float(value) for value in features]


try:
    base_dir = os.path.dirname(os.path.abspath(__file__))
    model_path = os.path.join(base_dir, "netsentinel_model.pkl")
    model = joblib.load(model_path)

    raw = sys.stdin.read()
    if not raw:
        print(json.dumps({"error": "No input received"}))
        sys.exit(0)

    data = json.loads(raw)

    if "batch" in data:
        batch = data.get("batch")
        if not isinstance(batch, list) or len(batch) == 0:
            print(json.dumps({"predictions": []}))
            sys.stdout.flush()
            sys.exit(0)

        matrix = np.array([normalize_features(vector) for vector in batch])
        predictions = model.predict(matrix)
        labels = [to_label(value) for value in predictions]
        print(json.dumps({"predictions": labels}))
    else:
        features = normalize_features(data.get("features", []))
        vector = np.array(features).reshape(1, -1)
        prediction = model.predict(vector)[0]
        print(json.dumps({"prediction": to_label(prediction)}))

    sys.stdout.flush()

except Exception as err:
    print(json.dumps({"error": str(err)}))
    sys.stdout.flush()
