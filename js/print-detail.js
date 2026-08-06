/* Populates print.html from ?id=NNN using PRINTS data (js/prints-data.js),
   and keeps the mailto enquiry link in sync with the chosen size + material. */
document.addEventListener("DOMContentLoaded", () => {
  try {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("id");

    const img = document.getElementById("print-image");
    const title = document.getElementById("print-title");
    const cta = document.getElementById("purchase-cta");

    if (typeof PRINTS === "undefined" || !Array.isArray(PRINTS) || !PRINTS.length) {
      console.error("Print catalog (PRINTS) failed to load.");
      return;
    }

    let entry = PRINTS.find((p) => p.num === id);
    if (!entry) entry = PRINTS[0]; // fallback so the page never shows broken image

  const printNumber = entry.num;
  const printTitle = entry.title || `Print No. ${printNumber}`;
  img.src = `images/shop/${entry.file}`;
  img.alt = printTitle;
  title.textContent = printTitle;
  document.title = `${printTitle} — Chandramouli Vidyasaghar`;

  const numberLine = document.getElementById("print-number");
  if (numberLine) numberLine.textContent = `No. ${printNumber}`;

  let size = "16 × 20 in";
  let material = "Fine Art Paper";

  const updateCta = () => {
    const subject = encodeURIComponent(`Print Enquiry: ${printTitle} (No. ${printNumber})`);
    const body = encodeURIComponent(
      `Hello,\n\nI'd like to enquire about "${printTitle}" (Print No. ${printNumber}).\n\nPreferred size: ${size}\nPreferred material: ${material}\n\nThank you.`
    );
    cta.href = `mailto:moulie666@gmail.com?subject=${subject}&body=${body}`;
  };
  updateCta();

  document.querySelectorAll(".size-select[aria-label='Print size'] button").forEach((btn) => {
    btn.addEventListener("click", () => { size = btn.getAttribute("data-size"); updateCta(); });
  });
  document.querySelectorAll("#material-select button").forEach((btn) => {
    btn.addEventListener("click", () => { material = btn.getAttribute("data-material"); updateCta(); });
  });
  } catch (err) {
    console.error("print-detail.js error:", err);
  }
});
