"""Internal single and batch fraud prediction functions backed by ModelRegistry."""

from typing import Any, Dict, List, Optional, Sequence, Union

import pandas as pd

from app.config import (
    DEFAULT_DECISION_THRESHOLD,
    FEATURE_COLUMNS,
    RISK_THRESHOLD_HIGH,
    RISK_THRESHOLD_MEDIUM,
    RISK_THRESHOLDS_NOTE,
    TARGET_COLUMN,
)
from app.prediction.registry import ModelRegistry
from app.preprocessing.validator import DatasetValidationError, validate_inference_dataframe


def classify_risk_level(fraud_probability: float) -> str:
    """Map predicted fraud probability in [0, 1] to a categorical risk level.

    Uses configurable demonstration thresholds (RISK_THRESHOLD_MEDIUM /
    RISK_THRESHOLD_HIGH) and does not represent banking or regulatory standards.
    """
    if fraud_probability >= RISK_THRESHOLD_HIGH:
        return "HIGH"
    if fraud_probability >= RISK_THRESHOLD_MEDIUM:
        return "MEDIUM"
    return "LOW"


def _coerce_single_input_to_dataframe(features: Union[Dict[str, Any], Sequence[Any]]) -> pd.DataFrame:
    if isinstance(features, dict):
        cleaned = {k: v for k, v in features.items() if k != TARGET_COLUMN}
        missing = [col for col in FEATURE_COLUMNS if col not in cleaned]
        if missing:
            raise DatasetValidationError(f"Missing required feature(s): {missing}")
        row = {col: cleaned[col] for col in FEATURE_COLUMNS}
        return validate_inference_dataframe(pd.DataFrame([row]))

    if isinstance(features, (list, tuple)):
        if len(features) != len(FEATURE_COLUMNS):
            raise DatasetValidationError(
                f"Expected exactly {len(FEATURE_COLUMNS)} features in order {FEATURE_COLUMNS}, "
                f"received {len(features)}."
            )
        row = dict(zip(FEATURE_COLUMNS, features))
        return validate_inference_dataframe(pd.DataFrame([row]))

    raise DatasetValidationError(
        "Single prediction input must be a dictionary of features or an ordered sequence of 30 values."
    )


def predict_single(
    features: Union[Dict[str, Any], Sequence[Any]],
    model_name: str,
    registry: Optional[ModelRegistry] = None,
) -> Dict[str, Any]:
    """Run single-transaction inference using a loaded model from ModelRegistry."""
    active_registry = registry if registry is not None else ModelRegistry()
    bundle = active_registry.get_model_bundle(model_name)

    input_df = _coerce_single_input_to_dataframe(features)
    threshold = float(bundle.metadata.get("decision_threshold", DEFAULT_DECISION_THRESHOLD))

    proba = float(bundle.pipeline.predict_proba(input_df)[0, 1])
    prediction = int(proba >= threshold)

    return {
        "model_name": bundle.model_name,
        "display_name": bundle.display_name,
        "prediction": prediction,
        "is_fraud": bool(prediction == 1),
        "fraud_probability": round(proba, 6),
        "risk_level": classify_risk_level(proba),
        "threshold": threshold,
        "risk_thresholds_note": RISK_THRESHOLDS_NOTE,
    }


def predict_batch(
    df: pd.DataFrame,
    model_name: str,
    registry: Optional[ModelRegistry] = None,
) -> Dict[str, Any]:
    """Run batch inference on a DataFrame of transactions using a registered model."""
    active_registry = registry if registry is not None else ModelRegistry()
    bundle = active_registry.get_model_bundle(model_name)

    validated_df = validate_inference_dataframe(df)
    threshold = float(bundle.metadata.get("decision_threshold", DEFAULT_DECISION_THRESHOLD))

    probabilities = bundle.pipeline.predict_proba(validated_df)[:, 1]
    predictions: List[Dict[str, Any]] = []
    fraud_count = 0
    risk_level_counts = {"LOW": 0, "MEDIUM": 0, "HIGH": 0}

    for idx, raw_proba in enumerate(probabilities):
        proba = float(raw_proba)
        pred = int(proba >= threshold)
        risk_level = classify_risk_level(proba)
        if pred == 1:
            fraud_count += 1
        risk_level_counts[risk_level] += 1

        predictions.append(
            {
                "row_index": idx,
                "prediction": pred,
                "is_fraud": bool(pred == 1),
                "fraud_probability": round(proba, 6),
                "risk_level": risk_level,
            }
        )

    total = len(predictions)
    legitimate_count = total - fraud_count

    return {
        "model_name": bundle.model_name,
        "display_name": bundle.display_name,
        "threshold": threshold,
        "total_processed": total,
        "total_transactions": total,
        "fraud_count": fraud_count,
        "legitimate_count": legitimate_count,
        "fraud_rate": round(fraud_count / total, 6) if total > 0 else 0.0,
        "risk_level_counts": risk_level_counts,
        "predictions": predictions,
        "risk_thresholds_note": RISK_THRESHOLDS_NOTE,
    }
