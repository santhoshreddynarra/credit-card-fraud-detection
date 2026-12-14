"""Model evaluation analytics including held-out ROC/PR curves and confusion matrices."""

import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from sklearn.metrics import precision_recall_curve, roc_curve

from app.config import DEFAULT_DATASET_PATH, resolve_decision_threshold
from app.prediction.registry import ModelRegistry
from app.preprocessing.loader import load_dataset
from app.preprocessing.pipeline import prepare_train_test_split


@lru_cache(maxsize=2)
def _load_held_out_test_split(dataset_path_str: str) -> Tuple[Any, np.ndarray]:
    """Load and cache the exact deduplicated 20% stratified test split used in Phase 2."""
    df = load_dataset(Path(dataset_path_str))
    split = prepare_train_test_split(df, remove_duplicates=True)
    return split.X_test, split.y_test.to_numpy(dtype=int)


def _downsample_curve(
    x_vals: np.ndarray,
    y_vals: np.ndarray,
    thresholds: np.ndarray,
    min_step: float = 0.012,
    max_points: int = 160,
) -> List[Dict[str, float]]:
    """Sample curve points along geometric changes in (x, y) so sharp bends are preserved."""
    n = len(x_vals)
    if n == 0:
        return []

    selected_indices: List[int] = [0]
    last_x = float(x_vals[0])
    last_y = float(y_vals[0])

    for idx in range(1, n - 1):
        cx = float(x_vals[idx])
        cy = float(y_vals[idx])
        if abs(cx - last_x) >= min_step or abs(cy - last_y) >= min_step:
            selected_indices.append(idx)
            last_x = cx
            last_y = cy

    if n > 1 and selected_indices[-1] != n - 1:
        selected_indices.append(n - 1)

    if len(selected_indices) > max_points:
        pick = np.unique(np.linspace(0, len(selected_indices) - 1, max_points, dtype=int))
        selected_indices = [selected_indices[i] for i in pick]

    points: List[Dict[str, float]] = []
    for idx in selected_indices:
        thr = float(thresholds[idx]) if idx < len(thresholds) else 1.0
        if not np.isfinite(thr):
            thr = 1.0
        points.append(
            {
                "x": round(float(x_vals[idx]), 5),
                "y": round(float(y_vals[idx]), 5),
                "threshold": round(thr, 5),
            }
        )
    return points


@lru_cache(maxsize=16)
def _compute_cached_curves_for_model(
    model_name: str,
    trained_at: str,
    artifacts_dir_str: str,
    dataset_path_str: str,
) -> Dict[str, Any]:
    registry = ModelRegistry(artifacts_dir=Path(artifacts_dir_str))
    bundle = registry.get_model_bundle(model_name)
    X_test, y_test = _load_held_out_test_split(dataset_path_str)

    y_proba = bundle.pipeline.predict_proba(X_test)[:, 1]

    fpr, tpr, roc_thr = roc_curve(y_test, y_proba)
    precision, recall, pr_thr = precision_recall_curve(y_test, y_proba)

    # Sort PR points by ascending recall (breaking ties by descending precision)
    pr_order = np.lexsort((-precision, recall))
    recall_sorted = recall[pr_order]
    precision_sorted = precision[pr_order]
    pr_thr_aligned = np.append(pr_thr, 1.0)[pr_order]

    roc_points = [
        {"fpr": p["x"], "tpr": p["y"], "threshold": p["threshold"]}
        for p in _downsample_curve(fpr, tpr, roc_thr)
    ]
    pr_points = [
        {"recall": p["x"], "precision": p["y"], "threshold": p["threshold"]}
        for p in _downsample_curve(recall_sorted, precision_sorted, pr_thr_aligned)
    ]

    return {
        "roc_curve": roc_points,
        "pr_curve": pr_points,
        "baseline_fraud_rate": round(float(np.mean(y_test)), 6),
    }


def _compute_cm_rates(cm: Dict[str, Any]) -> Dict[str, float]:
    tn = int(cm.get("tn", 0))
    fp = int(cm.get("fp", 0))
    fn = int(cm.get("fn", 0))
    tp = int(cm.get("tp", 0))

    tpr = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    fpr = fp / (fp + tn) if (fp + tn) > 0 else 0.0
    tnr = tn / (tn + fp) if (tn + fp) > 0 else 0.0
    fnr = fn / (fn + tp) if (fn + tp) > 0 else 0.0

    return {
        "true_positive_rate": round(tpr, 6),
        "false_positive_rate": round(fpr, 6),
        "true_negative_rate": round(tnr, 6),
        "false_negative_rate": round(fnr, 6),
    }


