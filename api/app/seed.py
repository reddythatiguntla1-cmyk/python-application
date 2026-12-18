from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import Product

SAMPLE_PRODUCTS = [
    ("Butter Croissant", "Pastries", "Flaky, buttery layers baked fresh every morning.", "85.00", 30, "🥐"),
    ("Chocolate Muffin", "Pastries", "Dark chocolate chunks in a soft vanilla crumb.", "70.00", 25, "🧁"),
    ("Sourdough Loaf", "Breads", "24-hour fermented sourdough with a crisp crust.", "180.00", 15, "🍞"),
    ("Whole Wheat Bread", "Breads", "Wholesome loaf made with stone-ground flour.", "120.00", 20, "🍞"),
    ("Baguette", "Breads", "Classic French baguette, golden and crunchy.", "60.00", 20, "🥖"),
    ("Chocolate Truffle Cake", "Cakes", "Rich ganache layers, serves 6-8 people.", "650.00", 8, "🎂"),
    ("Red Velvet Cupcake", "Cakes", "Cream cheese frosting on a classic red velvet base.", "90.00", 24, "🧁"),
    ("Blueberry Cheesecake Slice", "Cakes", "Baked cheesecake with a blueberry compote topping.", "150.00", 10, "🍰"),
    ("Masala Cookies", "Cookies", "Crisp cookies with cardamom and cinnamon.", "40.00", 50, "🍪"),
    ("Almond Biscotti", "Cookies", "Twice-baked biscotti studded with toasted almonds.", "55.00", 40, "🍪"),
    ("Cold Coffee", "Beverages", "Chilled espresso blended with milk and ice.", "99.00", 40, "☕"),
]


def seed_products(db: Session) -> None:
    """Insert the sample catalogue only when the products table is empty."""
    if db.scalar(select(func.count(Product.id))):
        return
    db.add_all(
        [
            Product(
                name=name,
                category=category,
                description=description,
                price=Decimal(price),
                stock=stock,
                image_emoji=emoji,
            )
            for name, category, description, price, stock, emoji in SAMPLE_PRODUCTS
        ]
    )
    db.commit()
