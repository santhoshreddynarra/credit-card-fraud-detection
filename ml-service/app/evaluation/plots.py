"""Matplotlib and Seaborn evaluation visualization generators."""

from pathlib import Path
from typing import Dict, List, Tuple

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import seaborn as sns
from sklearn.metrics import average_precision_score, precision_recall_curve, roc_auc_score, roc_curve


def save_confusion_matrix_plot(
    cm_matrix: List[List[int]],
    model_display_name: str,
    output_path: Path,
) -> Path:
    """Save a confusion matrix heatmap for test-set predictions."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fig, ax = plt.subplots(figsize=(5.5, 4.5))
    sns.heatmap(
        np.asarray(cm_matrix),
        annot=True,
        fmt="d",
        cmap="Blues",
        cbar=False,
        xticklabels=["Legitimate (0)", "Fraud (1)"],
        yticklabels=["Legitimate (0)", "Fraud (1)"],
        ax=ax,
    )
    ax.set_title(f"{model_display_name} — Test Confusion Matrix")
    ax.set_xlabel("Predicted Label")
    ax.set_ylabel("True Label")
    fig.tight_layout()
    fig.savefig(output_path, dpi=150)
    plt.close(fig)
    return output_path


def save_roc_curves_plot(
    model_curves: Dict[str, Tuple[np.ndarray, np.ndarray]],
    output_path: Path,
) -> Path:
    """Save combined ROC curves across evaluated models on the test set."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fig, ax = plt.subplots(figsize=(7, 5.5))

    for display_name, (y_true, y_proba) in model_curves.items():
        if len(np.unique(y_true)) < 2:
            continue
        fpr, tpr, _ = roc_curve(y_true, y_proba)
        auc_score = roc_auc_score(y_true, y_proba)
        ax.plot(fpr, tpr, linewidth=2, label=f"{display_name} (ROC-AUC = {auc_score:.4f})")

    ax.plot([0, 1], [0, 1], linestyle="--", color="gray", linewidth=1, label="Random Baseline")
    ax.set_title("Test Set ROC Curves")
    ax.set_xlabel("False Positive Rate")
    ax.set_ylabel("True Positive Rate")
    ax.legend(loc="lower right")
    ax.grid(alpha=0.25)
    fig.tight_layout()
    fig.savefig(output_path, dpi=150)
    plt.close(fig)
    return output_path


def save_pr_curves_plot(
    model_curves: Dict[str, Tuple[np.ndarray, np.ndarray]],
    output_path: Path,
) -> Path:
    """Save combined Precision-Recall curves across evaluated models on the test set."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fig, ax = plt.subplots(figsize=(7, 5.5))

    baseline_prevalence = None
    for display_name, (y_true, y_proba) in model_curves.items():
        if len(np.unique(y_true)) < 2:
            continue
        precision, recall, _ = precision_recall_curve(y_true, y_proba)
        pr_auc = average_precision_score(y_true, y_proba)
        ax.plot(recall, precision, linewidth=2, label=f"{display_name} (PR-AUC = {pr_auc:.4f})")
        baseline_prevalence = float(np.mean(y_true))

    if baseline_prevalence is not None:
        ax.axhline(
            baseline_prevalence,
            linestyle="--",
            color="gray",
            linewidth=1,
            label=f"Baseline Fraud Rate ({baseline_prevalence:.4f})",
        )

    ax.set_title("Test Set Precision-Recall Curves")
    ax.set_xlabel("Recall")
    ax.set_ylabel("Precision")
    ax.legend(loc="lower left")
    ax.grid(alpha=0.25)
    fig.tight_layout()
    fig.savefig(output_path, dpi=150)
    plt.close(fig)
    return output_path


def save_model_comparison_plot(
    comparison_rows: List[Dict[str, object]],
    output_path: Path,
) -> Path:
    """Save grouped bar chart comparing key test-set metrics across models."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    metric_keys = ["precision", "recall", "f1_score", "roc_auc", "pr_auc"]
    metric_labels = ["Precision", "Recall", "F1-Score", "ROC-AUC", "PR-AUC"]

    x = np.arange(len(metric_labels))
    width = 0.25 if len(comparison_rows) >= 3 else 0.35

    fig, ax = plt.subplots(figsize=(9, 5))
    for idx, row in enumerate(comparison_rows):
        values = [float(row.get(k) or 0.0) for k in metric_keys]
        offset = (idx - (len(comparison_rows) - 1) / 2) * width
        ax.bar(x + offset, values, width=width, label=str(row["display_name"]))

    ax.set_ylim(0, 1.08)
    ax.set_xticks(x)
    ax.set_xticklabels(metric_labels)
    ax.set_ylabel("Score")
    ax.set_title("Test Set Model Comparison")
    ax.legend(loc="lower right")
    ax.grid(axis="y", alpha=0.25)
    fig.tight_layout()
    fig.savefig(output_path, dpi=150)
    plt.close(fig)
    return output_path
