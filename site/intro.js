// Fig. 1: one map, two planners, one timeline. Made-up probabilities; the real runs come later.
const NS = "http://www.w3.org/2000/svg";
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const C = 20, X0 = 20, Y0 = 60, NX = 30, NY = 9;
const TRUCK = { x: 262, y: 64, w: 136, h: 34 };
const SHADOW = { x: 330, y: 170, s: 38, peak: 0.36 };
const V = 112, T_END = 5.4;            // car speed (px/s), timeline length (s)
const RISK_STRAIGHT = 0.11, RISK_SWERVE = 0.38, METER_MAX = 0.4;
const STOP_X = 219;                    // car center when it brakes before the first wall
const SWERVE = "M40 150 C140 150 170 80 240 80 L440 80 C500 80 540 150 600 150";
const STRAIGHT = "M40 150 L600 150";
const pct = (r) => `${Math.round(r * 100)}%`;

function p(x, y) {
  let v = SHADOW.peak * Math.exp(-((x - SHADOW.x) ** 2 + (y - SHADOW.y) ** 2) / (2 * SHADOW.s ** 2));
  if (x > 260 && x < 400 && y > 60 && y < 100) v = Math.max(v, 0.04);
  const n = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
  return Math.max(v, 0.004 + 0.012 * n);
}
const shade = (q) => `rgba(28,33,39,${Math.min(1, q * 2.6).toFixed(3)})`;
const el = (tag, attrs, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};
const html = (tag, cls, parent, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
};

// What each setting does on this map.
function thresholdPlan(tau) {
  if (tau < 0.04) return { d: STRAIGHT, stopX: STOP_X, end: "stop",
    done: `Stopped. At τ = ${tau} the truck and the blob are both walls, so no route is left.` };
  if (tau < 0.36) return { d: SWERVE, stopX: 245, end: "crash",
    done: `Hit the truck. Its cells read 4%, under τ = ${tau}, so they counted as empty road.` };
  return { d: STRAIGHT, stopX: null, end: "goal",
    done: `Reached the goal through cells rated up to 36%. Nothing in τ = ${tau} says what risk it took.` };
}
function budgetPlan(delta) {
  if (delta < RISK_STRAIGHT) return { d: STRAIGHT, stopX: STOP_X, end: "stop", risk: 0,
    done: `Stopped. Both routes cost more than δ = ${pct(delta)} (${pct(RISK_STRAIGHT)} straight, ${pct(RISK_SWERVE)} past the truck).` };
  return { d: STRAIGHT, stopX: null, end: "goal", risk: RISK_STRAIGHT,
    done: `Reached the goal with ${pct(RISK_STRAIGHT)} risk, under δ = ${pct(delta)}. The route past the truck would cost ${pct(RISK_SWERVE)}.` };
}

function panel(root, title, cls) {
  const wrap = html("div", `ip ${cls}`, root);
  const head = html("div", "ip-head", wrap);
  html("span", "ip-title", head, title);
  const status = html("span", "ip-status", head);
  status.setAttribute("aria-live", "polite");
  const svg = el("svg", { viewBox: "0 40 640 220", role: "img", "aria-label": `${title} on the example map` }, wrap);
  el("rect", { x: X0, y: Y0, width: NX * C, height: NY * C, fill: "#fff" }, svg);
  const cells = [];
  for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) {
    const q = p(X0 + (i + 0.5) * C, Y0 + (j + 0.5) * C);
    cells.push({ q, r: el("rect", { x: X0 + i * C, y: Y0 + j * C, width: C, height: C, class: "ic", fill: shade(q) }, svg) });
  }
  for (const y of [Y0, Y0 + NY * C]) el("line", { x1: X0, x2: X0 + NX * C, y1: y, y2: y, stroke: "#585858", "stroke-width": 2 }, svg);
  const lab = (x, y, t, c = "") => { const e = el("text", { x, y, class: `il ${c}` }, svg); e.textContent = t; return e; };
  lab(24, 54, "start");
  lab(580, 54, "goal");
  el("path", { d: "M600 136 V166 M600 136 h14 l-4 6 l4 6 h-14", stroke: "#1c2127", fill: "none", "stroke-width": 2 }, svg);
  const truth = el("g", { class: "truth-g" }, svg);
  el("rect", { x: TRUCK.x, y: TRUCK.y, width: TRUCK.w, height: TRUCK.h, rx: 4, class: "truth" }, truth);
  el("text", { x: TRUCK.x + TRUCK.w / 2, y: 86, class: "il truth-l mid" }, truth).textContent = "real truck";
  const shadowT = el("g", { class: "truth-g" }, svg);
  el("text", { x: SHADOW.x, y: 254, class: "il truth-l mid" }, shadowT).textContent = "shadow, nothing there";
  const plan = el("path", { class: "plan" }, svg);
  const trailP = el("path", { class: "trail" }, svg);
  const car = el("g", { class: "car" }, svg);
  el("rect", { x: -15, y: -8, width: 30, height: 16, rx: 3 }, car);
  const crash = el("path", { d: "M-9 -9 L9 9 M9 -9 L-9 9", class: "crash", transform: "translate(260 80)" }, svg);
  return { wrap, svg, cells, status, truth, shadowT, plan, trailP, car, crash, lab };
}

