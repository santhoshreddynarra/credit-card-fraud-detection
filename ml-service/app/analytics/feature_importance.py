"""Model-specific feature importance and linear coefficient explainability analysis."""

from typing import Any, Dict, List

import numpy as np

from app.config import PCA_COLUMNS, SCALED_COLUMNS
from app.prediction.registry import ModelRegistry


def _extract_transformed_feature_names(pipeline: Any) -> List[str]:
    preprocessor = pipeline.named_steps.get("preprocessor")
    if preprocessor is not None and hasattr(preprocessor, "get_feature_names_out"):
        try:
            return [str(col) for col in preprocessor.get_feature_names_out()]
        except Exception:
            pass
    return [*SCALED_COLUMNS, *PCA_COLUMNS]


def get_model_feature_importance(
    model_name: str,
    registry: ModelRegistry,
    top_n: int = 15,
) -> Dict[str, Any]:
    """Extract tree feature importance or linear log-odds coefficients for a loaded model."""
    bundle = registry.get_model_bundle(model_name)
    pipeline = bundle.pipeline
    classifier = pipeline.named_steps.get("classifier", pipeline)
    feature_names = _extract_transformed_feature_names(pipeline)

    items: List[Dict[str, Any]] = []

    if hasattr(classifier, "feature_importances_"):
        raw_scores = np.asarray(classifier.feature_importances_, dtype=float)
        total_score = float(np.sum(np.abs(raw_scores))) or 1.0
        for feat, val in zip(feature_names, raw_scores):
            norm = float(val) / total_score
            items.append(
                {
                    "feature": feat,
                    "importance": round(float(val), 6),
                    "importance_pct": round(norm * 100, 3),
                    "coefficient": None,
                    "direction": "model_split_importance",
                }
            )
        items.sort(key=lambda x: x["importance"], reverse=True)
        method = (
            "xgboost_gain_importance"
            if "xgboost" in model_name
            else "random_forest_impurity_importance"
        )
        is_tree_model = True
        signed_coefficients = False
        explanation = (
            f"{bundle.display_name} ranks features by how strongly splits on each variable "
            "reduce classification error across the ensemble. Higher importance means stronger "
            "reliance during model scoring, not causality."
        )
    elif hasattr(classifier, "coef_"):
        coefs = np.asarray(classifier.coef_[0], dtype=float)
        abs_coefs = np.abs(coefs)
        total_abs = float(np.sum(abs_coefs)) or 1.0
        for feat, coef, abs_val in zip(feature_names, coefs, abs_coefs):
            items.append(
                {
                    "feature": feat,
                    "importance": round(float(abs_val / total_abs), 6),
                    "importance_pct": round(float(abs_val / total_abs) * 100, 3),
                    "coefficient": round(float(coef), 6),
                    "direction": "increases_fraud_odds" if coef >= 0 else "decreases_fraud_odds",
                }
            )
        items.sort(key=lambda x: abs(float(x["coefficient"])), reverse=True)
        method = "logistic_regression_coefficients"
        is_tree_model = False
        signed_coefficients = True
        explanation = (
            "Logistic Regression assigns signed log-odds coefficients. Positive coefficients "
            "increase predicted fraud log-odds while negative coefficients decrease them "
            "(Time and Amount are standardized; V1-V28 are unscaled PCA features)."
        )
    else:
        raise ValueError(f"Model '{model_name}' does not expose feature importances or coefficients.")

    for rank, entry in enumerate(items, start=1):
        entry["rank"] = rank

    safe_top_n = max(1, min(int(top_n), len(items)))

    return {
        "model_name": bundle.model_name,
        "display_name": bundle.display_name,
        "method": method,
        "is_tree_model": is_tree_model,
        "signed_coefficients": signed_coefficients,
        "explanation": explanation,
        "pca_note": "V1-V28 are anonymized PCA-transformed features; original banking variable names are unknown.",
        "causality_note": (
            "Feature importance and regression coefficients describe model behavior and "
            "statistical association rather than causal mechanisms or univariate Pearson correlation."
        ),
        "shap_status": {
            "available": False,
            "note": "Optional per-prediction SHAP explainability is reserved for future work.",
        },
        "total_features": len(items),
        "top_features": items[:safe_top_n],
        "all_features": items,
    }
