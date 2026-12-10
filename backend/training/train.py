"""
Train the NanoScan hybrid classifier (ResNet-18 features + XGBoost) on DeepPCB.

Each training sample is a crop of a *defective* board image (`*_test.jpg`)
around one annotated defect. The official DeepPCB split is used:
trainval.txt (999 boards) for training/validation, test.txt (499 boards)
held out for the final reported metrics.

Usage:
    python -m training.train --data /path/to/DeepPCB/PCBData --out models
"""

from __future__ import annotations

import argparse
import json
import random
import time
from pathlib import Path

import joblib
import numpy as np
import torch
import torch.nn as nn
from PIL import Image
from sklearn.metrics import accuracy_score, classification_report, f1_score
from torchvision import models
from xgboost import XGBClassifier

import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.config import CLASS_NAMES, PATCH_PAD, PATCH_SIZE  # noqa: E402
from app.preprocess import crop_patch, to_tensor  # noqa: E402


def load_split(data_root: Path, split_file: str) -> list[tuple[Path, tuple[int, int, int, int], int]]:
    """Return (test_image_path, bbox, class_index) for every annotated defect."""
    samples = []
    for line in (data_root / split_file).read_text().splitlines():
        parts = line.split()
        if len(parts) != 2:
            continue
        img_rel, ann_rel = parts
        # The split file lists "<id>.jpg"; the defective image is "<id>_test.jpg".
        img_path = data_root / img_rel
        img_path = img_path.with_name(img_path.stem + "_test.jpg")
        ann_path = data_root / ann_rel
        if not img_path.exists() or not ann_path.exists():
            continue
        for ann in ann_path.read_text().splitlines():
            vals = ann.replace(",", " ").split()
            if len(vals) != 5:
                continue
            x1, y1, x2, y2, cls = map(int, vals)
            samples.append((img_path, (x1, y1, x2, y2), cls - 1))
    return samples


def build_tensors(samples) -> tuple[torch.Tensor, torch.Tensor]:
    cache: dict[Path, Image.Image] = {}
    xs, ys = [], []
    for path, bbox, cls in samples:
        if path not in cache:
            cache = {path: Image.open(path).convert("RGB")}  # boards are grouped; keep one open
        xs.append(to_tensor(crop_patch(cache[path], bbox, PATCH_PAD), PATCH_SIZE))
        ys.append(cls)
    return torch.stack(xs), torch.tensor(ys)


def augment(batch: torch.Tensor) -> torch.Tensor:
    # PCB defects are orientation-invariant: random flips and 90-degree rotations.
    if random.random() < 0.5:
        batch = batch.flip(3)
    if random.random() < 0.5:
        batch = batch.flip(2)
    k = random.randint(0, 3)
    return torch.rot90(batch, k, dims=(2, 3)) if k else batch


@torch.no_grad()
def embed(backbone: nn.Module, x: torch.Tensor, bs: int = 256) -> tuple[np.ndarray, np.ndarray]:
    backbone.eval()
    feats, logits = [], []
    for i in range(0, len(x), bs):
        f = backbone.features(x[i : i + bs])
        feats.append(f.numpy())
        logits.append(backbone.fc(f).numpy())
    return np.concatenate(feats), np.concatenate(logits)


