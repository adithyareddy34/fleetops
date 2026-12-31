"""RAG Query and Source Citation Routes"""

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession
from src.core.database import get_db
from src.core.security import TenantContext, get_tenant_context
from src.models.schemas import RAGQueryRequest, RAGQueryResponse
from src.services.rag_service import rag_service

router = APIRouter(prefix="/api/v1/ai", tags=["RAG Assistant"])


@router.post("/query", response_model=RAGQueryResponse, status_code=status.HTTP_200_OK)
async def query_rag_assistant(
    request: RAGQueryRequest,
    tenant: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    """
    RAG Question-Answering endpoint.
    Performs tenant-scoped pgvector similarity search, retrieves relevant chunks,
    and returns a factual, source-grounded response with specific document citations.
    """
    return await rag_service.query(db=db, tenant=tenant, request=request)
