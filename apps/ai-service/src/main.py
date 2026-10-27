"""FleetOps AI Service - FastAPI Application Entrypoint"""

import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from src.config import settings
from src.core.database import close_db, init_db
from src.core.errors import AppException
from src.routes.documents import router as documents_router
from src.routes.health import router as health_router
from src.routes.rag import router as rag_router
from src.routes.agent import router as agent_router

# Configure structured logging
logging.basicConfig(
    level=settings.LOG_LEVEL.upper(),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("fleetops-ai-service")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initializes pgvector extension and knowledge tables on startup"""
    logger.info("Initializing FleetOps AI database and vector tables...")
    try:
        await init_db()
        logger.info("Database and pgvector tables successfully verified.")
    except Exception as e:
        logger.error(f"Failed to initialize AI database: {e}")
        raise

    yield

    logger.info("Shutting down FleetOps AI database pools...")
    await close_db()


app = FastAPI(
    title="FleetOps AI Service",
    description="Tenant-Scoped RAG Foundation & Equipment Guidance Assistant",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs" if settings.ENVIRONMENT != "production" else None,
    redoc_url="/redoc" if settings.ENVIRONMENT != "production" else None,
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(AppException)
async def app_exception_handler(request: Request, exc: AppException):
    """Handle structured domain and security exceptions"""
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "success": False,
            "error": {
                "code": exc.code,
                "message": exc.message,
                "details": exc.details,
            },
        },
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    """Handle unexpected server exceptions"""
    logger.exception(f"Unhandled exception on {request.method} {request.url.path}: {exc}")
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "success": False,
            "error": {
                "code": "INTERNAL_SERVER_ERROR",
                "message": "An unexpected server error occurred in AI service",
            },
        },
    )


# Register routes
app.include_router(health_router)
app.include_router(documents_router)
app.include_router(rag_router)
app.include_router(agent_router)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "src.main:app",
        host=settings.HOST,
        port=settings.PORT,
        reload=settings.ENVIRONMENT == "development",
    )
