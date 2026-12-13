"""Train the defect verifier used for reference-free inspection.

Reference-free localization (localize.find_candidates_selfref) is tuned for high
recall and also flags normal geometry such as track corners. The verifier is a
binary XGBoost model on the fine-tuned ResNet-18 embedding of each candidate
patch: real defect vs. normal copper. Candidates are labeled by matching them to
the DeepPCB annotations.

    python -m training.train_verifier --data <DeepPCB>/PCBData

The decision threshold is chosen on a held-out 20% of trainval boards, and the
final numbers are reported on the official test split.
"""

from __future__ import annotations

import argparse
import json
import random
import sys
import time
from pathlib import Path

import joblib
import numpy as np
import torch
from PIL import Image
from xgboost import XGBClassifier

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.config import MODEL_DIR, PATCH_PAD, PATCH_SIZE  # noqa: E402
from app.localize import expand_box, find_candidates_selfref  # noqa: E402
from app.main import CLASSIFY_MIN_SIDE  # noqa: E402
from app.model import DefectClassifier, box_features  # noqa: E402
from app.preprocess import crop_patch, to_tensor  # noqa: E402


def load_boards(root: Path, split_file: str) -> list[tuple[Path, list[tuple[int, int, int, int, int]]]]:
    boards = []
    for line in (root / split_file).read_text().splitlines():
        parts = line.split()
        if len(parts) != 2:
            continue
        img = root / parts[0]
        img = img.with_name(img.stem + "_test.jpg")
        ann = root / parts[1]
        if not img.exists() or not ann.exists():
            continue
        gts = []
        for a in ann.read_text().splitlines():
            v = a.replace(",", " ").split()
            if len(v) == 5:
                gts.append(tuple(map(int, v)))
        boards.append((img, gts))
    return boards


def matches(p, g) -> bool:
    """A candidate matches an annotation if either box contains the other's centre."""
    cx, cy = (p[0] + p[2]) / 2, (p[1] + p[3]) / 2
    gx, gy = (g[0] + g[2]) / 2, (g[1] + g[3]) / 2
    return (g[0] <= cx <= g[2] and g[1] <= cy <= g[3]) or (p[0] <= gx <= p[2] and p[1] <= gy <= p[3])


@torch.no_grad()
def candidates(model: DefectClassifier, boards):
    """Per board: candidate boxes, their verifier features and labels."""
    out = []
    for n, (path, gts) in enumerate(boards):
        img = Image.open(path).convert("RGB")
        raw = find_candidates_selfref(np.asarray(img))
        boxes = [expand_box(b, CLASSIFY_MIN_SIDE, img.width, img.height) for b in raw]
        if boxes:
            batch = torch.stack([to_tensor(crop_patch(img, b, PATCH_PAD), PATCH_SIZE) for b in boxes])
            feats = box_features(model.net.backbone(batch).numpy(), raw)
        else:
            feats = np.zeros((0, 514), np.float32)
        labels = np.array([any(matches(b, g) for g in gts) for b in boxes], dtype=np.int32)
        out.append((boxes, feats, labels, gts))
        if (n + 1) % 100 == 0:
            print(f"  {n + 1}/{len(boards)} boards", flush=True)
    return out


def evaluate(clf, data, threshold: float) -> dict:
    found = n_gt = tp = n_pred = 0
    for boxes, feats, _, gts in data:
        keep = [b for b, p in zip(boxes, clf.predict_proba(feats)[:, 1] if len(feats) else []) if p >= threshold]
        n_gt += len(gts)
        n_pred += len(keep)
        found += sum(any(matches(b, g) for b in keep) for g in gts)
        tp += sum(any(matches(b, g) for g in gts) for b in keep)
    r, p = found / max(n_gt, 1), tp / max(n_pred, 1)
    return {"recall": round(r, 4), "precision": round(p, 4), "f1": round(2 * r * p / max(r + p, 1e-9), 4),
            "boxes_per_board": round(n_pred / len(data), 2)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True, type=Path, help="DeepPCB PCBData folder")
    ap.add_argument("--out", default=MODEL_DIR, type=Path)
    ap.add_argument("--seed", default=42, type=int)
    args = ap.parse_args()
    random.seed(args.seed)
    torch.set_num_threads(max(1, torch.get_num_threads()))

    model = DefectClassifier()
    trainval = load_boards(args.data, "trainval.txt")
    test = load_boards(args.data, "test.txt")
    random.shuffle(trainval)
    cut = int(0.8 * len(trainval))

    t0 = time.time()
    print(f"embedding candidates: {len(trainval)} trainval + {len(test)} test boards")
    tv = candidates(model, trainval)
    te = candidates(model, test)
    print(f"done in {time.time() - t0:.0f}s")

    tr, va = tv[:cut], tv[cut:]
    x = np.concatenate([d[1] for d in tr if len(d[1])])
    y = np.concatenate([d[2] for d in tr if len(d[2])])
    print(f"train candidates: {len(y)} ({y.mean():.1%} real defects)")

    params = dict(n_estimators=400, max_depth=5, learning_rate=0.05, subsample=0.9,
                  colsample_bytree=0.5, eval_metric="logloss", random_state=args.seed, n_jobs=4)
    clf = XGBClassifier(**params).fit(x, y)

    # Threshold: best F1 on held-out trainval boards (never on test).
    best = max((evaluate(clf, va, t)["f1"], t) for t in np.arange(0.1, 0.91, 0.05))
    threshold = round(float(best[1]), 2)
    print(f"threshold {threshold}: val {evaluate(clf, va, threshold)}")

    # Refit on all trainval boards with the chosen threshold, then report test.
    x_all = np.concatenate([d[1] for d in tv if len(d[1])])
    y_all = np.concatenate([d[2] for d in tv if len(d[2])])
    clf = XGBClassifier(**params).fit(x_all, y_all)
    candidates_only = evaluate(type("All", (), {"predict_proba": staticmethod(
        lambda f: np.column_stack([np.zeros(len(f)), np.ones(len(f))]))})(), te, 0.5)
    test_metrics = evaluate(clf, te, threshold)
    print(f"test, candidates only: {candidates_only}")
    print(f"test, with verifier:   {test_metrics}")

    joblib.dump(clf, args.out / "defect_verifier.joblib")
    meta_path = args.out / "model_metadata.json"
    meta = json.loads(meta_path.read_text())
    meta["verifier"] = {
        "type": "XGBoost on ResNet-18 embedding + box size (real defect vs. normal copper)",
        "threshold": threshold,
        "train_boards": len(trainval),
        "test_localization_without_reference": test_metrics,
    }
    meta_path.write_text(json.dumps(meta, indent=2) + "\n")
    print(f"saved {args.out / 'defect_verifier.joblib'}")


if __name__ == "__main__":
    main()
