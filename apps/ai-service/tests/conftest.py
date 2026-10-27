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


OPERATIONAL_TABLES_DDL = [
    # 1. Base tables
    """CREATE TABLE IF NOT EXISTS categories (
        id UUID PRIMARY KEY,
        organization_id UUID NOT NULL,
        name VARCHAR(255) NOT NULL,
        slug VARCHAR(255) NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS equipment (
        id UUID PRIMARY KEY,
        organization_id UUID NOT NULL,
        category_id UUID REFERENCES categories(id),
        name VARCHAR(255) NOT NULL,
        asset_tag VARCHAR(100) NOT NULL,
        make VARCHAR(100),
        manufacturer VARCHAR(100),
        model VARCHAR(100),
        status VARCHAR(50) NOT NULL DEFAULT 'AVAILABLE',
        daily_rate_paise BIGINT NOT NULL,
        hourly_rate_paise BIGINT NOT NULL,
        security_deposit_paise BIGINT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
    )""",
    """CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY,
        organization_id UUID NOT NULL,
        email VARCHAR(255) NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        first_name VARCHAR(100),
        last_name VARCHAR(100),
        role VARCHAR(50) NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
    )""",
    """CREATE TABLE IF NOT EXISTS bookings (
        id UUID PRIMARY KEY,
        organization_id UUID NOT NULL,
        customer_id UUID REFERENCES users(id),
        equipment_id UUID REFERENCES equipment(id),
        booking_number VARCHAR(100) NOT NULL,
        status VARCHAR(50) NOT NULL,
        rental_period TSTZRANGE,
        subtotal_paise BIGINT NOT NULL,
        tax_paise BIGINT NOT NULL,
        total_amount_paise BIGINT NOT NULL,
        security_deposit_paise BIGINT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
    )""",
    """CREATE TABLE IF NOT EXISTS invoices (
        id UUID PRIMARY KEY,
        organization_id UUID NOT NULL,
        booking_id UUID REFERENCES bookings(id),
        customer_id UUID REFERENCES users(id),
        invoice_number VARCHAR(100) NOT NULL,
        status VARCHAR(50) NOT NULL,
        subtotal_paise BIGINT NOT NULL,
        tax_paise BIGINT NOT NULL,
        total_amount_paise BIGINT NOT NULL,
        due_date TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
    )""",
    # 2. Compatibility ALTERS for existing Drizzle migrations in test DB
    "ALTER TABLE equipment ADD COLUMN IF NOT EXISTS make VARCHAR(100)",
    "ALTER TABLE equipment ADD COLUMN IF NOT EXISTS manufacturer VARCHAR(100)",
    "ALTER TABLE equipment ADD COLUMN IF NOT EXISTS security_deposit_paise BIGINT DEFAULT 5000000",
    "ALTER TABLE equipment ALTER COLUMN manufacturer DROP NOT NULL",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS booking_number VARCHAR(100)",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS rental_period TSTZRANGE",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS subtotal_paise BIGINT DEFAULT 0",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS tax_paise BIGINT DEFAULT 0",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS total_amount_paise BIGINT DEFAULT 0",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS security_deposit_paise BIGINT DEFAULT 5000000",
    "ALTER TABLE bookings ALTER COLUMN start_date DROP NOT NULL",
    "ALTER TABLE bookings ALTER COLUMN end_date DROP NOT NULL",
    "ALTER TABLE invoices ADD COLUMN IF NOT EXISTS customer_id UUID",
    "ALTER TABLE invoices ADD COLUMN IF NOT EXISTS total_amount_paise BIGINT DEFAULT 0",
    "ALTER TABLE invoices ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'PAID'",
    "ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS embedding_model VARCHAR(100) DEFAULT 'mock:subword-768-v1'",
    "ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS embedding_model VARCHAR(100) DEFAULT 'mock:subword-768-v1'",
]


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
        for ddl in OPERATIONAL_TABLES_DDL:
            await conn.execute(text(ddl))
        # Ensure test organizations exist to satisfy equipment and users foreign key constraints
        await conn.execute(text("""
            CREATE TABLE IF NOT EXISTS organizations (
                id UUID PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                slug VARCHAR(100) UNIQUE NOT NULL,
                currency VARCHAR(10) DEFAULT 'INR' NOT NULL,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
        """))
        await conn.execute(text("""
            INSERT INTO organizations (id, name, slug, currency)
            VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Test Org A', 'test-org-a', 'INR')
            ON CONFLICT (id) DO NOTHING;
        """))
        await conn.execute(text("""
            INSERT INTO organizations (id, name, slug, currency)
            VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Test Org B', 'test-org-b', 'INR')
            ON CONFLICT (id) DO NOTHING;
        """))

    async with async_session_factory() as session:
        try:
            yield session
        finally:
            await session.rollback()
            try:
                await session.execute(text("TRUNCATE TABLE document_chunks, knowledge_documents CASCADE;"))
                await session.commit()
            except Exception:
                await session.rollback()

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
