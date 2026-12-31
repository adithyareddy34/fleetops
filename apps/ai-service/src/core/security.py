"""Security, Inter-Service Authentication & Tenant Isolation Context"""

import time
import uuid
from collections import defaultdict
from dataclasses import dataclass
from typing import Optional
from fastapi import Header, Request
from src.config import settings
from src.core.errors import (
    UnauthorizedException,
    TenantContextException,
    RateLimitExceededException,
)


@dataclass
class TenantContext:
    organization_id: uuid.UUID
    user_id: Optional[uuid.UUID] = None
    user_role: Optional[str] = None


class TenantRateLimiter:
    """Sliding-window in-memory rate limiter per organization"""

    def __init__(self, max_requests: int = 60, window_seconds: int = 60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.requests: dict[str, list[float]] = defaultdict(list)

    def check_rate_limit(self, org_id: str):
        now = time.time()
        window_start = now - self.window_seconds
        # Clean older entries
        self.requests[org_id] = [t for t in self.requests[org_id] if t > window_start]
        if len(self.requests[org_id]) >= self.max_requests:
            raise RateLimitExceededException(
                f"Rate limit of {self.max_requests} requests/min exceeded for organization."
            )
        self.requests[org_id].append(now)


rate_limiter = TenantRateLimiter(
    max_requests=settings.RATE_LIMIT_PER_MINUTE,
    window_seconds=60,
)


async def get_tenant_context(
    request: Request,
    x_internal_service_key: Optional[str] = Header(None, alias="X-Internal-Service-Key"),
    x_organization_id: Optional[str] = Header(None, alias="X-Organization-Id"),
    x_user_id: Optional[str] = Header(None, alias="X-User-Id"),
    x_user_role: Optional[str] = Header(None, alias="X-User-Role"),
) -> TenantContext:
    """
    Enforces authoritative Fastify-to-FastAPI inter-service authentication.
    Arbitrary tenant IDs from public browsers are rejected; only verified
    internal calls forwarded by Fastify bearing the shared secret key are admitted.
    """
    # 1. Validate Service Key
    if not x_internal_service_key or x_internal_service_key != settings.INTERNAL_SERVICE_KEY:
        raise UnauthorizedException("Invalid or missing X-Internal-Service-Key header")

    # 2. Validate Tenant Organization ID
    if not x_organization_id:
        raise TenantContextException("X-Organization-Id header is required")

    try:
        org_uuid = uuid.UUID(x_organization_id)
    except ValueError:
        raise TenantContextException(f"Invalid UUID format for X-Organization-Id: '{x_organization_id}'")

    # 3. Check Tenant Rate Limit
    rate_limiter.check_rate_limit(str(org_uuid))

    # 4. Parse Optional User Context
    user_uuid = None
    if x_user_id:
        try:
            user_uuid = uuid.UUID(x_user_id)
        except ValueError:
            pass

    return TenantContext(
        organization_id=org_uuid,
        user_id=user_uuid,
        user_role=x_user_role,
    )
