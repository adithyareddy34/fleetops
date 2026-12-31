"""Validate production Compose interpolation without starting containers."""

import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
from urllib.parse import urlsplit

import pytest

INFRA = Path(__file__).resolve().parents[1]
REQUIRED = ("POSTGRES_PASSWORD", "SESSION_SECRET", "COOKIE_SECRET", "AI_SERVICE_SECRET")


def render(values, env_file=os.devnull):
    compose = ["docker", "compose"] if shutil.which("docker") else ["docker-compose"]
    return subprocess.run(
        [*compose, "--env-file", env_file, "-f", INFRA / "docker-compose.prod.yaml",
         "config", "--format", "json"],
        env={"PATH": os.environ["PATH"], "HOME": str(Path.home()), **values},
        text=True, capture_output=True, check=False,
    )


@pytest.mark.parametrize("name", REQUIRED)
@pytest.mark.parametrize("value", [None, ""], ids=["missing", "empty"])
def test_required_secret(name, value):
    values = {key: secrets.token_hex(32) for key in REQUIRED if key != name}
    if value is not None:
        values[name] = value
    result = render(values)
    assert result.returncode != 0
    assert name in result.stderr


@pytest.mark.parametrize("example", [INFRA.parent / ".env.example", INFRA / ".env.production.example"])
def test_examples_cannot_start_production(example):
    assignments = example.read_text().splitlines()
    for key in (*REQUIRED, "GEMINI_API_KEY"):
        assert [line for line in assignments if line.startswith(key + "=")] == [key + "="]
    assert render({}, example).returncode != 0


def test_production_secret_mapping():
    values = {key: secrets.token_hex(32) for key in REQUIRED}
    result = render(values)
    assert result.returncode == 0, result.stderr
    services = json.loads(result.stdout)["services"]
    api = services["api"]["environment"]
    ai = services["ai-service"]["environment"]
    assert services["postgres"]["environment"]["POSTGRES_PASSWORD"] == values["POSTGRES_PASSWORD"]
    for service in (api, ai):
        assert urlsplit(service["DATABASE_URL"]).password == values["POSTGRES_PASSWORD"]
    assert api["SESSION_SECRET"] == values["SESSION_SECRET"]
    assert api["COOKIE_SECRET"] == values["COOKIE_SECRET"]
    assert api["AI_INTERNAL_SERVICE_KEY"] == ai["INTERNAL_SERVICE_KEY"] == values["AI_SERVICE_SECRET"]
    assert not ai.get("GEMINI_API_KEY")


def test_compose_passes_gemini_key_from_env_file(tmp_path):
    values = {key: secrets.token_hex(32) for key in (*REQUIRED, "GEMINI_API_KEY")}
    env_file = tmp_path / ".env.production"
    env_file.write_text("LLM_PROVIDER=gemini\n" + "".join(f"{k}={v}\n" for k, v in values.items()))
    result = render({}, env_file)
    assert result.returncode == 0, result.stderr
    services = json.loads(result.stdout)["services"]
    assert services["ai-service"]["environment"]["GEMINI_API_KEY"] == values["GEMINI_API_KEY"]
