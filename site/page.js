import { initCharts, stage2 } from "./charts.js";

const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Summary cards fade in once.
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.3 });
document.querySelectorAll(".card").forEach((c, i) => { c.style.transitionDelay = `${i * 90}ms`; io.observe(c); });

// Threshold demo: a fixed probability field; cells above tau become walls.
(function thresholdDemo() {
  const svg = document.getElementById("thr-svg"), input = document.getElementById("thr"), out = document.getElementById("thr-val");
  const NS = "http://www.w3.org/2000/svg", nx = 16, ny = 10, cs = 20;
  // two blobs: a faint wide one (p up to 0.35) and a solid small one (p up to 0.9)
  const p = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const a = 0.35 * Math.exp(-((i - 5) ** 2 + (j - 4) ** 2) / 6);
    const b = 0.9 * Math.exp(-((i - 11.5) ** 2 + (j - 6.5) ** 2) / 2.2);
    p.push(Math.min(0.95, Math.max(a, b)));
  }
  const cells = [], labels = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const r = document.createElementNS(NS, "rect");
    r.setAttribute("x", i * cs); r.setAttribute("y", j * cs); r.setAttribute("width", cs - 1); r.setAttribute("height", cs - 1);
    r.style.transition = REDUCED ? "" : "fill 200ms";
    svg.appendChild(r); cells.push(r);
  }
  for (const [i, j, t] of [[5, 2.2, "0.35"], [11.5, 8.6, "0.90"]]) {
    const tx = document.createElementNS(NS, "text");
    tx.setAttribute("x", i * cs + cs / 2); tx.setAttribute("y", j * cs + cs / 2 + 4); tx.setAttribute("text-anchor", "middle");
    tx.setAttribute("style", "font:600 13.5px system-ui;fill:#1c2127;stroke:#fff;stroke-width:3px;paint-order:stroke"); tx.textContent = "p=" + t;
    labels.push(tx); svg.appendChild(tx);
  }
  const path = document.createElementNS(NS, "path");
  path.setAttribute("fill", "none"); path.setAttribute("stroke", "#0072B2"); path.setAttribute("stroke-width", "4"); path.setAttribute("stroke-linecap", "round");
  svg.appendChild(path);
  const draw = () => {
    const tau = +input.value; out.textContent = tau.toFixed(2);
    cells.forEach((r, k) => {
      const v = p[k];
      r.setAttribute("fill", v > tau ? "#2b3036" : `rgba(43,48,54,${(v * 0.55).toFixed(3)})`);
    });
    // straight path through the faint blob if it is "free", else route above it
    const faintBlocked = 0.35 > tau;
    path.setAttribute("d", faintBlocked ? "M0,90 C35,90 45,12 95,12 L135,12 C185,12 190,90 230,90 L320,90" : "M0,90 L320,90");
  };
  input.addEventListener("input", draw);
  draw();
})();

// Budget meter: fills like hazard being spent along a drive, then resets.
(function meter() {
  const fill = document.getElementById("meter-fill");
  if (REDUCED) { fill.style.width = "62%"; return; }
  const steps = [0, 8, 9, 22, 41, 44, 58, 61, 62];
  // fills once, like hazard spent over one drive, when the reader reaches it
  fill.style.transformOrigin = "left";
  fill.style.width = "100%";
  fill.style.transform = "scaleX(0)";
  const run = () => fill.animate(steps.map((w) => ({ transform: `scaleX(${w / 100})` })), { duration: 3200, easing: "linear", fill: "forwards" });
  const mo = new IntersectionObserver((es) => { if (es[0].isIntersecting) { mo.disconnect(); run(); } }, { threshold: 0.6 });
  mo.observe(fill);
})();

// Network tabs switch the stage 2 charts and the stage 2 viewers.
const viewers = new Map();
document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll(".tabs button").forEach((x) => x.setAttribute("aria-selected", x === b ? "true" : "false"));
  const net = b.dataset.net;
  stage2(net);
  document.querySelectorAll(".sim-slot[data-net]").forEach((slot) => {
    slot.dataset.src = slot.dataset.src.replace(/stage2_(lidar|fbocc)_/, `stage2_${net}_`);
    if (!slot.dataset.titleLidar) slot.dataset.titleLidar = slot.dataset.title;
    slot.dataset.title = net === "lidar" ? slot.dataset.titleLidar : slot.dataset.titleFbocc;
    mount(slot, true);
  });
}));

let mountSimViewer = null;
async function mount(slot, force) {
  if (!mountSimViewer) return;
  if (viewers.has(slot) && !force) return;
  slot.innerHTML = "";
  const runs = (slot.dataset.runs || "").split(",").filter(Boolean).map((s) => { const [planner, param] = s.split(":"); return { planner, param: +param }; });
  viewers.set(slot, mountSimViewer(slot, { src: slot.dataset.src, title: slot.dataset.title, defaultRuns: runs }));
}

