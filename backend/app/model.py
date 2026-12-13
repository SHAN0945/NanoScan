"""Model loading, hybrid inference and Grad-CAM."""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass

import joblib
import numpy as np
import torch
import torch.nn as nn
from PIL import Image
from pytorch_grad_cam import GradCAM
from pytorch_grad_cam.utils.model_targets import ClassifierOutputTarget
from torchvision import models

from .config import CLASS_NAMES, MODEL_DIR, PATCH_PAD, PATCH_SIZE, TORCH_THREADS
from .preprocess import crop_patch, to_tensor

log = logging.getLogger("nanoscan.model")


class _Net(nn.Module):
    """Same layout as training.train.Net so the state dict loads directly."""

    def __init__(self):
        super().__init__()
        r = models.resnet18(weights=None)
        r.fc = nn.Identity()
        self.backbone = r
        self.fc = nn.Linear(512, len(CLASS_NAMES))

    def forward(self, x):
        return self.fc(self.backbone(x))


def box_features(embeddings: np.ndarray, raw_boxes) -> np.ndarray:
    """Verifier input: patch embedding plus the log size of the raw difference box."""
    size = np.array([[np.log1p(b[2] - b[0]), np.log1p(b[3] - b[1])] for b in raw_boxes], np.float32)
    return np.hstack([embeddings.astype(np.float32), size.reshape(len(raw_boxes), 2)])


@dataclass
class Prediction:
    bbox: tuple[int, int, int, int]
    class_index: int
    confidence: float
    probabilities: list[float]
    cnn_class_index: int
    gradcam: np.ndarray | None = None  # HxW in [0, 1], patch-sized


class DefectClassifier:
    def __init__(self):
        torch.set_num_threads(TORCH_THREADS)
        self.net = _Net()
        state = torch.load(MODEL_DIR / "resnet18_pcb.pth", map_location="cpu", weights_only=True)
        self.net.load_state_dict(state)
        self.net.eval()
        self.xgb = joblib.load(MODEL_DIR / "xgboost_classifier.joblib")
        self.metadata = json.loads((MODEL_DIR / "model_metadata.json").read_text())
        # Optional: filters candidates for reference-free inspection (training/train_verifier.py).
        verifier = MODEL_DIR / "defect_verifier.joblib"
        self.verifier = joblib.load(verifier) if verifier.exists() else None
        self.verifier_threshold = float(self.metadata.get("verifier", {}).get("threshold", 0.5))
        self.cam = GradCAM(model=self.net, target_layers=[self.net.backbone.layer4[-1]])
        log.info("models loaded from %s", MODEL_DIR)

    def verify(self, image: Image.Image, raw_boxes: list[tuple[int, int, int, int]],
               boxes: list[tuple[int, int, int, int]]) -> list[float]:
        """Probability that each candidate is a real defect (reference-free mode)."""
        if not boxes:
            return []
        if self.verifier is None:
            raise RuntimeError("defect_verifier.joblib is missing; run training/train_verifier.py")
        batch = torch.stack([to_tensor(crop_patch(image, b, PATCH_PAD), PATCH_SIZE) for b in boxes])
        with torch.no_grad():
            feats = self.net.backbone(batch).numpy()
        return [float(p) for p in self.verifier.predict_proba(box_features(feats, raw_boxes))[:, 1]]

    def classify(self, image: Image.Image, boxes: list[tuple[int, int, int, int]],
                 with_gradcam: bool = True) -> list[Prediction]:
        if not boxes:
            return []
        batch = torch.stack([to_tensor(crop_patch(image, b, PATCH_PAD), PATCH_SIZE) for b in boxes])
        with torch.no_grad():
            feats = self.net.backbone(batch)
            cnn_idx = self.net.fc(feats).argmax(1).numpy()
        probs = self.xgb.predict_proba(feats.numpy())
        idx = probs.argmax(1)

        cams = None
        if with_gradcam:
            targets = [ClassifierOutputTarget(int(i)) for i in idx]
            cams = self.cam(input_tensor=batch, targets=targets)

        return [
            Prediction(
                bbox=tuple(int(v) for v in b),
                class_index=int(idx[i]),
                confidence=float(probs[i, idx[i]]),
                probabilities=[round(float(p), 4) for p in probs[i]],
                cnn_class_index=int(cnn_idx[i]),
                gradcam=None if cams is None else cams[i],
            )
            for i, b in enumerate(boxes)
        ]
