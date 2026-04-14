import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from starlette.middleware.base import BaseHTTPMiddleware

from backend.database import init_db
from backend.routers import people, items, registrations, leaderboard, settings, admin

UPLOADS_PATH = os.environ.get("UPLOADS_PATH", "data/uploads")
os.makedirs(UPLOADS_PATH, exist_ok=True)


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    yield


app = FastAPI(title="Counta", lifespan=lifespan)


class NoCacheStaticAssets(BaseHTTPMiddleware):
    """Prevent Cloudflare and browsers from caching JS, CSS, and HTML files."""
    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        path = request.url.path
        if path.startswith("/static/") and (path.endswith(".js") or path.endswith(".css")):
            response.headers["Cache-Control"] = "no-store, must-revalidate"
            response.headers["CDN-Cache-Control"] = "no-store"
        return response


app.add_middleware(NoCacheStaticAssets)

app.include_router(people.router, prefix="/api")
app.include_router(items.router, prefix="/api")
app.include_router(registrations.router, prefix="/api")
app.include_router(leaderboard.router, prefix="/api")
app.include_router(settings.router, prefix="/api")
app.include_router(admin.router, prefix="/api")

# Static file mounts
app.mount("/uploads", StaticFiles(directory=UPLOADS_PATH), name="uploads")
app.mount("/static", StaticFiles(directory="frontend"), name="static")


@app.get("/")
async def index():
    return FileResponse("frontend/index.html")


@app.get("/admin")
async def admin_page():
    return FileResponse("frontend/admin.html")


@app.get("/manifest.webmanifest")
async def manifest():
    return FileResponse("frontend/manifest.webmanifest", media_type="application/manifest+json")


@app.get("/sw.js")
async def service_worker():
    return FileResponse(
        "frontend/sw.js",
        media_type="application/javascript",
        headers={"Cache-Control": "no-store, must-revalidate", "CDN-Cache-Control": "no-store"},
    )


@app.get("/health")
async def health():
    return {"status": "ok"}