(async () => {
  try {
    ({ mountSimViewer } = await import("./viewer.js"));
    document.querySelectorAll(".sim-slot").forEach((s) => mount(s));
  } catch (e) {
    document.querySelectorAll(".sim-slot").forEach((s) => { s.innerHTML = '<p class="small">Simulation viewer failed to load.</p>'; });
    console.error(e);
  }
})();

initCharts().catch((e) => console.error(e));

// Interactive MPC equation: tap a term to highlight it and explain it.
(function eqx() {
  const box = document.getElementById("eqx");
  if (!box) return;
  const INFO = {
    vars: ["Decision variables", "Acceleration a and steering angle \u03c6 at each of the 20 steps of 0.2 s, so the plan looks 4 s ahead. Only the first step is driven, then the problem is solved again."],
    route: ["Route cost", "C is a Dijkstra cost-to-go on the planner's own map: meters left to the goal, with extra cost near obstacles. Summing it over the plan, and weighting the last step by 5, pulls the car toward the goal."],
    smooth: ["Smooth, gentle inputs", "Small penalties on acceleration, steering and on changes between steps keep the motion drivable instead of jerky."],
    dyn: ["Vehicle model", "A kinematic bicycle: position, heading and speed at the rear axle, integrated with RK4. Every planner uses the same model."],
    plan: ["Hazard of the 4 s plan", "G is hazard per meter at the car's front edge, built from the occupancy probabilities with nearby cells counted as one object. Summing G times distance gives the plan's hazard H; its collision probability is 1 \u2212 e^(\u2212H)."],
    rtg: ["Hazard still ahead", "R is the least hazard from the end of the plan to the goal. Without it the plan could spend the whole budget and leave nothing to finish the drive."],
    budget: ["The budget you choose", "\u03b4 is the collision probability allowed for the whole drive. \u03b4 = 0.05 gives a hazard budget of 0.051. This is the one number a user sets."],
    spent: ["Hazard already driven", "Everything spent since the start is subtracted, so replanning every 0.2 s never spends \u03b4 twice. When no plan fits what is left, the car brakes."],
    lim: ["Limits", "Speed 0 to 10 m/s, acceleration \u22126 to 2.5 m/s\u00b2, steering within 0.5 rad."],
    clear: ["Baseline: stay clear of the thresholded map", "The baselines mark every cell with p > \u03c4 as a wall. SPARROWS-style checks three disks covering the car at each step; ARMTD-style checks disks covering one box over each step's swept footprint."],
    radius: ["Disk radius", "Each disk must be farther from the nearest wall than its radius plus 0.2 m. Nothing here says how risky the path is: on the synthetic roads \u03c4 = 0.05 gave 0.3% collision risk and \u03c4 = 0.5 gave 36%."],
  };
  const name = box.querySelector(".eqx-name"), text = box.querySelector(".eqx-text"), count = box.querySelector(".eqx-count");
  let mode = "risk", idx = 0, auto = null;
  const terms = () => [...box.querySelectorAll(".t")].filter((t) => !t.closest("[hidden]"));
  const select = (i) => {
    const ts = terms();
    idx = (i + ts.length) % ts.length;
    box.querySelectorAll(".t").forEach((t) => t.classList.remove("sel"));
    const t = ts[idx];
    t.classList.add("sel");
    box.classList.add("has-sel");
    const [n, d] = INFO[t.dataset.t];
    name.textContent = n;
    text.textContent = d;
    count.textContent = `${idx + 1} of ${ts.length}`;
  };
  const stop = () => { if (auto) { clearInterval(auto); auto = null; } };
  box.querySelectorAll(".t").forEach((t) => t.addEventListener("click", () => { stop(); select(terms().indexOf(t)); }));
  box.querySelectorAll(".eqx-nav button").forEach((b) => b.addEventListener("click", () => { stop(); select(idx + +b.dataset.step); }));
  box.querySelectorAll(".eqx-mode button").forEach((b) => b.addEventListener("click", () => {
    stop();
    mode = b.dataset.mode;
    box.querySelectorAll(".eqx-mode button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    box.classList.toggle("base", mode === "base");
    box.querySelector(".risk-only").hidden = mode !== "risk";
    box.querySelector(".base-only").hidden = mode === "risk";
    const first = box.querySelector(mode === "risk" ? '[data-t="plan"]' : '[data-t="clear"]');
    select(terms().indexOf(first));
  }));
  // walk through the terms once when the reader reaches the equation
  select(terms().indexOf(box.querySelector('[data-t="budget"]')));
  if (!REDUCED) {
    const io2 = new IntersectionObserver((es) => {
      if (es[0].isIntersecting && auto === null) {
        io2.disconnect();
        let n = 0;
        select(0);
        auto = setInterval(() => { if (++n >= terms().length) return stop(); select(idx + 1); }, 3200);
      }
    }, { threshold: 0.6 });
    io2.observe(box);
  }
})();
