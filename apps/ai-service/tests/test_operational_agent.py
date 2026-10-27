"""Integration Tests for Operational Agent Tools & Tool Calling Flow"""

import uuid
import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from src.core.security import TenantContext
from src.services.agent.executor import AgentToolExecutor, ToolExecutionError
from src.services.agent.schemas import (
    CheckAvailabilityArgs,
    CreateBookingRequestArgs,
    EstimatePriceArgs,
    GetBookingStatusArgs,
    GetCustomerInvoicesArgs,
    SearchEquipmentArgs,
)


@pytest.fixture
async def seed_operational_fleet(db_session: AsyncSession, org_a_id: uuid.UUID):
    """Seed test category, equipment, customer, and booking for Org A"""
    # Truncate any existing rows from previous runs
    try:
        await db_session.execute(text("TRUNCATE TABLE invoices, bookings, equipment, categories, users CASCADE;"))
        await db_session.commit()
    except Exception:
        await db_session.rollback()

    cat_id = uuid.uuid4()
    eq_id = uuid.uuid4()
    cust_id = uuid.uuid4()
    booking_id = uuid.uuid4()

    # 0. Ensure Organization A exists
    await db_session.execute(
        text("""
            INSERT INTO organizations (id, name, slug, currency)
            VALUES (:org_id, 'Test Org A', 'test-org-a', 'INR')
            ON CONFLICT (id) DO NOTHING
        """),
        {"org_id": org_a_id},
    )

    # 1. Category
    await db_session.execute(
        text("INSERT INTO categories (id, organization_id, name, slug) VALUES (:id, :org_id, 'Earthmoving', 'earthmoving') ON CONFLICT DO NOTHING"),
        {"id": cat_id, "org_id": org_a_id},
    )
    await db_session.execute(
        text("INSERT INTO equipment_categories (id, organization_id, name) VALUES (:id, :org_id, 'Earthmoving') ON CONFLICT DO NOTHING"),
        {"id": cat_id, "org_id": org_a_id},
    )

    # 2. Equipment (CAT 320D)
    await db_session.execute(
        text("""
            INSERT INTO equipment (
                id, organization_id, category_id, name, asset_tag, make, manufacturer, model,
                status, daily_rate_paise, hourly_rate_paise, security_deposit_paise,
                created_at, updated_at
            ) VALUES (
                :id, :org_id, :cat_id, 'CAT 320D Hydraulic Excavator', 'EQ-CAT-320', 'Caterpillar', 'Caterpillar', '320D',
                'AVAILABLE', 1500000, 200000, 5000000, NOW(), NOW()
            )
        """),
        {"id": eq_id, "org_id": org_a_id, "cat_id": cat_id},
    )

    # 3. Customer User
    await db_session.execute(
        text("""
            INSERT INTO users (
                id, organization_id, email, password_hash, first_name, last_name,
                role, created_at, updated_at
            ) VALUES (
                :id, :org_id, 'agent_customer@test.com', 'dummy_hash', 'Vikram', 'Customer',
                'CUSTOMER', NOW(), NOW()
            )
        """),
        {"id": cust_id, "org_id": org_a_id},
    )

    # 4. Existing Booking
    await db_session.execute(
        text("""
            INSERT INTO bookings (
                id, organization_id, customer_id, equipment_id, booking_number,
                status, start_date, end_date, rental_period, subtotal_paise, tax_paise, total_amount_paise,
                security_deposit_paise, created_at, updated_at
            ) VALUES (
                :id, :org_id, :cust_id, :eq_id, 'BK-OPERATIONAL-01',
                'CONFIRMED', '2026-11-10 00:00:00+00', '2026-11-15 00:00:00+00',
                tstzrange('2026-11-10 00:00:00+00', '2026-11-15 00:00:00+00', '[)'),
                7500000, 1350000, 8850000, 5000000, NOW(), NOW()
            )
        """),
        {
            "id": booking_id,
            "org_id": org_a_id,
            "cust_id": cust_id,
            "eq_id": eq_id,
        },
    )
    await db_session.commit()

    yield {
        "category_id": cat_id,
        "equipment_id": eq_id,
        "customer_id": cust_id,
        "booking_id": booking_id,
    }

    # Teardown
    try:
        await db_session.rollback()
        await db_session.execute(text("TRUNCATE TABLE invoices, bookings, equipment, categories, equipment_categories, users CASCADE;"))
        await db_session.commit()
    except Exception:
        await db_session.rollback()



