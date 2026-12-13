"""
Deploy the NanoScan backend to a Hugging Face Space (plain Python, no Docker).

Uploads exactly the files the Space needs (server.py, app code, model artifacts,
sample boards, requirements) and removes anything else in the Space, such as
files from older deployments.

Usage (from the repo root):
    pip install huggingface_hub
    hf auth login                       # or set HF_TOKEN; needs a token with write access
    python scripts/deploy_hf.py --space <hf-username>/<space-name>
"""

import argparse
import shutil
import tempfile
from pathlib import Path

from huggingface_hub import HfApi

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
MODEL_FILES = ["resnet18_pcb.pth", "xgboost_classifier.joblib", "defect_verifier.joblib", "model_metadata.json"]


def stage(dst: Path) -> None:
    for name in ["server.py", "requirements.txt"]:
        shutil.copy(BACKEND / name, dst / name)
    shutil.copy(BACKEND / "space_README.md", dst / "README.md")
    shutil.copytree(BACKEND / "app", dst / "app", ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
    shutil.copytree(BACKEND / "samples", dst / "samples")
    (dst / "models").mkdir()
    for f in MODEL_FILES:
        src = BACKEND / "models" / f
        if not src.exists():
            raise SystemExit(f"missing model artifact: {src}")
        shutil.copy(src, dst / "models" / f)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--space", required=True, help="e.g. your-username/nanoscan-api")
    ap.add_argument("--private", action="store_true")
    args = ap.parse_args()

    api = HfApi()
    # The README front matter (sdk: gradio, app_file: server.py) makes the Space run plain Python.
    api.create_repo(args.space, repo_type="space", space_sdk="gradio", private=args.private, exist_ok=True)

    with tempfile.TemporaryDirectory() as tmp:
        stage(Path(tmp))
        api.upload_folder(
            folder_path=tmp,
            repo_id=args.space,
            repo_type="space",
            delete_patterns="*",  # remove files from previous deployments
            commit_message="Deploy NanoScan backend",
        )

    owner, name = args.space.split("/")
    print(f"Deployed. Build logs: https://huggingface.co/spaces/{args.space}")
    print("API base URL:         https://" + f"{owner}-{name}.hf.space".lower().replace("_", "-"))


if __name__ == "__main__":
    main()
