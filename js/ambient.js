/* Nature ambience for chandramouliwildlife.com
   - Built-in sound is generated in the browser (wind, crickets, birdsong): nothing to download,
     so it starts instantly and costs no mobile data.
   - If a sound file is added in the dashboard (Settings), that file is used instead and is only
     downloaded after the visitor chooses sound.
   - Sound never starts by itself: the visitor opts in (the entry screen on the home page, or the
     speaker button on every page). Phones require a tap before any sound can play. */
(() => {
  "use strict";
  const KEY = "cv-sound";            // "on" | "off" — the visitor's choice, remembered
  const GATE = "cv-gate-done";       // entry screen already shown this visit
  const store = {
    get: () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } },
    set: (v) => { try { localStorage.setItem(KEY, v); } catch (e) {} },
  };
  const session = {
    get: (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) {} },
  };

  let cfg = null;
  let engine = null;
  let wanted = store.get() === "on";
  let btn = null;
  const cfgPromise = (window.siteConfig ? window.siteConfig() : Promise.resolve(null)).then((c) => (cfg = c || {}));

  /* ---------------- Built-in ambience (Web Audio) ---------------- */
  function proceduralEngine() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = 0;
    const soft = ctx.createBiquadFilter();
    soft.type = "lowpass";
    soft.frequency.value = 6500;
    master.connect(soft);
    soft.connect(ctx.destination);

    // Wind through leaves: soft noise, slowly moving filter and level.
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.95 * b2 + w * 0.048;
      d[i] = (b0 + b1 + b2 + w * 0.05) * 3.2;
    }
    const wind = ctx.createBufferSource();
    wind.buffer = buf;
    wind.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 520;
    band.Q.value = 0.6;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.22;
    wind.connect(band); band.connect(windGain); windGain.connect(master);
    const lfo1 = ctx.createOscillator(); lfo1.frequency.value = 0.07;
    const lfo1g = ctx.createGain(); lfo1g.gain.value = 240;
    lfo1.connect(lfo1g); lfo1g.connect(band.frequency);
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.11;
    const lfo2g = ctx.createGain(); lfo2g.gain.value = 0.09;
    lfo2.connect(lfo2g); lfo2g.connect(windGain.gain);

    const cricketBus = ctx.createGain(); cricketBus.gain.value = 0.03; cricketBus.connect(master);
    const birdBus = ctx.createGain(); birdBus.gain.value = 0.07; birdBus.connect(master);

    const pan = (node, bus) => {
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = Math.random() * 1.6 - 0.8;
        node.connect(p); p.connect(bus);
      } else node.connect(bus);
    };

    const chirp = (t, f) => {
      const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = 0;
      o.connect(g); pan(g, cricketBus);
      const n = 3 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const s = t + i * 0.055;
        g.gain.setValueAtTime(0, s);
        g.gain.linearRampToValueAtTime(0.6, s + 0.012);
        g.gain.linearRampToValueAtTime(0, s + 0.042);
      }
      o.start(t); o.stop(t + n * 0.055 + 0.06);
    };

    const bird = (t) => {
      const kind = Math.random();
      const notes = 2 + Math.floor(Math.random() * 3);
      const base = 2200 + Math.random() * 1200;
      for (let i = 0; i < notes; i++) {
        const s = t + i * (0.16 + Math.random() * 0.05);
        const o = ctx.createOscillator(); o.type = "sine";
        const rising = kind < 0.5;
        const f0 = rising ? base : base * 1.5;
        const f1 = rising ? base * 1.5 : base;
        o.frequency.setValueAtTime(f0, s);
        o.frequency.exponentialRampToValueAtTime(f1, s + 0.11);
        const g = ctx.createGain(); g.gain.value = 0;
        g.gain.setValueAtTime(0, s);
        g.gain.linearRampToValueAtTime(0.7, s + 0.015);
        g.gain.linearRampToValueAtTime(0, s + 0.12);
        o.connect(g); pan(g, birdBus);
        o.start(s); o.stop(s + 0.14);
      }
    };

    let timers = [];
    const loop = (fn, min, max) => {
      const tick = () => { fn(); timers.push(setTimeout(tick, min + Math.random() * (max - min))); };
      timers.push(setTimeout(tick, min * Math.random() + 300));
    };
    const voices = [4300, 4700, 5100];
    let started = false;
    let running = false;

    return {
      running: () => running && ctx.state === "running",
      start() {
        if (!started) { wind.start(); lfo1.start(); lfo2.start(); started = true; }
        const p = ctx.resume();
        running = true;
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setTargetAtTime(0.95, ctx.currentTime, 1.3);
        if (!timers.length) {
          loop(() => chirp(ctx.currentTime + 0.02, voices[Math.floor(Math.random() * voices.length)]), 500, 1700);
          loop(() => bird(ctx.currentTime + 0.02), 5000, 13000);
        }
        return p;
      },
      stop() {
        running = false;
        timers.forEach(clearTimeout); timers = [];
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
        setTimeout(() => { if (!running) ctx.suspend(); }, 1600);
      },
      pause() { if (running) ctx.suspend(); },
      resume() { if (running) return ctx.resume(); },
    };
  }

  /* ---------------- Your own sound file (from the dashboard) ---------------- */
  function fileEngine(src) {
    const a = new Audio();
    a.preload = "none";
    a.loop = true;
    a.src = src;
    a.volume = 0;
    let fade;
    const ramp = (to, done) => {
      clearInterval(fade);
      fade = setInterval(() => {
        const v = a.volume + (to > a.volume ? 0.04 : -0.06);
        a.volume = Math.min(0.8, Math.max(0, v));
        if ((to > 0 && a.volume >= to) || (to === 0 && a.volume <= 0.001)) { clearInterval(fade); a.volume = to; done && done(); }
      }, 90);
    };
    const t = parseFloat(session.get("cv-sound-t") || "0");
    a.addEventListener("loadedmetadata", () => { if (t > 0 && t < (a.duration || 1e9)) a.currentTime = t; }, { once: true });
    window.addEventListener("pagehide", () => session.set("cv-sound-t", String(a.currentTime || 0)));
    return {
      running: () => !a.paused,
      start() { const p = a.play(); ramp(0.8); return p; },
      stop() { ramp(0, () => a.pause()); },
      pause() { a.pause(); },
      resume() { return a.play(); },
    };
  }

  const getEngine = () => {
    if (!engine) engine = cfg && cfg.sound ? fileEngine(cfg.sound) : proceduralEngine();
    return engine;
  };

  /* ---------------- Playing, with the "needs a tap" fallback ---------------- */
  let armed = false;
  function arm() {
    if (armed) return;
    armed = true;
    const go = () => {
      armed = false;
      ["pointerdown", "keydown", "touchend", "click"].forEach((e) => document.removeEventListener(e, go, true));
      if (wanted) play();
    };
    ["pointerdown", "keydown", "touchend", "click"].forEach((e) => document.addEventListener(e, go, true));
  }

  async function play() {
    const eng = getEngine();
    if (!eng) { setUi("off"); return; }
    try { await Promise.race([eng.start(), new Promise((r) => setTimeout(r, 400))]); } catch (e) {}
    if (eng.running()) setUi("on");
    else { setUi("tap"); arm(); }
  }

  function setOn(on) {
    wanted = on;
    store.set(on ? "on" : "off");
    if (on) play();
    else { if (engine) engine.stop(); setUi("off"); }
  }

  document.addEventListener("visibilitychange", () => {
    if (!engine || !wanted) return;
    if (document.hidden) engine.pause();
    else engine.resume && engine.resume();
  });

  /* ---------------- Speaker button ---------------- */
  const ICON_ON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>';
  const ICON_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';

  function setUi(state) {
    if (!btn) return;
    btn.dataset.state = state;
    btn.innerHTML = (state === "on" ? ICON_ON : state === "tap" ? ICON_ON : ICON_OFF) +
      '<span class="sound-hint">' + (state === "tap" ? "Tap to hear the wild" : "") + "</span>";
    btn.setAttribute("aria-pressed", state === "on" || state === "tap" ? "true" : "false");
    btn.setAttribute("aria-label", state === "off" ? "Turn nature sound on" : "Turn nature sound off");
  }

  function buildButton() {
    btn = document.createElement("button");
    btn.className = "sound-btn";
    btn.type = "button";
    btn.addEventListener("click", () => {
      const on = btn.dataset.state === "off";
      setOn(on);
    });
    document.body.appendChild(btn);
    setUi("off");
  }

  /* ---------------- Entry screen on the home page ---------------- */
  window.__ambientHold = function (done) {
    const pre = document.getElementById("preloader");
    if (!pre || session.get(GATE)) return false;
    session.set(GATE, "1");
    let finished = false;
    const finish = () => { if (!finished) { finished = true; done(); } };

    Promise.race([cfgPromise, new Promise((r) => setTimeout(r, 1500))]).then(() => {
      if (cfg && cfg.sound_default === "off") { finish(); return; }
      const box = document.createElement("div");
      box.className = "enter-choice";
      const withSound = document.createElement("button");
      withSound.type = "button"; withSound.className = "enter-btn primary"; withSound.textContent = "Enter with sound";
      const quiet = document.createElement("button");
      quiet.type = "button"; quiet.className = "enter-btn"; quiet.textContent = "Enter quietly";
      box.append(withSound, quiet);
      const mark = pre.querySelector(".preloader-mark");
      (mark || pre).appendChild(box);
      pre.classList.add("ask");
      withSound.addEventListener("click", () => { setOn(true); finish(); });
      quiet.addEventListener("click", () => { setOn(false); finish(); });
      setTimeout(finish, 12000); // nobody is ever stuck behind the entry screen
    });
    return true;
  };

  document.addEventListener("DOMContentLoaded", () => {
    cfgPromise.then(() => {
      if (cfg.sound_default === "off") return;
      buildButton();
      if (engine && engine.running()) setUi("on");
      else if (wanted) { setUi("tap"); play(); } // returning visitor: resume; one tap unlocks it if the browser blocks
    });
  });
})();
