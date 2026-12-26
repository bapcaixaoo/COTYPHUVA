// Hệ thống Hào Quang + Bông Tuyết (Snowflake) tối ưu 60 FPS, Zero GC cho ô Lễ Hội (×2 tiền thuê)
// - Tổng 3 draw call dùng chung toàn bàn cờ (đĩa sáng nền, màng hào quang đứng, cụm bông tuyết)
// - Texture vẽ sẵn bằng Canvas 2D offscreen 1 lần khi khởi tạo (không PointLight, không Bloom)
// - Chế độ thường: 32 bông tuyết/ô xoáy vòng quanh tòa nhà; Siêu nhẹ: 12 bông tuyết chậm + hào quang tĩnh nhẹ
import * as THREE from 'three';

const MAX_SLOTS = 8;
const FLAKES_NORMAL = 32;
const FLAKES_ULTRA = 12;
const MAX_FLAKES = MAX_SLOTS * FLAKES_NORMAL;

export interface FestivalTarget {
  x: number;
  y: number;
  z: number;
  rotY: number;
  auraRadius: number;
  veilHeight: number;
  snowHeightMax: number;
  snowRadiusMin: number;
  snowRadiusMax: number;
  badgeY: number;
}

function createAuraDiscTexture(): THREE.CanvasTexture {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const c = S / 2;

  ctx.clearRect(0, 0, S, S);
  const grad = ctx.createRadialGradient(c, c, S * 0.06, c, c, S * 0.5);
  grad.addColorStop(0.0, 'rgba(255, 251, 235, 0.92)');
  grad.addColorStop(0.32, 'rgba(254, 240, 138, 0.72)');
  grad.addColorStop(0.62, 'rgba(250, 204, 21, 0.34)');
  grad.addColorStop(0.84, 'rgba(224, 242, 254, 0.24)');
  grad.addColorStop(1.0, 'rgba(224, 242, 254, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // Vòng sáng mảnh ôm chân tòa nhà
  ctx.beginPath();
  ctx.arc(c, c, S * 0.39, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(254, 249, 195, 0.72)';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function createAuraVeilTexture(): THREE.CanvasTexture {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, S, S);
  // Đáy sáng vàng kim ấm -> thân trắng băng lung linh -> đỉnh tan mượt
  const grad = ctx.createLinearGradient(0, S, 0, 0);
  grad.addColorStop(0.0, 'rgba(250, 204, 21, 0.0)');
  grad.addColorStop(0.14, 'rgba(254, 240, 138, 0.68)');
  grad.addColorStop(0.45, 'rgba(224, 242, 254, 0.36)');
  grad.addColorStop(0.78, 'rgba(255, 255, 255, 0.14)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // 8 vệt sáng dọc mảnh tạo cảm giác màng hào quang dâng nhẹ quanh công trình
  for (let i = 0; i < 8; i++) {
    const x = ((i + 0.5) / 8) * S;
    const beamGrad = ctx.createLinearGradient(x, S, x, 0);
    beamGrad.addColorStop(0.0, 'rgba(254, 240, 138, 0.0)');
    beamGrad.addColorStop(0.18, 'rgba(255, 251, 235, 0.52)');
    beamGrad.addColorStop(0.62, 'rgba(224, 242, 254, 0.24)');
    beamGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(x - 3.5, 0, 7, S);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function createSnowflakeTexture(): THREE.CanvasTexture {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const c = S / 2;

  ctx.clearRect(0, 0, S, S);

  // Quầng sáng mềm phía sau bông tuyết
  const glow = ctx.createRadialGradient(c, c, 2, c, c, S * 0.44);
  glow.addColorStop(0.0, 'rgba(255, 255, 255, 0.85)');
  glow.addColorStop(0.42, 'rgba(224, 242, 254, 0.36)');
  glow.addColorStop(1.0, 'rgba(224, 242, 254, 0.0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, S, S);

  // 6 cánh tuyết đối xứng sắc nét
  ctx.save();
  ctx.translate(c, c);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);

    // Trục chính
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -48);
    ctx.stroke();

    // Cặp nhánh V thứ nhất (gần tâm)
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(-11, -30);
    ctx.moveTo(0, -20);
    ctx.lineTo(11, -30);
    ctx.stroke();

    // Cặp nhánh V thứ hai (gần đầu cánh)
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(-9, -43);
    ctx.moveTo(0, -34);
    ctx.lineTo(9, -43);
    ctx.stroke();

    ctx.restore();
  }

  // Tâm lục giác sáng
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const x = Math.cos(a) * 10;
    const y = Math.sin(a) * 10;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export class FestivalAuraSystem {
  readonly group = new THREE.Group();

  private readonly discTex: THREE.CanvasTexture;
  private readonly veilTex: THREE.CanvasTexture;
  private readonly flakeTex: THREE.CanvasTexture;

  private readonly discGeo: THREE.PlaneGeometry;
  private readonly veilGeo: THREE.CylinderGeometry;
  private readonly flakeGeo: THREE.PlaneGeometry;

  private readonly discMat: THREE.MeshBasicMaterial;
  private readonly veilMat: THREE.MeshBasicMaterial;
  private readonly flakeMat: THREE.MeshBasicMaterial;

  private readonly discMesh: THREE.InstancedMesh;
  private readonly veilMesh: THREE.InstancedMesh;
  private readonly snowMesh: THREE.InstancedMesh;
  private readonly badgePool: THREE.Sprite[] = [];

  private readonly slots: FestivalTarget[] = [];
  private slotCount = 0;
  private ultraLight: boolean;
  private clock = 0;

  // Dữ liệu hạt bông tuyết cấp phát sẵn 1 lần (Zero GC)
  private readonly flakeAngle0 = new Float32Array(MAX_FLAKES);
  private readonly flakeRadiusNorm = new Float32Array(MAX_FLAKES);
  private readonly flakeHeight0 = new Float32Array(MAX_FLAKES);
  private readonly flakeOmega = new Float32Array(MAX_FLAKES);
  private readonly flakeVSpeed = new Float32Array(MAX_FLAKES);
  private readonly flakePhase = new Float32Array(MAX_FLAKES);
  private readonly flakeSize = new Float32Array(MAX_FLAKES);
  private readonly flakeSpin0 = new Float32Array(MAX_FLAKES);
  private readonly flakeSpinSpeed = new Float32Array(MAX_FLAKES);
  private readonly flakeDir = new Float32Array(MAX_FLAKES);

  // Scratch objects dùng lại mỗi frame (Zero GC)
  private readonly _mat = new THREE.Matrix4();
  private readonly _pos = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _spinQuat = new THREE.Quaternion();
  private readonly _scale = new THREE.Vector3();
  private readonly _color = new THREE.Color();
  private readonly _invBoardQuat = new THREE.Quaternion();
  private readonly _billboardQuat = new THREE.Quaternion();
  private readonly _zAxis = new THREE.Vector3(0, 0, 1);
  private readonly _yAxis = new THREE.Vector3(0, 1, 0);
  private readonly _colorIce = new THREE.Color('#e0f2fe');
  private readonly _colorGold = new THREE.Color('#fef08a');

  constructor(badgeMat: THREE.SpriteMaterial, initialUltraLight: boolean) {
    this.ultraLight = initialUltraLight;

    for (let i = 0; i < MAX_SLOTS; i++) {
      this.slots.push({
        x: 0,
        y: 0,
        z: 0,
        rotY: 0,
        auraRadius: 1,
        veilHeight: 1.5,
        snowHeightMax: 2.0,
        snowRadiusMin: 0.42,
        snowRadiusMax: 0.88,
        badgeY: 1.4,
      });
    }

    // Khởi tạo tham số giả ngẫu nhiên ổn định cho toàn bộ MAX_FLAKES bông tuyết
    for (let i = 0; i < MAX_FLAKES; i++) {
      const localIdx = i % FLAKES_NORMAL;
      this.flakeAngle0[i] = (localIdx / FLAKES_NORMAL) * Math.PI * 2 + ((i * 1.6180339) % 1) * 0.45;
      this.flakeRadiusNorm[i] = ((i * 0.37123) % 1);
      this.flakeHeight0[i] = ((localIdx + 0.5) / FLAKES_NORMAL + ((i * 0.193) % 0.1)) % 1;
      const dir = localIdx % 2 === 0 ? 1 : -1; // nửa dâng nhẹ, nửa rơi nhẹ
      this.flakeDir[i] = dir;
      this.flakeOmega[i] = (0.58 + ((i * 0.271) % 0.52)) * (localIdx % 3 === 0 ? -1 : 1);
      this.flakeVSpeed[i] = 0.11 + ((i * 0.149) % 0.11);
      this.flakePhase[i] = (i * 2.39996) % (Math.PI * 2);
      this.flakeSize[i] = 0.14 + ((i * 0.083) % 0.11);
      this.flakeSpin0[i] = (i * 1.13) % (Math.PI * 2);
      this.flakeSpinSpeed[i] = (0.7 + ((i * 0.41) % 1.1)) * dir;
    }

    this.discTex = createAuraDiscTexture();
    this.veilTex = createAuraVeilTexture();
    this.flakeTex = createSnowflakeTexture();

    this.discGeo = new THREE.PlaneGeometry(1, 1);
    this.discGeo.rotateX(-Math.PI / 2);

    this.veilGeo = new THREE.CylinderGeometry(0.68, 0.58, 1, 24, 1, true);
    this.veilGeo.translate(0, 0.5, 0);

    this.flakeGeo = new THREE.PlaneGeometry(1, 1);

    this.discMat = new THREE.MeshBasicMaterial({
      map: this.discTex,
      color: '#ffffff',
      transparent: true,
      opacity: initialUltraLight ? 0.72 : 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.veilMat = new THREE.MeshBasicMaterial({
      map: this.veilTex,
      color: '#ffffff',
      transparent: true,
      opacity: initialUltraLight ? 0.36 : 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.flakeMat = new THREE.MeshBasicMaterial({
      map: this.flakeTex,
      color: '#ffffff',
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.discMesh = new THREE.InstancedMesh(this.discGeo, this.discMat, MAX_SLOTS);
    this.discMesh.castShadow = false;
    this.discMesh.receiveShadow = false;
    this.discMesh.frustumCulled = false;
    this.discMesh.renderOrder = 1;
    this.discMesh.count = 0;
    this.discMesh.visible = false;

    this.veilMesh = new THREE.InstancedMesh(this.veilGeo, this.veilMat, MAX_SLOTS);
    this.veilMesh.castShadow = false;
    this.veilMesh.receiveShadow = false;
    this.veilMesh.frustumCulled = false;
    this.veilMesh.renderOrder = 2;
    this.veilMesh.count = 0;
    this.veilMesh.visible = false;

    this.snowMesh = new THREE.InstancedMesh(this.flakeGeo, this.flakeMat, MAX_FLAKES);
    this.snowMesh.castShadow = false;
    this.snowMesh.receiveShadow = false;
    this.snowMesh.frustumCulled = false;
    this.snowMesh.renderOrder = 3;
    this.snowMesh.count = 0;
    this.snowMesh.visible = false;

    const initWhite = new THREE.Color('#ffffff');
    for (let i = 0; i < MAX_FLAKES; i++) {
      this.snowMesh.setColorAt(i, initWhite);
    }
    if (this.snowMesh.instanceColor) this.snowMesh.instanceColor.needsUpdate = true;

    this.group.add(this.discMesh, this.veilMesh, this.snowMesh);

    for (let i = 0; i < MAX_SLOTS; i++) {
      const sp = new THREE.Sprite(badgeMat);
      sp.scale.set(1.18, 0.32, 1);
      sp.visible = false;
      sp.renderOrder = 4;
      this.group.add(sp);
      this.badgePool.push(sp);
    }
  }

  hasActive(): boolean {
    return this.slotCount > 0;
  }

  syncTargets(targets: FestivalTarget[]): void {
    const n = Math.min(targets.length, MAX_SLOTS);
    this.slotCount = n;
    for (let i = 0; i < n; i++) {
      const src = targets[i];
      const dst = this.slots[i];
      dst.x = src.x;
      dst.y = src.y;
      dst.z = src.z;
      dst.rotY = src.rotY;
      dst.auraRadius = src.auraRadius;
      dst.veilHeight = src.veilHeight;
      dst.snowHeightMax = src.snowHeightMax;
      dst.snowRadiusMin = src.snowRadiusMin;
      dst.snowRadiusMax = src.snowRadiusMax;
      dst.badgeY = src.badgeY;

      const sp = this.badgePool[i];
      sp.position.set(src.x, src.badgeY, src.z);
      sp.visible = true;
    }
    for (let i = n; i < MAX_SLOTS; i++) {
      this.badgePool[i].visible = false;
    }

    const active = n > 0;
    const flakesPerTile = this.ultraLight ? FLAKES_ULTRA : FLAKES_NORMAL;
    this.discMesh.count = n;
    this.discMesh.visible = active;
    this.veilMesh.count = n;
    this.veilMesh.visible = active;
    this.snowMesh.count = n * flakesPerTile;
    this.snowMesh.visible = active;
  }

  setUltraLight(on: boolean): void {
    this.ultraLight = on;
    const flakesPerTile = on ? FLAKES_ULTRA : FLAKES_NORMAL;
    this.snowMesh.count = this.slotCount * flakesPerTile;
    if (on) {
      this.discMat.opacity = 0.72;
      this.veilMat.opacity = 0.36;
    }
  }

  update(dtSec: number, camera: THREE.Camera, boardRoot: THREE.Object3D): void {
    if (this.slotCount === 0) return;

    const dt = Math.min(0.1, Math.max(0, dtSec));
    this.clock += dt * (this.ultraLight ? 0.45 : 1.0);

    // 1 phép tính billboard cho toàn bộ bông tuyết mỗi frame (Zero GC)
    boardRoot.getWorldQuaternion(this._invBoardQuat);
    this._invBoardQuat.invert();
    this._billboardQuat.multiplyQuaternions(this._invBoardQuat, camera.quaternion);

    const flakesPerTile = this.ultraLight ? FLAKES_ULTRA : FLAKES_NORMAL;
    let flakeWriteIdx = 0;

    if (!this.ultraLight) {
      const globalPulse = 0.5 + 0.5 * Math.sin(this.clock * 2.8);
      this.discMat.opacity = 0.68 + globalPulse * 0.24;
      this.veilMat.opacity = 0.32 + globalPulse * 0.18;
    }

    for (let s = 0; s < this.slotCount; s++) {
      const t = this.slots[s];
      const pulse = this.ultraLight ? 0.5 : 0.5 + 0.5 * Math.sin(this.clock * 2.8 + s * 1.1);

      // 1) Đĩa hào quang nền ôm chân tòa nhà
      const discScale = t.auraRadius * 2.0 * (this.ultraLight ? 1.0 : 1.0 + pulse * 0.12);
      this._pos.set(t.x, t.y + 0.032, t.z);
      this._quat.setFromAxisAngle(this._yAxis, this.ultraLight ? t.rotY : this.clock * 0.35 + s);
      this._scale.set(discScale, discScale, 1);
      this._mat.compose(this._pos, this._quat, this._scale);
      this.discMesh.setMatrixAt(s, this._mat);

      // 2) Cột/màng ánh sáng mảnh dâng nhẹ quanh tòa nhà
      const veilXZ = t.auraRadius * 1.06 * (this.ultraLight ? 1.0 : 0.98 + pulse * 0.06);
      const veilH = t.veilHeight * (this.ultraLight ? 1.0 : 0.95 + pulse * 0.09);
      this._pos.set(t.x, t.y + 0.02, t.z);
      this._quat.setFromAxisAngle(this._yAxis, this.ultraLight ? t.rotY : this.clock * 0.55 + s);
      this._scale.set(veilXZ, veilH, veilXZ);
      this._mat.compose(this._pos, this._quat, this._scale);
      this.veilMesh.setMatrixAt(s, this._mat);

      // 3) Huy hiệu x2 LỄ HỘI bập bềnh nhẹ trên đỉnh tòa nhà
      const sp = this.badgePool[s];
      sp.position.set(
        t.x,
        t.badgeY + (this.ultraLight ? 0 : Math.sin(this.clock * 2.8 + s) * 0.06),
        t.z,
      );

      // 4) Cụm bông tuyết xoáy vòng quanh tòa nhà
      const hSpan = Math.max(0.5, t.snowHeightMax - 0.14);
      const rSpan = Math.max(0.1, t.snowRadiusMax - t.snowRadiusMin);
      const slotBase = s * FLAKES_NORMAL;

      for (let j = 0; j < flakesPerTile; j++) {
        const fi = slotBase + j;
        let yNorm = (this.flakeHeight0[fi] + this.clock * this.flakeVSpeed[fi] * this.flakeDir[fi]) % 1;
        if (yNorm < 0) yNorm += 1;

        const y = t.y + 0.14 + yNorm * hSpan;
        const theta = this.flakeAngle0[fi] + this.clock * this.flakeOmega[fi];
        const r =
          t.snowRadiusMin +
          this.flakeRadiusNorm[fi] * rSpan +
          Math.sin(this.clock * 1.4 + this.flakePhase[fi]) * 0.06;

        const edgeFade = Math.max(0.15, Math.sin(yNorm * Math.PI));
        const auraTouch = yNorm < 0.42 ? 1 - yNorm / 0.42 : 0;
        const sz = this.flakeSize[fi] * (0.65 + edgeFade * 0.45) * (1 + auraTouch * 0.18);

        this._pos.set(t.x + Math.cos(theta) * r, y, t.z + Math.sin(theta) * r);
        this._spinQuat.setFromAxisAngle(this._zAxis, this.flakeSpin0[fi] + this.clock * this.flakeSpinSpeed[fi]);
        this._quat.multiplyQuaternions(this._billboardQuat, this._spinQuat);
        this._scale.set(sz, sz, 1);
        this._mat.compose(this._pos, this._quat, this._scale);
        this.snowMesh.setMatrixAt(flakeWriteIdx, this._mat);

        this._color.copy(this._colorIce).lerp(this._colorGold, auraTouch * 0.72);
        this.snowMesh.setColorAt(flakeWriteIdx, this._color);

        flakeWriteIdx++;
      }
    }

    this.discMesh.instanceMatrix.needsUpdate = true;
    this.veilMesh.instanceMatrix.needsUpdate = true;
    this.snowMesh.instanceMatrix.needsUpdate = true;
    if (this.snowMesh.instanceColor) this.snowMesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.discGeo.dispose();
    this.veilGeo.dispose();
    this.flakeGeo.dispose();
    this.discMat.dispose();
    this.veilMat.dispose();
    this.flakeMat.dispose();
    this.discTex.dispose();
    this.veilTex.dispose();
    this.flakeTex.dispose();
    this.group.clear();
    this.badgePool.length = 0;
  }
}
