/* Chandramouli Vidyasaghar — Wildlife Photography
   Shared site behaviour: preloader, nav, hero slideshow, reveal-on-scroll, lightbox */

document.addEventListener("DOMContentLoaded", () => {
  initPreloader();
  initHeader();
  initNavToggle();
  initHeroSlideshow();
  initReveal();
  initLightbox();
  initSizeSelectors();
});

/* ---------------- Preloader ---------------- */
function initPreloader() {
  const pre = document.getElementById("preloader");
  if (!pre) return;

  const finish = () => {
    requestAnimationFrame(() => {
      pre.classList.add("reveal");
      setTimeout(() => pre.classList.add("loaded"), 1500);
    });
  };

  if (document.readyState === "complete") {
    finish();
  } else {
    window.addEventListener("load", finish);
    // Safety net so the site never feels stuck behind the loader
    setTimeout(finish, 2200);
  }
}

/* ---------------- Header ---------------- */
function initHeader() {
  const header = document.querySelector(".site-header");
  if (!header) return;
  const onScroll = () => {
    header.classList.toggle("scrolled", window.scrollY > 40);
  };
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

function initNavToggle() {
  const toggle = document.querySelector(".nav-toggle");
  if (!toggle) return;
  toggle.addEventListener("click", () => {
    document.body.classList.toggle("nav-open");
  });
  document.querySelectorAll(".main-nav a").forEach((a) => {
    a.addEventListener("click", () => document.body.classList.remove("nav-open"));
  });
}

/* ---------------- Hero slideshow ---------------- */
function initHeroSlideshow() {
  const hero = document.querySelector(".hero");
  if (!hero) return;
  const slides = hero.querySelectorAll(".hero-slide");
  const dots = hero.querySelectorAll(".hero-dots button");
  if (!slides.length) return;

  let index = 0;
  const show = (i) => {
    slides.forEach((s, n) => s.classList.toggle("active", n === i));
    dots.forEach((d, n) => d.classList.toggle("active", n === i));
    index = i;
  };

  dots.forEach((d, n) => d.addEventListener("click", () => show(n)));

  setInterval(() => {
    show((index + 1) % slides.length);
  }, 6500);
}

/* ---------------- Reveal on scroll ---------------- */
function initReveal() {
  const items = document.querySelectorAll(".reveal");
  if (!items.length) return;

  if (!("IntersectionObserver" in window)) {
    items.forEach((el) => el.classList.add("in-view"));
    return;
  }

  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in-view");
          io.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15, rootMargin: "0px 0px -60px 0px" }
  );

  items.forEach((el) => io.observe(el));
}

/* ---------------- Lightbox ----------------
   Works on any .gallery whose <figure> elements wrap an <a data-full> > <img>,
   or figures with an <img data-full="..."> attribute directly. */
function initLightbox() {
  const galleries = document.querySelectorAll("[data-lightbox-gallery]");
  if (!galleries.length) return;

  const lb = document.createElement("div");
  lb.className = "lightbox";
  lb.innerHTML = `
    <button class="lightbox-close" aria-label="Close">Close ✕</button>
    <button class="lightbox-prev" aria-label="Previous image">‹</button>
    <img alt="" />
    <div class="lightbox-caption"></div>
    <button class="lightbox-next" aria-label="Next image">›</button>
  `;
  document.body.appendChild(lb);

  const lbImg = lb.querySelector("img");
  const lbCaption = lb.querySelector(".lightbox-caption");
  const btnClose = lb.querySelector(".lightbox-close");
  const btnPrev = lb.querySelector(".lightbox-prev");
  const btnNext = lb.querySelector(".lightbox-next");

  let current = [];
  let pos = 0;

  const open = (items, startPos) => {
    current = items;
    pos = startPos;
    render();
    lb.classList.add("open");
    document.body.style.overflow = "hidden";
  };

  const render = () => {
    const item = current[pos];
    lbImg.src = item.full;
    lbImg.alt = item.caption || "";
    lbCaption.textContent = item.caption || "";
  };

  const close = () => {
    lb.classList.remove("open");
    document.body.style.overflow = "";
  };

  const next = () => { pos = (pos + 1) % current.length; render(); };
  const prev = () => { pos = (pos - 1 + current.length) % current.length; render(); };

  btnClose.addEventListener("click", close);
  btnNext.addEventListener("click", next);
  btnPrev.addEventListener("click", prev);
  lb.addEventListener("click", (e) => { if (e.target === lb) close(); });
  document.addEventListener("keydown", (e) => {
    if (!lb.classList.contains("open")) return;
    if (e.key === "Escape") close();
    if (e.key === "ArrowRight") next();
    if (e.key === "ArrowLeft") prev();
  });

  galleries.forEach((gallery) => {
    const figures = Array.from(gallery.querySelectorAll("figure[data-full]"));
    const items = figures.map((f) => ({
      full: f.getAttribute("data-full"),
      caption: f.getAttribute("data-caption") || "",
    }));
    figures.forEach((f, i) => {
      f.addEventListener("click", () => open(items, i));
    });
  });
}

/* ---------------- Print size selector (Shop) ---------------- */
function initSizeSelectors() {
  document.querySelectorAll(".size-select").forEach((group) => {
    const buttons = group.querySelectorAll("button");
    buttons.forEach((b) => {
      b.addEventListener("click", () => {
        buttons.forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
      });
    });
  });
}
