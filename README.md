# NanoScan: PCB Defect Detection

NanoScan finds and classifies manufacturing defects on printed circuit boards.
You upload an image of a board, optionally with a defect-free reference image of the same design.
NanoScan marks every defect, names its type, and shows a Grad-CAM heatmap of what the model looked at.
Gemini then suggests how to repair it.

```
Browser ──► Next.js on Vercel ───────────────► Inference API on Hugging Face Spaces (FastAPI)
            (UI, auth, API proxy)               1. find candidate defect regions (see below)
                 │                              2. ResNet-18 embedding → XGBoost class
              MongoDB Atlas (users)             3. Grad-CAM explanation
              Gemini (repair advice)
```

Defect regions are found in one of two ways:

- **With a reference image:** the board is aligned to the reference (phase correlation), and a tolerance-band comparison marks the pixels that differ.
- **Without a reference:** a defect-free version of the board is estimated from the board itself with morphological opening and closing, which removes thin extra copper and fills thin missing copper. The changed regions are candidates. A verifier (XGBoost on the ResNet-18 embedding) then rejects candidates that are normal geometry, such as track corners.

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

**Without a reference image**, measured end to end on the same 500 test boards:

| Metric | With reference | Without reference |
|---|---|---|
| Annotated defects found | 95.0% | 87.9% |
| Precision: reported regions that are real defects | 87.8% | 83.8% |
| Defects both found **and** correctly classified | 93.1% | 77.4% |

(These two columns use a slightly looser match rule than the table above: a prediction matches an annotation if either box contains the other's centre.)
Results on images unlike DeepPCB's binarized scans, such as colour photos, are not measured; the API attaches a warning to such results.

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
python -m training.train_verifier --data /path/to/DeepPCB/PCBData   # reference-free mode
```

The verifier is trained on candidate regions from trainval boards, labelled by matching them to the annotations. Its threshold is chosen on held-out trainval boards; test boards are used only for the reported numbers.

Training crops each annotated defect from the **defective** board image (`*_test.jpg`).
It fine-tunes an ImageNet ResNet-18 with flip and rotation augmentation, then fits XGBoost on the 512-dimensional embeddings.
Validation is split by board, so no board appears in both training and validation.
Localization thresholds and box scaling were tuned on training boards only.
