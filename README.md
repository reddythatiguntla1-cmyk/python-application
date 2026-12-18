# python-application

A bakery ordering app: customers browse the menu, build a cart, and place pickup orders; staff manage orders and stock from an admin panel.

## Architecture

Matches the deployment diagram (`bamboo-store` → `APPLYN_PROXY` → `api-server` → `DATABASE_URL` → `db`):

| Service        | Image / build         | Exposed                 | Role                                                  |
|----------------|-----------------------|-------------------------|-------------------------------------------------------|
| `bamboo-store` | `frontend/` (nginx)   | host port `18080`       | Static storefront + admin UI; proxies `/api/` to the API |
| `api-server`   | `api/` (FastAPI)      | internal `8080`         | REST API, stock and order logic                        |
| `db`           | `postgres:17-alpine`  | internal `5432`         | Products, orders, order items                          |

`APPLYN_PROXY` (frontend) points nginx at `http://api-server:8080`. `DATABASE_URL` (API) points SQLAlchemy at `db`.

## Run with Docker

```bash
docker compose up --build
```

- Storefront: http://localhost:18080
- Staff panel: http://localhost:18080/admin.html (default token `change-me-admin-token`, set via `ADMIN_TOKEN` in `docker-compose.yml`)

Set `POSTGRES_PASSWORD` and `ADMIN_TOKEN` in the environment for anything beyond local use.

## Run locally (SQLite)

```bash
cd api
python -m pip install -r requirements.txt
uvicorn app.main:app --port 8080 --reload
```

Open `frontend/index.html` through any static server, or set `APPLYN_PROXY` in nginx as above. Without `DATABASE_URL`, the API uses `sqlite:///./bakery.db`. The default admin token in code is `bakery-admin`.

## Tests

```bash
cd api
python -m pytest tests
```

## API endpoints

Public:
- `GET /api/health`
- `GET /api/products` (optional `category` filter)
- `POST /api/orders` (validates stock and availability, returns total)
- `GET /api/orders/track?phone=` (matches on the last 7 digits, so the country code is optional)

Admin (requires `X-Admin-Token` header):
- `GET /api/admin/orders` (optional `status` filter)
- `PATCH /api/admin/orders/{id}` (status change; cancelling restores stock)
- `GET`/`POST /api/admin/products`, `PATCH /api/admin/products/{id}`
- `DELETE /api/admin/products/{id}` (archives the product; past orders still reference it)