@pytest.mark.asyncio
async def test_agent_tool_search_equipment(
    db_session: AsyncSession,
    org_a_id: uuid.UUID,
    seed_operational_fleet,
):
    tenant = TenantContext(organization_id=org_a_id)
    args = SearchEquipmentArgs(query="excavator")
    res = await AgentToolExecutor.search_equipment(db_session, tenant, args)

    assert res["count"] >= 1
    item = res["equipment"][0]
    assert "CAT 320D" in item["name"]
    assert item["daily_rate_inr"] == 15000.0  # 1500000 paise / 100


@pytest.mark.asyncio
async def test_agent_tool_check_availability(
    db_session: AsyncSession,
    org_a_id: uuid.UUID,
    seed_operational_fleet,
):
    tenant = TenantContext(organization_id=org_a_id)
    eq_id = str(seed_operational_fleet["equipment_id"])

    # Conflict interval overlapping with 2026-11-10 to 2026-11-15
    res_conflict = await AgentToolExecutor.check_availability(
        db_session,
        tenant,
        CheckAvailabilityArgs(
            equipment_id=eq_id,
            start_date="2026-11-12T00:00:00Z",
            end_date="2026-11-14T00:00:00Z",
        ),
    )
    assert res_conflict["is_available"] is False
    assert res_conflict["conflicts_count"] >= 1

    # Open interval
    res_open = await AgentToolExecutor.check_availability(
        db_session,
        tenant,
        CheckAvailabilityArgs(
            equipment_id=eq_id,
            start_date="2026-11-20T00:00:00Z",
            end_date="2026-11-25T00:00:00Z",
        ),
    )
    assert res_open["is_available"] is True
    assert res_open["conflicts_count"] == 0


@pytest.mark.asyncio
async def test_agent_tool_estimate_price(
    db_session: AsyncSession,
    org_a_id: uuid.UUID,
    seed_operational_fleet,
):
    tenant = TenantContext(organization_id=org_a_id)
    eq_id = str(seed_operational_fleet["equipment_id"])

    res = await AgentToolExecutor.estimate_price(
        db_session,
        tenant,
        EstimatePriceArgs(
            equipment_id=eq_id,
            start_date="2026-12-01T00:00:00Z",
            end_date="2026-12-04T00:00:00Z",  # 3 days
        ),
    )
    assert res["rental_days"] == 3
    assert res["daily_rate_inr"] == 15000.0
    assert res["subtotal_inr"] == 45000.0  # 15000 * 3
    assert res["gst_amount_inr"] == 8100.0  # 45000 * 0.18
    assert res["total_estimated_inr"] == 53100.0
    assert res["security_deposit_inr"] == 50000.0


@pytest.mark.asyncio
async def test_agent_tool_booking_status_rbac(
    db_session: AsyncSession,
    org_a_id: uuid.UUID,
    seed_operational_fleet,
):
    cust_id = seed_operational_fleet["customer_id"]
    tenant_cust = TenantContext(organization_id=org_a_id, user_id=cust_id, user_role="CUSTOMER")

    # Correct customer query
    res = await AgentToolExecutor.get_booking_status(
        db_session,
        tenant_cust,
        GetBookingStatusArgs(booking_id_or_number="BK-OPERATIONAL-01"),
    )
    assert res["found"] is True
    assert res["booking_number"] == "BK-OPERATIONAL-01"
    assert res["status"] == "CONFIRMED"

    # Different customer attempt -> cannot access other customer's booking
    other_cust_id = uuid.uuid4()
    tenant_other = TenantContext(organization_id=org_a_id, user_id=other_cust_id, user_role="CUSTOMER")
    res_other = await AgentToolExecutor.get_booking_status(
        db_session,
        tenant_other,
        GetBookingStatusArgs(booking_id_or_number="BK-OPERATIONAL-01"),
    )
    assert res_other["found"] is False


