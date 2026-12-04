/* ═══════════ 汉志经纬 · 地图（部域晕 / 郡印 / 首县微点） ═══════════ */

/* var（非 const）：map 挂到 window，测试页可直取 */
/* maxBounds 须给足「内容 + 半视窗」（Leaflet 要求整幅视窗留在界内）：103 郡国点经 94.66–125.75、纬 17.47–41.75。
   原 [[15,88],[44,137]] 下上谷、渔阳、右北平、辽东等缘边郡国在 zoom 7 无法居中；按「内容外扩 1920×1080 在 zoom 7 的半视窗 + 1.5°」取值，
   经度绕旧中心 112.5°E 对称放宽（首屏钉心不变） */
var map = L.map("map", {zoomControl: true, minZoom: 4, maxZoom: 12,
  attributionControl: false, maxBounds: [[10, 82], [48, 143]], maxBoundsViscosity: .6});
map.fitBounds([[28, 100], [41, 126]]);

/* 底图：Esri 地形（绢面滤镜见 css） */
var tileLayer = null, tileErrs = 0;
function setBasemap(){
  if (window.__NOTILES__) return;   /* 测试密封：断言页不拉外网瓦片 */
  tileErrs = 0;
  tileLayer = L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Physical_Map/MapServer/tile/{z}/{y}/{x}",
    {maxZoom: 12, maxNativeZoom: 8});
  tileLayer.addTo(map);
  tileLayer.on("tileerror", ()=>{
    tileErrs++;
    if (tileErrs === 3){
      map.removeLayer(tileLayer);
      const n = document.createElement("div");
      n.style.cssText = "position:absolute;left:50%;top:12px;transform:translateX(-50%);z-index:500;" +
        "background:rgba(245,238,218,.95);border:1px solid #8b765a;padding:4px 14px;" +
        "font:11px KaiTi,serif;letter-spacing:3px;color:#897d66;pointer-events:none";
      n.textContent = "底图离线 · 标记与数据不受影响";
      document.getElementById("map").appendChild(n);
    }
  });
}
setBasemap();

/* 图层 */
const junLayer = L.layerGroup().addTo(map);    // 郡治印（常驻）
const seatLayer = L.layerGroup();             // 首县微点（zoom≥6 挂载）
const hullLayer = L.layerGroup().addTo(map);  // 部域晕（凸包示意）
const junMarkers = {};                        // buId -> [markers]
var selBu = null;                             // 当前选中部域（var：跨脚本无 TDZ）

/* 郡印大小：随属县数缩放（6~16px） */
function sealSize(u){
  return 6 + Math.min((u.xian || []).length || 3, 37) * 0.28;
}

function fmtNum(n){
  return (n || 0).toLocaleString("zh-Hans-CN");
}

function junTip(bu, u, permanent){
  const dir = ["right", "left", "bottom", "right"][u._i % 4];
  const off = {right: [sealSize(u) / 2 + 6, 0], left: [-(sealSize(u) / 2 + 6), 0],
               bottom: [0, sealSize(u) / 2 + 4], top: [0, -(sealSize(u) / 2 + 4)]}[dir];
  if (permanent){
    return {content: u.n.replace(/郡$/, "").replace(/國$/, "國"), opts: {permanent: true, direction: dir, offset: off, className: "fulab"}};
  }
  return {content:
    `<b style="font-family:KaiTi,serif;font-size:14px;letter-spacing:2px">${u.n}</b><br>` +
    `<span style="font-size:10px;letter-spacing:1px;color:#544c3c">${bu.name} · 卷${u.juan}</span><br>` +
    `<span style="font-size:10px;letter-spacing:1px;color:#554e3d">` +
    (u.now ? "今 " + u.now : "") +
    (u.hu ? ` · 戸${fmtNum(u.hu)} 口${fmtNum(u.kou)}` : "") +
    ` · 縣${u.nx}</span>`,
    opts: {direction: "top", offset: [0, -6], opacity: .95, className: "ftip"}};
}

