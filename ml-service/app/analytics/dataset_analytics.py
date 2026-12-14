"""Dataset exploration aggregates computed from the Kaggle Credit Card Fraud dataset."""

import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

from app.config import DEFAULT_DATASET_PATH, FEATURE_COLUMNS, METRICS_DIR, TARGET_COLUMN
from app.preprocessing.loader import DatasetNotFoundError, load_dataset
from app.preprocessing.validator import validate_training_dataset


class InvalidFeatureSelectionError(ValueError):
    """Raised when an unsupported feature column is requested for distribution analysis."""


def _compute_numeric_stats(series: pd.Series) -> Dict[str, float]:
    q25 = float(series.quantile(0.25))
    q75 = float(series.quantile(0.75))
    return {
        "min": round(float(series.min()), 4),
        "max": round(float(series.max()), 4),
        "mean": round(float(series.mean()), 4),
        "median": round(float(series.median()), 4),
        "std": round(float(series.std(ddof=1)), 4),
        "q25": round(q25, 4),
        "q75": round(q75, 4),
        "iqr": round(q75 - q25, 4),
    }


def _build_amount_bins(df: pd.DataFrame) -> List[Dict[str, Any]]:
    edges = [-0.01, 10, 50, 100, 250, 500, 1000, float("inf")]
    labels = ["$0-$10", "$10-$50", "$50-$100", "$100-$250", "$250-$500", "$500-$1,000", ">$1,000"]

    buckets = pd.cut(df["Amount"], bins=edges, labels=labels, right=True)
    grouped = df.groupby(buckets, observed=False)[TARGET_COLUMN]

    total_legit = int((df[TARGET_COLUMN] == 0).sum())
    total_fraud = int((df[TARGET_COLUMN] == 1).sum())

    rows: List[Dict[str, Any]] = []
    for label in labels:
        subset = grouped.get_group(label) if label in grouped.groups else pd.Series(dtype=int)
        legit_cnt = int((subset == 0).sum())
        fraud_cnt = int((subset == 1).sum())
        total_cnt = legit_cnt + fraud_cnt
        rows.append(
            {
                "bucket": label,
                "total_count": total_cnt,
                "legitimate_count": legit_cnt,
                "fraud_count": fraud_cnt,
                "legitimate_pct": round((legit_cnt / total_legit) * 100, 3) if total_legit else 0.0,
                "fraud_pct": round((fraud_cnt / total_fraud) * 100, 3) if total_fraud else 0.0,
            }
        )
    return rows


def _build_hourly_time_distribution(df: pd.DataFrame) -> List[Dict[str, Any]]:
    hours = np.floor(df["Time"].to_numpy(dtype=float) / 3600.0).astype(int)
    max_hour = int(hours.max()) if len(hours) > 0 else 47

    temp = pd.DataFrame({"hour": hours, "Class": df[TARGET_COLUMN].astype(int).to_numpy()})
    rows: List[Dict[str, Any]] = []
    for hour in range(0, max_hour + 1):
        sub = temp[temp["hour"] == hour]
        legit_cnt = int((sub["Class"] == 0).sum())
        fraud_cnt = int((sub["Class"] == 1).sum())
        total_cnt = legit_cnt + fraud_cnt
        rows.append(
            {
                "hour": hour,
                "label": f"Hr {hour}",
                "total_count": total_cnt,
                "legitimate_count": legit_cnt,
                "fraud_count": fraud_cnt,
                "fraud_rate_pct": round((fraud_cnt / total_cnt) * 100, 4) if total_cnt else 0.0,
            }
        )
    return rows


def _build_correlation_analytics(df: pd.DataFrame) -> Dict[str, Any]:
    corr_matrix = df[[*FEATURE_COLUMNS, TARGET_COLUMN]].corr(method="pearson")
    target_corr = corr_matrix[TARGET_COLUMN].drop(TARGET_COLUMN)

    sorted_target_corr = [
        {
            "feature": str(feat),
            "correlation": round(float(val), 6),
            "abs_correlation": round(abs(float(val)), 6),
        }
        for feat, val in target_corr.reindex(target_corr.abs().sort_values(ascending=False).index).items()
    ]

    # Select top 9 features correlated with Class plus Time, Amount, and Class for compact heatmap
    top_pca = [item["feature"] for item in sorted_target_corr if item["feature"] not in ("Time", "Amount")][:9]
    heatmap_cols = ["Time", "Amount", *top_pca, TARGET_COLUMN]

    matrix_values: List[Dict[str, Any]] = []
    for row_col in heatmap_cols:
        row_dict: Dict[str, Any] = {"feature": row_col}
        for col in heatmap_cols:
            row_dict[col] = round(float(corr_matrix.loc[row_col, col]), 4)
        matrix_values.append(row_dict)

    return {
        "note": "Pearson linear correlations reflect statistical association only, not causal relationships or tree feature importance.",
        "target_correlations": sorted_target_corr,
        "heatmap_columns": heatmap_cols,
        "heatmap_matrix": matrix_values,
    }


