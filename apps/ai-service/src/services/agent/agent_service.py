"""Operational AI Agent Service with Tool Calling & Grounded Fallback"""

import re
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession
from src.core.security import TenantContext
from src.models.schemas import RAGQueryRequest
from src.services.agent.executor import AgentToolExecutor
from src.services.agent.schemas import (
    AgentChatRequest,
    AgentChatResponse,
    AgentToolCall,
    CheckAvailabilityArgs,
    CreateBookingRequestArgs,
    EstimatePriceArgs,
    GetBookingStatusArgs,
    GetCustomerInvoicesArgs,
    SearchEquipmentArgs,
)
from src.services.rag_service import rag_service


class OperationalAgentService:
    """
    Intelligent operational agent coordinating between live FleetOps business APIs
    and pgvector document RAG retrieval.
    """

    async def chat(
        self,
        db: AsyncSession,
        tenant: TenantContext,
        request: AgentChatRequest,
    ) -> AgentChatResponse:
        msg = request.message.strip()
        msg_lower = msg.lower()
        tool_calls: list[AgentToolCall] = []

        # 1. Intent: Booking Status
        # Examples: "Check status of booking BK-123", "status of BK-987654"
        bk_match = re.search(r"\b(bk-\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b", msg_lower)
        if "booking" in msg_lower and ("status" in msg_lower or "where" in msg_lower or bk_match):
            term = bk_match.group(0).upper() if bk_match else msg
            args = GetBookingStatusArgs(booking_id_or_number=term)
            res = await AgentToolExecutor.get_booking_status(db, tenant, args)
            tool_calls.append(AgentToolCall(tool_name="get_booking_status", arguments=args.model_dump(), result=res))

            if res.get("found"):
                reply = (
                    f"**Booking {res['booking_number']}** is currently **{res['status']}**.\n\n"
                    f"- **Equipment:** {res['equipment_name']} ({res['asset_tag']})\n"
                    f"- **Period:** {res['start_time'][:16]} to {res['end_time'][:16]}\n"
                    f"- **Total Amount:** ₹{res['total_amount_inr']:,.2f}\n"
                    f"- **Security Deposit:** ₹{res['security_deposit_inr']:,.2f}"
                )
            else:
                reply = res.get("message", "Booking could not be found.")

            return AgentChatResponse(reply=reply, tool_calls=tool_calls, is_grounded=True)

        # 2. Intent: Customer Invoices
        # Examples: "Show my invoices", "What do I owe?", "List my bills"
        if any(w in msg_lower for w in ["invoice", "invoices", "bills", "billing", "my payment"]):
            args = GetCustomerInvoicesArgs()
            res = await AgentToolExecutor.get_customer_invoices(db, tenant, args)
            tool_calls.append(AgentToolCall(tool_name="get_customer_invoices", arguments=args.model_dump(), result=res))

            invoices = res.get("invoices", [])
            if not invoices:
                reply = "You do not have any invoices on file under this account."
            else:
                lines = [f"Found **{len(invoices)}** invoices for your account:\n"]
                for inv in invoices:
                    due = f", Due: {inv['due_date'][:10]}" if inv.get("due_date") else ""
                    lines.append(
                        f"- **{inv['invoice_number']}** ({inv['status']}) &bull; ₹{inv['total_inr']:,.2f} [Booking {inv['booking_number']}]{due}"
                    )
                reply = "\n".join(lines)

            return AgentChatResponse(reply=reply, tool_calls=tool_calls, is_grounded=True)

        # 3. Intent: Equipment Search
        # Examples: "Do you have excavators?", "Find cranes", "Show available machinery", "What equipment do you have?"
        equipment_keywords = ["excavator", "crane", "loader", "jcb", "grader", "roller", "machinery", "equipment", "fleet", "truck", "cat"]
        is_search = (
            any(k in msg_lower for k in equipment_keywords)
            and any(w in msg_lower for w in ["do you have", "search", "find", "show", "available", "rent", "list", "need"])
        )
        if is_search:
            # Extract query term
            query_term = None
            for k in equipment_keywords:
                if k in msg_lower:
                    query_term = k
                    break

            args = SearchEquipmentArgs(query=query_term)
            res = await AgentToolExecutor.search_equipment(db, tenant, args)
            tool_calls.append(AgentToolCall(tool_name="search_equipment", arguments=args.model_dump(), result=res))

            eq_list = res.get("equipment", [])
            if not eq_list:
                reply = f"No active machinery found matching '{query_term or 'your search'}' in your yard catalog."
            else:
                lines = [f"Found **{len(eq_list)}** matching equipment in your organization catalog:\n"]
                for eq in eq_list:
                    lines.append(
                        f"- **{eq['name']}** ({eq['make']} {eq['model']}) &bull; **Status:** `{eq['status']}` &bull; Tariff: **₹{eq['daily_rate_inr']:,.2f}/day** (ID: `{eq['equipment_id'][:8]}`)"
                    )
                lines.append("\nWould you like me to check availability dates or calculate an estimated quote for any of these?")
                reply = "\n".join(lines)

            return AgentChatResponse(reply=reply, tool_calls=tool_calls, is_grounded=True)

        # 4. Intent: Price Estimation
        # Examples: "Estimate price for 20-ton excavator from 2026-11-01 to 2026-11-05", "quote for CAT 320D"
        if any(w in msg_lower for w in ["estimate", "quote", "cost", "tariff", "how much"]) and ("for" in msg_lower or "rent" in msg_lower):
            # Try to find equipment ID (UUID) or search by name
            uuid_match = re.search(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", msg_lower)
            target_eq_id = None
            if uuid_match:
                target_eq_id = uuid_match.group(0)
            else:
                # Find matching equipment first
                search_res = await AgentToolExecutor.search_equipment(db, tenant, SearchEquipmentArgs(query=None))
                if search_res["equipment"]:
                    target_eq_id = search_res["equipment"][0]["equipment_id"]

            if target_eq_id:
                # Extract dates or default to 3 days from next week
                dates = re.findall(r"\b\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}Z)?\b", msg)
                start_date = dates[0] if len(dates) > 0 else "2026-11-01T00:00:00Z"
                end_date = dates[1] if len(dates) > 1 else "2026-11-04T00:00:00Z"
                if "T" not in start_date:
                    start_date += "T00:00:00Z"
                if "T" not in end_date:
                    end_date += "T00:00:00Z"

                args = EstimatePriceArgs(equipment_id=target_eq_id, start_date=start_date, end_date=end_date)
                res = await AgentToolExecutor.estimate_price(db, tenant, args)
                tool_calls.append(AgentToolCall(tool_name="estimate_price", arguments=args.model_dump(), result=res))

                reply = (
                    f"**Rental Quote for {res['equipment_name']}**:\n\n"
                    f"- **Rental Duration:** {res['rental_days']} days ({start_date[:10]} to {end_date[:10]})\n"
                    f"- **Daily Tariff:** ₹{res['daily_rate_inr']:,.2f}/day\n"
                    f"- **Subtotal:** ₹{res['subtotal_inr']:,.2f}\n"
                    f"- **GST (18%):** ₹{res['gst_amount_inr']:,.2f}\n"
                    f"- **Total Estimated Cost:** **₹{res['total_estimated_inr']:,.2f}**\n"
                    f"- **Refundable Security Deposit:** ₹{res['security_deposit_inr']:,.2f}\n\n"
                    f"Would you like me to check schedule availability or initiate a booking request?"
                )
                return AgentChatResponse(reply=reply, tool_calls=tool_calls, is_grounded=True)

        # 5. Intent: Check Availability
        # Examples: "Check availability of CAT excavator from 2026-11-10 to 2026-11-15", "Is excavator available?"
        if any(w in msg_lower for w in ["availability", "available", "schedule", "occupied", "free"]):
            uuid_match = re.search(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", msg_lower)
            target_eq_id = None
            if uuid_match:
                target_eq_id = uuid_match.group(0)
            else:
                search_res = await AgentToolExecutor.search_equipment(db, tenant, SearchEquipmentArgs(query=None))
                if search_res["equipment"]:
                    target_eq_id = search_res["equipment"][0]["equipment_id"]

            if target_eq_id:
                dates = re.findall(r"\b\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}Z)?\b", msg)
                start_date = dates[0] if len(dates) > 0 else "2026-11-10T00:00:00Z"
                end_date = dates[1] if len(dates) > 1 else "2026-11-15T00:00:00Z"
                if "T" not in start_date:
                    start_date += "T00:00:00Z"
                if "T" not in end_date:
                    end_date += "T00:00:00Z"

                args = CheckAvailabilityArgs(equipment_id=target_eq_id, start_date=start_date, end_date=end_date)
                res = await AgentToolExecutor.check_availability(db, tenant, args)
                tool_calls.append(AgentToolCall(tool_name="check_availability", arguments=args.model_dump(), result=res))

                status_str = "**AVAILABLE**" if res["is_available"] else "**NOT AVAILABLE (CONFLICT DETECTED)**"
                reply = (
                    f"**Availability Check for {res['equipment_name']}**:\n\n"
                    f"- **Status:** {status_str}\n"
                    f"- **Window:** {start_date[:10]} to {end_date[:10]}\n"
                    f"- **Notice:** {res['message']}"
                )
                return AgentChatResponse(reply=reply, tool_calls=tool_calls, is_grounded=True)

        # 6. Intent: Create Booking Request (with Cryptographic Confirmation Guard)
        # Examples: "CONFIRM_BOOKING: equipment_id=... start=... end=... token=...", "Book excavator from 2026-12-01 to 2026-12-05"
        if "confirm_booking" in msg_lower or ("book" in msg_lower and any(w in msg_lower for w in ["reserve", "rent", "from"])):
            token_match = re.search(r"token=([^\s]+)", msg)
            confirmation_token = token_match.group(1) if token_match else None
            # Only authorize actual booking execution if server-issued confirmation token is presented
            is_confirmed = bool(confirmation_token and "confirm_booking" in msg_lower)
            uuid_match = re.search(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", msg_lower)
            target_eq_id = None
            if uuid_match:
                target_eq_id = uuid_match.group(0)
            else:
                search_res = await AgentToolExecutor.search_equipment(db, tenant, SearchEquipmentArgs(query=None))
                if search_res["equipment"]:
                    target_eq_id = search_res["equipment"][0]["equipment_id"]

            if target_eq_id:
                dates = re.findall(r"\b\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}Z)?\b", msg)
                start_date = dates[0] if len(dates) > 0 else "2026-12-01T00:00:00Z"
                end_date = dates[1] if len(dates) > 1 else "2026-12-05T00:00:00Z"
                if "T" not in start_date:
                    start_date += "T00:00:00Z"
                if "T" not in end_date:
                    end_date += "T00:00:00Z"

                args = CreateBookingRequestArgs(
                    equipment_id=target_eq_id,
                    start_date=start_date,
                    end_date=end_date,
                    confirmed=is_confirmed,
                    confirmation_token=confirmation_token,
                )
                try:
                    res = await AgentToolExecutor.create_booking_request(db, tenant, args)
                    tool_calls.append(AgentToolCall(tool_name="create_booking_request", arguments=args.model_dump(), result=res))
                    return AgentChatResponse(reply=res["message"], tool_calls=tool_calls, is_grounded=True)
                except Exception as ex:
                    return AgentChatResponse(
                        reply=f"Could not complete booking request: {str(ex)}",
                        tool_calls=[],
                        is_grounded=True,
                    )

        # 7. Fallback to Grounded RAG Knowledge Retrieval
        # Examples: "What is your late fee policy?", "How is fuel deficit calculated?", "Operating rules"
        rag_res = await rag_service.query(
            db=db,
            tenant=tenant,
            request=RAGQueryRequest(query=msg, top_k=3),
        )

        return AgentChatResponse(
            reply=rag_res.answer,
            tool_calls=[],
            is_grounded=rag_res.is_grounded,
        )



operational_agent = OperationalAgentService()
