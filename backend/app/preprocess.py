"""Image preprocessing shared by training and inference."""

from __future__ import annotations

import torch
from PIL import Image
from torchvision.transforms import functional as TF

MEAN = [0.485, 0.456, 0.406]
STD = [0.229, 0.224, 0.225]


def crop_patch(img: Image.Image, bbox: tuple[int, int, int, int], pad: int) -> Image.Image:
    """Crop a defect box plus `pad` pixels of context, clamped to the image."""
    x1, y1, x2, y2 = bbox
    w, h = img.size
    return img.crop((max(0, x1 - pad), max(0, y1 - pad), min(w, x2 + pad), min(h, y2 + pad)))


def to_tensor(patch: Image.Image, size: int) -> torch.Tensor:
    patch = patch.convert("RGB").resize((size, size), Image.BILINEAR)
    return TF.normalize(TF.to_tensor(patch), MEAN, STD)
