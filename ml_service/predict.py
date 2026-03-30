import sys
import json
import joblib
import numpy as np
import os

try:
    # Always load model relative to this file
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))
    model_path = os.path.join(BASE_DIR, "netsentinel_model.pkl")
    model = joblib.load(model_path)

    # Read input from Node
    raw = sys.stdin.read()
    if not raw:
        print(json.dumps({"error": "No input received"}))
        sys.exit(0)

    data = json.loads(raw)
    features = data["features"]

    # 🔑 FIX: pad / trim features to match training shape
    EXPECTED_FEATURES = 42

    if len(features) < EXPECTED_FEATURES:
        features = features + [0] * (EXPECTED_FEATURES - len(features))

    features = features[:EXPECTED_FEATURES]

    features = np.array(features).reshape(1, -1)

    prediction = model.predict(features)[0]

    print(json.dumps({
        "prediction": "Attack" if prediction == 1 else "Normal"
    }))
    sys.stdout.flush()

except Exception as e:
    print(json.dumps({"error": str(e)}))
    sys.stdout.flush()
