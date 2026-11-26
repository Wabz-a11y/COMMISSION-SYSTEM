"""Re-exports the unified FastAPI app from email-api/main.py for Vercel compatibility."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from main import app  # noqa: E402, F401
