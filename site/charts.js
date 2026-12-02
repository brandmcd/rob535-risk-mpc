// Small SVG charts drawn from data/summary.json. No dependencies.
const NS = "http://www.w3.org/2000/svg";
const COL = { risk: "#0072B2", sparrows: "#D55E00", armtd: "#009E73" };
const NAME = { risk: "Risk MPC (δ)", sparrows: "SPARROWS-style (τ)", armtd: "ARMTD-style (τ)" };
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

const pct = (v) => (v < 0.01 && v > 0 ? (100 * v).toFixed(2) : (100 * v).toFixed(1)) + "%";
const tickPct = (v) => +(100 * v).toFixed(1) + "%";

function ticks(lo, hi, n) {
  const step = Math.pow(10, Math.floor(Math.log10((hi - lo) / n)));
  const err = (hi - lo) / n / step;
  const s = step * (err >= 5 ? 10 : err >= 2 ? 5 : err >= 1.5 ? 2 : 1);
  const out = [];
  for (let t = Math.ceil(lo / s) * s; t <= hi + 1e-9; t += s) out.push(+t.toFixed(6));
  return out;
}

// series: [{key, color, label, pts: [{x, y, lo?, hi?, tip}], dashed?}]
function lineChart(host, { series, xlab, ylab, xmax, ymax, ymin = 0, ref, xfmt = (v) => v, yfmt = pct, legendRows }) {
  host.innerHTML = "";
  // draw at the container's own width so text stays 12-13 px on phones
  const W = Math.round(Math.min(680, Math.max(300, host.clientWidth || 640)));
  const H = Math.round(W < 480 ? W * 0.95 : W * 0.6);
  let rows = 1, lxw = 56;
  for (const s of series) { const w = 38 + s.label.length * 7.2; if (lxw + w > W - 16) { rows++; lxw = 56; } lxw += w; }
  const m = { l: 62, r: 16, t: 20 + rows * 22, b: 50 };
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, host);
  const X = (v) => m.l + (v / xmax) * (W - m.l - m.r);
  const Y = (v) => H - m.b - ((v - ymin) / (ymax - ymin)) * (H - m.t - m.b);
  const g = el("g", { class: "grid" }, svg), ax = el("g", { class: "axis" }, svg);
  for (const t of ticks(ymin, ymax, 5)) {
    el("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t) }, g);
    el("text", { x: m.l - 8, y: Y(t) + 4, "text-anchor": "end" }, ax).textContent = (yfmt === pct ? tickPct : yfmt)(t);
  }
  for (const t of ticks(0, xmax, 6)) el("text", { x: X(t), y: H - m.b + 18, "text-anchor": "middle" }, ax).textContent = xfmt(t);
  el("line", { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b }, ax);
  el("line", { x1: m.l, x2: m.l, y1: m.t, y2: H - m.b }, ax);
  el("text", { x: (m.l + W - m.r) / 2, y: H - 8, "text-anchor": "middle" }, ax).textContent = xlab;
  el("text", { x: 12, y: (m.t + H - m.b) / 2, transform: `rotate(-90 12 ${(m.t + H - m.b) / 2})`, "text-anchor": "middle" }, ax).textContent = ylab;
  if (ref) {
    const r = el("path", { class: "ref", d: `M${X(0)},${Y(0)} L${X(Math.min(xmax, ymax))},${Y(Math.min(xmax, ymax))}` }, svg);
    el("text", { x: X(Math.min(xmax, ymax)) - 4, y: Y(Math.min(xmax, ymax)) - 6, "text-anchor": "end" }, svg).textContent = ref;
  }
  // legend
  const lg = el("g", { class: "legend" }, svg);
  let lx = 56, ly = 16;
  for (const s of series) {
    const w = 26 + s.label.length * 7.2;
    if (lx + w + 12 > W - m.r) { lx = 56; ly += 22; }
    el("line", { x1: lx, x2: lx + 18, y1: ly, y2: ly, stroke: s.color, "stroke-width": 3, "stroke-dasharray": s.dashed ? "5 4" : "" }, lg);
    el("text", { x: lx + 24, y: ly + 4 }, lg).textContent = s.label;
    lx += w + 12;
  }
  const tip = el("g", { class: "tip", visibility: "hidden" }, svg);
  const tipBox = el("rect", { rx: 4, height: 24 }, tip), tipText = el("text", { y: 16, x: 8 }, tip);
  const show = (x, y, text) => {
    tipText.textContent = text;
    const w = text.length * 6.9 + 16;
    tipBox.setAttribute("width", w);
    const tx = Math.min(Math.max(x - w / 2, m.l), W - m.r - w), ty = Math.max(y - 34, 2);
    tip.setAttribute("transform", `translate(${tx},${ty})`);
    tip.setAttribute("visibility", "visible");
  };
  svg.addEventListener("pointerdown", (e) => { if (!e.target.classList.contains("hit")) tip.setAttribute("visibility", "hidden"); });
  const anims = [];
  for (const s of series) {
    const sg = el("g", { class: "series" }, svg);
    const d = s.pts.map((p, i) => `${i ? "L" : "M"}${X(p.x)},${Y(p.y)}`).join(" ");
    const path = el("path", { d, stroke: s.color, "stroke-dasharray": s.dashed ? "6 5" : "" }, sg);
    for (const p of s.pts) {
      if (p.lo != null) el("line", { x1: X(p.x), x2: X(p.x), y1: Y(p.lo), y2: Y(p.hi), stroke: s.color, "stroke-width": 1.5, opacity: 0.7 }, sg);
      const c = el("circle", { cx: X(p.x), cy: Y(p.y), r: 4.5, fill: s.dashed ? "#fff" : s.color, stroke: s.color, "stroke-width": 2 }, sg);
      const hit = el("circle", { class: "hit", cx: X(p.x), cy: Y(p.y), r: 16 }, sg);
      const on = () => show(X(p.x), Y(p.y), p.tip);
      hit.addEventListener("pointerenter", on);
      hit.addEventListener("pointerdown", on);
    }
    if (!s.dashed) anims.push(path);
    sg.style.opacity = REDUCED ? 1 : 0;
  }
  return () => {
    if (REDUCED) return;
    svg.querySelectorAll(".series").forEach((sg, i) => {
      sg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: i * 120, fill: "forwards" });
    });
    for (const p of anims) {
      const L = p.getTotalLength();
      p.animate([{ strokeDasharray: `${L} ${L}`, strokeDashoffset: L }, { strokeDasharray: `${L} ${L}`, strokeDashoffset: 0 }],
        { duration: 900, easing: "ease-out" });
    }
  };
}

