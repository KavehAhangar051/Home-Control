#!/usr/bin/env python3
"""Validate a Capacitor OTA ZIP before it can be published."""

from __future__ import annotations

import stat
import sys
import zipfile
from pathlib import PurePosixPath


def fail(message: str) -> None:
    raise SystemExit(f"OTA bundle validation failed: {message}")


def validate(path: str) -> None:
    try:
        archive = zipfile.ZipFile(path)
    except (OSError, zipfile.BadZipFile) as error:
        fail(f"cannot open ZIP ({error})")

    with archive:
        entries = archive.infolist()
        names = [entry.filename for entry in entries]

        if len(names) != len(set(names)):
            fail("duplicate ZIP entries are not allowed")

        for entry in entries:
            name = entry.filename
            candidate = PurePosixPath(name)
            if (
                not name
                or name.startswith("/")
                or "\\" in name
                or ".." in candidate.parts
                or any(part.startswith(".") for part in candidate.parts if part not in (".", ".."))
            ):
                fail(f"unsafe or hidden path: {name!r}")

            if stat.S_ISLNK(entry.external_attr >> 16):
                fail(f"symbolic links are not allowed: {name!r}")

        bad_entry = archive.testzip()
        if bad_entry is not None:
            fail(f"corrupt ZIP member: {bad_entry}")

        files = {entry.filename for entry in entries if not entry.is_dir()}
        if "index.html" not in files:
            fail("index.html must exist at the ZIP root")

        if archive.getinfo("index.html").file_size == 0:
            fail("root index.html is empty")

        if not any(name.startswith("_next/static/") for name in files):
            fail("Next.js static assets are missing from _next/static/")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        fail("usage: verify-ota-bundle.py <bundle.zip>")
    validate(sys.argv[1])
    print(f"OTA bundle validated: {sys.argv[1]}")