export function mountIntro(box) {
  const stage = box.querySelector(".intro-stage");
  const A = panel(stage, "Threshold planner", "thr");
  const B = panel(stage, "Risk-budget planner", "rsk");
  const meterRow = html("div", "intro-gauge", B.wrap);
  html("span", null, meterRow, "Risk spent");
  const bar = html("div", "ig-bar", meterRow), fill = html("div", "ig-fill", bar), mark = html("div", "ig-mark", bar);
  const markLab = html("span", "ig-mlab", mark);
  const val = html("span", "ig-val", meterRow, "0%");
  const ghost = el("path", { d: SWERVE, class: "ghost" }, null);
  B.svg.insertBefore(ghost, B.plan);
  const ghostLab = B.lab(470, 74, "", "ghost-l");

  // Controls: timeline, settings, truth toggle.
  const ctl = box.querySelector(".intro-ctl");
  const tl = html("div", "tl", null);
  box.insertBefore(tl, ctl);
  const play = html("button", "tl-play", tl, "Play"); play.type = "button";
  const track = html("div", "tl-track", tl);
  const slider = html("input", null, track);
  Object.assign(slider, { type: "range", min: 0, max: T_END, step: 0.02, value: 0 });
  slider.setAttribute("aria-label", "Time");
  const ticks = html("div", "tl-ticks", track);
  const clock = html("output", "tl-clock", tl, "0.0 s");
  const sets = html("div", "settings", ctl);
  const choice = (label, opts, init, fmt) => {
    const g = html("div", "set", sets);
    html("span", "set-l", g, label);
    const bs = opts.map((o) => { const b = html("button", null, g, fmt(o)); b.type = "button"; b.dataset.v = o; b.setAttribute("aria-pressed", String(o === init)); return b; });
    return { bs };
  };
  const tauC = choice("Threshold τ", [0.02, 0.1, 0.4], 0.1, String);
  const delC = choice("Budget δ", [0.05, 0.15, 0.3], 0.15, pct);
  const truthL = html("label", "truth-t", sets);
  const truthBox = html("input", null, truthL); truthBox.type = "checkbox";
  truthL.append(" Show what is really there");
  const readout = box.querySelector(".intro-read");

  let tau = 0.1, delta = 0.15, t = 0, raf = 0, playing = false, last = 0;
  let PA, PB;

  // Cumulative risk along the straight route, shaped by the cell probabilities it crosses.
  const H = [0];
  for (let x = 41; x <= 600; x++) H.push(H[H.length - 1] + p(x, 150));
  const riskAlong = (x) => RISK_STRAIGHT * H[Math.max(0, Math.min(H.length - 1, Math.round(x - 40)))] / H[H.length - 1];

  function stopDist(path, stopX) {
    const L = path.getTotalLength();
    if (stopX == null) return L;
    for (let s = 0; s < L; s++) if (path.getPointAtLength(s).x >= stopX) return s;
    return L;
  }
  function setup() {
    PA = thresholdPlan(tau); PB = budgetPlan(delta);
    for (const [P, X] of [[PA, A], [PB, B]]) {
      X.plan.setAttribute("d", P.d); X.trailP.setAttribute("d", P.d);
      P.len = X.plan.getTotalLength(); P.stop = stopDist(X.plan, P.stopX); P.tEnd = P.stop / V;
    }
    A.cells.forEach(({ q, r }) => r.setAttribute("fill", q > tau ? "#1c2127" : "#ffffff"));
    ghostLab.textContent = `${pct(RISK_SWERVE)} ${RISK_SWERVE > delta ? ">" : "≤"} δ`;
    mark.style.left = `${(delta / METER_MAX) * 100}%`;
    markLab.textContent = `δ = ${pct(delta)}`;
    ticks.innerHTML = "";
    const tick = (time, text, cls, row) => {
      const b = html("button", `tl-tick ${cls}`, ticks, text); b.type = "button";
      const f = time / T_END;
      b.style.left = `${f * 100}%`;
      b.style.top = `${row * 25}px`;
      b.style.transform = f > 0.8 ? "translateX(-100%)" : f < 0.2 ? "none" : "translateX(-50%)";
      b.addEventListener("click", () => { pause(); render(time); });
    };
    const verbA = { stop: "stops", crash: "crashes", goal: "arrives" }[PA.end], verbB = { stop: "stops", goal: "arrives" }[PB.end];
    if (Math.abs(PA.tEnd - PB.tEnd) < 0.05 && verbA === verbB) tick(PA.tEnd, `both ${{ stops: "stop", arrives: "arrive" }[verbA]}`, "both", 0);
    else {
      tick(PA.tEnd, `threshold ${verbA}`, "thr", 0);
      tick(PB.tEnd, `budget ${verbB}`, "rsk", 1);
    }
    render(Math.min(t, T_END));
  }
  function placeCar(X, P, time) {
    const s = Math.min(V * time, P.stop);
    const a = X.plan.getPointAtLength(s), b = X.plan.getPointAtLength(Math.min(s + 1, P.len));
    X.car.setAttribute("transform", `translate(${a.x} ${a.y}) rotate(${Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI})`);
    X.trailP.style.strokeDasharray = `${s} ${P.len + 10}`;
    return { a, done: time >= P.tEnd - 1e-6 };
  }
  function render(time) {
    t = time;
    slider.value = t;
    clock.textContent = `${t.toFixed(1)} s`;
    const a = placeCar(A, PA, t), b = placeCar(B, PB, t);
    const crashed = PA.end === "crash" && a.done;
    const showTruth = truthBox.checked || t >= T_END - 1e-6;
    A.crash.classList.toggle("on", crashed);
    A.truth.classList.toggle("on", showTruth || crashed);
    B.truth.classList.toggle("on", showTruth);
    A.shadowT.classList.toggle("on", showTruth);
    B.shadowT.classList.toggle("on", showTruth);
    A.status.textContent = a.done ? PA.done : "Driving. Stated risk: none.";
    A.wrap.dataset.end = a.done ? PA.end : "";
    const spent = PB.risk ? riskAlong(b.a.x) : 0;
    fill.style.width = `${(spent / METER_MAX) * 100}%`;
    val.textContent = pct(spent);
    B.status.textContent = b.done ? PB.done : `Driving. Risk spent ${pct(spent)} of δ = ${pct(delta)}.`;
    B.wrap.dataset.end = b.done ? PB.end : "";
    play.textContent = playing ? "Pause" : t >= T_END - 1e-6 ? "Replay" : "Play";
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const nt = Math.min(T_END, t + dt);
    if (nt >= T_END) playing = false;
    render(nt);
    if (playing) raf = requestAnimationFrame(frame);
  }
  function start() { cancelAnimationFrame(raf); if (t >= T_END - 1e-6) t = 0; playing = true; last = performance.now(); render(t); raf = requestAnimationFrame(frame); }
  function pause() { playing = false; cancelAnimationFrame(raf); render(t); }
  play.addEventListener("click", () => (playing ? pause() : start()));
  slider.addEventListener("input", () => { playing = false; cancelAnimationFrame(raf); render(+slider.value); });
  const bind = ({ bs }, set) => bs.forEach((b) => b.addEventListener("click", () => {
    bs.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    set(+b.dataset.v); t = 0; playing = false; cancelAnimationFrame(raf); setup(); if (!REDUCED) start();
  }));
  bind(tauC, (v) => { tau = v; });
  bind(delC, (v) => { delta = v; });
  truthBox.addEventListener("change", () => render(t));

  // Tap or hover any cell to read its probability.
  for (const X of [A, B]) {
    const read = (e) => {
      const pt = X.svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      const m = pt.matrixTransform(X.svg.getScreenCTM().inverse());
      const i = Math.floor((m.x - X0) / C), j = Math.floor((m.y - Y0) / C);
      if (i < 0 || j < 0 || i >= NX || j >= NY) return;
      const q = X.cells[i * NY + j].q;
      readout.textContent = `Cell under the pointer: occupied with probability ${(q * 100).toFixed(q < 0.1 ? 1 : 0)}%.` +
        (X === A ? ` At τ = ${tau} the threshold planner treats it as ${q > tau ? "a wall" : "empty road"}.` : " The budget planner keeps this number.");
    };
    X.svg.addEventListener("pointermove", read);
    X.svg.addEventListener("pointerdown", read);
  }

  setup();
  const io = new IntersectionObserver((es) => {
    if (es[0].isIntersecting) { io.disconnect(); if (!REDUCED) start(); }
  }, { threshold: 0.35 });
  io.observe(box);
}
