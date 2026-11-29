/* Live content: fills the Shop, galleries, home slideshow, Stories and Calendars
   from the dashboard (/api/*). Every page already contains its own static content,
   so if the API is slow, offline or empty, visitors simply see that static version. */
(() => {
  "use strict";
  const COLLECTIONS = ["big-cats", "elephants", "birds", "landscapes", "black-collection", "award-winning"];
  const page = (location.pathname.split("/").pop() || "index.html").replace(/\.html$/, "") || "index";

  const get = (url) =>
    fetch(url, { headers: { accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))));

  const el = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null) n.setAttribute(k, v);
    for (const k of kids) if (k != null) n.append(k.nodeType ? k : document.createTextNode(k));
    return n;
  };
  // One shared request for site settings (sound, particles, slideshow) used by live.js, fx.js and ambient.js.
  let sitePromise;
  window.siteConfig = () => (sitePromise = sitePromise || get("/api/site").catch(() => null));

  const afterDom = (fn) => (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", fn) : fn());

  /* ---------------- Shop ---------------- */
  function shop() {
    const grid = document.querySelector(".print-grid");
    if (!grid) return;
    get("/api/prints").then(({ prints }) => {
      if (!prints || !prints.length) return;
      const cards = prints.map((p) => {
        const name = p.title || `Print No. ${p.num}`;
        const img = el("img", { src: p.thumb, alt: p.title || `Fine art print No. ${p.num}`, loading: "lazy" });
        if (p.width && p.height) { img.width = p.width; img.height = p.height; }
        return el("a", { class: "print-card", href: `print.html?id=${encodeURIComponent(p.num)}` },
          el("div", { class: "frame" }, img),
          el("h3", null, name),
          el("div", { class: "loc" }, p.location ? `${p.location} · No. ${p.num}` : `No. ${p.num}`));
      });
      grid.replaceChildren(...cards);
    }).catch(() => {});
  }

  /* ---------------- Collection pages ---------------- */
  function gallery() {
    if (!COLLECTIONS.includes(page)) return;
    const box = document.querySelector("[data-lightbox-gallery]");
    if (!box) return;
    get(`/api/gallery/${page}`).then(({ photos }) => {
      if (!photos || !photos.length) return;
      const figs = photos.map((p, i) => {
        const cap = p.caption || `Photograph ${i + 1}`;
        const f = el("figure", { "data-full": p.full, "data-caption": cap });
        f.append(el("img", { src: p.thumb, alt: cap, loading: i < 3 ? "eager" : "lazy" }));
        return f;
      });
      box.replaceChildren(...figs);
    }).catch(() => {});
  }

  /* ---------------- Home slideshow ---------------- */
  function hero() {
    const root = document.querySelector(".hero");
    if (!root) return;
    window.siteConfig().then((site) => {
      if (!site) return;
      const imgs = (site.hero || []).map((h) => h.image).filter(Boolean);
      const slides = root.querySelectorAll(".hero-slide");
      const same = imgs.length === slides.length && imgs.every((u, i) => (slides[i].getAttribute("style") || "").includes(u));
      if (!imgs.length || same) return;
      slides.forEach((s) => s.remove());
      const anchor = root.querySelector(".hero-content");
      imgs.forEach((u, i) => {
        const s = el("div", { class: "hero-slide" + (i === 0 ? " active" : ""), style: `background-image:url('${u}');` });
        root.insertBefore(s, anchor);
      });
      const dots = root.querySelector(".hero-dots");
      if (dots) {
        dots.replaceChildren(...imgs.map((_, i) => el("button", { class: i === 0 ? "active" : "", "aria-label": `Slide ${i + 1}` })));
      }
      document.dispatchEvent(new Event("hero:updated"));
    }).catch(() => {});
  }

  /* ---------------- Stories ---------------- */
  function stories() {
    if (page !== "stories") return;
    const main = document.querySelector("main");
    get("/api/stories").then(({ stories: list }) => {
      if (!list || !list.length || !main) return;
      const wrap = el("div", { class: "container page-head" },
        el("div", { class: "eyebrow" }, "Stories"),
        el("h1", { class: "section-title" }, "From the Field"));
      const col = el("div", { class: "stories-list" });
      list.forEach((s) => {
        const art = el("article", { class: "story" });
        if (s.cover) art.append(el("img", { src: s.cover, alt: s.title, loading: "lazy" }));
        art.append(el("h2", null, s.title));
        const meta = [s.location, s.published_on].filter(Boolean).join(" · ");
        if (meta) art.append(el("div", { class: "loc" }, meta));
        if (s.summary) art.append(el("p", { class: "lede" }, s.summary));
        if (s.body) {
          const det = el("details", null, el("summary", null, "Read the story"));
          s.body.split(/\n{2,}/).forEach((para) => det.append(el("p", null, para)));
          art.append(det);
        }
        col.append(art);
      });
      main.replaceChildren(el("div", { class: "container", style: "padding-bottom:clamp(4rem,9vw,8rem);" }, wrap, col));
    }).catch(() => {});
  }

  /* ---------------- Calendars ---------------- */
  function calendars() {
    if (page !== "calendars") return;
    get("/api/calendars").then(({ calendars: list }) => {
      (list || []).forEach((c) => {
        const box = document.querySelector(`[data-cal-kind="${c.kind}"]`);
        if (!box) return;
        const set = (sel, text) => { const n = box.querySelector(sel); if (n && text) n.textContent = text; };
        set(".cal-title", c.title); set(".cal-desc", c.description);
        set(".cal-price", c.price_text); set(".cal-size", c.size_text);
        const img = box.querySelector(".cal-img");
        if (img && c.image) {
          img.src = c.image; img.alt = c.title || "2027 calendar"; img.hidden = false;
          const ph = box.querySelector(".cal-ph"); if (ph) ph.hidden = true;
        }
        box.classList.add("is-live");
        const soon = box.querySelector(".cal-soon"); if (soon) soon.hidden = true;
        const cta = box.querySelector(".cal-cta");
        if (cta) {
          const subject = encodeURIComponent(`Enquiry: ${c.title || "2027 Calendar"}`);
          const body = encodeURIComponent(`Hello,\n\nI'd like to enquire about the ${c.title || "2027 calendar"}.\n\nQuantity:\n\nThank you.`);
          cta.href = `mailto:moulie666@gmail.com?subject=${subject}&body=${body}`;
          cta.hidden = false;
        }
      });
    }).catch(() => {});
  }

  afterDom(() => { shop(); gallery(); hero(); stories(); calendars(); });
})();
