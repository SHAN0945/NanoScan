"""Render result images (bounding boxes, zoomed defect, Grad-CAM) as PNG data URLs."""

from __future__ import annotations

import base64

import cv2
import numpy as np

from .config import CLASS_NAMES, PATCH_PAD

# One BGR colour per class.
COLORS = [(60, 60, 230), (40, 170, 250), (200, 80, 220), (60, 200, 60), (230, 160, 40), (200, 200, 40)]


def to_data_url(bgr: np.ndarray, fmt: str = "png", max_side: int = 1280) -> str:
    """Encode as a data URL. Large images are downscaled to keep API responses small
    (the frontend proxy runs on Vercel, which caps response bodies at ~4.5 MB)."""
    h, w = bgr.shape[:2]
    if max(h, w) > max_side:
        s = max_side / max(h, w)
        bgr = cv2.resize(bgr, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA)
    if fmt == "jpeg":
        ok, buf = cv2.imencode(".jpg", bgr, [cv2.IMWRITE_JPEG_QUALITY, 85])
        mime = "image/jpeg"
    else:
        ok, buf = cv2.imencode(".png", bgr, [cv2.IMWRITE_PNG_COMPRESSION, 6])
        mime = "image/png"
    if not ok:
        raise RuntimeError("image encoding failed")
    return f"data:{mime};base64," + base64.b64encode(buf.tobytes()).decode()


def draw_boxes(rgb: np.ndarray, preds) -> np.ndarray:
    img = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    thick = max(2, img.shape[1] // 320)
    for n, p in enumerate(preds, 1):
        x1, y1, x2, y2 = p.bbox
        c = COLORS[p.class_index]
        cv2.rectangle(img, (x1, y1), (x2, y2), c, thick)
        tag = f"{n}:{CLASS_NAMES[p.class_index]}"
        (tw, th), _ = cv2.getTextSize(tag, cv2.FONT_HERSHEY_SIMPLEX, 0.45, 1)
        ty = y1 - 4 if y1 - th - 6 > 0 else y2 + th + 4
        cv2.rectangle(img, (x1, ty - th - 3), (x1 + tw + 4, ty + 2), c, -1)
        cv2.putText(img, tag, (x1 + 2, ty - 1), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1, cv2.LINE_AA)
    return img


def zoom(rgb: np.ndarray, bbox, size: int = 320) -> np.ndarray:
    x1, y1, x2, y2 = bbox
    h, w = rgb.shape[:2]
    # Show the defect with generous context.
    m = max(x2 - x1, y2 - y1)
    cx, cy = (x1 + x2) // 2, (y1 + y2) // 2
    half = max(m, 24)
    crop = rgb[max(0, cy - half):min(h, cy + half), max(0, cx - half):min(w, cx + half)]
    crop = cv2.resize(crop, (size, size), interpolation=cv2.INTER_NEAREST)
    return cv2.cvtColor(crop, cv2.COLOR_RGB2BGR)


def gradcam_overlay(rgb: np.ndarray, bbox, cam: np.ndarray, size: int = 320) -> np.ndarray:
    x1, y1, x2, y2 = bbox
    h, w = rgb.shape[:2]
    patch = rgb[max(0, y1 - PATCH_PAD):min(h, y2 + PATCH_PAD), max(0, x1 - PATCH_PAD):min(w, x2 + PATCH_PAD)]
    patch = cv2.resize(patch, (size, size), interpolation=cv2.INTER_NEAREST)
    heat = cv2.applyColorMap(np.uint8(255 * cv2.resize(cam, (size, size))), cv2.COLORMAP_JET)
    return cv2.addWeighted(cv2.cvtColor(patch, cv2.COLOR_RGB2BGR), 0.55, heat, 0.45, 0)
