import os

# PostgreSQL in Docker: postgresql+psycopg://bakery:<password>@db:5432/bakery
# SQLite is used for local development when DATABASE_URL is not set.
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./bakery.db")

# Token required for /api/admin/* endpoints (sent in the X-Admin-Token header).
ADMIN_TOKEN = os.getenv("ADMIN_TOKEN", "bakery-admin")
