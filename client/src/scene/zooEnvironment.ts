// Công viên Sở Thú 3D sống động bao quanh 4 góc ngoài bàn cờ Hình Thoi (100% Kenney GLB)
// - Tắt hoàn toàn castShadow / receiveShadow cho toàn bộ mô hình nền
// - Dùng chung prototype GLTF + InstancedMesh cho hàng rào/bụi cỏ/hoa/đá lặp lại
// - 1 hàm update(timeSec) duy nhất, ZERO GC (không new Vector3/Matrix4, không setState)
import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const ZOO_MODEL_PATHS = {
  // Cảnh quan (Nature Kit)
  fencePlanks: '/assets/kenney/nature/fence_planks.glb',
  fenceCorner: '/assets/kenney/nature/fence_corner.glb',
  fenceGate: '/assets/kenney/nature/fence_gate.glb',
  fenceSimple: '/assets/kenney/nature/fence_simple.glb',
  bamboo: '/assets/kenney/nature/crops_bambooStageB.glb',
  treeOak: '/assets/kenney/nature/tree_oak.glb',
  treePalmTall: '/assets/kenney/nature/tree_palmTall.glb',
  treePine: '/assets/kenney/nature/tree_pineRoundA.glb',
  rockLargeA: '/assets/kenney/nature/rock_largeA.glb',
  rockLargeB: '/assets/kenney/nature/rock_largeB.glb',
  rockSmallA: '/assets/kenney/nature/rock_smallA.glb',
  flowerYellow: '/assets/kenney/nature/flower_yellowA.glb',
  flowerRed: '/assets/kenney/nature/flower_redA.glb',
  bridgeWood: '/assets/kenney/nature/bridge_wood.glb',
  lilyLarge: '/assets/kenney/nature/lily_large.glb',
  lilySmall: '/assets/kenney/nature/lily_small.glb',
  tentOpen: '/assets/kenney/nature/tent_detailedOpen.glb',
  sign: '/assets/kenney/nature/sign.glb',
  bush: '/assets/kenney/nature/plant_bush.glb',
  log: '/assets/kenney/nature/log.glb',
  cactusTall: '/assets/kenney/nature/cactus_tall.glb',

  // Động vật (Cube Pets 3.0)
  panda: '/assets/kenney/animals/animal-panda.glb',
  giraffe: '/assets/kenney/animals/animal-giraffe.glb',
  elephant: '/assets/kenney/animals/animal-elephant.glb',
  zebra: '/assets/kenney/animals/animal-zebra.glb',
  penguin: '/assets/kenney/animals/animal-penguin.glb',
  mallard: '/assets/kenney/animals/animal-mallard.glb',
  crab: '/assets/kenney/animals/animal-crab.glb',
  axolotl: '/assets/kenney/animals/animal-axolotl.glb',
  bunny: '/assets/kenney/animals/animal-bunny.glb',
  deer: '/assets/kenney/animals/animal-deer.glb',
  fox: '/assets/kenney/animals/animal-fox.glb',
  monkey: '/assets/kenney/animals/animal-monkey.glb',
  lion: '/assets/kenney/animals/animal-lion.glb',
  tiger: '/assets/kenney/animals/animal-tiger.glb',
  parrot: '/assets/kenney/animals/animal-parrot.glb',
  eagle: '/assets/kenney/animals/animal-eagle.glb',

  // Nhân viên & Khách tham quan (Mini Characters + Textures/colormap.png)
  worker: '/assets/kenney/characters/character-worker.glb',
  femaleA: '/assets/kenney/characters/character-female-a.glb',
  maleB: '/assets/kenney/characters/character-male-b.glb',
} as const;

type ZooModelKey = keyof typeof ZOO_MODEL_PATHS;

const ZOO_MODEL_SCALES: Record<ZooModelKey, number> = {
  fencePlanks: 1.5,
  fenceCorner: 1.5,
  fenceGate: 1.65,
  fenceSimple: 1.45,
  bamboo: 1.9,
  treeOak: 2.7,
  treePalmTall: 3.1,
  treePine: 2.55,
  rockLargeA: 1.35,
  rockLargeB: 1.45,
  rockSmallA: 0.72,
  flowerYellow: 0.56,
  flowerRed: 0.56,
  bridgeWood: 3.1,
  lilyLarge: 1.25,
  lilySmall: 0.72,
  tentOpen: 2.25,
  sign: 1.15,
  bush: 1.15,
  log: 1.55,
  cactusTall: 1.75,

  panda: 1.08,
  giraffe: 1.85,
  elephant: 1.45,
  zebra: 1.22,
  penguin: 0.86,
  mallard: 0.78,
  crab: 0.68,
  axolotl: 0.82,
  bunny: 0.82,
  deer: 1.2,
  fox: 0.96,
  monkey: 0.95,
  lion: 1.28,
  tiger: 1.25,
  parrot: 0.92,
  eagle: 1.22,

  worker: 1.18,
  femaleA: 1.14,
  maleB: 1.16,
};