function barChart(host, { groups, bars, ymax, ylab }) {
  host.innerHTML = "";
  const W = Math.round(Math.min(680, Math.max(300, host.clientWidth || 640))), narrow = W < 480, H = Math.round(narrow ? W * 0.95 : W * 0.53);
  // narrow screens: value labels run vertically, so leave room for them above the tallest bar
  const m = { l: 56, r: 12, t: narrow ? 72 : 38, b: 56 };
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, host);
  const Y = (v) => H - m.b - (v / ymax) * (H - m.t - m.b);
  const g = el("g", { class: "grid" }, svg), ax = el("g", { class: "axis" }, svg);
  for (const t of ticks(0, ymax, 5)) {
    el("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t) }, g);
    el("text", { x: m.l - 8, y: Y(t) + 4, "text-anchor": "end" }, ax).textContent = t.toFixed(2);
  }
  el("line", { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b }, ax);
  el("text", { x: 14, y: (m.t + H - m.b) / 2, transform: `rotate(-90 14 ${(m.t + H - m.b) / 2})`, "text-anchor": "middle" }, ax).textContent = ylab;
  const lg = el("g", { class: "legend" }, svg);
  let lx = m.l;
  for (const b of bars) {
    el("rect", { x: lx, y: 10, width: 14, height: 14, fill: b.color, rx: 2 }, lg);
    el("text", { x: lx + 20, y: 22 }, lg).textContent = b.label;
    lx += 20 + b.label.length * 7.2 + 18;
  }
  const gw = (W - m.l - m.r) / groups.length, bw = Math.min(44, (gw - (narrow ? 12 : 24)) / bars.length);
  const rects = [];
  groups.forEach((grp, gi) => {
    const x0 = m.l + gi * gw + (gw - bw * bars.length) / 2;
    el("text", { x: m.l + gi * gw + gw / 2, y: H - m.b + 18, "text-anchor": "middle" }, ax).textContent = grp.sub;
    // one network name under each run of groups that share it
    if (gi === 0 || groups[gi - 1].label !== grp.label) {
      let n = 1;
      while (groups[gi + n] && groups[gi + n].label === grp.label) n++;
      el("text", { x: m.l + gi * gw + (n * gw) / 2, y: H - m.b + 38, "text-anchor": "middle", style: "font-weight:600" }, ax).textContent = grp.label;
      if (gi > 0) el("line", { x1: m.l + gi * gw, x2: m.l + gi * gw, y1: H - m.b, y2: H - m.b + 42 }, ax);
    }
    bars.forEach((b, bi) => {
      const v = grp.values[bi];
      if (v == null) return;
      const r = el("rect", { x: x0 + bi * bw + 2, width: bw - 4, y: Y(v), height: Y(0) - Y(v), fill: b.color, rx: 2 }, svg);
      const cx = x0 + bi * bw + bw / 2, ty = Y(v) - 5;
      el("text", narrow ? { x: cx + 4, y: ty, transform: `rotate(-90 ${cx + 4} ${ty})` } : { x: cx, y: ty, "text-anchor": "middle" }, svg).textContent = v.toFixed(3);
      rects.push(r);
    });
  });
  return () => {
    if (REDUCED) return;
    rects.forEach((r, i) => r.animate([{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }],
      { duration: 500, delay: i * 50, easing: "ease-out", fill: "backwards" }));
    rects.forEach((r) => { r.style.transformBox = "fill-box"; r.style.transformOrigin = "bottom"; });
  };
}

