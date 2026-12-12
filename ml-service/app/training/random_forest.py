"""Random Forest model trainer with balanced subsample class weighting."""

from pathlib import Path
from typing import Any, Dict, Optional

from sklearn.ensemble import RandomForestClassifier

from app.config import RANDOM_STATE
from app.preprocessing.pipeline import PreparedSplit
from app.training.common import train_evaluate_and_save_model


def train_random_forest(
    split: PreparedSplit,
    artifacts_dir: Optional[Path] = None,
    random_state: int = RANDOM_STATE,
    n_estimators: int = 150,
    max_depth: Optional[int] = 16,
) -> Dict[str, Any]:
    """Train, evaluate, and save a class-weighted Random Forest pipeline."""
    estimator = RandomForestClassifier(
        n_estimators=n_estimators,
        max_depth=max_depth,
        min_samples_leaf=2,
        class_weight="balanced_subsample",
        n_jobs=-1,
        random_state=random_state,
    )

    return train_evaluate_and_save_model(
        model_name="random_forest",
        estimator=estimator,
        split=split,
        algorithm="sklearn.ensemble.RandomForestClassifier",
        imbalance_strategy="class_weight='balanced_subsample'",
        artifacts_dir=artifacts_dir,
    )
