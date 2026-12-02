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
