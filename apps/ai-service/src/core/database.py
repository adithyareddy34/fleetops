"""Database Engine & Session Management for FleetOps AI Service"""

from typing import AsyncGenerator
from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from src.config import settings


class Base(DeclarativeBase):
    """Declarative base class for all SQLAlchemy ORM models"""
    pass


engine = create_async_engine(
    settings.DATABASE_URL,
    echo=False,
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20,
)

async_session_factory = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Dependency that yields a managed transactional AsyncSession"""
    async with async_session_factory() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


async def init_db(database_url: str | None = None) -> None:
    """Ensure vector extension exists and create all knowledge tables"""
    target_engine = engine
    if database_url and database_url != settings.DATABASE_URL:
        target_engine = create_async_engine(database_url, echo=False)

    async with target_engine.begin() as conn:
        # Serialize schema setup across workers on a fresh database.
        await conn.execute(text("SELECT pg_advisory_xact_lock(hashtext('fleetops.ai.schema'))"))
        # Enable vector extension
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector;"))
        # Ensure models are loaded into Base.metadata
        import src.models.document  # noqa: F401
        # Create all tables registered with Base
        await conn.run_sync(Base.metadata.create_all)

    if database_url and database_url != settings.DATABASE_URL:
        await target_engine.dispose()


async def close_db() -> None:
    """Cleanly dispose of database connection pools"""
    await engine.dispose()
