"""Run a loopback-only preview using the project's SQLite data or configured PostgreSQL."""
import os
from pathlib import Path
import sqlite3

import uvicorn

if __name__ == "__main__":
    root = Path(__file__).resolve().parent
    os.chdir(root)
    if not os.getenv("DATABASE_URL") and not os.getenv("DATABASE_PATH"):
        # The original progress.db is tracked. Keep new private notes out of git.
        db = root / ".local" / "progress.db"
        db.parent.mkdir(exist_ok=True)
        if not db.exists() and (root / "progress.db").exists():
            with sqlite3.connect("file:progress.db?mode=ro", uri=True) as src, sqlite3.connect(db) as dest:
                src.backup(dest)
        os.environ["DATABASE_PATH"] = str(db)
    os.environ["PLANNER_LOCAL"] = "1"
    from main import app
    from tutor import router
    app.include_router(router)
    # OAuth callback query parameters contain short-lived secrets.
    uvicorn.run(app, host="127.0.0.1", port=8000, proxy_headers=False, access_log=False)
