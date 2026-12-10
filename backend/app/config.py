"""Central configuration. Values can be overridden with environment variables."""

import os
from pathlib import Path

# DeepPCB defect types, in annotation order (type 1..6 -> index 0..5).
CLASS_NAMES = ["open", "short", "mousebite", "spur", "spurious_copper", "pin_hole"]
CLASS_LABELS = {
    "open": "Open Circuit",
    "short": "Short Circuit",
    "mousebite": "Mouse Bite",
    "spur": "Spur",
    "spurious_copper": "Spurious Copper",
    "pin_hole": "Pin Hole",
}
CLASS_CODES = {
    "open": "OC", "short": "SC", "mousebite": "MB",
    "spur": "SP", "spurious_copper": "CU", "pin_hole": "PH",
}

# Patch preprocessing (shared by training and inference).
PATCH_SIZE = 128   # CNN input resolution
PATCH_PAD = 8      # context pixels added around each defect box

MODEL_DIR = Path(os.getenv("MODEL_DIR", Path(__file__).resolve().parents[1] / "models"))
SAMPLES_DIR = Path(os.getenv("SAMPLES_DIR", Path(__file__).resolve().parents[1] / "samples"))

MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_MB", "8")) * 1024 * 1024
MAX_DEFECTS = int(os.getenv("MAX_DEFECTS", "25"))
ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",") if o.strip()]
TORCH_THREADS = int(os.getenv("TORCH_THREADS", "2"))