function buildJuns(){
  junLayer.clearLayers(); seatLayer.clearLayers(); hullLayer.clearLayers();
  for (const id in junMarkers) delete junMarkers[id];
  HZ.bu.forEach(bu => {
    junMarkers[bu.id] = [];
    bu.states.forEach((u, i) => {
      if (!u.c) return;
      u._i = i;
      const size = sealSize(u);
      const ic = L.divIcon({className: "", iconSize: [size, size],
        html: `<div class="zseal" style="--pc:${bu.color};width:${size}px;height:${size}px" title="${u.n}"></div>`});
      const m = L.marker(u.c, {icon: ic}).addTo(junLayer);
      m._bu = bu; m._u = u;
      const tip = junTip(bu, u, false);
      m.bindTooltip(tip.content, tip.opts);
      m.on("click", ()=>{ openJun(bu, u); });
      m.on("mouseover", ()=>{ const el = m.getElement() && m.getElement().querySelector(".zseal"); el && el.classList.add("hot"); });
      m.on("mouseout", ()=>{ const el = m.getElement() && m.getElement().querySelector(".zseal"); el && el.classList.remove("hot"); });
      junMarkers[bu.id].push(m);
      /* 首县微点（zoom≥6 展开；坐标=郡治，地理志体例首县例为郡治） */
      if (u.seat){
        const xi = L.divIcon({className: "", iconSize: [7, 7],
          html: `<div class="xseal fg-x" style="--pc:${bu.color}" title="${u.seat}"></div>`});
        const xm = L.marker([u.c[0] + 0.035, u.c[1] + 0.045], {icon: xi, zIndexOffset: -200}).addTo(seatLayer);
        xm._bu = bu; xm._u = u;
        xm.bindTooltip(`<b style="font-family:KaiTi,serif;font-size:13px">${u.seat}</b><br>` +
          `<span style="font-size:10px;letter-spacing:1px;color:#a8391f">首县 · 与${u.n}同治${u.seat_note ? "（有例外注）" : ""}</span>`,
          {direction: "top", offset: [0, -4], opacity: .95, className: "ftip"});
        xm.on("click", ()=>{ openJun(bu, u); });
        junMarkers[bu.id].push(xm);
      }
    });
  });
  applyZoomGates();
  applyBuDim();
}

