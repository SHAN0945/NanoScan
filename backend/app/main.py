"""NanoScan inference API."""

from __future__ import annotations

import io
import json
import logging
import sys
import time
import uuid
from contextlib import asynccontextmanager

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from PIL import Image, UnidentifiedImageError

from . import visualize as viz
from .config import (ALLOWED_ORIGINS, CLASS_CODES, CLASS_LABELS, CLASS_NAMES, MAX_DEFECTS,
                     MAX_UPLOAD_BYTES, SAMPLES_DIR)
from .localize import expand_box, find_defects
from .model import DefectClassifier

VERSION = "2.0.0"
MAX_PIXELS = 4096 * 4096
PATCH_MODE_MAX_SIDE = 160  # images this small are treated as an already-cropped defect patch
CLASSIFY_MIN_SIDE = 32     # tuned on trainval boards: matches the scale of training crops


class JsonFormatter(logging.Formatter):
    def format(self, record):
        entry = {"severity": record.levelname, "message": record.getMessage(), "logger": record.name}
        entry.update(getattr(record, "extra_fields", {}))
        return json.dumps(entry)


handler = logging.StreamHandler(sys.stdout)
handler.setFormatter(JsonFormatter())
logging.basicConfig(level=logging.INFO, handlers=[handler], force=True)
log = logging.getLogger("nanoscan.api")

state: dict = {}


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Fail fast: if the models cannot load, the process exits and the Space shows the error,
    # instead of serving 500s forever.
    state["model"] = DefectClassifier()
    manifest = SAMPLES_DIR / "manifest.json"
    state["samples"] = json.loads(manifest.read_text()) if manifest.exists() else []
    log.info("startup complete", extra={"extra_fields": {"samples": len(state["samples"]), "version": VERSION}})
    yield


app = FastAPI(title="NanoScan PCB Defect API", version=VERSION, lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=ALLOWED_ORIGINS, allow_methods=["GET", "POST"], allow_headers=["*"])


@app.middleware("http")
async def access_log(request: Request, call_next):
    rid = request.headers.get("x-request-id", uuid.uuid4().hex[:12])
    t0 = time.perf_counter()
    response = await call_next(request)
    ms = round((time.perf_counter() - t0) * 1000, 1)
    response.headers["x-request-id"] = rid
    log.info("request", extra={"extra_fields": {
        "request_id": rid, "method": request.method, "path": request.url.path,
        "status": response.status_code, "latency_ms": ms}})
    return response


@app.exception_handler(Exception)
async def unhandled(_: Request, exc: Exception):
    log.exception("unhandled error")
    return JSONResponse(status_code=500, content={"error": "Internal server error"})


# ---------------------------------------------------------------- helpers

def _read_image(upload: UploadFile, field: str) -> Image.Image:
    data = upload.file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"{field}: file exceeds {MAX_UPLOAD_BYTES // (1024 * 1024)} MB")
    if not data:
        raise HTTPException(400, f"{field}: empty file")
    try:
        img = Image.open(io.BytesIO(data))
        if img.width * img.height > MAX_PIXELS:
            raise HTTPException(413, f"{field}: image dimensions too large")
        return img.convert("RGB")
    except (UnidentifiedImageError, OSError):
        raise HTTPException(400, f"{field}: not a valid image (JPG/PNG/WEBP/BMP)")


def _defect_id(cls: str, n: int) -> str:
    return f"D-{CLASS_CODES[cls]}-{n:02d}"


def _run(test: Image.Image, template: Image.Image | None) -> dict:
    t0 = time.perf_counter()
    rgb = np.asarray(test)
    if template is not None:
        mode = "template"
        boxes = [expand_box(b, CLASSIFY_MIN_SIDE, test.width, test.height)
                 for b in find_defects(rgb, np.asarray(template))[:MAX_DEFECTS]]
    elif max(test.size) <= PATCH_MODE_MAX_SIDE:
        mode = "patch"
        boxes = [(0, 0, test.width, test.height)]
    else:
        raise HTTPException(422, "A defect-free reference (template) image of the same board is required "
                                 "for full-board inspection. Upload one, or upload a cropped defect patch.")
    t_loc = time.perf_counter()
    preds = state["model"].classify(test, boxes)
    t_cls = time.perf_counter()

    defects = []
    for n, p in enumerate(preds, 1):
        cls = CLASS_NAMES[p.class_index]
        defects.append({
            "index": n,
            "class": cls,
            "label": CLASS_LABELS[cls],
            "defectId": _defect_id(cls, n),
            "confidence": round(p.confidence, 4),
            "bbox": list(p.bbox),
            "probabilities": dict(zip(CLASS_NAMES, p.probabilities)),
            "cnnAgrees": p.cnn_class_index == p.class_index,
            "zoomUrl": viz.to_data_url(viz.zoom(rgb, p.bbox)),
            "gradcamUrl": viz.to_data_url(viz.gradcam_overlay(rgb, p.bbox, p.gradcam), fmt="jpeg"),
        })

    top = max(defects, key=lambda d: d["confidence"]) if defects else None
    return {
        "status": "defects_found" if defects else "no_defects",
        "mode": mode,
        "defectCount": len(defects),
        "defects": defects,
        "bboxUrl": viz.to_data_url(viz.draw_boxes(rgb, preds)),
        # Flat fields for the primary defect, kept for frontend compatibility.
        "label": top["label"] if top else "No defect detected",
        "defectId": top["defectId"] if top else None,
        "confidence": top["confidence"] if top else None,
        "zoomUrl": top["zoomUrl"] if top else None,
        "gradcamUrl": top["gradcamUrl"] if top else None,
        "timingMs": {"localize": round((t_loc - t0) * 1000, 1), "classify": round((t_cls - t_loc) * 1000, 1)},
        "model": {"version": VERSION, "type": state["model"].metadata["model_type"]},
    }


# ---------------------------------------------------------------- routes

@app.get("/", include_in_schema=False)
def root():
    return {"service": "NanoScan PCB Defect API", "version": VERSION, "docs": "/docs", "health": "/health"}


@app.get("/health")
def health():
    return {"status": "ok", "model_loaded": "model" in state, "version": VERSION}


@app.get("/model")
def model_info():
    return state["model"].metadata


@app.post("/predict")
def predict(file: UploadFile = File(...), template: UploadFile | None = File(None)):
    test = _read_image(file, "file")
    tmpl = _read_image(template, "template") if template is not None else None
    return _run(test, tmpl)


@app.get("/samples")
def list_samples():
    return [{k: s[k] for k in ("id", "board", "groundTruth")} for s in state["samples"]]


def _sample(sample_id: str) -> dict:
    s = next((s for s in state["samples"] if s["id"] == sample_id), None)
    if s is None:
        raise HTTPException(404, "Unknown sample id")
    return s


@app.get("/samples/{sample_id}/{kind}")
def sample_image(sample_id: str, kind: str):
    if kind not in ("test", "template"):
        raise HTTPException(404, "kind must be 'test' or 'template'")
    return FileResponse(SAMPLES_DIR / _sample(sample_id)[kind], media_type="image/jpeg",
                        headers={"Cache-Control": "public, max-age=86400"})


@app.post("/samples/{sample_id}/predict")
def predict_sample(sample_id: str):
    s = _sample(sample_id)
    test = Image.open(SAMPLES_DIR / s["test"]).convert("RGB")
    tmpl = Image.open(SAMPLES_DIR / s["template"]).convert("RGB")
    result = _run(test, tmpl)
    result["groundTruth"] = s["groundTruth"]
    return result
