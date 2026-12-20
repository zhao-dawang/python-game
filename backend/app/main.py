"""FastAPI server for PyBot Quest (星核工坊)."""

from __future__ import annotations

import json
import mimetypes
from functools import lru_cache
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from app.config import DATA_DIR, ROOT_DIR, Settings, get_settings
from app.rate_limit import SlidingWindowRateLimiter, extract_client_ip
from app.schemas import (
    HealthResponse,
    MentorHintRequest,
    WorkshopGenerateRequest,
    WorkshopGenerateResponse,
)
from app.services.mentor import MentorService
from app.services.workshop import WorkshopService

# Ensure WebAssembly & ES module MIME types are registered on all OSes (especially Windows)
mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("text/javascript", ".mjs")

app = FastAPI(
    title="PyBot Quest (星核工坊) API",
    version="1.0.0",
)

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@lru_cache(maxsize=1)
def _load_levels() -> list[dict[str, Any]]:
    levels_path = DATA_DIR / "levels.json"
    return json.loads(levels_path.read_text(encoding="utf-8"))


@app.get("/api/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    settings = get_settings()
    levels = _load_levels()
    return HealthResponse(
        status="ok",
        ai_mode="online" if settings.ai_mode == "online" else "offline",
        model=settings.ai_model if settings.ai_mode == "online" else "offline-socratic-v1",
        levels_count=len(levels),
    )


@app.get("/api/levels")
async def list_levels() -> dict[str, Any]:
    return {"levels": _load_levels()}


rate_limiter = SlidingWindowRateLimiter(
    limit_per_hour=get_settings().rate_limit_per_hour
)


def _enforce_online_rate_limit(request: Request, settings: Settings) -> None:
    """Apply per-IP quota only when real online LLM calls are enabled."""
    if settings.ai_mode != "online":
        return
    allowed, retry_after = rate_limiter.check_and_record(
        extract_client_ip(request, trust_proxy_headers=settings.trust_proxy_headers)
    )
    if not allowed:
        wait_mins = max(1, (retry_after + 59) // 60)
        raise HTTPException(
            status_code=429,
            detail=f"当前在线 AI 请求次数已达每小时上限，请约 {wait_mins} 分钟后再试（右侧关卡内置 3 级提示仍可随时离线使用）。",
            headers={"Retry-After": str(retry_after)},
        )


@app.post("/api/mentor/hint")
async def mentor_hint(req: MentorHintRequest, request: Request) -> StreamingResponse:
    settings = get_settings()
    _enforce_online_rate_limit(request, settings)
    service = MentorService(settings)
    return StreamingResponse(
        service.stream_hint(req),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-store",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/api/workshop/generate", response_model=WorkshopGenerateResponse)
async def workshop_generate(
    req: WorkshopGenerateRequest, request: Request
) -> WorkshopGenerateResponse:
    settings = get_settings()
    _enforce_online_rate_limit(request, settings)
    service = WorkshopService(settings)
    return await service.generate_level(req)


# ---------------------------------------------------------------------------
# Static frontend & self-hosted Pyodide mounting (production / single container)
# ---------------------------------------------------------------------------

FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"


class CachedStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope: Any) -> Any:
        response = await super().get_response(path, scope)
        if response.status_code == 200:
            response.headers["Cache-Control"] = "public, max-age=604800"
        return response


if FRONTEND_DIST.exists():
    pyodide_dir = FRONTEND_DIST / "pyodide"
    assets_dir = FRONTEND_DIST / "assets"
    if pyodide_dir.exists():
        app.mount("/pyodide", CachedStaticFiles(directory=str(pyodide_dir)), name="pyodide")
    if assets_dir.exists():
        app.mount("/assets", CachedStaticFiles(directory=str(assets_dir)), name="assets")


@app.get("/{full_path:path}", include_in_schema=False)
async def serve_spa(full_path: str) -> FileResponse:
    if full_path == "api" or full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found")
    dist_root = FRONTEND_DIST.resolve()
    index_file = dist_root / "index.html"
    if not index_file.is_file():
        raise HTTPException(status_code=404, detail="Frontend bundle not built")
    if full_path:
        try:
            candidate = (dist_root / full_path).resolve()
            if candidate.is_relative_to(dist_root) and candidate.is_file():
                return FileResponse(str(candidate))
        except (ValueError, OSError):
            pass
    return FileResponse(str(index_file))
