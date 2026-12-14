"""Real sample transaction retrieval from the held-out Kaggle test split (excluding Class)."""

import json
import random
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional, Tuple

import pandas as pd

from app.config import DEFAULT_DATASET_PATH, FEATURE_COLUMNS, METRICS_DIR, TARGET_COLUMN
from app.preprocessing.loader import DatasetNotFoundError, load_dataset
from app.preprocessing.pipeline import prepare_train_test_split

SAMPLE_SNAPSHOT_FILENAME = "sample_transactions_snapshot.json"


class InvalidSampleTypeError(ValueError):
    """Raised when an unsupported sample type is requested."""


class SampleIndexOutOfRangeError(ValueError):
    """Raised when a requested sample index exceeds available rows."""


def serialize_feature_row(row: Mapping[str, Any]) -> Dict[str, float]:
    """Extract only inference feature columns (Time, V1-V28, Amount), excluding Class."""
    return {
        col: round(float(row[col]), 6)
        for col in FEATURE_COLUMNS
        if col != TARGET_COLUMN
    }


def _select_sample_index(total_available: int, sample_type: str, index: Optional[int]) -> int:
    if total_available == 0:
        raise ValueError(f"No {sample_type} samples available in dataset split.")
    if index is None:
        return random.randrange(total_available)
    if index < 0 or index >= total_available:
        raise SampleIndexOutOfRangeError(
            f"Sample index {index} is out of range (0 to {total_available - 1})."
        )
    return index


@lru_cache(maxsize=4)
def _load_test_split_samples(dataset_path_str: str) -> Tuple[pd.DataFrame, pd.DataFrame]:
    """Load and cache legitimate and fraudulent test-split feature DataFrames."""
    df = load_dataset(Path(dataset_path_str))
    split = prepare_train_test_split(df, remove_duplicates=True)

    legit_df = split.X_test.loc[split.y_test == 0, FEATURE_COLUMNS].reset_index(drop=True)
    fraud_df = split.X_test.loc[split.y_test == 1, FEATURE_COLUMNS].reset_index(drop=True)
    return legit_df, fraud_df


@lru_cache(maxsize=2)
def _load_sample_snapshot(snapshot_path_str: str, mtime_ns: int) -> Dict[str, Any]:
    """Load and validate precomputed held-out test sample transactions snapshot."""
    del mtime_ns
    with open(snapshot_path_str, "r", encoding="utf-8") as handle:
        data = json.load(handle)

    samples_map = data.get("samples") if isinstance(data, dict) else None
    if not isinstance(samples_map, dict):
        raise ValueError("Invalid sample transactions snapshot payload.")

    validated_samples: Dict[str, List[Dict[str, float]]] = {}
    for bucket in ("legitimate", "fraudulent"):
        rows = samples_map.get(bucket)
        if not isinstance(rows, list) or not rows:
            raise ValueError(f"Invalid or empty '{bucket}' pool in sample snapshot.")
        cleaned_rows: List[Dict[str, float]] = []
        for entry in rows:
            if not isinstance(entry, dict) or not all(col in entry for col in FEATURE_COLUMNS):
                raise ValueError(f"Missing required feature columns in '{bucket}' snapshot entry.")
            cleaned_rows.append(serialize_feature_row(entry))
        validated_samples[bucket] = cleaned_rows

    return {
        "source_split": str(data.get("source_split", "held_out_test_split")),
        "samples": validated_samples,
    }


def get_sample_transaction(
    sample_type: str,
    index: Optional[int] = None,
    dataset_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Return a real dataset sample (Time, V1-V28, Amount) with Class excluded.

    Samples are drawn from the held-out test partition so models are evaluated
    on out-of-sample transactions. When the default dataset CSV is unavailable on
    stateless cloud hosts, falls back to the bundled test-split sample snapshot.
    """
    normalized = sample_type.strip().lower()
    if normalized not in ("legitimate", "fraudulent"):
        raise InvalidSampleTypeError(
            "sample_type must be either 'legitimate' or 'fraudulent'."
        )

    resolved_path = Path(dataset_path) if dataset_path is not None else DEFAULT_DATASET_PATH
    if resolved_path.exists():
        legit_df, fraud_df = _load_test_split_samples(str(resolved_path.resolve()))
        pool_df = legit_df if normalized == "legitimate" else fraud_df
        total_available = len(pool_df)
        chosen_index = _select_sample_index(total_available, normalized, index)
        source_split = "held_out_test_split"
        features = serialize_feature_row(pool_df.iloc[chosen_index])
    else:
        # Allow stateless cloud deployments (without raw creditcard.csv) to serve bundled test-split samples
        snapshot_path = METRICS_DIR / SAMPLE_SNAPSHOT_FILENAME
        if dataset_path is not None or not snapshot_path.exists():
            raise DatasetNotFoundError(
                f"Dataset not found at '{resolved_path}'. Cannot load real sample transaction."
            )
        snapshot = _load_sample_snapshot(
            str(snapshot_path.resolve()),
            snapshot_path.stat().st_mtime_ns,
        )
        pool_rows = snapshot["samples"][normalized]
        total_available = len(pool_rows)
        chosen_index = _select_sample_index(total_available, normalized, index)
        source_split = snapshot["source_split"]
        features = serialize_feature_row(pool_rows[chosen_index])

    return {
        "sample_type": normalized,
        "sample_index": chosen_index,
        "total_available": total_available,
        "source_split": source_split,
        "class_excluded": True,
        "features": features,
    }
