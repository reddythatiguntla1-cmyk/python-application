import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from decimal import Decimal

from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import models, schemas
from .config import ADMIN_TOKEN
from .database import Base, SessionLocal, engine, get_db
from .seed import seed_products


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_products(db)
    yield


app = FastAPI(title="Golden Crust Bakery API", version="1.0.0", lifespan=lifespan)


def require_admin(x_admin_token: str | None = Header(default=None)) -> None:
    if x_admin_token != ADMIN_TOKEN:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or missing admin token")


def _get_product_or_404(db: Session, product_id: int) -> models.Product:
    product = db.get(models.Product, product_id)
    if product is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Product not found")
    return product


def _commit_or_conflict(db: Session, message: str) -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, message) from None


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


# ---------- Public: catalogue and orders ----------


@app.get("/api/products", response_model=list[schemas.ProductOut])
def list_products(category: str | None = None, db: Session = Depends(get_db)):
    stmt = select(models.Product).where(models.Product.is_available.is_(True))
    if category:
        stmt = stmt.where(models.Product.category == category)
    return db.scalars(stmt.order_by(models.Product.category, models.Product.name)).all()


@app.post("/api/orders", status_code=status.HTTP_201_CREATED, response_model=schemas.OrderOut)
def create_order(payload: schemas.OrderIn, db: Session = Depends(get_db)):
    product_ids = {item.product_id for item in payload.items}
    products = {
        p.id: p for p in db.scalars(select(models.Product).where(models.Product.id.in_(product_ids)))
    }

    order = models.Order(
        customer_name=payload.customer_name,
        phone=payload.phone,
        pickup_time=payload.pickup_time,
        status="pending",
    )
    total = Decimal("0.00")
    for item in payload.items:
        product = products.get(item.product_id)
        if product is None or not product.is_available:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Product {item.product_id} is not available")
        if product.stock < item.quantity:
            raise HTTPException(
                status.HTTP_409_CONFLICT, f"Only {product.stock} left of {product.name}"
            )
        product.stock -= item.quantity
        total += product.price * item.quantity
        order.items.append(
            models.OrderItem(
                product_id=product.id,
                product_name=product.name,
                unit_price=product.price,
                quantity=item.quantity,
            )
        )

    order.total = total
    db.add(order)
    db.commit()
    db.refresh(order)
    return order


@app.get("/api/orders/track", response_model=list[schemas.OrderOut])
def track_orders(phone: str = Query(min_length=7, max_length=25), db: Session = Depends(get_db)):
    # Match on the trailing digits so "+91..." and a bare local number both find the order.
    digits = re.sub(r"\D", "", phone)[-7:]
    stmt = (
        select(models.Order)
        .where(models.Order.phone.like(f"%{digits}"))
        .order_by(models.Order.created_at.desc())
    )
    return db.scalars(stmt).all()


# ---------- Admin: requires X-Admin-Token header ----------

admin = APIRouter(prefix="/api/admin", dependencies=[Depends(require_admin)])


@admin.get("/orders", response_model=list[schemas.OrderOut])
def admin_list_orders(
    order_status: str | None = Query(default=None, alias="status"), db: Session = Depends(get_db)
):
    stmt = select(models.Order).order_by(models.Order.pickup_time.asc())
    if order_status:
        stmt = stmt.where(models.Order.status == order_status)
    return db.scalars(stmt).all()


@admin.patch("/orders/{order_id}", response_model=schemas.OrderOut)
def admin_update_order(
    order_id: int, payload: schemas.OrderStatusUpdate, db: Session = Depends(get_db)
):
    order = db.get(models.Order, order_id)
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")

    # Cancelling an order returns its items to stock (only once).
    if payload.status == "cancelled" and order.status != "cancelled":
        for item in order.items:
            product = db.get(models.Product, item.product_id)
            if product is not None:
                product.stock += item.quantity

    order.status = payload.status
    db.commit()
    db.refresh(order)
    return order


@admin.get("/products", response_model=list[schemas.ProductOut])
def admin_list_products(db: Session = Depends(get_db)):
    return db.scalars(select(models.Product).order_by(models.Product.category, models.Product.name)).all()


@admin.post("/products", status_code=status.HTTP_201_CREATED, response_model=schemas.ProductOut)
def admin_create_product(payload: schemas.ProductIn, db: Session = Depends(get_db)):
    product = models.Product(**payload.model_dump())
    db.add(product)
    _commit_or_conflict(db, "A product with this name already exists")
    db.refresh(product)
    return product


@admin.patch("/products/{product_id}", response_model=schemas.ProductOut)
def admin_update_product(
    product_id: int, payload: schemas.ProductPatch, db: Session = Depends(get_db)
):
    product = _get_product_or_404(db, product_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(product, field, value)
    _commit_or_conflict(db, "A product with this name already exists")
    db.refresh(product)
    return product


@admin.delete("/products/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def admin_archive_product(product_id: int, db: Session = Depends(get_db)):
    # Products may be referenced by past orders, so they are archived rather than removed.
    product = _get_product_or_404(db, product_id)
    product.is_available = False
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


app.include_router(admin)
