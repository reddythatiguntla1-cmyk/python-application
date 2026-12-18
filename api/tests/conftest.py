import os
import tempfile

# Must be set before the app modules are imported so config picks up the test database.
os.environ["DATABASE_URL"] = f"sqlite:///{tempfile.mkdtemp()}/test_bakery.db"
os.environ["ADMIN_TOKEN"] = "test-token"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402

ADMIN_HEADERS = {"X-Admin-Token": "test-token"}


@pytest.fixture()
def client():
    Base.metadata.drop_all(bind=engine)
    with TestClient(app) as test_client:
        yield test_client
