import { initCharts, harder } from "./charts.js";
import { mountIntro } from "./intro.js";

const introBox = document.getElementById("intro");
if (introBox) { try { mountIntro(introBox); } catch (e) { console.error(e); } }

document.querySelectorAll(".tabs button[data-hset]").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll(".tabs button[data-hset]").forEach((x) => x.setAttribute("aria-selected", x === b ? "true" : "false"));
  harder(b.dataset.hset);
}));

const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Threshold demo: a fixed probability field; cells above tau become walls.
(function thresholdDemo() {
  const svg = document.getElementById("thr-svg");
  if (!svg) return;
  const input = document.getElementById("thr"), out = document.getElementById("thr-val");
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



// Summary cards fade in once.
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.3 });
document.querySelectorAll(".card").forEach((c, i) => { c.style.transitionDelay = `${i * 90}ms`; io.observe(c); });

const viewers = new Map();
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


// The risk budget constraint, typeset with KaTeX; tap a term to highlight and explain it.
(async function eqx() {
  const box = document.getElementById("eqx");
  if (!box) return;
  const { default: katex } = await import("./vendor/katex/katex-module.js");
  const TEX = String.raw`\htmlClass{t t-plan}{\sum_{k=0}^{N-1} G(f_k)\,\Delta s_k} + \htmlClass{t t-rtg}{R(f_N)} \le \htmlClass{t t-budget}{-\log(1-\delta)} - \htmlClass{t t-spent}{H_{\text{spent}}}`;
  // on phones, break after R(f_N) so the equation stays large instead of overflowing
  const [lhs, rhs] = TEX.split(" \\le ");
  const narrow = matchMedia("(max-width: 560px)").matches;
  const tex = narrow ? String.raw`\begin{aligned}&${lhs}\\ &\le ${rhs}\end{aligned}` : TEX;
  katex.render(tex, document.getElementById("eqx-math"), { displayMode: true, throwOnError: false, trust: (c) => c.command === "\\htmlClass" });
  const INFO = {
    plan: ["Hazard of the next 4 s", "The plan's 20 steps of 0.2 s. G is hazard per meter at the car's front edge f\u2096, built from the occupancy probabilities with nearby cells counted as one object; \u0394s\u2096 is the distance driven in step k."],
    rtg: ["Hazard still ahead", "R is the least hazard from where the plan ends to the goal. Without it the plan could spend the whole budget and leave nothing to finish the drive."],
    budget: ["The budget you choose", "\u03b4 is the collision probability allowed for the whole drive. A path with total hazard H collides with probability 1 \u2212 e\u207b\u1d34, so \u03b4 = 0.05 gives a hazard budget of 0.051."],
    spent: ["Hazard already driven", "Everything spent since the start is subtracted, so replanning every 0.2 s never spends \u03b4 twice. When no plan fits what is left, the car brakes."],
  };
  const terms = [...box.querySelectorAll(".eqx-math .t")];
  const name = box.querySelector(".eqx-name"), text = box.querySelector(".eqx-text"), count = box.querySelector(".eqx-count");
  let idx = 0, auto = null;
  const key = (t) => [...t.classList].find((c) => c.startsWith("t-")).slice(2);
  const select = (i) => {
    idx = (i + terms.length) % terms.length;
    terms.forEach((t, k) => { t.classList.toggle("sel", k === idx); t.setAttribute("aria-pressed", String(k === idx)); });
    [name.textContent, text.textContent] = INFO[key(terms[idx])];
    count.textContent = `${idx + 1} of ${terms.length}`;
  };
  const stop = () => { if (auto) { clearInterval(auto); auto = null; } };
  terms.forEach((t, k) => {
    t.setAttribute("role", "button");
    t.setAttribute("tabindex", "0");
    t.setAttribute("aria-label", INFO[key(t)][0]);
    t.addEventListener("click", () => { stop(); select(k); });
    t.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); stop(); select(k); } });
  });
  box.querySelectorAll(".eqx-nav button").forEach((b) => b.addEventListener("click", () => { stop(); select(idx + +b.dataset.step); }));
  select(2);
  if (!REDUCED) {
    const io2 = new IntersectionObserver((es) => {
      if (es[0].isIntersecting) {
        io2.disconnect();
        let n = 0;
        select(0);
        auto = setInterval(() => { if (++n >= terms.length) return stop(); select(idx + 1); }, 3500);
      }
    }, { threshold: 0.6 });
    io2.observe(box);
  }
})();

// Real-scene cases: the tab swaps the camera photo, the one-line outcome and the viewer.
const CASES = {
  82: ["Scene-0013. The route to the goal crosses 9 cells that FB-OCC rates 5\u201335% occupied; the labels show nothing there. At \u03c4 = 0.05 those cells are walls, so both threshold planners stop after 3 m. The risk MPC rates the whole drive a 12% risk, within its budget, and reaches the goal. This is the most common outcome: 290 of 1,536 goals.",
       "Both threshold planners stop; the risk MPC reaches the goal"],
  506: ["Scene-0092. FB-OCC rates the parked truck under 3% where the threshold planners hit it, so at \u03c4 = 0.05 it is open road. After calibration the same cells read 14\u201319%, and the risk MPC stops short instead of spending its budget on the truck. This happened on 17 of 1,536 goals.",
        "Both threshold planners hit the truck; the risk MPC stops short"],
  1630: ["Scene-0277. FB-OCC rates a wall about 1% occupied, so both threshold planners clip it on the way to the goal. After calibration the wall reads 10\u201315%, and the risk MPC keeps clear and reaches the goal. This happened on 3 of 1,536 goals.",
         "Both threshold planners clip the wall; the risk MPC reaches the goal"],
  173: ["Scene-0015. The risk MPC can fail too. It drives through cells it rates 32\u201341% occupied, judges the whole drive a 15% risk (just inside its budget), and clips a real obstacle. Both threshold planners stop. This happened on 28 of 1,536 goals.",
        "The risk MPC clips an obstacle; both threshold planners stop"],
};
let current = "82", FRAMES = {};
fetch("img/frames/times.json").then((r) => r.json()).then((t) => { FRAMES = t; });
document.getElementById("case-slot").addEventListener("simtime", (e) => {
  const t = e.detail, times = FRAMES[current] || [0];
  let k = 0;
  while (k + 1 < times.length && times[k + 1] <= t + 1e-6) k++;
  const src = `img/frames/${current}/${String(k).padStart(2, "0")}.jpg`;
  const img = document.getElementById("case-cam");
  if (!img.src.endsWith(src)) img.src = src;
  document.getElementById("case-clock").textContent = `${t.toFixed(1)} s`;
});
function showCase(id) {
  const [text, title] = CASES[id];
  current = id;
  document.getElementById("case-cam").src = `img/frames/${id}/00.jpg`;
  document.getElementById("case-text").textContent = text;
  const slot = document.getElementById("case-slot");
  slot.dataset.src = `data/val_${id}.json`;
  slot.dataset.title = title;
  mount(slot, true);
}
document.querySelectorAll(".case-tabs button").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll(".case-tabs button").forEach((x) => x.setAttribute("aria-selected", x === b ? "true" : "false"));
  showCase(b.dataset.case);
}));
{
  const [text, title] = CASES[82];
  document.getElementById("case-text").textContent = text;
  document.getElementById("case-slot").dataset.title = title;
}
