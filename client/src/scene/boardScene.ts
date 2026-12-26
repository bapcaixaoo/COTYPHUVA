import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BOARD, isOwnable } from '../../../shared/board';
import type { GameEvent, GameState, TokenKey } from '../../../shared/types';
import type { CameraPreset } from '../state';
import { TextureLibrary } from './tileTextures';

// Kích thước bàn cờ 12.2 x 12.2, tâm cạnh ±5.3
const CORNER = 1.6;
const TILE_W = 1.0;
const TILE_D = 1.6;
const TILE_H = 0.24;
const SURFACE_Y = TILE_H / 2;
const EDGE_POS = 5.3;

const MODEL_PATHS = {
  taxi: '/assets/models/token-taxi.glb',
  police: '/assets/models/token-police.glb',
  race: '/assets/models/token-race.glb',
  suv: '/assets/models/token-suv.glb',
  house: '/assets/models/house.glb',
  hotel: '/assets/models/hotel.glb',
  fountain: '/assets/models/fountain.glb',
  trees: '/assets/models/trees.glb',
  coin: '/assets/models/coin.glb',
} as const;

type ModelKey = keyof typeof MODEL_PATHS;

interface TileLayout {
  x: number;
  z: number;
  rotY: number;
  isCorner: boolean;
}

interface TokenVisual {
  id: string;
  tokenKey: TokenKey;
  color: string;
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  currentCell: number;
  targetCell: number;
  inJail: boolean;
  bankrupt: boolean;
  anim: MoveAnim | null;
}

interface MoveAnim {
  mode: 'walk' | 'jump';
  path: number[];
  startTime: number;
  stepMs: number;
  totalMs: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
}

interface DiceAnim {
  startTime: number;
  durationMs: number;
  target: [number, number];
  startPos: [THREE.Vector3, THREE.Vector3];
  endPos: [THREE.Vector3, THREE.Vector3];
  spins: [THREE.Euler, THREE.Euler];
  finalQuats: [THREE.Quaternion, THREE.Quaternion];
}

interface CameraAnim {
  startTime: number;
  durationMs: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [0, 12.2, 12.0], target: [0, 0, 0.2] },
  low: { pos: [7.6, 5.8, 10.6], target: [0, 0.2, 0.0] },
  top: { pos: [0, 16.5, 0.01], target: [0, 0, 0] },
};

// Thứ tự mặt BoxGeometry trong Three.js: +X, -X, +Y, -Y, +Z, -Z
// Ta gán lần lượt: +X=3, -X=4, +Y=1, -Y=6, +Z=2, -Z=5
const FACE_INDEX_TO_VALUE = [3, 4, 1, 6, 2, 5];

function faceToTopQuaternion(value: number): THREE.Quaternion {
  const q = new THREE.Quaternion();
  switch (value) {
    case 1:
      return q; // +Y đã ở trên
    case 6:
      return q.setFromEuler(new THREE.Euler(Math.PI, 0, 0)); // -Y lên trên
    case 2:
      return q.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)); // +Z lên trên
    case 5:
      return q.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)); // -Z lên trên
    case 3:
      return q.setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)); // +X lên trên
    case 4:
      return q.setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2)); // -X lên trên
    default:
      return q;
  }
}

function computeTileLayout(i: number): TileLayout {
  if (i === 0) return { x: EDGE_POS, z: EDGE_POS, rotY: 0, isCorner: true };
  if (i > 0 && i < 10) return { x: 4 - (i - 1), z: EDGE_POS, rotY: 0, isCorner: false };
  if (i === 10) return { x: -EDGE_POS, z: EDGE_POS, rotY: 0, isCorner: true };
  if (i > 10 && i < 20) return { x: -EDGE_POS, z: 4 - (i - 11), rotY: -Math.PI / 2, isCorner: false };
  if (i === 20) return { x: -EDGE_POS, z: -EDGE_POS, rotY: 0, isCorner: true };
  if (i > 20 && i < 30) return { x: -4 + (i - 21), z: -EDGE_POS, rotY: Math.PI, isCorner: false };
  if (i === 30) return { x: EDGE_POS, z: -EDGE_POS, rotY: 0, isCorner: true };
  return { x: EDGE_POS, z: -4 + (i - 31), rotY: Math.PI / 2, isCorner: false };
}

function normalizePrototype(root: THREE.Object3D, maxDim: number): THREE.Group {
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
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  return wrapper;
}

