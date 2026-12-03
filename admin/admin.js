/* Dashboard for chandramouliwildlife.com — phone-first, no dependencies. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const view = $("#view");
  const COLLECTIONS = [
    ["big-cats", "Big Cats"], ["elephants", "Elephants"], ["birds", "Birds"],
    ["landscapes", "Landscapes"], ["black-collection", "Black Collection"], ["award-winning", "Award-Winning"],
  ];
  const SIZES = ["16 × 20 in", "24 × 36 in", "30 × 45 in"];
  let me = { storage: true };

  /* ---------- tiny DOM helper (text is always set as text, never HTML) ---------- */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "value") el.value = v;
      else if (k === "checked") el.checked = !!v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  }

  /* ---------- api ---------- */
  async function api(method, path, body) {
    const opt = { method, headers: { "X-Requested-With": "admin" }, credentials: "same-origin" };
    if (body instanceof FormData) opt.body = body;
    else if (body) { opt.headers["content-type"] = "application/json"; opt.body = JSON.stringify(body); }
    let res;
    try { res = await fetch("/api/admin" + path, opt); }
    catch (e) { throw new Error("No internet connection."); }
    let data = {};
    try { data = await res.json(); } catch (e) {}
    if (res.status === 401 || res.status === 403) throw new Error("You are signed out. Reload this page to sign in again.");
    if (!res.ok) throw new Error(data.error || "Something went wrong (" + res.status + ").");
    return data;
  }

  let toastTimer;
  function toast(msg, bad) {
    const t = $("#toast");
    t.textContent = msg; t.className = "toast" + (bad ? " err" : ""); t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), bad ? 5000 : 2200);
  }
  const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); } };

  /* ---------- sheet (edit panel) ---------- */
  function openSheet(...kids) { const b = $("#sheet-body"); b.replaceChildren(...kids); $("#sheet").hidden = false; }
  function closeSheet() { $("#sheet").hidden = true; $("#sheet-body").replaceChildren(); }
  $("#sheet").addEventListener("click", (e) => { if (e.target.id === "sheet") closeSheet(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });

  /* ---------- image preparation (same quality pipeline as the site's own photos) ---------- */
  async function loadBitmap(file) {
    if (window.createImageBitmap) {
      try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) {}
    }
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => { res(img); };
      img.onerror = () => rej(new Error("This file is not a photo the phone can read."));
      img.src = url;
    });
  }
  function toBlob(src, max, q) {
    const w0 = src.width, h0 = src.height, s = Math.min(1, max / Math.max(w0, h0));
    const w = Math.round(w0 * s), hh = Math.round(h0 * s);
    const c = document.createElement("canvas"); c.width = w; c.height = hh;
    const ctx = c.getContext("2d"); ctx.drawImage(src, 0, 0, w, hh);
    return new Promise((res, rej) => c.toBlob((b) => (b ? res({ blob: b, w, h: hh }) : rej(new Error("Could not prepare the photo."))), "image/jpeg", q));
  }
  async function prepare(file) {
    const bmp = await loadBitmap(file);
    const full = await toBlob(bmp, 2400, 0.82);
    const thumb = await toBlob(bmp, 1000, 0.78);
    if (bmp.close) bmp.close();
    return { full: full.blob, thumb: thumb.blob, width: full.w, height: full.h };
  }
  async function uploadPhoto(file, query, extra = {}) {
    const p = await prepare(file);
    const fd = new FormData();
    fd.append("full", p.full, "photo.jpg"); fd.append("thumb", p.thumb, "thumb.jpg");
    fd.append("width", p.width); fd.append("height", p.height);
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    return api("POST", "/upload?" + query, fd);
  }
  function pickFiles(accept, multiple) {
    return new Promise((res) => {
      const i = h("input", { type: "file", accept, multiple: multiple || null });
      i.style.display = "none"; document.body.append(i);
      i.addEventListener("change", () => { res([...i.files]); i.remove(); });
      i.click();
    });
  }
  async function uploadMany(files, makeCall, listEl) {
    for (const f of files) {
      const row = h("div", null, f.name + " — preparing…"); listEl.append(row);
      try { await makeCall(f); row.textContent = f.name + " — uploaded"; row.className = "done"; }
      catch (e) { row.textContent = f.name + " — " + e.message; row.className = "bad"; }
    }
  }

  /* ---------- banner ---------- */
  function banner(html, err) {
    const b = $("#banner");
    if (!html && me.storage === false) {
      html = ["Photo upload is not available right now."]; err = true;
    }
    if (!html) { b.hidden = true; return; }
    b.className = "banner" + (err ? " err" : ""); b.hidden = false; b.replaceChildren(...html);
  }

  /* ======================= PRINTS ======================= */
  async function showPrints() {
    view.replaceChildren(h("p", { class: "sub" }, "Loading prints…"));
    const { prints } = await api("GET", "/prints");
    const pending = prints.filter((p) => p.status === "pending");
    const rest = prints.filter((p) => p.status !== "pending");
    const list = h("div", { class: "progress" });

    const up = guard(async () => {
      if (!me.storage) return toast("Photo storage is not switched on yet.", true);
      const files = await pickFiles("image/*", true);
      if (!files.length) return;
      btn.disabled = true;
      await uploadMany(files, (f) => uploadPhoto(f, "kind=print"), list);
      btn.disabled = false;
      toast("Upload finished");
      showPrints();
    });
    const btn = h("button", { class: "btn gold block", onclick: up }, "Upload print photos");

    const card = (p) => h("button", { class: "card", onclick: () => editPrint(p) },
      h("img", { src: p.thumb, alt: "", loading: "lazy" }),
      h("div", null,
        h("div", { class: "t" }, p.title || (p.status === "pending" ? "Waiting for details" : "Untitled")),
        h("div", { class: "s" }, "No. " + p.num + (p.location ? " · " + p.location : "")),
        h("span", { class: "chip " + p.status }, p.status === "pending" ? "Waiting for details" : p.status === "published" ? "Live" : "Hidden")));

    const nodes = [
      h("h2", null, "Prints"),
      h("p", { class: "sub" }, "Upload a photo here, then send the same photo to Claude in chat with the place and animal. Claude writes the title, caption, story and sizes."),
      btn, list,
    ];
    if (pending.length) {
      nodes.push(h("div", { class: "section-label" }, pending.length + " waiting for details (not on the site yet)"),
        h("div", { class: "cards" }, pending.map(card)));
    }
    nodes.push(h("div", { class: "section-label" }, rest.length + " prints in the shop"),
      rest.length ? h("div", { class: "cards" }, rest.map(card)) : h("div", { class: "empty" }, "No prints yet."));
    view.replaceChildren(...nodes);
    banner(pending.length ? [h("b", null, pending.length + " new photo" + (pending.length > 1 ? "s" : "") + " waiting. "), "Send them to Claude in chat with the location and species, and the details will be written and published."] : null);
  }

  function editPrint(p) {
    const f = {
      title: h("input", { type: "text", value: p.title || "", maxlength: 160 }),
      location: h("input", { type: "text", value: p.location || "", maxlength: 160 }),
      caption: h("textarea", { maxlength: 400 }, p.caption || ""),
      story: h("textarea", { maxlength: 4000 }, p.story || ""),
      status: h("select", null,
        ...[["pending", "Waiting for details"], ["published", "Live on the site"], ["hidden", "Hidden"]]
          .map(([v, l]) => h("option", { value: v, selected: v === p.status }, l))),
    };
    let current = []; try { current = JSON.parse(p.sizes || "[]"); } catch (e) {}
    const checks = SIZES.map((s) => h("input", { type: "checkbox", value: s, checked: current.includes(s) }));
    const save = guard(async () => {
      await api("PATCH", "/prints/" + p.id, {
        title: f.title.value, location: f.location.value, caption: f.caption.value, story: f.story.value,
        status: f.status.value, sizes: checks.filter((c) => c.checked).map((c) => c.value),
      });
      closeSheet(); toast("Saved"); showPrints();
    });
    const first = guard(async () => {
      await api("PATCH", "/prints/" + p.id, { sort_order: -Date.now() });
      closeSheet(); toast("Now shown first in the shop"); showPrints();
    });
    const del = guard(async () => {
      if (!confirm("Delete print No. " + p.num + " for good?")) return;
      await api("DELETE", "/prints/" + p.id); closeSheet(); toast("Deleted"); showPrints();
    });
    const field = (l, el, hint) => h("label", { class: "field" }, h("span", null, l), el, hint && h("div", { class: "hint" }, hint));
    openSheet(
      h("h2", null, "Print No. " + p.num),
      h("img", { class: "pic", src: p.image, alt: "" }),
      field("Title", f.title), field("Location", f.location), field("Caption", f.caption), field("Story", f.story),
      h("div", { class: "field" }, h("span", null, "Sizes offered"),
        h("div", { class: "checks" }, SIZES.map((s, i) => h("label", null, checks[i], s)))),
      field("Status", f.status, "Set to “Live on the site” to show it in the shop."),
      h("div", { class: "row" },
        h("button", { class: "btn gold grow", onclick: save }, "Save changes"),
        h("button", { class: "btn", onclick: closeSheet }, "Close")),
      h("div", { class: "row", style: "margin-top:12px" },
        h("button", { class: "btn small", onclick: first }, "Show first in shop"),
        h("button", { class: "btn small danger", onclick: del }, "Delete print")));
  }

  /* ======================= PHOTOS (collections) ======================= */
  let currentCollection = COLLECTIONS[0][0];
  async function showPhotos() {
    banner(null);
    const sel = h("select", { onchange: () => { currentCollection = sel.value; showPhotos(); } },
      COLLECTIONS.map(([v, l]) => h("option", { value: v, selected: v === currentCollection }, l)));
    view.replaceChildren(h("h2", null, "Portfolio photos"), h("p", { class: "sub" }, "Photos shown on the portfolio collection pages."));
    const { photos } = await api("GET", "/gallery?collection=" + currentCollection);
    const list = h("div", { class: "progress" });
    const add = h("button", { class: "btn gold block", onclick: guard(async () => {
      if (!me.storage) return toast("Photo storage is not switched on yet.", true);
      const files = await pickFiles("image/*", true); if (!files.length) return;
      await uploadMany(files, (f) => uploadPhoto(f, "kind=gallery&collection=" + currentCollection), list);
      showPhotos();
    }) }, "Add photos to this collection");
    const tile = (p) => h("div", { class: "thumb" + (p.active ? "" : " off") },
      h("button", { onclick: () => editPhoto(p), "aria-label": "Edit photo" }, h("img", { src: p.thumb, alt: p.caption || "", loading: "lazy" })),
      h("button", { class: "x", "aria-label": "Delete photo", onclick: guard(async () => {
        if (!confirm("Delete this photo from the collection?")) return;
        await api("DELETE", "/gallery/" + p.id); showPhotos();
      }) }, "✕"),
      h("div", { class: "cap" }, p.caption || ""));
    view.append(h("label", { class: "field" }, h("span", null, "Collection"), sel), add, list,
      h("div", { class: "section-label" }, photos.length + " photos"),
      photos.length ? h("div", { class: "thumbs" }, photos.map(tile)) : h("div", { class: "empty" }, "No photos in this collection."));
  }
  function editPhoto(p) {
    const cap = h("input", { type: "text", value: p.caption || "", maxlength: 300 });
    const on = h("input", { type: "checkbox", checked: !!p.active });
    openSheet(h("h2", null, "Photo"), h("img", { class: "pic", src: p.image, alt: "" }),
      h("label", { class: "field" }, h("span", null, "Caption"), cap),
      h("div", { class: "checks", style: "margin-bottom:14px" }, h("label", null, on, "Show on the site")),
      h("div", { class: "row" },
        h("button", { class: "btn gold grow", onclick: guard(async () => {
          await api("PATCH", "/gallery/" + p.id, { caption: cap.value, active: on.checked ? 1 : 0 }); closeSheet(); toast("Saved"); showPhotos();
        }) }, "Save changes"),
        h("button", { class: "btn", onclick: closeSheet }, "Close")));
  }

  /* ======================= HOME (hero) ======================= */
  async function showHome() {
    banner(null);
    view.replaceChildren(h("h2", null, "Home page slideshow"), h("p", { class: "sub" }, "The big photos at the top of the home page. Use landscape photos for the best result."));
    const { slides } = await api("GET", "/hero");
    const list = h("div", { class: "progress" });
    const add = h("button", { class: "btn gold block", onclick: guard(async () => {
      if (!me.storage) return toast("Photo storage is not switched on yet.", true);
      const files = await pickFiles("image/*", true); if (!files.length) return;
      await uploadMany(files, (f) => uploadPhoto(f, "kind=hero"), list); showHome();
    }) }, "Add slideshow photo");
    const swap = guard(async (a, b) => {
      await api("PATCH", "/hero/" + a.id, { sort_order: b.sort_order });
      await api("PATCH", "/hero/" + b.id, { sort_order: a.sort_order === b.sort_order ? a.sort_order + 1 : a.sort_order });
      showHome();
    });
    const cards = slides.map((s, i) => h("div", { class: "card" },
      h("img", { src: s.image, alt: "" }),
      h("div", { class: "grow" },
        h("div", { class: "t" }, "Slide " + (i + 1)),
        h("div", { class: "row" },
          h("button", { class: "btn small", disabled: i === 0 || null, onclick: () => swap(s, slides[i - 1]) }, "Up"),
          h("button", { class: "btn small", disabled: i === slides.length - 1 || null, onclick: () => swap(s, slides[i + 1]) }, "Down"),
          h("button", { class: "btn small", onclick: guard(async () => { await api("PATCH", "/hero/" + s.id, { active: s.active ? 0 : 1 }); showHome(); }) }, s.active ? "Hide" : "Show"),
          h("button", { class: "btn small danger", onclick: guard(async () => {
            if (!confirm("Remove this slide?")) return; await api("DELETE", "/hero/" + s.id); showHome();
          }) }, "Remove")))));
    view.append(add, list, h("div", { class: "section-label" }, slides.length + " slides"), h("div", { class: "cards" }, cards));
  }

  /* ======================= CALENDAR ======================= */
  async function showCalendar() {
    banner(null);
    view.replaceChildren(h("h2", null, "2027 Calendars"), h("p", { class: "sub" }, "Fill in the details when ready, then set to “Live on the site”. Until then the Calendars page shows “coming soon”."));
    const { calendars } = await api("GET", "/calendars");
    for (const c of calendars) {
      const f = {
        title: h("input", { type: "text", value: c.title || "", maxlength: 160 }),
        description: h("textarea", { maxlength: 1500 }, c.description || ""),
        price: h("input", { type: "text", value: c.price_text || "", maxlength: 80 }),
        size: h("input", { type: "text", value: c.size_text || "", maxlength: 120 }),
        status: h("select", null, ...[["draft", "Coming soon"], ["published", "Live on the site"], ["hidden", "Hidden"]]
          .map(([v, l]) => h("option", { value: v, selected: v === c.status }, l))),
      };
      const fld = (l, el) => h("label", { class: "field" }, h("span", null, l), el);
      view.append(h("div", { class: "section-label" }, c.kind === "table" ? "Table calendar" : "Wall calendar"),
        c.image ? h("img", { class: "pic", src: c.image, alt: "", style: "width:100%;max-height:220px;object-fit:contain;background:#000;border-radius:10px;margin-bottom:12px" }) : null,
        fld("Title", f.title), fld("Description", f.description), fld("Price (as you want it shown)", f.price), fld("Size", f.size), fld("Status", f.status),
        h("div", { class: "row" },
          h("button", { class: "btn gold grow", onclick: guard(async () => {
            await api("PATCH", "/calendars/" + c.id, { title: f.title.value, description: f.description.value, price_text: f.price.value, size_text: f.size.value, status: f.status.value });
            toast("Saved");
          }) }, "Save"),
          h("button", { class: "btn", onclick: guard(async () => {
            if (!me.storage) return toast("Photo storage is not switched on yet.", true);
            const [file] = await pickFiles("image/*", false); if (!file) return;
            toast("Uploading…"); await uploadPhoto(file, "kind=calendar&id=" + c.id); toast("Photo added"); showCalendar();
          }) }, "Add photo")));
    }
  }

  /* ======================= STORIES ======================= */
  async function showStories() {
    banner(null);
    view.replaceChildren(h("h2", null, "Stories"), h("p", { class: "sub" }, "Write about a trip or an encounter. Only stories set to “Live on the site” appear on the Stories page."));
    const { stories } = await api("GET", "/stories");
    const add = h("button", { class: "btn gold block", onclick: () => editStory({ title: "", status: "draft" }) }, "Write a new story");
    view.append(add, h("div", { class: "section-label" }, stories.length + " stories"),
      stories.length ? h("div", { class: "cards" }, stories.map((s) =>
        h("button", { class: "card", onclick: () => editStory(s) },
          s.cover ? h("img", { src: s.cover, alt: "" }) : null,
          h("div", null, h("div", { class: "t" }, s.title), h("div", { class: "s" }, s.location || ""),
            h("span", { class: "chip " + s.status }, s.status === "published" ? "Live" : s.status === "draft" ? "Draft" : "Hidden")))))
        : h("div", { class: "empty" }, "No stories yet."));
  }
  function editStory(s) {
    const f = {
      title: h("input", { type: "text", value: s.title || "", maxlength: 160 }),
      location: h("input", { type: "text", value: s.location || "", maxlength: 160 }),
      summary: h("textarea", { maxlength: 500 }, s.summary || ""),
      body: h("textarea", { style: "min-height:220px", maxlength: 20000 }, s.body || ""),
      status: h("select", null, ...[["draft", "Draft"], ["published", "Live on the site"], ["hidden", "Hidden"]]
        .map(([v, l]) => h("option", { value: v, selected: v === s.status }, l))),
    };
    const fld = (l, el) => h("label", { class: "field" }, h("span", null, l), el);
    const payload = () => ({ title: f.title.value, location: f.location.value, summary: f.summary.value, body: f.body.value, status: f.status.value });
    const save = guard(async () => {
      if (!f.title.value.trim()) return toast("Please add a title.", true);
      if (s.id) await api("PATCH", "/stories/" + s.id, payload());
      else { const r = await api("POST", "/stories", payload()); if (f.status.value !== "draft") await api("PATCH", "/stories/" + r.id, { status: f.status.value }); }
      closeSheet(); toast("Saved"); showStories();
    });
    openSheet(h("h2", null, s.id ? "Edit story" : "New story"),
      fld("Title", f.title), fld("Where (place)", f.location), fld("Short summary", f.summary), fld("Story", f.body), fld("Status", f.status),
      h("div", { class: "row" },
        h("button", { class: "btn gold grow", onclick: save }, "Save story"),
        h("button", { class: "btn", onclick: closeSheet }, "Close")),
      s.id ? h("div", { class: "row", style: "margin-top:12px" },
        h("button", { class: "btn small", onclick: guard(async () => {
          if (!me.storage) return toast("Photo storage is not switched on yet.", true);
          const [file] = await pickFiles("image/*", false); if (!file) return;
          toast("Uploading…"); await uploadPhoto(file, "kind=story&id=" + s.id); toast("Cover added"); closeSheet(); showStories();
        }) }, "Add cover photo"),
        h("button", { class: "btn small danger", onclick: guard(async () => {
          if (!confirm("Delete this story for good?")) return; await api("DELETE", "/stories/" + s.id); closeSheet(); showStories();
        }) }, "Delete story")) : null);
  }

  /* ======================= SETTINGS ======================= */
  async function showSettings() {
    banner(null);
    const { settings } = await api("GET", "/settings");
    view.replaceChildren(h("h2", null, "Settings"), h("p", { class: "sub" }, "Signed in as " + me.email));
    const sw = (label, hint, key) => {
      const i = h("input", { type: "checkbox", checked: settings[key] !== "off", onchange: guard(async () => {
        await api("PUT", "/settings", { [key]: i.checked ? "on" : "off" }); toast("Saved");
      }) });
      return h("label", { class: "switch" }, h("div", null, h("div", null, label), h("div", { class: "hint" }, hint)), i);
    };
    view.append(
      sw("Nature sound", "Offer the wildlife ambience to visitors.", "sound_default"),
      sw("Golden dust on the home page", "Slow floating specks over the hero photo.", "particles"),
      h("div", { class: "section-label" }, "Your own background sound"),
      h("p", { class: "sub" }, settings.sound_key
        ? "A custom sound is in use. Visitors hear it instead of the built-in ambience."
        : "The site plays a built-in jungle ambience. To use your own recording, add an MP3 (under 5 MB, a calm loop of 1–3 minutes works best)."),
      h("div", { class: "row" },
        h("button", { class: "btn", onclick: guard(async () => {
          if (!me.storage) return toast("Photo storage is not switched on yet.", true);
          const [file] = await pickFiles("audio/mpeg,audio/mp4,audio/ogg,audio/aac,.mp3,.m4a", false); if (!file) return;
          toast("Uploading sound…");
          const fd = new FormData(); fd.append("full", file);
          const r = await api("POST", "/upload?kind=sound", fd);
          await api("PUT", "/settings", { sound_key: r.key }); toast("Sound added"); showSettings();
        }) }, "Add my own sound"),
        settings.sound_key ? h("button", { class: "btn danger", onclick: guard(async () => {
          await api("PUT", "/settings", { sound_key: "" }); toast("Back to built-in ambience"); showSettings();
        }) }, "Use built-in sound") : null));
  }

  /* ---------- tabs ---------- */
  const screens = { prints: showPrints, photos: showPhotos, home: showHome, calendar: showCalendar, stories: showStories, settings: showSettings };
  function go(tab) {
    document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
    try { sessionStorage.setItem("tab", tab); } catch (e) {}
    guard(screens[tab])();
    window.scrollTo(0, 0);
  }
  $("#tabs").addEventListener("click", (e) => { const t = e.target.closest("button"); if (t) go(t.dataset.tab); });

  (async () => {
    try {
      me = await api("GET", "/me");
      if (me.mode === "password") {
        const out = $("#signout");
        out.hidden = false;
        out.addEventListener("click", async () => {
          try { await fetch("/api/logout", { method: "POST", credentials: "same-origin", headers: { "X-Requested-With": "admin" } }); } catch (e) {}
          location.replace("/admin/");
        });
      }
    } catch (e) { banner([e.message], true); return; }
    let tab = "prints"; try { tab = sessionStorage.getItem("tab") || "prints"; } catch (e) {}
    go(screens[tab] ? tab : "prints");
  })();
})();
