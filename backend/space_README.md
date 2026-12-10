---
title: NanoScan PCB Defect API
emoji: 🔬
colorFrom: indigo
colorTo: blue
sdk: gradio
sdk_version: 6.33.0
python_version: "3.11"
app_file: server.py
pinned: false
---

# NanoScan PCB Defect API

FastAPI service that localizes and classifies PCB manufacturing defects.
This Space runs `server.py` directly (plain Python, no container build of our own).

1. **Localization**: the inspected board is aligned to a defect-free reference
   (phase correlation), and a tolerance-band comparison finds extra or missing copper.
2. **Classification**: each region is cropped and embedded by a fine-tuned ResNet-18;
   an XGBoost classifier on the 512-d embedding predicts one of six DeepPCB defect types
   (open, short, mousebite, spur, spurious copper, pin-hole).
3. **Explainability**: Grad-CAM heatmap on the CNN's last residual block.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Liveness check |
| GET | `/model` | Model metadata and test metrics |
| POST | `/predict` | `file` (board image) + optional `template` (reference board), multipart |
| GET | `/samples` | Bundled held-out DeepPCB test boards |
| POST | `/samples/{id}/predict` | Run inference on a bundled sample |

Interactive docs: `/docs`.
