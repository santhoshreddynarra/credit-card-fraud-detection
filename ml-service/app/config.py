"""Configuration and dataset schema constants for the FraudShield ML service."""

import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

# Server settings
HOST = os.getenv("HOST", "0.0.0.0")
PORT = int(os.getenv("PORT", "5000"))
ENV = os.getenv("ENV", "development")

# CORS origins permitted to call the ML service (typically the Express backend)
_raw_origins = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:8000,http://127.0.0.1:8000",
)
ALLOWED_ORIGINS = [origin.strip() for origin in _raw_origins.split(",") if origin.strip()]

# Directory reserved for serialized model artifacts (Phase 2+)
ARTIFACTS_DIR = Path(os.getenv("ARTIFACTS_DIR", str(BASE_DIR / "app" / "artifacts")))
if not ARTIFACTS_DIR.is_absolute():
    ARTIFACTS_DIR = BASE_DIR / ARTIFACTS_DIR

# Kaggle Credit Card Fraud Detection dataset schema (mlg-ulb/creditcardfraud)
# V1-V28 are anonymized PCA-transformed features. Class is target-only and never an input.
TIME_COLUMN = "Time"
AMOUNT_COLUMN = "Amount"
PCA_COLUMNS = [f"V{i}" for i in range(1, 29)]
FEATURE_COLUMNS = [TIME_COLUMN, *PCA_COLUMNS, AMOUNT_COLUMN]
TARGET_COLUMN = "Class"
