"""Tests for main application endpoints."""

from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from main import app, cors_origins, docs_urls, is_dev_environment

client = TestClient(app)


class TestHealthEndpoints:
    """Test health check and root endpoints."""

    def test_root_endpoint(self):
        """Test root endpoint returns correct message."""
        response = client.get("/")
        assert response.status_code == 200
        assert response.json() == {"message": "Remetra API", "status": "running"}

    def test_health_check(self):
        """Test health check endpoint."""
        response = client.get("/health")
        assert response.status_code == 200
        assert response.json() == {"status": "healthy"}

    def test_scalar_docs_endpoint(self):
        """Test Scalar API documentation endpoint."""
        response = client.get("/scalar")
        assert response.status_code == 200
        # Scalar returns HTML
        assert "text/html" in response.headers["content-type"]


class TestAppConfiguration:
    """Test FastAPI app configuration."""

    def test_app_title(self):
        """Test app has correct title."""
        assert app.title == "Remetra API"

    def test_app_version(self):
        """Test app has correct version."""
        assert app.version == "0.1.0"

    def test_custom_openapi_schema(self):
        """custom_openapi returns a schema with BearerAuth security scheme."""
        schema = app.openapi()
        assert "BearerAuth" in schema["components"]["securitySchemes"]
        assert schema["components"]["securitySchemes"]["BearerAuth"]["scheme"] == "bearer"

    def test_custom_openapi_schema_cached(self):
        """custom_openapi returns the cached schema on subsequent calls."""
        schema1 = app.openapi()
        schema2 = app.openapi()
        assert schema1 is schema2


class TestSyncSchema:
    """Tests for _sync_schema drift detection."""

    def test_sync_schema_no_drift(self):
        """_sync_schema logs info when all model columns exist in the live DB."""
        from database import Base
        from main import _sync_schema

        mock_inspector = MagicMock()
        mock_inspector.has_table.return_value = True
        # Return all column names from the actual model so no drift is detected
        mock_inspector.get_columns.side_effect = lambda table_name: [
            {"name": col.name} for col in Base.metadata.tables[table_name].columns
        ]

        with patch("main.sa_inspect", return_value=mock_inspector):
            _sync_schema()  # Covers the no-drift branch (line 53)


class TestDropAllTables:
    def test_drops_legacy_tables_before_the_model_tables(self):
        """Legacy tables still hold foreign keys to users and components, so they go first."""
        from database import Base, drop_all_tables

        bind = MagicMock()
        conn = bind.begin.return_value.__enter__.return_value
        with patch.object(Base.metadata, "drop_all") as drop_all:
            drop_all_tables(bind)

        dropped = [str(call.args[0]) for call in conn.execute.call_args_list]
        assert "DROP TABLE IF EXISTS user_family_confidences" in dropped
        assert "DROP TABLE IF EXISTS user_component_states" in dropped
        drop_all.assert_called_once_with(bind=bind)


class TestNightlyLifespan:
    """The lifespan starts the nightly loop in the background and cancels it on shutdown."""

    async def test_enabled_starts_and_cancels_the_loop(self, monkeypatch):
        import asyncio

        import main

        monkeypatch.setenv("NIGHTLY_SCHEDULER_ENABLED", "true")
        started = asyncio.Event()
        state = {"cancelled": False}

        async def fake_loop():
            started.set()
            try:
                await asyncio.Event().wait()
            except asyncio.CancelledError:
                state["cancelled"] = True
                raise

        with patch("main.nightly_loop", fake_loop):
            async with main.lifespan(main.app):
                await asyncio.wait_for(started.wait(), 1)
                assert state["cancelled"] is False
        assert state["cancelled"] is True

    def test_disabled_never_starts_the_loop(self, monkeypatch):
        monkeypatch.setenv("NIGHTLY_SCHEDULER_ENABLED", "false")
        loop = MagicMock()
        with patch("main.nightly_loop", loop):
            with TestClient(app):
                pass
        loop.assert_not_called()


class TestProductionSettings:
    """Docs, ingest and CORS are locked down unless ENVIRONMENT says development."""

    @pytest.mark.parametrize("value", ["development", "test", " Development "])
    def test_dev_environments(self, monkeypatch, value):
        monkeypatch.setenv("ENVIRONMENT", value)
        assert is_dev_environment() is True

    @pytest.mark.parametrize("value", ["production", "staging", ""])
    def test_everything_else_is_production(self, monkeypatch, value):
        monkeypatch.setenv("ENVIRONMENT", value)
        assert is_dev_environment() is False

    def test_unset_environment_is_production(self, monkeypatch):
        monkeypatch.delenv("ENVIRONMENT", raising=False)
        assert is_dev_environment() is False

    def test_docs_urls_off_in_production(self):
        assert docs_urls(False) == {"docs_url": None, "redoc_url": None, "openapi_url": None}

    def test_docs_urls_on_in_development(self):
        assert docs_urls(True)["openapi_url"] == "/openapi.json"

    def test_cors_origins_default_to_none(self, monkeypatch):
        monkeypatch.delenv("CORS_ORIGINS", raising=False)
        assert cors_origins() == []

    def test_cors_origins_from_env(self, monkeypatch):
        monkeypatch.setenv("CORS_ORIGINS", "http://localhost:8081, https://remetra.app,")
        assert cors_origins() == ["http://localhost:8081", "https://remetra.app"]

    def test_scalar_is_404_without_openapi(self, monkeypatch):
        monkeypatch.setattr(app, "openapi_url", None)
        response = client.get("/scalar")
        assert response.status_code == 404