function onVisible(node, fn) {
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.disconnect(); fn(); } }), { threshold: 0.15 });
  io.observe(node);
}

const byMode = (rows, mode, extra = () => true) => rows.filter((r) => r.mode === mode && extra(r)).sort((a, b) => a.param - b.param);

let S, CAL = {};

function stage1() {
  const rows = S.synthetic;
  const dial = ["risk", "sparrows", "armtd"].map((k) => ({
    key: k, color: COL[k], label: NAME[k],
    pts: byMode(rows, k).map((r) => ({ x: r.param, y: r.true_risk, lo: r.lo, hi: r.hi,
      tip: `${k === "risk" ? "δ" : "τ"} = ${r.param}: true risk ${pct(r.true_risk)}` })),
  }));
  const a = lineChart(document.getElementById("chart-dial"), { series: dial, xlab: "planner setting (δ or τ)",
    ylab: "true collision probability", xmax: 0.52, ymax: 0.4, ref: "risk = setting", xfmt: (v) => v.toFixed(1) });
  onVisible(document.getElementById("chart-dial"), a);
  const trade = ["risk", "sparrows", "armtd"].map((k) => ({
    key: k, color: COL[k], label: NAME[k],
    pts: byMode(rows, k).map((r) => ({ x: r.true_risk, y: r.reach,
      tip: `${k === "risk" ? "δ" : "τ"} = ${r.param}: risk ${pct(r.true_risk)}, reach ${pct(r.reach)}` })),
  }));
  const b = lineChart(document.getElementById("chart-trade1"), { series: trade, xlab: "true collision probability",
    ylab: "fraction reaching the goal", xmax: 0.4, ymin: 0.4, ymax: 1.0, xfmt: (v) => (100 * v).toFixed(0) + "%" });
  onVisible(document.getElementById("chart-trade1"), b);
}

export function stage2(net) {
  // no planner collided on the real scenes, so the comparison is progress at each setting
  const rows = S[net === "lidar" ? "nusc" : "nusc_fbocc"];
  const pick = (k, v) => byMode(rows, k, (r) => (k === "risk" ? r.variant === v : true));
  const series = [
    ...["risk", "sparrows", "armtd"].map((k) => ({
      key: k, color: COL[k], label: k === "risk" ? "Risk MPC, path scale (\u03b4)" : NAME[k],
      pts: pick(k, "path").map((r) => ({ x: r.param, y: r.reach,
        tip: `${k === "risk" ? "\u03b4" : "\u03c4"} = ${r.param}: reached ${pct(r.reach)}, ${r.collisions}/${r.n} collided` })),
    })),
    { key: "cal", color: COL.risk, dashed: true, label: "Risk MPC, temperature only",
      pts: pick("risk", "cal").map((r) => ({ x: r.param, y: r.reach, tip: `\u03b4 = ${r.param} (temperature only): reached ${pct(r.reach)}` })) },
  ];
  const a = lineChart(document.getElementById("chart-s2"), { series, xlab: "planner setting (\u03b4 or \u03c4)",
    ylab: "fraction reaching the goal", xmax: 0.72, ymax: 1.0, xfmt: (v) => v.toFixed(1), legendRows: 2 });
  document.getElementById("cap-s2").innerHTML = net === "lidar"
    ? "<b>Fig. 8.</b> LiDAR map: with the fitted path scale the risk MPC finishes 95% of runs at \u03b4 = 0.2, as often as the baselines at \u03c4 = 0.2; temperature scaling alone gives 85%."
    : "<b>Fig. 8.</b> FB-OCC map: the camera network over-predicts occupancy, so every planner stalls more; the path scale lifts the risk MPC from 26% to 68% at \u03b4 = 0.2.";
  if (stage2.seen) a(); else onVisible(document.getElementById("chart-s2"), () => { stage2.seen = true; a(); });
}

