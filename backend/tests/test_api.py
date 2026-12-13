"""End-to-end API tests against the real model artifacts and bundled samples."""

import io
import json

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import SAMPLES_DIR
from app.main import app

MANIFEST = json.loads((SAMPLES_DIR / "manifest.json").read_text())


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:  # runs lifespan -> loads models
        yield c


def _png(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["model_loaded"] is True


def test_model_metadata(client):
    meta = client.get("/model").json()
    assert meta["embedding_dim"] == 512
    assert len(meta["classes"]) == 6


def test_sample_prediction_matches_ground_truth(client):
    s = MANIFEST[0]
    body = client.post(f"/samples/{s['id']}/predict").json()
    assert body["mode"] == "template"
    assert body["defectCount"] >= 1
    d = body["defects"][0]
    assert d["zoomUrl"].startswith("data:image/png;base64,")
    assert d["gradcamUrl"].startswith("data:image/jpeg;base64,")
    assert abs(sum(d["probabilities"].values()) - 1) < 1e-3


def test_upload_with_template(client):
    s = MANIFEST[1]
    files = {
        "file": ("t.jpg", (SAMPLES_DIR / s["test"]).read_bytes(), "image/jpeg"),
        "template": ("m.jpg", (SAMPLES_DIR / s["template"]).read_bytes(), "image/jpeg"),
    }
    r = client.post("/predict", files=files)
    assert r.status_code == 200
    assert r.json()["defectCount"] >= 1


def test_identical_images_have_no_defects(client):
    tmpl = (SAMPLES_DIR / MANIFEST[0]["template"]).read_bytes()
    r = client.post("/predict", files={"file": ("a.jpg", tmpl, "image/jpeg"), "template": ("b.jpg", tmpl, "image/jpeg")})
    assert r.status_code == 200
    assert r.json()["status"] == "no_defects"


def test_full_board_without_template_runs_reference_free(client):
    s = MANIFEST[0]
    r = client.post("/predict", files={"file": ("a.jpg", (SAMPLES_DIR / s["test"]).read_bytes(), "image/jpeg")})
    assert r.status_code == 200
    body = r.json()
    assert body["mode"] == "selfref"
    assert body["notice"] is None  # a DeepPCB scan is in-domain
    centre = lambda b: ((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)
    found = sum(any(g["bbox"][0] <= centre(d["bbox"])[0] <= g["bbox"][2] and
                    g["bbox"][1] <= centre(d["bbox"])[1] <= g["bbox"][3] for d in body["defects"])
                for g in s["groundTruth"])
    assert found >= len(s["groundTruth"]) - 1


def test_defect_free_board_without_template_is_mostly_clean(client):
    tmpl = (SAMPLES_DIR / MANIFEST[0]["template"]).read_bytes()
    r = client.post("/predict", files={"file": ("a.jpg", tmpl, "image/jpeg")})
    assert r.status_code == 200
    assert r.json()["defectCount"] <= 2


def test_photo_like_image_gets_a_notice(client):
    rng = np.random.default_rng(0)
    img = Image.fromarray(rng.integers(60, 200, (400, 400, 3), dtype=np.uint8))
    r = client.post("/predict", files={"file": ("p.png", _png(img), "image/png")})
    assert r.status_code == 200
    assert r.json()["notice"]


def test_small_patch_without_template_is_classified(client):
    s = MANIFEST[0]
    x1, y1, x2, y2 = s["groundTruth"][0]["bbox"]
    patch = Image.open(SAMPLES_DIR / s["test"]).crop((x1, y1, x2, y2))
    r = client.post("/predict", files={"file": ("p.png", _png(patch), "image/png")})
    assert r.status_code == 200
    assert r.json()["mode"] == "patch"
    assert r.json()["defectCount"] == 1


def test_invalid_image_rejected(client):
    r = client.post("/predict", files={"file": ("x.jpg", b"not an image", "image/jpeg")})
    assert r.status_code == 400


def test_unknown_sample_404(client):
    assert client.post("/samples/nope/predict").status_code == 404
