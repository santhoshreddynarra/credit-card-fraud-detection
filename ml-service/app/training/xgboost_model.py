"""XGBoost model trainer using training-split scale_pos_weight for imbalance handling."""

from pathlib import Path
from typing import Any, Dict, Optional

from xgboost import XGBClassifier

from app.config import RANDOM_STATE
from app.preprocessing.pipeline import PreparedSplit
from app.training.common import train_evaluate_and_save_model


def compute_scale_pos_weight(split: PreparedSplit) -> float:
    """Compute negative/positive class ratio strictly from y_train."""
    neg_count = int((split.y_train == 0).sum())
    pos_count = int((split.y_train == 1).sum())
    if pos_count == 0:
        raise ValueError("Cannot compute scale_pos_weight when y_train contains 0 positive samples.")
    return round(neg_count / pos_count, 4)


def train_xgboost(
    split: PreparedSplit,
    artifacts_dir: Optional[Path] = None,
    random_state: int = RANDOM_STATE,
    n_estimators: int = 200,
    max_depth: int = 6,
) -> Dict[str, Any]:
    """Train, evaluate, and save an XGBoost classifier pipeline."""
    scale_pos_weight = compute_scale_pos_weight(split)

    estimator = XGBClassifier(
        n_estimators=n_estimators,
        max_depth=max_depth,
        learning_rate=0.1,
        subsample=0.8,
        colsample_bytree=0.8,
        scale_pos_weight=scale_pos_weight,
        eval_metric="aucpr",
        tree_method="hist",
        n_jobs=-1,
        random_state=random_state,
    )

    return train_evaluate_and_save_model(
        model_name="xgboost",
        estimator=estimator,
        split=split,
        algorithm="xgboost.XGBClassifier",
        imbalance_strategy=f"scale_pos_weight={scale_pos_weight}",
        artifacts_dir=artifacts_dir,
    )