@pytest.mark.asyncio
async def test_agent_tool_create_booking_confirmation_guard(
    db_session: AsyncSession,
    org_a_id: uuid.UUID,
    seed_operational_fleet,
):
    cust_id = seed_operational_fleet["customer_id"]
    tenant = TenantContext(organization_id=org_a_id, user_id=cust_id, user_role="CUSTOMER")
    eq_id = str(seed_operational_fleet["equipment_id"])

    # Step 1: Unconfirmed request -> must require confirmation, provide signed token, and NOT insert
    unconfirmed_res = await AgentToolExecutor.create_booking_request(
        db_session,
        tenant,
        CreateBookingRequestArgs(
            equipment_id=eq_id,
            start_date="2026-12-10T00:00:00Z",
            end_date="2026-12-12T00:00:00Z",
            confirmed=False,
        ),
    )
    assert unconfirmed_res["status"] == "CONFIRMATION_REQUIRED"
    assert "summary" in unconfirmed_res
    assert "confirmation_token" in unconfirmed_res
    valid_token = unconfirmed_res["confirmation_token"]

    # Step 2: Reject execution if confirmed=True but confirmation_token is missing or forged
    with pytest.raises(ToolExecutionError) as exc_missing:
        await AgentToolExecutor.create_booking_request(
            db_session,
            tenant,
            CreateBookingRequestArgs(
                equipment_id=eq_id,
                start_date="2026-12-10T00:00:00Z",
                end_date="2026-12-12T00:00:00Z",
                confirmed=True,
                confirmation_token=None,
            ),
        )
    assert "confirmation token" in str(exc_missing.value).lower()

    with pytest.raises(ToolExecutionError) as exc_forged:
        await AgentToolExecutor.create_booking_request(
            db_session,
            tenant,
            CreateBookingRequestArgs(
                equipment_id=eq_id,
                start_date="2026-12-10T00:00:00Z",
                end_date="2026-12-12T00:00:00Z",
                confirmed=True,
                confirmation_token="forged-token-signature",
            ),
        )
    assert "confirmation token" in str(exc_forged.value).lower()

    # Step 3: Authenticated execution with server-signed token -> creates DRAFT booking
    confirmed_res = await AgentToolExecutor.create_booking_request(
        db_session,
        tenant,
        CreateBookingRequestArgs(
            equipment_id=eq_id,
            start_date="2026-12-10T00:00:00Z",
            end_date="2026-12-12T00:00:00Z",
            confirmed=True,
            confirmation_token=valid_token,
        ),
    )
    assert confirmed_res["status"] == "REQUESTED"
    assert confirmed_res["booking_status"] == "DRAFT"
    assert confirmed_res["booking_number"].startswith("BK-")

    # Step 4: Duplicate booking attempt -> must be rejected with ALREADY_EXISTS
    duplicate_res = await AgentToolExecutor.create_booking_request(
        db_session,
        tenant,
        CreateBookingRequestArgs(
            equipment_id=eq_id,
            start_date="2026-12-10T00:00:00Z",
            end_date="2026-12-12T00:00:00Z",
            confirmed=True,
            confirmation_token=valid_token,
        ),
    )
    assert duplicate_res["status"] == "ALREADY_EXISTS"
    assert "already exists" in duplicate_res["message"].lower()


@pytest.mark.asyncio
async def test_agent_tool_create_booking_cross_tenant_rejection(
    db_session: AsyncSession,
    org_a_id: uuid.UUID,
    org_b_id: uuid.UUID,
    seed_operational_fleet,
):
    """Ensure an agent cannot create a booking for equipment belonging to another organization"""
    eq_id = str(seed_operational_fleet["equipment_id"])
    tenant_org_b = TenantContext(organization_id=org_b_id, user_id=uuid.uuid4(), user_role="CUSTOMER")

    # Equipment belongs to org_a, tenant is from org_b -> check_availability raises ToolExecutionError
    with pytest.raises(ToolExecutionError) as exc_info:
        await AgentToolExecutor.create_booking_request(
            db_session,
            tenant_org_b,
            CreateBookingRequestArgs(
                equipment_id=eq_id,
                start_date="2026-12-20T00:00:00Z",
                end_date="2026-12-22T00:00:00Z",
                confirmed=True,
            ),
        )
    assert "not found" in str(exc_info.value).lower()


@pytest.mark.asyncio
async def test_agent_chat_endpoint_equipment_search(
    client: AsyncClient,
    org_a_id: uuid.UUID,
    auth_headers,
    seed_operational_fleet,
):
    headers = auth_headers(org_a_id)
    res = await client.post(
        "/api/v1/ai/agent/chat",
        json={"message": "Do you have any excavator available to rent?"},
        headers=headers,
    )
    assert res.status_code == 200
    data = res.json()
    assert "CAT 320D" in data["reply"]
    assert len(data["tool_calls"]) == 1
    assert data["tool_calls"][0]["tool_name"] == "search_equipment"
