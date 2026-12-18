const API = "/api";
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

const state = {
  products: [],
  category: "All",
  cart: new Map(), // productId -> quantity
};

const $ = (selector) => document.querySelector(selector);

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

async function api(path, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  if (!response.ok) {
    let message = response.statusText || "Request failed";
    try {
      const body = await response.json();
      if (typeof body.detail === "string") message = body.detail;
      else if (Array.isArray(body.detail) && body.detail.length) message = body.detail[0].msg;
    } catch (_) { /* non-JSON error body */ }
    throw new Error(message);
  }
  return response.status === 204 ? null : response.json();
}

function toast(message, isError = false) {
  const el = $("#toast");
  el.textContent = message;
  el.className = `toast ${isError ? "error" : ""}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.add("hidden"), 3000);
}

/* ---------- Catalogue ---------- */

async function loadProducts() {
  state.products = await api("/products");
  renderFilters();
  renderProducts();
}

function renderFilters() {
  const categories = ["All", ...new Set(state.products.map((p) => p.category))];
  $("#filters").innerHTML = categories
    .map((c) => `<button type="button" class="chip ${c === state.category ? "active" : ""}" data-category="${escapeHtml(c)}">${escapeHtml(c)}</button>`)
    .join("");
}

function renderProducts() {
  const visible = state.products.filter((p) => state.category === "All" || p.category === state.category);
  $("#emptyState").classList.toggle("hidden", visible.length > 0);
  $("#productGrid").innerHTML = visible
    .map((p) => {
      const inCart = state.cart.get(p.id) || 0;
      const soldOut = p.stock <= 0;
      return `
        <article class="card ${soldOut ? "sold-out" : ""}">
          <div class="card-emoji" aria-hidden="true">${escapeHtml(p.image_emoji)}</div>
          <span class="tag">${escapeHtml(p.category)}</span>
          <h3>${escapeHtml(p.name)}</h3>
          <p class="muted small">${escapeHtml(p.description)}</p>
          <div class="card-footer">
            <strong>${money.format(p.price)}</strong>
            ${soldOut
              ? `<span class="badge">Sold out</span>`
              : inCart
                ? `<div class="qty">
                     <button type="button" data-action="dec" data-id="${p.id}" aria-label="Decrease">−</button>
                     <span>${inCart}</span>
                     <button type="button" data-action="inc" data-id="${p.id}" aria-label="Increase">+</button>
                   </div>`
                : `<button type="button" class="primary small" data-action="inc" data-id="${p.id}">Add</button>`}
          </div>
          ${!soldOut && p.stock <= 5 ? `<p class="small warn">Only ${p.stock} left</p>` : ""}
        </article>`;
    })
    .join("");
}

/* ---------- Cart ---------- */

function changeQuantity(productId, delta) {
  const product = state.products.find((p) => p.id === productId);
  if (!product) return;
  const next = (state.cart.get(productId) || 0) + delta;
  if (next > product.stock) return toast(`Only ${product.stock} left of ${product.name}`, true);
  if (next <= 0) state.cart.delete(productId);
  else state.cart.set(productId, Math.min(next, 50));
  renderCart();
  renderProducts();
}

function renderCart() {
  const lines = [...state.cart.entries()]
    .map(([id, qty]) => ({ product: state.products.find((p) => p.id === id), qty }))
    .filter((line) => line.product);

  const total = lines.reduce((sum, line) => sum + Number(line.product.price) * line.qty, 0);
  const count = lines.reduce((sum, line) => sum + line.qty, 0);

  $("#cartCount").textContent = count;
  $("#cartEmpty").classList.toggle("hidden", lines.length > 0);
  $("#cartTotal").textContent = money.format(total);
  $("#cartItems").innerHTML = lines
    .map(
      ({ product, qty }) => `
        <li>
          <span>${escapeHtml(product.image_emoji)} ${escapeHtml(product.name)}</span>
          <span class="qty">
            <button type="button" data-action="dec" data-id="${product.id}" aria-label="Decrease">−</button>
            <span>${qty}</span>
            <button type="button" data-action="inc" data-id="${product.id}" aria-label="Increase">+</button>
          </span>
          <span class="line-total">${money.format(Number(product.price) * qty)}</span>
        </li>`
    )
    .join("");
  $("#placeOrder").disabled = lines.length === 0;
}

async function placeOrder(event) {
  event.preventDefault();
  const form = event.target;
  if (state.cart.size === 0) return toast("Add something to your cart first", true);

  const data = Object.fromEntries(new FormData(form));
  const payload = {
    customer_name: data.customer_name.trim(),
    phone: data.phone,
    pickup_time: data.pickup_time, // "YYYY-MM-DDTHH:mm" from datetime-local
    items: [...state.cart.entries()].map(([product_id, quantity]) => ({ product_id, quantity })),
  };

  const button = $("#placeOrder");
  button.disabled = true;
  try {
    const order = await api("/orders", { method: "POST", body: JSON.stringify(payload) });
    state.cart.clear();
    form.reset();
    renderCart();
    await loadProducts();
    toast(`Order #${order.id} placed! Total ${money.format(order.total)}`);
    $("#trackForm").phone.value = order.phone;
    showOrders(await api(`/orders/track?phone=${encodeURIComponent(order.phone)}`));
  } catch (error) {
    toast(error.message, true);
  } finally {
    renderCart();
  }
}

