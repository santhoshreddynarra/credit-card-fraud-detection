"""End-to-end training orchestrator for all FraudShield ML models."""

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from app.config import ARTIFACTS_DIR, METRICS_DIR
from app.evaluation.plots import (
    save_model_comparison_plot,
    save_pr_curves_plot,
    save_roc_curves_plot,
)
from app.prediction.registry import ModelRegistry
from app.preprocessing.loader import load_dataset
from app.preprocessing.pipeline import prepare_train_test_split
from app.preprocessing.validator import validate_training_dataset
from app.training.logistic_regression import train_logistic_regression
from app.training.random_forest import train_random_forest
from app.training.xgboost_model import train_xgboost


def run_training_pipeline(
    dataset_path: Optional[Path] = None,
    artifacts_dir: Optional[Path] = None,
    remove_duplicates: bool = True,
) -> Dict[str, Any]:
    """Load dataset, validate schema, train all 3 models, and save comparison artifacts."""
    root_artifacts = Path(artifacts_dir) if artifacts_dir is not None else ARTIFACTS_DIR
    metrics_dir = root_artifacts / "metrics" if artifacts_dir is not None else METRICS_DIR
    metrics_dir.mkdir(parents=True, exist_ok=True)

    raw_df = load_dataset(dataset_path)
    validation_report = validate_training_dataset(raw_df)
    split = prepare_train_test_split(raw_df, remove_duplicates=remove_duplicates)

    results = [
        train_logistic_regression(split, artifacts_dir=root_artifacts),
        train_random_forest(split, artifacts_dir=root_artifacts),
        train_xgboost(split, artifacts_dir=root_artifacts),
    ]

    model_curves: Dict[str, Tuple[np.ndarray, np.ndarray]] = {}
    comparison_rows: List[Dict[str, Any]] = []
    y_test_arr = split.y_test.to_numpy(dtype=int)

    for res in results:
        display_name = res["display_name"]
        test_m = res["metrics"]["test_metrics"]
        train_m = res["metrics"]["train_metrics"]
        model_curves[display_name] = (y_test_arr, res["y_test_proba"])

        comparison_rows.append(
            {
                "model_name": res["model_name"],
                "display_name": display_name,
                "training_duration_seconds": res["metadata"]["training_duration_seconds"],
                "imbalance_strategy": res["metadata"]["imbalance_strategy"],
                "accuracy": test_m["accuracy"],
                "precision": test_m["precision"],
                "recall": test_m["recall"],
                "f1_score": test_m["f1_score"],
                "roc_auc": test_m["roc_auc"],
                "pr_auc": test_m["pr_auc"],
                "confusion_matrix": test_m["confusion_matrix"],
                "train_metrics": train_m,
                "test_metrics": test_m,
            }
        )

    roc_path = save_roc_curves_plot(model_curves, metrics_dir / "roc_curves.png")
    pr_path = save_pr_curves_plot(model_curves, metrics_dir / "pr_curves.png")
    comp_plot_path = save_model_comparison_plot(comparison_rows, metrics_dir / "model_comparison.png")

    summary = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "dataset_validation": validation_report.to_dict(),
        "split_summary": split.summary(),
        "models": comparison_rows,
        "plots": {
            "roc_curves": roc_path.name,
            "pr_curves": pr_path.name,
            "model_comparison": comp_plot_path.name,
        },
    }

    summary_path = metrics_dir / "comparison_summary.json"
    with open(summary_path, "w", encoding="utf-8") as handle:
        json.dump(summary, handle, indent=2)

    registry = ModelRegistry(artifacts_dir=root_artifacts)
    summary["registered_models"] = registry.available_model_names()
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Train all FraudShield fraud detection models.")
    parser.add_argument("--dataset", type=Path, default=None, help="Path to creditcard.csv")
    parser.add_argument("--artifacts-dir", type=Path, default=None, help="Output artifacts directory")
    parser.add_argument(
        "--keep-duplicates",
        action="store_true",
        help="Keep exact duplicate rows instead of deduplicating before splitting",
    )
    args = parser.parse_args()

    summary = run_training_pipeline(
        dataset_path=args.dataset,
        artifacts_dir=args.artifacts_dir,
        remove_duplicates=not args.keep_duplicates,
    )

    print("Registered models:", summary["registered_models"])
    for model in summary["models"]:
        tm = model["test_metrics"]
        trm = model["train_metrics"]
        print(
            f"[{model['model_name']}] "
            f"TEST -> Acc={tm['accuracy']:.4f} Prec={tm['precision']:.4f} Rec={tm['recall']:.4f} "
            f"F1={tm['f1_score']:.4f} ROC-AUC={tm['roc_auc']:.4f} PR-AUC={tm['pr_auc']:.4f} | "
            f"TRAIN -> F1={trm['f1_score']:.4f} PR-AUC={trm['pr_auc']:.4f}"
        )


if __name__ == "__main__":
    main()
