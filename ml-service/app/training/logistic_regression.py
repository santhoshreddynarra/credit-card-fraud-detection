"""Logistic Regression model trainer with balanced class weighting."""

from pathlib import Path
from typing import Any, Dict, Optional

from sklearn.linear_model import LogisticRegression

from app.config import RANDOM_STATE
from app.preprocessing.pipeline import PreparedSplit
from app.training.common import train_evaluate_and_save_model


def train_logistic_regression(
    split: PreparedSplit,
    artifacts_dir: Optional[Path] = None,
    random_state: int = RANDOM_STATE,
) -> Dict[str, Any]:
    """Train, evaluate, and save a class-weighted Logistic Regression pipeline."""
    estimator = LogisticRegression(
        class_weight="balanced",
        max_iter=1000,
        solver="lbfgs",
        random_state=random_state,
    )

    return train_evaluate_and_save_model(
        model_name="logistic_regression",
        estimator=estimator,
        split=split,
        algorithm="sklearn.linear_model.LogisticRegression",
        imbalance_strategy="class_weight='balanced'",
        artifacts_dir=artifacts_dir,
    )
