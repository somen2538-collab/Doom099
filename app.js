/* Chief Pi — digital gift card store */
const CONFIG = {
  telegram: "ChiefPiSupport",
  email: "support@chiefpi.example",
  currency: "USD",
};

const SUPABASE = window.CHIEF_PI_SUPABASE || {};
const CLOUD = Boolean(SUPABASE.url && SUPABASE.anonKey);
const SUPABASE_BASE = CLOUD ? SUPABASE.url.replace(/\/+$/, "") : "";

const CATEGORY_ORDER = ["Credit", "Debit", "Logs"];

const state = {
  products: [],
  query: "",
  category: "All",
  sort: "newest",
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function money(n) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: CONFIG.currency,
  }).format(Number(n) || 0);
}

function telegramLink() {
  return `https://t.me/${CONFIG.telegram}`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

function cloudHeaders() {
  return {
    apikey: SUPABASE.anonKey,
    Authorization: `Bearer ${SUPABASE.anonKey}`,
    Accept: "application/json",
  };
}

async function cloudGet(table, query) {
  const response = await fetch(`${SUPABASE_BASE}/rest/v1/${table}?${query}`, {
    headers: cloudHeaders(),
    cache: "no-store",
  });
  if (!response.ok) {
    const message = await response.text().catch(() => "");
    throw new Error(`HTTP ${response.status} ${message}`);
  }
  return response.json();
}

function mapListingRow(row) {
  const status = row.status || "available";
  return {
    id: row.id,
    title: row.title,
    brand: row.seller || "Seller",
    mark: String(row.title || "?").trim().slice(0, 2).toUpperCase() || "?",
    category: row.category || "All",
    price: Number(row.price),
    originalPrice: null,
    currency: CONFIG.currency,
    gradient: ["#302453", "#181522"],
    description: row.description || "",
    region: row.item_id ? `Item #${row.item_id}` : "",
    delivery: status === "available" ? "Available" : status,
    stock: status === "available" ? "in" : status === "limited" ? "limited" : "out",
    featured: false,
    createdAt: row.updated_at ? new Date(Number(row.updated_at)).toISOString() : new Date().toISOString(),
    image: row.image || "",
    link: row.link || "",
    seller: row.seller || "",
    itemId: row.item_id || "",
  };
}

function mapAdRow(row) {
  return {
    id: row.id,
    image: row.image || "",
    link: row.link || "",
    position: row.position,
    active: row.active !== false,
  };
}

function badge(product) {
  if (product.stock === "out") return '<span class="product-badge">Sold out</span>';
  return "";
}

function gradientOf(product) {
  return Array.isArray(product.gradient) && product.gradient.length >= 2
    ? product.gradient
    : ["#302453", "#181522"];
}

function getVisibleProducts() {
  let list = [...state.products];
  const query = state.query.trim().toLowerCase();

  if (query) {
    list = list.filter((p) =>
      [p.title, p.brand, p.category, p.description, p.region]
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  }

  if (state.category !== "All") {
    list = list.filter((p) => p.category === state.category);
  }

  switch (state.sort) {
    case "price-asc":
      list.sort((a, b) => a.price - b.price);
      break;
    case "price-desc":
      list.sort((a, b) => b.price - a.price);
      break;
    default:
      list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  return list;
}

function productCard(product) {
  const card = document.createElement("article");
  card.className = "product";
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", `${product.title} — ${money(product.price)}`);

  const original = product.originalPrice
    ? `<small>${money(product.originalPrice)}</small>`
    : "";
  const gradient = gradientOf(product);
  const artStyle = product.image
    ? `background-image:url('${escapeHtml(product.image)}') !important;background-size:cover !important;background-position:center !important;`
    : `background:linear-gradient(135deg, ${gradient[0]}, ${gradient[1]})`;

  card.innerHTML = `
    <div class="product-art" style="${artStyle}">
      ${badge(product)}
      ${product.image ? "" : `<span>${escapeHtml(product.mark || product.brand)}</span>`}
    </div>
    <div class="product-body">
      <span class="product-brand">${escapeHtml(product.brand)}</span>
      <h3 class="product-title">${escapeHtml(product.title)}</h3>
      <p class="product-desc">${escapeHtml(product.description)}</p>
      <div class="product-foot">
        <div class="product-price">${money(product.price)}${original}</div>
        <span class="product-view">View →</span>
      </div>
    </div>
  `;

  const open = () => openModal(product);
  card.addEventListener("click", open);
  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open();
    }
  });

  return card;
}

