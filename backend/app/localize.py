"""
Defect localization by golden-template comparison.

The board under inspection is aligned to a defect-free reference image of the
same design, both are binarized, and the pixel-wise difference is cleaned up
with morphology. Each remaining connected region is a candidate defect.
"""

from __future__ import annotations

import cv2
import numpy as np

TOLERANCE = 2        # pixels of displacement tolerated before a difference counts
MIN_AREA = 40        # ignore difference blobs smaller than this (pixels, after dilation)
MIN_BOX = 16         # grow tiny boxes to at least this size so the CNN sees context
MERGE_GAP = 6        # merge boxes closer than this many pixels


def _binarize(gray: np.ndarray) -> np.ndarray:
    blur = cv2.GaussianBlur(gray, (3, 3), 0)
    _, bw = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    return bw


def _align(test: np.ndarray, template: np.ndarray, max_shift: int = 20) -> np.ndarray:
    """Translate template onto test using phase correlation (robust to defects)."""
    win = cv2.createHanningWindow(test.shape[::-1], cv2.CV_32F)
    (dx, dy), _ = cv2.phaseCorrelate(template.astype(np.float32), test.astype(np.float32), win)
    if abs(dx) < 0.5 and abs(dy) < 0.5 or abs(dx) > max_shift or abs(dy) > max_shift:
        return template
    h, w = test.shape
    m = np.float32([[1, 0, dx], [0, 1, dy]])
    return cv2.warpAffine(template, m, (w, h), flags=cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE)


def _tolerant_diff(test_bw: np.ndarray, tmpl_bw: np.ndarray, tol: int) -> np.ndarray:
    """Pixels that differ from the template by more than `tol` pixels of displacement.

    A test pixel is only flagged if no pixel of the same polarity exists within
    `tol` pixels in the template, which absorbs small residual misalignment and
    edge jitter while keeping real extra/missing copper.
    """
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * tol + 1, 2 * tol + 1))
    extra_white = cv2.bitwise_and(test_bw, cv2.bitwise_not(cv2.dilate(tmpl_bw, k)))
    inv_t, inv_m = cv2.bitwise_not(test_bw), cv2.bitwise_not(tmpl_bw)
    extra_black = cv2.bitwise_and(inv_t, cv2.bitwise_not(cv2.dilate(inv_m, k)))
    return cv2.bitwise_or(extra_white, extra_black)


def _merge(boxes: list[list[int]]) -> list[list[int]]:
    merged = True
    while merged:
        merged = False
        out: list[list[int]] = []
        for b in boxes:
            for o in out:
                if (b[0] <= o[2] + MERGE_GAP and o[0] <= b[2] + MERGE_GAP and
                        b[1] <= o[3] + MERGE_GAP and o[1] <= b[3] + MERGE_GAP):
                    o[:] = [min(o[0], b[0]), min(o[1], b[1]), max(o[2], b[2]), max(o[3], b[3])]
                    merged = True
                    break
            else:
                out.append(list(b))
        boxes = out
    return boxes


def expand_box(box, min_side: int, width: int, height: int) -> tuple[int, int, int, int]:
    """Grow a box around its centre to at least `min_side` pixels per side.

    Difference blobs are tighter than the DeepPCB annotation boxes the classifier was
    trained on (median ~35 px); matching that scale improves classification accuracy.
    """
    x1, y1, x2, y2 = box
    cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
    w, h = max(x2 - x1, min_side), max(y2 - y1, min_side)
    return (int(max(0, cx - w / 2)), int(max(0, cy - h / 2)),
            int(min(width, cx + w / 2)), int(min(height, cy + h / 2)))


SELF_KERNEL = 9        # structuring element for the self-reference; tuned on trainval boards
SELF_MIN_AREA = 150    # ignore smaller difference blobs (pixels, after dilation)


def find_candidates_selfref(test_rgb: np.ndarray) -> list[tuple[int, int, int, int]]:
    """Candidate defect boxes without a reference image, largest first.

    A defect-free version of the board is estimated from the board itself:
    morphological opening removes thin extra copper (spurs, specks, shorts) and
    closing fills thin missing copper (pin holes, mouse bites, opens), while
    tracks and gaps wider than the kernel survive. Pixels that change are
    candidates. This is tuned for high recall; track corners and pad edges also
    change, so the candidates must be filtered by a verifier (see model.py).
    """
    gray = cv2.cvtColor(test_rgb, cv2.COLOR_RGB2GRAY)
    bw = _binarize(gray)
    se = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (SELF_KERNEL, SELF_KERNEL))
    open_close = cv2.morphologyEx(cv2.morphologyEx(bw, cv2.MORPH_OPEN, se), cv2.MORPH_CLOSE, se)
    close_open = cv2.morphologyEx(cv2.morphologyEx(bw, cv2.MORPH_CLOSE, se), cv2.MORPH_OPEN, se)
    diff = cv2.bitwise_or(cv2.bitwise_xor(bw, open_close), cv2.bitwise_xor(bw, close_open))
    diff = cv2.dilate(diff, np.ones((3, 3), np.uint8), iterations=3)

    n, _, stats, _ = cv2.connectedComponentsWithStats(diff, connectivity=8)
    boxes = [(int(x), int(y), int(x + w), int(y + h))
             for x, y, w, h, area in stats[1:] if area >= SELF_MIN_AREA]
    boxes.sort(key=lambda b: (b[2] - b[0]) * (b[3] - b[1]), reverse=True)
    return boxes


def suppress_overlaps(boxes):
    """Drop boxes whose centre lies inside an earlier (higher-ranked) box."""
    kept: list = []
    for b in boxes:
        cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
        if not any(k[0] <= cx <= k[2] and k[1] <= cy <= k[3] for k in kept):
            kept.append(b)
    return kept


def find_defects(test_rgb: np.ndarray, template_rgb: np.ndarray) -> list[tuple[int, int, int, int]]:
    """Return defect boxes (x1, y1, x2, y2) in test-image coordinates, largest first."""
    test = cv2.cvtColor(test_rgb, cv2.COLOR_RGB2GRAY)
    tmpl = cv2.cvtColor(template_rgb, cv2.COLOR_RGB2GRAY)
    if tmpl.shape != test.shape:
        tmpl = cv2.resize(tmpl, (test.shape[1], test.shape[0]), interpolation=cv2.INTER_AREA)

    test_bw = _binarize(test)
    tmpl_bw = _align(test_bw, _binarize(tmpl))

    diff = _tolerant_diff(test_bw, tmpl_bw, TOLERANCE)
    kernel = np.ones((3, 3), np.uint8)
    diff = cv2.morphologyEx(diff, cv2.MORPH_OPEN, kernel)   # drop isolated specks
    diff = cv2.dilate(diff, kernel, iterations=3)           # join fragments of one defect

    n, _, stats, _ = cv2.connectedComponentsWithStats(diff, connectivity=8)
    h, w = test.shape
    boxes = []
    for i in range(1, n):
        x, y, bw, bh, area = stats[i]
        if area < MIN_AREA:
            continue
        cx, cy = x + bw / 2, y + bh / 2
        bw, bh = max(bw, MIN_BOX), max(bh, MIN_BOX)
        boxes.append([int(max(0, cx - bw / 2)), int(max(0, cy - bh / 2)),
                      int(min(w, cx + bw / 2)), int(min(h, cy + bh / 2))])
    boxes = _merge(boxes)
    boxes.sort(key=lambda b: (b[2] - b[0]) * (b[3] - b[1]), reverse=True)
    return [tuple(b) for b in boxes]
