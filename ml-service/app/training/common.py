"""Shared training, evaluation, and artifact persistence utilities."""

import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

import joblib
from sklearn.pipeline import Pipeline

from app.config import (
    ARTIFACTS_DIR,
    DEFAULT_DECISION_THRESHOLD,
    FEATURE_COLUMNS,
    METRICS_DIR,
    MODEL_DISPLAY_NAMES,
)
from app.evaluation.metrics import evaluate_model_splits
from app.evaluation.plots import save_confusion_matrix_plot
from app.preprocessing.pipeline import PreparedSplit, build_feature_preprocessor


def train_evaluate_and_save_model(
    model_name: str,
    estimator: Any,
    split: PreparedSplit,
    algorithm: str,
    imbalance_strategy: str,
    artifacts_dir: Optional[Path] = None,
    threshold: float = DEFAULT_DECISION_THRESHOLD,
) -> Dict[str, Any]:
    """Fit a preprocessing+model Pipeline on training data, evaluate splits, and persist artifacts."""
    root_artifacts = Path(artifacts_dir) if artifacts_dir is not None else ARTIFACTS_DIR
    model_dir = root_artifacts / model_name
    metrics_dir = root_artifacts / "metrics" if artifacts_dir is not None else METRICS_DIR
    model_dir.mkdir(parents=True, exist_ok=True)
    metrics_dir.mkdir(parents=True, exist_ok=True)

    display_name = MODEL_DISPLAY_NAMES.get(model_name, model_name)

    pipeline = Pipeline(
        steps=[
            ("preprocessor", build_feature_preprocessor()),
            ("classifier", estimator),
        ]
    )

    start_time = time.perf_counter()
    pipeline.fit(split.X_train, split.y_train)
    training_duration_sec = round(time.perf_counter() - start_time, 4)

    eval_result = evaluate_model_splits(
        pipeline=pipeline,
        X_train=split.X_train,
        y_train=split.y_train,
        X_test=split.X_test,
        y_test=split.y_test,
        threshold=threshold,
    )

    cm_plot_path = metrics_dir / f"confusion_matrix_{model_name}.png"
    save_confusion_matrix_plot(
        cm_matrix=eval_result["test_metrics"]["confusion_matrix"]["matrix"],
        model_display_name=display_name,
        output_path=cm_plot_path,
    )

    pipeline_path = model_dir / "model_pipeline.joblib"
    joblib.dump(pipeline, pipeline_path)

    metadata = {
        "model_name": model_name,
        "display_name": display_name,
        "algorithm": algorithm,
        "imbalance_strategy": imbalance_strategy,
        "feature_names": list(FEATURE_COLUMNS),
        "feature_count": len(FEATURE_COLUMNS),
        "decision_threshold": threshold,
        "training_duration_seconds": training_duration_sec,
        "split_summary": split.summary(),
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }

    metrics_payload = {
        "model_name": model_name,
        "display_name": display_name,
        "threshold": threshold,
        "train_metrics": eval_result["train_metrics"],
        "test_metrics": eval_result["test_metrics"],
        "confusion_matrix_plot": str(cm_plot_path.name),
    }

    with open(model_dir / "metadata.json", "w", encoding="utf-8") as handle:
        json.dump(metadata, handle, indent=2)

    with open(model_dir / "metrics.json", "w", encoding="utf-8") as handle:
        json.dump(metrics_payload, handle, indent=2)

    return {
        "model_name": model_name,
        "display_name": display_name,
        "pipeline_path": str(pipeline_path),
        "metadata": metadata,
        "metrics": metrics_payload,
        "y_test_proba": eval_result["y_test_proba"],
    }
