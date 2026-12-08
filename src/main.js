// main.js - WYA-3S 教学仿真主控: 渲染循环 + 12 步状态机 + 目镜视野 + 3D 点击
import * as THREE from 'three';
import { createScene } from './scene.js';
import { PART_INFO, screenKeyAtUV } from './instrument.js';
import { installViewer } from './rigs/viewer-contract.js';
import { createCameraRig } from './rigs/camera-orbit-follow.js';
import { createStudioRig } from './rigs/lighting-studio.js';

const VIEWS = {
  overview: { position: [0.52, 0.44, 0.68], target: [0, 0.2, 0], fov: 36 },
  front: { position: [0, 0.2, 0.98], target: [0, 0.195, 0], fov: 31 },
  side: { position: [1.08, 0.2, 0], target: [0, 0.195, 0], fov: 31 },
  // 长焦近似正交俯视，避免 135 mm 手轮产生明显透视变形
  top: { position: [0.001, 2.35, 0.06], target: [0, 0.12, 0], fov: 10.8 },
};
const VIEW_LABELS = { overview: '总览', front: '正面', side: '侧面', top: '俯视' };

const canvas = document.querySelector('#world');
const viewport = document.querySelector('#viewport');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
} catch (cause) {
  const box = document.querySelector('#error');
  box.hidden = false;
  box.textContent = '此场景需要 WebGL，请使用支持硬件加速的浏览器。';
  throw cause;
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 60);
const world = createScene({ renderer });
const instrument = world.instrument;
const studio = createStudioRig(world.scene, renderer, {
  subject: [0, 0.2, 0],
  environmentIntensity: 0.32,
  distance: 1.5,
  key: { color: '#ffffff', intensity: 7, width: 0.7, height: 1.0, elevationDeg: 35, azimuthDeg: 315 },
  fill: { color: '#eaf0ff', intensity: 2.2, width: 1.1, height: 0.7, elevationDeg: 15, azimuthDeg: 60 },
  rim: { color: '#ffffff', intensity: 5, width: 0.25, height: 0.9, elevationDeg: 25, azimuthDeg: 170 },
  contact: { color: '#ffffff', intensity: 0.55, mapSize: 2048, bias: -0.0001, normalBias: 0.008, extent: 0.9 },
});

let loopValid = null;
const invalidate = () => { loopValid?.(); };
const rig = createCameraRig({
  camera, canvas, views: VIEWS, invalidate,
  limits: { minPolarDeg: 2, maxPolarDeg: 88, minDist: 0.28, maxDist: 3.2 },
});
const viewer = installViewer({ camera, controls: rig.controls, views: VIEWS, setView: rig.setView, invalidate });

// 视角按钮
const nav = document.querySelector('#views');
const viewButtons = {};
for (const [name, label] of Object.entries(VIEW_LABELS)) {
  const b = document.createElement('button');
  b.type = 'button'; b.id = `view-${name}`; b.textContent = label;
  b.addEventListener('click', () => { window.__viewer.setView(name); markActiveView(name); });
  nav.append(b); viewButtons[name] = b;
}
function markActiveView(name) {
  for (const [n, b] of Object.entries(viewButtons)) b.classList.toggle('active', n === name);
}
document.querySelector('#reset').addEventListener('click', () => { rig.reset(); markActiveView('overview'); });
markActiveView('overview');

