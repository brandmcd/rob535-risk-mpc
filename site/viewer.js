const palette = {risk: '#0072B2', sparrows: '#D55E00', armtd: '#009E73'};
const names = {risk: 'Risk MPC', sparrows: 'SPARROWS', armtd: 'ARMTD'};
const red = '#CC79A7';
const label = r => names[r.planner] + ' ' + (r.planner === 'risk' ? 'δ' : 'τ') + '=' + r.param;
const yes = value => value ? 'Yes' : 'No';
const bytes = str => Uint8Array.from(atob(str), c => c.charCodeAt(0));
function node(tag, parent, value, cls) {
  const el = document.createElement(tag);
  if (value != null) el.textContent = value;
  if (cls) el.className = cls;
  parent.append(el);
  return el;
}
function button(parent, value, action) {
  const b = node('button', parent, value);
  b.type = 'button';
  b.onclick = action;
  return b;
}
function bounds(d) {
  if (d.kind === 'synthetic') return [-2, 62, -10, 10];
  return [-7, 33, -15, 15];
}
function raster(g, field, truth) {
  const c = document.createElement('canvas');
  c.width = g.nx;
  c.height = g.ny;
  const ctx = c.getContext('2d'), img = ctx.createImageData(c.width, c.height);
  for (let i=0; i<g.nx; i++) for (let j=0; j<g.ny; j++) {
    const k = i*g.ny+j, dest = 4*((g.ny-1-j)*g.nx+i);
    const v = 249 - Math.round(200 * field[k]/255);
    img.data.set(truth && truth[k] ? [146,99,47,255] : [v,v,v,255], dest);
  }
  ctx.putImageData(img,0,0);
  return c;
}
// Match the exporter's 0.25 m sampling of the swept vehicle box.
function contacts(d,r) {
  const c = d.car, g = d.grid, road = d.kind === 'synthetic';
  const targets = road ? r.touched.map(i => d.obstacles[i]) :
    r.hit_cells.map(([i,j]) => ({cx:g.x0+i*g.res, cy:g.y0+j*g.res, r:0}));
  const first = targets.map(() => Infinity);
  r.poses.forEach((b,k) => {
    const a = r.poses[Math.max(0,k-1)], dx=b[0]-a[0], dy=b[1]-a[1];
    const n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/0.25));
    const dh=Math.atan2(Math.sin(b[2]-a[2]),Math.cos(b[2]-a[2]));
    for (let t=1;t<=n;t++) {
      const h=a[2]+dh*t/n, cos=Math.cos(h), sin=Math.sin(h);
      const x=a[0]+dx*t/n+c.rear_to_center*cos, y=a[1]+dy*t/n+c.rear_to_center*sin;
      targets.forEach((o,i) => {
        if (!o || first[i] !== Infinity) return;
        const u=(o.cx-x)*cos+(o.cy-y)*sin, v=-(o.cx-x)*sin+(o.cy-y)*cos;
        if (Math.hypot(Math.max(0,Math.abs(u)-c.length/2),Math.max(0,Math.abs(v)-c.width/2)) <= o.r+0.001) first[i]=k;
      });
    }
  });
  return first;
}

/** defaultRuns accepts run indices or {planner, param} entries. */
export function mountSimViewer(container, {src,title='Simulation',defaultRuns=[]}) {
  const root=node('section',container,null,'simviewer');
  node('h3',root,title);
  const status=node('p',root,'Loading simulation…');
  status.setAttribute('role','status');
  const controller=new AbortController();
  let cleanup=()=>{}, observer;
  async function load() {
    try {
      status.textContent='Loading simulation…';
      const response=await fetch(src,{signal:controller.signal});
      if (!response.ok) throw Error('HTTP '+response.status);
      const d=await response.json();
      if (controller.signal.aborted) return;
      cleanup=setup(root,d,defaultRuns,title);
      status.remove();
    } catch (e) {
      if (controller.signal.aborted) return;
      status.textContent='Could not load simulation ('+e.message+'). ';
      button(status,'Retry',load);
    }
  }
  if ('IntersectionObserver' in window) {
    observer=new IntersectionObserver(entries=>{
      if (entries.some(e=>e.isIntersecting)) { observer.disconnect(); load(); }
    });
    observer.observe(root);
  } else load();
  return {destroy(){controller.abort(); observer?.disconnect(); cleanup(); root.remove();}};
}

