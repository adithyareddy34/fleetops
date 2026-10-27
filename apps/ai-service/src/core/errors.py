"""Structured Error Definitions for FleetOps AI Service"""

from typing import Any, Optional
from fastapi import HTTPException, status


class AppException(HTTPException):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: Optional[Any] = None,
    ):
        super().__init__(status_code=status_code, detail=message)
        self.code = code
        self.message = message
        self.details = details


class UnauthorizedException(AppException):
    def __init__(self, message: str = "Invalid or missing inter-service credentials", details: Optional[Any] = None):
        super().__init__(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="UNAUTHORIZED",
            message=message,
            details=details,
        )


class ForbiddenException(AppException):
    def __init__(self, message: str = "Access forbidden", details: Optional[Any] = None):
        super().__init__(
            status_code=status.HTTP_403_FORBIDDEN,
            code="FORBIDDEN",
            message=message,
            details=details,
        )


class TenantContextException(AppException):
    def __init__(self, message: str = "Valid X-Organization-Id header is required"):
        super().__init__(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="ORGANIZATION_CONTEXT_REQUIRED",
            message=message,
        )


class DocumentNotFoundException(AppException):
    def __init__(self, document_id: str):
        super().__init__(
            status_code=status.HTTP_404_NOT_FOUND,
            code="DOCUMENT_NOT_FOUND",
            message=f"Document '{document_id}' not found for this organization",
        )


class InvalidFileTypeException(AppException):
    def __init__(self, message: str = "Unsupported file format. Supported: .pdf, .txt, .md"):
        super().__init__(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="INVALID_FILE_TYPE",
            message=message,
        )


class RateLimitExceededException(AppException):
    def __init__(self, message: str = "Tenant AI rate limit exceeded. Please wait before retrying."):
        super().__init__(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            code="RATE_LIMIT_EXCEEDED",
            message=message,
        )


class ProviderException(AppException):
    def __init__(self, provider: str, message: str):
        super().__init__(
            status_code=status.HTTP_502_BAD_GATEWAY,
            code="AI_PROVIDER_ERROR",
            message=f"{provider} provider error: {message}",
        )