function renderGrid() {
  const grid = $("#grid");
  const empty = $("#empty");
  const list = getVisibleProducts();
  const query = state.query.trim();

  grid.innerHTML = "";
  empty.hidden = list.length !== 0;

  $("#resultCount").textContent = query
    ? `${list.length} result${list.length === 1 ? "" : "s"} for “${query}”`
    : `${list.length} card${list.length === 1 ? "" : "s"} available`;

  const fragment = document.createDocumentFragment();
  list.forEach((product) => fragment.appendChild(productCard(product)));
  grid.appendChild(fragment);
}

function renderChips() {
  const categories = [
    "All",
    ...CATEGORY_ORDER.filter((category) =>
      state.products.some((p) => p.category === category)
    ),
  ];

  $("#chips").innerHTML = categories
    .map(
      (category) => `
      <button class="chip${category === state.category ? " active" : ""}" type="button" data-category="${escapeHtml(category)}">
        ${escapeHtml(category)}
      </button>`
    )
    .join("");
}

let currentProduct = null;

function openModal(product) {
  currentProduct = product;

  const brand = $("#modalBrand");
  const gradient = gradientOf(product);
  if (product.image) {
    brand.style.setProperty("background-image", `url('${product.image}')`, "important");
    brand.style.setProperty("background-size", "cover", "important");
    brand.style.setProperty("background-position", "center", "important");
    brand.textContent = "";
  } else {
    brand.style.removeProperty("background-image");
    brand.style.background = `linear-gradient(135deg, ${gradient[0]}, ${gradient[1]})`;
    brand.textContent = product.mark || product.brand;
  }

  $("#modalCategory").textContent = product.category;
  $("#modalTitle").textContent = product.title;
  $("#modalDesc").textContent = product.description;
  $("#modalMeta").innerHTML = `
    <span class="meta-item">Region: ${escapeHtml(product.region)}</span>
    <span class="meta-item">Delivery: ${escapeHtml(product.delivery)}</span>
    <span class="meta-item">ID: ${escapeHtml(product.id)}</span>
  `;
  $("#modalPrice").textContent = money(product.price);

  const stock = $("#modalStock");
  stock.classList.toggle("out", product.stock === "out");
  stock.textContent =
    product.stock === "out"
      ? "Sold out"
      : product.stock === "limited"
        ? "Limited stock"
        : "In stock";

  const buy = $("#modalBuy");
  const seller = (product.seller || "").replace(/^@/, "");
  buy.href = seller ? `https://t.me/${seller}` : telegramLink();
  buy.textContent = product.stock === "out" ? "Ask about restock" : "Buy on Telegram";

  $("#modal").hidden = false;
  document.body.style.overflow = "hidden";
  $(".modal-close").focus();
}

function closeModal() {
  $("#modal").hidden = true;
  document.body.style.overflow = "";
  currentProduct = null;
}

function toast(message) {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add("show"));
  setTimeout(() => {
    el.classList.remove("show");
    setTimeout(() => el.remove(), 250);
  }, 2200);
}

async function copyOrderDetails() {
  if (!currentProduct) return;
  const product = currentProduct;
  const text = [
    "Chief Pi order request",
    `Product: ${product.title}`,
    `ID: ${product.id}`,
    `Price: ${money(product.price)}`,
    `Region: ${product.region}`,
    `Delivery: ${product.delivery}`,
  ].join("\n");

  try {
    await navigator.clipboard.writeText(text);
    toast("Order details copied");
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand("copy");
      toast("Order details copied");
    } catch {
      toast("Could not copy — please copy manually");
    }
    area.remove();
  }
}