interface WalkAnim {
  obj: THREE.Group;
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  baseY: number;
  speed: number;
  phase: number;
  hopAmp: number;
  hopFreq: number;
  pauseWindow: number;
  crabSideways?: boolean;
  baseRotY: number;
}

interface SwimAnim {
  obj: THREE.Group;
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  baseY: number;
  speed: number;
  phase: number;
  bobAmp: number;
  figure8?: boolean;
  baseRotY: number;
}

interface BirdAnim {
  obj: THREE.Group;
  rx: number;
  rz: number;
  baseY: number;
  speed: number;
  phase: number;
  bobAmp: number;
  clockwise: boolean;
}

interface VisitorAnim {
  obj: THREE.Group;
  x0: number;
  z0: number;
  dx: number;
  dz: number;
  baseY: number;
  speed: number;
  phase: number;
  watchYaw: number;
}

interface SwayAnim {
  obj: THREE.Group;
  phase: number;
  amp: number;
  speed: number;
  baseRotZ: number;
}

interface PlaceItem {
  x: number;
  y: number;
  z: number;
  rotY?: number;
  scale?: number;
}

function normalizeNoShadow(root: THREE.Object3D, maxDim: number): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.add(root);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxAxis = Math.max(size.x, size.y, size.z, 0.001);
  const scale = maxDim / maxAxis;
  root.scale.setScalar(scale);
  root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.castShadow = false;
      m.receiveShadow = false;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mt of mats) {
        const std = mt as THREE.MeshStandardMaterial;
        if (std.map) {
          std.map.colorSpace = THREE.SRGBColorSpace;
          std.map.needsUpdate = true;
        }
        if (typeof std.roughness === 'number' && std.roughness < 0.45) std.roughness = 0.65;
        if (typeof std.metalness === 'number' && std.metalness > 0.25) std.metalness = 0.05;
      }
    }
  });
  return wrapper;
}

function makeRoundedIslandShape(halfW: number, halfD: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-halfW + r, -halfD);
  s.lineTo(halfW - r, -halfD);
  s.quadraticCurveTo(halfW, -halfD, halfW, -halfD + r);
  s.lineTo(halfW, halfD - r);
  s.quadraticCurveTo(halfW, halfD, halfW - r, halfD);
  s.lineTo(-halfW + r, halfD);
  s.quadraticCurveTo(-halfW, halfD, -halfW, halfD - r);
  s.lineTo(-halfW, -halfD + r);
  s.quadraticCurveTo(-halfW, -halfD, -halfW + r, -halfD);
  return s;
}

export class ZooEnvironment {
  readonly group = new THREE.Group();
  private readonly propsGroup = new THREE.Group();
  private readonly protos = new Map<ZooModelKey, THREE.Group>();
  private readonly walkers: WalkAnim[] = [];
  private readonly swimmers: SwimAnim[] = [];
  private readonly birds: BirdAnim[] = [];
  private readonly visitors: VisitorAnim[] = [];
  private readonly swayProps: SwayAnim[] = [];
  private readonly localGeos: THREE.BufferGeometry[] = [];
  private readonly localMats: THREE.Material[] = [];
  private loaded = false;
  private disposed = false;

  // Scratch vectors/quats để Zero GC khi khởi tạo instanced
  private readonly _mat = new THREE.Matrix4();
  private readonly _finalMat = new THREE.Matrix4();
  private readonly _quat = new THREE.Quaternion();
  private readonly _pos = new THREE.Vector3();
  private readonly _scl = new THREE.Vector3();
  private readonly _yAxis = new THREE.Vector3(0, 1, 0);

  constructor(private readonly loader: GLTFLoader) {
    this.group.add(this.propsGroup);
    this.buildIslandsAndPaths();
  }

