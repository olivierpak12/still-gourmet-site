/* Still Gourmet — live menu, online ordering, contact & newsletter (Convex). */
(() => {
  const config = window.STILL_GOURMET_CONFIG || {};
  const WA_NUMBER = config.whatsappNumber || "250737654321";
  const $ = (sel, root = document) => root.querySelector(sel);

  const orderForm = $("#order-form");
  const offlineBox = $("[data-order-offline]");

  const goOffline = () => {
    orderForm.hidden = true;
    offlineBox.hidden = false;
  };

  if (!window.convex || !config.convexUrl) {
    goOffline();
    return;
  }

  const client = new window.convex.ConvexClient(config.convexUrl);

  const rwf = (n) => `RWF ${Number(n).toLocaleString("en-US")}`;
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  // Photo of the dish, or a designed placeholder (initial + name) when there is no photo yet.
  const initial = (name) => esc(String(name).trim().charAt(0).toUpperCase());
  const dishImage = (d, { large = false } = {}) =>
    d.image
      ? `<img src="${esc(d.image)}" ${large ? 'loading="lazy" ' : ""}alt="${large ? esc(d.name) : ""}" style="object-position:${esc(d.imagePosition || "50% 50%")}">`
      : `<div class="dish-placeholder${large ? " is-large" : ""}" ${large ? `role="img" aria-label="${esc(d.name)}"` : 'aria-hidden="true"'}><span>${initial(d.name)}</span>${large ? `<small>${esc(d.name)}</small>` : ""}</div>`;
  const errorText = (err) =>
    (err && typeof err.data === "string" && err.data) ||
    "Something went wrong. Please try again, or order on WhatsApp.";

  /* ---------------- Cart (kept in this browser) ---------------- */
  let menu = [];
  let cart = {};
  try { cart = JSON.parse(localStorage.getItem("sg-cart") || "{}"); } catch { cart = {}; }
  const saveCart = () => localStorage.setItem("sg-cart", JSON.stringify(cart));

  const setQty = (id, qty) => {
    qty = Math.max(0, Math.min(20, qty));
    if (qty === 0) delete cart[id];
    else cart[id] = qty;
    saveCart();
    renderDishList();
    renderSummary();
    renderCartCount();
  };

  const renderCartCount = () => {
    const total = Object.values(cart).reduce((a, b) => a + b, 0);
    document.querySelectorAll("[data-cart-count]").forEach((el) => {
      el.textContent = total;
      el.hidden = total === 0;
    });
  };

  /* ---------------- Menu cards (top of page) ---------------- */
  const menuGrid = $("#menu-grid");
  const renderMenuCards = () => {
    if (!menu.length) return;
    menuGrid.innerHTML = menu
      .map(
        (d) => `
      <article class="menu-card${d.available ? "" : " is-soldout"}">
        <div class="menu-img">
          ${dishImage(d, { large: true })}
          ${d.available ? (d.tag ? `<span class="tag">${esc(d.tag)}</span>` : "") : `<span class="tag tag-muted">Sold out today</span>`}
        </div>
        <div class="menu-body">
          <div class="menu-title"><h3>${esc(d.name)}</h3><span class="price">${rwf(d.price)}</span></div>
          <p>${esc(d.description)}</p>
          ${
            d.available
              ? `<button class="btn btn-green btn-sm" type="button" data-add="${d._id}">Add to order</button>`
              : `<span class="muted">Back soon</span>`
          }
        </div>
      </article>`,
      )
      .join("");
  };

  menuGrid.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-add]");
    if (!btn) return;
    const id = btn.dataset.add;
    setQty(id, (cart[id] || 0) + 1);
    btn.textContent = `Added ✓ (${cart[id]})`;
    btn.classList.add("is-added");
    clearTimeout(btn._t);
    btn._t = setTimeout(() => {
      btn.textContent = "Add to order";
      btn.classList.remove("is-added");
    }, 1600);
    showToast(`Added to your order · <a href="#order">View order</a>`);
  });

  /* ---------------- Order form ---------------- */
  const dishList = $("#dish-list");
  const renderDishList = () => {
    if (!menu.length) {
      dishList.innerHTML = `<li class="dish-loading">The menu is being updated — please check back soon.</li>`;
      return;
    }
    dishList.innerHTML = menu
      .map((d) => {
        const qty = cart[d._id] || 0;
        return `
        <li class="dish${qty ? " is-selected" : ""}${d.available ? "" : " is-soldout"}">
          ${dishImage(d)}
          <div class="dish-info"><strong>${esc(d.name)}</strong><span>${d.available ? rwf(d.price) : "Sold out today"}</span></div>
          ${
            d.available
              ? `<div class="stepper" role="group" aria-label="Quantity of ${esc(d.name)}">
                  <button type="button" data-step="-1" data-id="${d._id}" aria-label="Remove one" ${qty ? "" : "disabled"}>−</button>
                  <output aria-live="polite">${qty}</output>
                  <button type="button" data-step="1" data-id="${d._id}" aria-label="Add one">+</button>
                </div>`
              : ""
          }
        </li>`;
      })
      .join("");
  };
  dishList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-step]");
    if (!btn) return;
    setQty(btn.dataset.id, (cart[btn.dataset.id] || 0) + Number(btn.dataset.step));
  });

  const selectedItems = () =>
    menu.filter((d) => d.available && cart[d._id]).map((d) => ({ dish: d, quantity: cart[d._id] }));

  const renderSummary = () => {
    const lines = selectedItems();
    $("#order-lines").innerHTML = lines.length
      ? lines.map(({ dish, quantity }) => `<li><span>${quantity} × ${esc(dish.name)}</span><span>${rwf(dish.price * quantity)}</span></li>`).join("")
      : `<li class="muted">No dishes selected yet.</li>`;
    $("#order-subtotal").textContent = rwf(lines.reduce((s, { dish, quantity }) => s + dish.price * quantity, 0));
  };

  // Remember the customer's details for next time.
  const remembered = ["customerName", "phone", "sector", "address"];
  try {
    const saved = JSON.parse(localStorage.getItem("sg-customer") || "{}");
    remembered.forEach((k) => saved[k] && (orderForm.elements[k].value = saved[k]));
  } catch {}

  const orderError = $("#order-error");
  const showError = (box, msg) => {
    box.textContent = msg;
    box.hidden = !msg;
  };

  orderForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    showError(orderError, "");
    const f = orderForm.elements;
    const items = selectedItems();
    if (!items.length) return showError(orderError, "Please add at least one dish.");
    for (const k of ["customerName", "phone", "sector", "address"]) {
      if (!f[k].value.trim()) {
        f[k].focus();
        return showError(orderError, `Please fill in “${f[k].closest(".field").querySelector("span").textContent}”.`);
      }
    }

    const submit = $("#order-submit");
    submit.disabled = true;
    submit.textContent = "Placing order…";
    try {
      const result = await client.mutation("orders:create", {
        customerName: f.customerName.value,
        phone: f.phone.value,
        sector: f.sector.value,
        address: f.address.value,
        notes: f.notes.value || undefined,
        items: items.map(({ dish, quantity }) => ({ menuItemId: dish._id, quantity })),
      });
      localStorage.setItem("sg-customer", JSON.stringify(Object.fromEntries(remembered.map((k) => [k, f[k].value]))));
      cart = {};
      saveCart();
      renderCartCount();
      showSuccess(result, f);
    } catch (err) {
      showError(orderError, errorText(err));
    } finally {
      submit.disabled = false;
      submit.textContent = "Place order";
    }
  });

  const success = $("#order-success");
  const showSuccess = (result, f) => {
    const lines = result.items.map((i) => `${i.quantity} × ${i.name}`).join(", ");
    $("#success-number").textContent = result.orderNumber;
    $("#success-summary").textContent = `${lines} — ${rwf(result.subtotal)} + delivery`;
    const msg = [
      `Hello Still Gourmet! I just placed order ${result.orderNumber} on your website.`,
      "",
      ...result.items.map((i) => `• ${i.quantity} × ${i.name} — ${rwf(i.price * i.quantity)}`),
      `Subtotal: ${rwf(result.subtotal)}`,
      "",
      `Name: ${f.customerName.value.trim()}`,
      `Phone: ${f.phone.value.trim()}`,
      `Delivery: ${f.address.value.trim()}, ${f.sector.value.trim()}`,
      f.notes.value.trim() ? `Notes: ${f.notes.value.trim()}` : "",
    ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
    $("#success-whatsapp").href = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(msg)}`;
    f.notes.value = "";
    orderForm.hidden = true;
    success.hidden = false;
    success.scrollIntoView({ behavior: "smooth", block: "center" });
    success.focus({ preventScroll: true });
  };

  $("#order-again").addEventListener("click", () => {
    success.hidden = true;
    orderForm.hidden = false;
    renderDishList();
    renderSummary();
    $("#order").scrollIntoView({ behavior: "smooth" });
  });

  /* ---------------- Live menu subscription ---------------- */
  let loaded = false;
  const offlineTimer = setTimeout(() => { if (!loaded) goOffline(); }, 8000);
  client.onUpdate(
    "menu:list",
    {},
    (items) => {
      loaded = true;
      clearTimeout(offlineTimer);
      offlineBox.hidden = true;
      if (success.hidden) orderForm.hidden = false;
      menu = items;
      // Drop cart entries for dishes that no longer exist.
      for (const id of Object.keys(cart)) if (!menu.some((d) => d._id === id)) delete cart[id];
      saveCart();
      renderMenuCards();
      renderDishList();
      renderSummary();
      renderCartCount();
    },
    () => goOffline(),
  );

  /* ---------------- Contact & newsletter ---------------- */
  const wireForm = (form, fn, fields) => {
    if (!form) return;
    const err = form.querySelector(".form-error");
    const ok = form.querySelector(".form-success");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      showError(err, "");
      ok.hidden = true;
      const args = Object.fromEntries(fields.map((k) => [k, form.elements[k].value]));
      const empty = fields.find((k) => !args[k].trim());
      if (empty) {
        form.elements[empty].focus();
        return showError(err, "Please fill in all fields.");
      }
      const btn = form.querySelector("button[type=submit]");
      const label = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Sending…";
      try {
        await client.mutation(fn, args);
        form.reset();
        ok.hidden = false;
      } catch (e2) {
        showError(err, errorText(e2));
      } finally {
        btn.disabled = false;
        btn.textContent = label;
      }
    });
  };
  wireForm($("#contact-form"), "contact:sendMessage", ["name", "contact", "message"]);
  wireForm($("#newsletter-form"), "contact:subscribe", ["email"]);

  /* ---------------- Toast ---------------- */
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.setAttribute("role", "status");
  document.body.appendChild(toast);
  let toastTimer;
  function showToast(html) {
    toast.innerHTML = html;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
  }
  toast.addEventListener("click", (e) => { if (e.target.closest("a")) toast.classList.remove("show"); });

  renderCartCount();
})();
