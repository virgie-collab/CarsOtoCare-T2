(function () {
  "use strict";

  /* ---------------- Konstanta ---------------- */
  const STATUS = {
    baru: { label: "Baru", cls: "st-baru" },
    proses: { label: "Diproses", cls: "st-proses" },
    selesai: { label: "Selesai", cls: "st-selesai" },
    diambil: { label: "LUNAS", cls: "st-lunas" },
  };
  const STATUS_FLOW = ["baru", "proses", "selesai", "diambil"];
  const LOW_STOCK_THRESHOLD = 5;
  const REVENUE_STATUSES = ["selesai", "diambil"];
  const ACTIVE_STATUSES = ["baru", "proses"];

  const DEFAULT_SERVICES = [
    { id: "svc-cuci-biasa", code: "LYN-001", name: "Cuci Biasa", price: 25000, active: true },
    { id: "svc-cuci-premium", code: "LYN-002", name: "Cuci Premium", price: 40000, active: true },
    { id: "svc-detailing", code: "LYN-003", name: "Detailing", price: 250000, active: true },
    { id: "svc-ganti-oli", code: "LYN-004", name: "Ganti Oli", price: 50000, active: true },
    { id: "svc-poles-body", code: "LYN-005", name: "Poles Body", price: 150000, active: true },
    { id: "svc-salon", code: "LYN-006", name: "Salon Mobil", price: 100000, active: true },
    { id: "svc-service", code: "LYN-007", name: "Service", price: 75000, active: true },
  ];

  const ID_FORMAT = {
    customer: { prefix: "CUS", pad: 4 },
    item: { prefix: "BRG", pad: 4 },
    service: { prefix: "LYN", pad: 3 },
  };

  /* ---------------- State Global ---------------- */
  let currentUser = null;
  let orderTabStatus = "";
  let cache = {
    orders: [],
    customers: [],
    items: [],
    services: [],
    seq: {},
  };

  /* ---------------- API Helper ---------------- */
  async function apiGet() {
    const res = await fetch("/api/data");
    if (!res.ok) throw new Error("Gagal memuat data dari server");
    return res.json();
  }

  async function apiPost(table, data) {
    const res = await fetch("/api/data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ table, data }),
    });
    if (!res.ok) throw new Error("Gagal menyimpan data");
    return res.json();
  }

  async function apiDelete(table, id) {
    const res = await fetch("/api/data", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ table, id }),
    });
    if (!res.ok) throw new Error("Gagal menghapus data");
    return res.json();
  }

  /* ---------------- Utilitas ---------------- */
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function uid(prefix) {
    return (prefix || "id") + "-" + Date.now().toString(36) + "-" +
      Math.random().toString(36).slice(2, 7);
  }
  function formatIDR(n) {
    const num = Number(n) || 0;
    return new Intl.NumberFormat("id-ID", {
      style: "currency", currency: "IDR", minimumFractionDigits: 0,
    }).format(num);
  }
  function formatDate(iso) {
    if (!iso) return "-";
    return new Date(iso).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
  }
  function showAlert(el, type, msg) {
    el.className = "alert alert-" + type + " mt-3 mb-0";
    el.textContent = msg;
    el.classList.remove("d-none");
  }
  function hideAlert(el) { el.classList.add("d-none"); }
  const isActive = (x) => !!x && x.active !== false;
  const normPhone = (p) => String(p || "").replace(/\D/g, "");
  function codeNumber(code) {
    const m = /(\d+)$/.exec(code || "");
    return m ? Number(m[1]) : 0;
  }
  function formatCode(kind, n) {
    const f = ID_FORMAT[kind];
    return f.prefix + "-" + String(n).padStart(f.pad, "0");
  }
  function nextCodeLocal(kind, existingList) {
    let max = 0;
    (existingList || []).forEach((x) => {
      const n = codeNumber(x.code);
      if (n > max) max = n;
    });
    return formatCode(kind, max + 1);
  }
  function nextOrderCode(year, ordersList) {
    let max = 0;
    (ordersList || []).forEach((o) => {
      const m = /^ORD-(\d{4})-(\d+)$/.exec(o.code || "");
      if (m && Number(m[1]) === year) {
        const n = Number(m[2]);
        if (n > max) max = n;
      }
    });
    return "ORD-" + year + "-" + String(max + 1).padStart(4, "0");
  }

  function lookups() {
    const m = { customers: {}, services: {}, items: {} };
    cache.customers.forEach((c) => { m.customers[c.id] = c; });
    cache.services.forEach((c) => { m.services[c.id] = c; });
    cache.items.forEach((c) => { m.items[c.id] = c; });
    return m;
  }
  const orderCustomerName = (o, m) => (m.customers[o.customerId] || {}).name || o.customerName || "-";
  const orderCustomerCode = (o, m) => (m.customers[o.customerId] || {}).code || "-";
  const orderServiceName = (o, m) => (m.services[o.serviceId] || {}).name || o.serviceType || "Tanpa Layanan";
  const orderServiceCode = (o, m) => (m.services[o.serviceId] || {}).code || "-";
  function calcRevenue(orders) {
    return orders.filter((o) => REVENUE_STATUSES.includes(o.status))
      .reduce((s, o) => s + (Number(o.price) || 0), 0);
  }

  /* ---------------- Muat Data dari Server ---------------- */
  async function loadData() {
    const data = await apiGet();
    cache.orders = data.orders || [];
    cache.customers = data.customers || [];
    cache.items = data.items || [];
    cache.services = data.services || [];

    // Normalisasi format data dari DB (snake_case -> camelCase)
    cache.orders = cache.orders.map((o) => ({
      id: o.id, code: o.code, customerId: o.customer_id, customerName: o.customer_name,
      phone: o.phone, plate: o.plate, carType: o.car_type, serviceId: o.service_id,
      serviceType: o.service_type, itemSubtotal: Number(o.item_subtotal) || 0,
      serviceFee: Number(o.service_fee) || 0, price: Number(o.price) || 0,
      status: o.status, notes: o.notes, items: o.items || [], createdAt: o.created_at,
    }));
    cache.customers = cache.customers.map((c) => ({
      id: c.id, code: c.code, active: c.active, name: c.name, phone: c.phone,
      email: c.email, plate: c.plate, carType: c.car_type, address: c.address,
      notes: c.notes, createdAt: c.created_at,
    }));
    cache.items = cache.items.map((i) => ({
      id: i.id, code: i.code, active: i.active, name: i.name, category: i.category,
      stock: Number(i.stock) || 0, cost: Number(i.cost) || 0, price: Number(i.price) || 0,
      createdAt: i.created_at,
    }));
        cache.services = cache.services.map((s) => ({
      id: s.id, code: s.code, active: s.active, name: s.name, price: Number(s.price) || 0,
      createdAt: s.created_at,
    }));

   
    if (cache.services.length === 0) {
      for (const svc of DEFAULT_SERVICES) {
        const newSvc = {
          ...svc,
          active: true,
          createdAt: new Date().toISOString(),
        };
        await apiPost("services", newSvc);
        cache.services.push(newSvc);
      }
    }
  }

  /* ---------------- Modal Konfirmasi ---------------- */
  let confirmCallback = null;
  let confirmCheckRequired = false;

  function askConfirm(message, opts = {}) {
    const title = opts.title || "Konfirmasi";
    const yesText = opts.yesText || "Ya, Lanjutkan";
    const yesClass = opts.yesClass || "btn-primary";
    $("#confirmTitle").textContent = title;
    $("#confirmMessage").textContent = message;
    const yesBtn = $("#confirmYes");
    yesBtn.textContent = yesText;
    yesBtn.className = "btn " + yesClass;

    const checkWrap = $("#confirmCheckWrap");
    const checkInput = $("#confirmCheck");
    if (opts.checkbox) {
      $("#confirmCheckLabel").textContent = opts.checkbox;
      checkInput.checked = false;
      confirmCheckRequired = true;
      checkWrap.classList.remove("d-none");
    } else {
      confirmCheckRequired = false;
      checkInput.checked = false;
      checkWrap.classList.add("d-none");
    }

    confirmCallback = typeof opts.onConfirm === "function" ? opts.onConfirm : null;
    bootstrap.Modal.getOrCreateInstance($("#confirmModal")).show();
  }

  function runConfirm() {
    if (confirmCheckRequired && !$("#confirmCheck").checked) {
      $("#confirmCheck").classList.add("is-invalid");
      return;
    }
    const cb = confirmCallback;
    confirmCallback = null;
    confirmCheckRequired = false;
    bootstrap.Modal.getOrCreateInstance($("#confirmModal")).hide();
    if (cb) cb();
  }

  /* ---------------- Autentikasi ---------------- */
  const ADMIN = {
    id: "u-admin", username: "admin", password: "admin123",
    name: "Admin", email: "admin@carsotocare.local",
  };

  function initAuth() {
    const session = localStorage.getItem("carsotocare_session");
    if (session) {
      try {
        const s = JSON.parse(session);
        if (s && s.userId === ADMIN.id) {
          currentUser = ADMIN;
          showApp();
          return;
        }
      } catch (e) {}
    }
    showAuth();
  }
  function showAuth() {
    $("#appScreen").classList.add("d-none");
    $("#authScreen").classList.remove("d-none");
  }
  function showApp() {
    $("#authScreen").classList.add("d-none");
    $("#appScreen").classList.remove("d-none");
    $("#userName").textContent = currentUser.name;
    $("#userEmail").textContent = currentUser.email;
    $("#userInitial").textContent = (currentUser.name || "U").charAt(0).toUpperCase();
    // Muat data dulu, baru navigasi
    loadData().then(() => {
      navigate("dashboard");
    }).catch((err) => {
      console.error(err);
      alert("Gagal memuat data dari server: " + err.message);
    });
  }
  function handleLogin(e) {
    e.preventDefault();
    hideAlert($("#authAlert"));
    const username = $("#loginUsername").value.trim().toLowerCase();
    const pass = $("#loginPassword").value;
    if (username !== ADMIN.username || pass !== ADMIN.password) {
      showAlert($("#authAlert"), "danger", "Username atau kata sandi salah.");
      return;
    }
    localStorage.setItem("carsotocare_session", JSON.stringify({ userId: ADMIN.id, loginAt: new Date().toISOString() }));
    currentUser = ADMIN;
    $("#loginForm").reset();
    showApp();
  }
  function handleLogout() {
    askConfirm("Yakin ingin keluar dari aplikasi?", {
      title: "Keluar", yesText: "Ya, Keluar", yesClass: "btn-danger",
      onConfirm: () => { localStorage.removeItem("carsotocare_session"); currentUser = null; showAuth(); },
    });
  }

  /* ---------------- Sidebar (mobile) ---------------- */
  function openSidebar() {
    $("#sidebar").classList.add("open");
    $("#sidebarBackdrop").classList.add("show");
  }
  function closeSidebar() {
    $("#sidebar").classList.remove("open");
    $("#sidebarBackdrop").classList.remove("show");
  }

  /* ---------------- Navigasi ---------------- */
  const PAGE_META = {
    dashboard: { title: "Dashboard", subtitle: "Ringkasan aktivitas usaha" },
    orders: { title: "Pesanan", subtitle: "Transaksi utama: menghubungkan Pelanggan, Layanan, dan Barang" },
    customers: { title: "Pelanggan", subtitle: "Data induk pelanggan dan riwayat kendaraan" },
    items: { title: "Barang", subtitle: "Data induk inventori produk dan stok" },
    services: { title: "Layanan", subtitle: "Data induk jenis layanan dan harganya" },
    reports: { title: "Laporan", subtitle: "Analisis pendapatan dan rekap pesanan (bersumber dari Pesanan)" },
  };

  function navigate(page) {
    if (!PAGE_META[page]) return;
    $$(".page").forEach((p) => p.classList.add("d-none"));
    $("#page-" + page).classList.remove("d-none");
    $$(".sidebar .nav-link").forEach((n) =>
      n.classList.toggle("active", n.dataset.page === page)
    );
    $("#pageTitle").textContent = PAGE_META[page].title;
    $("#pageSubtitle").textContent = PAGE_META[page].subtitle;

    if (page === "dashboard") renderDashboard();
    if (page === "orders") renderOrders();
    if (page === "customers") renderCustomers();
    if (page === "items") renderItems();
    if (page === "services") renderServices();
    if (page === "reports") renderReports();

    closeSidebar();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------------- Dashboard ---------------- */
  function updateOrdersDot() {
    const unprocessed = cache.orders.filter((o) => o.status === "baru").length;
    $("#ordersNavDot").classList.toggle("d-none", unprocessed === 0);
  }

  function renderDashboard() {
    updateOrdersDot();
    const orders = cache.orders;
    const items = cache.items;

    const m = lookups();
    const totalRevenue = calcRevenue(orders);
    const activeCount = orders.filter((o) => ACTIVE_STATUSES.includes(o.status)).length;
    const lowStock = items.filter((i) => isActive(i) && (Number(i.stock) || 0) <= LOW_STOCK_THRESHOLD);

    const last7 = Array.from({ length: 7 }).map((_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      const key = d.toISOString().slice(0, 10);
      return orders.filter((o) => (o.createdAt || "").slice(0, 10) === key).length;
    });
    const maxVal = Math.max(1, ...last7);
    const sparkHTML = `
    <div class="stat-spark">
      ${last7.map((v) => `<span style="height:${Math.round((v / maxVal) * 100)}%"></span>`).join("")}
    </div>`;

    const cards = [
      { cls: "bg-gold", icon: "bi-receipt", value: orders.length, label: "Total Pesanan", source: "Sumber: Pesanan", spark: sparkHTML },
      { cls: "bg-gold-deep", icon: "bi-cash-stack", value: formatIDR(totalRevenue), label: "Pendapatan (Selesai)", source: "Sumber: Pesanan (Selesai & Lunas)", spark: sparkHTML },
      { cls: "bg-ink", icon: "bi-hourglass-split", value: activeCount, label: "Sedang Diproses", source: "Sumber: Pesanan (Baru & Diproses)", spark: sparkHTML },
      { cls: "bg-alert", icon: "bi-exclamation-triangle", value: lowStock.length, label: "Stok Menipis", source: "Sumber: Barang (stok ≤ " + LOW_STOCK_THRESHOLD + ")", spark: sparkHTML },
    ];

    $("#statCards").innerHTML = cards.map((c) => `
    <div class="col-6 col-xl-3">
      <div class="stat-card ${c.cls}">
        <div class="d-flex justify-content-between align-items-start mb-3">
          <div class="icon"><i class="bi ${c.icon}"></i></div>
        </div>
        <div class="value">${c.value}</div>
        <div class="label">${c.label}</div>
        <div class="stat-source">${c.source}</div>
        ${c.spark || ""}
      </div>
    </div>`).join("");

    const recent = [...orders]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 5);
    if (!recent.length) {
      $("#recentOrders").innerHTML = '<div class="text-muted text-center py-4">Belum ada pesanan.</div>';
    } else {
      $("#recentOrders").innerHTML = `
        <ul class="list-group list-group-flush">
          ${recent.map((o) => `
            <li class="list-group-item d-flex justify-content-between align-items-center gap-2 px-0">
              <div class="min-w-0">
                <div class="fw-semibold text-truncate">${esc(orderCustomerName(o, m))}</div>
                <div class="text-muted small text-truncate"><span class="id-code">${esc(o.code)}</span> · <span class="id-code">${esc(orderCustomerCode(o, m))}</span> · ${esc(o.plate)} · ${esc(orderServiceName(o, m))}</div>
              </div>
              <div class="text-end flex-shrink-0">
                <span class="status-badge ${STATUS[o.status].cls}">${STATUS[o.status].label}</span>
                <div class="text-muted small">${formatDate(o.createdAt)}</div>
              </div>
            </li>`).join("")}
        </ul>`;
    }

    if (!lowStock.length) {
      $("#lowStock").innerHTML = '<div class="text-muted text-center py-4">Semua stok aman.</div>';
    } else {
      $("#lowStock").innerHTML = `
        <ul class="list-group list-group-flush">
          ${lowStock.slice(0, 6).map((i) => `
            <li class="list-group-item d-flex justify-content-between align-items-center px-0">
              <span class="text-truncate me-2">${esc(i.name)}</span>
              <span class="badge ${Number(i.stock) <= 0 ? "bg-danger" : "stock-low"}">${i.stock}</span>
            </li>`).join("")}
        </ul>`;
    }
  }

  /* ---------------- Pesanan ---------------- */
  const ORDER_STATUS_TABS = [
    { key: "", label: "Semua" },
    { key: "baru", label: "Belum Diproses" },
    { key: "proses", label: "Diproses" },
    { key: "selesai", label: "Selesai" },
    { key: "diambil", label: "LUNAS" },
  ];

  function renderOrderTabs() {
    const orders = cache.orders;
    const counts = {};
    orders.forEach((o) => { counts[o.status] = (counts[o.status] || 0) + 1; });
    $("#orderStatusTabs").innerHTML = ORDER_STATUS_TABS.map((t) => {
      const count = t.key ? (counts[t.key] || 0) : orders.length;
      return `
        <button type="button" class="order-status-tab${orderTabStatus === t.key ? " active" : ""}" data-status="${t.key}">
          <span>${t.label}</span>
          <span class="tab-count">${count}</span>
        </button>`;
    }).join("");
  }

  function renderOrderAlert() {
    const unprocessed = cache.orders.filter((o) => o.status === "baru").length;
    const el = $("#orderAlert");
    if (unprocessed > 0) {
      $("#orderAlertText").textContent =
        "Ada " + unprocessed + " pesanan yang belum diproses. Segera tindak lanjuti.";
      el.classList.remove("d-none");
    } else {
      el.classList.add("d-none");
    }
  }

  function renderOrders() {
    renderOrderTabs();
    renderOrderAlert();
    const q = ($("#orderSearch").value || "").toLowerCase();
    const status = orderTabStatus;
    let orders = cache.orders;
    const m = lookups();

    if (q) {
      orders = orders.filter((o) =>
        orderCustomerName(o, m).toLowerCase().includes(q) ||
        orderCustomerCode(o, m).toLowerCase().includes(q) ||
        (o.plate || "").toLowerCase().includes(q) ||
        (o.code || "").toLowerCase().includes(q));
    }
    if (status) orders = orders.filter((o) => o.status === status);
    orders = [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const tbody = $("#ordersTableBody");
    $("#ordersEmpty").classList.toggle("d-none", orders.length > 0);

    if (!orders.length) { tbody.innerHTML = ""; return; }

    tbody.innerHTML = orders.map((o) => {
      const idx = STATUS_FLOW.indexOf(o.status);
      const next = STATUS_FLOW[idx + 1];
      return `
        <tr>
          <td data-label="ID Pesanan" class="fw-semibold id-code">${esc(o.code)}</td>
          <td data-label="ID Pelanggan" class="id-code">${esc(orderCustomerCode(o, m))}</td>
          <td data-label="Pelanggan">
            <div>${esc(orderCustomerName(o, m))}</div>
            <div class="text-muted small">${esc(o.phone || "-")}</div>
          </td>
          <td data-label="Kendaraan">
            <div>${esc(o.plate)}</div>
            <div class="text-muted small">${esc(o.carType)}</div>
          </td>
          <td data-label="ID Layanan" class="id-code">${esc(orderServiceCode(o, m))}</td>
          <td data-label="Layanan">${esc(orderServiceName(o, m))}</td>
          <td data-label="Harga">${formatIDR(o.price)}</td>
          <td data-label="Status"><span class="status-badge ${STATUS[o.status].cls}">${STATUS[o.status].label}</span></td>
          <td data-label="Tanggal">${formatDate(o.createdAt)}</td>
          <td data-label="Aksi" class="text-end text-nowrap">
            <button class="action-btn" title="Struk / QR" data-action="receipt" data-id="${o.id}"><i class="bi bi-qr-code"></i></button>
            <button class="action-btn" title="Edit" data-action="edit" data-id="${o.id}"><i class="bi bi-pencil-square"></i></button>
            ${next ? `<button class="action-btn" title="Tandai ${STATUS[next].label}" data-action="next" data-id="${o.id}"><i class="bi bi-arrow-right-circle"></i></button>` : ""}
            <button class="action-btn danger" title="Hapus" data-action="delete" data-id="${o.id}"><i class="bi bi-trash3"></i></button>
          </td>
        </tr>`;
    }).join("");
  }

  /* ---- Form pesanan: barang ---- */
  function orderItemRowHTML(items, sel) {
    const selectedId = sel ? sel.itemId : "";
    const qty = (sel && sel.qty) ? sel.qty : 1;
    const opts = items.filter((i) => isActive(i) || i.id === selectedId).map((i) => {
      const s = i.id === selectedId ? " selected" : "";
      return `<option value="${i.id}" data-name="${esc(i.name)}" data-price="${Number(i.price) || 0}"${s}>${esc(i.code || "")} · ${esc(i.name)} (stok: ${Number(i.stock) || 0}) — ${formatIDR(i.price)}</option>`;
    }).join("");
    return `
      <div class="order-item-row d-flex gap-2 align-items-center mb-2">
        <select class="form-select form-select-sm order-item-select">
          <option value="">-- Pilih Barang --</option>
          ${opts}
        </select>
        <input type="number" class="form-control form-control-sm order-item-qty" min="1" value="${qty}" style="max-width:80px" title="Jumlah">
        <button type="button" class="btn btn-sm btn-outline-danger order-item-remove" title="Hapus"><i class="bi bi-x-lg"></i></button>
      </div>`;
  }

  function renderOrderItems(selected) {
    const items = cache.items;
    const rows = (selected && selected.length) ? selected : [{}];
    $("#orderItemsList").innerHTML = rows.map((s) => orderItemRowHTML(items, s)).join("");
  }

  function orderItemsFromForm() {
    const items = cache.items;
    const out = [];
    $$("#orderItemsList .order-item-row").forEach((row) => {
      const sel = row.querySelector(".order-item-select");
      const qty = Number(row.querySelector(".order-item-qty").value) || 0;
      if (!sel.value || qty < 1) return;
      const it = items.find((x) => x.id === sel.value);
      out.push({ itemId: sel.value, itemCode: it ? it.code : "", name: it ? it.name : "Barang", qty, price: it ? (Number(it.price) || 0) : 0 });
    });
    return out;
  }

  function orderPriceCalc() {
    const items = orderItemsFromForm();
    const subtotal = items.reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.qty) || 0), 0);
    const fee = Number($("#orderServiceFee").value) || 0;
    return { subtotal, fee, total: subtotal + fee };
  }

  function recalculateOrderPrice() {
    const { subtotal, fee, total } = orderPriceCalc();
    $("#orderSubtotal").textContent = formatIDR(subtotal);
    $("#orderFeeDisplay").textContent = formatIDR(fee);
    $("#orderTotalDisplay").textContent = formatIDR(total);
  }

  function renderCustomerOptions(selectedId) {
    const customers = cache.customers;
    const sel = $("#orderCustomerSelect");
    let options = `<option value="">-- Pelanggan Baru / Manual --</option>`;
    options += customers.filter((c) => isActive(c) || c.id === selectedId).map((c) => {
      const s = c.id === selectedId ? " selected" : "";
      const plat = c.plate ? " · " + esc(c.plate) : "";
      return `<option value="${c.id}"${s}>${esc(c.code || "")} · ${esc(c.name)}${plat}</option>`;
    }).join("");
    sel.innerHTML = options;
  }

  function updateOrderCustomerInfo() {
    const id = $("#orderCustomerSelect").value;
    const c = id ? cache.customers.find((x) => x.id === id) : null;
    $("#orderCustomer").readOnly = !!c;
    $("#orderPhone").readOnly = !!c;
    $("#orderCustomerIdText").textContent = c
      ? "ID Pelanggan: " + c.code + " — nama dan No. HP mengikuti master Pelanggan."
      : "Pelanggan baru: ID dibuat otomatis saat disimpan. Jika No. HP sudah terdaftar, pesanan dihubungkan ke pelanggan tersebut.";
  }

  function fillOrderFormFromCustomer(customerId) {
    const c = cache.customers.find((x) => x.id === customerId);
    if (!c) return;
    $("#orderCustomer").value = c.name || "";
    $("#orderPhone").value = c.phone || "";
    if (c.plate) $("#orderPlate").value = c.plate;
    if (c.carType) {
      const sel = $("#orderCarType");
      if (Array.from(sel.options).some((o) => o.value === c.carType)) {
        sel.value = c.carType;
      }
    }
  }

  async function findOrCreateCustomerFromOrder(data, selectedId) {
    if (!data.customerName) return null;
    let cust = null;
    if (selectedId) cust = cache.customers.find((c) => c.id === selectedId) || null;
    const ph = normPhone(data.phone);
    if (!cust && ph) cust = cache.customers.find((c) => normPhone(c.phone) === ph) || null;
    if (!cust && !ph) {
      const key = data.customerName.trim().toLowerCase();
      cust = cache.customers.find((c) => (c.name || "").trim().toLowerCase() === key) || null;
    }
    if (!cust) {
      cust = {
        id: uid("c"),
        code: nextCodeLocal("customer", cache.customers),
        active: true,
        name: data.customerName.trim(),
        phone: data.phone || "",
        email: "",
        plate: data.plate || "",
        carType: data.carType || "",
        address: "",
        notes: "",
        createdAt: new Date().toISOString(),
      };
      await apiPost("customers", cust);
      cache.customers.push(cust);
    } else {
      let changed = false;
      if (!cust.phone && data.phone) { cust.phone = data.phone; changed = true; }
      if (!cust.plate && data.plate) { cust.plate = data.plate; changed = true; }
      if (!cust.carType && data.carType) { cust.carType = data.carType; changed = true; }
      if (!isActive(cust)) { cust.active = true; changed = true; }
      if (changed) await apiPost("customers", cust);
    }
    return cust;
  }

  function openOrderForm(id) {
    const form = $("#orderForm");
    form.reset();
    $("#orderId").value = "";
    $("#orderModalTitle").textContent = "Pesanan Baru";
    let items = [];
    let serviceId = "";
    let legacyService = "";
    let serviceFee = 0;
    let customerId = "";

    if (id) {
      const o = cache.orders.find((x) => x.id === id);
      if (o) {
        $("#orderModalTitle").textContent = "Edit Pesanan";
        $("#orderId").value = o.id;
        $("#orderCustomer").value = o.customerName;
        $("#orderPhone").value = o.phone || "";
        $("#orderPlate").value = o.plate;
        $("#orderCarType").value = o.carType;
        serviceId = o.serviceId || "";
        legacyService = (!o.serviceId && o.serviceType && o.serviceType !== "Tanpa Layanan") ? o.serviceType : "";
        serviceFee = (o.serviceFee != null ? o.serviceFee : 0);
        $("#orderNotes").value = o.notes || "";
        items = o.items || [];
        customerId = o.customerId || "";
      }
    }

    renderCustomerOptions(customerId);
    updateOrderCustomerInfo();
    renderServiceOptions(serviceId, legacyService);
    $("#orderServiceFee").value = id ? serviceFee : 0;
    renderOrderItems(items);
    recalculateOrderPrice();
    bootstrap.Modal.getOrCreateInstance($("#orderModal")).show();
  }

  function saveOrder(e) {
    e.preventDefault();
    const id = $("#orderId").value;
    const customerName = $("#orderCustomer").value.trim();
    const plate = $("#orderPlate").value.trim();
    if (!customerName || !plate) {
      alert("Nama pelanggan dan plat nomor wajib diisi.");
      return;
    }
    const isEdit = !!id;
    askConfirm(
      isEdit ? "Simpan perubahan pada pesanan ini?" : "Simpan pesanan baru ini?",
      { title: "Simpan Pesanan", yesText: "Ya, Simpan", onConfirm: () => persistOrder(id) }
    );
  }

  async function persistOrder(id) {
    const data = {
      customerName: $("#orderCustomer").value.trim(),
      phone: $("#orderPhone").value.trim(),
      plate: $("#orderPlate").value.trim(),
      carType: $("#orderCarType").value,
      notes: $("#orderNotes").value.trim(),
    };

    const svcValue = $("#orderService").value;
    const svc = (svcValue && svcValue !== "__legacy__") ? cache.services.find((x) => x.id === svcValue) : null;
    if (svc) { data.serviceId = svc.id; data.serviceType = svc.name; }
    else if (svcValue === "__legacy__" && id) {
      const prev = cache.orders.find((x) => x.id === id);
      data.serviceId = ""; data.serviceType = prev ? prev.serviceType : "Tanpa Layanan";
    } else { data.serviceId = ""; data.serviceType = "Tanpa Layanan"; }

    const newItems = orderItemsFromForm();
    const calc = orderPriceCalc();
    data.itemSubtotal = calc.subtotal;
    data.serviceFee = calc.fee;
    data.price = calc.total;

    const deltas = {};
    if (id) {
      const existing = cache.orders.find((x) => x.id === id);
      if (existing && existing.items) {
        existing.items.forEach((oi) => { deltas[oi.itemId] = (deltas[oi.itemId] || 0) - Number(oi.qty || 0); });
      }
    }
    newItems.forEach((fi) => { deltas[fi.itemId] = (deltas[fi.itemId] || 0) + Number(fi.qty || 0); });

    for (const iid of Object.keys(deltas)) {
      const d = deltas[iid];
      if (d <= 0) continue;
      const it = cache.items.find((x) => x.id === iid);
      if (it && (Number(it.stock) || 0) < d) {
        alert("Stok \"" + it.name + "\" tidak cukup. Sisa stok: " + (Number(it.stock) || 0) + ".");
        return;
      }
    }

    // Update stok barang ke server
    const updatedItems = [];
    for (const iid of Object.keys(deltas)) {
      const d = deltas[iid];
      if (d === 0) continue;
      const it = cache.items.find((x) => x.id === iid);
      if (it) {
        it.stock = Math.max(0, (Number(it.stock) || 0) - d);
        await apiPost("items", it);
        updatedItems.push(it);
      }
    }
    data.items = newItems;

    const cust = await findOrCreateCustomerFromOrder(data, $("#orderCustomerSelect").value);
    if (cust) { data.customerId = cust.id; data.customerName = cust.name; }

    if (id) {
      const existing = cache.orders.find((x) => x.id === id);
      const merged = { ...existing, ...data };
      await apiPost("orders", merged);
      const idx = cache.orders.findIndex((x) => x.id === id);
      if (idx >= 0) cache.orders[idx] = merged;
    } else {
      const newOrder = {
        ...data,
        id: uid("o"),
        code: nextOrderCode(new Date().getFullYear(), cache.orders),
        status: "baru",
        createdAt: new Date().toISOString(),
      };
      await apiPost("orders", newOrder);
      cache.orders.push(newOrder);
    }

    bootstrap.Modal.getOrCreateInstance($("#orderModal")).hide();
    renderOrders();
    renderItems();
    renderCustomers();
    renderServices();
    renderDashboard();
  }

  function advanceOrder(id) {
    const order = cache.orders.find((x) => x.id === id);
    if (!order) return;
    const i = STATUS_FLOW.indexOf(order.status);
    if (i < 0 || i >= STATUS_FLOW.length - 1) return;
    const nextStatus = STATUS_FLOW[i + 1];

    if (nextStatus === "diambil") {
      askConfirm(
        "Pesanan \"" + (order.code || "") + "\" — Total: " + formatIDR(order.price) +
        ". Konfirmasi pembayaran dari pelanggan sudah diterima?",
        {
          title: "Konfirmasi Pembayaran", yesText: "Ya, Sudah Bayar", yesClass: "btn-success",
          checkbox: "Pembayaran sudah diterima (LUNAS)",
          onConfirm: () => applyStatusChange(id, nextStatus),
        }
      );
      return;
    }

    askConfirm(
      "Ubah status pesanan \"" + (order.code || "") + "\" menjadi \"" + STATUS[nextStatus].label + "\"?",
      {
        title: "Ubah Status Pesanan", yesText: "Ya, " + STATUS[nextStatus].label,
        onConfirm: () => applyStatusChange(id, nextStatus)
      }
    );
  }

  async function applyStatusChange(id, nextStatus) {
    const order = cache.orders.find((x) => x.id === id);
    if (!order) return;
    order.status = nextStatus;
    await apiPost("orders", order);
    renderOrders();
    renderDashboard();
  }

  function deleteOrder(id) {
    const order = cache.orders.find((x) => x.id === id);
    if (!order) return;
    askConfirm(
      "Hapus pesanan \"" + (order.code || "") + "\"? Stok barang yang terpakai akan dikembalikan.",
      {
        title: "Hapus Pesanan", yesText: "Ya, Hapus", yesClass: "btn-danger",
        onConfirm: async () => {
          if (order.items && order.items.length) {
            for (const oi of order.items) {
              const it = cache.items.find((x) => x.id === oi.itemId);
              if (it) {
                it.stock = (Number(it.stock) || 0) + (Number(oi.qty) || 0);
                await apiPost("items", it);
              }
            }
          }
          await apiDelete("orders", id);
          cache.orders = cache.orders.filter((x) => x.id !== id);
          renderOrders(); renderItems(); renderDashboard();
        },
      }
    );
  }

  /* ---------------- Struk & QR ---------------- */
  function openReceipt(id) {
    const o = cache.orders.find((x) => x.id === id);
    if (!o) return;
    const m = lookups();

    $("#receiptBody").innerHTML = `
      <div class="d-flex justify-content-between"><span>ID Pesanan</span><strong>${esc(o.code)}</strong></div>
      <div class="d-flex justify-content-between"><span>Tanggal</span><strong>${formatDate(o.createdAt)}</strong></div>
      <hr class="my-2">
      <div class="d-flex justify-content-between"><span>ID Pelanggan</span><strong>${esc(orderCustomerCode(o, m))}</strong></div>
      <div class="d-flex justify-content-between"><span>Pelanggan</span><strong>${esc(orderCustomerName(o, m))}</strong></div>
      <div class="d-flex justify-content-between"><span>Plat</span><strong>${esc(o.plate)}</strong></div>
      <div class="d-flex justify-content-between"><span>Kendaraan</span><strong>${esc(o.carType)}</strong></div>
      <div class="d-flex justify-content-between"><span>ID Layanan</span><strong>${esc(orderServiceCode(o, m))}</strong></div>
      <div class="d-flex justify-content-between"><span>Layanan</span><strong>${esc(orderServiceName(o, m))}</strong></div>
      ${o.items && o.items.length ? `
      <hr class="my-2">
      <div class="mb-1">Barang Terpakai</div>
      ${o.items.map((it) => {
      const p = Number(it.price) || 0;
      const sub = p * (Number(it.qty) || 0);
      return `<div class="d-flex justify-content-between small text-muted"><span>${esc(it.name)} × ${it.qty}</span><span>${formatIDR(sub)}</span></div>`;
    }).join("")}` : ""}
      <hr class="my-2">
      <div class="d-flex justify-content-between"><span>Subtotal Barang</span><strong>${formatIDR(o.itemSubtotal || 0)}</strong></div>
      <div class="d-flex justify-content-between"><span>Biaya Service Mekanik</span><strong>${formatIDR(o.serviceFee || 0)}</strong></div>
      <div class="d-flex justify-content-between"><span>Total</span><strong>${formatIDR(o.price)}</strong></div>
      <div class="d-flex justify-content-between"><span>Status</span><strong>${STATUS[o.status].label}</strong></div>
    `;

    const qrBox = $("#qrBox");
    qrBox.innerHTML = "";
    const payload = JSON.stringify({
      app: "CarsotoCare", code: o.code, customerId: orderCustomerCode(o, m),
      customer: orderCustomerName(o, m), plate: o.plate,
      serviceId: orderServiceCode(o, m), service: orderServiceName(o, m),
      items: (o.items || []).map((it) => it.name + " x" + it.qty),
      price: o.price, status: o.status, date: o.createdAt,
    });
    try {
      new QRCode(qrBox, { text: payload, width: 150, height: 150, correctLevel: QRCode.CorrectLevel.M });
    } catch (err) {
      qrBox.innerHTML = '<div class="text-muted small">QR tidak dapat dimuat.</div>';
    }

    bootstrap.Modal.getOrCreateInstance($("#receiptModal")).show();
  }

  /* ---------------- Pelanggan ---------------- */
  function renderCustomers() {
    const q = ($("#customerSearch").value || "").toLowerCase();
    const orders = cache.orders;
    let customers = cache.customers;

    if (q) {
      customers = customers.filter((c) =>
        (c.code || "").toLowerCase().includes(q) ||
        (c.name || "").toLowerCase().includes(q) ||
        (c.phone || "").toLowerCase().includes(q) ||
        (c.plate || "").toLowerCase().includes(q) ||
        (c.email || "").toLowerCase().includes(q));
    }
    customers = [...customers].sort((a, b) => (a.name || "").localeCompare(b.name || ""));

    const tbody = $("#customersTableBody");
    $("#customersEmpty").classList.toggle("d-none", customers.length > 0);
    if (!customers.length) { tbody.innerHTML = ""; return; }

    tbody.innerHTML = customers.map((c) => {
      const count = orders.filter((o) => o.customerId === c.id).length;
      const off = !isActive(c);
      return `
        <tr${off ? ' class="row-inactive"' : ""}>
          <td data-label="ID Pelanggan" class="fw-semibold id-code">${esc(c.code)}</td>
          <td data-label="Nama" class="fw-semibold">${esc(c.name)}${off ? ' <span class="badge bg-secondary">Nonaktif</span>' : ""}</td>
          <td data-label="No. HP">${esc(c.phone || "-")}</td>
          <td data-label="Email" class="text-truncate">${esc(c.email || "-")}</td>
          <td data-label="Plat">${esc(c.plate || "-")}</td>
          <td data-label="Kendaraan">${esc(c.carType || "-")}</td>
          <td data-label="Pesanan"><span class="badge bg-secondary">${count}</span></td>
          <td data-label="Aksi" class="text-end text-nowrap">
            <button class="action-btn" title="Edit" data-action="edit" data-id="${c.id}"><i class="bi bi-pencil-square"></i></button>
            ${off
          ? `<button class="action-btn" title="Aktifkan" data-action="activate" data-id="${c.id}"><i class="bi bi-arrow-counterclockwise"></i></button>`
          : `<button class="action-btn danger" title="Hapus" data-action="delete" data-id="${c.id}"><i class="bi bi-trash3"></i></button>`}
          </td>
        </tr>`;
    }).join("");
  }

  function openCustomerForm(id) {
    const form = $("#customerForm");
    form.reset();
    $("#customerId").value = "";
    $("#customerModalTitle").textContent = "Tambah Pelanggan";
    $("#customerCodeView").value = "Dibuat otomatis saat disimpan";

    if (id) {
      const c = cache.customers.find((x) => x.id === id);
      if (c) {
        $("#customerModalTitle").textContent = "Edit Pelanggan";
        $("#customerId").value = c.id;
        $("#customerCodeView").value = c.code || "";
        $("#customerName").value = c.name || "";
        $("#customerPhone").value = c.phone || "";
        $("#customerEmail").value = c.email || "";
        $("#customerPlate").value = c.plate || "";
        $("#customerCarType").value = c.carType || "";
        $("#customerAddress").value = c.address || "";
        $("#customerNotes").value = c.notes || "";
      }
    }
    bootstrap.Modal.getOrCreateInstance($("#customerModal")).show();
  }

  function saveCustomer(e) {
    e.preventDefault();
    const id = $("#customerId").value;
    const name = $("#customerName").value.trim();
    if (!name) { alert("Nama pelanggan wajib diisi."); return; }
    const ph = normPhone($("#customerPhone").value);
    if (ph && cache.customers.some((c) => c.id !== id && normPhone(c.phone) === ph)) {
      alert("No. HP sudah terdaftar pada pelanggan lain. Gunakan data pelanggan yang sudah ada.");
      return;
    }
    const isEdit = !!id;
    askConfirm(
      isEdit ? "Simpan perubahan pada pelanggan ini?" : "Simpan pelanggan baru ini?",
      {
        title: "Simpan Pelanggan", yesText: "Ya, Simpan",
        onConfirm: () => persistCustomer(id)
      }
    );
  }

  async function persistCustomer(id) {
    const data = {
      name: $("#customerName").value.trim(),
      phone: $("#customerPhone").value.trim(),
      email: $("#customerEmail").value.trim(),
      plate: $("#customerPlate").value.trim(),
      carType: $("#customerCarType").value,
      address: $("#customerAddress").value.trim(),
      notes: $("#customerNotes").value.trim(),
    };
    if (id) {
      const idx = cache.customers.findIndex((x) => x.id === id);
      if (idx >= 0) {
        cache.customers[idx] = { ...cache.customers[idx], ...data };
        await apiPost("customers", cache.customers[idx]);
      }
    } else {
      const newCust = { ...data, id: uid("c"), code: nextCodeLocal("customer", cache.customers), active: true, createdAt: new Date().toISOString() };
      await apiPost("customers", newCust);
      cache.customers.push(newCust);
    }
    bootstrap.Modal.getOrCreateInstance($("#customerModal")).hide();
    renderCustomers();
    renderOrders();
    renderDashboard();
  }

  function deleteCustomer(id) {
    const c = cache.customers.find((x) => x.id === id);
    if (!c) return;
    if (cache.orders.some((o) => o.customerId === id)) {
      askConfirm(
        "Pelanggan \"" + (c.name || "") + "\" (" + c.code + ") sudah dipakai pada pesanan sehingga tidak dapat dihapus. Nonaktifkan agar tidak muncul di pesanan baru? Riwayat pesanan tetap utuh.",
        { title: "Nonaktifkan Pelanggan", yesText: "Ya, Nonaktifkan", onConfirm: () => setActive("customer", id, false) }
      );
      return;
    }
    askConfirm(
      "Hapus pelanggan \"" + (c.name || "") + "\"?",
      {
        title: "Hapus Pelanggan", yesText: "Ya, Hapus", yesClass: "btn-danger",
        onConfirm: async () => {
          await apiDelete("customers", id);
          cache.customers = cache.customers.filter((x) => x.id !== id);
          renderCustomers();
          renderDashboard();
        },
      }
    );
  }

  /* ---------------- Barang ---------------- */
  function renderItems() {
    const q = ($("#itemSearch").value || "").toLowerCase();
    let items = cache.items;
    if (q) items = items.filter((i) => (i.name || "").toLowerCase().includes(q) || (i.code || "").toLowerCase().includes(q));
    items = [...items].sort((a, b) => (a.name || "").localeCompare(b.name || ""));

    const tbody = $("#itemsTableBody");
    $("#itemsEmpty").classList.toggle("d-none", items.length > 0);
    if (!items.length) { tbody.innerHTML = ""; return; }

    tbody.innerHTML = items.map((i) => {
      const stock = Number(i.stock) || 0;
      const off = !isActive(i);
      const badge = off
        ? '<span class="badge bg-secondary">Nonaktif</span>'
        : stock <= 0
          ? '<span class="badge bg-danger">Habis</span>'
          : stock <= LOW_STOCK_THRESHOLD
            ? '<span class="badge stock-low">Menipis</span>'
            : '<span class="badge bg-success">Tersedia</span>';
      return `
        <tr${off ? ' class="row-inactive"' : ""}>
          <td data-label="ID Barang" class="fw-semibold id-code">${esc(i.code)}</td>
          <td data-label="Nama" class="fw-semibold">${esc(i.name)}</td>
          <td data-label="Kategori">${esc(i.category)}</td>
          <td data-label="Stok">${stock}</td>
          <td data-label="Harga Beli">${formatIDR(i.cost)}</td>
          <td data-label="Harga Jual">${formatIDR(i.price)}</td>
          <td data-label="Status">${badge}</td>
          <td data-label="Aksi" class="text-end text-nowrap">
            <button class="action-btn" title="Edit" data-action="edit" data-id="${i.id}"><i class="bi bi-pencil-square"></i></button>
            ${off
          ? `<button class="action-btn" title="Aktifkan" data-action="activate" data-id="${i.id}"><i class="bi bi-arrow-counterclockwise"></i></button>`
          : `<button class="action-btn danger" title="Hapus" data-action="delete" data-id="${i.id}"><i class="bi bi-trash3"></i></button>`}
          </td>
        </tr>`;
    }).join("");
  }

  function openItemForm(id) {
    const form = $("#itemForm");
    form.reset();
    $("#itemId").value = "";
    $("#itemModalTitle").textContent = "Tambah Barang";
    $("#itemCodeView").value = "Dibuat otomatis saat disimpan";

    if (id) {
      const i = cache.items.find((x) => x.id === id);
      if (i) {
        $("#itemModalTitle").textContent = "Edit Barang";
        $("#itemId").value = i.id;
        $("#itemCodeView").value = i.code || "";
        $("#itemName").value = i.name;
        $("#itemCategory").value = i.category;
        $("#itemStock").value = i.stock;
        $("#itemCost").value = i.cost;
        $("#itemPrice").value = i.price;
      }
    }
    bootstrap.Modal.getOrCreateInstance($("#itemModal")).show();
  }

  function saveItem(e) {
    e.preventDefault();
    const id = $("#itemId").value;
    const name = $("#itemName").value.trim();
    if (!name) { alert("Nama barang wajib diisi."); return; }
    const isEdit = !!id;
    askConfirm(
      isEdit ? "Simpan perubahan pada barang ini?" : "Simpan barang baru ini?",
      { title: "Simpan Barang", yesText: "Ya, Simpan", onConfirm: () => persistItem(id) }
    );
  }

  async function persistItem(id) {
    const data = {
      name: $("#itemName").value.trim(),
      category: $("#itemCategory").value,
      stock: Number($("#itemStock").value) || 0,
      cost: Number($("#itemCost").value) || 0,
      price: Number($("#itemPrice").value) || 0,
    };
    if (id) {
      const idx = cache.items.findIndex((x) => x.id === id);
      if (idx >= 0) {
        cache.items[idx] = { ...cache.items[idx], ...data };
        await apiPost("items", cache.items[idx]);
      }
    } else {
      const newItem = { ...data, id: uid("i"), code: nextCodeLocal("item", cache.items), active: true, createdAt: new Date().toISOString() };
      await apiPost("items", newItem);
      cache.items.push(newItem);
    }
    bootstrap.Modal.getOrCreateInstance($("#itemModal")).hide();
    renderItems(); renderDashboard();
  }

  function deleteItem(id) {
    const item = cache.items.find((x) => x.id === id);
    if (!item) return;
    if (cache.orders.some((o) => (o.items || []).some((oi) => oi.itemId === id))) {
      askConfirm(
        "Barang \"" + (item.name || "") + "\" (" + item.code + ") sudah dipakai pada pesanan sehingga tidak dapat dihapus. Nonaktifkan agar tidak muncul di pesanan baru? Riwayat pesanan tetap utuh.",
        { title: "Nonaktifkan Barang", yesText: "Ya, Nonaktifkan", onConfirm: () => setActive("item", id, false) }
      );
      return;
    }
    askConfirm("Hapus barang \"" + (item.name || "") + "\"?", {
      title: "Hapus Barang", yesText: "Ya, Hapus", yesClass: "btn-danger",
      onConfirm: async () => {
        await apiDelete("items", id);
        cache.items = cache.items.filter((x) => x.id !== id);
        renderItems(); renderDashboard();
      },
    });
  }

  /* ---------------- Layanan ---------------- */
  function renderServiceOptions(selectedId, legacyName) {
    const services = cache.services;
    const sel = $("#orderService");
    let options = `<option value=""${!selectedId && !legacyName ? " selected" : ""}>Tanpa Layanan</option>`;
    if (legacyName) options += `<option value="__legacy__" selected>${esc(legacyName)} (layanan lama)</option>`;
    options += services.filter((x) => isActive(x) || x.id === selectedId).map((x) =>
      `<option value="${x.id}"${x.id === selectedId ? " selected" : ""}>${esc(x.code || "")} · ${esc(x.name)} — ${formatIDR(x.price)}</option>`
    ).join("");
    sel.innerHTML = options;
  }

  function renderServices() {
    const q = ($("#serviceSearch").value || "").toLowerCase();
    let services = cache.services;
    if (q) services = services.filter((s) => (s.name || "").toLowerCase().includes(q) || (s.code || "").toLowerCase().includes(q));
    services = [...services].sort((a, b) => (a.name || "").localeCompare(b.name || ""));

    const tbody = $("#servicesTableBody");
    $("#servicesEmpty").classList.toggle("d-none", services.length > 0);
    if (!services.length) { tbody.innerHTML = ""; return; }

    tbody.innerHTML = services.map((s) => {
      const off = !isActive(s);
      return `
      <tr${off ? ' class="row-inactive"' : ""}>
        <td data-label="ID Layanan" class="fw-semibold id-code">${esc(s.code)}</td>
        <td data-label="Nama Layanan" class="fw-semibold">${esc(s.name)}${off ? ' <span class="badge bg-secondary">Nonaktif</span>' : ""}</td>
        <td data-label="Harga" class="text-end">${formatIDR(s.price)}</td>
        <td data-label="Aksi" class="text-end text-nowrap">
          <button class="action-btn" title="Edit" data-action="edit" data-id="${s.id}"><i class="bi bi-pencil-square"></i></button>
          ${off
          ? `<button class="action-btn" title="Aktifkan" data-action="activate" data-id="${s.id}"><i class="bi bi-arrow-counterclockwise"></i></button>`
          : `<button class="action-btn danger" title="Hapus" data-action="delete" data-id="${s.id}"><i class="bi bi-trash3"></i></button>`}
        </td>
      </tr>`;
    }).join("");
  }

  function openServiceForm(id) {
    const form = $("#serviceForm");
    form.reset();
    $("#serviceId").value = "";
    $("#serviceModalTitle").textContent = "Tambah Layanan";
    $("#serviceCodeView").value = "Dibuat otomatis saat disimpan";

    if (id) {
      const s = cache.services.find((x) => x.id === id);
      if (s) {
        $("#serviceModalTitle").textContent = "Edit Layanan";
        $("#serviceId").value = s.id;
        $("#serviceCodeView").value = s.code || "";
        $("#serviceName").value = s.name;
        $("#servicePrice").value = s.price;
      }
    }
    bootstrap.Modal.getOrCreateInstance($("#serviceModal")).show();
  }

  function saveService(e) {
    e.preventDefault();
    const id = $("#serviceId").value;
    const name = $("#serviceName").value.trim();
    const price = Number($("#servicePrice").value) || 0;
    if (!name) { alert("Nama layanan wajib diisi."); return; }
    const isEdit = !!id;
    askConfirm(
      isEdit ? "Simpan perubahan pada layanan ini?" : "Simpan layanan baru ini?",
      {
        title: "Simpan Layanan", yesText: "Ya, Simpan",
        onConfirm: () => persistService(id, name, price)
      }
    );
  }

  async function persistService(id, name, price) {
    if (id) {
      const idx = cache.services.findIndex((x) => x.id === id);
      if (idx >= 0) {
        cache.services[idx] = { ...cache.services[idx], name, price };
        await apiPost("services", cache.services[idx]);
      }
    } else {
      const newSvc = { id: uid("svc"), code: nextCodeLocal("service", cache.services), active: true, name, price, createdAt: new Date().toISOString() };
      await apiPost("services", newSvc);
      cache.services.push(newSvc);
    }
    bootstrap.Modal.getOrCreateInstance($("#serviceModal")).hide();
    renderServices();
    renderOrders();
  }

  function deleteService(id) {
    const svc = cache.services.find((x) => x.id === id);
    if (!svc) return;
    if (cache.orders.some((o) => o.serviceId === id)) {
      askConfirm(
        "Layanan \"" + (svc.name || "") + "\" (" + svc.code + ") sudah dipakai pada pesanan sehingga tidak dapat dihapus. Nonaktifkan agar tidak muncul di pesanan baru? Riwayat pesanan tetap utuh.",
        { title: "Nonaktifkan Layanan", yesText: "Ya, Nonaktifkan", onConfirm: () => setActive("service", id, false) }
      );
      return;
    }
    askConfirm("Hapus layanan \"" + (svc.name || "") + "\"?", {
      title: "Hapus Layanan", yesText: "Ya, Hapus", yesClass: "btn-danger",
      onConfirm: async () => {
        await apiDelete("services", id);
        cache.services = cache.services.filter((x) => x.id !== id);
        renderServices();
      },
    });
  }

  async function setActive(kind, id, value) {
    const map = {
      customer: cache.customers,
      item: cache.items,
      service: cache.services,
    }[kind];
    if (!map) return;
    const rec = map.find((x) => x.id === id);
    if (!rec) return;
    rec.active = value;
    await apiPost(kind === "customer" ? "customers" : kind === "item" ? "items" : "services", rec);
    if (kind === "customer") renderCustomers();
    if (kind === "item") renderItems();
    if (kind === "service") renderServices();
    renderDashboard();
  }

  /* ---------------- Laporan ---------------- */
  function reportFiltered() {
    let orders = cache.orders;
    const from = $("#reportFrom").value;
    const to = $("#reportTo").value;
    if (from) orders = orders.filter((o) => (o.createdAt || "").slice(0, 10) >= from);
    if (to) orders = orders.filter((o) => (o.createdAt || "").slice(0, 10) <= to);
    return orders;
  }

  function renderReports() {
    const orders = reportFiltered().sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    const m = lookups();
    const revenue = calcRevenue(orders);

    const byService = {};
    orders.forEach((o) => { const k = o.serviceId || orderServiceName(o, m); byService[k] = (byService[k] || 0) + 1; });

    $("#reportSummary").innerHTML = `
      <div class="col-12 col-md-4">
        <div class="stat-card bg-gold">
          <div class="icon mb-3"><i class="bi bi-receipt"></i></div>
          <div class="value">${orders.length}</div>
          <div class="label">Total Pesanan</div>
        </div>
      </div>
      <div class="col-12 col-md-4">
        <div class="stat-card bg-gold-deep">
          <div class="icon mb-3"><i class="bi bi-cash-stack"></i></div>
          <div class="value">${formatIDR(revenue)}</div>
          <div class="label">Pendapatan (Selesai)</div>
        </div>
      </div>
      <div class="col-12 col-md-4">
        <div class="stat-card bg-ink">
          <div class="icon mb-3"><i class="bi bi-tags"></i></div>
          <div class="value">${Object.keys(byService).length}</div>
          <div class="label">Jenis Layanan</div>
        </div>
      </div>`;

    const tbody = $("#reportTableBody");
    if (!orders.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4">Tidak ada data pada rentang tanggal ini.</td></tr>';
      return;
    }
    tbody.innerHTML = orders.map((o) => `
      <tr>
        <td data-label="ID Pesanan" class="fw-semibold id-code">${esc(o.code)}</td>
        <td data-label="ID Pelanggan" class="id-code">${esc(orderCustomerCode(o, m))}</td>
        <td data-label="Pelanggan">${esc(orderCustomerName(o, m))}</td>
        <td data-label="ID Layanan" class="id-code">${esc(orderServiceCode(o, m))}</td>
        <td data-label="Layanan">${esc(orderServiceName(o, m))}</td>
        <td data-label="Status"><span class="status-badge ${STATUS[o.status].cls}">${STATUS[o.status].label}</span></td>
        <td data-label="Tanggal">${formatDate(o.createdAt)}</td>
        <td data-label="Harga" class="text-end">${formatIDR(o.price)}</td>
      </tr>`).join("");
  }

  function exportPDF() {
    const orders = reportFiltered().sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    const m = lookups();
    const revenue = calcRevenue(orders);

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

    doc.setFontSize(16);
    doc.setTextColor(169, 128, 32);
    doc.text("CarsotoCare", 14, 20);
    doc.setFontSize(11);
    doc.setTextColor(30);
    doc.text("Laporan Pesanan", 14, 28);
    doc.setFontSize(9);
    doc.setTextColor(100);
    const range = ($("#reportFrom").value ? "Dari " + formatDate($("#reportFrom").value) : "Semua tanggal") +
      ($("#reportTo").value ? " s/d " + formatDate($("#reportTo").value) : "");
    doc.text("Periode: " + range, 14, 34);
    doc.text("Dibuat: " + new Date().toLocaleString("id-ID"), 14, 39);

    doc.autoTable({
      startY: 44,
      head: [["ID Pesanan", "ID Pelanggan", "Pelanggan", "ID Layanan", "Layanan", "Status", "Tanggal", "Harga"]],
      body: orders.map((o) => [
        o.code, orderCustomerCode(o, m), orderCustomerName(o, m), orderServiceCode(o, m), orderServiceName(o, m),
        STATUS[o.status].label, formatDate(o.createdAt), formatIDR(o.price),
      ]),
      styles: { fontSize: 8.5 },
      headStyles: { fillColor: [169, 128, 32] },
    });

    let y = doc.lastAutoTable.finalY + 8;
    doc.setFontSize(10);
    doc.setTextColor(30);
    doc.text("Total Pesanan: " + orders.length, 14, y);
    doc.text("Total Pendapatan (Selesai): " + formatIDR(revenue), 14, y + 6);

    doc.save("laporan-carsotocare.pdf");
  }

  function printReceipt() { window.print(); }

  /* ---------------- Event Binding ---------------- */
  function bindEvents() {
    $("#loginForm").addEventListener("submit", handleLogin);
    $$("[data-toggle-pass]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const input = $("#" + btn.dataset.togglePass);
        input.type = input.type === "password" ? "text" : "password";
      });
    });

    $("#logoutBtn").addEventListener("click", handleLogout);
    $("#confirmYes").addEventListener("click", runConfirm);

    $$("[data-page]").forEach((el) => {
      el.addEventListener("click", () => navigate(el.dataset.page));
    });

    $("#sidebarToggle").addEventListener("click", openSidebar);
    $("#sidebarClose").addEventListener("click", closeSidebar);
    $("#sidebarBackdrop").addEventListener("click", closeSidebar);
    window.addEventListener("resize", () => {
      if (window.innerWidth >= 992) closeSidebar();
    });

    $("#btnAddOrder").addEventListener("click", () => openOrderForm());
    $("#btnAddOrderItem").addEventListener("click", () => {
      $("#orderItemsList").insertAdjacentHTML("beforeend", orderItemRowHTML(cache.items, {}));
    });
    $("#orderItemsList").addEventListener("click", (e) => {
      const btn = e.target.closest(".order-item-remove");
      if (!btn) return;
      btn.closest(".order-item-row").remove();
      if (!$("#orderItemsList").children.length) {
        $("#orderItemsList").innerHTML = orderItemRowHTML(cache.items, {});
      }
      recalculateOrderPrice();
    });
    $("#orderForm").addEventListener("submit", saveOrder);
    $("#orderSearch").addEventListener("input", renderOrders);
    $("#orderStatusTabs").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-status]");
      if (!btn) return;
      orderTabStatus = btn.dataset.status;
      renderOrders();
    });
    $("#orderServiceFee").addEventListener("input", recalculateOrderPrice);
    $("#orderService").addEventListener("change", (e) => {
      const svc = cache.services.find((s) => s.id === e.target.value);
      $("#orderServiceFee").value = svc ? (Number(svc.price) || 0) : 0;
      recalculateOrderPrice();
    });
    $("#orderItemsList").addEventListener("input", (e) => {
      if (e.target.matches(".order-item-select, .order-item-qty")) recalculateOrderPrice();
    });
    $("#orderCustomerSelect").addEventListener("change", (e) => {
      if (e.target.value) fillOrderFormFromCustomer(e.target.value);
      updateOrderCustomerInfo();
    });
    $("#ordersTableBody").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const { action, id } = btn.dataset;
      if (action === "edit") openOrderForm(id);
      else if (action === "receipt") openReceipt(id);
      else if (action === "next") advanceOrder(id);
      else if (action === "delete") deleteOrder(id);
    });

    $("#btnAddCustomer").addEventListener("click", () => openCustomerForm());
    $("#customerForm").addEventListener("submit", saveCustomer);
    $("#customerSearch").addEventListener("input", renderCustomers);
    $("#customersTableBody").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const { action, id } = btn.dataset;
      if (action === "edit") openCustomerForm(id);
      else if (action === "delete") deleteCustomer(id);
      else if (action === "activate") setActive("customer", id, true);
    });

    $("#btnAddItem").addEventListener("click", () => openItemForm());
    $("#itemForm").addEventListener("submit", saveItem);
    $("#itemSearch").addEventListener("input", renderItems);
    $("#itemsTableBody").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const { action, id } = btn.dataset;
      if (action === "edit") openItemForm(id);
      else if (action === "delete") deleteItem(id);
      else if (action === "activate") setActive("item", id, true);
    });

    $("#btnAddService").addEventListener("click", () => openServiceForm());
    $("#serviceForm").addEventListener("submit", saveService);
    $("#serviceSearch").addEventListener("input", renderServices);
    $("#servicesTableBody").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const { action, id } = btn.dataset;
      if (action === "edit") openServiceForm(id);
      else if (action === "delete") deleteService(id);
      else if (action === "activate") setActive("service", id, true);
    });

    $("#btnApplyReport").addEventListener("click", renderReports);
    $("#btnResetReport").addEventListener("click", () => {
      $("#reportFrom").value = "";
      $("#reportTo").value = "";
      renderReports();
    });
    $("#btnExportPDF").addEventListener("click", exportPDF);

    $("#btnPrintReceipt").addEventListener("click", printReceipt);
  }

  /* ---------------- Init ---------------- */
  document.addEventListener("DOMContentLoaded", () => {
    bindEvents();
    initAuth();
  });
})();