@lru_cache(maxsize=2)
def _load_and_cache_dataset_bundle(dataset_path_str: str) -> Dict[str, Any]:
    df = load_dataset(Path(dataset_path_str))
    report = validate_training_dataset(df)

    legit_df = df[df[TARGET_COLUMN] == 0]
    fraud_df = df[df[TARGET_COLUMN] == 1]

    dedup_df = df.drop_duplicates(keep="first")
    dedup_legit = int((dedup_df[TARGET_COLUMN] == 0).sum())
    dedup_fraud = int((dedup_df[TARGET_COLUMN] == 1).sum())

    legit_count = report.class_distribution["0"]
    fraud_count = report.class_distribution["1"]
    total = report.row_count

    return {
        "df": df,
        "base_payload": {
            "overview": {
                "total_transactions": total,
                "legitimate_transactions": legit_count,
                "fraudulent_transactions": fraud_count,
                "fraud_percentage": round((fraud_count / total) * 100, 4),
                "imbalance_ratio": report.imbalance_ratio,
                "duplicate_rows": report.duplicate_row_count,
                "missing_values": report.total_missing_values,
                "deduplicated_total": int(len(dedup_df)),
                "deduplicated_legitimate": dedup_legit,
                "deduplicated_fraud": dedup_fraud,
            },
            "class_distribution": [
                {
                    "label": "Legitimate (Class 0)",
                    "class_value": 0,
                    "count": legit_count,
                    "percentage": round((legit_count / total) * 100, 4),
                },
                {
                    "label": "Fraudulent (Class 1)",
                    "class_value": 1,
                    "count": fraud_count,
                    "percentage": round((fraud_count / total) * 100, 4),
                },
            ],
            "amount_statistics": {
                "overall": _compute_numeric_stats(df["Amount"]),
                "legitimate": _compute_numeric_stats(legit_df["Amount"]),
                "fraudulent": _compute_numeric_stats(fraud_df["Amount"]),
            },
            "amount_distribution": _build_amount_bins(df),
            "time_distribution": _build_hourly_time_distribution(df),
            "correlations": _build_correlation_analytics(df),
            "available_features": list(FEATURE_COLUMNS),
            "pca_note": "V1-V28 are anonymized PCA-transformed components; original banking meanings are not known.",
        },
    }


def _compute_feature_histogram(df: pd.DataFrame, feature: str, num_bins: int = 12) -> Dict[str, Any]:
    if feature not in FEATURE_COLUMNS:
        raise InvalidFeatureSelectionError(
            f"Unsupported feature '{feature}'. Choose from Time, Amount, or V1-V28."
        )

    legit_vals = df.loc[df[TARGET_COLUMN] == 0, feature].to_numpy(dtype=float)
    fraud_vals = df.loc[df[TARGET_COLUMN] == 1, feature].to_numpy(dtype=float)
    all_vals = df[feature].to_numpy(dtype=float)

    # Use 1st-99th percentile range (covering fraud range too) so extreme outliers don't crush histogram bins
    low = float(min(np.percentile(all_vals, 1), np.percentile(fraud_vals, 2)))
    high = float(max(np.percentile(all_vals, 99), np.percentile(fraud_vals, 98)))
    if low == high:
        low -= 1.0
        high += 1.0

    bin_edges = np.linspace(low, high, num_bins + 1)
    legit_clipped = np.clip(legit_vals, low, high)
    fraud_clipped = np.clip(fraud_vals, low, high)

    legit_counts, _ = np.histogram(legit_clipped, bins=bin_edges)
    fraud_counts, _ = np.histogram(fraud_clipped, bins=bin_edges)

    legit_total = max(len(legit_vals), 1)
    fraud_total = max(len(fraud_vals), 1)

    bins: List[Dict[str, Any]] = []
    for idx in range(num_bins):
        left = bin_edges[idx]
        right = bin_edges[idx + 1]
        bins.append(
            {
                "bin": f"{left:.2f} to {right:.2f}",
                "midpoint": round((left + right) / 2.0, 4),
                "legitimate_count": int(legit_counts[idx]),
                "fraud_count": int(fraud_counts[idx]),
                "legitimate_pct": round((int(legit_counts[idx]) / legit_total) * 100, 3),
                "fraud_pct": round((int(fraud_counts[idx]) / fraud_total) * 100, 3),
            }
        )

    return {
        "feature": feature,
        "range_note": f"Bins span [{low:.2f}, {high:.2f}] (outlier values clipped to edge bins).",
        "statistics": {
            "legitimate": _compute_numeric_stats(pd.Series(legit_vals)),
            "fraudulent": _compute_numeric_stats(pd.Series(fraud_vals)),
        },
        "bins": bins,
    }


@lru_cache(maxsize=2)
def _load_dataset_snapshot(snapshot_path_str: str) -> Dict[str, Any]:
    with open(snapshot_path_str, "r", encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, dict) or "base_payload" not in data or "feature_histograms" not in data:
        raise ValueError("Invalid dataset analytics snapshot payload.")
    return data


def get_dataset_analytics(
    selected_feature: str = "V14",
    dataset_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Return compact dataset summary statistics, binned distributions, and correlations."""
    if selected_feature not in FEATURE_COLUMNS:
        raise InvalidFeatureSelectionError(
            f"Unsupported feature '{selected_feature}'. Choose from Time, Amount, or V1-V28."
        )

    resolved = Path(dataset_path) if dataset_path is not None else DEFAULT_DATASET_PATH
    if resolved.exists():
        cached = _load_and_cache_dataset_bundle(str(resolved.resolve()))
        feature_dist = _compute_feature_histogram(cached["df"], selected_feature)
        return {
            **cached["base_payload"],
            "selected_feature_distribution": feature_dist,
        }

    # Allow stateless cloud deployments (without raw creditcard.csv) to serve precomputed aggregate-only snapshots
    snapshot_path = METRICS_DIR / "dataset_analytics_snapshot.json"
    if dataset_path is None and snapshot_path.exists():
        snapshot = _load_dataset_snapshot(str(snapshot_path.resolve()))
        feature_dist = snapshot["feature_histograms"].get(selected_feature)
        if feature_dist is not None:
            return {
                **snapshot["base_payload"],
                "selected_feature_distribution": feature_dist,
            }

    raise DatasetNotFoundError(
        f"Dataset file not found at '{resolved}'. Cannot compute dataset analytics."
    )
