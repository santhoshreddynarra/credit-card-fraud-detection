"""Classification evaluation metrics for imbalanced fraud detection."""

from typing import Any, Dict

import numpy as np
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)


def compute_classification_metrics(
    y_true: Any,
    y_proba: np.ndarray,
    threshold: float = 0.5,
) -> Dict[str, Any]:
    """Compute comprehensive binary classification metrics for fraud detection."""
    y_true_arr = np.asarray(y_true, dtype=int)
    y_proba_arr = np.asarray(y_proba, dtype=float)
    y_pred_arr = (y_proba_arr >= threshold).astype(int)

    cm = confusion_matrix(y_true_arr, y_pred_arr, labels=[0, 1])
    tn, fp, fn, tp = (int(cm[0, 0]), int(cm[0, 1]), int(cm[1, 0]), int(cm[1, 1]))

    unique_classes = np.unique(y_true_arr)
    has_both_classes = len(unique_classes) == 2

    roc_auc = float(roc_auc_score(y_true_arr, y_proba_arr)) if has_both_classes else None
    pr_auc = float(average_precision_score(y_true_arr, y_proba_arr)) if has_both_classes else None

    return {
        "accuracy": round(float(accuracy_score(y_true_arr, y_pred_arr)), 6),
        "precision": round(float(precision_score(y_true_arr, y_pred_arr, zero_division=0)), 6),
        "recall": round(float(recall_score(y_true_arr, y_pred_arr, zero_division=0)), 6),
        "f1_score": round(float(f1_score(y_true_arr, y_pred_arr, zero_division=0)), 6),
        "roc_auc": round(roc_auc, 6) if roc_auc is not None else None,
        "pr_auc": round(pr_auc, 6) if pr_auc is not None else None,
        "confusion_matrix": {
            "tn": tn,
            "fp": fp,
            "fn": fn,
            "tp": tp,
            "matrix": [[tn, fp], [fn, tp]],
        },
        "support": {
            "legitimate": int((y_true_arr == 0).sum()),
            "fraud": int((y_true_arr == 1).sum()),
            "total": int(len(y_true_arr)),
        },
    }


def evaluate_model_splits(
    pipeline: Any,
    X_train: Any,
    y_train: Any,
    X_test: Any,
    y_test: Any,
    threshold: float = 0.5,
) -> Dict[str, Any]:
    """Evaluate a fitted pipeline separately on training and test splits."""
    train_proba = pipeline.predict_proba(X_train)[:, 1]
    test_proba = pipeline.predict_proba(X_test)[:, 1]

    train_metrics = compute_classification_metrics(y_train, train_proba, threshold=threshold)
    test_metrics = compute_classification_metrics(y_test, test_proba, threshold=threshold)

    return {
        "threshold": threshold,
        "train_metrics": train_metrics,
        "test_metrics": test_metrics,
        "y_test_proba": test_proba,
    }
