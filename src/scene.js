// scene.js - 暗色实验室台面 + 摄影棚背景 + WYA-3S 仪器
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createInstrument } from './instrument.js';

function benchTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#262b2e'; ctx.fillRect(0, 0, 512, 512);
  let seed = 42;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 9000; i++) {
    const v = 28 + rnd() * 26;
    ctx.fillStyle = `rgba(${v},${v + 4},${v + 7},${0.25 + rnd() * 0.4})`;
    ctx.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  for (let i = 0; i < 26; i++) { // 淡色磨痕
    ctx.strokeStyle = `rgba(180,190,195,${0.03 + rnd() * 0.05})`; ctx.lineWidth = 1;
    ctx.beginPath(); const x = rnd() * 512, y = rnd() * 512;
    ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 120, y + (rnd() - 0.5) * 40); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(3, 2);
  tex.anisotropy = 8;
  return tex;
}

function backdropTexture() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#11161c'); g.addColorStop(0.55, '#1a2129'); g.addColorStop(1, '#12171d');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 4, 512);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createScene({ renderer }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d1116);
  scene.fog = new THREE.FogExp2(0x0d1116, 0.16);

  // ---- 实验台 ----
  const benchMat = new THREE.MeshStandardMaterial({ map: benchTexture(), color: 0xe2e7e9, roughness: 0.88, metalness: 0.04 });
  const bench = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.05, 1.05, 3, 0.012), benchMat);
  bench.position.set(0, -0.025, 0.02); bench.receiveShadow = true; bench.castShadow = true;
  scene.add(bench);
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x6d7478, roughness: 0.45, metalness: 0.6 });
  const edge = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.008, 0.006), edgeMat);
  edge.position.set(0, -0.008, 0.548); scene.add(edge);
  // 台下支撑与地面
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x161a1e, roughness: 0.95 });
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.8), darkMat);
    leg.position.set(sx * 0.72, -0.3, 0.02); scene.add(leg);
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshStandardMaterial({ color: 0x11151a, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.55; floor.receiveShadow = true; scene.add(floor);
  // 背景墙 (柔和渐变, 产品摄影棚)
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.5), new THREE.MeshBasicMaterial({ map: backdropTexture(), fog: false }));
  wall.position.set(0, 1.4, -1.25); scene.add(wall);

  // ---- 仪器 ----
  const instrument = createInstrument();
  scene.add(instrument.group);

  // ---- 台面样品瓶 (20% 葡萄糖溶液, 教学示例) ----
  const bottleGroup = new THREE.Group(); bottleGroup.position.set(0.30, 0, -0.1); scene.add(bottleGroup);
  const amber = new THREE.MeshPhysicalMaterial({ color: 0x9a5b14, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.85 });
  const bottleBody = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.022, 0.055, 32), amber);
  bottleBody.position.y = 0.028; bottleBody.castShadow = true; bottleBody.receiveShadow = true; bottleGroup.add(bottleBody);
  const bottleNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.014, 0.018, 24), amber);
  bottleNeck.position.y = 0.062; bottleGroup.add(bottleNeck);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 0.014, 24), new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.6 }));
  cap.position.y = 0.076; cap.castShadow = true; bottleGroup.add(cap);
  // 瓶身标签
  const labelCanvas = document.createElement('canvas'); labelCanvas.width = 256; labelCanvas.height = 128;
  const lctx = labelCanvas.getContext('2d');
  lctx.fillStyle = '#f4efe2'; lctx.fillRect(0, 0, 256, 128);
  lctx.fillStyle = '#233248'; lctx.font = '700 30px sans-serif'; lctx.textAlign = 'center';
  lctx.fillText('20% 葡萄糖溶液', 128, 52);
  lctx.font = '20px sans-serif'; lctx.fillStyle = '#5a6572'; lctx.fillText('教学样品', 128, 88);
  const labelTex = new THREE.CanvasTexture(labelCanvas); labelTex.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.015), new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.7 }));
  label.position.set(0, 0.03, 0.0218); bottleGroup.add(label);
  bottleBody.userData.partId = 'bottle';
  instrument.clickMeshes.push(bottleBody);
  cap.userData.partId = 'bottle'; instrument.clickMeshes.push(cap);

  // 台面参照: 小钢尺 (尺度感, 150mm)
  const ruler = new THREE.Group(); ruler.position.set(-0.28, 0.0012, -0.16); ruler.rotation.y = 0.28; scene.add(ruler);
  const rulerMesh = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.0012, 0.018), new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.35, metalness: 0.8 }));
  rulerMesh.receiveShadow = true; ruler.add(rulerMesh);
  for (let i = 0; i <= 15; i++) {
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.0008, 0.0006, i % 5 === 0 ? 0.008 : 0.005), new THREE.MeshBasicMaterial({ color: 0x333a40 }));
    tick.position.set(-0.07 + i * 0.01, 0.001, 0.004); ruler.add(tick);
  }

  return {
    scene, instrument,
    update(dt) {
      return instrument.update(dt);
    },
    dispose() {
      scene.traverse(o => { o.geometry?.dispose?.(); });
      instrument.dispose();
    },
  };
}
