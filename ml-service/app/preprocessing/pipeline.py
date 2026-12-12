"""Feature separation, stratified splitting, and leakage-free preprocessing pipeline."""

from dataclasses import asdict, dataclass
from typing import Dict, Tuple

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

from app.config import (
    FEATURE_COLUMNS,
    PCA_COLUMNS,
    RANDOM_STATE,
    SCALED_COLUMNS,
    TARGET_COLUMN,
    TEST_SIZE,
)
from app.preprocessing.validator import validate_training_dataset


@dataclass
class PreparedSplit:
    """Stratified train/test split and split summary metadata."""

    X_train: pd.DataFrame
    X_test: pd.DataFrame
    y_train: pd.Series
    y_test: pd.Series
    raw_rows: int
    deduplicated_rows: int
    duplicates_removed: int
    train_class_distribution: Dict[str, int]
    test_class_distribution: Dict[str, int]

    def summary(self) -> Dict[str, object]:
        return {
            "raw_rows": self.raw_rows,
            "deduplicated_rows": self.deduplicated_rows,
            "duplicates_removed": self.duplicates_removed,
            "train_rows": int(len(self.X_train)),
            "test_rows": int(len(self.X_test)),
            "train_class_distribution": self.train_class_distribution,
            "test_class_distribution": self.test_class_distribution,
        }


def split_features_and_target(df: pd.DataFrame) -> Tuple[pd.DataFrame, pd.Series]:
    """Separate Kaggle inference features (Time, V1-V28, Amount) from Class target."""
    X = df[FEATURE_COLUMNS].astype(float).copy()
    y = df[TARGET_COLUMN].astype(int).copy()
    return X, y


def build_feature_preprocessor() -> ColumnTransformer:
    """Build an unfitted ColumnTransformer that scales Time and Amount only.

    V1-V28 are already PCA-transformed components and are passed through unscaled.
    Fitting occurs strictly on training data inside the model Pipeline to prevent
    data leakage.
    """
    return ColumnTransformer(
        transformers=[
            ("scale_time_amount", StandardScaler(), SCALED_COLUMNS),
            ("passthrough_pca", "passthrough", PCA_COLUMNS),
        ],
        remainder="drop",
        verbose_feature_names_out=False,
    )


def prepare_train_test_split(
    df: pd.DataFrame,
    test_size: float = TEST_SIZE,
    random_state: int = RANDOM_STATE,
    remove_duplicates: bool = True,
) -> PreparedSplit:
    """Validate dataset, optionally deduplicate, and perform a stratified split.

    Deduplicating prior to splitting prevents identical transactions from appearing
    in both training and test partitions.
    """
    validate_training_dataset(df)

    raw_rows = int(len(df))
    working_df = df.drop_duplicates(keep="first").reset_index(drop=True) if remove_duplicates else df.copy()
    deduplicated_rows = int(len(working_df))
    duplicates_removed = raw_rows - deduplicated_rows

    X, y = split_features_and_target(working_df)

    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=test_size,
        stratify=y,
        random_state=random_state,
    )

    train_counts = y_train.value_counts().to_dict()
    test_counts = y_test.value_counts().to_dict()

    return PreparedSplit(
        X_train=X_train.reset_index(drop=True),
        X_test=X_test.reset_index(drop=True),
        y_train=y_train.reset_index(drop=True),
        y_test=y_test.reset_index(drop=True),
        raw_rows=raw_rows,
        deduplicated_rows=deduplicated_rows,
        duplicates_removed=duplicates_removed,
        train_class_distribution={"0": int(train_counts.get(0, 0)), "1": int(train_counts.get(1, 0))},
        test_class_distribution={"0": int(test_counts.get(0, 0)), "1": int(test_counts.get(1, 0))},
    )


def fit_transform_train_and_transform_test(
    X_train: pd.DataFrame,
    X_test: pd.DataFrame,
) -> Tuple[ColumnTransformer, np.ndarray, np.ndarray]:
    """Fit preprocessor exclusively on X_train and transform both X_train and X_test."""
    preprocessor = build_feature_preprocessor()
    X_train_processed = preprocessor.fit_transform(X_train[FEATURE_COLUMNS])
    X_test_processed = preprocessor.transform(X_test[FEATURE_COLUMNS])
    return preprocessor, X_train_processed, X_test_processed