/* 凸包（Andrew 单调链）：部域晕为治所凸包示意，非考证边界 */
function convexHull(points){
  const pts = [...points].sort((a, b)=>a[0]-b[0]||a[1]-b[1]);
  const cross = (o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  const lower = [], upper = [];
  for(const p of pts){
    while(lower.length>=2 && cross(lower[lower.length-2], lower[lower.length-1], p) <= 0) lower.pop();
    lower.push(p);
  }
  for(let i=pts.length-1; i>=0; i--){
    const p = pts[i];
    while(upper.length>=2 && cross(upper[upper.length-2], upper[upper.length-1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop(); upper.pop();
  return lower.concat(upper);
}
function hullLatLngs(points, pad){
  const hull = convexHull(points);
  if (hull.length < 3) return null;
  const n = hull.length;
  const cLat = hull.reduce((s,p)=>s+p[0],0)/n, cLng = hull.reduce((s,p)=>s+p[1],0)/n;
  return hull.map(p=>[cLat+(p[0]-cLat)*pad, cLng+(p[1]-cLng)*pad]);
}

/* 部域晕开关（全部部域 / 仅选中部域） */
var hullsOn = false;
function drawHulls(){
  hullLayer.clearLayers();
  if (!hullsOn && !selBu) return;
  HZ.bu.forEach(bu => {
    if (selBu && bu.id !== selBu) return;
    const pts = bu.states.filter(u=>u.c).map(u=>u.c);
    if (pts.length < 3) return;
    const hull = hullLatLngs(pts, 1.16);
    if (!hull) return;
    L.polygon(hull, {color: bu.color, weight: 2.2, dashArray: "7 6", opacity: .8,
      fillColor: bu.color, fillOpacity: .10, lineCap: "round", interactive: false}).addTo(hullLayer);
    /* 部域名标签：晕重心 */
    const lat = hull.reduce((s,p)=>s+p[0],0)/hull.length;
    const lng = hull.reduce((s,p)=>s+p[1],0)/hull.length;
    L.marker([lat, lng], {icon: L.divIcon({className: "", iconSize: [90, 20],
      html: `<div class="dao-lab">${bu.name}</div>`}), interactive: false,
      zIndexOffset: -600}).addTo(hullLayer);
  });
  hideBuriedLabels();
}

/* 缩放分级：首县微点 zoom≥6；郡名常显 zoom≥7 */
function applyZoomGates(){
  const z = map.getZoom();
  if (z >= 6) map.addLayer(seatLayer); else map.removeLayer(seatLayer);
  Object.values(junMarkers).flat().forEach(m => {
    if (!m._u || !m._bu) return;
    m.unbindTooltip();
    const tip = junTip(m._bu, m._u, z >= 7);
    m.bindTooltip(tip.content, tip.opts);
  });
  applyBuDim();
  hideBuriedLabels();     // 重绑后的常显郡名是新元素，按当前遮挡排一次
}
map.on("zoomend", applyZoomGates);

/* 界面遮挡：常显郡名（.fulab）与部域名（.dao-lab）被顶栏 / 左栏 / 底栏 / 已开面板探进文字盒超过 2px 即整条隐去——
   否则沿面板、左栏边线切半截（「河东」只剩半个「河」）。
   不按面积比例判：汉志实测「河內」只被面板压去三成面积，压掉的却是右内边距加「內」字的三分之一；
   「江夏」「常山」被压两成多面积时字头已去一半。只压到内边距的留着。
   平移结束后排一次；面板开合不触发 moveend，class 一变即补排。
   面板量布局盒（offsetLeft / offsetWidth，与 viewInsets 同法），不量 getBoundingClientRect：滑入是 transform 过渡，
   开屏负载重时会拖过 1 秒——「class 变化后等一拍再排」与飞行收尾的 moveend 都可能落在滑入途中，量到的是途中的矩形，
   终位之下的标签没隐去、此后再无人排（寰宇实测 5 次漏 3 次）。布局盒不受变换影响：class 一变即按终位排 */
function textBox(el){
  const r = el.getBoundingClientRect(), cs = getComputedStyle(el), n = s => parseFloat(s) || 0;
  const l = n(cs.paddingLeft) + n(cs.borderLeftWidth), t = n(cs.paddingTop) + n(cs.borderTopWidth);
  const rr = n(cs.paddingRight) + n(cs.borderRightWidth), b = n(cs.paddingBottom) + n(cs.borderBottomWidth);
  return { left: r.left + l, top: r.top + t, right: r.right - rr, bottom: r.bottom - b };   // 内容盒 = 边框盒去内边距与边线
}
function hideBuriedLabels(){
  const obst = [".brand", "#searchwrap", "#rail", "#railtoggle", "footer", "#map .leaflet-control-zoom"]
    .map(s => document.querySelector(s))
    .filter(e => e && e.getBoundingClientRect().width > 0)
    .map(e => e.getBoundingClientRect());
  const pn = document.getElementById("panel");   // fixed 定位：offsetParent 为 null，offset 即视口坐标（页面不滚动）
  if (pn && pn.classList.contains("open"))
    obst.push({ left: pn.offsetLeft, top: pn.offsetTop, right: pn.offsetLeft + pn.offsetWidth, bottom: pn.offsetTop + pn.offsetHeight });
  /* 窗口边同理：文字盒越出地图容器超过 2px，露出的也是半截（面板悬在右缘内 18px，「城陽國」「九江」从缝里只探出小半截）。容器之外按四条遮挡带算，与界面遮挡物走同一条判法 */
  const cr = map.getContainer().getBoundingClientRect();
  obst.push(
    { left: cr.left - 1e4, top: cr.top - 1e4, right: cr.left, bottom: cr.bottom + 1e4 },
    { left: cr.right, top: cr.top - 1e4, right: cr.right + 1e4, bottom: cr.bottom + 1e4 },
    { left: cr.left - 1e4, top: cr.top - 1e4, right: cr.right + 1e4, bottom: cr.top },
    { left: cr.left - 1e4, top: cr.bottom, right: cr.right + 1e4, bottom: cr.bottom + 1e4 });
  const bury = el => {
    if (!el) return;
    el.style.display = "";
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    const c = textBox(el);
    const buried = obst.some(p => Math.min(c.right, p.right) - Math.max(c.left, p.left) > 2
                                && Math.min(c.bottom, p.bottom) - Math.max(c.top, p.top) > 2);
    if (buried) el.style.display = "none";
  };
  map.getContainer().querySelectorAll(".fulab").forEach(bury);
  hullLayer.eachLayer(m => bury(m.getElement() && m.getElement().firstElementChild));
}
map.on("moveend", hideBuriedLabels);
if (document.getElementById("panel")){
  new MutationObserver(hideBuriedLabels)
    .observe(document.getElementById("panel"), {attributes: true, attributeFilter: ["class"]});
}
/* 手机纲目抽屉开合同理：body.rail-open 一变即排一次（收起那一拍抽屉还在原位，隐着的照旧），滑动 300ms 收尾再排一次 */
new MutationObserver(()=>{ hideBuriedLabels(); setTimeout(hideBuriedLabels, 330); })
  .observe(document.body, {attributes: true, attributeFilter: ["class"]});

/* 部域选淡出：非选中部域的印/点加 .dim */
function applyBuDim(){
  for (const id in junMarkers){
    junMarkers[id].forEach(m => {
      const el = m.getElement && m.getElement();
      if (!el) return;
      const f = el.querySelector(".zseal");
      if (f) f.classList.toggle("dim", !!selBu && id !== selBu);
      const x = el.querySelector(".xseal");
      if (x) x.classList.toggle("dim", !!selBu && id !== selBu);
    });
  }
}

/* 面板遮挡下的可视留白（旗舰站 viewInsets 同构——建站时未抄全，此前点目标一律按整窗居中：
   面板开着时目标挤在可视地图区右侧，离面板左缘只有百余像素）。
   open：true = 随后必开面板（本站点飞行无不如此——openJun / revealJun 皆先飞后开面板）。
   面板按布局盒量（offsetLeft / offsetTop），不受滑入动画进度影响。
   基础留白按本站实测：顶=检索框下缘 44、底=底栏上缘到窗底 46，各留 6 余量。
   窄屏面板若在底部成抽屉（布局盒上缘落在容器下段）→ 让下；否则是右侧卷宗 → 让右。面板横跨整幅时无可让之位，不让。 */
function viewInsets(open){
  const sz = map.getSize(), ins = {l: 24, t: 50, r: 12, b: 52};
  const rr = document.getElementById("rail"), pn = document.getElementById("panel");
  const tg = document.getElementById("railtoggle");
  /* 手机抽屉态（「纲目」按钮显示着）：面板开着、随后必开，或抽屉正拉着（点部域随即开面板，抽屉即收）——只留基础留白；
     平时只让「纲目」按钮。不按拉开的抽屉 / 挪到抽屉右沿的按钮量：取景那一拍它们随即退场，按它们让位，关面板后目标偏到一侧
     （寰宇实测：留白 282px，一道的州印挤在右侧 96px 窄带里）。屏外的左栏不能量矩形：宽度照旧 >0，滑动途中还量到半截 */
  if (tg && getComputedStyle(tg).display !== "none") {
    if (open === true || pn.classList.contains("open") || document.body.classList.contains("rail-open")) { /* 不让 */ }
    else ins.l = Math.max(ins.l, tg.getBoundingClientRect().right + 12);
  } else if (rr && rr.getBoundingClientRect().width > 0) ins.l = Math.max(ins.l, rr.getBoundingClientRect().right + 24);
  /* 显示与否看 getClientRects（display:none 即 0）——fixed 定位的元素 offsetParent 恒为 null，拿它判断会把面板整段跳过 */
  if (pn && pn.getClientRects().length && (open === true || pn.classList.contains("open"))){
    /* 抽屉还是卷宗看布局盒上缘：抽屉贴底（上缘落在容器下段），卷宗自顶栏下沿起。不能问计算样式 top 是否为 auto——
       定位元素的 top 解析值是用值（像素），抽屉也返回 "248px" */
    if (pn.offsetTop > sz.y * .25) ins.b = Math.max(ins.b, sz.y - pn.offsetTop + 12);
    else ins.r = Math.max(ins.r, sz.x - pn.offsetLeft + 12);
  }
  /* 留白不按比例收（旗舰的 .58/.6 收缩在这里反而不利）：窗口越窄，收剩的偏移越把目标推向面板边线、把取景挤到面板底下；
     窄屏抽屉同理会被压得偏离抽屉上方的正中。只在面板横跨整幅（窄屏全屏卷宗，左右无可让之位）或竖跨整幅时不让——
     关掉面板后目标仍在正中 */
  if (ins.l + ins.r >= sz.x) ins.r = 12;
  if (ins.t + ins.b >= sz.y) ins.b = 52;
  return ins;
}

/* 容器未完成布局（尺寸 0）时飞行动画会 NaN——就绪前延迟重试（open 一并下传）。
   范围取景：留白直接作 paddingTopLeft / paddingBottomRight */
function safeFly(bounds, opts, open){
  const run = ()=>{
    const o = Object.assign({}, opts);
    const i = viewInsets(open);
    o.paddingTopLeft = [i.l, i.t];
    o.paddingBottomRight = [i.r, i.b];
    try{ map.flyToBounds(bounds, o); }
    catch(e){ map.fitBounds(bounds); }
  };
  if (map.getSize().x > 40) run();
  else setTimeout(()=>safeFly(bounds, opts, open), 250);
}
/* 点目标飞行：open === true（随后必开面板）时视心偏移 (r−l)/2, (b−t)/2——目标即落在未被遮挡区的中心。
   按飞行收尾的那一级投影（动画态 flyTo 不吸附缩放） */
function safeFlyTo(center, zoom, opts, open){
  const run = ()=>{
    let target = center;
    if (open === true){
      /* 按飞行收尾的那一级投影（旗舰同口径）：动画态 flyTo 不吸附缩放，传入级数原样生效；
         仅 animate:false / 无 3D 变换（转交 setView、会吸附）才按吸附后的级别 */
      const i = viewInsets(true), any3d = L.Browser.any3d, snap = any3d ? map.options.zoomSnap : 1;
      const z = (any3d && !(opts && opts.animate === false)) || !snap ? zoom
        : Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), Math.round(zoom / snap) * snap));
      const p = map.project(center, z);
      p.x += (i.r - i.l) / 2; p.y += (i.b - i.t) / 2;
      target = map.unproject(p, z);
    }
    try{ map.flyTo(target, zoom, opts); }
    catch(e){ map.setView(target, zoom); }
  };
  if (map.getSize().x > 40) run();
  else setTimeout(()=>safeFlyTo(center, zoom, opts, open), 250);
}

/* 部域选择 */
function selectBu(id){
  selBu = id;
  document.body.classList.toggle("selbu", !!id);
  applyBuDim();
  drawHulls();
  setHullBtn();
  if (typeof highlightRail === "function") highlightRail(id);
  if (id){
    const bu = HZ.bu.find(b=>b.id === id);
    if (bu){
      const pts = bu.states.filter(u=>u.c).map(u=>u.c);
      if (pts.length){
        safeFly(L.latLngBounds(pts).pad(.22), {duration: 1.1});
      }
      syncHash("bu=" + id);
    }
  } else {
    syncHash(null);
  }
}

/* 部域晕按钮 / 着色开关 */
function setHullBtn(){
  const b = document.getElementById("hullbtn");
  if (b) b.classList.toggle("on", hullsOn);
}
function setMonoBtn(){
  const b = document.getElementById("monobtn");
  if (b) b.classList.toggle("on", document.body.classList.contains("mono"));
}

/* 舆图：点空白取消部域选 */
map.on("click", ()=>{ if (selBu) selectBu(null); });

/* 检索定位郡：飞至 + 脉冲环 */
function revealJun(buId, name){
  const bu = HZ.bu.find(b=>b.id === buId);
  if (!bu) return false;
  const u = bu.states.find(x=>x.n === name || x.raw === name);
  if (!u || !u.c) return false;
  selectBu(buId);
  openJun(bu, u);
  setTimeout(()=>{
    safeFlyTo(u.c, 7, {duration: 1}, true);   /* 面板随后必开（openJun 先飞后 showPanel） */
    const ring = L.circleMarker(u.c, {radius: 14, weight: 2.2, color: "#a8391f",
      opacity: .9, fill: false, className: "evring"}).addTo(map);
    setTimeout(()=>map.removeLayer(ring), 3200);
  }, 420);
  return true;
}
