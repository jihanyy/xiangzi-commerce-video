"""Fail early when a dependency raises the Go floor beyond the supported builders."""

from pathlib import Path
import re


backend = Path(__file__).resolve().parents[2] / "backend"
module = (backend / "go.mod").read_text(encoding="utf-8")
required = re.search(r"^go (\d+\.\d+)(?:\.\d+)?$", module, re.MULTILINE)
builders = re.findall(r"^FROM (?:--platform=\S+ )?golang:(\d+\.\d+)-", (backend / "Dockerfile").read_text(encoding="utf-8"), re.MULTILINE)
if not required or not builders:
    raise SystemExit("Could not determine the Go versions from go.mod and Dockerfile")
if any(version != required[1] for version in builders):
    raise SystemExit(
        f"go.mod requires Go {required[1]}, Docker builders use {builders}. "
        "Align the build images, golangci-lint and payment plugin artifacts before upgrading."
    )
print(f"Go {required[1]} matches all Docker builders")
