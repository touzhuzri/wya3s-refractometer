// instrument.js - WYA-3S 数字阿贝折射仪 (教学仿真) 程序化模型
// 尺寸按说明书口径 (米): X -0.145..+0.145, Y 0..0.390 (含目镜), Z +0.090(前)..-0.090(后)
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const PART_INFO = {
  power: { name: '电源开关', desc: '仪器背部组合插座上的电源开关。按下后聚光照明灯亮，液晶触摸屏显示测量界面（说明书操作步骤 1）。也可点击右侧面板的当前步骤按钮。' },
  powerLed: { name: '电源指示灯', desc: '电源接通后点亮的指示灯。点击可执行第 01 步「接通电源」。' },
  screen: { name: '彩色液晶触摸屏', desc: '显示当前温度、折射率读数与单位。第 09–11 步分别只接受屏幕下方的「测试」键、读数右侧的白色「单位」键和右侧的「保存」键。' },
  handwheel: { name: '调节手轮', desc: '旋转调节手轮可使目镜视野中的明暗分界线移动（说明书步骤 6、8）。在第 07–08 步可拖动滑块或直接上下拖动手轮。' },
  eyepiece: { name: '目镜 / 视度调节', desc: '通过目镜观察视场并旋转目镜调节视度，使十字线清晰（说明书步骤 6）。' },
  adjustHole: { name: '调节孔（校准螺钉）', desc: '纯水校准时如读数有偏差，用钟表螺丝刀经此孔微调十字线位置。本仿真仅展示位置与提示，不模拟螺丝旋转。' },
  prism: { name: '折射棱镜部件', desc: '上为进光棱镜（带铰链盖），下为折射棱镜，中间为恒温通水结构。打开盖板后可清洁上下棱镜表面并滴加样品（说明书步骤 2–4）。' },
  prismCover: { name: '进光棱镜盖', desc: '铰接在后缘的上棱镜盖。液体样品测定时需盖上；固体样品测定时不盖。点击按当前步骤执行开盖 / 加样 / 清洁。' },
  tissue: { name: '擦镜纸', desc: '仪器不使用时放在两棱镜之间，防止关棱镜时细小硬粒划伤工作表面。打开棱镜后应先移走这张单层擦镜纸（说明书步骤 2）。' },
  lamp: { name: '聚光照明部件', desc: '后部是单柱灯支架，不是提手；灯筒经金色接头安装在短横臂上，为可开盖的后方滴料台（进光棱镜）提供照明。转动支架和镜筒，使进光面获得均匀光（说明书步骤 5）。搬移仪器时应托住底部，不要提灯支架。' },
  foot: { name: '脚垫', desc: '底部四个黑色橡胶脚垫。' },
  sidePanel: { name: '蓝色侧板', desc: '沿机身楔形轮廓内缩的蓝色侧板，白色包边。调节手轮安装在其上。' },
  dropper: { name: '滴管', desc: '用干净滴管吸取 1–2 滴液体样品，滴到下方折射棱镜的工作表面上（说明书步骤 4）。' },
  bottle: { name: '样品瓶', desc: '教学样品：20% 葡萄糖溶液（教学示例）。本仿真不用于真实实验报告。' },
  body: { name: '机身', desc: '白色楔形壳体，外形尺寸 290 × 180 × 390 mm（含目镜），约 9 kg（说明书口径）。' },
};

const LCD_W = 512;
const LCD_H = 256;

// 屏幕按键的绘制区域与命中区域共用同一份坐标，避免“看得到但点不到”。
export const SCREEN_KEY_AREAS = [
  { id: 'test', label: '测试', x: 300, y: 196, w: 96, h: 40 },
  { id: 'unit', label: '单位', x: 326, y: 104, w: 72, h: 40 },
  { id: 'calibrate', label: '测量校准', x: 410, y: 40, w: 86, h: 38 },
  { id: 'settings', label: '系统设置', x: 410, y: 88, w: 86, h: 38 },
  { id: 'save', label: '保存', x: 410, y: 136, w: 86, h: 38 },
  { id: 'history', label: '历史', x: 410, y: 184, w: 86, h: 38 },
];

const SCREEN_KEYS = Object.fromEntries(SCREEN_KEY_AREAS.map(key => [key.id, key]));

export function screenKeyAtUV(uv) {
  if (!uv) return null;
  const px = uv.x * LCD_W;
  const py = (1 - uv.y) * LCD_H;
  return SCREEN_KEY_AREAS.find(key =>
    px >= key.x && px <= key.x + key.w && py >= key.y && py <= key.y + key.h
  ) || null;
}

const damp = (cur, target, lambda, dt) => THREE.MathUtils.damp(cur, target, lambda, dt);
const easeInOut = t => t * t * (3 - 2 * t);
const clamp01 = v => Math.min(1, Math.max(0, v));

function smoothCanvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return { canvas: c, ctx, texture: tex };
}

// ---------- 侧面轮廓 (Z, Y) 米 ----------
const PROFILE = [
  [0.090, 0.010], [0.090, 0.150], [0.074, 0.160], [0.021, 0.250],
  [-0.035, 0.255], [-0.090, 0.244], [-0.090, 0.010],
];
function profileGeometry(points, width, bevel = 0.0025) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const depth = Math.max(0.001, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.9,
    bevelSegments: 2, steps: 1,
  });
  // shapex -> worldZ, extrusion -> -worldX ; 之后用 translate 在 X 上居中/定位
  geo.rotateY(-Math.PI / 2);
  return geo;
}
const insetProfile = (factor, cy = 0.135) => PROFILE.map(([z, y]) => [z * factor, cy + (y - cy) * factor]);