  private buildIslandsAndPaths(): void {
    const grassMatA = new THREE.MeshStandardMaterial({ color: '#86efac', roughness: 0.85, metalness: 0.0 });
    const grassMatB = new THREE.MeshStandardMaterial({ color: '#4ade80', roughness: 0.86, metalness: 0.0 });
    const savannaMat = new THREE.MeshStandardMaterial({ color: '#d9f99d', roughness: 0.86, metalness: 0.0 });
    const sandMat = new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.9, metalness: 0.0 });
    const soilRimMat = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.92, metalness: 0.0 });
    const pathMat = new THREE.MeshStandardMaterial({ color: '#f5e6c8', roughness: 0.88, metalness: 0.0 });
    this.localMats.push(grassMatA, grassMatB, savannaMat, sandMat, soilRimMat, pathMat);

    const addIsland = (
      x: number,
      z: number,
      halfW: number,
      halfD: number,
      r: number,
      rotY: number,
      topMat: THREE.Material,
    ) => {
      const topGeo = new THREE.ShapeGeometry(makeRoundedIslandShape(halfW, halfD, r), 6);
      topGeo.rotateX(Math.PI / 2);
      const top = new THREE.Mesh(topGeo, topMat);
      top.position.set(x, -0.51, z);
      top.rotation.y = rotY;
      top.castShadow = false;
      top.receiveShadow = false;

      const rimGeo = new THREE.ShapeGeometry(makeRoundedIslandShape(halfW + 0.34, halfD + 0.34, r + 0.25), 6);
      rimGeo.rotateX(Math.PI / 2);
      const rim = new THREE.Mesh(rimGeo, soilRimMat);
      rim.position.set(x, -0.56, z);
      rim.rotation.y = rotY;
      rim.castShadow = false;
      rim.receiveShadow = false;

      this.localGeos.push(topGeo, rimGeo);
      this.group.add(rim, top);
    };

    // 4 tiểu khu ngoại vi bố trí gọn ngoài bàn cờ Hình Thoi (chừa mặt nước giữa nối 4 khu & thoáng dưới HUD)
    // 1. Trên-Trái: Thảo Nguyên & Rừng Trúc
    addIsland(-13.2, -5.6, 4.6, 3.6, 1.8, 0.22, grassMatA);
    // 2. Trên-Phải: Bờ cát nhỏ cho Hồ Nước & Chim Biển (giữ mặt nước xanh rộng hợp sứa PixelFX)
    addIsland(14.3, -6.2, 2.55, 2.1, 1.25, -0.25, sandMat);
    // 3. Dưới-Trái: Khu Rừng Xanh & Thú Nhỏ
    addIsland(-13.0, 5.4, 4.35, 3.25, 1.65, -0.2, grassMatB);
    // 4. Dưới-Phải: Khu Sư Tử & Lối Tham Quan
    addIsland(13.1, 5.2, 4.5, 3.35, 1.65, 0.22, savannaMat);

    // Lối đi đá sáng nhỏ bên ngoài chuồng Sư Tử
    const walkGeo = new THREE.PlaneGeometry(5.6, 1.35);
    walkGeo.rotateX(-Math.PI / 2);
    const walkway = new THREE.Mesh(walkGeo, pathMat);
    walkway.position.set(11.6, -0.49, 7.6);
    walkway.rotation.y = 0.28;
    walkway.castShadow = false;
    walkway.receiveShadow = false;
    this.localGeos.push(walkGeo);
    this.group.add(walkway);
  }

  async loadAll(): Promise<void> {
    if (this.loaded || this.disposed) return;
    this.loaded = true;
    const entries = Object.entries(ZOO_MODEL_PATHS) as [ZooModelKey, string][];
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const gltf = await this.loader.loadAsync(url);
          if (this.disposed) return;
          this.protos.set(key, normalizeNoShadow(gltf.scene, ZOO_MODEL_SCALES[key]));
        } catch (err) {
          console.warn('[ZooEnvironment] Failed to load model:', key, url, err);
        }
      }),
    );
    if (this.disposed) return;
    this.populateZones();
    this.resetPose();
  }

  private place(key: ZooModelKey, x: number, y: number, z: number, rotY = 0, scale = 1): THREE.Group | null {
    const proto = this.protos.get(key);
    if (!proto) return null;
    const obj = proto.clone(true);
    obj.position.set(x, y, z);
    obj.rotation.y = rotY;
    if (scale !== 1) obj.scale.multiplyScalar(scale);
    this.propsGroup.add(obj);
    return obj;
  }

  private placeSway(key: ZooModelKey, x: number, y: number, z: number, rotY = 0, scale = 1, amp = 0.032, phase = 0): void {
    const obj = this.place(key, x, y, z, rotY, scale);
    if (!obj) return;
    this.swayProps.push({ obj, phase, amp, speed: 1.1 + (phase % 3) * 0.25, baseRotZ: 0 });
  }

  private placeInstanced(key: ZooModelKey, items: PlaceItem[]): void {
    if (items.length === 0) return;
    const proto = this.protos.get(key);
    if (!proto) return;
    proto.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    proto.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshes.push(obj as THREE.Mesh);
    });
    for (const m of meshes) {
      const im = new THREE.InstancedMesh(m.geometry, m.material, items.length);
      im.castShadow = false;
      im.receiveShadow = false;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        this._pos.set(it.x, it.y, it.z);
        this._quat.setFromAxisAngle(this._yAxis, it.rotY ?? 0);
        const s = it.scale ?? 1;
        this._scl.set(s, s, s);
        this._mat.compose(this._pos, this._quat, this._scl);
        this._finalMat.multiplyMatrices(this._mat, m.matrixWorld);
        im.setMatrixAt(i, this._finalMat);
      }
      im.instanceMatrix.needsUpdate = true;
      this.propsGroup.add(im);
    }
  }

  private populateZones(): void {
    const gy = -0.5;
    const wy = -0.58;

    // ------------------------------------------------------------------
    // 1. Góc Trên-Trái — Khu Thảo Nguyên & Rừng Trúc
    // ------------------------------------------------------------------
    this.placeInstanced('fencePlanks', [
      { x: -10.8, y: gy, z: -2.8, rotY: 0.22 },
      { x: -12.3, y: gy, z: -2.5, rotY: 0.22 },
      { x: -15.3, y: gy, z: -1.9, rotY: 0.22 },
      { x: -9.6, y: gy, z: -4.2, rotY: Math.PI / 2 + 0.22 },
      { x: -9.9, y: gy, z: -5.7, rotY: Math.PI / 2 + 0.22 },
    ]);
    this.placeInstanced('fenceCorner', [
      { x: -9.3, y: gy, z: -2.9, rotY: 0.22 },
      { x: -16.8, y: gy, z: -2.2, rotY: Math.PI / 2 + 0.22 },
    ]);
    this.place('fenceGate', -13.8, gy, -2.2, 0.22);

    this.placeSway('bamboo', -15.9, gy, -7.2, 0.4, 1.05, 0.045, 0.2);
    this.placeSway('bamboo', -14.7, gy, -7.6, 1.2, 0.92, 0.042, 1.4);
    this.placeSway('bamboo', -16.5, gy, -5.8, 2.0, 0.88, 0.04, 2.3);
    this.placeSway('treeOak', -11.4, gy, -7.6, 0.5, 1.05, 0.024, 0.8);
    this.place('rockLargeA', -14.8, gy, -4.4, 0.6, 0.95);

    const flowerYellowItems: PlaceItem[] = [
      { x: -11.8, y: gy, z: -4.0, scale: 0.95 },
      { x: -12.4, y: gy, z: -6.4, scale: 0.9 },
      { x: -14.1, y: gy, z: -6.9, scale: 1.0 },
      { x: -10.9, y: gy, z: -5.6, scale: 0.85 },
      { x: -16.0, y: gy, z: -4.0, scale: 0.92 },
    ];

    const panda = this.place('panda', -15.0, gy, -6.1, 0.5);
    if (panda) {
      this.walkers.push({ obj: panda, cx: -15.0, cz: -6.1, rx: 0.65, rz: 0.45, baseY: gy, speed: 0.62, phase: 0.2, hopAmp: 0.1, hopFreq: 6, pauseWindow: 0.28, baseRotY: 0.5 });
    }
    const giraffe = this.place('giraffe', -11.4, gy, -5.4, -0.4);
    if (giraffe) {
      this.walkers.push({ obj: giraffe, cx: -11.4, cz: -5.4, rx: 0.72, rz: 0.5, baseY: gy, speed: 0.48, phase: 1.8, hopAmp: 0.08, hopFreq: 5, pauseWindow: 0.34, baseRotY: -0.4 });
    }
    const elephant = this.place('elephant', -13.4, gy, -4.9, 0.2);
    if (elephant) {
      this.walkers.push({ obj: elephant, cx: -13.4, cz: -4.9, rx: 0.75, rz: 0.52, baseY: gy, speed: 0.38, phase: 3.1, hopAmp: 0.06, hopFreq: 4, pauseWindow: 0.3, baseRotY: 0.2 });
    }
    const zebra = this.place('zebra', -12.6, gy, -6.9, -0.9);
    if (zebra) {
      this.walkers.push({ obj: zebra, cx: -12.6, cz: -6.9, rx: 0.82, rz: 0.42, baseY: gy, speed: 0.78, phase: 4.5, hopAmp: 0.11, hopFreq: 7, pauseWindow: 0.22, baseRotY: -0.9 });
    }

    // ------------------------------------------------------------------
    // 2. Góc Trên-Phải — Khu Hồ Nước & Chim Biển (giữ mặt nước mở cho Sứa PixelFX)
    // ------------------------------------------------------------------
    this.place('bridgeWood', 11.4, wy + 0.14, -4.9, -0.58, 0.92);
    this.placeSway('treePalmTall', 15.6, gy, -7.2, 0.4, 1.0, 0.036, 0.6);
    this.placeSway('treePalmTall', 13.6, gy, -7.4, 2.2, 0.86, 0.034, 1.9);

    const lilyLargeItems: PlaceItem[] = [
      { x: 10.6, y: wy + 0.02, z: -6.8, rotY: 0.4, scale: 1.0 },
      { x: 12.1, y: wy + 0.02, z: -2.9, rotY: 1.7, scale: 0.95 },
      { x: 14.8, y: wy + 0.02, z: -2.7, rotY: 2.4, scale: 0.9 },
    ];
    const lilySmallItems: PlaceItem[] = [
      { x: 11.4, y: wy + 0.02, z: -7.5, rotY: 0.9, scale: 1.0 },
      { x: 13.1, y: wy + 0.02, z: -3.2, rotY: 2.1, scale: 0.9 },
      { x: 15.4, y: wy + 0.02, z: -3.5, rotY: 0.3, scale: 1.05 },
    ];
    const rockSmallItems: PlaceItem[] = [
      { x: 12.8, y: gy, z: -5.5, rotY: 0.4, scale: 1.0 },
      { x: 15.8, y: gy, z: -5.1, rotY: 1.9, scale: 1.1 },
      { x: 14.1, y: gy, z: -4.7, rotY: 2.8, scale: 0.85 },
      { x: 11.8, y: gy, z: 4.1, rotY: 0.6, scale: 0.85 },
    ];

    const penguin = this.place('penguin', 13.8, gy, -5.8, -0.5);
    if (penguin) {
      this.walkers.push({ obj: penguin, cx: 13.8, cz: -5.8, rx: 0.68, rz: 0.46, baseY: gy, speed: 0.72, phase: 0.9, hopAmp: 0.1, hopFreq: 8, pauseWindow: 0.25, baseRotY: -0.5 });
    }
    const crab = this.place('crab', 15.0, gy, -5.0, 0.3);
    if (crab) {
      this.walkers.push({ obj: crab, cx: 15.0, cz: -5.0, rx: 0.6, rz: 0.22, baseY: gy, speed: 0.92, phase: 2.2, hopAmp: 0.06, hopFreq: 9, pauseWindow: 0.2, crabSideways: true, baseRotY: 0.3 });
    }
    const mallard = this.place('mallard', 12.6, wy + 0.05, -3.5, 0.4);
    if (mallard) {
      this.swimmers.push({ obj: mallard, cx: 12.6, cz: -3.5, rx: 1.35, rz: 0.78, baseY: wy + 0.04, speed: 0.48, phase: 0.4, bobAmp: 0.07, figure8: true, baseRotY: 0.4 });
    }
    const axolotl = this.place('axolotl', 11.1, wy + 0.05, -6.9, 1.1);
    if (axolotl) {
      this.swimmers.push({ obj: axolotl, cx: 11.1, cz: -6.9, rx: 1.1, rz: 0.68, baseY: wy + 0.05, speed: 0.42, phase: 2.6, bobAmp: 0.08, figure8: false, baseRotY: 1.1 });
    }

    // ------------------------------------------------------------------
    // 3. Dưới-Trái — Khu Rừng Xanh & Thú Nhỏ
    // ------------------------------------------------------------------
    this.place('tentOpen', -15.3, gy, 5.2, 0.65, 1.0);
    this.place('sign', -10.8, gy, 3.6, 0.4, 1.05);
    this.placeSway('treePine', -15.8, gy, 3.3, 0.3, 1.05, 0.025, 0.5);
    this.placeSway('treePine', -13.6, gy, 3.1, 1.4, 0.92, 0.028, 1.7);
    this.placeSway('treePine', -14.8, gy, 7.2, 2.2, 0.96, 0.026, 2.9);

    const bushItems: PlaceItem[] = [
      { x: -11.4, y: gy, z: 7.1, scale: 0.95 },
      { x: -13.6, y: gy, z: 7.6, scale: 1.05 },
      { x: -16.4, y: gy, z: 6.4, scale: 0.9 },
      { x: -9.8, y: gy, z: 4.5, scale: 0.85 },
    ];
    const flowerRedItems: PlaceItem[] = [
      { x: -12.3, y: gy, z: 3.9, scale: 0.95 },
      { x: -11.0, y: gy, z: 6.0, scale: 0.92 },
      { x: -14.2, y: gy, z: 6.4, scale: 0.96 },
      { x: -13.1, y: gy, z: 4.5, scale: 0.86 },
      { x: -10.4, y: gy, z: 5.1, scale: 0.9 },
    ];

    const bunny = this.place('bunny', -11.6, gy, 5.3, 0.6);
    if (bunny) {
      this.walkers.push({ obj: bunny, cx: -11.6, cz: 5.3, rx: 0.56, rz: 0.44, baseY: gy, speed: 0.95, phase: 0.5, hopAmp: 0.24, hopFreq: 6, pauseWindow: 0.26, baseRotY: 0.6 });
    }
    const deer = this.place('deer', -13.2, gy, 5.6, -0.4);
    if (deer) {
      this.walkers.push({ obj: deer, cx: -13.2, cz: 5.6, rx: 0.72, rz: 0.52, baseY: gy, speed: 0.56, phase: 1.9, hopAmp: 0.12, hopFreq: 5, pauseWindow: 0.32, baseRotY: -0.4 });
    }
    const fox = this.place('fox', -12.2, gy, 6.7, 0.8);
    if (fox) {
      this.walkers.push({ obj: fox, cx: -12.2, cz: 6.7, rx: 0.66, rz: 0.36, baseY: gy, speed: 0.84, phase: 3.4, hopAmp: 0.14, hopFreq: 6, pauseWindow: 0.22, baseRotY: 0.8 });
    }
    const monkey = this.place('monkey', -14.1, gy, 4.4, -0.2);
    if (monkey) {
      this.walkers.push({ obj: monkey, cx: -14.1, cz: 4.4, rx: 0.5, rz: 0.4, baseY: gy, speed: 1.05, phase: 4.7, hopAmp: 0.2, hopFreq: 7, pauseWindow: 0.24, baseRotY: -0.2 });
    }

    // ------------------------------------------------------------------
    // 4. Dưới-Phải — Khu Sư Tử, Chim Bay & Lối Tham Quan
    // ------------------------------------------------------------------
    this.placeInstanced('fenceSimple', [
      { x: 9.8, y: gy, z: 6.2, rotY: 0.28 },
      { x: 11.2, y: gy, z: 6.6, rotY: 0.28 },
      { x: 12.6, y: gy, z: 7.0, rotY: 0.28 },
      { x: 14.0, y: gy, z: 7.4, rotY: 0.28 },
    ]);
    this.place('log', 14.6, gy, 4.6, -0.65, 1.0);
    this.place('rockLargeB', 15.6, gy, 5.6, 0.8, 0.98);
    this.placeSway('cactusTall', 15.9, gy, 3.6, 0.5, 1.0, 0.018, 1.1);
    this.placeSway('cactusTall', 11.0, gy, 3.1, 1.8, 0.88, 0.018, 2.7);

    const lion = this.place('lion', 12.5, gy, 4.6, -0.6);
    if (lion) {
      this.walkers.push({ obj: lion, cx: 12.5, cz: 4.6, rx: 0.78, rz: 0.5, baseY: gy, speed: 0.55, phase: 0.3, hopAmp: 0.09, hopFreq: 5, pauseWindow: 0.32, baseRotY: -0.6 });
    }
    const tiger = this.place('tiger', 13.8, gy, 5.4, -1.2);
    if (tiger) {
      this.walkers.push({ obj: tiger, cx: 13.8, cz: 5.4, rx: 0.76, rz: 0.45, baseY: gy, speed: 0.64, phase: 2.8, hopAmp: 0.1, hopFreq: 5, pauseWindow: 0.26, baseRotY: -1.2 });
    }

    // 2 chim bay lượn vòng rộng phía ngoài rìa bàn cờ (không bay che chữ 32 ô)
    const parrot = this.place('parrot', 14.2, 3.1, 0, 0, 1.0);
    if (parrot) {
      this.birds.push({ obj: parrot, rx: 14.4, rz: 10.6, baseY: 3.15, speed: 0.28, phase: 0.4, bobAmp: 0.34, clockwise: true });
    }
    const eagle = this.place('eagle', -14.8, 3.6, 0, Math.PI, 1.05);
    if (eagle) {
      this.birds.push({ obj: eagle, rx: 15.2, rz: 11.2, baseY: 3.65, speed: 0.21, phase: 3.4, bobAmp: 0.38, clockwise: false });
    }

    // Nhân viên & Khách tham quan dọc lối đi ngoài hàng rào
    const worker = this.place('worker', 10.1, gy, 7.2, -0.35);
    if (worker) {
      this.visitors.push({ obj: worker, x0: 10.1, z0: 7.2, dx: 0.85, dz: 0.24, baseY: gy, speed: 0.55, phase: 0.2, watchYaw: 0.45 });
    }
    const femaleA = this.place('femaleA', 12.1, gy, 7.8, -0.15);
    if (femaleA) {
      this.visitors.push({ obj: femaleA, x0: 12.1, z0: 7.8, dx: 0.55, dz: 0.16, baseY: gy, speed: 0.42, phase: 1.9, watchYaw: 0.25 });
    }
    const maleB = this.place('maleB', 13.7, gy, 8.2, -0.55);
    if (maleB) {
      this.visitors.push({ obj: maleB, x0: 13.7, z0: 8.2, dx: -0.62, dz: -0.18, baseY: gy, speed: 0.46, phase: 3.5, watchYaw: 0.58 });
    }

    // Batch static repeated props with InstancedMesh
    this.placeInstanced('flowerYellow', flowerYellowItems);
    this.placeInstanced('flowerRed', flowerRedItems);
    this.placeInstanced('lilyLarge', lilyLargeItems);
    this.placeInstanced('lilySmall', lilySmallItems);
    this.placeInstanced('rockSmallA', rockSmallItems);
    this.placeInstanced('bush', bushItems);
  }

  /** Cập nhật toàn bộ chuyển động Sở Thú trong 1 vòng gọi duy nhất (Zero GC) */
  update(timeSec: number): void {
    // 1) Thú đi tuần trong chuồng (nhún nhảy, xoay hướng, thỉnh thoảng dừng lắc lư)
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      const raw = timeSec * w.speed + w.phase;
      const cycle = raw % (Math.PI * 2);
      const frac = cycle / (Math.PI * 2);
      const pausing = frac > 1 - w.pauseWindow;
      const effAngle = pausing ? (1 - w.pauseWindow) * Math.PI * 2 : (frac / (1 - w.pauseWindow)) * Math.PI * 2;
      const x = w.cx + Math.cos(effAngle) * w.rx;
      const z = w.cz + Math.sin(effAngle) * w.rz;
      w.obj.position.x = x;
      w.obj.position.z = z;
      if (pausing) {
        w.obj.position.y = w.baseY;
        w.obj.rotation.z = Math.sin(timeSec * 2.8 + w.phase) * 0.08;
      } else {
        const vx = -Math.sin(effAngle) * w.rx;
        const vz = Math.cos(effAngle) * w.rz;
        w.obj.rotation.y = Math.atan2(vx, vz) + (w.crabSideways ? Math.PI / 2 : 0);
        w.obj.position.y = w.baseY + Math.abs(Math.sin(timeSec * w.hopFreq + w.phase)) * w.hopAmp;
        w.obj.rotation.z = Math.sin(timeSec * w.hopFreq + w.phase) * 0.05;
      }
    }

    // 2) Thú vùng nước (vịt, axolotl) bơi bồng bềnh nhấp nhô
    for (let i = 0; i < this.swimmers.length; i++) {
      const s = this.swimmers[i];
      const a = timeSec * s.speed + s.phase;
      const x = s.cx + Math.cos(a) * s.rx;
      const z = s.cz + (s.figure8 ? Math.sin(a * 2) * s.rz * 0.65 : Math.sin(a) * s.rz);
      const vx = -Math.sin(a) * s.rx;
      const vz = s.figure8 ? Math.cos(a * 2) * 2 * s.rz * 0.65 : Math.cos(a) * s.rz;
      s.obj.position.set(x, s.baseY + Math.sin(timeSec * 2.6 + s.phase) * s.bobAmp, z);
      s.obj.rotation.y = Math.atan2(vx, vz);
      s.obj.rotation.z = Math.sin(timeSec * 2.2 + s.phase) * 0.09;
    }

    // 3) Chim bay lượn vòng rộng bên ngoài rìa bàn cờ
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];
      const dir = b.clockwise ? 1 : -1;
      const a = dir * timeSec * b.speed + b.phase;
      const x = Math.cos(a) * b.rx;
      const z = Math.sin(a) * b.rz;
      const vx = -Math.sin(a) * dir * b.rx;
      const vz = Math.cos(a) * dir * b.rz;
      b.obj.position.set(x, b.baseY + Math.sin(timeSec * 1.9 + b.phase) * b.bobAmp, z);
      b.obj.rotation.y = Math.atan2(vx, vz);
      b.obj.rotation.z = dir * 0.24 + Math.sin(timeSec * 6.4 + b.phase) * 0.08;
    }

    // 4) Nhân viên & khách tham quan nhún nhẹ và dạo chậm dọc lối đi
    for (let i = 0; i < this.visitors.length; i++) {
      const v = this.visitors[i];
      const wave = Math.sin(timeSec * v.speed + v.phase);
      const walk = 0.5 + 0.5 * wave;
      v.obj.position.set(v.x0 + v.dx * walk, v.baseY + Math.abs(Math.sin(timeSec * 4.2 + v.phase)) * 0.06, v.z0 + v.dz * walk);
      v.obj.rotation.y = v.watchYaw + Math.sin(timeSec * 0.8 + v.phase) * 0.55;
      v.obj.rotation.z = Math.sin(timeSec * 3.1 + v.phase) * 0.04;
    }

    // 5) Cây cối & bụi tre đung đưa nhẹ theo gió
    for (let i = 0; i < this.swayProps.length; i++) {
      const sp = this.swayProps[i];
      sp.obj.rotation.z = sp.baseRotZ + Math.sin(timeSec * sp.speed + sp.phase) * sp.amp;
    }
  }

  /** Đưa toàn bộ mô hình về tư thế tĩnh gọn (dùng cho Chế độ Siêu nhẹ 0% CPU) */
  resetPose(): void {
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      w.obj.position.set(w.cx, w.baseY, w.cz);
      w.obj.rotation.set(0, w.baseRotY, 0);
    }
    for (let i = 0; i < this.swimmers.length; i++) {
      const s = this.swimmers[i];
      s.obj.position.set(s.cx, s.baseY, s.cz);
      s.obj.rotation.set(0, s.baseRotY, 0);
    }
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];
      const a = b.phase;
      b.obj.position.set(Math.cos(a) * b.rx, b.baseY, Math.sin(a) * b.rz);
      b.obj.rotation.set(0, Math.atan2(-Math.sin(a), Math.cos(a)), 0);
    }
    for (let i = 0; i < this.visitors.length; i++) {
      const v = this.visitors[i];
      v.obj.position.set(v.x0, v.baseY, v.z0);
      v.obj.rotation.set(0, v.watchYaw, 0);
    }
    for (let i = 0; i < this.swayProps.length; i++) {
      const sp = this.swayProps[i];
      sp.obj.rotation.z = sp.baseRotZ;
    }
  }

  dispose(): void {
    this.disposed = true;
    const geos = new Set<THREE.BufferGeometry>(this.localGeos);
    const mats = new Set<THREE.Material>(this.localMats);
    this.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (m.geometry) geos.add(m.geometry);
        if (Array.isArray(m.material)) m.material.forEach((mt) => mats.add(mt));
        else if (m.material) mats.add(m.material);
      }
    });
    for (const proto of this.protos.values()) {
      proto.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.geometry) geos.add(m.geometry);
          if (Array.isArray(m.material)) m.material.forEach((mt) => mats.add(mt));
          else if (m.material) mats.add(m.material);
        }
      });
    }
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (std.map) std.map.dispose();
      mat.dispose();
    }
    for (const geo of geos) geo.dispose();
    this.protos.clear();
    this.walkers.length = 0;
    this.swimmers.length = 0;
    this.birds.length = 0;
    this.visitors.length = 0;
    this.swayProps.length = 0;
  }
}
