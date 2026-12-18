const API = "/api/admin";
const TOKEN_KEY = "bakeryAdminToken";
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const ORDER_STATUSES = ["pending", "preparing", "ready", "completed", "cancelled"];

const $ = (selector) => document.querySelector(selector);

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function toast(message, isError = false) {
  const el = $("#toast");
  el.textContent = message;
  el.className = `toast ${isError ? "error" : ""}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.add("hidden"), 3000);
}

async function api(path, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Admin-Token": sessionStorage.getItem(TOKEN_KEY) || "",
      ...(options.headers || {}),
    },
  });
  if (!response.ok) {
    let message = response.statusText || "Request failed";
    try {
      const body = await response.json();
      if (typeof body.detail === "string") message = body.detail;
      else if (Array.isArray(body.detail) && body.detail.length) message = body.detail[0].msg;
    } catch (_) { /* non-JSON error body */ }
    if (response.status === 401) logout();
    throw new Error(message);
  }
  return response.status === 204 ? null : response.json();
}

/* ---------- Session ---------- */

function showAdmin(isLoggedIn) {
  $("#loginView").classList.toggle("hidden", isLoggedIn);
  $("#adminView").classList.toggle("hidden", !isLoggedIn);
  $("#logoutBtn").classList.toggle("hidden", !isLoggedIn);
}

function logout() {
  sessionStorage.removeItem(TOKEN_KEY);
  showAdmin(false);
}

async function login(event) {
  event.preventDefault();
  sessionStorage.setItem(TOKEN_KEY, new FormData(event.target).get("token"));
  try {
    await api("/orders"); // validates the token
    showAdmin(true);
    await Promise.all([loadOrders(), loadProducts()]);
  } catch (error) {
    sessionStorage.removeItem(TOKEN_KEY);
    toast(error.message, true);
  }
}

/* ---------- Orders ---------- */

async function loadOrders() {
  const status = $("#statusFilter").value;
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  const orders = await api(`/orders${query}`);
  $("#ordersBody").innerHTML = orders.length
    ? orders
        .map(
          (o) => `
          <tr>
            <td>#${o.id}</td>
            <td>${escapeHtml(o.customer_name)}<br><span class="muted small">${escapeHtml(o.phone)}</span></td>
            <td>${new Date(o.pickup_time).toLocaleString("en-IN")}</td>
            <td>${o.items.map((i) => `${i.quantity} × ${escapeHtml(i.product_name)}`).join("<br>")}</td>
            <td>${money.format(o.total)}</td>
            <td>
              <select data-order-id="${o.id}" aria-label="Status for order ${o.id}">
                ${ORDER_STATUSES.map((s) => `<option value="${s}" ${s === o.status ? "selected" : ""}>${s}</option>`).join("")}
              </select>
            </td>
          </tr>`
        )
        .join("")
    : `<tr><td colspan="6" class="muted">No orders found.</td></tr>`;
}

async function changeOrderStatus(event) {
  const select = event.target.closest("select[data-order-id]");
  if (!select) return;
  try {
    await api(`/orders/${select.dataset.orderId}`, {
      method: "PATCH",
      body: JSON.stringify({ status: select.value }),
    });
    toast(`Order #${select.dataset.orderId} marked ${select.value}`);
    loadOrders();
  } catch (error) {
    toast(error.message, true);
  }
}

/* ---------- Products ---------- */

async function loadProducts() {
  const products = await api("/products");
  $("#productsBody").innerHTML = products
    .map(
      (p) => `
        <tr>
          <td>${escapeHtml(p.image_emoji)} ${escapeHtml(p.name)}</td>
          <td>${escapeHtml(p.category)}</td>
          <td>${money.format(p.price)}</td>
          <td>
            <input type="number" min="0" value="${p.stock}" style="width:90px"
                   data-stock-id="${p.id}" aria-label="Stock for ${escapeHtml(p.name)}" />
          </td>
          <td>${p.is_available ? "Active" : "Archived"}</td>
          <td>${p.is_available ? `<button class="link-btn" data-archive-id="${p.id}" type="button">Archive</button>` : ""}</td>
        </tr>`
    )
    .join("");
}

async function addProduct(event) {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.target));
  const payload = {
    name: data.name.trim(),
    category: data.category.trim(),
    price: data.price,
    stock: Number(data.stock),
    image_emoji: data.image_emoji || "🥐",
    description: data.description || "",
  };
  try {
    await api("/products", { method: "POST", body: JSON.stringify(payload) });
    event.target.reset();
    event.target.stock.value = 10;
    toast("Product added");
    loadProducts();
  } catch (error) {
    toast(error.message, true);
  }
}

async function handleProductsTable(event) {
  if (event.type === "change" && event.target.dataset.stockId) {
    try {
      await api(`/products/${event.target.dataset.stockId}`, {
        method: "PATCH",
        body: JSON.stringify({ stock: Number(event.target.value) }),
      });
      toast("Stock updated");
    } catch (error) {
      toast(error.message, true);
      loadProducts();
    }
  }
}

async function archiveProduct(id) {
  if (!confirm("Archive this product? It will be hidden from the shop.")) return;
  try {
    await api(`/products/${id}`, { method: "DELETE" });
    toast("Product archived");
    loadProducts();
  } catch (error) {
    toast(error.message, true);
  }
}

/* ---------- Wiring ---------- */

$("#loginForm").addEventListener("submit", login);
$("#logoutBtn").addEventListener("click", logout);
$("#refreshOrders").addEventListener("click", loadOrders);
$("#statusFilter").addEventListener("change", loadOrders);
$("#ordersBody").addEventListener("change", changeOrderStatus);
$("#productForm").addEventListener("submit", addProduct);
$("#productsBody").addEventListener("change", handleProductsTable);
$("#productsBody").addEventListener("click", (event) => {
  const id = event.target.dataset.archiveId;
  if (id) archiveProduct(id);
});

document.querySelectorAll("[data-tab]").forEach((button) =>
  button.addEventListener("click", () => {
    document.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("active", b === button));
    $("#ordersTab").classList.toggle("hidden", button.dataset.tab !== "orders");
    $("#productsTab").classList.toggle("hidden", button.dataset.tab !== "products");
  })
);

if (sessionStorage.getItem(TOKEN_KEY)) {
  showAdmin(true);
  Promise.all([loadOrders(), loadProducts()]).catch((error) => toast(error.message, true));
} else {
  showAdmin(false);
}
