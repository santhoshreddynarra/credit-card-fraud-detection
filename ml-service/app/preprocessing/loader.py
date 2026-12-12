"""Dataset loading utilities for the Kaggle Credit Card Fraud Detection dataset."""

from pathlib import Path
from typing import Optional, Union

import pandas as pd

from app.config import DEFAULT_DATASET_PATH


class DatasetNotFoundError(FileNotFoundError):
    """Raised when the expected dataset CSV file cannot be located."""


class DatasetLoadError(ValueError):
    """Raised when the CSV file cannot be parsed or is empty."""


def load_dataset(dataset_path: Optional[Union[str, Path]] = None) -> pd.DataFrame:
    """Load the credit card fraud CSV dataset from disk.

    Args:
        dataset_path: Optional path to the CSV file. Defaults to DEFAULT_DATASET_PATH.

    Returns:
        Raw DataFrame loaded from the CSV file.

    Raises:
        DatasetNotFoundError: If the dataset file does not exist.
        DatasetLoadError: If the file cannot be read or contains zero rows.
    """
    resolved_path = Path(dataset_path) if dataset_path is not None else DEFAULT_DATASET_PATH

    if not resolved_path.exists():
        raise DatasetNotFoundError(
            f"Dataset file not found at '{resolved_path}'. "
            "Download the Kaggle Credit Card Fraud Detection dataset (mlg-ulb/creditcardfraud) "
            "and place creditcard.csv at that path or set DATASET_PATH."
        )

    if not resolved_path.is_file():
        raise DatasetLoadError(f"Dataset path '{resolved_path}' is not a regular file.")

    try:
        df = pd.read_csv(resolved_path)
    except Exception as exc:
        raise DatasetLoadError(
            f"Failed to read CSV dataset from '{resolved_path}': {exc}"
        ) from exc

    if df.empty:
        raise DatasetLoadError(f"Dataset at '{resolved_path}' contains no rows.")

    return df
