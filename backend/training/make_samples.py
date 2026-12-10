"""
Copy demo boards from the DeepPCB *test* split (never seen in training) into
backend/samples, with ground-truth annotations for display.

Usage:
    python -m training.make_samples --data /path/to/DeepPCB/PCBData --count 20
"""

import argparse
import json
import shutil
from pathlib import Path

import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.config import CLASS_LABELS, CLASS_NAMES, SAMPLES_DIR  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True, type=Path)
    ap.add_argument("--count", default=20, type=int)
    args = ap.parse_args()

    lines = (args.data / "test.txt").read_text().splitlines()
    by_group: dict[str, list[str]] = {}
    for line in lines:
        by_group.setdefault(line.split("/")[0], []).append(line)

    # Round-robin across board designs so the gallery is varied.
    picked, i = [], 0
    while len(picked) < args.count:
        for g in sorted(by_group):
            if i < len(by_group[g]) and len(picked) < args.count:
                picked.append(by_group[g][i * 7 % len(by_group[g])])
        i += 1

    SAMPLES_DIR.mkdir(exist_ok=True)
    manifest = []
    for n, line in enumerate(picked, 1):
        img_rel, ann_rel = line.split()
        src = args.data / img_rel
        sid = f"img{n:02d}"
        shutil.copy(src.with_name(src.stem + "_test.jpg"), SAMPLES_DIR / f"{sid}_test.jpg")
        shutil.copy(src.with_name(src.stem + "_temp.jpg"), SAMPLES_DIR / f"{sid}_template.jpg")
        gt = []
        for ann in (args.data / ann_rel).read_text().splitlines():
            v = ann.replace(",", " ").split()
            if len(v) == 5:
                cls = CLASS_NAMES[int(v[4]) - 1]
                gt.append({"class": cls, "label": CLASS_LABELS[cls], "bbox": list(map(int, v[:4]))})
        manifest.append({"id": sid, "board": src.stem, "test": f"{sid}_test.jpg",
                         "template": f"{sid}_template.jpg", "groundTruth": gt})

    (SAMPLES_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2))
    print(f"wrote {len(manifest)} samples to {SAMPLES_DIR}")


if __name__ == "__main__":
    main()
