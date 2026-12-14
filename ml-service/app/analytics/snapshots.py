"""Export and load compact, non-raw aggregate analytics snapshots for stateless cloud hosts."""

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

from app.analytics.dataset_analytics import _compute_feature_histogram, _load_and_cache_dataset_bundle
from app.analytics.model_analytics import _compute_cached_curves_for_model
from app.config import ARTIFACTS_DIR, DEFAULT_DATASET_PATH, FEATURE_COLUMNS, METRICS_DIR
from app.prediction.registry import ModelRegistry
from app.prediction.samples import (
    SAMPLE_SNAPSHOT_FILENAME,
    _load_test_split_samples,
    serialize_feature_row,
)

DATASET_SNAPSHOT_FILENAME = "dataset_analytics_snapshot.json"
CURVES_SNAPSHOT_FILENAME = "evaluation_curves_snapshot.json"
DEFAULT_SAMPLE_SNAPSHOT_LIMIT = 50


def export_dataset_analytics_snapshot(
    metrics_dir: Optional[Path] = None,
    dataset_path: Optional[Path] = None,
) -> Path:
    """Persist aggregate-only dataset stats, distributions, correlations, and histograms."""
    target_metrics_dir = Path(metrics_dir) if metrics_dir is not None else METRICS_DIR
    target_metrics_dir.mkdir(parents=True, exist_ok=True)
    resolved_dataset = Path(dataset_path) if dataset_path is not None else DEFAULT_DATASET_PATH

    bundle = _load_and_cache_dataset_bundle(str(resolved_dataset.resolve()))
    df = bundle["df"]
    feature_histograms = {
        feature: _compute_feature_histogram(df, feature) for feature in FEATURE_COLUMNS
    }

    payload: Dict[str, Any] = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": "creditcard.csv_aggregate_snapshot",
        "base_payload": bundle["base_payload"],
        "feature_histograms": feature_histograms,
    }

    output_path = target_metrics_dir / DATASET_SNAPSHOT_FILENAME
    with open(output_path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle)
    return output_path


def export_evaluation_curves_snapshot(
    artifacts_dir: Optional[Path] = None,
    metrics_dir: Optional[Path] = None,
    dataset_path: Optional[Path] = None,
) -> Path:
    """Persist downsampled held-out ROC & PR curves for all currently registered models."""
    resolved_artifacts = Path(artifacts_dir) if artifacts_dir is not None else ARTIFACTS_DIR
    target_metrics_dir = (
        Path(metrics_dir)
        if metrics_dir is not None
        else (resolved_artifacts / "metrics")
    )
    target_metrics_dir.mkdir(parents=True, exist_ok=True)
    resolved_dataset = Path(dataset_path) if dataset_path is not None else DEFAULT_DATASET_PATH

    registry = ModelRegistry(artifacts_dir=resolved_artifacts)
    models_curves: Dict[str, Any] = {}
    for model_name in registry.available_model_names():
        bundle = registry.get_model_bundle(model_name)
        trained_at = str(bundle.metadata.get("trained_at", ""))
        curves = _compute_cached_curves_for_model(
            model_name=model_name,
            trained_at=trained_at,
            artifacts_dir_str=str(resolved_artifacts.resolve()),
            dataset_path_str=str(resolved_dataset.resolve()),
        )
        models_curves[model_name] = {
            "trained_at": trained_at,
            **curves,
        }

    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": "held_out_test_split_curves_snapshot",
        "models": models_curves,
    }
    output_path = target_metrics_dir / CURVES_SNAPSHOT_FILENAME
    with open(output_path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle)
    return output_path


def export_sample_transactions_snapshot(
    metrics_dir: Optional[Path] = None,
    dataset_path: Optional[Path] = None,
    max_samples_per_class: int = DEFAULT_SAMPLE_SNAPSHOT_LIMIT,
) -> Path:
    """Persist a bounded pool of held-out test-split transactions with Class excluded."""
    if max_samples_per_class < 1:
        raise ValueError("max_samples_per_class must be at least 1.")

    target_metrics_dir = Path(metrics_dir) if metrics_dir is not None else METRICS_DIR
    target_metrics_dir.mkdir(parents=True, exist_ok=True)
    resolved_dataset = Path(dataset_path) if dataset_path is not None else DEFAULT_DATASET_PATH

    legit_df, fraud_df = _load_test_split_samples(str(resolved_dataset.resolve()))
    legit_samples = [
        serialize_feature_row(row)
        for row in legit_df.iloc[:max_samples_per_class].to_dict(orient="records")
    ]
    fraud_samples = [
        serialize_feature_row(row)
        for row in fraud_df.iloc[:max_samples_per_class].to_dict(orient="records")
    ]

    payload: Dict[str, Any] = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": "creditcard.csv_held_out_test_samples_snapshot",
        "source_split": "held_out_test_split",
        "class_excluded": True,
        "max_samples_per_class": max_samples_per_class,
        "counts": {
            "legitimate": len(legit_samples),
            "fraudulent": len(fraud_samples),
        },
        "samples": {
            "legitimate": legit_samples,
            "fraudulent": fraud_samples,
        },
    }
    output_path = target_metrics_dir / SAMPLE_SNAPSHOT_FILENAME
    with open(output_path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle)
    return output_path
