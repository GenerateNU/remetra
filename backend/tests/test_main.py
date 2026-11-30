"""Tests for main application endpoints."""

import logging
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from main import app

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


def _inspector(tables: set[str]) -> MagicMock:
    """A schema inspector for a live DB holding `tables`, each with every column its model defines."""
    from database import Base

    mock_inspector = MagicMock()
    mock_inspector.has_table.side_effect = lambda name: name in tables
    mock_inspector.get_columns.side_effect = lambda table_name: [
        {"name": col.name} for col in Base.metadata.tables[table_name].columns
    ]
    return mock_inspector


class TestSyncSchema:
    """Tests for _sync_schema drift detection."""

    def test_sync_schema_no_drift(self, caplog):
        """_sync_schema logs info when all model columns exist in the live DB."""
        from database import Base
        from main import _sync_schema

        with patch("main.sa_inspect", return_value=_inspector(set(Base.metadata.tables))):
            with caplog.at_level(logging.INFO, logger="main"):
                _sync_schema()

        assert "no drift detected" in caplog.text
        assert "Schema drift" not in caplog.text

    def test_sync_schema_warns_about_a_leftover_legacy_table(self, caplog):
        """A database from before one row per user and component still has user_family_confidences, unread."""
        from database import Base
        from main import _sync_schema

        tables = set(Base.metadata.tables) | {"user_family_confidences"}
        with patch("main.sa_inspect", return_value=_inspector(tables)):
            with caplog.at_level(logging.INFO, logger="main"):
                _sync_schema()

        assert "legacy table 'user_family_confidences'" in caplog.text
        assert "no drift detected" not in caplog.text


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
