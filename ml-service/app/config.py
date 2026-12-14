"""Configuration and dataset schema constants for the FraudShield ML service."""

import os
import re
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

# Server settings
HOST = os.getenv("HOST", "0.0.0.0")
PORT = int(os.getenv("PORT", "5000"))
ENV = os.getenv("ENV", "development")
ML_SERVICE_API_KEY = os.getenv("ML_SERVICE_API_KEY", "").strip()
MODEL_NAME_PATTERN = re.compile(r"^[a-z0-9_]{1,64}$")

# CORS origins permitted to call the ML service (typically the Express backend)
_default_origins = (
    ""
    if ENV == "production"
    else "http://localhost:8000,http://127.0.0.1:8000"
)
_raw_origins = os.getenv("ALLOWED_ORIGINS", _default_origins)
ALLOWED_ORIGINS = [origin.strip() for origin in _raw_origins.split(",") if origin.strip()]

# Data and artifact paths
DATA_DIR = Path(os.getenv("DATA_DIR", str(BASE_DIR / "data")))
if not DATA_DIR.is_absolute():
    DATA_DIR = BASE_DIR / DATA_DIR

DEFAULT_DATASET_PATH = Path(
    os.getenv("DATASET_PATH", str(DATA_DIR / "creditcard.csv"))
)
if not DEFAULT_DATASET_PATH.is_absolute():
    DEFAULT_DATASET_PATH = BASE_DIR / DEFAULT_DATASET_PATH

ARTIFACTS_DIR = Path(os.getenv("ARTIFACTS_DIR", str(BASE_DIR / "app" / "artifacts")))
if not ARTIFACTS_DIR.is_absolute():
    ARTIFACTS_DIR = BASE_DIR / ARTIFACTS_DIR

ARTIFACTS_BUNDLE_URL = os.getenv("ARTIFACTS_BUNDLE_URL", "").strip()
METRICS_DIR = ARTIFACTS_DIR / "metrics"

# Kaggle Credit Card Fraud Detection dataset schema (mlg-ulb/creditcardfraud)
# V1-V28 are anonymized PCA-transformed features. Class is target-only and never an input.
TIME_COLUMN = "Time"
AMOUNT_COLUMN = "Amount"
PCA_COLUMNS = [f"V{i}" for i in range(1, 29)]
FEATURE_COLUMNS = [TIME_COLUMN, *PCA_COLUMNS, AMOUNT_COLUMN]
SCALED_COLUMNS = [TIME_COLUMN, AMOUNT_COLUMN]
TARGET_COLUMN = "Class"
EXPECTED_DATASET_COLUMNS = [*FEATURE_COLUMNS, TARGET_COLUMN]

# Training & model settings
RANDOM_STATE = 42
TEST_SIZE = 0.2
SUPPORTED_MODELS = ("logistic_regression", "random_forest", "xgboost")
MODEL_DISPLAY_NAMES = {
    "logistic_regression": "Logistic Regression",
    "random_forest": "Random Forest Classifier",
    "xgboost": "XGBoost Classifier",
}
DEFAULT_DECISION_THRESHOLD = 0.5


def resolve_decision_threshold(
    model_name: Optional[str] = None,
    explicit_threshold: Optional[float] = None,
    bundle_default: Optional[float] = None,
) -> float:
    """Resolve active binary decision threshold strictly within (0, 1).

    Precedence:
    1. Explicit per-request threshold override (validated in 0 < threshold < 1).
    2. Model-specific environment variable DECISION_THRESHOLD_<MODEL_NAME>.
    3. Global environment variable DECISION_THRESHOLD.
    4. Model artifact metadata threshold / DEFAULT_DECISION_THRESHOLD (0.5).
    """
    candidates = []
    if explicit_threshold is not None:
        candidates.append(("explicit request threshold", explicit_threshold))
    if model_name:
        env_key = f"DECISION_THRESHOLD_{model_name.upper()}"
        raw_model_thr = os.getenv(env_key, "").strip()
        if raw_model_thr:
            candidates.append((env_key, raw_model_thr))
    raw_global_thr = os.getenv("DECISION_THRESHOLD", "").strip()
    if raw_global_thr:
        candidates.append(("DECISION_THRESHOLD", raw_global_thr))

    for source_name, raw_val in candidates:
        try:
            parsed = float(raw_val)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"Invalid {source_name} value '{raw_val}': must be a number in (0, 1).") from exc
        if parsed != parsed or parsed <= 0.0 or parsed >= 1.0:
            raise ValueError(f"Invalid {source_name} value '{raw_val}': must be strictly between 0 and 1.")
        return round(parsed, 6)

    fallback = float(bundle_default) if bundle_default is not None else DEFAULT_DECISION_THRESHOLD
    if fallback <= 0.0 or fallback >= 1.0:
        return DEFAULT_DECISION_THRESHOLD
    return round(fallback, 6)


# Demonstration risk classification thresholds (not banking or regulatory standards)
RISK_THRESHOLD_MEDIUM = float(os.getenv("RISK_THRESHOLD_MEDIUM", "0.3"))
RISK_THRESHOLD_HIGH = float(os.getenv("RISK_THRESHOLD_HIGH", "0.7"))
RISK_THRESHOLDS_NOTE = (
    f"Demonstration risk thresholds (LOW < {RISK_THRESHOLD_MEDIUM}, "
    f"MEDIUM >= {RISK_THRESHOLD_MEDIUM} and < {RISK_THRESHOLD_HIGH}, "
    f"HIGH >= {RISK_THRESHOLD_HIGH}); not banking standards."
)