/* ---------- Banner slider ---------- */
const DEFAULT_BANNERS = [
  {
    label: "GAMING",
    title: "Give them room to play.",
    text: "Find digital gift cards for the games they love.",
    visualLabel: "PICK YOUR NEXT",
    visual: "GAME",
    symbol: "✦",
  },
  {
    label: "MUSIC",
    title: "Good things to listen to.",
    text: "A little extra for playlists, podcasts, and daily soundtracks.",
    visualLabel: "SET THE MOOD",
    visual: "PLAY",
    symbol: "♫",
  },
  {
    label: "MOVIE NIGHT",
    title: "Make tonight a little better.",
    text: "Browse streaming cards for a cozy night in.",
    visualLabel: "PRESS PLAY",
    visual: "TONIGHT",
    symbol: "▶",
  },
  {
    label: "SHOPPING",
    title: "Something for their wishlist.",
    text: "Choose a card for the little things they’ve been eyeing.",
    visualLabel: "A GOOD FIND",
    visual: "FOUND",
    symbol: "✳",
  },
  {
    label: "TRAVEL",
    title: "A gift with somewhere to go.",
    text: "Explore travel cards for the next getaway or experience.",
    visualLabel: "NEXT STOP",
    visual: "ADVENTURE",
    symbol: "↗",
  },
  {
    label: "A LITTLE OF EVERYTHING",
    title: "Find the right kind of gift.",
    text: "From gaming and music to food and travel, browse all the picks.",
    visualLabel: "CHIEF PI",
    visual: "GOOD PICKS",
    symbol: "✦",
  },
];

let banners = [...DEFAULT_BANNERS];

let bannerIndex = 0;
let bannerTimer = null;
let swipeStart = null;

function goToBanner(index) {
  if (!banners.length) return;
  bannerIndex = (index + banners.length) % banners.length;
  $("#slides").style.transform = `translateX(-${bannerIndex * 100}%)`;
  const progress = $("#adProgress");
  progress.classList.remove("running");
  void progress.offsetHeight;
  progress.classList.add("running");
  $$("#slides .slide").forEach((slide, i) => {
    slide.setAttribute("aria-hidden", i !== bannerIndex);
  });
}

function startBannerTimer() {
  clearInterval(bannerTimer);
  if (banners.length < 2) return;
  bannerTimer = setInterval(() => goToBanner(bannerIndex + 1), 7000);
}

function renderBanners() {
  const slider = $("#bannerSlider");
  if (!banners.length) {
    slider.hidden = true;
    $("#slides").innerHTML = "";
    clearInterval(bannerTimer);
    return;
  }

  slider.hidden = false;
  const isAds = banners.some((banner) => banner.image);
  $("#slides").innerHTML = banners
    .map((banner) => {
      if (banner.image) {
        return `
      <article class="slide ad-slide" role="group" aria-label="Featured offer">
        <a href="${escapeHtml(banner.link || "#")}" target="_blank" rel="noopener" style="display:block;width:100%;height:100%;">
          <img src="${escapeHtml(banner.image)}" alt="Featured offer" style="width:100%;height:100%;object-fit:cover;display:block;" />
        </a>
      </article>`;
      }
      return `
      <article class="slide" role="group" aria-label="${escapeHtml(banner.title || "")}">
        <div class="slide-copy">
          <span class="slide-kicker">${escapeHtml(banner.label || "")}</span>
          <h3>${escapeHtml(banner.title || "")}</h3>
          <p>${escapeHtml(banner.text || "")}</p>
        </div>
        <div class="slide-art" aria-hidden="true">
          <span>${escapeHtml(banner.visualLabel || "")}</span>
          <strong>${escapeHtml(banner.visual || "")}</strong>
          <i>${escapeHtml(banner.symbol || "")}</i>
        </div>
      </article>`;
    })
    .join("");

  goToBanner(0);
  startBannerTimer();
}

