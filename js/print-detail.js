/* Populates print.html from ?id=NNN.
   Tries the live catalogue (/api/prints, managed from the dashboard) first and
   falls back to the built-in list in js/prints-data.js, so the page always works.
   Keeps the mailto enquiry link in sync with the chosen size and material. */
(function () {
  "use strict";
  const DEFAULT_SIZES = ["16 × 20 in", "24 × 36 in", "30 × 45 in"];

  // exact: only the print asked for; otherwise fall back to the first print (as before),
  // so the page never shows a broken image.
  function fromStatic(id, exact) {
    if (typeof PRINTS === "undefined" || !Array.isArray(PRINTS) || !PRINTS.length) return null;
    const e = PRINTS.find((p) => p.num === id) || (exact ? null : PRINTS[0]);
    return e && { num: e.num, title: e.title, image: `images/shop/${e.file}`, sizes: DEFAULT_SIZES };
  }

  function render(entry) {
    const img = document.getElementById("print-image");
    const title = document.getElementById("print-title");
    const cta = document.getElementById("purchase-cta");
    if (!entry || !img || !title || !cta) return;

    const printNumber = entry.num;
    const printTitle = entry.title || `Print No. ${printNumber}`;
    img.src = entry.image;
    img.alt = printTitle;
    title.textContent = printTitle;
    document.title = `${printTitle} — Chandramouli Vidyasaghar`;

    const numberLine = document.getElementById("print-number");
    if (numberLine) {
      numberLine.textContent = (entry.location ? entry.location + " · " : "") + `No. ${printNumber}`;
      if (entry.caption || entry.story) {
        numberLine.parentNode.querySelectorAll(".print-text").forEach((n) => n.remove());
        const box = document.createElement("div");
        box.className = "print-text";
        [entry.caption, entry.story].filter(Boolean).forEach((t, i) => {
          t.split(/\n{2,}/).forEach((para) => {
            const p = document.createElement("p");
            p.className = i === 0 ? "lede" : "";
            p.style.marginBottom = "1rem";
            p.textContent = para;
            box.append(p);
          });
        });
        numberLine.insertAdjacentElement("afterend", box);
      }
    }

    // Size buttons come from the dashboard when it has a list for this print.
    const sizeGroup = document.querySelector(".size-select[aria-label='Print size']");
    const sizes = Array.isArray(entry.sizes) && entry.sizes.length ? entry.sizes : DEFAULT_SIZES;
    if (sizeGroup) {
      sizeGroup.replaceChildren(
        ...sizes.map((s, i) => {
          const b = document.createElement("button");
          b.type = "button";
          b.setAttribute("data-size", s);
          b.textContent = s;
          if (i === 0) b.className = "active";
          return b;
        })
      );
    }

    let size = sizes[0];
    let material = "Fine Art Paper";

    const updateCta = () => {
      const subject = encodeURIComponent(`Print Enquiry: ${printTitle} (No. ${printNumber})`);
      const body = encodeURIComponent(
        `Hello,\n\nI'd like to enquire about "${printTitle}" (Print No. ${printNumber}).\n\nPreferred size: ${size}\nPreferred material: ${material}\n\nThank you.`
      );
      cta.href = `mailto:moulie666@gmail.com?subject=${subject}&body=${body}`;
    };
    updateCta();

    // main.js has already wired the highlight for the original buttons; wire ours explicitly.
    if (sizeGroup) {
      sizeGroup.querySelectorAll("button").forEach((btn) => {
        btn.addEventListener("click", () => {
          sizeGroup.querySelectorAll("button").forEach((x) => x.classList.remove("active"));
          btn.classList.add("active");
          size = btn.getAttribute("data-size");
          updateCta();
        });
      });
    }
    document.querySelectorAll("#material-select button").forEach((btn) => {
      btn.onclick = () => { material = btn.getAttribute("data-material"); updateCta(); };
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    try {
      const id = new URLSearchParams(window.location.search).get("id");
      // Show the built-in entry at once if it is one of the original prints, then
      // upgrade it from the live catalogue; unknown ids wait for the live catalogue.
      const known = fromStatic(id, true);
      if (known) render(known);
      const fallback = () => { if (!known) render(fromStatic(id, false)); };
      fetch("/api/prints", { headers: { accept: "application/json" } })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then(({ prints }) => {
          const live = (prints || []).find((p) => p.num === id);
          if (live) render(live); else fallback();
        })
        .catch(fallback);
    } catch (err) {
      console.error("print-detail.js error:", err);
    }
  });
})();
