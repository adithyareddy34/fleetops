"""Secure Backend Tool Executor for Operational FleetOps Agent"""

import hashlib
import hmac
import math
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from src.config import settings
from src.core.errors import AppException
from src.core.security import TenantContext
from src.services.agent.schemas import (
    CheckAvailabilityArgs,
    CreateBookingRequestArgs,
    EstimatePriceArgs,
    GetBookingStatusArgs,
    GetCustomerInvoicesArgs,
    SearchEquipmentArgs,
)


class ToolExecutionError(AppException):
    def __init__(self, message: str):
        super().__init__(status_code=400, code="TOOL_EXECUTION_ERROR", message=message)


class AgentToolExecutor:
    """
    Executes authorized read and mutation tools strictly bound to the authenticated
    tenant organization and user role context. Never executes raw LLM code or SQL.
    """

    @staticmethod
    async def search_equipment(
        db: AsyncSession,
        tenant: TenantContext,
        args: SearchEquipmentArgs,
    ) -> Dict[str, Any]:
        params: Dict[str, Any] = {"org_id": tenant.organization_id}
        conditions = [
            "e.organization_id = :org_id",
            "e.status != 'DECOMMISSIONED'",
        ]

        if args.query:
            params["query"] = f"%{args.query.strip().lower()}%"
            conditions.append(
                "(LOWER(e.name) LIKE :query OR LOWER(e.make) LIKE :query OR LOWER(e.model) LIKE :query)"
            )

        if args.max_daily_rate_inr is not None:
            params["max_paise"] = int(args.max_daily_rate_inr * 100)
            conditions.append("e.daily_rate_paise <= :max_paise")

        where_clause = " AND ".join(conditions)
        sql = f"""
            SELECT e.id, e.name, e.asset_tag, e.make, e.model, e.status,
                   e.daily_rate_paise, e.hourly_rate_paise, e.security_deposit_paise,
                   c.name as category_name
            FROM equipment e
            LEFT JOIN categories c ON e.category_id = c.id
            WHERE {where_clause}
            ORDER BY e.name ASC
            LIMIT 10
        """

        result = await db.execute(text(sql), params)
        rows = result.mappings().all()

        items = []
        for r in rows:
            items.append({
                "equipment_id": str(r["id"]),
                "name": r["name"],
                "asset_tag": r["asset_tag"],
                "make": r["make"],
                "model": r["model"],
                "status": r["status"],
                "category": r["category_name"] or "General",
                "daily_rate_inr": r["daily_rate_paise"] / 100.0,
                "hourly_rate_inr": r["hourly_rate_paise"] / 100.0,
                "security_deposit_inr": r["security_deposit_paise"] / 100.0,
            })

        return {"count": len(items), "equipment": items}

    @staticmethod
    async def check_availability(
        db: AsyncSession,
        tenant: TenantContext,
        args: CheckAvailabilityArgs,
    ) -> Dict[str, Any]:
        # Validate UUID
        try:
            eq_id = uuid.UUID(args.equipment_id)
        except ValueError:
            raise ToolExecutionError(f"Invalid equipment ID format: '{args.equipment_id}'")

        # Check equipment exists in tenant
        eq_res = await db.execute(
            text("SELECT id, name, status FROM equipment WHERE id = :id AND organization_id = :org_id"),
            {"id": eq_id, "org_id": tenant.organization_id},
        )
        eq = eq_res.mappings().first()
        if not eq:
            raise ToolExecutionError("Equipment not found in your organization.")

        if eq["status"] == "MAINTENANCE":
            return {
                "equipment_id": str(eq_id),
                "equipment_name": eq["name"],
                "is_available": False,
                "reason": "Equipment is currently under scheduled maintenance.",
            }

        # Parse dates to datetime objects for asyncpg binding
        try:
            dt_start = datetime.fromisoformat(args.start_date.replace("Z", "+00:00"))
            dt_end = datetime.fromisoformat(args.end_date.replace("Z", "+00:00"))
        except ValueError:
            raise ToolExecutionError("Dates must be valid ISO-8601 strings (e.g. 2026-11-01T09:00:00Z)")

        # Check PostgreSQL exclusion range overlap with existing active bookings
        check_sql = """
            SELECT count(*) as conflicts
            FROM bookings
            WHERE equipment_id = :id
              AND organization_id = :org_id
              AND status NOT IN ('CANCELLED', 'RETURNED')
              AND rental_period && tstzrange(:start_date, :end_date, '[)')
        """
        conflicts_res = await db.execute(
            text(check_sql),
            {
                "id": eq_id,
                "org_id": tenant.organization_id,
                "start_date": dt_start,
                "end_date": dt_end,
            },
        )
        conflicts = conflicts_res.scalar_one_or_none() or 0

        is_available = conflicts == 0
        return {
            "equipment_id": str(eq_id),
            "equipment_name": eq["name"],
            "start_date": args.start_date,
            "end_date": args.end_date,
            "is_available": is_available,
            "conflicts_count": conflicts,
            "message": (
                "Equipment is available for the requested rental window."
                if is_available
                else "Equipment is already reserved or occupied during this period."
            ),
        }

    @staticmethod
    async def estimate_price(
        db: AsyncSession,
        tenant: TenantContext,
        args: EstimatePriceArgs,
    ) -> Dict[str, Any]:
        try:
            eq_id = uuid.UUID(args.equipment_id)
        except ValueError:
            raise ToolExecutionError(f"Invalid equipment ID format: '{args.equipment_id}'")

        eq_res = await db.execute(
            text("""
                SELECT id, name, daily_rate_paise, hourly_rate_paise, security_deposit_paise
                FROM equipment
                WHERE id = :id AND organization_id = :org_id
            """),
            {"id": eq_id, "org_id": tenant.organization_id},
        )
        eq = eq_res.mappings().first()
        if not eq:
            raise ToolExecutionError("Equipment not found.")

        # Compute rental days
        try:
            d_start = datetime.fromisoformat(args.start_date.replace("Z", "+00:00"))
            d_end = datetime.fromisoformat(args.end_date.replace("Z", "+00:00"))
        except ValueError:
            raise ToolExecutionError("Dates must be valid ISO-8601 strings (e.g. 2026-11-01T09:00:00Z)")

        diff_seconds = (d_end - d_start).total_seconds()
        if diff_seconds <= 0:
            raise ToolExecutionError("End date must be after start date.")

        days = max(1, math.ceil(diff_seconds / 86400.0))
        subtotal_paise = eq["daily_rate_paise"] * days
        gst_paise = round(subtotal_paise * 0.18)
        total_paise = subtotal_paise + gst_paise
        deposit_paise = eq["security_deposit_paise"]

        return {
            "equipment_id": str(eq_id),
            "equipment_name": eq["name"],
            "rental_days": days,
            "daily_rate_inr": eq["daily_rate_paise"] / 100.0,
            "subtotal_inr": subtotal_paise / 100.0,
            "gst_rate": "18%",
            "gst_amount_inr": gst_paise / 100.0,
            "total_estimated_inr": total_paise / 100.0,
            "security_deposit_inr": deposit_paise / 100.0,
            "currency": "INR",
        }

    @staticmethod
    async def get_booking_status(
        db: AsyncSession,
        tenant: TenantContext,
        args: GetBookingStatusArgs,
    ) -> Dict[str, Any]:
        term = args.booking_id_or_number.strip()
        params: Dict[str, Any] = {"org_id": tenant.organization_id}

        where_conds = ["b.organization_id = :org_id"]
        try:
            u = uuid.UUID(term)
            params["b_id"] = u
            where_conds.append("(b.id = :b_id OR b.booking_number = :b_num)")
            params["b_num"] = term
        except ValueError:
            where_conds.append("b.booking_number = :b_num")
            params["b_num"] = term

        # Role scoping: CUSTOMER can only view their own bookings
        if tenant.user_role == "CUSTOMER" and tenant.user_id:
            where_conds.append("b.customer_id = :cust_id")
            params["cust_id"] = tenant.user_id

        where_clause = " AND ".join(where_conds)
        sql = f"""
            SELECT b.id, b.booking_number, b.status, b.total_amount_paise,
                   b.security_deposit_paise, lower(b.rental_period) as start_time,
                   upper(b.rental_period) as end_time, e.name as equipment_name,
                   e.asset_tag
            FROM bookings b
            JOIN equipment e ON b.equipment_id = e.id
            WHERE {where_clause}
            LIMIT 1
        """
        res = await db.execute(text(sql), params)
        booking = res.mappings().first()

        if not booking:
            return {
                "found": False,
                "message": f"No active booking found matching '{term}' under your account.",
            }

        return {
            "found": True,
            "booking_id": str(booking["id"]),
            "booking_number": booking["booking_number"],
            "status": booking["status"],
            "equipment_name": booking["equipment_name"],
            "asset_tag": booking["asset_tag"],
            "start_time": str(booking["start_time"]),
            "end_time": str(booking["end_time"]),
            "total_amount_inr": booking["total_amount_paise"] / 100.0,
            "security_deposit_inr": booking["security_deposit_paise"] / 100.0,
        }

    @staticmethod
    async def get_customer_invoices(
        db: AsyncSession,
        tenant: TenantContext,
        args: GetCustomerInvoicesArgs,
    ) -> Dict[str, Any]:
        params: Dict[str, Any] = {"org_id": tenant.organization_id}
        where_conds = ["i.organization_id = :org_id"]

        if tenant.user_role == "CUSTOMER" and tenant.user_id:
            where_conds.append("i.customer_id = :cust_id")
            params["cust_id"] = tenant.user_id

        if args.status:
            where_conds.append("i.status = :status")
            params["status"] = args.status.upper()

        where_clause = " AND ".join(where_conds)
        sql = f"""
            SELECT i.id, i.invoice_number, i.status, i.subtotal_paise,
                   i.tax_paise, i.total_amount_paise, i.due_date,
                   b.booking_number
            FROM invoices i
            JOIN bookings b ON i.booking_id = b.id
            WHERE {where_clause}
            ORDER BY i.created_at DESC
            LIMIT 10
        """
        res = await db.execute(text(sql), params)
        rows = res.mappings().all()

        invoices = []
        for r in rows:
            invoices.append({
                "invoice_id": str(r["id"]),
                "invoice_number": r["invoice_number"],
                "booking_number": r["booking_number"],
                "status": r["status"],
                "subtotal_inr": r["subtotal_paise"] / 100.0,
                "tax_inr": r["tax_paise"] / 100.0,
                "total_inr": r["total_amount_paise"] / 100.0,
                "due_date": str(r["due_date"]) if r["due_date"] else None,
            })

        return {"count": len(invoices), "invoices": invoices}

    @staticmethod
    def generate_confirmation_token(
        org_id: uuid.UUID,
        user_id: uuid.UUID,
        equipment_id: uuid.UUID,
        start_date: str,
        end_date: str,
        total_amount_inr: float,
    ) -> str:
        """
        Generates a cryptographically signed HMAC-SHA256 confirmation token bound to
        the exact customer, organization, equipment, dates, and calculated price.
        Expires in 15 minutes.
        """
        issued_at = int(time.time())
        data = f"{org_id}|{user_id}|{equipment_id}|{start_date}|{end_date}|{total_amount_inr:.2f}|{issued_at}"
        sig = hmac.new(
            settings.INTERNAL_SERVICE_KEY.encode("utf-8"),
            data.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        return f"{data}|{sig}"

    @staticmethod
    def verify_confirmation_token(
        token: str,
        org_id: uuid.UUID,
        user_id: uuid.UUID,
        equipment_id: uuid.UUID,
        start_date: str,
        end_date: str,
        total_amount_inr: float,
        max_age_seconds: int = 900,
    ) -> bool:
        """
        Validates that the token was signed by the server for this exact session,
        equipment, rental window, and price, and is within max_age_seconds.
        """
        if not token or not isinstance(token, str):
            return False
        parts = token.split("|")
        if len(parts) != 8:
            return False
        t_org, t_user, t_eq, t_start, t_end, t_amt, t_time_str, t_sig = parts
        if t_org != str(org_id) or t_user != str(user_id) or t_eq != str(equipment_id):
            return False
        if t_start != start_date or t_end != end_date:
            return False
        try:
            if abs(float(t_amt) - total_amount_inr) > 0.01:
                return False
            issued_at = int(t_time_str)
            now = int(time.time())
            if now - issued_at > max_age_seconds or issued_at > now + 60:
                return False
        except ValueError:
            return False

        expected_data = f"{t_org}|{t_user}|{t_eq}|{t_start}|{t_end}|{t_amt}|{t_time_str}"
        expected_sig = hmac.new(
            settings.INTERNAL_SERVICE_KEY.encode("utf-8"),
            expected_data.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        return hmac.compare_digest(expected_sig, t_sig)

    @staticmethod
    async def create_booking_request(
        db: AsyncSession,
        tenant: TenantContext,
        args: CreateBookingRequestArgs,
    ) -> Dict[str, Any]:
        # 1. Require customer identity
        if not tenant.user_id:
            raise ToolExecutionError("Customer session context is required to create a booking request.")

        # 2. Parse dates to datetime objects for asyncpg binding
        try:
            dt_start = datetime.fromisoformat(args.start_date.replace("Z", "+00:00"))
            dt_end = datetime.fromisoformat(args.end_date.replace("Z", "+00:00"))
        except ValueError:
            raise ToolExecutionError("Dates must be valid ISO-8601 strings (e.g. 2026-11-01T09:00:00Z)")

        try:
            eq_uuid = uuid.UUID(args.equipment_id)
        except ValueError:
            raise ToolExecutionError(f"Invalid equipment ID format: '{args.equipment_id}'")

        # 3. Prevent duplicate submissions for identical tenant, customer, equipment, and interval
        dup_check_sql = """
            SELECT id, booking_number, status
            FROM bookings
            WHERE organization_id = :org_id
              AND customer_id = :cust_id
              AND equipment_id = :eq_id
              AND status IN ('DRAFT', 'PENDING_APPROVAL', 'CONFIRMED')
              AND start_date = :start_date
              AND end_date = :end_date
            LIMIT 1
        """
        dup_res = await db.execute(
            text(dup_check_sql),
            {
                "org_id": tenant.organization_id,
                "cust_id": tenant.user_id,
                "eq_id": eq_uuid,
                "start_date": dt_start,
                "end_date": dt_end,
            },
        )
        dup = dup_res.mappings().first()
        if dup:
            return {
                "status": "ALREADY_EXISTS",
                "booking_id": str(dup["id"]),
                "booking_number": dup.get("booking_number") or str(dup["id"]),
                "booking_status": dup["status"],
                "message": (
                    f"A booking request ({dup.get('booking_number') or str(dup['id'])}) "
                    f"for this equipment and rental window already exists on your account."
                ),
            }

        # 4. Check price & availability
        avail = await AgentToolExecutor.check_availability(
            db, tenant, CheckAvailabilityArgs(
                equipment_id=args.equipment_id,
                start_date=args.start_date,
                end_date=args.end_date,
            )
        )
        if not avail["is_available"]:
            return {
                "status": "UNAVAILABLE",
                "message": "Cannot create booking: " + avail.get("reason", "Equipment is booked during this time."),
            }

        price = await AgentToolExecutor.estimate_price(
            db, tenant, EstimatePriceArgs(
                equipment_id=args.equipment_id,
                start_date=args.start_date,
                end_date=args.end_date,
            )
        )

        # 5. CONFIRMATION STEP: If not confirmed, return pending confirmation requirement with cryptographically signed token
        if not args.confirmed:
            token = AgentToolExecutor.generate_confirmation_token(
                org_id=tenant.organization_id,
                user_id=tenant.user_id,
                equipment_id=eq_uuid,
                start_date=args.start_date,
                end_date=args.end_date,
                total_amount_inr=price["total_estimated_inr"],
            )
            return {
                "status": "CONFIRMATION_REQUIRED",
                "confirmation_token": token,
                "message": (
                    f"Please confirm your reservation for {price['equipment_name']} "
                    f"from {args.start_date} to {args.end_date} for {price['rental_days']} days. "
                    f"Estimated tariff: ₹{price['total_estimated_inr']:,.2f} (incl. 18% GST) + "
                    f"₹{price['security_deposit_inr']:,.2f} refundable security deposit."
                ),
                "summary": {
                    "equipment_id": args.equipment_id,
                    "equipment_name": price["equipment_name"],
                    "start_date": args.start_date,
                    "end_date": args.end_date,
                    "rental_days": price["rental_days"],
                    "total_amount_inr": price["total_estimated_inr"],
                    "deposit_inr": price["security_deposit_inr"],
                    "confirmation_token": token,
                },
            }

        # 6. Cryptographic validation of confirmation token
        if not args.confirmation_token or not AgentToolExecutor.verify_confirmation_token(
            token=args.confirmation_token,
            org_id=tenant.organization_id,
            user_id=tenant.user_id,
            equipment_id=eq_uuid,
            start_date=args.start_date,
            end_date=args.end_date,
            total_amount_inr=price["total_estimated_inr"],
        ):
            raise ToolExecutionError(
                "Invalid, missing, or expired server confirmation token. "
                "A booking request requires an authoritative server-issued confirmation token."
            )

        # 7. Confirmed & Authenticated: Insert DRAFT booking into database
        b_id = uuid.uuid4()
        b_number = f"BK-{int(datetime.now(timezone.utc).timestamp())}"
        subtotal_paise = int(price["subtotal_inr"] * 100)
        tax_paise = int(price["gst_amount_inr"] * 100)
        total_paise = int(price["total_estimated_inr"] * 100)
        deposit_paise = int(price["security_deposit_inr"] * 100)

        insert_sql = """
            INSERT INTO bookings (
                id, organization_id, customer_id, equipment_id, booking_number,
                status, start_date, end_date, rental_period, subtotal_paise, tax_paise, total_amount_paise,
                security_deposit_paise, created_at, updated_at
            ) VALUES (
                :id, :org_id, :cust_id, :eq_id, :b_num,
                'DRAFT', :start_date, :end_date,
                tstzrange(:start_date, :end_date, '[)'),
                :subtotal, :tax, :total, :deposit, NOW(), NOW()
            )
        """
        await db.execute(
            text(insert_sql),
            {
                "id": b_id,
                "org_id": tenant.organization_id,
                "cust_id": tenant.user_id,
                "eq_id": uuid.UUID(args.equipment_id),
                "b_num": b_number,
                "start_date": dt_start,
                "end_date": dt_end,
                "subtotal": subtotal_paise,
                "tax": tax_paise,
                "total": total_paise,
                "deposit": deposit_paise,
            },
        )
        await db.commit()

        return {
            "status": "REQUESTED",
            "booking_id": str(b_id),
            "booking_number": b_number,
            "booking_status": "DRAFT",
            "message": (
                f"Booking request {b_number} has been successfully submitted! "
                f"Your request is now queued for yard staff approval."
            ),
        }
