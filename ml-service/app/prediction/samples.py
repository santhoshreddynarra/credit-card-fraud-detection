"""Real sample transaction retrieval from the held-out Kaggle test split (excluding Class)."""

import random
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

import pandas as pd

from app.config import DEFAULT_DATASET_PATH, FEATURE_COLUMNS
from app.preprocessing.loader import DatasetNotFoundError, load_dataset
from app.preprocessing.pipeline import prepare_train_test_split


class InvalidSampleTypeError(ValueError):
    """Raised when an unsupported sample type is requested."""


class SampleIndexOutOfRangeError(ValueError):
    """Raised when a requested sample index exceeds available rows."""


@lru_cache(maxsize=4)
def _load_test_split_samples(dataset_path_str: str) -> Tuple[pd.DataFrame, pd.DataFrame]:
    """Load and cache legitimate and fraudulent test-split feature DataFrames."""
    df = load_dataset(Path(dataset_path_str))
    split = prepare_train_test_split(df, remove_duplicates=True)

    legit_df = split.X_test.loc[split.y_test == 0, FEATURE_COLUMNS].reset_index(drop=True)
    fraud_df = split.X_test.loc[split.y_test == 1, FEATURE_COLUMNS].reset_index(drop=True)
    return legit_df, fraud_df


def get_sample_transaction(
    sample_type: str,
    index: Optional[int] = None,
    dataset_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Return a real dataset sample (Time, V1-V28, Amount) with Class excluded.

    Samples are drawn from the held-out test partition so models are evaluated
    on out-of-sample transactions.
    """
    normalized = sample_type.strip().lower()
    if normalized not in ("legitimate", "fraudulent"):
        raise InvalidSampleTypeError(
            "sample_type must be either 'legitimate' or 'fraudulent'."
        )

    resolved_path = Path(dataset_path) if dataset_path is not None else DEFAULT_DATASET_PATH
    if not resolved_path.exists():
        raise DatasetNotFoundError(
            f"Dataset not found at '{resolved_path}'. Cannot load real sample transaction."
        )

    legit_df, fraud_df = _load_test_split_samples(str(resolved_path.resolve()))
    pool = legit_df if normalized == "legitimate" else fraud_df
    total_available = len(pool)

    if total_available == 0:
        raise ValueError(f"No {normalized} samples available in dataset split.")

    if index is None:
        chosen_index = random.randrange(total_available)
    else:
        if index < 0 or index >= total_available:
            raise SampleIndexOutOfRangeError(
                f"Sample index {index} is out of range (0 to {total_available - 1})."
            )
        chosen_index = index

    row_series = pool.iloc[chosen_index]
    features = {col: round(float(row_series[col]), 6) for col in FEATURE_COLUMNS}

    return {
        "sample_type": normalized,
        "sample_index": chosen_index,
        "total_available": total_available,
        "source_split": "held_out_test_split",
        "class_excluded": True,
        "features": features,
    }
