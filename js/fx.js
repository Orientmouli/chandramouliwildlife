/* Motion for chandramouliwildlife.com: scroll progress, gentle parallax, golden dust on the
   home hero, soft image fade-ins and staggered reveals.
   Everything here is optional polish: it is skipped when the visitor prefers reduced motion,
   and the heavier parts (dust, parallax) are skipped on data-saver and low-power devices. */
(() => {
  "use strict";
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const conn = navigator.connection || {};
  const lowPower = !!conn.saveData || (navigator.deviceMemory && navigator.deviceMemory <= 2) ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);
  const full = !reduce && !lowPower;

  document.addEventListener("DOMContentLoaded", () => {
    stagger();
    fadeImages();
    scrollEffects();
    if (full) dust();
  });

  /* Cards, tiles and photos rise in one after another when their section scrolls into view.
     Only the first dozen are delayed, so long galleries never feel slow. */
  function stagger() {
    if (reduce) return;
    document.querySelectorAll(".print-grid, .collections-grid, .gallery, .cal-grid").forEach((box) => {
      Array.from(box.children).forEach((c, i) => {
        c.classList.add("stg");
        c.style.setProperty("--i", Math.min(i, 11));
      });
    });
  }

  /* Photos fade in as they finish loading instead of popping in. Images that are already
     loaded are left alone, and a failed or slow image is never left invisible. */
  function fadeImages() {
    if (reduce) return;
    document.querySelectorAll(".gallery img, .print-grid img, .collections-grid img, .intro-strip img, .print-detail img").forEach((img) => {
      if (img.complete && img.naturalWidth) return;
      img.classList.add("fx-img");
      const show = () => img.classList.add("fx-loaded");
      img.addEventListener("load", show, { once: true });
      img.addEventListener("error", show, { once: true });
      setTimeout(show, 7000);
    });
  }

  /* Gold progress line along the top, plus a slow drift on the hero text and "The Work" photo. */
  function scrollEffects() {
    const bar = document.createElement("div");
    bar.className = "scroll-progress";
    bar.setAttribute("aria-hidden", "true");
    document.body.appendChild(bar);

    const heroContent = document.querySelector(".hero-content");
    const parallaxImg = document.querySelector(".intro-strip img");
    let ticking = false;

    const update = () => {
      ticking = false;
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
      if (!full) return;
      const vh = window.innerHeight;
      if (heroContent && y < vh) {
        heroContent.style.transform = `translate3d(0, ${y * 0.22}px, 0)`;
        heroContent.style.opacity = String(Math.max(0, 1 - y / (vh * 0.75)));
      }
      if (parallaxImg && window.innerWidth > 700) {
        const r = parallaxImg.getBoundingClientRect();
        if (r.bottom > 0 && r.top < vh) {
          parallaxImg.style.transform = `translate3d(0, ${(r.top + r.height / 2 - vh / 2) * -0.05}px, 0) scale(1.08)`;
        }
      }
    };
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    update();
  }

  /* Slow golden specks rising over the home hero. Pauses when off-screen or the tab is hidden. */
  function dust() {
    const hero = document.querySelector(".hero");
    if (!hero) return;
    const ask = window.siteConfig ? window.siteConfig() : Promise.resolve(null);
    ask.then((cfg) => {
      if (cfg && cfg.particles === "off") return;
      const canvas = document.createElement("canvas");
      canvas.className = "hero-dust";
      canvas.setAttribute("aria-hidden", "true");
      hero.insertBefore(canvas, hero.querySelector(".hero-content"));
      const ctx = canvas.getContext("2d");
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      let w = 0, h = 0;
      const resize = () => {
        w = hero.clientWidth; h = hero.clientHeight;
        canvas.width = w * dpr; canvas.height = h * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };
      resize();
      window.addEventListener("resize", resize);

      const count = window.innerWidth < 700 ? 18 : 34;
      const specks = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        r: 0.6 + Math.random() * 1.8,
        vy: 0.08 + Math.random() * 0.22, vx: (Math.random() - 0.5) * 0.12,
        a: 0.15 + Math.random() * 0.45, ph: Math.random() * 6.28,
      }));

      let raf = 0, visible = true;
      const frame = (t) => {
        ctx.clearRect(0, 0, w, h);
        for (const s of specks) {
          s.y -= s.vy; s.x += s.vx + Math.sin(t / 1800 + s.ph) * 0.08;
          if (s.y < -6) { s.y = h + 6; s.x = Math.random() * w; }
          if (s.x < -6) s.x = w + 6; else if (s.x > w + 6) s.x = -6;
          const tw = 0.6 + 0.4 * Math.sin(t / 900 + s.ph);
          ctx.beginPath();
          ctx.fillStyle = `rgba(214,184,120,${(s.a * tw).toFixed(3)})`;
          ctx.arc(s.x, s.y, s.r, 0, 6.2832);
          ctx.fill();
        }
        raf = requestAnimationFrame(frame);
      };
      const run = () => { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame); };
      const halt = () => { cancelAnimationFrame(raf); raf = 0; };
      if ("IntersectionObserver" in window) {
        new IntersectionObserver((e) => { visible = e[0].isIntersecting; visible ? run() : halt(); }).observe(hero);
      }
      document.addEventListener("visibilitychange", () => (document.hidden ? halt() : run()));
      run();
    });
  }
})();
