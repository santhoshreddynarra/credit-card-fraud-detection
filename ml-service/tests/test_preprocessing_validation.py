"""Unit tests for dataset loading and schema validation."""

import tempfile
import unittest
from pathlib import Path

import pandas as pd

from app.config import EXPECTED_DATASET_COLUMNS, FEATURE_COLUMNS, TARGET_COLUMN
from app.preprocessing.loader import DatasetLoadError, DatasetNotFoundError, load_dataset
from app.preprocessing.validator import (
    DatasetValidationError,
    validate_inference_dataframe,
    validate_training_dataset,
)


def _make_sample_dataframe(rows_per_class: int = 10) -> pd.DataFrame:
    data = []
    for label in (0, 1):
        for i in range(rows_per_class):
            row = {"Time": float(i * 10 + label), "Amount": float(50.0 + i + label * 100)}
            for j in range(1, 29):
                row[f"V{j}"] = float((i + 1) * 0.01 * (-1 if label else 1))
            row[TARGET_COLUMN] = label
            data.append(row)
    return pd.DataFrame(data)[EXPECTED_DATASET_COLUMNS]


class TestDatasetLoadingAndValidation(unittest.TestCase):
    def test_load_dataset_missing_file_raises(self) -> None:
        with self.assertRaises(DatasetNotFoundError):
            load_dataset(Path("non_existent_dir/missing.csv"))

    def test_load_dataset_empty_csv_raises(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            csv_path = Path(tmp) / "empty.csv"
            csv_path.write_text(",".join(EXPECTED_DATASET_COLUMNS) + "\n", encoding="utf-8")
            with self.assertRaises(DatasetLoadError):
                load_dataset(csv_path)

    def test_load_and_validate_valid_dataset(self) -> None:
        df = _make_sample_dataframe(rows_per_class=6)
        # Add one duplicate row to verify duplicate tracking
        df = pd.concat([df, df.iloc[[0]]], ignore_index=True)

        with tempfile.TemporaryDirectory() as tmp:
            csv_path = Path(tmp) / "sample.csv"
            df.to_csv(csv_path, index=False)
            loaded = load_dataset(csv_path)

        report = validate_training_dataset(loaded)
        self.assertEqual(report.row_count, 13)
        self.assertEqual(report.column_count, 31)
        self.assertEqual(report.total_missing_values, 0)
        self.assertEqual(report.duplicate_row_count, 1)
        self.assertEqual(report.class_distribution, {"0": 7, "1": 6})
        self.assertNotIn(TARGET_COLUMN, report.feature_columns)

    def test_validate_rejects_missing_column(self) -> None:
        df = _make_sample_dataframe().drop(columns=["V14"])
        with self.assertRaises(DatasetValidationError):
            validate_training_dataset(df)

    def test_validate_rejects_missing_values(self) -> None:
        df = _make_sample_dataframe()
        df.loc[0, "Amount"] = None
        with self.assertRaises(DatasetValidationError):
            validate_training_dataset(df)

    def test_validate_inference_does_not_require_class_and_strips_it(self) -> None:
        df_with_target = _make_sample_dataframe(rows_per_class=2)
        df_without_target = df_with_target.drop(columns=[TARGET_COLUMN])

        cleaned_from_with = validate_inference_dataframe(df_with_target)
        cleaned_from_without = validate_inference_dataframe(df_without_target)

        self.assertEqual(list(cleaned_from_with.columns), FEATURE_COLUMNS)
        self.assertEqual(list(cleaned_from_without.columns), FEATURE_COLUMNS)
        self.assertNotIn(TARGET_COLUMN, cleaned_from_with.columns)
        pd.testing.assert_frame_equal(cleaned_from_with, cleaned_from_without)


if __name__ == "__main__":
    unittest.main()
