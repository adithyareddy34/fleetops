"""FastAPI Route for Operational FleetOps AI Agent"""

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from src.core.database import get_db
from src.core.security import TenantContext, get_tenant_context
from src.services.agent.agent_service import operational_agent
from src.services.agent.schemas import AgentChatRequest, AgentChatResponse

router = APIRouter(prefix="/api/v1/ai/agent", tags=["Operational Agent"])


@router.post("/chat", response_model=AgentChatResponse)
async def chat_with_agent(
    payload: AgentChatRequest,
    db: AsyncSession = Depends(get_db),
    tenant: TenantContext = Depends(get_tenant_context),
) -> AgentChatResponse:
    """
    Coordinates multi-turn operational agent dialog:
    Invokes authorized FleetOps database tools for equipment lookup, availability checks,
    and booking status, or falls back to source-grounded RAG retrieval.
    """
    return await operational_agent.chat(db, tenant, payload)
