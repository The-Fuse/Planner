"""Snapshot the book indexes for static builds, including offline study."""
import json
from pathlib import Path
from data import subjects_data

if __name__ == '__main__':
    output = Path(__file__).resolve().parents[1] / "frontend/src/indexes.json"
    output.write_text(json.dumps(subjects_data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
