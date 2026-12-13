// Frontend logic. Every call goes to /api/..., and nginx forwards it to the right backend service.
const API = "/api";
let user = JSON.parse(localStorage.getItem("user") || "null");
let currentCuisine = "";
const menuById = new Map();      // all dishes we have seen, by id
const selected = new Map();      // dishes the customer picked
const $ = (id) => document.getElementById(id);
const money = (n) => "₹" + Number(n).toLocaleString("en-IN");

async function api(path, options = {}) {
  const res = await fetch(API + path, { headers: { "Content-Type": "application/json" }, ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function show(text, isError = false) {
  const el = $("message");
  el.textContent = text;
  el.className = "message" + (isError ? " error" : "");
  el.hidden = false;
  setTimeout(() => (el.hidden = true), 6000);
}

// ---------- login / register ----------
function formData(form) { return Object.fromEntries(new FormData(form)); }

$("loginForm").onsubmit = async (e) => {
  e.preventDefault();
  try {
    const data = await api("/users/login", { method: "POST", body: JSON.stringify(formData(e.target)) });
    user = data.user;
    localStorage.setItem("user", JSON.stringify(user));
    render();
  } catch (err) { show(err.message, true); }
};

$("registerForm").onsubmit = async (e) => {
  e.preventDefault();
  try {
    await api("/users/register", { method: "POST", body: JSON.stringify(formData(e.target)) });
    show("Account created. Please login.");
    e.target.reset();
  } catch (err) { show(err.message, true); }
};

function logout() { localStorage.removeItem("user"); user = null; render(); }

// ---------- menu ----------
async function loadStaticLists() {
  const [events, cuisines] = await Promise.all([api("/menu/events"), api("/menu/cuisines")]);
  $("eventType").innerHTML = events.map((e) => `<option>${e}</option>`).join("");
  const tabs = ["", ...cuisines];
  $("cuisineTabs").innerHTML = tabs
    .map((c) => `<button data-c="${c}" class="${c === currentCuisine ? "active" : ""}">${c || "All"}</button>`)
    .join("");
  $("cuisineTabs").querySelectorAll("button").forEach((b) => (b.onclick = () => { currentCuisine = b.dataset.c; loadStaticLists(); loadMenu(); }));
}

async function loadMenu() {
  const items = await api("/menu" + (currentCuisine ? "?cuisine=" + encodeURIComponent(currentCuisine) : ""));
  items.forEach((i) => menuById.set(i._id, i));
  $("menuGrid").innerHTML = items.map((i) => `
    <div class="dish ${selected.has(i._id) ? "selected" : ""}">
      <b>${i.name}</b>
      <small>${i.cuisine} · ${i.category}</small>
      <span class="badge">${i.veg ? "🟢 Veg" : "🔴 Non-veg"}</span>
      <span>${money(i.pricePerPlate)} / plate</span>
      <button class="${selected.has(i._id) ? "secondary" : ""}" onclick="toggle('${i._id}')">${selected.has(i._id) ? "Remove" : "Add"}</button>
    </div>`).join("");
}

function toggle(id) {
  selected.has(id) ? selected.delete(id) : selected.set(id, menuById.get(id));
  loadMenu();
  renderSummary();
}

function renderSummary() {
  const perPlate = [...selected.values()].reduce((s, i) => s + i.pricePerPlate, 0);
  const guests = +$("guests").value || 0;
  $("summaryList").innerHTML = [...selected.values()].map((i) => `<li>${i.name} – ${money(i.pricePerPlate)}</li>`).join("") || "<li>No dishes selected yet</li>";
  $("perPlate").textContent = money(perPlate);
  $("grandTotal").textContent = money(perPlate * guests);
}

// ---------- order + payment ----------
async function placeOrder() {
  try {
    if (!selected.size) throw new Error("Select at least one dish");
    if (!$("eventDate").value) throw new Error("Choose the event date");
    const order = await api("/orders", {
      method: "POST",
      body: JSON.stringify({
        userId: user.id,
        customerName: user.name,
        eventType: $("eventType").value,
        eventDate: $("eventDate").value,
        guests: +$("guests").value,
        address: $("address").value,
        items: [...selected.values()].map((i) => ({ name: i.name, cuisine: i.cuisine, pricePerPlate: i.pricePerPlate })),
      }),
    });
    await api("/payments", {
      method: "POST",
      body: JSON.stringify({ orderId: order.id, userId: user.id, amount: order.totalAmount, method: $("payMethod").value }),
    });
    show(`Order #${order.id} placed and paid. Total ${money(order.totalAmount)}`);
    selected.clear();
    loadMenu(); renderSummary();
    setTimeout(refreshLists, 800);
  } catch (err) { show(err.message, true); }
}

// ---------- my orders + notifications ----------
async function refreshLists() {
  if (!user) return;
  try {
    const [orders, notes] = await Promise.all([
      api("/orders?userId=" + user.id),
      api("/notifications?userId=" + user.id),
    ]);
    $("orderList").innerHTML = orders.map((o) =>
      `<li>#${o.id} ${o.eventType} on ${o.eventDate}, ${o.guests} guests, ${money(o.totalAmount)} – <span class="${o.status}">${o.status}</span></li>`).join("") || "<li>No orders yet</li>";
    $("noteList").innerHTML = notes.map((n) =>
      `<li>${n.message}<br><small>${new Date(n.time).toLocaleString()}</small></li>`).join("") || "<li>No notifications yet</li>";
  } catch (err) { console.error(err); }
}

// ---------- page state ----------
function render() {
  $("auth").hidden = !!user;
  $("app").hidden = !user;
  $("userbar").innerHTML = user ? `Hi, ${user.name} <button class="secondary" onclick="logout()">Logout</button>` : "";
  if (user) {
    loadStaticLists().then(loadMenu).catch((e) => show(e.message, true));
    renderSummary();
    refreshLists();
  }
}

$("guests").oninput = renderSummary;
$("orderBtn").onclick = placeOrder;
setInterval(refreshLists, 10000);
render();
