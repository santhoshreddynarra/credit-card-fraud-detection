"""Dataset schema, missing-value, duplicate, and target distribution validation."""

from dataclasses import asdict, dataclass
from typing import Dict, List

import numpy as np
import pandas as pd

from app.config import EXPECTED_DATASET_COLUMNS, FEATURE_COLUMNS, TARGET_COLUMN


class DatasetValidationError(ValueError):
    """Raised when dataset schema, types, or target values violate expectations."""


@dataclass
class DatasetValidationReport:
    """Structured summary of dataset quality and class distribution checks."""

    row_count: int
    column_count: int
    feature_columns: List[str]
    target_column: str
    missing_values_by_column: Dict[str, int]
    total_missing_values: int
    duplicate_row_count: int
    duplicate_ratio: float
    duplicates_by_class: Dict[str, int]
    class_distribution: Dict[str, int]
    fraud_rate: float
    imbalance_ratio: float

    def to_dict(self) -> Dict[str, object]:
        return asdict(self)


def validate_training_dataset(df: pd.DataFrame) -> DatasetValidationReport:
    """Validate schema, missing values, duplicates, and target distribution for training data.

    Raises:
        DatasetValidationError: On missing/unexpected columns, non-numeric columns,
            missing values, or invalid/degenerate target labels.
    """
    if df.empty:
        raise DatasetValidationError("Training dataset is empty.")

    actual_columns = list(df.columns)
    missing_cols = [col for col in EXPECTED_DATASET_COLUMNS if col not in actual_columns]
    unexpected_cols = [col for col in actual_columns if col not in EXPECTED_DATASET_COLUMNS]

    if missing_cols:
        raise DatasetValidationError(
            f"Dataset is missing required column(s): {missing_cols}"
        )
    if unexpected_cols:
        raise DatasetValidationError(
            f"Dataset contains unexpected column(s): {unexpected_cols}"
        )

    ordered_df = df[EXPECTED_DATASET_COLUMNS]

    # Verify numeric dtypes and finite values
    non_numeric = [
        col
        for col in EXPECTED_DATASET_COLUMNS
        if not pd.api.types.is_numeric_dtype(ordered_df[col])
    ]
    if non_numeric:
        raise DatasetValidationError(
            f"All dataset columns must be numeric. Non-numeric column(s): {non_numeric}"
        )

    missing_by_col = {
        col: int(ordered_df[col].isna().sum()) for col in EXPECTED_DATASET_COLUMNS
    }
    total_missing = sum(missing_by_col.values())
    if total_missing > 0:
        cols_with_na = {k: v for k, v in missing_by_col.items() if v > 0}
        raise DatasetValidationError(
            f"Dataset contains {total_missing} missing value(s): {cols_with_na}"
        )

    # Check infinite values
    inf_cols = [
        col
        for col in EXPECTED_DATASET_COLUMNS
        if not np.isfinite(ordered_df[col].to_numpy(dtype=float)).all()
    ]
    if inf_cols:
        raise DatasetValidationError(
            f"Dataset contains non-finite (+/-inf) values in column(s): {inf_cols}"
        )

    # Validate target column values
    target_values = set(ordered_df[TARGET_COLUMN].unique().tolist())
    if not target_values.issubset({0, 1}):
        raise DatasetValidationError(
            f"Target column '{TARGET_COLUMN}' must contain only 0 and 1. Found: {sorted(target_values)}"
        )

    counts = ordered_df[TARGET_COLUMN].astype(int).value_counts().to_dict()
    legit_count = int(counts.get(0, 0))
    fraud_count = int(counts.get(1, 0))

    if legit_count == 0 or fraud_count == 0:
        raise DatasetValidationError(
            "Training dataset must contain both legitimate (0) and fraudulent (1) samples."
        )

    duplicate_mask = ordered_df.duplicated(keep="first")
    duplicate_count = int(duplicate_mask.sum())
    row_count = int(len(ordered_df))
    duplicate_ratio = round(duplicate_count / row_count, 6)

    dup_class_counts = (
        ordered_df.loc[duplicate_mask, TARGET_COLUMN].astype(int).value_counts().to_dict()
    )
    duplicates_by_class = {
        "0": int(dup_class_counts.get(0, 0)),
        "1": int(dup_class_counts.get(1, 0)),
    }

    fraud_rate = round(fraud_count / row_count, 6)
    imbalance_ratio = round(legit_count / fraud_count, 4)

    return DatasetValidationReport(
        row_count=row_count,
        column_count=len(EXPECTED_DATASET_COLUMNS),
        feature_columns=list(FEATURE_COLUMNS),
        target_column=TARGET_COLUMN,
        missing_values_by_column=missing_by_col,
        total_missing_values=total_missing,
        duplicate_row_count=duplicate_count,
        duplicate_ratio=duplicate_ratio,
        duplicates_by_class=duplicates_by_class,
        class_distribution={"0": legit_count, "1": fraud_count},
        fraud_rate=fraud_rate,
        imbalance_ratio=imbalance_ratio,
    )


def validate_inference_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    """Validate and order an inference DataFrame to strictly match FEATURE_COLUMNS.

    Target column 'Class' is never required and is stripped if present so labels
    cannot leak into model prediction.
    """
    if df.empty:
        raise DatasetValidationError("Inference input contains no rows.")

    cleaned = df.drop(columns=[TARGET_COLUMN], errors="ignore").copy()

    missing_features = [col for col in FEATURE_COLUMNS if col not in cleaned.columns]
    if missing_features:
        raise DatasetValidationError(
            f"Missing required inference feature(s): {missing_features}"
        )

    ordered = cleaned[FEATURE_COLUMNS].copy()

    for col in FEATURE_COLUMNS:
        if not pd.api.types.is_numeric_dtype(ordered[col]):
            try:
                ordered[col] = pd.to_numeric(ordered[col], errors="raise")
            except Exception as exc:
                raise DatasetValidationError(
                    f"Feature '{col}' must contain numeric values: {exc}"
                ) from exc

    if ordered.isna().any().any():
        na_cols = ordered.columns[ordered.isna().any()].tolist()
        raise DatasetValidationError(
            f"Inference input contains missing values in feature(s): {na_cols}"
        )

    if not np.isfinite(ordered.to_numpy(dtype=float)).all():
        raise DatasetValidationError("Inference input contains non-finite (+/-inf) values.")

    return ordered.astype(float)
