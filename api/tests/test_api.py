from decimal import Decimal

from conftest import ADMIN_HEADERS


def _first_product(client):
    return client.get("/api/products").json()[0]


def test_order_reduces_stock_and_computes_total(client):
    product = _first_product(client)
    payload = {
        "customer_name": "Asha Rao",
        "phone": "+91 98765-43210",
        "pickup_time": "2030-01-01T10:00:00",
        "items": [{"product_id": product["id"], "quantity": 2}],
    }

    response = client.post("/api/orders", json=payload)

    assert response.status_code == 201
    body = response.json()
    assert body["phone"] == "+919876543210"
    assert Decimal(body["total"]) == Decimal(product["price"]) * 2
    refreshed = next(p for p in client.get("/api/admin/products", headers=ADMIN_HEADERS).json() if p["id"] == product["id"])
    assert refreshed["stock"] == product["stock"] - 2


def test_order_rejected_when_stock_is_insufficient(client):
    product = _first_product(client)
    payload = {
        "customer_name": "Asha Rao",
        "phone": "9876543210",
        "pickup_time": "2030-01-01T10:00:00",
        "items": [{"product_id": product["id"], "quantity": product["stock"] + 1}],
    }

    response = client.post("/api/orders", json=payload)

    assert response.status_code == 409


def test_cancelling_order_restores_stock(client):
    product = _first_product(client)
    order = client.post(
        "/api/orders",
        json={
            "customer_name": "Ravi Kumar",
            "phone": "9876543210",
            "pickup_time": "2030-01-01T10:00:00",
            "items": [{"product_id": product["id"], "quantity": 3}],
        },
    ).json()

    response = client.patch(
        f"/api/admin/orders/{order['id']}", json={"status": "cancelled"}, headers=ADMIN_HEADERS
    )

    assert response.status_code == 200
    stock_now = next(p for p in client.get("/api/products").json() if p["id"] == product["id"])["stock"]
    assert stock_now == product["stock"]


def test_track_orders_by_phone(client):
    product = _first_product(client)
    client.post(
        "/api/orders",
        json={
            "customer_name": "Meera Devi",
            "phone": "+91 91234 56789",
            "pickup_time": "2030-01-01T10:00:00",
            "items": [{"product_id": product["id"], "quantity": 1}],
        },
    )

    response = client.get("/api/orders/track", params={"phone": "9123456789"})

    assert response.status_code == 200
    assert len(response.json()) == 1


def test_admin_endpoints_require_token(client):
    assert client.get("/api/admin/orders").status_code == 401
    assert client.get("/api/admin/orders", headers={"X-Admin-Token": "wrong"}).status_code == 401


def test_archived_product_is_hidden_from_catalogue(client):
    product = _first_product(client)

    response = client.delete(f"/api/admin/products/{product['id']}", headers=ADMIN_HEADERS)

    assert response.status_code == 204
    ids = [p["id"] for p in client.get("/api/products").json()]
    assert product["id"] not in ids
