from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import admin, analytics, assistant, auth, documents, products, tools
from app.core.config import get_settings
from app.core.errors import install_error_handlers
from app.services.catalog import Catalog
from app.services.llm import build_llm
from app.services.tenancy import TenantRegistry

DESCRIPTION = """
Deterministic REST API over the validated NVIDIA product catalog (Excel).
Every specification is returned verbatim with its datasheet filename and page. No LLM is used here.
Performance metrics (INT8 TOPS, FP4 TFLOPS, FP32 TFLOPS), sparse/dense and Base/Super figures are never merged,
and NVIDIA modules are never mixed with complete third-party systems.
"""


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.catalog = Catalog.load(get_settings().catalog_file)  # fail fast if invalid
    app.state.tenants = TenantRegistry(app.state.catalog)
    app.state.llm = build_llm(get_settings())  # NullLLM when no key: deterministic APIs still work
    yield


def create_app() -> FastAPI:
    app = FastAPI(title="NVIDIA Marketplace Catalog API", version="0.1.0", description=DESCRIPTION, lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_list, allow_methods=["*"], allow_headers=["*"])
    install_error_handlers(app)
    app.include_router(products.router, prefix="/api")
    app.include_router(tools.router, prefix="/api")
    app.include_router(assistant.router, prefix="/api")
    app.include_router(auth.router, prefix="/api")
    app.include_router(admin.router, prefix="/api")
    app.include_router(documents.router, prefix="/api")
    app.include_router(analytics.router, prefix="/api")
    return app


app = create_app()