function setup(root,d,defaults,title) {
  const road=d.kind==='synthetic', g=d.grid, c=d.car, dt=d.dt || 0.2;
  const runs=d.runs, view=bounds(d);
  let [left,right,bottom,top]=view;
  let w=right-left, h=top-bottom;
  const preferred=defaults.map(v=>typeof v==='number'?v:runs.findIndex(r=>r.planner===v?.planner && (v.param==null || r.param===v.param)));
  const selected=new Set(preferred.filter(i=>runs[i]).slice(0,3));
  if (!selected.size) selected.add(Math.max(0,runs.findIndex(r=>r.planner==='risk' && r.param===0.05)));
  const times=runs.map(r=>contacts(d,r));
  const colors=runs.map(r=>{
    const family=runs.filter(s=>s.planner===r.planner);
    const base=palette[r.planner], index=family.indexOf(r);
    const primary=family.findIndex(s=>s.param===(r.planner==='risk'?0.05:0.3));
    if(index===primary) return base;
    const gain=index<primary?0.68:1.26;
    return 'rgb('+[1,3,5].map(k=>Math.min(255,Math.round(parseInt(base.slice(k,k+2),16)*gain))).join(',')+')';
  });
  const chips=node('div',root,null,'sv-chips');
  chips.setAttribute('role','group');
  chips.setAttribute('aria-label','Pick up to three runs to compare');
  let step=0, frame=0, playing=false, sampled=null, last=0;
  let field='p_cal', truth=false;
  const chipButtons=runs.map((r,i)=>{
    const b=button(chips,label(r),()=>{
      // a fourth pick replaces the oldest; the last selected run stays
      if(selected.has(i)) { if(selected.size>1) selected.delete(i); }
      else { if(selected.size>=3) selected.delete([...selected][0]); selected.add(i); }
      if(!road && selected.size===1) field=runs[[...selected][0]].planner==='risk'?'p_cal':'p_raw';
      reset();
    });
    b.style.setProperty('--run',colors[i]);
    return b;
  });
  const viewport=node('div',root,null,'sv-viewport');
  const canvas=node('canvas',viewport);
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label',title+' occupancy map, vehicle poses and planned paths');
  canvas.style.aspectRatio=w+' / '+h;
  const ctx=canvas.getContext('2d');
  const tools=node('div',root,null,'sv-toolbar');
  let fieldInput;
  if(road) {
    button(tools,'Sample a world',()=>{sampled=d.obstacles.map(o=>Math.random()<o.q);reset();});
    const clear=button(tools,'Probability view',()=>{sampled=null;reset();});
    clear.className='sv-clear';
    const zoom=button(tools,'Zoom road',()=>{
      zoom.setAttribute('aria-pressed',String(viewport.classList.toggle('sv-zoom')));
    });
    zoom.setAttribute('aria-pressed','false');
  } else {
    const mapLabel=node('label',tools,'Map ');
    fieldInput=node('select',mapLabel);
    for(const [key,name] of [['p_cal','Calibrated probability'],['p_raw','Raw probability']]) node('option',fieldInput,name).value=key;
    fieldInput.onchange=()=>{field=fieldInput.value;draw();};
    const toggle=button(tools,'True labels',()=>{truth=!truth;toggle.setAttribute('aria-pressed',String(truth));draw();});
    toggle.setAttribute('aria-pressed','false');
    if([...selected].every(i=>runs[i].planner!=='risk')) field='p_raw';
  }
  const keys=node('p',root,road?'Solid trail · Dashed plan · Pink outline: touched obstacle':'Solid trail · Dashed plan · Brown: true obstacle · Pink: collision · Gray margin: outside map','sv-key');
  const playbar=node('div',root,null,'sv-playbar');
  const play=button(playbar,'Play',()=>{if(playing) pause();else start();});
  const slider=node('input',playbar);
  slider.type='range'; slider.min=0; slider.step=1; slider.setAttribute('aria-label','Playback step');
  slider.oninput=()=>{pause();step=Number(slider.value);render();};
  const clock=node('output',playbar);
  const speed=node('select',playbar);
  speed.setAttribute('aria-label','Playback speed');
  for(const n of [0.5,1,2]) node('option',speed,n+'×').value=n;
  speed.value=1;
  const panels=node('div',root,null,'sv-panels');
  const limit=()=>Math.max(...Array.from(selected,i=>runs[i].poses.length-1));
  function pause(){playing=false;cancelAnimationFrame(frame);play.textContent='Play';}
  function start(){
    if(step===limit()) step=0;
    last=performance.now();playing=true;play.textContent='Pause';render();
    frame=requestAnimationFrame(tick);
  }
  function tick(now){
    const delay=dt*1000/Number(speed.value), count=Math.floor((now-last)/delay);
    if(count>0){last+=count*delay;step=(step+count)%(limit()+1);render();}
    frame=requestAnimationFrame(tick);
  }
  const maps=new Map(), layers=road?null:Object.fromEntries(['p_raw','p_cal','occ'].map(k=>[k,bytes(g[k])]));
  function draw(){
    const rect=canvas.getBoundingClientRect();
    if(!rect.width || !rect.height) return;
    const ratio=window.devicePixelRatio || 1;
    const width=Math.round(rect.width*ratio), height=Math.round(rect.height*ratio);
    if(canvas.width!==width || canvas.height!==height){canvas.width=width;canvas.height=height;}
    if(!road){
      const poses=[...selected].map(i=>runs[i].poses[Math.min(step,runs[i].poses.length-1)]);
      const xs=poses.map(p=>p[0]), ys=poses.map(p=>p[1]);
      left=Math.min(...xs)-7;
      w=Math.max(40,Math.max(...xs)+8-left,(Math.max(...ys)-Math.min(...ys)+10)*4/3);
      h=w*3/4;right=left+w;
      bottom=(Math.min(...ys)+Math.max(...ys)-h)/2;top=bottom+h;
    }
    const s=width/w;
    ctx.setTransform(s,0,0,-height/h,-left*s,top*height/h);
    ctx.fillStyle=road?'#fafafa':'#e0e3e5';ctx.fillRect(left,bottom,w,h);
    function path(points,color,dash=false){
      ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
      ctx.strokeStyle=color;ctx.lineWidth=dash?0.19:0.24;ctx.setLineDash(dash?[0.55,0.38]:[]);ctx.stroke();ctx.setLineDash([]);
    }
    function caption(x,y,text){
      ctx.save();ctx.translate(x,y);ctx.scale(1,-1);
      ctx.font=(Math.max(.7,10*w/rect.width))+'px system-ui';ctx.textAlign='center';
      ctx.lineWidth=.27;ctx.strokeStyle='#fff';ctx.strokeText(text,0,0);ctx.fillStyle='#282828';ctx.fillText(text,0,0);ctx.restore();
    }
    if(road){
      const edge=d.road_half_width;
      ctx.fillStyle='#e2e2e2';ctx.fillRect(left,edge,w,top-edge);ctx.fillRect(left,bottom,w,-edge-bottom);
      for(const y of [-edge,edge]) path([[left,y],[right,y]],'#585858');
      d.obstacles.forEach((o,i)=>{
        const touched=[...selected].some(j=>{const n=runs[j].touched.indexOf(i);return n>=0 && times[j][n]<=step;});
        const present=sampled===null || sampled[i];
        ctx.beginPath();ctx.arc(o.cx,o.cy,o.r,0,2*Math.PI);
        ctx.fillStyle=sampled?(present?'#505050':'#fff'):'rgba(38,38,38,'+o.q+')';ctx.fill();
        ctx.strokeStyle=touched && present?red:'#888';ctx.lineWidth=touched && present?.26:.09;
        ctx.setLineDash(present?[]:[.2,.2]);ctx.stroke();ctx.setLineDash([]);
      });
    } else {
      const key=field+truth;
      if(!maps.has(key)) maps.set(key,raster(g,layers[field],truth && layers.occ));
      ctx.save();ctx.translate(g.x0-g.res/2,g.y0+(g.ny-.5)*g.res);ctx.scale(g.res,-g.res);
      ctx.imageSmoothingEnabled=false;ctx.drawImage(maps.get(key),0,0);ctx.restore();
    }
    const [gx,gy]=d.goal;
    if(gx>=left+1 && gx<=right-1 && gy>=bottom+1 && gy<=top-1){
      path([[gx-.4,gy],[gx+.4,gy]],'#333');path([[gx,gy-.4],[gx,gy+.4]],'#333');caption(gx,gy+.75,'Goal');
    } else {
      caption(gx>right?right-3:left+3,Math.max(bottom+2,Math.min(top-2,gy+1)),gx>right?'Goal →':'← Goal');
    }
    for(const i of selected){
      const r=runs[i], k=Math.min(step,r.poses.length-1), color=colors[i];
      path(r.poses.slice(0,k+1),color);
      if(r.plans[k]) path(r.plans[k],color,true);
      const [x,y,a]=r.poses[k];
      ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.translate(c.rear_to_center,0);
      ctx.globalAlpha=.22;ctx.fillStyle=color;ctx.fillRect(-c.length/2,-c.width/2,c.length,c.width);ctx.globalAlpha=1;
      ctx.strokeStyle=color;ctx.lineWidth=.18;ctx.strokeRect(-c.length/2,-c.width/2,c.length,c.width);
      path([[c.length*.25,-c.width*.35],[c.length*.43,0],[c.length*.25,c.width*.35]],color);
      ctx.restore();
    }
    if(road){
      const placed=[];
      const fontSize=Math.max(.7,10*w/rect.width);
      for(const o of d.obstacles){
        const size=fontSize*1.12, half=fontSize*1.8;
        const above=o.cy+o.r+.4;
        const below=o.cy-o.r-.4-size;
        const candidates=[above,below,above+size,below-size,above+2*size,below-2*size];
        const free=y=>y>=bottom && y+size<=top &&
          placed.every(p=>Math.abs(p.x-o.cx)>2*half || Math.abs(p.y-y)>size);
        const y=candidates.find(free) ?? above;
        placed.push({x:o.cx,y});
        caption(o.cx,y,'q='+o.q.toFixed(2));
      }
    } else {
      ctx.fillStyle=red;
      for(const i of selected) runs[i].hit_cells.forEach(([a,b],n)=>{
        if(times[i][n]<=step) ctx.fillRect(g.x0+(a-.5)*g.res,g.y0+(b-.5)*g.res,g.res,g.res);
      });
    }
  }
  let updateCards=[];
  function render(){
    slider.value=step;clock.textContent=(dt*step).toFixed(1)+' / '+(dt*limit()).toFixed(1)+' s';
    for(const update of updateCards) update();
    draw();
  }
  function reset(){
    step=Math.min(step,limit());
    chipButtons.forEach((b,i)=>{
      b.setAttribute('aria-pressed',String(selected.has(i)));
    });
    slider.max=limit();
    if(fieldInput) fieldInput.value=field;
    if(road) root.querySelector('.sv-clear').hidden=sampled===null;
    if(road && sampled) keys.textContent='Solid disk: present · Dashed disk: absent · Pink outline: sampled collision';
    else if(road) keys.textContent='Solid trail · Dashed plan · Pink outline: touched obstacle';
    panels.replaceChildren();updateCards=[];
    for(const i of selected){
      const r=runs[i], card=node('article',panels,null,'sv-card');
      card.style.setProperty('--run',colors[i]);node('h4',card,label(r));
      const stats=node('dl',card);
      function metric(name,value){node('dt',stats,name);node('dd',stats,value);}
      metric('Reached goal',yes(r.reached));metric('Drive time',r.time.toFixed(1)+' s');
      metric(road?'True risk':'Collided',road?(r.true_risk*100).toFixed(1)+'%':yes(r.collided));
      if(road && sampled) metric('Hit in sampled world',yes(r.touched.some(n=>n>=sampled.length || sampled[n])));
      if(r.planner==='risk'){
        const line=node('p',card,null,'sv-budget'), bar=node('progress',card);
        bar.max=r.budget;bar.setAttribute('aria-label','Hazard spent versus budget');
        updateCards.push(()=>{
          const spent=r.spent[step] ?? -Math.log1p(-r.pred_risk);
          line.textContent='Hazard spent '+spent.toFixed(3)+' / '+r.budget.toFixed(3);
          bar.value=spent;
        });
      }
      const braking=node('p',card,null,'sv-braking');
      updateCards.push(()=>{
        braking.hidden=r.plans[step]!==null;
        if(!braking.hidden){
          let previous=step-1;
          while(previous>=0 && !r.plans[previous]) previous--;
          const reuse=previous>=0 && step-previous<r.plans[previous].length-1;
          braking.textContent=reuse?'No new feasible plan, following the previous plan':'No plan meets the constraint, braking';
        }
      });
    }
    render();
  }
  reset();
  const resize=new ResizeObserver(draw);resize.observe(canvas);
  const visible='IntersectionObserver' in window ? new IntersectionObserver(entries=>{if(!entries[0].isIntersecting) pause();}) : null;
  visible?.observe(root);
  return ()=>{pause();resize.disconnect();visible?.disconnect();};
}
