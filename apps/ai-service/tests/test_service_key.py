"""Check startup configuration independently of the local .env file."""

import secrets

import pytest
from pydantic import ValidationError

from src.config import Settings


@pytest.mark.parametrize("value", [None, "", " \t "], ids=["missing", "empty", "whitespace"])
def test_service_key_required(monkeypatch, value):
    monkeypatch.delenv("INTERNAL_SERVICE_KEY", raising=False)
    if value is not None:
        monkeypatch.setenv("INTERNAL_SERVICE_KEY", value)

    with pytest.raises(ValidationError) as error:
        Settings(_env_file=None)
    message = str(error.value)
    assert "INTERNAL_SERVICE_KEY" in message
    assert ("Field required" if value is None else "Set INTERNAL_SERVICE_KEY") in message
    assert "input_value" not in message


def test_service_key_accepted(monkeypatch):
    key = secrets.token_hex(32)
    monkeypatch.setenv("INTERNAL_SERVICE_KEY", key)
    assert Settings(_env_file=None).INTERNAL_SERVICE_KEY == key