class Net(nn.Module):
    def __init__(self, pretrained: bool):
        super().__init__()
        weights = models.ResNet18_Weights.IMAGENET1K_V1 if pretrained else None
        r = models.resnet18(weights=weights)
        r.fc = nn.Identity()
        self.backbone = r
        self.fc = nn.Linear(512, len(CLASS_NAMES))

    def features(self, x):
        return self.backbone(x)

    def forward(self, x):
        return self.fc(self.backbone(x))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True, type=Path, help="DeepPCB PCBData folder")
    ap.add_argument("--out", default=Path("models"), type=Path)
    ap.add_argument("--epochs", default=8, type=int)
    ap.add_argument("--batch", default=64, type=int)
    ap.add_argument("--seed", default=42, type=int)
    args = ap.parse_args()

    random.seed(args.seed); np.random.seed(args.seed); torch.manual_seed(args.seed)
    args.out.mkdir(parents=True, exist_ok=True)

    trainval = load_split(args.data, "trainval.txt")
    test = load_split(args.data, "test.txt")
    # Hold out 10% of trainval *boards* (not patches) for model selection.
    boards = sorted({p for p, _, _ in trainval})
    random.shuffle(boards)
    val_boards = set(boards[: len(boards) // 10])
    train = [s for s in trainval if s[0] not in val_boards]
    val = [s for s in trainval if s[0] in val_boards]
    print(f"patches  train={len(train)}  val={len(val)}  test={len(test)}")

    t0 = time.time()
    Xtr, ytr = build_tensors(train)
    Xva, yva = build_tensors(val)
    Xte, yte = build_tensors(test)
    print(f"loaded patches in {time.time() - t0:.0f}s")

    net = Net(pretrained=True)
    opt = torch.optim.AdamW(net.parameters(), lr=3e-4, weight_decay=1e-4)
    steps = args.epochs * ((len(Xtr) + args.batch - 1) // args.batch)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=1e-3, total_steps=steps)
    loss_fn = nn.CrossEntropyLoss(label_smoothing=0.05)

    best_acc, best_state = -1.0, None
    for epoch in range(1, args.epochs + 1):
        net.train()
        perm = torch.randperm(len(Xtr))
        t0, total = time.time(), 0.0
        for i in range(0, len(perm), args.batch):
            idx = perm[i : i + args.batch]
            xb, yb = augment(Xtr[idx]), ytr[idx]
            opt.zero_grad()
            loss = loss_fn(net(xb), yb)
            loss.backward()
            opt.step(); sched.step()
            total += loss.item() * len(idx)
        _, val_logits = embed(net, Xva)
        acc = accuracy_score(yva.numpy(), val_logits.argmax(1))
        print(f"epoch {epoch}/{args.epochs}  loss={total / len(Xtr):.4f}  val_acc={acc:.4f}  ({time.time() - t0:.0f}s)", flush=True)
        if acc > best_acc:
            best_acc, best_state = acc, {k: v.clone() for k, v in net.state_dict().items()}

    net.load_state_dict(best_state)

    # Stage 2: XGBoost on frozen 512-d embeddings (tree models need no feature scaling).
    Ftr, _ = embed(net, Xtr)
    Fva, _ = embed(net, Xva)
    Fte, te_logits = embed(net, Xte)
    xgb = XGBClassifier(
        n_estimators=400, max_depth=6, learning_rate=0.05, subsample=0.9,
        colsample_bytree=0.5, tree_method="hist", eval_metric="mlogloss",
        early_stopping_rounds=30, random_state=args.seed,
    )
    xgb.fit(Ftr, ytr.numpy(), eval_set=[(Fva, yva.numpy())], verbose=False)

    y = yte.numpy()
    cnn_pred = te_logits.argmax(1)
    hyb_pred = xgb.predict(Fte)
    metrics = {
        "cnn_test_accuracy": round(float(accuracy_score(y, cnn_pred)), 4),
        "cnn_test_macro_f1": round(float(f1_score(y, cnn_pred, average="macro")), 4),
        "hybrid_test_accuracy": round(float(accuracy_score(y, hyb_pred)), 4),
        "hybrid_test_macro_f1": round(float(f1_score(y, hyb_pred, average="macro")), 4),
    }
    print(json.dumps(metrics, indent=2))
    print(classification_report(y, hyb_pred, target_names=CLASS_NAMES, digits=3))

    torch.save(net.state_dict(), args.out / "resnet18_pcb.pth")
    joblib.dump(xgb, args.out / "xgboost_classifier.joblib")
    meta = {
        "model_type": "ResNet-18 features + XGBoost (hybrid)",
        "cnn_backbone": "ResNet-18 (ImageNet init, fine-tuned)",
        "embedding_dim": 512,
        "classes": CLASS_NAMES,
        "patch_size": PATCH_SIZE,
        "patch_pad": PATCH_PAD,
        "dataset": "DeepPCB, official split (trainval 999 boards / test 499 boards)",
        "train_patches": len(train), "val_patches": len(val), "test_patches": len(test),
        **metrics,
    }
    (args.out / "model_metadata.json").write_text(json.dumps(meta, indent=2))
    print("saved to", args.out.resolve())


if __name__ == "__main__":
    main()
