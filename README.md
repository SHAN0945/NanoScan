# NanoScan: PCB Defect Detection

NanoScan finds and classifies manufacturing defects on printed circuit boards.
You upload an image of a board together with a defect-free reference image of the same design.
NanoScan marks every defect, names its type, and shows a Grad-CAM heatmap of what the model looked at.
Gemini then suggests how to repair it.

```
Browser ──► Next.js on Vercel ───────────────► Inference API on Hugging Face Spaces (FastAPI)
            (UI, auth, API proxy)               1. align board to reference (phase correlation)
                 │                              2. tolerance-band comparison → defect regions
              MongoDB Atlas (users)             3. ResNet-18 embedding → XGBoost class
              Gemini (repair advice)            4. Grad-CAM explanation
```

## Results

Evaluated on the DeepPCB official **test split**: 499 boards and 3,140 annotated defects, none used in training or tuning.

| Stage | Metric | Score |
|---|---|---|
| Classification | Accuracy on annotated defect regions (ResNet-18 + XGBoost) | 99.2% (macro-F1 99.3%) |
| Localization | Recall: annotated defects found | 94.4% |
| Localization | Precision: reported regions that are real defects | 87.4% |
| Full pipeline | Classification accuracy on the defects it finds | 98.3% |
| Full pipeline | Defects both found **and** correctly classified | 92.8% |

The CNN head alone also reaches 99.2%, so XGBoost does not improve accuracy on this dataset.
Inference takes about 0.5 s per board on CPU.

Defect classes: open, short, mousebite, spur, spurious copper, pin-hole.

## Repository layout

```
backend/            FastAPI inference service (deployed to a Hugging Face Space)
  app/              API, localization, model, visualization
  models/           trained artifacts (ResNet-18 weights, XGBoost, metadata)
  samples/          20 held-out DeepPCB test boards used by the dashboard
  training/         reproducible training and sample-export scripts
  tests/            end-to-end API tests
  server.py         entrypoint (`python server.py`)
frontend/           Next.js 15 app (NextAuth, MongoDB, Gemini), deployed to Vercel
scripts/            deployment helpers
```

## Run locally

**Backend**:

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate                  # Linux/macOS: source .venv/bin/activate
pip install -r requirements-dev.txt
python server.py                        # http://localhost:7860, docs at /docs
pytest -q                               # tests
```

**Frontend**:

```bash
cd frontend
cp .env.example .env.local              # fill in values
npm install
npm run dev                             # http://localhost:3000
```

## Deploy

**Backend → Hugging Face Spaces**

```bash
hf auth login                           # token with write access
python scripts/deploy_hf.py --space <user>/<space>
```

The Space runs `server.py` directly. The script uploads only the files the Space needs and removes stale ones.

**Frontend → Vercel**: import the repository with **Root Directory = `frontend`**, then set these environment variables:
`BACKEND_URL` (`https://<user>-<space>.hf.space`), `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `MONGODB_URI`, `GEMINI_API_KEY`
and, optionally, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

## Retrain the model

Download [DeepPCB](https://github.com/tangsanli5201/DeepPCB), then:

```bash
cd backend
python -m training.train --data /path/to/DeepPCB/PCBData --out models
python -m training.make_samples --data /path/to/DeepPCB/PCBData
```

Training crops each annotated defect from the **defective** board image (`*_test.jpg`).
It fine-tunes an ImageNet ResNet-18 with flip and rotation augmentation, then fits XGBoost on the 512-dimensional embeddings.
Validation is split by board, so no board appears in both training and validation.
Localization thresholds and box scaling were tuned on training boards only.
