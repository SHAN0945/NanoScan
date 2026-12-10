"""Entrypoint for local runs and the Hugging Face Space (`python server.py`)."""

import os

import uvicorn

from app.main import app

if __name__ == "__main__":
    # Hugging Face Spaces route public traffic to port 7860.
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "7860")), workers=1, proxy_headers=True)
