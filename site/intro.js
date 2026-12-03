// Opening illustration: the same map planned on with a threshold and with a risk budget.
// Made-up numbers; the real runs come later on the page.
const NS = "http://www.w3.org/2000/svg";
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const TAU = 0.1, DELTA = 0.15, RISK_FINAL = 0.11, GHOST_RISK = 0.38;
const C = 20, X0 = 20, Y0 = 60, NX = 30, NY = 9;
const TRUCK = { x: 262, y: 64, w: 136, h: 34 };
const SHADOW = { x: 330, y: 170, s: 35, peak: 0.36 };

function p(x, y) {
  const r2 = (x - SHADOW.x) ** 2 + (y - SHADOW.y) ** 2;
  let v = SHADOW.peak * Math.exp(-r2 / (2 * SHADOW.s ** 2));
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

const STAGES = [
  ["The map", "An occupancy network rates each cell's chance of holding an obstacle; darker is more likely. The car drives left to right. The network is not always right, and the planner can't tell where it is wrong."],
  [`Threshold, τ = ${TAU}`, `The threshold planner rounds the map: cells above ${TAU} become walls, the rest become empty road. The dark blob blocks the lane, so it swerves into the faint strip, whose cells read 4%. That strip is a parked truck. Nothing in τ says how often this will happen.`],
  [`Risk budget, δ = ${DELTA}`, `The risk MPC keeps the probabilities and adds them up along each candidate drive. Going past the truck would cost ${Math.round(GHOST_RISK * 100)}%, over the budget. Straight through the blob costs ${Math.round(RISK_FINAL * 100)}%, under it. The blob was a shadow, and the car reaches the goal. δ is a collision probability, so it states the risk directly.`],
];

export function mountIntro(box) {
  const svg = el("svg", { viewBox: "0 38 640 234", role: "img", "aria-label": "Occupancy map with a threshold planner and a risk-budget planner" });
  box.querySelector(".intro-stage").appendChild(svg);
  el("rect", { x: X0, y: Y0, width: NX * C, height: NY * C, fill: "#fff", stroke: "#9aa3ac" }, svg);
  const cells = [];
  for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) {
    const cx = X0 + (i + 0.5) * C, cy = Y0 + (j + 0.5) * C, q = p(cx, cy);
    cells.push({ q, r: el("rect", { x: X0 + i * C, y: Y0 + j * C, width: C, height: C, class: "ic", fill: shade(q), "fill-opacity": 0 }, svg) });
  }
  for (const y of [Y0, Y0 + NY * C]) el("line", { x1: X0, x2: X0 + NX * C, y1: y, y2: y, stroke: "#585858", "stroke-width": 2 }, svg);
  const lab = (x, y, t, cls = "") => { const e = el("text", { x, y, class: `il ${cls}` }, svg); e.textContent = t; return e; };
  lab(24, 52, "start");
  lab(580, 52, "goal");
  el("path", { d: "M600 136 V166 M600 136 h14 l-4 6 l4 6 h-14", stroke: "#1c2127", fill: "none", "stroke-width": 2 }, svg);

  const truck = el("rect", { x: TRUCK.x, y: TRUCK.y, width: TRUCK.w, height: TRUCK.h, rx: 4, class: "truth truck" }, svg);
  const truckLab = lab(TRUCK.x + TRUCK.w / 2, 56, "parked truck", "truth-l mid");
  const shadowLab = lab(SHADOW.x, 262, "shadow: nothing here", "truth-l mid");

  const DT = "M40 150 C140 150 170 80 240 80 L440 80 C500 80 540 150 600 150";
  const ghost = el("path", { d: DT, class: "ghost" }, svg);
  const ghostLab = lab(470, 112, `${Math.round(GHOST_RISK * 100)}% > δ`, "ghost-l");
  const tPath = el("path", { d: DT, class: "trail thr" }, svg);
  const rPath = el("path", { d: "M40 150 L600 150", class: "trail rsk" }, svg);
  const car = el("g", { class: "car" }, svg);
  const body = el("rect", { x: -15, y: -8, width: 30, height: 16, rx: 3 }, car);
  const crash = el("g", { class: "crash", opacity: 0 }, svg);
  el("path", { d: "M-9 -9 L9 9 M9 -9 L-9 9", stroke: "#CC79A7", "stroke-width": 4, "stroke-linecap": "round" }, crash);

  const gauge = box.querySelector(".intro-gauge"), fill = gauge.querySelector(".ig-fill"), val = gauge.querySelector(".ig-val");
  gauge.querySelector(".ig-mark").style.left = `${(DELTA / 0.2) * 100}%`;
  const name = box.querySelector(".intro-name"), text = box.querySelector(".intro-text"), count = box.querySelector(".intro-count");

  // Hazard along the straight path, for the gauge.
  const H = [0];
  for (let x = 41; x <= 600; x++) H.push(H[H.length - 1] + p(x, 150));
  const riskAt = (x) => RISK_FINAL * H[Math.max(0, Math.min(H.length - 1, Math.round(x - 40)))] / H[H.length - 1];
  const setGauge = (r) => { fill.style.width = `${(r / 0.2) * 100}%`; fill.style.opacity = r > 0.002 ? 1 : 0; val.textContent = `${Math.round(r * 100)}%`; };

  let stage = 0, raf = 0, timer = 0, auto = false;
  const show = (e, on) => e.classList.toggle("on", on);
  const place = (path, len) => {
    const a = path.getPointAtLength(len), b = path.getPointAtLength(Math.min(len + 1, path.getTotalLength()));
    const ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    car.setAttribute("transform", `translate(${a.x} ${a.y}) rotate(${ang})`);
    return a;
  };
  const trail = (path, len) => { const L = path.getTotalLength(); path.style.strokeDasharray = `${len} ${L + 10}`; path.style.strokeDashoffset = 0; path.style.visibility = len > 0.5 ? "visible" : "hidden"; };
  function drive(path, stopX, onStep, done) {
    const L = path.getTotalLength();
    let stop = L;
    if (stopX != null) { for (let s = 0; s < L; s += 1) if (path.getPointAtLength(s).x >= stopX) { stop = s; break; } }
    const finish = () => { trail(path, stop); onStep(place(path, stop)); done(); };
    if (REDUCED) return finish();
    const t0 = performance.now(), dur = 2600 * stop / L;
    const tick = (now) => {
      const k = Math.min(1, (now - t0) / dur), s = stop * (1 - (1 - k) ** 2);
      trail(path, s); onStep(place(path, s));
      if (k < 1) raf = requestAnimationFrame(tick); else finish();
    };
    raf = requestAnimationFrame(tick);
  }

  function setStage(i) {
    cancelAnimationFrame(raf); clearTimeout(timer);
    stage = (i + STAGES.length) % STAGES.length;
    [name.textContent, text.textContent] = STAGES[stage];
    count.textContent = `${stage + 1} of ${STAGES.length}`;
    box.dataset.stage = stage;
    for (const e of [truck, truckLab, shadowLab, ghost, ghostLab]) show(e, false);
    crash.setAttribute("opacity", 0);
    trail(tPath, 0); trail(rPath, 0);
    tPath.style.opacity = stage === 1 ? 1 : 0;
    rPath.style.opacity = stage === 2 ? 1 : 0;
    gauge.hidden = stage !== 2;
    setGauge(0);
    cells.forEach(({ q, r }, k) => {
      r.style.transitionDelay = stage === 0 && !REDUCED ? `${(k / NY | 0) * 18}ms` : "0ms";
      r.setAttribute("fill-opacity", 1);
      r.setAttribute("fill", stage === 1 ? (q > TAU ? "#1c2127" : "#ffffff") : shade(q));
    });
    car.style.opacity = stage === 0 ? 0 : 1;
    body.setAttribute("class", stage === 1 ? "thr" : "rsk");
    place(stage === 1 ? tPath : rPath, 0);
    const next = () => { if (auto && stage < STAGES.length - 1) timer = setTimeout(() => setStage(stage + 1), REDUCED ? 0 : 3200); else auto = false; };
    const delay = REDUCED ? 0 : 900;
    if (stage === 0) { timer = setTimeout(next, REDUCED ? 0 : 1400); return; }
    if (stage === 1) timer = setTimeout(() => drive(tPath, 245, () => {}, () => {
      show(truck, true); show(truckLab, true);
      crash.setAttribute("transform", "translate(260 80)"); crash.setAttribute("opacity", 1);
      next();
    }), delay);
    if (stage === 2) timer = setTimeout(() => {
      show(ghost, true); show(ghostLab, true);
      timer = setTimeout(() => drive(rPath, null, (pt) => setGauge(riskAt(pt.x)), () => {
        show(truck, true); show(truckLab, true); show(shadowLab, true); next();
      }), REDUCED ? 0 : 900);
    }, delay);
  }

  box.querySelectorAll(".intro-nav button[data-step]").forEach((b) => b.addEventListener("click", () => { auto = false; setStage(stage + +b.dataset.step); }));
  box.querySelector(".intro-nav .replay").addEventListener("click", () => { auto = !REDUCED; setStage(0); });
  cells.forEach(({ r }) => r.setAttribute("fill-opacity", 0));
  [name.textContent, text.textContent] = STAGES[0];
  count.textContent = `1 of ${STAGES.length}`;
  const io = new IntersectionObserver((es) => {
    if (es[0].isIntersecting) { io.disconnect(); auto = !REDUCED; setStage(0); }
  }, { threshold: 0.5 });
  io.observe(box);
}
