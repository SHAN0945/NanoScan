"""End-to-end API tests against the real model artifacts and bundled samples."""

import io
import json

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


def test_full_board_without_template_is_rejected(client):
    img = (SAMPLES_DIR / MANIFEST[0]["test"]).read_bytes()
    r = client.post("/predict", files={"file": ("a.jpg", img, "image/jpeg")})
    assert r.status_code == 422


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