// ---------------- 12 步流程状态机 ----------------
const STEPS = [
  { id: 'power', title: '接通电源', action: '接通电源（背部开关）', desc: '按下仪器背部组合插座上的电源开关：聚光照明灯亮，液晶触摸屏显示测量界面。' },
  { id: 'openPrism', title: '打开棱镜并移走擦镜纸', action: '打开折射棱镜盖，移走擦镜纸', desc: '打开折射棱镜部件，移走放在两棱镜之间的擦镜纸，防止关棱镜时硬粒划伤工作表面。擦镜纸只需单层。' },
  { id: 'clean', title: '清洁上下棱镜', action: '用水或酒精清洁上下棱镜', desc: '检查上、下棱镜表面，用水或酒精小心清洁并擦干。残留样品会影响下一次测量。' },
  { id: 'sample', title: '滴加样品并合盖', action: '滴 1–2 滴样品，合上棱镜盖', desc: '用干净滴管吸取 1–2 滴液体样品（20% 葡萄糖溶液，教学示例）滴到下方棱镜工作表面上，然后盖上进光棱镜。' },
  { id: 'illuminate', title: '调整聚光照明', action: '转动后部灯支架，照亮滴料台', desc: '转动后方单柱灯支架和聚光镜筒，让灯光均匀照到可开盖的后方滴料台（进光棱镜）表面（说明书步骤 5）。' },
  { id: 'focus', title: '目镜对焦', action: '调节目镜视度，使十字线清晰', desc: '通过目镜观察视场，在明亮视场下旋转目镜调节视度，看清中央十字线（说明书步骤 6）。' },
  { id: 'boundary', title: '手轮：分界线进入视场', action: '旋转调节手轮', desc: '通过目镜观察，同时旋转调节手轮，使明暗分界线落在十字线视场中：视场暗时逆时针转，亮时顺时针转。明亮区域在视场顶部。', slider: true },
  { id: 'align', title: '手轮：分界线对准十字线交点', action: '微调手轮精确对准', desc: '调节聚光镜使明暗反差良好，再旋转调节手轮，使明暗分界线准确对准十字线交点（说明书步骤 8）。接近交点时有轻微吸附。', slider: true },
  { id: 'test', title: '按「测试」键', action: '在屏幕下方按「测试」键', desc: '点击液晶屏下方唯一高亮的「测试」键，数据区显示「------」，数秒后显示被测样品数值（20.0 °C）。', screenKey: 'test', screenLabel: '测试', screenHint: '屏幕下方' },
  { id: 'unit', title: '切换单位 nD / Brix', action: '在读数右侧按「单位」键', desc: '点击主读数右侧唯一高亮的白色「单位」键，将单位从 nD 切换到 Brix（%）。本次样品：nD 1.36394 / Brix 24.8%。', screenKey: 'unit', screenLabel: '单位', screenHint: '读数右侧白色键' },
  { id: 'save', title: '按「保存」键', action: '在屏幕右侧按「保存」键', desc: '点击液晶屏右侧唯一高亮的「保存」键，记录本次测量数据；之后可在「历史数据」中查看（本仿真仅保存于本次会话）。', screenKey: 'save', screenLabel: '保存', screenHint: '屏幕右侧' },
  { id: 'finish', title: '清洁棱镜并结束', action: '取出样品，清洁棱镜结束', desc: '样品测量结束后，必须用酒精或水（溶液样品）小心清洁上下棱镜表面，再盖防尘罩。本次测量完成。' },
];

const state = {
  step: 1, busy: false,
  power: false, prismOpen: false, paperRemoved: false, cleaned: false,
  sampleLoaded: false, illuminated: false, focused: false,
  aligned: false, measured: false, unit: 'nD', saved: false, completed: false,
  wheel: -85, unitSwitched: false,
};
let history = [];
let timers = [];

function later(fn, ms) {
  const id = setTimeout(fn, ms);
  timers.push(id);
  return id;
}

function clearTimers() {
  for (const id of timers) clearTimeout(id);
  timers = [];
}

const $ = s => document.querySelector(s);
const els = {
  status: $('#statusPill'), kicker: $('#stepKicker'), title: $('#stepTitle'), desc: $('#stepDesc'),
  action: $('#actionBtn'), hint: $('#stepHint'), hintBar: $('#hintBar'),
  wheelControl: $('#wheelControl'), wheelSlider: $('#wheelSlider'), wheelVal: $('#wheelVal'),
  eyeCaption: $('#eyeCaption'), resultValue: $('#resultValue'), resultUnit: $('#resultUnit'), resultMeta: $('#resultMeta'),
  historyList: $('#historyList'), historyEmpty: $('#historyEmpty'), stepList: $('#stepList'),
  partInfo: $('#partInfo'), partTitle: $('#partTitle'), partDesc: $('#partDesc'), tooltip: $('#tooltip'),
};

