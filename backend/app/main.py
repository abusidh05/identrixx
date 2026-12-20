"""IDENTRIX FastAPI application.

Run locally:  uvicorn app.main:app --reload --port 8000
API docs:     http://localhost:8000/docs
"""

from __future__ import annotations

import logging
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import access, agents, audit, auth, credentials, system
from app.core.config import get_settings
from app.core.database import create_all, session_factory
from app.services import seed
from app.services.errors import ServiceError

logger = logging.getLogger("identrix")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()
    create_all()
    with session_factory()() as db:
        seed.seed_catalogue(db)
        db.commit()
        if settings.seed_on_startup and seed.is_empty(db):
            logger.info("Empty database – loading demonstration data")
            seed.seed_demo(db)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="IDENTRIX API",
        description=(
            "Zero Trust Identity and Access Management for Autonomous AI Agents. "
            "University research prototype – agents and data are simulated."
        ),
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(ServiceError)
    async def service_error(_: Request, exc: ServiceError):
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message, "code": exc.code})

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, exc: RequestValidationError):
        problems = [
            {"field": ".".join(str(p) for p in err.get("loc", [])[1:]), "message": err.get("msg", "invalid")}
            for err in exc.errors()
        ]
        return JSONResponse(status_code=422, content={"detail": "Validation failed.", "errors": problems})

    @app.exception_handler(Exception)
    async def unexpected_error(_: Request, exc: Exception):
        error_id = uuid.uuid4().hex[:12]
        logger.exception("Unhandled error %s", error_id, exc_info=exc)
        return JSONResponse(status_code=500, content={"detail": "Internal server error.", "error_id": error_id})

    for router in (system.router, auth.router, agents.router, credentials.router, access.router, audit.router):
        app.include_router(router, prefix="/api")

    @app.get("/", include_in_schema=False)
    def root() -> dict:
        return {"name": "IDENTRIX API", "docs": "/docs", "health": "/api/health"}

    return app


app = create_app()
