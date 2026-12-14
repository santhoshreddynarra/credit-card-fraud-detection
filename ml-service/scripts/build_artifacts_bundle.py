"""Build a portable zip archive of trained artifacts + aggregate analytics snapshots for Render ARTIFACTS_BUNDLE_URL."""

import argparse
import sys
import zipfile
from pathlib import Path

ML_SERVICE_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ML_SERVICE_ROOT))

from app.analytics.snapshots import (
    export_dataset_analytics_snapshot,
    export_evaluation_curves_snapshot,
    export_sample_transactions_snapshot,
)
from app.config import ARTIFACTS_DIR, DEFAULT_DATASET_PATH


def build_artifacts_bundle(output_zip: Path) -> Path:
    if DEFAULT_DATASET_PATH.exists():
        export_dataset_analytics_snapshot(
            metrics_dir=ARTIFACTS_DIR / "metrics",
            dataset_path=DEFAULT_DATASET_PATH,
        )
        export_evaluation_curves_snapshot(
            artifacts_dir=ARTIFACTS_DIR,
            metrics_dir=ARTIFACTS_DIR / "metrics",
            dataset_path=DEFAULT_DATASET_PATH,
        )
        export_sample_transactions_snapshot(
            metrics_dir=ARTIFACTS_DIR / "metrics",
            dataset_path=DEFAULT_DATASET_PATH,
        )

    output_zip.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in sorted(ARTIFACTS_DIR.rglob("*")):
            if not file_path.is_file() or file_path.name == ".gitkeep":
                continue
            arcname = file_path.relative_to(ARTIFACTS_DIR).as_posix()
            zf.write(file_path, arcname=arcname)
    return output_zip


def main() -> None:
    parser = argparse.ArgumentParser(description="Package ml-service artifacts into a deployment zip.")
    parser.add_argument(
        "--output",
        type=Path,
        default=ML_SERVICE_ROOT / "dist" / "fraudshield_artifacts_bundle.zip",
        help="Destination zip archive path",
    )
    args = parser.parse_args()
    out = build_artifacts_bundle(args.output)
    size_mb = out.stat().st_size / (1024 * 1024)
    print(f"Created artifacts bundle: {out} ({size_mb:.2f} MiB)")


if __name__ == "__main__":
    main()
