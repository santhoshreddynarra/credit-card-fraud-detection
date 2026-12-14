"""Internal single and batch fraud prediction functions backed by ModelRegistry."""

from typing import Any, Dict, List, Optional, Sequence, Union

import numpy as np
import pandas as pd

from app.config import (
    DEFAULT_DECISION_THRESHOLD,
    FEATURE_COLUMNS,
    RISK_THRESHOLD_HIGH,
    RISK_THRESHOLD_MEDIUM,
    RISK_THRESHOLDS_NOTE,
    TARGET_COLUMN,
    resolve_decision_threshold,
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
    threshold: Optional[float] = None,
) -> Dict[str, Any]:
    """Run single-transaction inference using a loaded model from ModelRegistry."""
    active_registry = registry if registry is not None else ModelRegistry()
    bundle = active_registry.get_model_bundle(model_name)

    input_df = _coerce_single_input_to_dataframe(features)
    bundle_default = float(bundle.metadata.get("decision_threshold", DEFAULT_DECISION_THRESHOLD))
    active_threshold = resolve_decision_threshold(
        model_name=bundle.model_name,
        explicit_threshold=threshold,
        bundle_default=bundle_default,
    )

    proba = float(bundle.pipeline.predict_proba(input_df)[0, 1])
    prediction = int(proba >= active_threshold)

    return {
        "model_name": bundle.model_name,
        "display_name": bundle.display_name,
        "prediction": prediction,
        "is_fraud": bool(prediction == 1),
        "fraud_probability": round(proba, 6),
        "risk_level": classify_risk_level(proba),
        "threshold": active_threshold,
        "risk_thresholds_note": RISK_THRESHOLDS_NOTE,
    }


def predict_batch(
    df: pd.DataFrame,
    model_name: str,
    registry: Optional[ModelRegistry] = None,
    threshold: Optional[float] = None,
) -> Dict[str, Any]:
    """Run batch inference on a DataFrame of transactions using a registered model."""
    active_registry = registry if registry is not None else ModelRegistry()
    bundle = active_registry.get_model_bundle(model_name)

    validated_df = validate_inference_dataframe(df)
    bundle_default = float(bundle.metadata.get("decision_threshold", DEFAULT_DECISION_THRESHOLD))
    active_threshold = resolve_decision_threshold(
        model_name=bundle.model_name,
        explicit_threshold=threshold,
        bundle_default=bundle_default,
    )

    probabilities = np.asarray(bundle.pipeline.predict_proba(validated_df)[:, 1], dtype=float)
    pred_labels = (probabilities >= active_threshold).astype(int)
    fraud_count = int(np.sum(pred_labels == 1))
    total = int(len(probabilities))
    legitimate_count = total - fraud_count

    high_count = int(np.sum(probabilities >= RISK_THRESHOLD_HIGH))
    medium_count = int(np.sum((probabilities >= RISK_THRESHOLD_MEDIUM) & (probabilities < RISK_THRESHOLD_HIGH)))
    low_count = total - high_count - medium_count
    risk_level_counts = {"LOW": low_count, "MEDIUM": medium_count, "HIGH": high_count}

    predictions: List[Dict[str, Any]] = [
        {
            "row_index": idx,
            "prediction": int(pred_labels[idx]),
            "is_fraud": bool(pred_labels[idx] == 1),
            "fraud_probability": round(float(probabilities[idx]), 6),
            "risk_level": classify_risk_level(float(probabilities[idx])),
        }
        for idx in range(total)
    ]

    return {
        "model_name": bundle.model_name,
        "display_name": bundle.display_name,
        "threshold": active_threshold,
        "total_processed": total,
        "total_transactions": total,
        "fraud_count": fraud_count,
        "legitimate_count": legitimate_count,
        "fraud_rate": round(fraud_count / total, 6) if total > 0 else 0.0,
        "risk_level_counts": risk_level_counts,
        "predictions": predictions,
        "risk_thresholds_note": RISK_THRESHOLDS_NOTE,
    }