export function createInstrument() {
  const group = new THREE.Group();
  group.name = 'WYA-3S';
  const clickMeshes = [];
  const M = {
    white: new THREE.MeshPhysicalMaterial({ color: 0xf2efe9, roughness: 0.58, metalness: 0.02, clearcoat: 0.25, clearcoatRoughness: 0.6 }),
    blueSide: new THREE.MeshPhysicalMaterial({ color: 0x2b4bd8, roughness: 0.38, metalness: 0.25, clearcoat: 0.5, clearcoatRoughness: 0.35 }),
    bluePanel: new THREE.MeshPhysicalMaterial({ color: 0x3d7bd9, roughness: 0.32, metalness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.3 }),
    cream: new THREE.MeshStandardMaterial({ color: 0xf3ead2, roughness: 0.55, metalness: 0.02 }),
    blackPlastic: new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.52, metalness: 0.12 }),
    blackMatte: new THREE.MeshStandardMaterial({ color: 0x101114, roughness: 0.72, metalness: 0.05 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xb9bdc4, roughness: 0.3, metalness: 0.85 }),
    darkSteel: new THREE.MeshStandardMaterial({ color: 0x4a4e55, roughness: 0.38, metalness: 0.8 }),
    silverRing: new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.35, metalness: 0.9 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 0.32, metalness: 0.9 }),
    paper: new THREE.MeshStandardMaterial({ color: 0xf5f1e6, roughness: 0.92, metalness: 0, transparent: true }),
    glassDark: new THREE.MeshPhysicalMaterial({ color: 0x18242f, roughness: 0.08, metalness: 0.15, clearcoat: 1, emissive: 0x000000 }),
    lensBlue: new THREE.MeshPhysicalMaterial({ color: 0x1b2f4d, roughness: 0.05, metalness: 0.1, clearcoat: 1 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x2e3438, roughness: 0.9, metalness: 0 }),
    redSwitch: new THREE.MeshStandardMaterial({ color: 0xb3232a, roughness: 0.5, metalness: 0.1 }),
    lightStrip: new THREE.MeshStandardMaterial({ color: 0xe9e3d3, roughness: 0.5, metalness: 0.06 }),
  };

  function mesh(geo, mat, parent, x = 0, y = 0, z = 0, partId = null) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    if (partId) { m.userData.partId = partId; clickMeshes.push(m); }
    parent.add(m); return m;
  }
  function markPart(root, partId) {
    root.traverse(o => { if (o.isMesh) { o.userData.partId = partId; if (!clickMeshes.includes(o)) clickMeshes.push(o); } });
  }
  const cylX = (r, len, seg = 40) => { const g = new THREE.CylinderGeometry(r, r, len, seg); g.rotateZ(Math.PI / 2); return g; };
  const cylZ = (r, len, seg = 32) => { const g = new THREE.CylinderGeometry(r, r, len, seg); g.rotateX(Math.PI / 2); return g; };

  // ---------- 主体壳体 (楔形挤出) ----------
  const bodyGeo = profileGeometry(PROFILE, 0.29, 0.003);
  bodyGeo.translate(0.142, 0, 0);
  const body = mesh(bodyGeo, M.white, group, 0, 0, 0, 'body');

  // 蓝色侧板 (左右, 内缩跟随轮廓)
  const sideGeo = profileGeometry(insetProfile(0.88), 0.005, 0.001);
  const sideR = mesh(sideGeo, M.blueSide, group, 0, 0, 0, 'sidePanel'); sideR.position.x = 0.1465;
  const sideL = mesh(sideGeo, M.blueSide, group, 0, 0, 0, 'sidePanel'); sideL.position.x = -0.1415;

  // 脚垫
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    mesh(new THREE.CylinderGeometry(0.013, 0.014, 0.01, 24), M.rubber, group, sx * 0.125, 0.005, sz * 0.065, 'foot');
  }

  // ---------- 显示面板 (约59°斜面 C-D) ----------
  const panelGroup = new THREE.Group();
  const slopeMid = new THREE.Vector3(0, 0.205, 0.0475);
  const normal = new THREE.Vector3(0, 0.508, 0.862);
  panelGroup.position.copy(slopeMid).addScaledVector(normal, 0.003);
  const basis = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 0.862, -0.507),
    normal.clone(),
  );
  panelGroup.quaternion.setFromRotationMatrix(basis);
  group.add(panelGroup);
  mesh(new RoundedBoxGeometry(0.18, 0.108, 0.009, 3, 0.006), M.bluePanel, panelGroup, 0, 0, 0.002, 'screen');
  mesh(new RoundedBoxGeometry(0.16, 0.095, 0.004, 3, 0.005), M.cream, panelGroup, 0, 0, 0.0075, 'screen');

  // 奶油面板上的型号丝印
  const plateLabel = smoothCanvasTexture(512, 64, (ctx) => {
    ctx.clearRect(0, 0, 512, 64);
    ctx.fillStyle = '#1d4e9e'; ctx.font = '600 30px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('WYA-3S 数字阿贝折射仪', 256, 43);
  });
  const plateLabelMat = new THREE.MeshStandardMaterial({
    map: plateLabel.texture, transparent: true, roughness: 0.55, metalness: 0.02,
    polygonOffset: true, polygonOffsetFactor: -1,
  });
  const plateLabelMesh = mesh(new THREE.PlaneGeometry(0.128, 0.0095), plateLabelMat, panelGroup, 0, 0.0365, 0.0104, 'screen');
  plateLabelMesh.castShadow = false;

  // LCD CanvasTexture
  const lcd = smoothCanvasTexture(512, 256, () => {});
  const lcdMat = new THREE.MeshStandardMaterial({ map: lcd.texture, roughness: 0.62, metalness: 0.0, envMapIntensity: 0.06, emissive: 0xffffff, emissiveMap: lcd.texture, emissiveIntensity: 0 });
  const lcdMesh = mesh(new THREE.PlaneGeometry(0.138, 0.064), lcdMat, panelGroup, -0.006, -0.007, 0.0102, 'screen');
  lcdMesh.castShadow = false;
  lcdMesh.userData.screenSurface = true;

  let activeTargetKey = null;
  let lastScreen = null;

  function drawKey(key, options = {}) {
    const { ctx } = lcd;
    const target = activeTargetKey === key.id;
    const cx = key.x + key.w / 2;
    const cy = key.y + key.h / 2;
    ctx.save();
    if (target) {
      ctx.shadowColor = '#ffd84d';
      ctx.shadowBlur = 14;
    }
    ctx.fillStyle = target ? '#f0c84c' : (options.fill ?? '#2f6db4');
    ctx.beginPath(); ctx.roundRect(key.x, key.y, key.w, key.h, 6); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = target ? '#fff0a6' : (options.stroke ?? 'rgba(180,220,255,0.65)');
    ctx.lineWidth = target ? 3 : 1.5;
    ctx.stroke();
    ctx.fillStyle = target ? '#111a2a' : (options.text ?? '#eaf4ff');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (key.id === 'unit') {
      ctx.font = '600 9px sans-serif';
      ctx.fillText('单位', cx, cy - 7);
      ctx.font = '700 18px sans-serif';
      ctx.fillText(options.unitText || 'nD', cx, cy + 10);
    } else {
      ctx.font = `${key.id === 'test' ? '600 17px' : '600 15px'} sans-serif`;
      ctx.fillText(key.label, cx, cy + 1);
    }
    ctx.restore();
  }

  function drawScreen(s = {}) {
    lastScreen = s;
    const { ctx } = lcd; const W = 512, H = 256;
    ctx.clearRect(0, 0, W, H);
    if (s.state === 'off') {
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#0b1524'); g.addColorStop(0.5, '#060b14'); g.addColorStop(1, '#0a1220');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      ctx.beginPath(); ctx.moveTo(60, 256); ctx.lineTo(230, 0); ctx.lineTo(300, 0); ctx.lineTo(130, 256); ctx.closePath(); ctx.fill();
      lcdMat.emissiveIntensity = 0; lcd.texture.needsUpdate = true; return;
    }
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#122c4e'); g.addColorStop(0.55, '#0a1c34'); g.addColorStop(1, '#071426');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = '600 17px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('WYA-3S 数字阿贝折射仪', 18, 30);
    ctx.fillStyle = '#7fc4e8'; ctx.font = '14px sans-serif';
    ctx.fillText(`当前温度  ${s.temp ?? '20.0'} °C`, 18, 56);
    // 主读数
    ctx.fillStyle = '#d9e021'; ctx.font = '700 62px "Courier New", monospace'; ctx.textAlign = 'left';
    ctx.fillText(s.value ?? '1.33266', 22, 145);
    const unit = s.unit ?? 'nD';
    if (s.saved) {
      ctx.fillStyle = '#2e9e5b'; ctx.beginPath(); ctx.roundRect(22, 162, 92, 26, 13); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '600 14px sans-serif'; ctx.fillText('✓ 已保存', 36, 180);
    }
    if (s.state === 'done') {
      ctx.fillStyle = '#7fc4e8'; ctx.font = '600 15px sans-serif'; ctx.fillText('测量完成', 22, 182);
    }
    // 单位白键：读数右侧，第 10 步唯一有效按键
    drawKey(SCREEN_KEYS.unit, { fill: '#eef2f5', text: '#10233d', stroke: 'rgba(255,255,255,0.9)', unitText: unit === 'Brix' ? 'Brix' : 'nD' });
    // 右侧功能键：保存键单独占一行，避免与底部测试键重叠
    drawKey(SCREEN_KEYS.calibrate);
    drawKey(SCREEN_KEYS.settings);
    drawKey(SCREEN_KEYS.save);
    drawKey(SCREEN_KEYS.history);
    // 底部测试键：与右侧历史键完全分离，第 09 步唯一有效按键
    drawKey(SCREEN_KEYS.test, { fill: '#24548c' });
    ctx.fillStyle = 'rgba(220,235,250,0.75)'; ctx.font = '11px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('上海仪电物光仪器有限公司 · 教学仿真，非原厂软件', 18, 238);
    ctx.fillStyle = 'rgba(160,210,255,0.5)'; ctx.fillText(new Date().toISOString().slice(0, 10), 430, 22);
    lcdMat.emissiveIntensity = 0.55; lcd.texture.needsUpdate = true;
  }
  drawScreen({ state: 'off' });

  // 前脸 INESA 标识 (薄平面 + CanvasTexture)
  const logo = smoothCanvasTexture(256, 128, (ctx) => {
    ctx.clearRect(0, 0, 256, 128);
    ctx.fillStyle = '#1d4e9e'; ctx.font = '700 44px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('INESA', 8, 52);
    ctx.font = '600 26px sans-serif'; ctx.fillText('上海仪电', 10, 94);
  });
  const logoMat = new THREE.MeshStandardMaterial({ map: logo.texture, transparent: true, roughness: 0.5, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -1 });
  const logoMesh = mesh(new THREE.PlaneGeometry(0.062, 0.031), logoMat, group, 0.098, 0.042, 0.0938, 'body');
  logoMesh.castShadow = false;

  // 电源指示灯 (前脸左下)
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x331111, roughness: 0.3, emissive: 0x000000, emissiveIntensity: 1 });
  const led = mesh(new THREE.SphereGeometry(0.0045, 20, 14), ledMat, group, -0.115, 0.052, 0.0932, 'powerLed');
  led.scale.z = 0.55;

  // ---------- 调节手轮 ----------
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(0.145, 0.122, -0.012); group.add(wheelGroup);
  const wheelSpin = new THREE.Group(); wheelGroup.add(wheelSpin);
  mesh(cylX(0.0675, 0.03, 56), M.blackPlastic, wheelSpin, 0.019, 0, 0, 'handwheel');
  mesh(cylX(0.058, 0.006, 56), M.blackMatte, wheelSpin, 0.036, 0, 0, 'handwheel');
  // 滚花齿 (24, 径向重复薄齿)
  const toothGeo = new THREE.BoxGeometry(0.027, 0.011, 0.017);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const t = mesh(toothGeo, M.blackPlastic, wheelSpin, 0.019, Math.cos(a) * 0.0695, Math.sin(a) * 0.0695, 'handwheel');
    t.rotation.x = a;
  }
  mesh(cylX(0.023, 0.014, 40), M.silverRing, wheelSpin, 0.04, 0, 0, 'handwheel');
  mesh(cylX(0.0135, 0.007, 36), M.bluePanel, wheelSpin, 0.048, 0, 0, 'handwheel');
  // 手轮内侧轴套 (不旋转)
  mesh(cylX(0.026, 0.012, 40), M.darkSteel, wheelGroup, 0.004, 0, 0, 'sidePanel');

  // ---------- 目镜总成 -> 总高 0.390 ----------
  const eyeBase = new THREE.Group(); eyeBase.position.set(0, 0, 0); group.add(eyeBase);
  mesh(new THREE.CylinderGeometry(0.026, 0.037, 0.045, 48), M.blackPlastic, eyeBase, 0, 0.275, 0, 'eyepiece');
  // 锁紧环 (滚花)
  const lockRing = mesh(new THREE.CylinderGeometry(0.0245, 0.0245, 0.016, 48), M.darkSteel, eyeBase, 0, 0.305, 0, 'eyepiece');
  const ringTooth = new THREE.BoxGeometry(0.004, 0.015, 0.005);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const t = mesh(ringTooth, M.silverRing, eyeBase, Math.cos(a) * 0.0252, 0.305, Math.sin(a) * 0.0252, 'eyepiece');
    t.rotation.y = -a;
  }
  // 调节孔 (基座前侧小孔)
  const hole = mesh(cylZ(0.0042, 0.006, 20), M.blackMatte, eyeBase, 0, 0.268, 0.0335, 'adjustHole');
  hole.castShadow = false;
  // 调焦筒 + 目镜杯 (可旋转聚焦组)
  const focusGroup = new THREE.Group(); focusGroup.position.set(0, 0.313, 0); eyeBase.add(focusGroup);
  mesh(new THREE.CylinderGeometry(0.0185, 0.0185, 0.057, 40), M.blackPlastic, focusGroup, 0, 0.0285, 0, 'eyepiece');
  // 视度调节滚花环
  mesh(new THREE.CylinderGeometry(0.0212, 0.0212, 0.012, 40), M.darkSteel, focusGroup, 0, 0.045, 0, 'eyepiece');
  const focusTooth = new THREE.BoxGeometry(0.0035, 0.011, 0.0032);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const t = mesh(focusTooth, M.blackPlastic, focusGroup, Math.cos(a) * 0.0214, 0.045, Math.sin(a) * 0.0214, 'eyepiece');
    t.rotation.y = -a;
  }
  mesh(new THREE.CylinderGeometry(0.0235, 0.019, 0.02, 40), M.blackMatte, focusGroup, 0, 0.067, 0, 'eyepiece');
  const eyeLens = mesh(new THREE.CircleGeometry(0.0105, 32), M.lensBlue, focusGroup, 0, 0.0772, 0, 'eyepiece');
  eyeLens.rotation.x = -Math.PI / 2; eyeLens.castShadow = false;
  // 顶盖小观察孔视觉
  const eyeHole = mesh(new THREE.CircleGeometry(0.0038, 20), M.blackMatte, focusGroup, 0, 0.0774, 0, 'eyepiece');
  eyeHole.rotation.x = -Math.PI / 2; eyeHole.castShadow = false;

  // ---------- 棱镜组件 ----------
  const prismGroup = new THREE.Group(); prismGroup.position.set(0.015, 0, -0.062); group.add(prismGroup);
  mesh(new RoundedBoxGeometry(0.078, 0.012, 0.058, 2, 0.003), M.darkSteel, prismGroup, 0, 0.258, 0, 'prism');
  const lowerGlassMat = M.glassDark.clone();
  const lowerGlass = mesh(new THREE.BoxGeometry(0.046, 0.004, 0.042), lowerGlassMat, prismGroup, 0, 0.266, 0.002, 'prism');
  lowerGlass.castShadow = false;
  // 样品液膜
  const sampleFilmMat = new THREE.MeshPhysicalMaterial({ color: 0xd79a2e, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.55 });
  const sampleFilm = mesh(new THREE.BoxGeometry(0.044, 0.0016, 0.04), sampleFilmMat, prismGroup, 0, 0.2688, 0.002, 'prism');
  sampleFilm.visible = false; sampleFilm.castShadow = false;
  // 恒温管接口细节 (后侧两个小接头)
  mesh(cylZ(0.005, 0.016, 20), M.steel, prismGroup, -0.022, 0.26, -0.034, 'prism');
  mesh(cylZ(0.005, 0.016, 20), M.steel, prismGroup, 0.022, 0.26, -0.034, 'prism');
  // 擦镜纸 (两棱镜之间)
  const paperMat = M.paper.clone();
  const tissue = mesh(new THREE.BoxGeometry(0.052, 0.0012, 0.046), paperMat, prismGroup, 0, 0.2695, 0.002, 'tissue');
  tissue.castShadow = false;
  const tissueHome = tissue.position.clone();
  // 上棱镜盖 (后缘铰链)
  const coverPivot = new THREE.Group(); coverPivot.position.set(0, 0.271, -0.027); prismGroup.add(coverPivot);
  const coverBlock = mesh(new RoundedBoxGeometry(0.072, 0.015, 0.056, 2, 0.004), M.steel, coverPivot, 0, 0.0075, 0.028, 'prismCover');
  const upperGlassMat = M.glassDark.clone();
  const upperGlass = mesh(new THREE.BoxGeometry(0.046, 0.003, 0.042), upperGlassMat, coverPivot, 0, -0.0005, 0.028, 'prismCover');
  upperGlass.castShadow = false;
  mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.02, 20), M.blackPlastic, coverPivot, 0, 0.019, 0.048, 'prismCover').rotation.z = Math.PI / 2;
  for (const hx of [-0.024, 0, 0.024]) {
    const hgeo = cylX(0.0045, 0.016, 20);
    mesh(hgeo, M.darkSteel, coverPivot, hx, 0, 0, 'prism');
  }
  markPart(prismGroup, 'prism'); // 基座统一归棱镜；盖/纸在下方重新标记
  coverPivot.traverse(o => { if (o.isMesh) o.userData.partId = 'prismCover'; });
  tissue.userData.partId = 'tissue';

  // ---------- 聚光照明部件：后部单柱灯支架 + 灯筒 ----------
  const lampBasePos = new THREE.Vector3(0.072, 0.252, -0.073);
  // 固定在顶台上的滑轨 / 底座
  mesh(new RoundedBoxGeometry(0.118, 0.012, 0.036, 2, 0.004), M.darkSteel, group, lampBasePos.x, lampBasePos.y + 0.001, lampBasePos.z, 'lamp');
  mesh(new RoundedBoxGeometry(0.102, 0.007, 0.026, 2, 0.002), M.silverRing, group, lampBasePos.x, lampBasePos.y + 0.008, lampBasePos.z, 'lamp');

  const lampArm = new THREE.Group();
  lampArm.position.copy(lampBasePos);
  group.add(lampArm);
  mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.022, 24), M.darkSteel, lampArm, 0, 0.011, 0, 'lamp');

  // 单柱灯支架：一根立柱 + 一段短横臂，保持支架感，不做成提手
  const bracketZ = -0.018;
  mesh(new RoundedBoxGeometry(0.022, 0.09, 0.017, 2, 0.006), M.blackPlastic, lampArm, 0, 0.045, bracketZ, 'lamp');
  mesh(new RoundedBoxGeometry(0.005, 0.074, 0.002, 1, 0.001), M.lightStrip, lampArm, 0, 0.045, bracketZ + 0.0095, 'lamp');
  mesh(new RoundedBoxGeometry(0.052, 0.016, 0.017, 2, 0.006), M.blackPlastic, lampArm, -0.024, 0.086, bracketZ, 'lamp');
  mesh(new THREE.SphereGeometry(0.0115, 20, 16), M.blackPlastic, lampArm, -0.047, 0.086, bracketZ, 'lamp');

  const lampHead = new THREE.Group();
  lampHead.position.set(-0.043, 0.088, 0.003);
  lampArm.add(lampHead);
  const prismWorld = new THREE.Vector3(0.015, 0.268, -0.06);
  lampArm.updateMatrixWorld(true);
  lampHead.lookAt(prismWorld.clone());
  const lampBodyGeo = cylZ(0.016, 0.056, 36);
  mesh(lampBodyGeo, M.blackPlastic, lampHead, 0, 0, 0, 'lamp');
  const lampRing = mesh(new THREE.TorusGeometry(0.0165, 0.0026, 12, 36), M.gold, lampHead, 0, 0, -0.022, 'lamp');
  // 金色快接接头
  mesh(cylZ(0.0095, 0.016, 24), M.gold, lampHead, 0, 0, -0.032, 'lamp');
  const goldCollar = mesh(new THREE.CylinderGeometry(0.0115, 0.0125, 0.005, 24), M.gold, lampHead, 0, 0, -0.041, 'lamp');
  goldCollar.rotation.x = Math.PI / 2;
  const lampLensMat = new THREE.MeshStandardMaterial({ color: 0x8a7a55, roughness: 0.25, emissive: 0xffb45e, emissiveIntensity: 0 });
  const lampLens = mesh(new THREE.CircleGeometry(0.0135, 32), lampLensMat, lampHead, 0, 0, 0.0285, 'lamp');
  lampLens.castShadow = false;
  // 柔和光锥：说明灯光落在后方可开盖滴料台上
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffd08a, transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const beam = mesh(new THREE.CylinderGeometry(0.03, 0.004, 0.065, 24, 1, true), beamMat, lampHead, 0, 0, 0.061, 'lamp');
  beam.rotation.x = Math.PI / 2;
  beam.castShadow = false; beam.receiveShadow = false;
  // 聚光镜筒前小环
  mesh(new THREE.TorusGeometry(0.014, 0.0028, 10, 32), M.darkSteel, lampHead, 0, 0, 0.026, 'lamp');
  // 射灯 + 光标靶 (靶加在 group 上, spotlight.target 需在场景图中)
  const spotTarget = new THREE.Object3D(); spotTarget.position.copy(prismWorld); group.add(spotTarget);
  const spot = new THREE.SpotLight(0xffc37a, 0, 0.7, 0.42, 0.55, 1.2);
  spot.position.set(0, 0, 0.03); lampHead.add(spot); spot.target = spotTarget;
  const lampGlow = new THREE.PointLight(0xffbf74, 0, 0.45, 1.6);
  lampGlow.position.set(0, 0, 0.05); lampHead.add(lampGlow);
  lampArm.rotation.y = -0.55;
  // ---------- 背部电源插座 + 开关 + 线缆 ----------
  const backPanel = mesh(new RoundedBoxGeometry(0.056, 0.042, 0.008, 2, 0.002), M.blackMatte, group, 0.088, 0.068, -0.0915, 'power');
  const switchMesh = mesh(new RoundedBoxGeometry(0.016, 0.022, 0.01, 2, 0.002), M.redSwitch, group, 0.088, 0.068, -0.097, 'power');
  const switchHomeZ = switchMesh.position.z;
  mesh(new THREE.BoxGeometry(0.03, 0.05, 0.003), M.darkSteel, group, -0.07, 0.075, -0.0938, 'body'); // 铭牌
  for (let i = 0; i < 4; i++) mesh(new THREE.BoxGeometry(0.07, 0.0035, 0.002), M.blackMatte, group, -0.06, 0.035 + i * 0.009, -0.0936, 'body');
  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.088, 0.055, -0.096),
    new THREE.Vector3(0.04, 0.018, -0.17),
    new THREE.Vector3(-0.1, 0.006, -0.28),
    new THREE.Vector3(-0.32, 0.005, -0.24),
  ]);
  const cable = mesh(new THREE.TubeGeometry(cableCurve, 32, 0.0045, 10), M.blackMatte, group, 0, 0, 0, 'power');
  cable.castShadow = true;

  // ---------- 滴管与清洁擦 (教学动画道具) ----------
  const dropperGroup = new THREE.Group(); group.add(dropperGroup);
  const dropperRest = { pos: new THREE.Vector3(0.27, 0.014, 0.17), rotZ: Math.PI / 2 - 0.12, rotY: -0.5 };
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xdfeaf2, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.38, envMapIntensity: 0.35 });
  const tube = mesh(new THREE.CylinderGeometry(0.0038, 0.0028, 0.095, 20), glassMat, dropperGroup, 0, 0, 0, 'dropper');
  mesh(new THREE.CylinderGeometry(0.0028, 0.0009, 0.022, 16), glassMat, dropperGroup, 0, -0.058, 0, 'dropper');
  const bulb = mesh(new THREE.SphereGeometry(0.0095, 24, 18), new THREE.MeshStandardMaterial({ color: 0x7a2e28, roughness: 0.85 }), dropperGroup, 0, 0.056, 0, 'dropper');
  bulb.scale.set(1, 1.35, 1);
  dropperGroup.position.copy(dropperRest.pos);
  dropperGroup.rotation.set(0, dropperRest.rotY, dropperRest.rotZ);
  const dropMat = new THREE.MeshPhysicalMaterial({ color: 0xd79a2e, roughness: 0.1, transparent: true, opacity: 0.8 });
  const fallingDrop = mesh(new THREE.SphereGeometry(0.0038, 16, 12), dropMat, group, 0.015, -1, -0.06, 'dropper');
  fallingDrop.visible = false; fallingDrop.castShadow = false;

  const clothMat = new THREE.MeshStandardMaterial({ color: 0xe8eef2, roughness: 0.95 });
  const cloth = mesh(new RoundedBoxGeometry(0.05, 0.005, 0.042, 2, 0.002), clothMat, group, 0.015, -1, -0.06, 'prism');
  cloth.visible = false;

  // 台面擦镜纸摞 (静态道具)
  const stackGroup = new THREE.Group(); stackGroup.position.set(-0.29, 0, 0.13); stackGroup.rotation.y = 0.35; group.add(stackGroup);
  for (let i = 0; i < 3; i++) {
    const s = mesh(new THREE.BoxGeometry(0.062, 0.0012, 0.05), M.paper, stackGroup, (i - 1) * 0.0015, 0.0012 + i * 0.0013, 0, 'tissue');
    s.rotation.y = (i - 1) * 0.06; s.castShadow = false;
  }

  // ---------- 动画状态 ----------
  const anim = {
    cover: 0, coverTarget: 0,          // 0闭合 1打开
    paperT: 0, paperTarget: 0,        // 0在棱镜间 1已移到台面
    lampArm: -0.55, lampArmTarget: -0.55,
    lampLevel: 0, lampLevelTarget: 0, // 0关 0.35通电待机 1对准照明
    focus: 0, focusTarget: 0,
    flash: 0,
    sampleAnim: null, cleanAnim: null,
    power: false,
  };
  const paperBenchPos = new THREE.Vector3(-0.33, 0.002, 0.25);

  function updateDropper(dt) {
    if (!anim.sampleAnim) return;
    const a = anim.sampleAnim; a.t += dt;
    const T = 1.9;
    const g = dropperGroup;
    const above = new THREE.Vector3(0.02, 0.37, -0.005);
    if (a.t < 0.55) { // 移到棱镜上方
      const k = easeInOut(a.t / 0.55);
      g.position.lerpVectors(dropperRest.pos, above, k);
      g.rotation.set(
        THREE.MathUtils.lerp(0, 0.5, k),
        THREE.MathUtils.lerp(dropperRest.rotY, 0, k),
        THREE.MathUtils.lerp(dropperRest.rotZ, 0.18, k),
      );
    } else if (a.t < 1.25) { // 滴落
      const k = (a.t - 0.55) / 0.7;
      g.position.copy(above); g.position.y = above.y - Math.sin(k * Math.PI) * 0.012;
      g.rotation.set(0.5, 0, 0.18 - k * 0.1);
      bulb.scale.y = 1.35 - Math.sin(Math.min(1, k * 1.4) * Math.PI) * 0.28;
      fallingDrop.visible = true;
      const tipY = g.position.y - 0.115;
      fallingDrop.position.set(0.02, THREE.MathUtils.lerp(tipY, 0.271, easeInOut(k)), -0.06);
      fallingDrop.scale.set(1, 1.25 - k * 0.8, 1);
      if (k > 0.96) { fallingDrop.visible = false; sampleFilm.visible = true; }
    } else if (a.t < T) { // 返回
      const k = easeInOut((a.t - 1.25) / (T - 1.25));
      g.position.lerpVectors(above, dropperRest.pos, k);
      g.rotation.set(
        THREE.MathUtils.lerp(0.5, 0, k),
        THREE.MathUtils.lerp(0, dropperRest.rotY, k),
        THREE.MathUtils.lerp(0.08, dropperRest.rotZ, k),
      );
      bulb.scale.y = 1.35;
    } else {
      g.position.copy(dropperRest.pos); g.rotation.set(0, dropperRest.rotY, dropperRest.rotZ);
      anim.sampleAnim = null;
    }
  }
  function updateClean(dt) {
    if (!anim.cleanAnim) return;
    const a = anim.cleanAnim; a.t += dt;
    const T = 1.35, k = clamp01(a.t / T);
    cloth.visible = true;
    const wipe = Math.sin(k * Math.PI * 3) * 0.014;
    cloth.position.set(0.015 + wipe, 0.2755, -0.06 + Math.cos(k * Math.PI * 2) * 0.006);
    cloth.rotation.y = wipe * 4;
    if (k >= 1) { cloth.visible = false; anim.cleanAnim = null; anim.flash = 1; }
  }

  return {
    group, clickMeshes, PART_INFO,
    body, lcdMesh,
    update(dt) {
      if (dt <= 0) return false;
      let moving = false;
      const prev = { c: anim.cover, p: anim.paperT, l: anim.lampArm, lv: anim.lampLevel, f: anim.focus };
      anim.cover = damp(anim.cover, anim.coverTarget, 7, dt);
      anim.paperT = damp(anim.paperT, anim.paperTarget, 4.5, dt);
      anim.lampArm = damp(anim.lampArm, anim.lampArmTarget, 5, dt);
      anim.lampLevel = damp(anim.lampLevel, anim.lampLevelTarget, 6, dt);
      anim.focus = damp(anim.focus, anim.focusTarget, 5, dt);
      if ([anim.cover, anim.paperT, anim.lampArm, anim.lampLevel, anim.focus].some((v, i) => Math.abs(v - prev[['c', 'p', 'l', 'lv', 'f'][i]]) > 1e-4)) moving = true;

      coverPivot.rotation.x = -anim.cover * 1.12;
      // 擦镜纸: 棱镜间 -> 弧线移到台面左侧
      const pk = easeInOut(clamp01(anim.paperT));
      tissue.position.lerpVectors(tissueHome, new THREE.Vector3(paperBenchPos.x - prismGroup.position.x, paperBenchPos.y - 0.2695 + 0.2695 - 0.2695 + paperBenchPos.y, paperBenchPos.z - prismGroup.position.z), pk);
      tissue.position.y = THREE.MathUtils.lerp(tissueHome.y, 0.0025, pk) + Math.sin(pk * Math.PI) * 0.045;
      tissue.rotation.y = pk * 0.7;
      tissue.rotation.x = pk * 0.06;

      lampArm.rotation.y = anim.lampArm;
      const lv = anim.lampLevel;
      spot.intensity = lv * 14;
      lampGlow.intensity = lv * 1.4;
      lampLensMat.emissiveIntensity = lv * 2.6;
      beamMat.opacity = lv * 0.1;
      beam.visible = lv > 0.02;

      focusGroup.rotation.y = anim.focus * 0.9;
      focusGroup.position.y = 0.313 + anim.focus * 0.003;

      if (anim.flash > 0) {
        anim.flash = Math.max(0, anim.flash - dt * 0.8);
        const f = anim.flash * 0.55;
        lowerGlassMat.emissive.setRGB(f * 0.7, f * 0.75, f * 0.85);
        upperGlassMat.emissive.setRGB(f * 0.7, f * 0.75, f * 0.85);
        moving = true;
      } else { lowerGlassMat.emissive.setRGB(0, 0, 0); upperGlassMat.emissive.setRGB(0, 0, 0); }

      if (anim.sampleAnim) { updateDropper(dt); moving = true; }
      if (anim.cleanAnim) { updateClean(dt); moving = true; }
      return moving;
    },
    setPower(on) {
      anim.power = on;
      anim.lampLevelTarget = on ? Math.max(anim.lampLevelTarget, 0.35) : 0;
      if (!on) anim.lampLevelTarget = 0;
      ledMat.emissive.set(on ? 0x2eff7a : 0x000000); ledMat.emissiveIntensity = on ? 1.6 : 0;
      ledMat.color.set(on ? 0x1d4d2a : 0x331111);
      switchMesh.position.z = switchHomeZ + (on ? -0.003 : 0);
      if (on) drawScreen({ state: 'standby', value: '1.33266', temp: '28.1', unit: 'nD' });
      else drawScreen({ state: 'off' });
    },
    setPrismOpen(open) { anim.coverTarget = open ? 1 : 0; },
    setPaperRemoved(removed) { anim.paperTarget = removed ? 1 : 0; },
    cleanPrism() { anim.cleanAnim = { t: 0 }; },
    addSampleAnimation() { anim.sampleAnim = { t: 0 }; fallingDrop.visible = false; },
    setSampleVisible(v) { sampleFilm.visible = v; },
    setIlluminated(on) {
      anim.lampArmTarget = on ? 0 : -0.55;
      anim.lampLevelTarget = on ? 1 : (anim.power ? 0.35 : 0);
    },
    setFocused(on) { anim.focusTarget = on ? 1 : 0; },
    setHandwheel(deg) { wheelSpin.rotation.x = THREE.MathUtils.degToRad(deg); },
    screen: {
      setTargetKey(key) {
        if (activeTargetKey === key) return;
        activeTargetKey = key;
        if (lastScreen) drawScreen(lastScreen);
      },
      standby() { drawScreen({ state: 'standby', value: '1.33266', temp: '28.1', unit: 'nD' }); },
      measuring(unit) { drawScreen({ state: 'measuring', value: '------', temp: '20.0', unit }); },
      measured(unit, saved = false) {
        drawScreen({
          state: saved ? 'saved' : 'measured',
          value: unit === 'Brix' ? '24.8%' : '1.36394', temp: '20.0', unit, saved,
        });
      },
      done(unit) { drawScreen({ state: 'done', value: unit === 'Brix' ? '24.8%' : '1.36394', temp: '20.0', unit }); },
      off() { drawScreen({ state: 'off' }); },
    },
    debug() {
      return {
        sample: anim.sampleAnim ? { t: anim.sampleAnim.t } : null,
        dropper: dropperGroup.position.toArray(),
        cover: anim.cover,
        lampArm: anim.lampArm,
        lampLevel: anim.lampLevel,
      };
    },
    reset() {
      anim.coverTarget = 0; anim.paperTarget = 0; anim.lampArmTarget = -0.55;
      anim.lampLevelTarget = 0; anim.focusTarget = 0; anim.flash = 0;
      anim.sampleAnim = null; anim.cleanAnim = null; anim.power = false;
      sampleFilm.visible = false; fallingDrop.visible = false; cloth.visible = false;
      dropperGroup.position.copy(dropperRest.pos);
      dropperGroup.rotation.set(0, dropperRest.rotY, dropperRest.rotZ);
      bulb.scale.set(1, 1.35, 1);
      wheelSpin.rotation.x = THREE.MathUtils.degToRad(-130);
      ledMat.emissive.set(0x000000);
      switchMesh.position.z = switchHomeZ;
      drawScreen({ state: 'off' });
    },
    dispose() {
      group.traverse(o => { o.geometry?.dispose?.(); });
      for (const m of Object.values(M)) m.dispose?.();
    },
  };
}