/* ---------- Track orders ---------- */

const STATUS_LABEL = { pending: "Received", preparing: "Preparing", ready: "Ready for pickup", completed: "Completed", cancelled: "Cancelled" };

function showOrders(orders) {
  if (!orders.length) {
    $("#trackResults").innerHTML = `<p class="muted">No orders found for this phone number.</p>`;
    return;
  }
  $("#trackResults").innerHTML = orders
    .map(
      (o) => `
        <article class="order-card">
          <header>
            <strong>Order #${o.id}</strong>
            <span class="status status-${escapeHtml(o.status)}">${STATUS_LABEL[o.status] || escapeHtml(o.status)}</span>
          </header>
          <p class="small muted">Pickup: ${new Date(o.pickup_time).toLocaleString("en-IN")}</p>
          <ul>${o.items.map((i) => `<li>${i.quantity} × ${escapeHtml(i.product_name)}</li>`).join("")}</ul>
          <p><strong>${money.format(o.total)}</strong></p>
        </article>`
    )
    .join("");
}

async function trackOrders(event) {
  event.preventDefault();
  const phone = new FormData(event.target).get("phone");
  try {
    showOrders(await api(`/orders/track?phone=${encodeURIComponent(phone)}`));
  } catch (error) {
    toast(error.message, true);
  }
}

/* ---------- Wiring ---------- */

document.addEventListener("click", (event) => {
  const category = event.target.closest("[data-category]");
  if (category) {
    state.category = category.dataset.category;
    renderFilters();
    renderProducts();
    return;
  }
  const qtyButton = event.target.closest("[data-action]");
  if (qtyButton) {
    changeQuantity(Number(qtyButton.dataset.id), qtyButton.dataset.action === "inc" ? 1 : -1);
  }
});

$("#checkoutForm").addEventListener("submit", placeOrder);
$("#trackForm").addEventListener("submit", trackOrders);
$("#cartToggle").addEventListener("click", () => $("#cart").scrollIntoView({ behavior: "smooth" }));

// Pickup must be in the future: default and minimum to now.
(() => {
  const input = document.querySelector('input[name="pickup_time"]');
  const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
  input.min = now.toISOString().slice(0, 16);
  input.value = new Date(now.getTime() + 60 * 60000).toISOString().slice(0, 16);
})();

loadProducts().catch((error) => toast(`Could not load menu: ${error.message}`, true));
renderCart();