async function loadBanners() {
  if (CLOUD) {
    try {
      const rows = await cloudGet("slider_ads", "select=*&active=eq.true&order=position.asc");
      if (Array.isArray(rows) && rows.length) {
        banners = rows.map(mapAdRow);
        renderBanners();
        return;
      }
    } catch (error) {
      console.warn("Could not load ads from Supabase; using banners.json.", error);
    }
  }

  try {
    const response = await fetch("banners.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (Array.isArray(data) && data.length) banners = data;
  } catch (error) {
    console.warn("Could not load banners.json; using built-in banners.", error);
  }
  renderBanners();
}

/* ---------- Boot ---------- */
async function loadProducts() {
  if (CLOUD) {
    try {
      const rows = await cloudGet("listings", "select=*&order=updated_at.desc");
      if (Array.isArray(rows)) {
        state.products = rows.map(mapListingRow);
        renderChips();
        renderGrid();
        return;
      }
    } catch (error) {
      console.warn("Could not load listings from Supabase; using products.json.", error);
    }
  }

  try {
    const response = await fetch("products.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.products = await response.json();
  } catch (error) {
    console.error("Could not load products.json", error);
    $("#resultCount").textContent = "Catalog unavailable";
    $("#empty").hidden = false;
    $("#empty").innerHTML = `
      <div class="empty-icon">⚠️</div>
      <h3>Could not load the catalog</h3>
      <p>Open this site through a web server (GitHub Pages, Netlify, or a local server).</p>
    `;
    return;
  }

  renderChips();
  renderGrid();
}

function init() {
  $("#year").textContent = new Date().getFullYear();

  const hero = $(".hero");
  const pointerMotion = window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  if (hero && pointerMotion.matches) {
    hero.addEventListener("pointermove", (event) => {
      const bounds = hero.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width - 0.5;
      const y = (event.clientY - bounds.top) / bounds.height - 0.5;
      hero.style.setProperty("--parallax-x", `${x * 13}px`);
      hero.style.setProperty("--parallax-y", `${y * 10}px`);
    });
    hero.addEventListener("pointerleave", () => {
      hero.style.setProperty("--parallax-x", "0px");
      hero.style.setProperty("--parallax-y", "0px");
    });
  }

  ["heroTelegram", "footerTelegram"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.href = telegramLink();
  });

  const siteMenu = $("#siteMenu");
  siteMenu.addEventListener("click", (event) => {
    const item = event.target.closest(".menu-panel a, .menu-panel button");
    if (!item) return;
    if (item.dataset.menuMessage) toast(item.dataset.menuMessage);
    siteMenu.open = false;
  });
  document.addEventListener("click", (event) => {
    if (siteMenu.open && !siteMenu.contains(event.target)) siteMenu.open = false;
  });

  $("#search").addEventListener("input", (event) => {
    state.query = event.target.value;
    renderGrid();
  });

  $("#sort").addEventListener("change", (event) => {
    state.sort = event.target.value;
    renderGrid();
  });

  $("#chips").addEventListener("click", (event) => {
    const chip = event.target.closest(".chip");
    if (!chip) return;
    state.category = chip.dataset.category;
    $$(".chip").forEach((el) => el.classList.toggle("active", el === chip));
    renderGrid();
  });

  $$("[data-close]").forEach((el) => el.addEventListener("click", closeModal));
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!$("#modal").hidden) closeModal();
    siteMenu.open = false;
  });

  $("#copyOrder").addEventListener("click", copyOrderDetails);

  const slider = $("#bannerSlider");
  slider.addEventListener("touchstart", (event) => {
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    swipeStart = { x: touch.clientX, y: touch.clientY };
  }, { passive: true });
  slider.addEventListener("touchend", (event) => {
    if (!swipeStart || event.changedTouches.length !== 1) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - swipeStart.x;
    const dy = touch.clientY - swipeStart.y;
    swipeStart = null;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy)) return;
    goToBanner(bannerIndex + (dx < 0 ? 1 : -1));
    startBannerTimer();
  }, { passive: true });
  slider.addEventListener("touchcancel", () => { swipeStart = null; }, { passive: true });

  loadBanners();
  loadProducts();
}

document.addEventListener("DOMContentLoaded", init);
