"""Health and Readiness Probes for FleetOps AI Service"""

from fastapi import APIRouter, Depends, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from src.config import settings
from src.core.database import get_db

router = APIRouter(tags=["Health"])


@router.get("/health", status_code=status.HTTP_200_OK)
async def health_check():
    """Liveness probe: verifies service is responding"""
    return {
        "status": "healthy",
        "service": "fleetops-ai-service",
        "environment": settings.ENVIRONMENT,
        "embedding_provider": settings.EMBEDDING_PROVIDER,
        "llm_provider": settings.LLM_PROVIDER,
    }


@router.get("/readiness", status_code=status.HTTP_200_OK)
async def readiness_check(db: AsyncSession = Depends(get_db)):
    """Readiness probe: verifies PostgreSQL connection and pgvector extension"""
    try:
        # Check pgvector extension
        res = await db.execute(
            text("SELECT default_version FROM pg_available_extensions WHERE name = 'vector';")
        )
        row = res.fetchone()
        vector_available = bool(row)

        # Simple test query
        await db.execute(text("SELECT 1;"))

        return {
            "status": "ready",
            "database": "connected",
            "pgvector_extension": "available" if vector_available else "missing",
        }
    except Exception as e:
        return {
            "status": "unhealthy",
            "database": "error",
            "detail": str(e),
        }
