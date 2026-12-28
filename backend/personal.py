"""Optional single-owner Mac deployment behind Tailscale Serve. Never expose publicly."""
import os
from pathlib import Path
import re

from fastapi import FastAPI, Depends, HTTPException, Request
from fastapi.responses import HTMLResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
import uvicorn

ROOT = Path(__file__).resolve().parent
DIST = ROOT.parent / "frontend" / "dist"


def create_app(dist=DIST):
    import study
    import tutor

    origin = os.getenv("PLANNER_PERSONAL_ORIGIN", "")
    owner = os.getenv("PLANNER_OWNER_LOGIN", "").strip()
    if (not re.fullmatch(r"https://[a-z0-9-]+\.[a-z0-9-]+\.ts\.net", origin)
            or not owner or len(os.getenv("PLANNER_ACCESS_KEY", "")) < 32
            or os.getenv("PLANNER_LOCAL") == "1"):
        raise RuntimeError("Use a private HTTPS ts.net origin, owner login and a strong planner key. Disable PLANNER_LOCAL.")
    html = (dist / "index.html").read_text(encoding="utf-8").replace(
        "<head>", '<head><meta name="planner-mode" content="personal">', 1)
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def owner_only(request: Request, call_next):
        # Serve strips incoming identity headers and supplies its own over loopback.
        headers = request.headers
        if (not request.client or request.client.host != "127.0.0.1"
                or headers.getlist("tailscale-user-login") != [owner]
                or headers.get("host") != origin[8:]
                or headers.get("origin", origin) != origin
                or (request.method not in ("GET", "HEAD") and headers.get("origin") != origin)
                or (request.url.path.startswith("/api/") and headers.get("x-study-client") != "planner")):
            return PlainTextResponse("Private planner", status_code=403)
        result = await call_next(request)
        result.headers["Cache-Control"] = "private, no-store"
        result.headers["Referrer-Policy"] = "no-referrer"
        result.headers["Content-Security-Policy"] = (
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
            "worker-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
        return result

    app.include_router(study.router)

    @app.post("/api/study/tutor/review", dependencies=[Depends(study.authorize)])
    def ask(data: tutor.Review):
        # Sign-in, changing consent, and account controls stay on the Mac.
        if not data.useSaved or data.remember or data.creditsDisabled:
            raise HTTPException(403, "Confirm credit settings in the local planner on your Mac first.")
        try:
            return tutor.review(data)
        except HTTPException as exc:
            if exc.status_code == 401 or "Confirm the app credit" in str(exc.detail):
                raise HTTPException(403, "Reconnect or confirm app credit settings locally on your Mac.") from exc
            raise

    @app.get("/")
    @app.get("/index.html")
    def home():
        return HTMLResponse(html)

    app.mount("/", StaticFiles(directory=str(dist)))
    return app


if __name__ == "__main__":
    os.chdir(ROOT)
    if not os.getenv("DATABASE_URL"):
        path = Path(os.getenv("DATABASE_PATH") or ROOT / ".local" / "progress.db").resolve()
        if not path.is_file():
            raise RuntimeError("Start the local preview once or configure the shared database first.")
        os.environ["DATABASE_PATH"] = str(path)
    app = create_app()
    import study
    study.storage.init_db()
    study.exchange(since=0)
    uvicorn.run(app, host="127.0.0.1", port=8020, proxy_headers=False, access_log=False)
