"""Unit tests for stratified splitting and leakage-free preprocessing."""

import unittest

import numpy as np
import pandas as pd

from app.config import EXPECTED_DATASET_COLUMNS, FEATURE_COLUMNS, TARGET_COLUMN
from app.preprocessing.pipeline import (
    build_feature_preprocessor,
    fit_transform_train_and_transform_test,
    prepare_train_test_split,
)


def _make_imbalanced_dataframe(n_legit: int = 80, n_fraud: int = 20) -> pd.DataFrame:
    rows = []
    for idx in range(n_legit):
        row = {"Time": float(idx * 5), "Amount": float(10.0 + idx)}
        for j in range(1, 29):
            row[f"V{j}"] = float(idx * 0.01)
        row[TARGET_COLUMN] = 0
        rows.append(row)
    for idx in range(n_fraud):
        row = {"Time": float(5000 + idx * 10), "Amount": float(500.0 + idx * 5)}
        for j in range(1, 29):
            row[f"V{j}"] = float(-1.0 - idx * 0.02)
        row[TARGET_COLUMN] = 1
        rows.append(row)
    return pd.DataFrame(rows)[EXPECTED_DATASET_COLUMNS]


class TestPreprocessingPipeline(unittest.TestCase):
    def test_stratified_split_and_deduplication(self) -> None:
        df = _make_imbalanced_dataframe(n_legit=80, n_fraud=20)
        df_with_dup = pd.concat([df, df.iloc[[0, 80]]], ignore_index=True)

        split = prepare_train_test_split(df_with_dup, test_size=0.2, random_state=42)

        self.assertEqual(split.raw_rows, 102)
        self.assertEqual(split.deduplicated_rows, 100)
        self.assertEqual(split.duplicates_removed, 2)
        self.assertEqual(len(split.X_train), 80)
        self.assertEqual(len(split.X_test), 20)
        self.assertEqual(split.train_class_distribution, {"0": 64, "1": 16})
        self.assertEqual(split.test_class_distribution, {"0": 16, "1": 4})
        self.assertEqual(list(split.X_train.columns), FEATURE_COLUMNS)
        self.assertNotIn(TARGET_COLUMN, split.X_train.columns)

    def test_scaler_fits_only_on_training_data(self) -> None:
        df = _make_imbalanced_dataframe(n_legit=40, n_fraud=10)
        split = prepare_train_test_split(df, test_size=0.2, random_state=42)

        # Inject extreme outlier in X_test to verify X_train scaler statistics are unaffected
        X_test_extreme = split.X_test.copy()
        X_test_extreme.loc[0, "Amount"] = 1_000_000.0

        preprocessor_clean, X_tr_clean, _ = fit_transform_train_and_transform_test(
            split.X_train, split.X_test
        )
        preprocessor_extreme, X_tr_extreme, _ = fit_transform_train_and_transform_test(
            split.X_train, X_test_extreme
        )

        np.testing.assert_allclose(X_tr_clean, X_tr_extreme)
        scaler_clean = preprocessor_clean.named_transformers_["scale_time_amount"]
        scaler_extreme = preprocessor_extreme.named_transformers_["scale_time_amount"]
        np.testing.assert_allclose(scaler_clean.mean_, scaler_extreme.mean_)
        np.testing.assert_allclose(scaler_clean.scale_, scaler_extreme.scale_)

    def test_preprocessing_consistency_shape(self) -> None:
        df = _make_imbalanced_dataframe(n_legit=30, n_fraud=10)
        split = prepare_train_test_split(df, test_size=0.2, random_state=42)
        preprocessor = build_feature_preprocessor()

        X_tr = preprocessor.fit_transform(split.X_train)
        X_te = preprocessor.transform(split.X_test)

        self.assertEqual(X_tr.shape, (32, 30))
        self.assertEqual(X_te.shape, (8, 30))


if __name__ == "__main__":
    unittest.main()
