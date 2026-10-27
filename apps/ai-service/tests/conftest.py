"""Pytest Test Configuration & Shared Fixtures for FleetOps AI Service"""

import uuid
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool
from src.config import settings
from src.core.database import Base, get_db
from src.main import app


@pytest_asyncio.fixture
async def db_session() -> AsyncSession:
    """Provides isolated transaction session for each test on the active event loop"""
    engine = create_async_engine(settings.TEST_DATABASE_URL, poolclass=NullPool, echo=False)
    async_session_factory = async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )

    # Ensure schema exists
    async with engine.begin() as conn:
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector;"))
        import src.models.document  # noqa: F401
        await conn.run_sync(Base.metadata.create_all)

    async with async_session_factory() as session:
        yield session
        # Clean up database after each test
        await session.execute(text("TRUNCATE TABLE document_chunks, knowledge_documents CASCADE;"))
        await session.commit()

    await engine.dispose()


@pytest_asyncio.fixture
async def client(db_session: AsyncSession) -> AsyncClient:
    """Test client overriding the get_db dependency with test database session"""
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


@pytest.fixture
def org_a_id() -> uuid.UUID:
    return uuid.UUID("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")


@pytest.fixture
def org_b_id() -> uuid.UUID:
    return uuid.UUID("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb")


@pytest.fixture
def auth_headers():
    def _headers(org_id: uuid.UUID, user_id: uuid.UUID | None = None, role: str = "ADMIN") -> dict:
        h = {
            "X-Internal-Service-Key": settings.INTERNAL_SERVICE_KEY,
            "X-Organization-Id": str(org_id),
            "X-User-Role": role,
        }
        if user_id:
            h["X-User-Id"] = str(user_id)
        return h

    return _headers
