import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder
from sklearn.metrics import classification_report
import joblib 
import pickle

# Load dataset
data = pd.read_csv("data/KDDTrain+.txt", header=None)

# Features and labels
X = data.iloc[:, :-1]
y = data.iloc[:, -1]

# Convert multi-class attacks to binary classification
y = y.apply(lambda x: "normal" if x == "normal" else "attack")

# Encode categorical columns
for col in X.columns:
    if X[col].dtype == 'object':
        X[col] = LabelEncoder().fit_transform(X[col])

# Split data
X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, random_state=42
)

# Train model
model = RandomForestClassifier(n_estimators=100, random_state=42)
model.fit(X_train, y_train)

# Evaluate
predictions = model.predict(X_test)
print(classification_report(y_test, predictions))
with open("ml_service/netsentinel_model.pkl", "wb") as f:
    pickle.dump(model, f)
    
# Save trained model
joblib.dump(model, "netsentinel_model.pkl")
print("Model saved successfully as netsentinel_model.pkl")