// 步骤清单
for (const [i, s] of STEPS.entries()) {
  const li = document.createElement('li');
  li.textContent = `${String(i + 1).padStart(2, '0')} ${s.title}`;
  li.dataset.step = String(i + 1);
  els.stepList.append(li);
}
function toast(text) { els.hintBar.textContent = text; }
function currentStep() { return STEPS[state.step - 1] || null; }
function statusText() {
  if (state.completed) return ['已完成', 'pill-done'];
  if (!state.power) return ['待机', 'pill-idle'];
  if (state.step >= 9) return ['可测量', 'pill-ready'];
  return ['已开机', 'pill-on'];
}

function updateUI() {
  const s = currentStep();
  const done = state.step > STEPS.length;
  const sliderStep = !!(s && s.slider);
  const screenStep = !!(s && s.screenKey);
  const [label, cls] = statusText();
  els.status.textContent = label;
  els.status.className = 'pill ' + cls;
  els.kicker.textContent = done ? '流程完成' : `步骤 ${String(state.step).padStart(2, '0')} / 12`;
  els.title.textContent = done ? '测量完成' : s.title;
  els.desc.textContent = done
    ? '已完成全部操作：清洁棱镜后测量结束。点击「重新开始」可再次练习。'
    : s.desc;
  els.action.disabled = done || state.busy || sliderStep || screenStep;
  els.action.textContent = state.busy
    ? '操作进行中…'
    : (done ? '流程已完成' : (sliderStep ? '请用下方手轮完成本步' : (screenStep ? `请在屏幕点击「${s.screenLabel}」键` : s.action)));
  els.hint.textContent = done
    ? ''
    : (sliderStep
      ? '本步只接受手轮操作：拖动下方滑块，或在 3D 场景中上下拖动黑色手轮。'
      : (screenStep
        ? `本步只接受仪器屏幕上的「${s.screenLabel}」键（${s.screenHint}），屏幕已用黄色高亮。切换「正面」视角更好操作。`
        : `当前应先完成：${s.title}`));
  els.wheelControl.hidden = done || !sliderStep;
  const sliderActive = !!(s && s.slider) && !state.busy;
  els.wheelSlider.disabled = !sliderActive;
  // 清单
  for (const li of els.stepList.children) {
    const n = Number(li.dataset.step);
    li.classList.toggle('done', n < state.step);
    li.classList.toggle('current', n === state.step);
  }
  toast(done
    ? '测量完成：棱镜已清洁。教学仿真，非原厂软件。'
    : (screenStep ? `请在${s.screenHint}点击「${s.screenLabel}」键。` : `当前应先完成：${s.title}`));
  instrument.screen.setTargetKey(s?.screenKey || null);
  updateWheelLabel();
  updateResult();
  drawEye();
}

function updateResult() {
  if (state.measured) {
    els.resultValue.textContent = state.unit === 'Brix' ? '24.8%' : '1.36394';
    els.resultUnit.textContent = state.unit === 'Brix' ? 'Brix' : 'nD';
    els.resultMeta.textContent = state.saved
      ? '已保存到本次会话历史。样品：20% 葡萄糖溶液 · 20.0 °C。'
      : '样品：20% 葡萄糖溶液 · 20.0 °C · 两次切换单位读数对应同一测量。';
  } else {
    els.resultValue.textContent = '—';
    els.resultUnit.textContent = state.unit;
    els.resultMeta.textContent = state.power
      ? '尚未测试。依次完成照明、对焦与分界线对准后按「测试」。'
      : '完成第 09 步「测试」后显示读数；温度 20.0 °C 为教学样品温度。';
  }
}