let HARD = {};

export function harder(key) {
  const T = HARD[key];
  if (!T) return;
  const rows = T.sampled;
  const lab = (k) => (k === "risk" ? "Risk MPC, path scale (δ)" : NAME[k]);
  const sym = (k) => (k === "risk" ? "δ" : "τ");
  const pick = (k) => byMode(rows, k, (r) => (k === "risk" ? r.variant === "path" : true));
  const rate = ["risk", "sparrows", "armtd"].map((k) => ({
    key: k, color: COL[k], label: lab(k),
    pts: pick(k).map((r) => ({ x: r.param, y: r.rate, lo: r.lo, hi: r.hi,
      tip: `${sym(k)} = ${r.param}: ${r.collisions}/${r.n} collided (${pct(r.rate)})` })),
  }));
  const ymax = Math.max(0.12, Math.ceil(Math.max(...rows.filter((r) => r.mode !== "risk" || r.variant === "path").map((r) => r.hi)) * 20) / 20);
  const a = lineChart(document.getElementById("chart-h1"), { series: rate, xlab: "planner setting (δ or τ)",
    ylab: "observed collision rate", xmax: 0.72, ymax, ref: "rate = δ", xfmt: (v) => v.toFixed(1), legendRows: 2 });
  const trade = ["risk", "sparrows", "armtd"].map((k) => ({
    key: k, color: COL[k], label: lab(k),
    pts: pick(k).map((r) => ({ x: r.rate, y: r.reach,
      tip: `${sym(k)} = ${r.param}: ${pct(r.rate)} collided, ${pct(r.reach)} reached` })),
  }));
  const xm = Math.ceil(Math.max(...trade.flatMap((s) => s.pts.map((p) => p.x))) * 20) / 20;
  const b = lineChart(document.getElementById("chart-h2"), { series: trade, xlab: "observed collision rate",
    ylab: "fraction reaching the goal", xmax: xm, ymax: 1.0, xfmt: (v) => (100 * v).toFixed(0) + "%", legendRows: 2 });
  const n = rows[0].n;
  document.getElementById("cap-h1").innerHTML = `<b>Fig. 6.</b> ${T.title}, ${n} goals per setting, 95% Wilson intervals. The risk MPC stays under the dotted line; the baselines collide even at τ = 0.05.`;
  document.getElementById("cap-h2").innerHTML = {
    lidar: "<b>Fig. 7.</b> At 1.6% collisions the risk MPC reaches 66% of the goals; the baselines reach 38% and 33%. Above about 7% the curves meet.",
    fbocc: `<b>Fig. 7.</b> ${T.title}: where the curves overlap the baselines finish slightly more often, but only the risk MPC gets under 2% collisions.`,
    fbocc_val: "<b>Fig. 7.</b> On scenes FB-OCC never trained on, the risk MPC reaches more goals at every collision rate: 66% against 46&ndash;47% at about 6.5%, and 83% against 67% at about 14%.",
  }[key];
  if (harder.seen) { a(); b(); } else onVisible(document.getElementById("chart-h1"), () => { harder.seen = true; a(); b(); });
}

function ece() {
  const pl = S.path_level, pf = S.path_level_fbocc;
  const k = ["raw net, l = 4 m", "temperature-scaled, l = 4 m", "temperature + path scale (other folds)"];
  const groups = [
    { label: "LiDAR U-Net", sub: "cell", values: [CAL.lidar.ece_raw, CAL.lidar.ece_cal, null] },
    { label: "LiDAR U-Net", sub: "path", values: k.map((n) => pl[n].ece) },
    { label: "FB-OCC", sub: "cell", values: [CAL.fbocc.ece_raw, CAL.fbocc.ece_cal, null] },
    { label: "FB-OCC", sub: "path", values: k.map((n) => pf[n].ece) },
  ];
  const a = barChart(document.getElementById("chart-ece"), { groups, ymax: 0.36, ylab: "ECE (lower is better)",
    bars: [{ label: "raw", color: "#9aa3ac" }, { label: "temperature", color: "#56B4E9" }, { label: "+ path scale", color: COL.risk }] });
  onVisible(document.getElementById("chart-ece"), a);
}

export async function initCharts() {
  [S, CAL.lidar, CAL.fbocc] = await Promise.all(["data/summary.json", "data/calib_lidar.json", "data/calib_fbocc.json"]
    .map((u) => fetch(u).then((r) => r.json())));
  HARD = await fetch("data/harder.json").then((r) => r.json());
  stage1();
  harder("lidar");
  stage2("lidar");
  ece();
}
