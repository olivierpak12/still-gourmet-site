/* Still Gourmet — admin dashboard (Convex). */
(() => {
  const config = window.STILL_GOURMET_CONFIG || {};
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const rwf = (n) => `RWF ${Number(n).toLocaleString("en-US")}`;
  const errorText = (err) => (err && typeof err.data === "string" && err.data) || err?.message || "Something went wrong.";

  const STATUSES = [
    ["new", "New"],
    ["confirmed", "Confirmed"],
    ["preparing", "Preparing"],
    ["out_for_delivery", "Out for delivery"],
    ["delivered", "Delivered"],
    ["cancelled", "Cancelled"],
  ];
  const STATUS_LABEL = Object.fromEntries(STATUSES);
  const NEXT = { new: "confirmed", confirmed: "preparing", preparing: "out_for_delivery", out_for_delivery: "delivered" };

  const client = new window.convex.ConvexClient(config.convexUrl);
  let sessionToken = localStorage.getItem("sg-admin-session") || "";
  let unsubs = [];

  /* ---------------- Toast ---------------- */
  const toast = $("#toast");
  let toastTimer;
  const showToast = (msg) => {
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2400);
  };
  const run = async (fn, args, okMsg) => {
    try {
      await client.mutation(fn, { sessionToken, ...args });
      if (okMsg) showToast(okMsg);
      return true;
    } catch (err) {
      showToast(errorText(err));
      return false;
    }
  };

  /* ---------------- Login ---------------- */
  const loginForm = $("#login-form");
  const loginError = loginForm.querySelector(".form-error");
  const showLoginError = (msg) => {
    loginError.textContent = msg;
    loginError.hidden = !msg;
  };
  const enterDashboard = () => {
    $("#login").hidden = true;
    $("#dash").hidden = false;
    start();
  };
  const signOut = (msg) => {
    localStorage.removeItem("sg-admin-session");
    sessionToken = "";
    unsubs.forEach((u) => u());
    unsubs = [];
    if (ordersUnsub) { ordersUnsub(); ordersUnsub = null; }
    $("#dash").hidden = true;
    $("#login").hidden = false;
    showLoginError(msg || "");
  };

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    showLoginError("");
    const btn = loginForm.querySelector("button[type=submit]");
    btn.disabled = true;
    btn.textContent = "Signing in…";
    try {
      const res = await client.mutation("auth:login", {
        username: loginForm.elements.username.value,
        password: loginForm.elements.password.value,
      });
      if (!res.ok) return showLoginError(res.error);
      sessionToken = res.token;
      localStorage.setItem("sg-admin-session", sessionToken);
      loginForm.elements.password.value = "";
      enterDashboard();
    } catch (err) {
      showLoginError(errorText(err));
    } finally {
      btn.disabled = false;
      btn.textContent = "Sign in";
    }
  });

  $("#logout").addEventListener("click", async () => {
    try { await client.mutation("auth:logout", { sessionToken }); } catch {}
    signOut();
  });

  // Reuse a saved session if it is still valid.
  if (sessionToken) {
    client.query("auth:check", { sessionToken }).then(enterDashboard, () => signOut());
  }

  /* ---------------- Tabs ---------------- */
  document.querySelectorAll("[data-tab]").forEach((tab) =>
    tab.addEventListener("click", () => {
      document.querySelectorAll("[data-tab]").forEach((t) => t.setAttribute("aria-selected", String(t === tab)));
      document.querySelectorAll("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== tab.dataset.tab));
    }),
  );

  /* ---------------- Orders ---------------- */
  let statusFilter = "new";
  let orders = [];
  let counts = {};
  let knownNewIds = null;

  const timeAgo = (ms) => {
    const s = Math.round((Date.now() - ms) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    return new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  };
  const waNumber = (phone) => {
    const d = phone.replace(/\D/g, "");
    if (d.startsWith("250")) return d;
    if (d.startsWith("0")) return "250" + d.slice(1);
    return d;
  };

  const renderFilters = () => {
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const chips = [["all", "All", total], ...STATUSES.map(([k, l]) => [k, l, counts[k] || 0])];
    $("#status-filters").innerHTML = chips
      .map(([k, l, n]) => `<button class="chip${statusFilter === k ? " active" : ""}" data-filter="${k}">${l} <span>${n}</span></button>`)
      .join("");
    const newCount = counts.new || 0;
    const badge = $("#badge-new");
    badge.textContent = newCount;
    badge.hidden = newCount === 0;
    document.title = newCount ? `(${newCount}) New orders · Still Gourmet` : "Admin · Still Gourmet";
  };
  $("#status-filters").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-filter]");
    if (!chip) return;
    statusFilter = chip.dataset.filter;
    renderFilters();
    subscribeOrders();
  });

  const renderOrders = () => {
    const box = $("#orders");
    if (!orders.length) {
      box.innerHTML = `<p class="empty">No ${statusFilter === "all" ? "" : STATUS_LABEL[statusFilter].toLowerCase() + " "}orders.</p>`;
      return;
    }
    box.innerHTML = orders
      .map((o) => {
        const fee = o.deliveryFee;
        const next = NEXT[o.status];
        return `
      <article class="order-card status-${o.status}" data-id="${o._id}">
        <header>
          <div><strong class="order-no">${esc(o.orderNumber)}</strong><span class="muted" data-time="${o._creationTime}">${timeAgo(o._creationTime)}</span></div>
          <span class="pill pill-${o.status}">${STATUS_LABEL[o.status]}</span>
        </header>
        <div class="order-body">
          <div class="order-customer">
            <strong>${esc(o.customerName)}</strong>
            <a href="tel:${esc(o.phone.replace(/\s/g, ""))}">${esc(o.phone)}</a>
            <a href="https://wa.me/${waNumber(o.phone)}?text=${encodeURIComponent(`Hello ${o.customerName}, this is Still Gourmet about your order ${o.orderNumber}.`)}" target="_blank" rel="noopener">WhatsApp customer ↗</a>
            <span>${esc(o.address)}, <b>${esc(o.sector)}</b></span>
            ${o.notes ? `<span class="note">“${esc(o.notes)}”</span>` : ""}
          </div>
          <ul class="order-items">
            ${o.items.map((i) => `<li><span>${i.quantity} × ${esc(i.name)}</span><span>${rwf(i.price * i.quantity)}</span></li>`).join("")}
            <li class="sub"><span>Subtotal</span><span>${rwf(o.subtotal)}</span></li>
            <li class="fee"><span>Delivery</span>
              <span class="fee-edit"><input type="number" min="0" step="100" value="${fee ?? ""}" placeholder="Fee" data-fee aria-label="Delivery fee"><button class="mini" data-save-fee>Save</button></span>
            </li>
            <li class="total"><span>Total</span><span>${fee != null ? rwf(o.subtotal + fee) : "—"}</span></li>
          </ul>
        </div>
        <footer>
          ${next ? `<button class="btn btn-green btn-sm" data-status="${next}">Mark ${STATUS_LABEL[next].toLowerCase()}</button>` : ""}
          ${o.status !== "cancelled" && o.status !== "delivered" ? `<button class="btn btn-sm btn-danger" data-status="cancelled">Cancel</button>` : ""}
          <select data-status-select aria-label="Change status">
            ${STATUSES.map(([k, l]) => `<option value="${k}"${k === o.status ? " selected" : ""}>${l}</option>`).join("")}
          </select>
        </footer>
      </article>`;
      })
      .join("");
  };

  $("#orders").addEventListener("click", (e) => {
    const card = e.target.closest(".order-card");
    if (!card) return;
    const id = card.dataset.id;
    const statusBtn = e.target.closest("[data-status]");
    if (statusBtn) {
      if (statusBtn.dataset.status === "cancelled" && !confirm("Cancel this order?")) return;
      run("orders:updateStatus", { id, status: statusBtn.dataset.status }, `Order marked ${STATUS_LABEL[statusBtn.dataset.status].toLowerCase()}`);
    }
    if (e.target.closest("[data-save-fee]")) {
      const val = card.querySelector("[data-fee]").value;
      if (val === "") return showToast("Enter a delivery fee first");
      run("orders:setDeliveryFee", { id, deliveryFee: Number(val) }, "Delivery fee saved");
    }
  });
  $("#orders").addEventListener("change", (e) => {
    const sel = e.target.closest("[data-status-select]");
    if (sel) run("orders:updateStatus", { id: sel.closest(".order-card").dataset.id, status: sel.value }, "Status updated");
  });

  // Gentle two-note chime for new orders.
  const chime = () => {
    if (!$("#sound").checked) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [660, 880].forEach((f, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = f;
        o.connect(g).connect(ctx.destination);
        const t = ctx.currentTime + i * 0.18;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        o.start(t);
        o.stop(t + 0.4);
      });
    } catch {}
  };

  let ordersUnsub = null;
  const subscribeOrders = () => {
    if (ordersUnsub) ordersUnsub();
    $("#orders").innerHTML = `<p class="empty">Loading…</p>`;
    const args = statusFilter === "all" ? { sessionToken } : { sessionToken, status: statusFilter };
    ordersUnsub = client.onUpdate("orders:adminList", args, (list) => {
      orders = list;
      renderOrders();
    }, (err) => showToast(errorText(err)));
  };

  /* ---------------- Menu ---------------- */
  let menu = [];
  let editing = null; // dish id, or "new"
  const tpl = $("#dish-form-tpl");

  const renderMenu = () => {
    const box = $("#menu-admin");
    const rows = menu.map((d) =>
      editing === d._id
        ? `<div class="dish-row editing" data-id="${d._id}"></div>`
        : `
      <div class="dish-row${d.available ? "" : " off"}" data-id="${d._id}">
        ${d.image ? `<img src="${esc(d.image)}" alt="" style="object-position:${esc(d.imagePosition || "50% 50%")}">` : `<div class="dish-placeholder" aria-hidden="true"><span>${esc(d.name.charAt(0).toUpperCase())}</span></div>`}
        <div class="dish-row-info">
          <strong>${esc(d.name)} ${d.tag ? `<span class="pill">${esc(d.tag)}</span>` : ""}</strong>
          <span class="muted">${esc(d.description)}</span>
        </div>
        <span class="dish-row-price">${rwf(d.price)}</span>
        <label class="switch" title="Available to order"><input type="checkbox" data-avail ${d.available ? "checked" : ""}><span></span>${d.available ? "Available" : "Sold out"}</label>
        <button class="btn btn-ghost btn-sm" data-edit>Edit</button>
      </div>`,
    );
    if (editing === "new") rows.push(`<div class="dish-row editing" data-id="new"></div>`);
    box.innerHTML = rows.join("") || `<p class="empty">No dishes yet. Click “Add dish”.</p>`;

    const slot = box.querySelector(".editing");
    if (slot) {
      const form = tpl.content.firstElementChild.cloneNode(true);
      const d = menu.find((x) => x._id === editing) || { available: true, image: "", price: 12000, sortOrder: menu.length + 1 };
      for (const k of ["name", "price", "tag", "sortOrder", "description", "image", "imagePosition"]) form.elements[k].value = d[k] ?? "";
      form.elements.available.checked = d.available;
      if (editing === "new") form.querySelector("[data-delete]").remove();
      slot.appendChild(form);
      form.elements.name.focus();
    }
  };

  $("#menu-admin").addEventListener("click", async (e) => {
    const row = e.target.closest(".dish-row");
    if (!row) return;
    if (e.target.closest("[data-edit]")) { editing = row.dataset.id; renderMenu(); }
    if (e.target.closest("[data-cancel]")) { editing = null; renderMenu(); }
    if (e.target.closest("[data-delete]")) {
      const d = menu.find((x) => x._id === row.dataset.id);
      if (confirm(`Delete “${d.name}” from the menu? Past orders are kept.`)) {
        if (await run("menu:remove", { id: d._id }, "Dish deleted")) { editing = null; renderMenu(); }
      }
    }
  });
  $("#menu-admin").addEventListener("change", (e) => {
    const box = e.target.closest("[data-avail]");
    if (box) {
      const id = box.closest(".dish-row").dataset.id;
      run("menu:setAvailable", { id, available: box.checked }, box.checked ? "Dish is available" : "Dish marked sold out");
    }
  });
  $("#menu-admin").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target;
    const f = form.elements;
    const err = form.querySelector(".form-error");
    err.hidden = true;
    const args = {
      name: f.name.value,
      description: f.description.value,
      price: Number(f.price.value),
      tag: f.tag.value || undefined,
      image: f.image.value || undefined,
      imagePosition: f.imagePosition.value || undefined,
      available: f.available.checked,
      sortOrder: f.sortOrder.value === "" ? undefined : Number(f.sortOrder.value),
    };
    if (editing !== "new") args.id = editing;
    try {
      await client.mutation("menu:save", { sessionToken, ...args });
      editing = null;
      renderMenu();
      showToast("Menu saved");
    } catch (e2) {
      err.textContent = errorText(e2);
      err.hidden = false;
    }
  });
  $("#add-dish").addEventListener("click", () => { editing = "new"; renderMenu(); });

  /* ---------------- Messages ---------------- */
  const renderMessages = (list) => {
    const unread = list.filter((m) => !m.handled).length;
    const badge = $("#badge-msg");
    badge.textContent = unread;
    badge.hidden = unread === 0;
    $("#messages").innerHTML = list.length
      ? list
          .map(
            (m) => `
      <article class="msg${m.handled ? " handled" : ""}" data-id="${m._id}">
        <header><strong>${esc(m.name)}</strong><span class="muted">${esc(m.contact)} · ${timeAgo(m._creationTime)}</span></header>
        <p>${esc(m.message).replace(/\n/g, "<br>")}</p>
        <label class="check"><input type="checkbox" data-handled ${m.handled ? "checked" : ""}> Handled</label>
      </article>`,
          )
          .join("")
      : `<p class="empty">No messages yet.</p>`;
  };
  $("#messages").addEventListener("change", (e) => {
    const box = e.target.closest("[data-handled]");
    if (box) run("contact:setHandled", { id: box.closest(".msg").dataset.id, handled: box.checked });
  });

  /* ---------------- Subscribers ---------------- */
  let subs = [];
  const renderSubs = () => {
    $("#sub-count").textContent = `(${subs.length})`;
    $("#subs").innerHTML = subs.length
      ? subs.map((s) => `<li><span>${esc(s.email)}</span><span class="muted">${new Date(s._creationTime).toLocaleDateString("en-GB")}</span></li>`).join("")
      : `<li class="empty">No subscribers yet.</li>`;
  };
  $("#copy-emails").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(subs.map((s) => s.email).join(", "));
      showToast(`Copied ${subs.length} emails`);
    } catch {
      showToast("Could not copy — use Download CSV instead");
    }
  });
  $("#download-csv").addEventListener("click", () => {
    const csv = "email,subscribed\n" + subs.map((s) => `${s.email},${new Date(s._creationTime).toISOString()}`).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "still-gourmet-subscribers.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  });

  /* ---------------- Start live subscriptions ---------------- */
  function start() {
    unsubs.forEach((u) => u());
    knownNewIds = null;
    unsubs = [
      client.onUpdate("orders:adminCounts", { sessionToken }, (c) => {
        counts = c;
        renderFilters();
      }, (err) => signOut(errorText(err))),
      // Watch "new" orders separately so the chime works whatever filter is shown.
      client.onUpdate("orders:adminList", { sessionToken, status: "new" }, (list) => {
        const ids = new Set(list.map((o) => o._id));
        if (knownNewIds && [...ids].some((id) => !knownNewIds.has(id))) {
          chime();
          showToast("New order received!");
        }
        knownNewIds = ids;
      }),
      client.onUpdate("menu:list", {}, (list) => {
        menu = list;
        if (!editing) renderMenu();
      }),
      client.onUpdate("contact:adminMessages", { sessionToken }, renderMessages),
      client.onUpdate("contact:adminSubscribers", { sessionToken }, (list) => {
        subs = list;
        renderSubs();
      }),
    ];
    renderFilters();
    subscribeOrders();
    clearInterval(start.timer);
    start.timer = setInterval(() => {
      document.querySelectorAll("[data-time]").forEach((el) => (el.textContent = timeAgo(Number(el.dataset.time))));
    }, 30000);
  }
})();