def get_model_confusion_matrix_analytics(
    model_name: str,
    registry: ModelRegistry,
) -> Dict[str, Any]:
    """Return confusion matrix counts and classification error rates for a model."""
    bundle = registry.get_model_bundle(model_name)
    test_metrics = bundle.metrics.get("test_metrics", {})
    train_metrics = bundle.metrics.get("train_metrics", {})
    test_cm = test_metrics.get("confusion_matrix", {})
    train_cm = train_metrics.get("confusion_matrix", {})

    return {
        "model_name": bundle.model_name,
        "display_name": bundle.display_name,
        "threshold": resolve_decision_threshold(
            model_name=bundle.model_name,
            bundle_default=float(bundle.metadata.get("decision_threshold", 0.5)),
        ),
        "test_confusion_matrix": test_cm,
        "train_confusion_matrix": train_cm,
        "rates": _compute_cm_rates(test_cm),
        "test_metrics": test_metrics,
    }


@lru_cache(maxsize=2)
def _load_curves_snapshot(snapshot_path_str: str) -> Dict[str, Any]:
    with open(snapshot_path_str, "r", encoding="utf-8") as handle:
        data = json.load(handle)
    return data if isinstance(data, dict) else {}


def get_single_model_analytics(
    model_name: str,
    registry: ModelRegistry,
    dataset_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Return full saved metrics, metadata, confusion matrix, and ROC/PR curves for one model."""
    bundle = registry.get_model_bundle(model_name)
    resolved_dataset = Path(dataset_path) if dataset_path is not None else DEFAULT_DATASET_PATH

    curves: Dict[str, Any] = {
        "roc_curve": [],
        "pr_curve": [],
        "baseline_fraud_rate": None,
        "curves_available": False,
    }

    trained_at = str(bundle.metadata.get("trained_at", ""))
    if resolved_dataset.exists():
        computed = _compute_cached_curves_for_model(
            model_name=bundle.model_name,
            trained_at=trained_at,
            artifacts_dir_str=str(registry.artifacts_dir.resolve()),
            dataset_path_str=str(resolved_dataset.resolve()),
        )
        curves = {**computed, "curves_available": True}
    elif dataset_path is None:
        snapshot_path = registry.artifacts_dir / "metrics" / "evaluation_curves_snapshot.json"
        if snapshot_path.exists():
            snap = _load_curves_snapshot(str(snapshot_path.resolve()))
            model_snap = (snap.get("models") or {}).get(bundle.model_name)
            if isinstance(model_snap, dict) and (
                not model_snap.get("trained_at") or model_snap.get("trained_at") == trained_at
            ):
                curves = {
                    "roc_curve": model_snap.get("roc_curve", []),
                    "pr_curve": model_snap.get("pr_curve", []),
                    "baseline_fraud_rate": model_snap.get("baseline_fraud_rate"),
                    "curves_available": bool(model_snap.get("roc_curve") and model_snap.get("pr_curve")),
                }

    test_metrics = bundle.metrics.get("test_metrics", {})
    return {
        "model_name": bundle.model_name,
        "display_name": bundle.display_name,
        "metadata": bundle.metadata,
        "train_metrics": bundle.metrics.get("train_metrics", {}),
        "test_metrics": test_metrics,
        "confusion_matrix": test_metrics.get("confusion_matrix", {}),
        "rates": _compute_cm_rates(test_metrics.get("confusion_matrix", {})),
        **curves,
    }


def get_all_models_analytics(
    registry: ModelRegistry,
    dataset_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Return comparison metrics, confusion matrices, and ROC/PR curves for all loaded models."""
    models_list: List[Dict[str, Any]] = []
    baseline_fraud_rate: Optional[float] = None

    for model_name in registry.available_model_names():
        item = get_single_model_analytics(model_name, registry=registry, dataset_path=dataset_path)
        if item.get("baseline_fraud_rate") is not None:
            baseline_fraud_rate = item["baseline_fraud_rate"]
        models_list.append(
            {
                "model_name": item["model_name"],
                "display_name": item["display_name"],
                "algorithm": item["metadata"].get("algorithm"),
                "imbalance_strategy": item["metadata"].get("imbalance_strategy"),
                "decision_threshold": resolve_decision_threshold(
                    model_name=item["model_name"],
                    bundle_default=float(item["metadata"].get("decision_threshold", 0.5)),
                ),
                "training_duration_seconds": item["metadata"].get("training_duration_seconds"),
                "trained_at": item["metadata"].get("trained_at"),
                "test_metrics": item["test_metrics"],
                "train_metrics": item["train_metrics"],
                "confusion_matrix": item["confusion_matrix"],
                "rates": item["rates"],
                "roc_curve": item["roc_curve"],
                "pr_curve": item["pr_curve"],
                "curves_available": item["curves_available"],
            }
        )

    return {
        "total_models": len(models_list),
        "baseline_fraud_rate": baseline_fraud_rate,
        "models": models_list,
        "load_errors": registry.load_errors,
    }