export class BoardScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly textures = new TextureLibrary();
  private readonly loader = new GLTFLoader();
  private readonly resizeObserver: ResizeObserver;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();

  private readonly tileLayouts: TileLayout[] = [];
  private readonly tilePickMeshes: THREE.Mesh[] = [];
  private readonly ownerStrips = new Map<number, { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }>();
  private readonly mortgageOverlays = new Map<number, THREE.Mesh>();
  private readonly buildingGroups = new Map<number, { key: string; group: THREE.Group }>();
  private readonly tokens = new Map<string, TokenVisual>();

  private readonly decorGroup = new THREE.Group();
  private readonly tokenLayer = new THREE.Group();
  private readonly buildingLayer = new THREE.Group();
  private readonly selectRing: THREE.Mesh;
  private readonly activeRing: THREE.Mesh;
  private readonly diceMeshes: [THREE.Mesh, THREE.Mesh];

  private readonly prototypes = new Map<ModelKey, THREE.Group>();
  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];

  private ultraLight: boolean;
  private rafId: number | null = null;
  private lastState: GameState | null = null;
  private pointerDownPos: { x: number; y: number } | null = null;
  private diceAnim: DiceAnim | null = null;
  private cameraAnim: CameraAnim | null = null;
  private disposed = false;
  private assetsReady = false;
  private contextLost = false;

  // Geometry dùng chung cho nhà/khách sạn dự phòng trước khi GLB tải xong
  private readonly fallbackHouseGeo: THREE.BoxGeometry;
  private readonly fallbackHotelGeo: THREE.BoxGeometry;
  private readonly fallbackHouseMat: THREE.MeshStandardMaterial;
  private readonly fallbackHotelMat: THREE.MeshStandardMaterial;
  private readonly ownerBarGeo: THREE.BoxGeometry;
  private readonly mortgageMat: THREE.MeshBasicMaterial;
  private readonly tokenRingGeo: THREE.RingGeometry;

  constructor(
    private readonly container: HTMLElement,
    initialUltraLight: boolean,
    private readonly onSelectCell: (cellIndex: number) => void,
  ) {
    this.ultraLight = initialUltraLight;

    this.scene = new THREE.Scene();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 80);
    const p = CAMERA_PRESETS.overview;
    this.camera.position.set(...p.pos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !initialUltraLight,
      alpha: true,
      powerPreference: 'low-power',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(initialUltraLight ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = !initialUltraLight;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Xử lý mất WebGL context an toàn
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    // Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 5.5;
    this.controls.maxDistance = 24;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.14;
    this.controls.minPolarAngle = 0.04;
    this.controls.target.set(...p.target);
    this.controls.addEventListener('change', this.onControlsChange);

    // Ánh sáng nhẹ nhàng, tối ưu cho GPU tích hợp
    const hemi = new THREE.HemisphereLight('#f2faf6', '#213a31', 1.15);
    this.scene.add(hemi);

    this.dirLight = new THREE.DirectionalLight('#fff8e6', 1.1);
    this.dirLight.position.set(8, 16, 10);
    this.dirLight.castShadow = !initialUltraLight;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 42;
    const d = 8.5;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0005;
    this.scene.add(this.dirLight);

    // Shared geometries/materials
    this.fallbackHouseGeo = new THREE.BoxGeometry(0.16, 0.14, 0.16);
    this.fallbackHotelGeo = new THREE.BoxGeometry(0.28, 0.24, 0.22);
    this.fallbackHouseMat = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.55 });
    this.fallbackHotelMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 });
    this.ownerBarGeo = new THREE.BoxGeometry(TILE_W - 0.08, 0.05, 0.14);
    this.mortgageMat = new THREE.MeshBasicMaterial({
      color: '#0f172a',
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.tokenRingGeo = new THREE.RingGeometry(0.24, 0.34, 24);
    this.tokenRingGeo.rotateX(-Math.PI / 2);

    this.sharedGeos.push(
      this.fallbackHouseGeo,
      this.fallbackHotelGeo,
      this.ownerBarGeo,
      this.tokenRingGeo,
    );
    this.sharedMats.push(this.fallbackHouseMat, this.fallbackHotelMat, this.mortgageMat);

    // Dựng khung bàn & 40 ô
    this.buildBoardBase();

    // Vòng chọn ô & vòng người tới lượt
    const selGeo = new THREE.PlaneGeometry(TILE_W + 0.06, TILE_D + 0.06);
    selGeo.rotateX(-Math.PI / 2);
    const selMat = new THREE.MeshBasicMaterial({
      color: '#f4c44e',
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.selectRing = new THREE.Mesh(selGeo, selMat);
    this.selectRing.visible = false;
    this.selectRing.position.y = SURFACE_Y + 0.014;
    this.scene.add(this.selectRing);

    const actGeo = new THREE.RingGeometry(0.32, 0.44, 28);
    actGeo.rotateX(-Math.PI / 2);
    const actMat = new THREE.MeshBasicMaterial({
      color: '#facc15',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.activeRing = new THREE.Mesh(actGeo, actMat);
    this.activeRing.visible = false;
    this.activeRing.position.y = SURFACE_Y + 0.025;
    this.scene.add(this.activeRing);

    this.sharedGeos.push(selGeo, actGeo);
    this.sharedMats.push(selMat, actMat);

    this.decorGroup.visible = !initialUltraLight;
    this.scene.add(this.decorGroup);
    this.scene.add(this.buildingLayer);
    this.scene.add(this.tokenLayer);

    // 2 xúc xắc 3D
    const dieGeo = new THREE.BoxGeometry(0.56, 0.56, 0.56);
    const dieTex = this.textures.createDiceTextures();
    const dieMats = FACE_INDEX_TO_VALUE.map(
      (v) => new THREE.MeshStandardMaterial({ map: dieTex[v - 1], roughness: 0.38, metalness: 0.04 }),
    );
    this.sharedGeos.push(dieGeo);
    this.sharedMats.push(...dieMats);

    const die1 = new THREE.Mesh(dieGeo, dieMats);
    const die2 = new THREE.Mesh(dieGeo, dieMats);
    die1.castShadow = true;
    die2.castShadow = true;
    die1.position.set(-0.62, SURFACE_Y + 0.28, 1.85);
    die2.position.set(0.62, SURFACE_Y + 0.28, 1.85);
    die1.quaternion.copy(faceToTopQuaternion(1));
    die2.quaternion.copy(faceToTopQuaternion(6));
    this.diceMeshes = [die1, die2];
    this.scene.add(die1, die2);

    // Events
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);

    // Tải texture và model cục bộ bất đồng bộ
    void this.loadAllAssets();
    this.requestRender();
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.requestRender();
  };

  private onControlsChange = (): void => {
    this.requestRender();
  };

  private buildBoardBase(): void {
    // Khung đế gỗ tối màu bên dưới
    const baseGeo = new THREE.BoxGeometry(12.55, 0.3, 12.55);
    const baseMat = new THREE.MeshStandardMaterial({ color: '#1b2c26', roughness: 0.82, metalness: 0.08 });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = -0.18;
    baseMesh.receiveShadow = true;
    this.scene.add(baseMesh);

    // Sân trung tâm
    const centerGeo = new THREE.PlaneGeometry(9.0, 9.0);
    centerGeo.rotateX(-Math.PI / 2);
    const centerTex = this.textures.createCenterTexture(this.ultraLight ? 1 : 4);
    const centerMat = new THREE.MeshStandardMaterial({
      map: centerTex,
      roughness: 0.85,
      metalness: 0.05,
    });
    const centerMesh = new THREE.Mesh(centerGeo, centerMat);
    centerMesh.position.y = SURFACE_Y - 0.03;
    centerMesh.receiveShadow = true;
    this.scene.add(centerMesh);

    // Geometry dùng chung cho 40 ô
    const regularGeo = new THREE.BoxGeometry(TILE_W, TILE_H, TILE_D);
    const cornerGeo = new THREE.BoxGeometry(CORNER, TILE_H, CORNER);
    const regularSideMat = new THREE.MeshStandardMaterial({ color: '#d7d1c3', roughness: 0.72 });
    const regularTopPlaneGeo = new THREE.PlaneGeometry(TILE_W - 0.01, TILE_D - 0.01);
    regularTopPlaneGeo.rotateX(-Math.PI / 2);
    const cornerTopPlaneGeo = new THREE.PlaneGeometry(CORNER - 0.01, CORNER - 0.01);
    cornerTopPlaneGeo.rotateX(-Math.PI / 2);
    const mortgageRegularGeo = new THREE.PlaneGeometry(TILE_W - 0.04, TILE_D - 0.04);
    mortgageRegularGeo.rotateX(-Math.PI / 2);

    this.sharedGeos.push(
      baseGeo,
      centerGeo,
      regularGeo,
      cornerGeo,
      regularTopPlaneGeo,
      cornerTopPlaneGeo,
      mortgageRegularGeo,
    );
    this.sharedMats.push(baseMat, centerMat, regularSideMat);

    for (let i = 0; i < 40; i++) {
      const layout = computeTileLayout(i);
      this.tileLayouts.push(layout);

      const tileGroup = new THREE.Group();
      tileGroup.position.set(layout.x, 0, layout.z);
      tileGroup.rotation.y = layout.rotY;

      const body = new THREE.Mesh(layout.isCorner ? cornerGeo : regularGeo, regularSideMat);
      body.receiveShadow = true;
      body.userData.cellIndex = i;
      tileGroup.add(body);
      this.tilePickMeshes.push(body);

      const topTex = this.textures.createTileTexture(BOARD[i], this.ultraLight ? 1 : 4);
      const topMat = new THREE.MeshStandardMaterial({
        map: topTex,
        roughness: 0.68,
        metalness: 0.02,
      });
      this.sharedMats.push(topMat);

      const topMesh = new THREE.Mesh(layout.isCorner ? cornerTopPlaneGeo : regularTopPlaneGeo, topMat);
      topMesh.position.y = SURFACE_Y + 0.002;
      topMesh.receiveShadow = true;
      topMesh.userData.cellIndex = i;
      tileGroup.add(topMesh);
      this.tilePickMeshes.push(topMesh);

      if (isOwnable(i)) {
        const stripMat = new THREE.MeshBasicMaterial({ color: '#999999' });
        this.sharedMats.push(stripMat);
        const strip = new THREE.Mesh(this.ownerBarGeo, stripMat);
        strip.position.set(0, SURFACE_Y + 0.024, TILE_D / 2 - 0.08);
        strip.visible = false;
        tileGroup.add(strip);
        this.ownerStrips.set(i, { mesh: strip, mat: stripMat });

        const mortMesh = new THREE.Mesh(mortgageRegularGeo, this.mortgageMat);
        mortMesh.position.y = SURFACE_Y + 0.008;
        mortMesh.visible = false;
        tileGroup.add(mortMesh);
        this.mortgageOverlays.set(i, mortMesh);
      }

      this.scene.add(tileGroup);
    }
  }

  private async loadAllAssets(): Promise<void> {
    await this.textures.preloadAssets();
    if (this.disposed) return;

    // Cập nhật lại texture mặt ô sau khi ảnh cờ & emoji đã nạp xong
    this.refreshTileTextures();

    // Tải 9 file GLB cục bộ song song
    const entries = Object.entries(MODEL_PATHS) as [ModelKey, string][];
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const gltf = await this.loader.loadAsync(url);
          if (this.disposed) return;
          const targetSize =
            key === 'house'
              ? 0.25
              : key === 'hotel'
                ? 0.36
                : key === 'fountain'
                  ? 1.55
                  : key === 'trees'
                    ? 1.1
                    : key === 'coin'
                      ? 0.55
                      : 0.62;
          this.prototypes.set(key, normalizePrototype(gltf.scene, targetSize));
        } catch {
          // nếu lỗi tải 1 model, dùng hình dự phòng
        }
      }),
    );

    if (this.disposed) return;
    this.assetsReady = true;
    this.buildCenterDecor();
    this.rebuildAllTokenMeshes();
    this.buildingGroups.clear();
    this.buildingLayer.clear();
    if (this.lastState) this.syncState(this.lastState);
    this.requestRender();
  }

  private refreshTileTextures(): void {
    // Tạo lại canvas texture với icon/cờ đã nạp, dispose texture cũ
    const anisotropy = this.ultraLight ? 1 : 4;
    for (let i = 0; i < 40; i++) {
      const topMesh = this.tilePickMeshes[i * 2 + 1];
      if (!topMesh) continue;
      const mat = topMesh.material as THREE.MeshStandardMaterial;
      const oldMap = mat.map;
      const nextMap = this.textures.createTileTexture(BOARD[i], anisotropy);
      mat.map = nextMap;
      mat.needsUpdate = true;
      oldMap?.dispose();
    }
    this.requestRender();
  }

  private buildCenterDecor(): void {
    this.decorGroup.clear();
    const fountainProto = this.prototypes.get('fountain');
    if (fountainProto) {
      const f = fountainProto.clone(true);
      f.position.set(0, SURFACE_Y - 0.02, 0);
      this.decorGroup.add(f);
    }

    const treesProto = this.prototypes.get('trees');
    if (treesProto) {
      const spots: [number, number][] = [
        [-3.15, -3.15],
        [3.15, -3.15],
        [-3.15, 3.15],
        [3.15, 3.15],
      ];
      spots.forEach(([x, z], idx) => {
        const t = treesProto.clone(true);
        t.position.set(x, SURFACE_Y - 0.02, z);
        t.rotation.y = idx * (Math.PI / 2);
        this.decorGroup.add(t);
      });
    }

    const coinProto = this.prototypes.get('coin');
    if (coinProto) {
      const c1 = coinProto.clone(true);
      c1.position.set(-1.35, SURFACE_Y - 0.01, -0.4);
      const c2 = coinProto.clone(true);
      c2.position.set(1.35, SURFACE_Y - 0.01, -0.4);
      c2.rotation.y = 1.1;
      this.decorGroup.add(c1, c2);
    }
  }

  private createTokenGroup(tokenKey: TokenKey, color: string): { group: THREE.Group; ringMesh: THREE.Mesh; ringMat: THREE.MeshBasicMaterial } {
    const group = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    const ringMesh = new THREE.Mesh(this.tokenRingGeo, ringMat);
    ringMesh.position.y = 0.012;
    group.add(ringMesh);

    const proto = this.prototypes.get(tokenKey);
    if (proto) {
      const clone = proto.clone(true);
      clone.position.y = 0.02;
      group.add(clone);
    } else {
      const bodyGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.36, 12);
      const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45 });
      this.sharedGeos.push(bodyGeo);
      this.sharedMats.push(bodyMat);
      const fallback = new THREE.Mesh(bodyGeo, bodyMat);
      fallback.position.y = 0.18;
      group.add(fallback);
    }
    return { group, ringMesh, ringMat };
  }

  private rebuildAllTokenMeshes(): void {
    for (const tv of this.tokens.values()) {
      const oldPos = tv.group.position.clone();
      const oldRot = tv.group.rotation.y;
      this.tokenLayer.remove(tv.group);
      tv.ringMat.dispose();
      const built = this.createTokenGroup(tv.tokenKey, tv.color);
      built.group.position.copy(oldPos);
      built.group.rotation.y = oldRot;
      tv.group = built.group;
      tv.ringMesh = built.ringMesh;
      tv.ringMat = built.ringMat;
      this.tokenLayer.add(tv.group);
    }
  }

  private getSlotWorldPos(cellIdx: number, slotIndex: number, totalOnCell: number, inJail: boolean): THREE.Vector3 {
    const l = this.tileLayouts[cellIdx];
    const cos = Math.cos(l.rotY);
    const sin = Math.sin(l.rotY);
    let lx = 0;
    let lz = l.isCorner ? 0.0 : 0.2;

    if (cellIdx === 10 && inJail) {
      const jailOffsets: [number, number][] = [
        [0.18, -0.2],
        [-0.18, -0.2],
        [0.18, 0.18],
        [-0.18, 0.18],
      ];
      [lx, lz] = jailOffsets[slotIndex % 4];
    } else if (totalOnCell > 1) {
      const spread: [number, number][] =
        totalOnCell === 2
          ? [
              [-0.23, 0.18],
              [0.23, 0.18],
            ]
          : [
              [-0.24, -0.05],
              [0.24, -0.05],
              [-0.24, 0.36],
              [0.24, 0.36],
            ];
      [lx, lz] = spread[slotIndex % spread.length];
    }

    const wx = l.x + lx * cos + lz * sin;
    const wz = l.z - lx * sin + lz * cos;
    return new THREE.Vector3(wx, SURFACE_Y, wz);
  }

  syncState(state: GameState | null): void {
    this.lastState = state;
    if (!state) {
      this.tokenLayer.clear();
      this.tokens.clear();
      this.activeRing.visible = false;
      this.buildingLayer.clear();
      this.buildingGroups.clear();
      for (const s of this.ownerStrips.values()) s.mesh.visible = false;
      for (const m of this.mortgageOverlays.values()) m.visible = false;
      this.requestRender();
      return;
    }

    // 1) Đồng bộ quyền sở hữu, thế chấp & công trình
    const houseProto = this.prototypes.get('house');
    const hotelProto = this.prototypes.get('hotel');

    for (let i = 0; i < 40; i++) {
      const p = state.props[i];
      if (!p) continue;
      const strip = this.ownerStrips.get(i);
      const mort = this.mortgageOverlays.get(i);
      if (strip) {
        if (p.owner) {
          const owner = state.players.find((pl) => pl.id === p.owner);
          strip.mesh.visible = true;
          strip.mat.color.set(owner?.color ?? '#999999');
        } else {
          strip.mesh.visible = false;
        }
      }
      if (mort) {
        mort.visible = p.mortgaged;
      }

      const bKey = `${p.houses}|${this.assetsReady ? 'g' : 'f'}`;
      const existing = this.buildingGroups.get(i);
      if (!existing || existing.key !== bKey) {
        if (existing) this.buildingLayer.remove(existing.group);
        if (p.houses > 0) {
          const layout = this.tileLayouts[i];
          const grp = new THREE.Group();
          grp.position.set(layout.x, SURFACE_Y, layout.z);
          grp.rotation.y = layout.rotY;

          if (p.houses === 5) {
            const hMesh = hotelProto
              ? hotelProto.clone(true)
              : new THREE.Mesh(this.fallbackHotelGeo, this.fallbackHotelMat);
            hMesh.position.set(0, hotelProto ? 0 : 0.12, -TILE_D / 2 + 0.19);
            grp.add(hMesh);
          } else {
            const spacing = 0.22;
            const startX = -((p.houses - 1) * spacing) / 2;
            for (let k = 0; k < p.houses; k++) {
              const hMesh = houseProto
                ? houseProto.clone(true)
                : new THREE.Mesh(this.fallbackHouseGeo, this.fallbackHouseMat);
              hMesh.position.set(startX + k * spacing, houseProto ? 0 : 0.07, -TILE_D / 2 + 0.19);
              grp.add(hMesh);
            }
          }
          this.buildingLayer.add(grp);
          this.buildingGroups.set(i, { key: bKey, group: grp });
        } else {
          this.buildingGroups.delete(i);
        }
      }
    }

    // 2) Đồng bộ quân xe
    const aliveIds = new Set(state.players.map((p) => p.id));
    for (const [id, tv] of this.tokens) {
      if (!aliveIds.has(id)) {
        this.tokenLayer.remove(tv.group);
        tv.ringMat.dispose();
        this.tokens.delete(id);
      }
    }

    const byCell = new Map<number, string[]>();
    for (const pl of state.players) {
      if (pl.bankrupt) continue;
      const arr = byCell.get(pl.position) ?? [];
      arr.push(pl.id);
      byCell.set(pl.position, arr);
    }

    for (const pl of state.players) {
      let tv = this.tokens.get(pl.id);
      if (!tv) {
        const built = this.createTokenGroup(pl.token, pl.color);
        tv = {
          id: pl.id,
          tokenKey: pl.token,
          color: pl.color,
          group: built.group,
          ringMesh: built.ringMesh,
          ringMat: built.ringMat,
          currentCell: pl.position,
          targetCell: pl.position,
          inJail: pl.inJail,
          bankrupt: pl.bankrupt,
          anim: null,
        };
        this.tokens.set(pl.id, tv);
        this.tokenLayer.add(tv.group);
      }
      tv.bankrupt = pl.bankrupt;
      tv.inJail = pl.inJail;
      tv.group.visible = !pl.bankrupt;
      if (pl.bankrupt) continue;

      const occupants = byCell.get(pl.position) ?? [pl.id];
      const slot = occupants.indexOf(pl.id);
      const targetPos = this.getSlotWorldPos(pl.position, Math.max(0, slot), occupants.length, pl.inJail);

      if (!tv.anim) {
        tv.currentCell = pl.position;
        tv.targetCell = pl.position;
        tv.group.position.copy(targetPos);
        tv.group.rotation.y = this.tileLayouts[pl.position].rotY;
      } else {
        tv.anim.toPos.copy(targetPos);
        tv.targetCell = pl.position;
      }
    }

    // 3) Vòng đánh dấu người tới lượt
    const cur = state.players[state.current];
    if (cur && !cur.bankrupt) {
      const tv = this.tokens.get(cur.id);
      if (tv) {
        this.activeRing.visible = true;
        this.activeRing.position.x = tv.group.position.x;
        this.activeRing.position.z = tv.group.position.z;
      }
    } else {
      this.activeRing.visible = false;
    }

    // 4) Hiển thị mặt xúc xắc tĩnh nếu không đang anim
    if (state.dice && !this.diceAnim) {
      this.diceMeshes[0].quaternion.copy(faceToTopQuaternion(state.dice[0]));
      this.diceMeshes[1].quaternion.copy(faceToTopQuaternion(state.dice[1]));
    }

    this.requestRender();
  }

  setSelectedCell(cellIndex: number | null): void {
    if (cellIndex === null || cellIndex < 0 || cellIndex >= 40) {
      this.selectRing.visible = false;
    } else {
      const l = this.tileLayouts[cellIndex];
      this.selectRing.visible = true;
      this.selectRing.position.set(l.x, SURFACE_Y + 0.014, l.z);
      this.selectRing.rotation.y = l.rotY;
      const s = l.isCorner ? CORNER / TILE_W : 1;
      this.selectRing.scale.set(s, 1, 1);
    }
    this.requestRender();
  }

  handleEvents(events: GameEvent[]): void {
    const now = performance.now();
    for (const ev of events) {
      if (ev.type === 'dice') {
        const dur = this.ultraLight ? 280 : 620;
        const yaw1 = Math.random() * Math.PI * 2;
        const yaw2 = Math.random() * Math.PI * 2;
        const qYaw1 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw1);
        const qYaw2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw2);
        const qEnd1 = qYaw1.multiply(faceToTopQuaternion(ev.d[0]));
        const qEnd2 = qYaw2.multiply(faceToTopQuaternion(ev.d[1]));

        this.diceAnim = {
          startTime: now,
          durationMs: dur,
          target: ev.d,
          startPos: [
            new THREE.Vector3(-0.62, SURFACE_Y + 0.28, 1.85),
            new THREE.Vector3(0.62, SURFACE_Y + 0.28, 1.85),
          ],
          endPos: [
            new THREE.Vector3(-0.68, SURFACE_Y + 0.28, 1.75),
            new THREE.Vector3(0.68, SURFACE_Y + 0.28, 1.75),
          ],
          spins: [
            new THREE.Euler(Math.PI * 3, Math.PI * 2.5, Math.PI * 1.5),
            new THREE.Euler(Math.PI * 2.5, -Math.PI * 3, Math.PI * 2),
          ],
          finalQuats: [qEnd1, qEnd2],
        };
      } else if (ev.type === 'move') {
        const tv = this.tokens.get(ev.playerId);
        if (!tv) continue;
        const fromPos = tv.group.position.clone();
        const toPos = this.getSlotWorldPos(ev.to, 0, 1, ev.to === 10 && ev.mode === 'jump');
        if (ev.mode === 'jump') {
          tv.anim = {
            mode: 'jump',
            path: [ev.from, ev.to],
            startTime: now,
            stepMs: this.ultraLight ? 220 : 480,
            totalMs: this.ultraLight ? 220 : 480,
            fromPos,
            toPos,
          };
        } else {
          const steps = ev.steps > 0 ? ev.steps : (ev.to - ev.from + 40) % 40;
          const clampedSteps = Math.min(steps, 14);
          const path: number[] = [ev.from];
          for (let k = 1; k <= clampedSteps; k++) {
            path.push((ev.from + k) % 40);
          }
          if (path[path.length - 1] !== ev.to) path[path.length - 1] = ev.to;
          const stepMs = this.ultraLight ? 60 : 125;
          tv.anim = {
            mode: 'walk',
            path,
            startTime: now,
            stepMs,
            totalMs: Math.max(1, path.length - 1) * stepMs,
            fromPos,
            toPos,
          };
        }
      }
    }
    this.requestRender();
  }

  setUltraLight(on: boolean): void {
    this.ultraLight = on;
    this.renderer.setPixelRatio(on ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = !on;
    this.dirLight.castShadow = !on;
    this.decorGroup.visible = !on;
    this.resize();
    this.requestRender();
  }

  setCameraPreset(preset: CameraPreset): void {
    const cfg = CAMERA_PRESETS[preset];
    this.cameraAnim = {
      startTime: performance.now(),
      durationMs: this.ultraLight ? 160 : 420,
      fromPos: this.camera.position.clone(),
      toPos: new THREE.Vector3(...cfg.pos),
      fromTarget: this.controls.target.clone(),
      toTarget: new THREE.Vector3(...cfg.target),
    };
    this.requestRender();
  }

  resetCamera(): void {
    this.setCameraPreset('overview');
  }

  resize(): void {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 200);
    const height = Math.max(this.container.clientHeight, 200);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.requestRender();
  }

  requestRender(): void {
    if (this.disposed || this.rafId !== null) return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.rafId = null;
    if (this.disposed || this.contextLost) return;

    let animating = false;

    // 1) Camera preset lerp
    if (this.cameraAnim) {
      const a = this.cameraAnim;
      const t = Math.min(1, (now - a.startTime) / a.durationMs);
      const ease = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(a.fromPos, a.toPos, ease);
      this.controls.target.lerpVectors(a.fromTarget, a.toTarget, ease);
      if (t >= 1) this.cameraAnim = null;
      else animating = true;
    }

    // 2) OrbitControls damping (chỉ request next frame nếu còn thay đổi)
    const camChanged = this.controls.update();
    if (camChanged) animating = true;

    // 3) Dice tumble animation
    if (this.diceAnim) {
      const d = this.diceAnim;
      const t = Math.min(1, (now - d.startTime) / d.durationMs);
      const ease = 1 - Math.pow(1 - t, 3);
      const arc = Math.sin(t * Math.PI) * (this.ultraLight ? 0.9 : 1.75);

      for (let i = 0; i < 2; i++) {
        const mesh = this.diceMeshes[i];
        mesh.position.lerpVectors(d.startPos[i], d.endPos[i], ease);
        mesh.position.y += arc;
        if (t < 1) {
          const spinScale = 1 - ease;
          mesh.rotation.set(
            d.spins[i].x * spinScale,
            d.spins[i].y * spinScale,
            d.spins[i].z * spinScale,
          );
        } else {
          mesh.quaternion.copy(d.finalQuats[i]);
        }
      }
      if (t >= 1) this.diceAnim = null;
      else animating = true;
    }

    // 4) Token movement animations
    for (const tv of this.tokens.values()) {
      const a = tv.anim;
      if (!a) continue;
      const elapsed = now - a.startTime;
      const total = a.totalMs;
      if (elapsed >= total) {
        tv.group.position.copy(a.toPos);
        tv.group.rotation.y = this.tileLayouts[tv.targetCell].rotY;
        tv.currentCell = tv.targetCell;
        tv.anim = null;
        continue;
      }
      animating = true;
      if (a.mode === 'jump') {
        const t = elapsed / total;
        tv.group.position.lerpVectors(a.fromPos, a.toPos, t);
        tv.group.position.y = SURFACE_Y + Math.sin(t * Math.PI) * 2.2;
      } else {
        const segFloat = elapsed / a.stepMs;
        const segIdx = Math.min(a.path.length - 2, Math.floor(segFloat));
        const localT = segFloat - segIdx;
        const fromIdx = a.path[segIdx];
        const toIdx = a.path[segIdx + 1];
        const p1 = this.tileLayouts[fromIdx];
        const p2 = this.tileLayouts[toIdx];
        tv.group.position.x = p1.x + (p2.x - p1.x) * localT;
        tv.group.position.z = p1.z + (p2.z - p1.z) * localT;
        tv.group.position.y = SURFACE_Y + Math.sin(localT * Math.PI) * 0.42;
        tv.group.rotation.y = Math.atan2(p2.x - p1.x, p2.z - p1.z);
      }
    }

    // Cập nhật vòng người chơi đang tới lượt bám theo quân xe
    if (this.lastState) {
      const cur = this.lastState.players[this.lastState.current];
      const tv = cur && !cur.bankrupt ? this.tokens.get(cur.id) : null;
      if (tv) {
        this.activeRing.position.x = tv.group.position.x;
        this.activeRing.position.z = tv.group.position.z;
      }
    }

    this.renderer.render(this.scene, this.camera);

    // On-demand: chỉ hẹn frame tiếp theo khi thực sự còn animation/damping
    if (animating) {
      this.requestRender();
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.pointerDownPos) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    this.pointerDownPos = null;
    if (Math.hypot(dx, dy) > 6) return; // đang kéo xoay camera

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.tilePickMeshes, false);
    if (hits.length > 0) {
      const idx = hits[0].object.userData.cellIndex;
      if (typeof idx === 'number') {
        this.onSelectCell(idx);
      }
    }
  };

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    this.controls.removeEventListener('change', this.onControlsChange);
    this.controls.dispose();

    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('webglcontextlost', this.handleContextLost);
    el.removeEventListener('webglcontextrestored', this.handleContextRestored);

    const geoSet = new Set<THREE.BufferGeometry>(this.sharedGeos);
    const matSet = new Set<THREE.Material>(this.sharedMats);
    for (const tv of this.tokens.values()) matSet.add(tv.ringMat);

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (m.geometry) geoSet.add(m.geometry);
        if (Array.isArray(m.material)) m.material.forEach((mt) => matSet.add(mt));
        else if (m.material) matSet.add(m.material);
      }
    });
    for (const proto of this.prototypes.values()) {
      proto.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.geometry) geoSet.add(m.geometry);
          if (Array.isArray(m.material)) m.material.forEach((mt) => matSet.add(mt));
          else if (m.material) matSet.add(m.material);
        }
      });
    }

    for (const mat of matSet) {
      const std = mat as THREE.MeshStandardMaterial;
      if (std.map) std.map.dispose();
      mat.dispose();
    }
    for (const geo of geoSet) geo.dispose();

    this.textures.disposeAll();
    this.renderer.dispose();
    el.remove();
  }
}
