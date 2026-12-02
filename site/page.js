import { initCharts, stage2, harder } from "./charts.js";

document.querySelectorAll(".tabs button[data-hset]").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll(".tabs button[data-hset]").forEach((x) => x.setAttribute("aria-selected", x === b ? "true" : "false"));
  harder(b.dataset.hset);
}));

const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Summary cards fade in once.
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.3 });
document.querySelectorAll(".card").forEach((c, i) => { c.style.transitionDelay = `${i * 90}ms`; io.observe(c); });

// Network tabs switch the stage 2 charts and the stage 2 viewers.
const viewers = new Map();
document.querySelectorAll(".tabs button[data-net]").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll(".tabs button[data-net]").forEach((x) => x.setAttribute("aria-selected", x === b ? "true" : "false"));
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
