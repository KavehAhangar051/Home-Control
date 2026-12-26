from __future__ import annotations

import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
VALIDATOR = ROOT / "scripts" / "verify-ota-bundle.py"


class OtaBundleValidationTests(unittest.TestCase):
    def run_validator(self, archive_path: Path) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [sys.executable, str(VALIDATOR), str(archive_path)],
            capture_output=True,
            text=True,
            check=False,
        )

    def make_zip(self, root: Path, entries: dict[str, bytes]) -> Path:
        archive_path = root / "bundle.zip"
        with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            for name, content in entries.items():
                archive.writestr(name, content)
        return archive_path

    def test_accepts_valid_capacitor_bundle_with_root_index(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            archive = self.make_zip(
                Path(directory),
                {
                    "index.html": b"<html>Home Control</html>",
                    "_next/static/chunks/app.js": b"console.log('ok')",
                },
            )
            result = self.run_validator(archive)
            self.assertEqual(result.returncode, 0, result.stderr)

    def test_rejects_index_nested_under_output_directory(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            archive = self.make_zip(
                Path(directory),
                {"out/index.html": b"<html/>", "_next/static/app.js": b"ok"},
            )
            result = self.run_validator(archive)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("index.html must exist at the ZIP root", result.stderr)

    def test_rejects_missing_next_static_assets(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            archive = self.make_zip(Path(directory), {"index.html": b"<html/>"})
            result = self.run_validator(archive)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("_next/static/", result.stderr)

    def test_rejects_path_traversal(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            archive = self.make_zip(
                Path(directory),
                {"index.html": b"<html/>", "_next/static/app.js": b"ok", "../evil": b"bad"},
            )
            result = self.run_validator(archive)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("unsafe or hidden path", result.stderr)

    def test_rejects_hidden_files(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            archive = self.make_zip(
                Path(directory),
                {"index.html": b"<html/>", "_next/static/app.js": b"ok", ".env": b"secret"},
            )
            result = self.run_validator(archive)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("unsafe or hidden path", result.stderr)

    def test_rejects_corrupt_zip(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            archive = Path(directory) / "bundle.zip"
            archive.write_bytes(b"not a zip")
            result = self.run_validator(archive)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("cannot open ZIP", result.stderr)


if __name__ == "__main__":
    unittest.main()
