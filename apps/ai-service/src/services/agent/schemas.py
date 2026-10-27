"""Schemas and Definitions for Operational Agent Tools"""

from typing import Any, List, Optional
from pydantic import BaseModel, Field


class SearchEquipmentArgs(BaseModel):
    query: Optional[str] = Field(None, description="Keywords to match equipment name, make, model")
    category: Optional[str] = Field(None, description="Category filter (e.g. Earthmoving, Lifting)")
    max_daily_rate_inr: Optional[float] = Field(None, description="Maximum daily rental rate in Indian Rupees")


class CheckAvailabilityArgs(BaseModel):
    equipment_id: str = Field(..., description="UUID of the equipment to inspect")
    start_date: str = Field(..., description="Rental start ISO timestamp or date (YYYY-MM-DD)")
    end_date: str = Field(..., description="Rental end ISO timestamp or date (YYYY-MM-DD)")


class EstimatePriceArgs(BaseModel):
    equipment_id: str = Field(..., description="UUID of the equipment")
    start_date: str = Field(..., description="Rental start date (YYYY-MM-DD)")
    end_date: str = Field(..., description="Rental end date (YYYY-MM-DD)")


class GetBookingStatusArgs(BaseModel):
    booking_id_or_number: str = Field(..., description="Booking UUID or human-readable booking number (e.g. BK-123456)")


class GetCustomerInvoicesArgs(BaseModel):
    status: Optional[str] = Field(None, description="Optional invoice status filter: ISSUED, PAID, OVERDUE")


class CreateBookingRequestArgs(BaseModel):
    equipment_id: str = Field(..., description="UUID of the equipment to book")
    start_date: str = Field(..., description="Rental start timestamp or date (YYYY-MM-DD)")
    end_date: str = Field(..., description="Rental end timestamp or date (YYYY-MM-DD)")
    confirmed: bool = Field(
        False,
        description="Explicit user confirmation flag. Must be True to submit the actual booking request.",
    )
    confirmation_token: Optional[str] = Field(
        None,
        description="Cryptographically signed server confirmation token bound to this exact quote.",
    )


class AgentToolCall(BaseModel):
    tool_name: str
    arguments: dict[str, Any]
    result: Optional[dict[str, Any]] = None
    status: str = "success"  # success, error, confirmation_required


class AgentChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1000)
    conversation_history: List[dict[str, str]] = Field(default_factory=list)


class AgentChatResponse(BaseModel):
    reply: str
    tool_calls: List[AgentToolCall] = Field(default_factory=list)
    action_required: Optional[str] = None  # e.g. "CONFIRM_BOOKING"
    action_payload: Optional[dict[str, Any]] = None
    is_grounded: bool = True
