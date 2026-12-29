"""Snapshot the book indexes for static builds, including offline study."""
import json
from pathlib import Path
from data import polity_opening, subjects_data

if __name__ == '__main__':
    output = Path(__file__).resolve().parents[1] / "frontend/src/indexes.json"
    books = {**subjects_data, "Polity": polity_opening + subjects_data["Polity"]}
    output.write_text(json.dumps(books, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