function renderHistory() {
  els.historyList.innerHTML = '';
  els.historyEmpty.hidden = history.length > 0;
  for (const h of history) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="h-main">${h.unit === 'Brix' ? '24.8%' : '1.36394'} <span class="h-sub">${h.unit}</span></span><br>` +
      `<span class="h-sub">${h.time} · ${h.sample} · ${h.temperature.toFixed(1)} °C · nD ${h.nD.toFixed(5)} · Brix ${h.brix.toFixed(1)}%</span>`;
    els.historyList.append(li);
  }
}

function nowTime() {
  const d = new Date();
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map(v => String(v).padStart(2, '0')).join(':');
}

// ---------------- 动作 ----------------
function advance() { state.step += 1; updateUI(); }
function setBusy(ms, done) {
  state.busy = true; updateUI();
  later(() => { state.busy = false; done?.(); updateUI(); }, ms);
}

function doPower() {
  state.power = true;
  instrument.setPower(true);
  advance();
}
function doOpenPrism() {
  state.prismOpen = true; state.paperRemoved = true;
  instrument.setPrismOpen(true); instrument.setPaperRemoved(true);
  advance();
}
function doClean() {
  instrument.cleanPrism();
  setBusy(1400, () => { state.cleaned = true; advance(); });
}
function doSample() {
  instrument.addSampleAnimation();
  setBusy(1950, () => {
    state.sampleLoaded = true; state.prismOpen = false;
    instrument.setPrismOpen(false);
    advance();
  });
}
function doIlluminate() {
  state.illuminated = true;
  instrument.setIlluminated(true);
  advance();
}
function doFocus() {
  state.focused = true;
  instrument.setFocused(true);
  advance();
}
function doTest() {
  if (state.step !== 9 || state.busy) return;
  state.busy = true; updateUI();
  instrument.screen.measuring(state.unit);
  later(() => {
    state.busy = false; state.measured = true;
    instrument.screen.measured(state.unit, false);
    advance();
  }, 1100);
}
function doUnit() {
  if (state.step !== 10 || !state.measured || state.completed) return;
  state.unit = state.unit === 'nD' ? 'Brix' : 'nD';
  state.unitSwitched = true;
  instrument.screen.measured(state.unit, state.saved);
  advance();
}
function doSave() {
  if (!state.measured || state.saved || state.step !== 11) return;
  state.saved = true;
  history.push({
    time: nowTime(), sample: '20% 葡萄糖溶液', temperature: 20.0,
    nD: 1.36394, brix: 24.8, unit: state.unit,
  });
  renderHistory();
  instrument.screen.measured(state.unit, true);
  advance();
}
function doFinish() {
  state.prismOpen = true;
  instrument.setPrismOpen(true);
  instrument.cleanPrism();
  setBusy(1400, () => {
    state.completed = true; state.sampleLoaded = false;
    instrument.setSampleVisible(false);
    instrument.screen.done(state.unit);
    state.step = STEPS.length + 1;
    updateUI();
  });
}

const ACTION_BY_STEP = { 1: doPower, 2: doOpenPrism, 3: doClean, 4: doSample, 5: doIlluminate, 6: doFocus, 12: doFinish };
function runCurrentAction() {
  if (state.busy || state.step > 12) return;
  if (MODES[state.step] !== 'button') return;
  const fn = ACTION_BY_STEP[state.step];
  if (fn) fn();
}
const MODES = Object.fromEntries(STEPS.map((s, i) => [i + 1, s.slider ? 'slider' : (s.screenKey ? 'screen' : 'button')]));
els.action.addEventListener('click', runCurrentAction);

// ---------------- 手轮 / 目镜 ----------------
function boundaryOffsetPx() { return state.wheel * 1.5; }
function isAligned() { return Math.abs(state.wheel) < 0.5; }
function updateWheelLabel() {
  const off = boundaryOffsetPx();
  let t;
  if (!state.illuminated) t = '尚未调整照明：视场较暗，先完成第 05 步。';
  else if (Math.abs(off) > 100) t = '分界线在视场外：继续旋转手轮。';
  else if (isAligned()) t = '✓ 分界线与十字线交点重合';
  else if (Math.abs(state.wheel) <= 12) t = '接近交点：慢速微调…';
  else t = '分界线已进入视场：继续微调至十字线交点。';
  els.wheelVal.textContent = t;
}
function checkWheel() {
  if ((state.step === 7 || state.step === 8) && !state.busy) {
    if (state.step === 7 && Math.abs(boundaryOffsetPx()) < 100) {
      state.step = 8;
      toast('明暗分界线已进入视场：继续微调至十字线交点。');
    }
    if (state.step === 8 && isAligned()) {
      state.aligned = true;
      state.step = 9;
      toast('✓ 分界线已对准十字线交点：现在可以按「测试」键。');
    }
    updateUI();
    return;
  }
  updateWheelLabel(); drawEye();
}
function setWheel(v, fromSlider = true) {
  let val = THREE.MathUtils.clamp(Math.round(v), -100, 100);
  if (Math.abs(val) <= 4) val = 0; // 接近中心吸附
  state.wheel = val;
  if (fromSlider) els.wheelSlider.value = String(val);
  instrument.setHandwheel(-val * 1.35);
  checkWheel();
}
els.wheelSlider.addEventListener('input', e => setWheel(Number(e.target.value)));

// 目镜视野 (2D canvas): 圆形视场, 上亮下暗, 十字线, 分界线随手轮移动
const eyeCtx = $('#eyeView').getContext('2d');
function drawEye() {
  const W = 240, C = W / 2, R = 112;
  const ctx = eyeCtx;
  ctx.clearRect(0, 0, W, W);
  ctx.save();
  ctx.beginPath(); ctx.arc(C, C, R, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#050607'; ctx.fillRect(0, 0, W, W);
  if (state.power) {
    const by = C + boundaryOffsetPx() * (R / 112);
    const bright = state.illuminated ? 1 : 0.38;
    const blur = state.focused ? 0 : 3;

    ctx.save();
    if (blur) ctx.filter = `blur(${blur}px)`;
    // 上亮下暗 (带柔和过渡带, 如图1)
    const grad = ctx.createLinearGradient(0, C - R, 0, C + R);
    const edge = THREE.MathUtils.clamp(by, C - R, C + R);
    grad.addColorStop(0, `rgb(${238 * bright | 0},${234 * bright | 0},${218 * bright | 0})`);
    grad.addColorStop(Math.max(0, (edge - 16 - (C - R)) / (2 * R)), `rgb(${238 * bright | 0},${234 * bright | 0},${218 * bright | 0})`);
    grad.addColorStop(Math.min(1, (edge + 16 - (C - R)) / (2 * R)), `rgb(${28 * bright + 8 | 0},${28 * bright + 8 | 0},${30 * bright + 8 | 0})`);
    grad.addColorStop(1, `rgb(${28 * bright + 8 | 0},${28 * bright + 8 | 0},${30 * bright + 8 | 0})`);
    ctx.fillStyle = grad; ctx.fillRect(C - R, C - R, R * 2, R * 2);
    // 中间观测窗亮场 (说明书图1 的圆角矩形亮区仅在对准附近示意, 用柔光近似)
    ctx.restore();

    // 未对焦时十字线发虚
    ctx.save();
    if (!state.focused) ctx.filter = 'blur(1.6px)';
    ctx.strokeStyle = state.focused ? 'rgba(20,20,20,0.9)' : 'rgba(40,40,40,0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(C - R, C); ctx.lineTo(C + R, C);
    ctx.moveTo(C, C - R); ctx.lineTo(C, C + R);
    ctx.stroke();
    ctx.restore();
    // 对准高光
    if (state.aligned || isAligned() && state.illuminated) {
      ctx.strokeStyle = 'rgba(79,159,255,0.95)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(C, C, 17, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(79,159,255,0.6)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(C, C, 24, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.restore();
  ctx.strokeStyle = '#39434f'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(C, C, R - 1, 0, Math.PI * 2); ctx.stroke();

  let cap;
  if (!state.power) cap = '尚未开机：视场黑暗。';
  else if (!state.illuminated) cap = '视场偏暗：先调整聚光照明（第 05 步）。';
  else if (!state.focused) cap = '十字线发虚：调节目镜视度（第 06 步）。';
  else if (isAligned() && state.illuminated) cap = '✓ 明暗分界线与十字线交点重合（上亮下暗）。';
  else if (Math.abs(boundaryOffsetPx()) > 104) cap = '分界线在视场外：旋转调节手轮。';
  else cap = '转动手轮使分界线移向十字线交点。';
  els.eyeCaption.textContent = cap;
}

// ---------------- 3D 部件点击 / 拖动手轮 ----------------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downInfo = null, dragWheel = false, lastDragY = 0;

function pick(ev) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(instrument.clickMeshes, false);
  return hits[0] || null;
}
function partOf(hit) {
  let o = hit?.object;
  while (o && !o.userData.partId) o = o.parent;
  return o?.userData.partId || null;
}
function showPart(partId) {
  const info = PART_INFO[partId];
  if (!info) return;
  els.partTitle.textContent = info.name;
  els.partDesc.textContent = info.desc;
  els.partInfo.hidden = false;
}
$('#partClose').addEventListener('click', () => { els.partInfo.hidden = true; });

function handleScreenKey(keyId) {
  if (state.busy) return;
  const s = state.step;
  if (keyId === 'test') {
    if (s === 9) doTest();
    else if (state.measured) toast('「测试」已在第 09 步完成，本步不用再按。');
    else toast(`当前应先完成「${currentStep()?.title || '流程'}」，「测试」键暂不生效。`);
    return;
  }
  if (keyId === 'unit') {
    if (s === 10) doUnit();
    else if (s === 11) toast('单位已在第 10 步设定；第 11 步请按屏幕右侧的「保存」键。');
    else toast('「单位」键只在第 10 步切换 nD / Brix 时生效。');
    return;
  }
  if (keyId === 'save') {
    if (s === 11) doSave();
    else toast('「保存」键只在第 11 步保存本次测量结果时生效。');
    return;
  }
  if (keyId === 'history') { toast('本会话历史见右侧面板；当前步骤不需要按「历史」键。'); return; }
  toast('该屏幕按键仅作教学展示，当前步骤不需要操作。');
}

// 部件 -> 当前步骤动作映射 (与面板按钮共用同一状态机)
function partAction(partId, hit) {
  const s = state.step;
  const wrong = () => toast(`当前应先完成「${currentStep()?.title || '流程'}」，该部件仅查看说明，不会推进步骤。`);
  if (partId === 'screen' && hit?.uv) {
    if (!hit.object?.userData?.screenSurface) { toast('请点击深色液晶屏上的按键区域。'); return; }
    const key = screenKeyAtUV(hit.uv);
    if (!key) { toast('这里是读数显示区；请点击屏幕上带文字的高亮按键。'); return; }
    handleScreenKey(key.id);
    return;
  }
  switch (partId) {
    case 'power': case 'powerLed':
      if (s === 1) doPower();
      else if (state.power) toast('电源已接通。当前应先完成「' + (currentStep()?.title || '流程') + '」，请使用右侧步骤按钮。');
      else wrong();
      break;
    case 'prismCover': case 'tissue':
      if (s === 2) doOpenPrism(); else if (s === 3) doClean(); else if (s === 4) doSample(); else if (s === 12) doFinish(); else wrong(); break;
    case 'prism':
      if (s === 2) doOpenPrism(); else if (s === 3) doClean(); else if (s === 4) doSample(); else if (s === 12) doFinish(); else wrong(); break;
    case 'dropper':
      if (s === 4) doSample(); else wrong(); break;
    case 'lamp':
      if (s === 5) doIlluminate(); else wrong(); break;
    case 'eyepiece':
      if (s === 6) doFocus(); else wrong(); break;
    case 'handwheel':
      if (s === 7 || s === 8) toast('拖动滑块或上下拖动手轮，使分界线对准十字线交点。');
      else wrong(); break;
    default: break; // 纯说明部件不推进
  }
}

canvas.addEventListener('pointerdown', ev => {
  const hit = pick(ev);
  downInfo = { x: ev.clientX, y: ev.clientY, t: performance.now() };
  if (hit && partOf(hit) === 'handwheel' && (state.step === 7 || state.step === 8)) {
    dragWheel = true; lastDragY = ev.clientY;
    rig.controls.enabled = false;
    canvas.setPointerCapture(ev.pointerId);
  }
});
canvas.addEventListener('pointermove', ev => {
  if (dragWheel) {
    const dy = ev.clientY - lastDragY; lastDragY = ev.clientY;
    setWheel(state.wheel - dy * 0.45, true);
    return;
  }
  if (ev.buttons) { els.tooltip.hidden = true; return; }
  const hit = pick(ev);
  const partId = partOf(hit);
  if (partId && PART_INFO[partId]) {
    els.tooltip.textContent = PART_INFO[partId].name;
    els.tooltip.hidden = false;
    const rect = viewport.getBoundingClientRect();
    els.tooltip.style.left = `${ev.clientX - rect.left}px`;
    els.tooltip.style.top = `${ev.clientY - rect.top}px`;
    canvas.style.cursor = 'pointer';
  } else {
    els.tooltip.hidden = true;
    canvas.style.cursor = '';
  }
});
canvas.addEventListener('pointerup', ev => {
  if (dragWheel) {
    dragWheel = false; rig.controls.enabled = true;
    downInfo = null;
    return;
  }
  if (!downInfo) return;
  const dist = Math.hypot(ev.clientX - downInfo.x, ev.clientY - downInfo.y);
  const dt = performance.now() - downInfo.t;
  downInfo = null;
  if (dist > 6 || dt > 500) return; // 拖动旋转画布, 不是点击
  const hit = pick(ev);
  if (!hit) return;
  const partId = partOf(hit);
  if (partId) { showPart(partId); partAction(partId, hit); }
});
canvas.addEventListener('pointerleave', () => { els.tooltip.hidden = true; });

// ---------------- 重新开始 ----------------
document.querySelector('#control').addEventListener('click', restart);
function restart() {
  clearTimers();
  Object.assign(state, {
    step: 1, busy: false, power: false, prismOpen: false, paperRemoved: false, cleaned: false,
    sampleLoaded: false, illuminated: false, focused: false, aligned: false,
    measured: false, unit: 'nD', saved: false, completed: false, wheel: -85, unitSwitched: false,
  });
  history = []; renderHistory();
  instrument.reset(); instrument.setHandwheel(85 * 1.35); // 与滑块 -85 对应 (渲染取负)
  els.wheelSlider.value = '-85';
  els.partInfo.hidden = true;
  updateUI();
}
instrument.setHandwheel(85 * 1.35);

// ---------------- 渲染循环 ----------------
let last = performance.now(), ready = false;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - last) / 1000); last = now;
  world.update(dt);
  rig.update(dt);
  renderer.render(world.scene, camera);
  if (!ready) { ready = true; viewer.markReady(); viewport.setAttribute('aria-busy', 'false'); }
}
loopValid = () => {};
rig.reset();
// 支持 ?view=front|side|top|overview 直接定位视角 (便于截图核验/分享)
const startView = new URLSearchParams(location.search).get('view');
if (startView && VIEWS[startView]) { window.__viewer.setView(startView); markActiveView(startView); }
new ResizeObserver(() => {
  const { width, height } = viewport.getBoundingClientRect();
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height; camera.updateProjectionMatrix();
}).observe(viewport);

document.addEventListener('visibilitychange', () => { last = performance.now(); });
addEventListener('pagehide', () => {
  studio.dispose?.(); rig.dispose(); world.dispose();
  renderer.dispose();
}, { once: true });

updateUI();
if (import.meta.env.DEV) {
  window.__wya = {
    instrument, world, setWheel, partAction, screenKeyAtUV,
    pressScreenKey: handleScreenKey,
    getState: () => ({ ...state }),
  };
}
requestAnimationFrame(frame);
