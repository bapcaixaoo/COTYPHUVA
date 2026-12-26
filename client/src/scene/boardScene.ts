import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BOARD, isOwnable } from '../../../shared/board';
import type { GameState, TokenKey } from '../../../shared/types';
import type { CameraPreset, HoveredCellInfo } from '../state';
import { TextureLibrary } from './tileTextures';

// Kích thước bàn cờ 12.2 x 12.2, tâm cạnh ±5.3
const CORNER = 1.6;
const TILE_W = 1.0;
const TILE_D = 1.6;
const TILE_H = 0.24;
const SURFACE_Y = TILE_H / 2;
const EDGE_POS = 5.3;

const MODEL_PATHS = {
  // 4 quân cờ Con Vật (Kenney Cube Pets)
  fox: '/assets/kenney/animals/animal-fox.glb',
  duck: '/assets/kenney/animals/animal-chick.glb',
  panda: '/assets/kenney/animals/animal-panda.glb',
  penguin: '/assets/kenney/animals/animal-penguin.glb',

  // Nhà cấp 1-4 (City Kit Suburban) & Khách sạn cấp 5 (City Kit Commercial)
  house1: '/assets/kenney/suburban/building-type-a.glb',
  house2: '/assets/kenney/suburban/building-type-b.glb',
  house3: '/assets/kenney/suburban/building-type-c.glb',
  house4: '/assets/kenney/suburban/building-type-d.glb',
  hotel: '/assets/kenney/commercial/building-skyscraper-a.glb',
  landmarkA: '/assets/kenney/commercial/building-skyscraper-e.glb',
  landmarkB: '/assets/kenney/commercial/building-a.glb',

  // Đường phố (City Kit Roads)
  roadStraight: '/assets/kenney/roads/road-straight.glb',
  roadCrossing: '/assets/kenney/roads/road-crossing.glb',
  roadBend: '/assets/kenney/roads/road-bend-square.glb',
  streetLight: '/assets/kenney/roads/light-curved.glb',

  // Công trình đặc trưng (City Kit Industrial)
  stationBldg: '/assets/kenney/industrial/building-a.glb',
  jailBldg: '/assets/kenney/industrial/building-c.glb',
  powerBldg: '/assets/kenney/industrial/building-f.glb',
  chimney: '/assets/kenney/industrial/chimney-medium.glb',
  waterTank: '/assets/kenney/industrial/detail-tank.glb',

  // Thiên nhiên (Nature Kit)
  treeOak: '/assets/kenney/nature/tree_oak.glb',
  treePine: '/assets/kenney/nature/tree_pineRoundA.glb',
  treePalm: '/assets/kenney/nature/tree_palmShort.glb',
  bush: '/assets/kenney/nature/plant_bushLarge.glb',
  flowerYellow: '/assets/kenney/nature/flower_yellowA.glb',
  flowerRed: '/assets/kenney/nature/flower_redA.glb',
  flowerPurple: '/assets/kenney/nature/flower_purpleA.glb',
  rock: '/assets/kenney/nature/rock_smallA.glb',

  // Nhân vật mini (Mini Characters)
  charA: '/assets/kenney/characters/character-female-a.glb',
  charB: '/assets/kenney/characters/character-male-a.glb',
  charC: '/assets/kenney/characters/character-female-c.glb',

  // Đài phun nước trung tâm
  fountain: '/assets/models/fountain.glb',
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
  bodyHolder: THREE.Group;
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
  lastStepIdx: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  onStep?: () => void;
  resolve?: () => void;
}

interface DiceAnim {
  startTime: number;
  durationMs: number;
  target: [number, number];
  startPos: [THREE.Vector3, THREE.Vector3];
  endPos: [THREE.Vector3, THREE.Vector3];
  spins: [THREE.Euler, THREE.Euler];
  finalQuats: [THREE.Quaternion, THREE.Quaternion];
  resolve?: () => void;
}

interface CameraAnim {
  startTime: number;
  durationMs: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
}

interface RippleItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  startTime: number;
  durationMs: number;
}

interface PopAnim {
  group: THREE.Object3D;
  startTime: number;
  durationMs: number;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [0, 13.6, 13.8], target: [0, 0, 0.4] },
  low: { pos: [8.4, 5.8, 11.4], target: [0, 0.25, 0.0] },
  top: { pos: [0, 17.6, 0.01], target: [0, 0, 0] },
};

const FACE_INDEX_TO_VALUE = [3, 4, 1, 6, 2, 5];

function faceToTopQuaternion(value: number): THREE.Quaternion {
  const q = new THREE.Quaternion();
  switch (value) {
    case 1:
      return q;
    case 6:
      return q.setFromEuler(new THREE.Euler(Math.PI, 0, 0));
    case 2:
      return q.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    case 5:
      return q.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
    case 3:
      return q.setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
    case 4:
      return q.setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2));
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

function normalizePrototype(root: THREE.Object3D, maxDim: number, opts?: { flattenY?: boolean }): THREE.Group {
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
  if (opts?.flattenY) {
    root.scale.y = Math.max(scale * 0.45, 0.02);
  }
  root.position.set(-center.x * scale, -box.min.y * root.scale.y, -center.z * scale);
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.castShadow = !opts?.flattenY;
      m.receiveShadow = true;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mt of mats) {
        const std = mt as THREE.MeshStandardMaterial;
        if (std.map) {
          std.map.colorSpace = THREE.SRGBColorSpace;
          std.map.needsUpdate = true;
        }
        if (typeof std.roughness === 'number' && std.roughness < 0.4) std.roughness = 0.62;
        if (typeof std.metalness === 'number' && std.metalness > 0.3) std.metalness = 0.08;
      }
    }
  });
  return wrapper;
}

function createRoundedSlabShape(halfW: number, halfH: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-halfW + r, -halfH);
  s.lineTo(halfW - r, -halfH);
  s.quadraticCurveTo(halfW, -halfH, halfW, -halfH + r);
  s.lineTo(halfW, halfH - r);
  s.quadraticCurveTo(halfW, halfH, halfW - r, halfH);
  s.lineTo(-halfW + r, halfH);
  s.quadraticCurveTo(-halfW, halfH, -halfW, halfH - r);
  s.lineTo(-halfW, -halfH + r);
  s.quadraticCurveTo(-halfW, -halfH, -halfW + r, -halfH);
  return s;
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
  private readonly ownerFlags = new Map<number, { group: THREE.Group; mat: THREE.MeshStandardMaterial }>();
  private readonly mortgageOverlays = new Map<number, THREE.Mesh>();
  private readonly buildingGroups = new Map<number, { key: string; group: THREE.Group }>();
  private readonly tokens = new Map<string, TokenVisual>();

  private readonly decorGroup = new THREE.Group();
  private readonly landmarkLayer = new THREE.Group();
  private readonly tokenLayer = new THREE.Group();
  private readonly buildingLayer = new THREE.Group();
  private readonly rippleLayer = new THREE.Group();
  private readonly selectRing: THREE.Mesh;
  private readonly activeRing: THREE.Mesh;
  private readonly activeArrow: THREE.Group;
  private readonly diceMeshes: [THREE.Mesh, THREE.Mesh];

  private readonly prototypes = new Map<ModelKey, THREE.Group>();
  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];
  private readonly ripplePool: RippleItem[] = [];
  private readonly popAnims: PopAnim[] = [];

  private ultraLight: boolean;
  private lobbyMode = true;
  private lobbyAngle = 0.65;
  private lobbyLastFrame = 0;
  private rafId: number | null = null;
  private lobbyTimerId: number | null = null;
  private idleBobTimerId: number | null = null;
  private lastState: GameState | null = null;
  private pointerDownPos: { x: number; y: number } | null = null;
  private isDragging = false;
  private lastHoverAt = 0;
  private lastHoveredIdx: number | null = null;
  private diceAnim: DiceAnim | null = null;
  private cameraAnim: CameraAnim | null = null;
  private disposed = false;
  private assetsReady = false;
  private contextLost = false;

  // Geometry dùng chung
  private readonly fallbackHouseGeo: THREE.BoxGeometry;
  private readonly fallbackHotelGeo: THREE.BoxGeometry;
  private readonly fallbackHouseMat: THREE.MeshStandardMaterial;
  private readonly fallbackHotelMat: THREE.MeshStandardMaterial;
  private readonly ownerBarGeo: THREE.BoxGeometry;
  private readonly flagPoleGeo: THREE.CylinderGeometry;
  private readonly flagPoleMat: THREE.MeshStandardMaterial;
  private readonly flagClothGeo: THREE.ConeGeometry;
  private readonly mortgageMat: THREE.MeshBasicMaterial;
  private readonly tokenRingGeo: THREE.RingGeometry;
  private readonly rippleGeo: THREE.RingGeometry;

  constructor(
    private readonly container: HTMLElement,
    initialUltraLight: boolean,
    private readonly onSelectCell: (cellIndex: number) => void,
    private readonly onHoverCell?: (info: HoveredCellInfo | null) => void,
  ) {
    this.ultraLight = initialUltraLight;

    this.scene = new THREE.Scene();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.2, 85);
    this.camera.position.set(11.6, 10.6, 13.8);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !initialUltraLight,
      alpha: true,
      powerPreference: 'low-power',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(initialUltraLight ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = !initialUltraLight;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    // Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 6.2;
    this.controls.maxDistance = 26;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.16;
    this.controls.minPolarAngle = 0.08;
    this.controls.target.set(0, 0, 0.2);
    this.controls.addEventListener('change', this.onControlsChange);

    // Ánh sáng ban ngày pastel ấm áp giúp màu Kenney rực rỡ
    const hemi = new THREE.HemisphereLight('#fffdf8', '#a3c9b0', 1.48);
    this.scene.add(hemi);

    this.dirLight = new THREE.DirectionalLight('#fff6df', 1.28);
    this.dirLight.position.set(9, 17, 11);
    this.dirLight.castShadow = !initialUltraLight;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 42;
    const d = 9.2;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0005;
    this.scene.add(this.dirLight);

    const fillLight = new THREE.DirectionalLight('#e0f2fe', 0.38);
    fillLight.position.set(-10, 8, -9);
    this.scene.add(fillLight);

    // Shared geometries/materials
    this.fallbackHouseGeo = new THREE.BoxGeometry(0.16, 0.14, 0.16);
    this.fallbackHotelGeo = new THREE.BoxGeometry(0.28, 0.24, 0.22);
    this.fallbackHouseMat = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.55 });
    this.fallbackHotelMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 });
    this.ownerBarGeo = new THREE.BoxGeometry(TILE_W - 0.08, 0.06, 0.16);
    this.flagPoleGeo = new THREE.CylinderGeometry(0.018, 0.022, 0.48, 8);
    this.flagPoleMat = new THREE.MeshStandardMaterial({ color: '#5c4636', roughness: 0.7 });
    this.flagClothGeo = new THREE.ConeGeometry(0.11, 0.22, 4);
    this.flagClothGeo.rotateZ(-Math.PI / 2);

    this.mortgageMat = new THREE.MeshBasicMaterial({
      color: '#475569',
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    this.tokenRingGeo = new THREE.RingGeometry(0.25, 0.36, 24);
    this.tokenRingGeo.rotateX(-Math.PI / 2);
    this.rippleGeo = new THREE.RingGeometry(0.22, 0.36, 32);
    this.rippleGeo.rotateX(-Math.PI / 2);

    this.sharedGeos.push(
      this.fallbackHouseGeo,
      this.fallbackHotelGeo,
      this.ownerBarGeo,
      this.flagPoleGeo,
      this.flagClothGeo,
      this.tokenRingGeo,
      this.rippleGeo,
    );
    this.sharedMats.push(this.fallbackHouseMat, this.fallbackHotelMat, this.flagPoleMat, this.mortgageMat);

    // Pool tối đa 4 vòng sáng lan tỏa
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#f59e0b',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.rippleGeo, mat);
      mesh.visible = false;
      this.rippleLayer.add(mesh);
      this.sharedMats.push(mat);
      this.ripplePool.push({ mesh, mat, active: false, startTime: 0, durationMs: 520 });
    }

    // Dựng đế đảo nổi bo tròn + 40 ô
    this.buildBoardBase();

    // Vòng chọn ô
    const selGeo = new THREE.PlaneGeometry(TILE_W + 0.08, TILE_D + 0.08);
    selGeo.rotateX(-Math.PI / 2);
    const selMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.selectRing = new THREE.Mesh(selGeo, selMat);
    this.selectRing.visible = false;
    this.selectRing.position.y = SURFACE_Y + 0.015;
    this.scene.add(this.selectRing);

    // Vòng sáng & mũi tên vàng 3D báo con vật đang tới lượt
    const actGeo = new THREE.RingGeometry(0.32, 0.46, 28);
    actGeo.rotateX(-Math.PI / 2);
    const actMat = new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    });
    this.activeRing = new THREE.Mesh(actGeo, actMat);
    this.activeRing.visible = false;
    this.activeRing.position.y = SURFACE_Y + 0.026;
    this.scene.add(this.activeRing);

    this.activeArrow = new THREE.Group();
    const arrowConeGeo = new THREE.ConeGeometry(0.14, 0.28, 4);
    arrowConeGeo.rotateX(Math.PI);
    const arrowMat = new THREE.MeshStandardMaterial({
      color: '#facc15',
      emissive: '#f59e0b',
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });
    const arrowCone = new THREE.Mesh(arrowConeGeo, arrowMat);
    this.activeArrow.add(arrowCone);
    this.activeArrow.visible = false;
    this.scene.add(this.activeArrow);

    this.sharedGeos.push(selGeo, actGeo, arrowConeGeo);
    this.sharedMats.push(selMat, actMat, arrowMat);

    this.decorGroup.visible = !initialUltraLight;
    this.landmarkLayer.visible = !initialUltraLight;
    this.scene.add(this.decorGroup);
    this.scene.add(this.landmarkLayer);
    this.scene.add(this.buildingLayer);
    this.scene.add(this.tokenLayer);
    this.scene.add(this.rippleLayer);

    // 2 xúc xắc 3D nằm trong khay gỗ
    const dieGeo = new THREE.BoxGeometry(0.58, 0.58, 0.58);
    const dieTex = this.textures.createDiceTextures();
    const dieMats = FACE_INDEX_TO_VALUE.map(
      (v) => new THREE.MeshStandardMaterial({ map: dieTex[v - 1], roughness: 0.34, metalness: 0.02 }),
    );
    this.sharedGeos.push(dieGeo);
    this.sharedMats.push(...dieMats);

    const die1 = new THREE.Mesh(dieGeo, dieMats);
    const die2 = new THREE.Mesh(dieGeo, dieMats);
    die1.castShadow = true;
    die2.castShadow = true;
    die1.position.set(-0.62, SURFACE_Y + 0.33, 2.02);
    die2.position.set(0.62, SURFACE_Y + 0.33, 2.02);
    die1.quaternion.copy(faceToTopQuaternion(1));
    die2.quaternion.copy(faceToTopQuaternion(6));
    this.diceMeshes = [die1, die2];
    this.scene.add(die1, die2);

    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('pointerleave', this.onPointerLeave);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);

    void this.loadAllAssets();
    this.startLobbyLoopIfNeeded();
    this.startIdleBobIfNeeded();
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

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.stopLobbyTimer();
      this.stopIdleBobTimer();
    } else {
      this.startLobbyLoopIfNeeded();
      this.startIdleBobIfNeeded();
      this.requestRender();
    }
  };

  private buildBoardBase(): void {
    // 1) Đế đảo gỗ sồi bo tròn bên dưới (đặt top mặt gỗ ở y = -0.01, tách hẳn khỏi mặt cỏ y = 0.02 để không z-fighting)
    const woodShape = createRoundedSlabShape(7.45, 7.45, 0.85);
    const woodGeo = new THREE.ExtrudeGeometry(woodShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
      bevelSegments: 2,
    });
    woodGeo.rotateX(Math.PI / 2);
    const woodMat = new THREE.MeshStandardMaterial({ color: '#7a4d2a', roughness: 0.72, metalness: 0.04 });
    const woodMesh = new THREE.Mesh(woodGeo, woodMat);
    woodMesh.position.y = -0.09;
    woodMesh.receiveShadow = true;
    woodMesh.castShadow = true;
    this.scene.add(woodMesh);

    // 2) Thảm cỏ viền đảo bo tròn xanh tươi (mặt trên ở y = 0.02)
    const grassShape = createRoundedSlabShape(7.25, 7.25, 0.72);
    const grassGeo = new THREE.ExtrudeGeometry(grassShape, {
      depth: 0.12,
      bevelEnabled: false,
    });
    grassGeo.rotateX(Math.PI / 2);
    const grassMat = new THREE.MeshStandardMaterial({ color: '#78c973', roughness: 0.88, metalness: 0.0 });
    const grassMesh = new THREE.Mesh(grassGeo, grassMat);
    grassMesh.position.y = 0.02;
    grassMesh.receiveShadow = true;
    this.scene.add(grassMesh);

    // 3) Sân công viên trung tâm (nằm gọn trong viền ngoài vòng đường nhựa)
    const centerGeo = new THREE.PlaneGeometry(8.96, 8.96);
    centerGeo.rotateX(-Math.PI / 2);
    const centerTex = this.textures.createCenterTexture(this.ultraLight ? 1 : 4);
    const centerMat = new THREE.MeshStandardMaterial({
      map: centerTex,
      roughness: 0.86,
      metalness: 0.01,
    });
    const centerMesh = new THREE.Mesh(centerGeo, centerMat);
    centerMesh.position.y = SURFACE_Y - 0.028;
    centerMesh.receiveShadow = true;
    this.scene.add(centerMesh);

    // 4) Khay gỗ thả xúc xắc
    const trayGeo = new THREE.BoxGeometry(2.25, 0.1, 1.32);
    const trayMat = new THREE.MeshStandardMaterial({ color: '#8f5a32', roughness: 0.68 });
    const trayBase = new THREE.Mesh(trayGeo, trayMat);
    trayBase.position.set(0, SURFACE_Y - 0.01, 2.02);
    trayBase.receiveShadow = true;
    this.scene.add(trayBase);

    const feltGeo = new THREE.PlaneGeometry(2.0, 1.08);
    feltGeo.rotateX(-Math.PI / 2);
    const feltMat = new THREE.MeshStandardMaterial({ color: '#1d7a5a', roughness: 0.92 });
    const felt = new THREE.Mesh(feltGeo, feltMat);
    felt.position.set(0, SURFACE_Y + 0.044, 2.02);
    felt.receiveShadow = true;
    this.scene.add(felt);

    // 5) 2 chồng thẻ bài 3D vật lý (Cơ Hội vàng, Khí Vận xanh trời)
    const deckGeo = new THREE.BoxGeometry(1.18, 0.2, 0.78);
    const chanceDeckMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.5 });
    const chestDeckMat = new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.5 });
    const chanceDeck = new THREE.Mesh(deckGeo, chanceDeckMat);
    chanceDeck.position.set(-2.15, SURFACE_Y + 0.08, 1.92);
    chanceDeck.rotation.y = 0.18;
    chanceDeck.castShadow = true;
    chanceDeck.receiveShadow = true;
    this.scene.add(chanceDeck);

    const chestDeck = new THREE.Mesh(deckGeo, chestDeckMat);
    chestDeck.position.set(2.15, SURFACE_Y + 0.08, -1.92);
    chestDeck.rotation.y = 0.18;
    chestDeck.castShadow = true;
    chestDeck.receiveShadow = true;
    this.scene.add(chestDeck);

    // Geometry dùng chung cho 40 ô
    const regularGeo = new THREE.BoxGeometry(TILE_W, TILE_H, TILE_D);
    const cornerGeo = new THREE.BoxGeometry(CORNER, TILE_H, CORNER);
    const regularSideMat = new THREE.MeshStandardMaterial({ color: '#f0e5d1', roughness: 0.74 });
    const regularTopPlaneGeo = new THREE.PlaneGeometry(TILE_W - 0.012, TILE_D - 0.012);
    regularTopPlaneGeo.rotateX(-Math.PI / 2);
    const cornerTopPlaneGeo = new THREE.PlaneGeometry(CORNER - 0.012, CORNER - 0.012);
    cornerTopPlaneGeo.rotateX(-Math.PI / 2);
    const mortgageRegularGeo = new THREE.PlaneGeometry(TILE_W - 0.04, TILE_D - 0.04);
    mortgageRegularGeo.rotateX(-Math.PI / 2);

    this.sharedGeos.push(
      woodGeo,
      grassGeo,
      centerGeo,
      trayGeo,
      feltGeo,
      deckGeo,
      regularGeo,
      cornerGeo,
      regularTopPlaneGeo,
      cornerTopPlaneGeo,
      mortgageRegularGeo,
    );
    this.sharedMats.push(woodMat, grassMat, centerMat, trayMat, feltMat, chanceDeckMat, chestDeckMat, regularSideMat);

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
        metalness: 0.01,
      });
      this.sharedMats.push(topMat);

      const topMesh = new THREE.Mesh(layout.isCorner ? cornerTopPlaneGeo : regularTopPlaneGeo, topMat);
      topMesh.position.y = SURFACE_Y + 0.002;
      topMesh.receiveShadow = true;
      topMesh.userData.cellIndex = i;
      tileGroup.add(topMesh);
      this.tilePickMeshes.push(topMesh);

      if (isOwnable(i)) {
        const stripMat = new THREE.MeshBasicMaterial({ color: '#94a3b8' });
        this.sharedMats.push(stripMat);
        const strip = new THREE.Mesh(this.ownerBarGeo, stripMat);
        strip.position.set(0, SURFACE_Y + 0.025, TILE_D / 2 - 0.09);
        strip.visible = false;
        tileGroup.add(strip);
        this.ownerStrips.set(i, { mesh: strip, mat: stripMat });

        // Cột cờ 3D nhỏ bên góc ô thể hiện chủ sở hữu
        const flagGroup = new THREE.Group();
        flagGroup.position.set(TILE_W / 2 - 0.14, SURFACE_Y, TILE_D / 2 - 0.18);
        const pole = new THREE.Mesh(this.flagPoleGeo, this.flagPoleMat);
        pole.position.y = 0.24;
        pole.castShadow = true;
        const flagMat = new THREE.MeshStandardMaterial({ color: '#ef5350', roughness: 0.45 });
        this.sharedMats.push(flagMat);
        const cloth = new THREE.Mesh(this.flagClothGeo, flagMat);
        cloth.position.set(0.09, 0.39, 0);
        cloth.castShadow = true;
        flagGroup.add(pole, cloth);
        flagGroup.visible = false;
        tileGroup.add(flagGroup);
        this.ownerFlags.set(i, { group: flagGroup, mat: flagMat });

        const mortMesh = new THREE.Mesh(mortgageRegularGeo, this.mortgageMat);
        mortMesh.position.y = SURFACE_Y + 0.009;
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

    this.refreshTileTextures();

    const entries = Object.entries(MODEL_PATHS) as [ModelKey, string][];
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const gltf = await this.loader.loadAsync(url);
          if (this.disposed) return;
          const isRoad = key === 'roadStraight' || key === 'roadCrossing' || key === 'roadBend';
          const targetSize =
            key === 'fox' || key === 'duck' || key === 'panda' || key === 'penguin'
              ? 0.64
              : key === 'house1' || key === 'house2' || key === 'house3' || key === 'house4'
                ? 0.3
                : key === 'hotel'
                  ? 0.78
                  : key === 'roadStraight' || key === 'roadCrossing' || key === 'roadBend'
                    ? 1.01
                    : key === 'streetLight'
                      ? 0.65
                      : key === 'fountain'
                        ? 1.48
                        : key === 'landmarkA'
                          ? 1.4
                          : key === 'landmarkB'
                            ? 0.96
                            : key === 'powerBldg'
                              ? 0.62
                              : key === 'chimney'
                                ? 0.68
                                : key === 'waterTank'
                                  ? 0.56
                                  : key === 'stationBldg' || key === 'jailBldg'
                                    ? 0.58
                                    : key === 'treeOak' || key === 'treePine'
                                      ? 0.85
                                      : key === 'treePalm'
                                        ? 0.72
                                        : key === 'bush'
                                          ? 0.34
                                          : key === 'flowerYellow' || key === 'flowerRed' || key === 'flowerPurple'
                                            ? 0.24
                                            : key === 'rock'
                                              ? 0.3
                                              : key === 'charA' || key === 'charB' || key === 'charC'
                                                ? 0.42
                                                : 0.55;
          this.prototypes.set(key, normalizePrototype(gltf.scene, targetSize, { flattenY: isRoad }));
        } catch {
          // nếu 1 model lỗi, dùng fallback an toàn
        }
      }),
    );

    if (this.disposed) return;
    this.assetsReady = true;
    this.buildCenterDecor();
    this.buildSpecialLandmarks();
    this.rebuildAllTokenMeshes();
    this.buildingGroups.clear();
    this.buildingLayer.clear();
    if (this.lastState) this.syncState(this.lastState);
    this.requestRender();
  }

  private refreshTileTextures(): void {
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

  private place(parent: THREE.Group, key: ModelKey, x: number, y: number, z: number, rotY = 0, scale = 1): void {
    const proto = this.prototypes.get(key);
    if (!proto) return;
    const obj = proto.clone(true);
    obj.position.set(x, y, z);
    obj.rotation.y = rotY;
    if (scale !== 1) obj.scale.multiplyScalar(scale);
    parent.add(obj);
  }

  private buildCenterDecor(): void {
    this.decorGroup.clear();
    const y = SURFACE_Y - 0.025;

    // 1) Vòng đại lộ nhựa Kenney City Kit (Roads) chạy quanh khu trung tâm
    const R = 3.98;
    const roadY = y + 0.002;
    const corners: [number, number, number][] = [
      [R, R, 0],
      [-R, R, -Math.PI / 2],
      [-R, -R, Math.PI],
      [R, -R, Math.PI / 2],
    ];
    for (const [cx, cz, ry] of corners) {
      this.place(this.decorGroup, 'roadBend', cx, roadY, cz, ry);
      // Trụ đèn đường ở 4 góc đại lộ
      const lx = cx * 0.86;
      const lz = cz * 0.86;
      this.place(this.decorGroup, 'streetLight', lx, y, lz, ry + Math.PI / 4);
    }
    for (let k = -3; k <= 3; k++) {
      const segKey: ModelKey = k === 0 ? 'roadCrossing' : 'roadStraight';
      // Nam & Bắc: trục đường chạy ngang theo X (rotY = 0)
      this.place(this.decorGroup, segKey, k, roadY, R, 0);
      this.place(this.decorGroup, segKey, k, roadY, -R, 0);
      // Tây & Đông: trục đường chạy dọc theo Z (rotY = Math.PI / 2)
      this.place(this.decorGroup, segKey, -R, roadY, k, Math.PI / 2);
      this.place(this.decorGroup, segKey, R, roadY, k, Math.PI / 2);
    }

    // 2) Đài phun nước ở tâm quảng trường
    this.place(this.decorGroup, 'fountain', 0, y, -0.1, 0, 1.0);

    // 3) Hồ nước nhỏ xanh ngọc bên góc Tây Bắc công viên + đá + hoa
    const pondGeo = new THREE.CircleGeometry(0.92, 28);
    pondGeo.rotateX(-Math.PI / 2);
    const pondMat = new THREE.MeshStandardMaterial({
      color: '#5cc8ff',
      roughness: 0.25,
      metalness: 0.1,
    });
    const pond = new THREE.Mesh(pondGeo, pondMat);
    pond.position.set(-2.22, y + 0.012, -0.68);
    this.decorGroup.add(pond);
    this.sharedGeos.push(pondGeo);
    this.sharedMats.push(pondMat);
    this.place(this.decorGroup, 'rock', -2.85, y, -0.18, 0.6);
    this.place(this.decorGroup, 'rock', -1.55, y, -1.35, 1.8);
    this.place(this.decorGroup, 'flowerYellow', -2.92, y, -1.12, 0.2);
    this.place(this.decorGroup, 'flowerRed', -1.48, y, -0.12, 1.2);
    this.place(this.decorGroup, 'treePalm', -2.95, y, -1.58, 0.4);

    // 4) 2 toà nhà biểu tượng thương mại
    this.place(this.decorGroup, 'landmarkA', -2.35, y, -2.55, Math.PI / 4, 0.95);
    this.place(this.decorGroup, 'landmarkB', 2.45, y, 2.35, -Math.PI / 4, 0.95);

    // 5) Cụm cây sồi/thông/cọ, bụi hoa (Nature Kit) hài hoà trong công viên
    const parkTrees: [ModelKey, number, number, number][] = [
      ['treeOak', 2.65, -0.15, 0.3],
      ['treePine', 1.75, -2.65, 1.1],
      ['treeOak', -0.95, -2.75, 2.1],
      ['treePine', 2.95, 1.15, 0.7],
      ['treeOak', -2.95, 1.15, 1.5],
      ['bush', 1.55, 0.45, 0.4],
      ['bush', -1.42, 0.45, 1.2],
      ['bush', 0.95, -1.45, 2.2],
      ['flowerPurple', 1.85, 0.12, 0.3],
      ['flowerYellow', -1.15, 1.05, 0.8],
      ['flowerRed', 1.15, -2.25, 1.6],
      ['flowerPurple', 2.32, 0.65, 2.0],
    ];
    for (const [k, tx, tz, ry] of parkTrees) {
      this.place(this.decorGroup, k, tx, y, tz, ry);
    }

    // 6) Nhân vật mini dạo công viên
    this.place(this.decorGroup, 'charA', 1.25, y, -0.25, -Math.PI / 3);
    this.place(this.decorGroup, 'charB', -1.25, y, -0.2, Math.PI / 3);
  }

  private buildSpecialLandmarks(): void {
    this.landmarkLayer.clear();
    const grassY = 0.02;

    // Đặt công trình đặc trưng ở dải cỏ ngoài bàn cờ (mặt cỏ y = 0.02, ngoài mép ô ±6.10, trong viền đảo ±7.25)
    // để KHÔNG đụng đường phố bên trong và không lơ lửng
    const placeOnTileEdge = (cellIdx: number, key: ModelKey, lx: number, lz: number, rotY = 0, scale = 1) => {
      const l = this.tileLayouts[cellIdx];
      const cos = Math.cos(l.rotY);
      const sin = Math.sin(l.rotY);
      const wx = l.x + lx * cos + lz * sin;
      const wz = l.z - lx * sin + lz * cos;
      this.place(this.landmarkLayer, key, wx, grassY, wz, l.rotY + rotY, scale);
    };

    // Nhà Máy Điện (ô 12) + ống khói
    placeOnTileEdge(12, 'powerBldg', 0, 1.18, Math.PI, 1.0);
    placeOnTileEdge(12, 'chimney', 0.38, 1.24, Math.PI, 0.9);

    // Nhà Máy Nước (ô 28) -> tháp nước
    placeOnTileEdge(28, 'waterTank', 0, 1.18, Math.PI, 1.05);

    // 4 Ga / Sân Bay (ô 5, 15, 25, 35)
    for (const st of [5, 15, 25, 35]) {
      placeOnTileEdge(st, 'stationBldg', 0, 1.18, Math.PI, 0.96);
    }

    // Nhà Tù (ô 10) -> trạm gác góc ngoài
    placeOnTileEdge(10, 'jailBldg', -1.12, 1.12, Math.PI * 0.75, 1.0);

    // Công Viên / Nghỉ miễn phí (ô 20)
    placeOnTileEdge(20, 'treeOak', -1.12, -1.12, 0.5, 0.88);
    placeOnTileEdge(20, 'treePine', -0.62, -1.22, 1.2, 0.78);
    placeOnTileEdge(20, 'bush', -1.22, -0.62, 0.9, 0.88);
    placeOnTileEdge(20, 'flowerYellow', -0.88, -0.82, 0.2, 1.05);
    placeOnTileEdge(20, 'charC', -0.78, -0.95, Math.PI / 4, 1.0);

    // Bắt Đầu (ô 0) -> nhân vật mini vẫy chào ở góc ngoài
    placeOnTileEdge(0, 'charA', 1.05, 1.05, -Math.PI * 0.75, 1.08);
    placeOnTileEdge(0, 'flowerRed', 1.25, 0.78, 0.4, 1.05);

    // Vào Tù (ô 30) -> cụm bụi cây & đá trang trí góc ngoài
    placeOnTileEdge(30, 'bush', 1.15, -1.15, 0.4, 0.95);
    placeOnTileEdge(30, 'rock', 1.28, -0.82, 1.4, 0.95);

    // Điểm xuyết cây cối, bụi hoa nhẹ trên dải cỏ viền ngoài đảo
    const rimDecor: [ModelKey, number, number, number, number][] = [
      ['treeOak', -2.8, 6.62, 0.4, 0.82],
      ['bush', -2.25, 6.72, 1.1, 0.85],
      ['flowerPurple', 2.4, 6.68, 0.6, 1.0],
      ['treePine', 3.0, 6.6, 1.8, 0.78],
      ['treeOak', 6.62, 2.8, 0.9, 0.8],
      ['flowerYellow', 6.68, -2.6, 0.2, 1.0],
      ['treePine', 6.62, -3.1, 2.1, 0.76],
      ['treeOak', -6.62, -2.8, 1.5, 0.8],
      ['flowerRed', -6.7, 2.5, 0.8, 1.0],
      ['bush', -6.65, -0.8, 0.5, 0.85],
      ['treePine', 2.8, -6.62, 0.7, 0.78],
      ['flowerPurple', -2.6, -6.68, 1.3, 1.0],
      ['treeOak', -3.2, -6.6, 2.4, 0.8],
    ];
    for (const [k, rx, rz, ry, sc] of rimDecor) {
      this.place(this.landmarkLayer, k, rx, grassY, rz, ry, sc);
    }
  }

  private createTokenGroup(tokenKey: TokenKey, color: string): TokenVisual {
    const group = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    const ringMesh = new THREE.Mesh(this.tokenRingGeo, ringMat);
    ringMesh.position.y = 0.015;
    group.add(ringMesh);

    const bodyHolder = new THREE.Group();
    bodyHolder.position.y = 0.022;
    group.add(bodyHolder);

    const proto = this.prototypes.get(tokenKey);
    if (proto) {
      bodyHolder.add(proto.clone(true));
    } else {
      const bodyGeo = new THREE.SphereGeometry(0.2, 14, 12);
      const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45 });
      this.sharedGeos.push(bodyGeo);
      this.sharedMats.push(bodyMat);
      const fallback = new THREE.Mesh(bodyGeo, bodyMat);
      fallback.position.y = 0.2;
      bodyHolder.add(fallback);
    }

    return {
      id: '',
      tokenKey,
      color,
      group,
      bodyHolder,
      ringMesh,
      ringMat,
      currentCell: 0,
      targetCell: 0,
      inJail: false,
      bankrupt: false,
      anim: null,
    };
  }

  private rebuildAllTokenMeshes(): void {
    for (const [id, tv] of this.tokens) {
      const oldPos = tv.group.position.clone();
      const oldRot = tv.group.rotation.y;
      this.tokenLayer.remove(tv.group);
      tv.ringMat.dispose();
      const built = this.createTokenGroup(tv.tokenKey, tv.color);
      built.id = id;
      built.currentCell = tv.currentCell;
      built.targetCell = tv.targetCell;
      built.inJail = tv.inJail;
      built.bankrupt = tv.bankrupt;
      built.group.position.copy(oldPos);
      built.group.rotation.y = oldRot;
      built.group.visible = !tv.bankrupt;
      this.tokens.set(id, built);
      this.tokenLayer.add(built.group);
    }
  }

  private getSlotWorldPos(cellIdx: number, slotIndex: number, totalOnCell: number, inJail: boolean): THREE.Vector3 {
    const l = this.tileLayouts[cellIdx];
    const cos = Math.cos(l.rotY);
    const sin = Math.sin(l.rotY);
    let lx = 0;
    let lz = l.isCorner ? 0.0 : 0.22;

    if (cellIdx === 10 && inJail) {
      const jailOffsets: [number, number][] = [
        [0.18, -0.18],
        [-0.18, -0.18],
        [0.18, 0.18],
        [-0.18, 0.18],
      ];
      [lx, lz] = jailOffsets[slotIndex % 4];
    } else if (totalOnCell > 1) {
      const spread: [number, number][] =
        totalOnCell === 2
          ? [
              [-0.24, 0.18],
              [0.24, 0.18],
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

  private houseProtoFor(level: number, variantIdx: number): THREE.Group | undefined {
    const keys: ModelKey[] = ['house1', 'house2', 'house3', 'house4'];
    const k = keys[(Math.max(0, level - 1) + variantIdx) % keys.length];
    return this.prototypes.get(k) ?? this.prototypes.get('house1');
  }

  syncState(state: GameState | null, opts?: { skipTokens?: boolean; skipDice?: boolean }): void {
    this.lastState = state;
    if (!state) {
      this.tokenLayer.clear();
      this.tokens.clear();
      this.activeRing.visible = false;
      this.activeArrow.visible = false;
      this.buildingLayer.clear();
      this.buildingGroups.clear();
      for (const s of this.ownerStrips.values()) s.mesh.visible = false;
      for (const f of this.ownerFlags.values()) f.group.visible = false;
      for (const m of this.mortgageOverlays.values()) m.visible = false;
      this.requestRender();
      return;
    }

    // 1) Đồng bộ quyền sở hữu, cờ 3D, thế chấp & công trình
    const hotelProto = this.prototypes.get('hotel');

    for (let i = 0; i < 40; i++) {
      const p = state.props[i];
      if (!p) continue;
      const strip = this.ownerStrips.get(i);
      const flag = this.ownerFlags.get(i);
      const mort = this.mortgageOverlays.get(i);
      if (strip && flag) {
        if (p.owner) {
          const owner = state.players.find((pl) => pl.id === p.owner);
          const color = owner?.color ?? '#94a3b8';
          strip.mesh.visible = true;
          strip.mat.color.set(color);
          flag.group.visible = !p.mortgaged;
          flag.mat.color.set(color);
        } else {
          strip.mesh.visible = false;
          flag.group.visible = false;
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
            hMesh.position.set(0, hotelProto ? 0 : 0.12, -TILE_D / 2 + 0.22);
            grp.add(hMesh);
          } else {
            const spacing = 0.22;
            const startX = -((p.houses - 1) * spacing) / 2;
            for (let k = 0; k < p.houses; k++) {
              const proto = this.houseProtoFor(p.houses, k);
              const hMesh = proto
                ? proto.clone(true)
                : new THREE.Mesh(this.fallbackHouseGeo, this.fallbackHouseMat);
              hMesh.position.set(startX + k * spacing, proto ? 0 : 0.07, -TILE_D / 2 + 0.22);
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

    // 2) Đồng bộ 4 con vật
    if (!opts?.skipTokens) {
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
          tv = this.createTokenGroup(pl.token, pl.color);
          tv.id = pl.id;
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
    }

    // 3) Vòng sáng & mũi tên vàng trên đầu con vật đang tới lượt
    const cur = state.players[state.current];
    if (cur && !cur.bankrupt && state.phase !== 'gameOver') {
      const tv = this.tokens.get(cur.id);
      if (tv) {
        this.activeRing.visible = true;
        this.activeRing.position.x = tv.group.position.x;
        this.activeRing.position.z = tv.group.position.z;
        this.activeArrow.visible = true;
        this.activeArrow.position.set(tv.group.position.x, SURFACE_Y + 0.98, tv.group.position.z);
      }
    } else {
      this.activeRing.visible = false;
      this.activeArrow.visible = false;
    }

    // 4) Xúc xắc tĩnh
    if (!opts?.skipDice && state.dice && !this.diceAnim) {
      this.diceMeshes[0].quaternion.copy(faceToTopQuaternion(state.dice[0]));
      this.diceMeshes[1].quaternion.copy(faceToTopQuaternion(state.dice[1]));
    }

    this.requestRender();
  }

  setLobbyMode(on: boolean): void {
    if (this.lobbyMode === on) return;
    this.lobbyMode = on;
    if (on) {
      this.startLobbyLoopIfNeeded();
    } else {
      this.stopLobbyTimer();
      this.setCameraPreset('overview');
    }
    this.startIdleBobIfNeeded();
  }

  private startLobbyLoopIfNeeded(): void {
    this.stopLobbyTimer();
    if (!this.lobbyMode || this.ultraLight || this.disposed || document.hidden) return;
    this.lobbyLastFrame = performance.now();
    this.lobbyTimerId = window.setInterval(() => {
      if (!this.lobbyMode || this.ultraLight || this.disposed || document.hidden || this.contextLost) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - this.lobbyLastFrame) / 1000);
      this.lobbyLastFrame = now;
      this.lobbyAngle += dt * 0.08;
      const r = 17.8;
      this.camera.position.set(Math.sin(this.lobbyAngle) * r, 10.6, Math.cos(this.lobbyAngle) * r);
      this.controls.target.set(0, 0, 0);
      this.controls.update();
      this.requestRender();
    }, 45);
  }

  private stopLobbyTimer(): void {
    if (this.lobbyTimerId !== null) {
      window.clearInterval(this.lobbyTimerId);
      this.lobbyTimerId = null;
    }
  }

  private startIdleBobIfNeeded(): void {
    this.stopIdleBobTimer();
    if (this.lobbyMode || this.ultraLight || this.disposed || document.hidden) return;
    // Nhịp nhún nhẹ ~20fps cho con vật đang tới lượt & mũi tên vàng
    this.idleBobTimerId = window.setInterval(() => {
      if (this.lobbyMode || this.ultraLight || this.disposed || document.hidden || this.contextLost) return;
      if (!this.lastState || this.lastState.phase === 'gameOver') return;
      const cur = this.lastState.players[this.lastState.current];
      const tv = cur && !cur.bankrupt ? this.tokens.get(cur.id) : null;
      if (!tv || tv.anim) return;
      const t = performance.now() / 1000;
      const bob = Math.abs(Math.sin(t * 3.1)) * 0.08;
      tv.bodyHolder.position.y = 0.022 + bob;
      const stretch = 1 + Math.sin(t * 6.2) * 0.04;
      tv.bodyHolder.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
      this.activeArrow.position.set(
        tv.group.position.x,
        SURFACE_Y + 0.96 + Math.sin(t * 4.2) * 0.1,
        tv.group.position.z,
      );
      this.activeArrow.rotation.y = t * 1.6;
      this.requestRender();
    }, 50);
  }

  private stopIdleBobTimer(): void {
    if (this.idleBobTimerId !== null) {
      window.clearInterval(this.idleBobTimerId);
      this.idleBobTimerId = null;
    }
  }

  setSelectedCell(cellIndex: number | null): void {
    if (cellIndex === null || cellIndex < 0 || cellIndex >= 40) {
      this.selectRing.visible = false;
    } else {
      const l = this.tileLayouts[cellIndex];
      this.selectRing.visible = true;
      this.selectRing.position.set(l.x, SURFACE_Y + 0.015, l.z);
      this.selectRing.rotation.y = l.rotY;
      const s = l.isCorner ? CORNER / TILE_W : 1;
      this.selectRing.scale.set(s, 1, 1);
    }
    this.requestRender();
  }

  playDiceRoll(d: [number, number]): Promise<void> {
    if (this.diceAnim?.resolve) this.diceAnim.resolve();
    return new Promise((resolve) => {
      const dur = this.ultraLight ? 320 : 820;
      const yaw1 = (Math.random() - 0.5) * 0.65;
      const yaw2 = (Math.random() - 0.5) * 0.65;
      const qYaw1 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw1);
      const qYaw2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw2);
      const qEnd1 = qYaw1.multiply(faceToTopQuaternion(d[0]));
      const qEnd2 = qYaw2.multiply(faceToTopQuaternion(d[1]));

      this.diceAnim = {
        startTime: performance.now(),
        durationMs: dur,
        target: d,
        startPos: [
          new THREE.Vector3(-0.62, SURFACE_Y + 0.33, 2.02),
          new THREE.Vector3(0.62, SURFACE_Y + 0.33, 2.02),
        ],
        endPos: [
          new THREE.Vector3(-0.6, SURFACE_Y + 0.33, 2.02),
          new THREE.Vector3(0.6, SURFACE_Y + 0.33, 2.02),
        ],
        spins: [
          new THREE.Euler(Math.PI * 3.5, Math.PI * 2.5, Math.PI * 1.5),
          new THREE.Euler(Math.PI * 2.5, -Math.PI * 3.2, Math.PI * 2),
        ],
        finalQuats: [qEnd1, qEnd2],
        resolve,
      };
      this.requestRender();
    });
  }

  playTokenMove(
    playerId: string,
    from: number,
    to: number,
    steps: number,
    mode: 'walk' | 'jump',
    speedFactor = 1,
    onStep?: () => void,
  ): Promise<void> {
    const tv = this.tokens.get(playerId);
    if (!tv) return Promise.resolve();
    if (tv.anim?.resolve) tv.anim.resolve();

    return new Promise((resolve) => {
      const fromPos = tv.group.position.clone();
      const toPos = this.getSlotWorldPos(to, 0, 1, to === 10 && mode === 'jump');
      if (mode === 'jump') {
        const dur = Math.round((this.ultraLight ? 260 : 540) * speedFactor);
        tv.targetCell = to;
        tv.anim = {
          mode: 'jump',
          path: [from, to],
          startTime: performance.now(),
          stepMs: dur,
          totalMs: dur,
          lastStepIdx: 0,
          fromPos,
          toPos,
          resolve,
        };
      } else {
        const rawSteps = steps !== 0 ? steps : (to - from + 40) % 40;
        const dir = rawSteps >= 0 ? 1 : -1;
        const count = Math.min(Math.abs(rawSteps), 16);
        const path: number[] = [from];
        for (let k = 1; k <= count; k++) {
          path.push((((from + k * dir) % 40) + 40) % 40);
        }
        if (path[path.length - 1] !== to) path[path.length - 1] = to;
        const stepMs = Math.round((this.ultraLight ? 95 : 210) * speedFactor);
        tv.targetCell = to;
        tv.anim = {
          mode: 'walk',
          path,
          startTime: performance.now(),
          stepMs,
          totalMs: Math.max(1, path.length - 1) * stepMs,
          lastStepIdx: 0,
          fromPos,
          toPos,
          onStep,
          resolve,
        };
      }
      this.requestRender();
    });
  }

  triggerLandingRipple(cellIndex: number, color: string): void {
    if (this.ultraLight || cellIndex < 0 || cellIndex >= 40) return;
    const slot = this.ripplePool.find((r) => !r.active) ?? this.ripplePool[0];
    const l = this.tileLayouts[cellIndex];
    slot.active = true;
    slot.startTime = performance.now();
    slot.durationMs = 560;
    slot.mat.color.set(color);
    slot.mat.opacity = 0.85;
    slot.mesh.position.set(l.x, SURFACE_Y + 0.032, l.z);
    slot.mesh.scale.setScalar(0.6);
    slot.mesh.visible = true;
    this.requestRender();
  }

  triggerBuildingPop(cellIndex: number): void {
    if (this.ultraLight) return;
    const grp = this.buildingGroups.get(cellIndex)?.group;
    const flag = this.ownerFlags.get(cellIndex)?.group;
    const targets = [grp, flag].filter((t): t is THREE.Group => Boolean(t && t.visible));
    for (const target of targets) {
      target.scale.setScalar(0.08);
      this.popAnims.push({
        group: target,
        startTime: performance.now(),
        durationMs: 460,
      });
    }
    if (targets.length) this.requestRender();
  }

  getCellScreenPosition(cellIndex: number): { x: number; y: number } | null {
    if (cellIndex < 0 || cellIndex >= 40) return null;
    const l = this.tileLayouts[cellIndex];
    const v = new THREE.Vector3(l.x, SURFACE_Y + 0.55, l.z);
    v.project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    };
  }

  getPlayerScreenPosition(playerId: string): { x: number; y: number } | null {
    const tv = this.tokens.get(playerId);
    if (!tv || tv.bankrupt) return null;
    const v = new THREE.Vector3(tv.group.position.x, SURFACE_Y + 1.05, tv.group.position.z);
    v.project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    };
  }

  setUltraLight(on: boolean): void {
    this.ultraLight = on;
    this.renderer.setPixelRatio(on ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = !on;
    this.dirLight.castShadow = !on;
    this.decorGroup.visible = !on;
    this.landmarkLayer.visible = !on;
    if (on) {
      this.stopLobbyTimer();
      this.stopIdleBobTimer();
      for (const tv of this.tokens.values()) {
        tv.bodyHolder.position.y = 0.022;
        tv.bodyHolder.scale.setScalar(1);
      }
    } else {
      this.startLobbyLoopIfNeeded();
      this.startIdleBobIfNeeded();
    }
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

    if (this.cameraAnim) {
      const a = this.cameraAnim;
      const t = Math.min(1, (now - a.startTime) / a.durationMs);
      const ease = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(a.fromPos, a.toPos, ease);
      this.controls.target.lerpVectors(a.fromTarget, a.toTarget, ease);
      if (t >= 1) this.cameraAnim = null;
      else animating = true;
    }

    if (this.controls.update()) animating = true;

    if (this.diceAnim) {
      const d = this.diceAnim;
      const t = Math.min(1, (now - d.startTime) / d.durationMs);
      const ease = 1 - Math.pow(1 - t, 3);
      const arc = Math.sin(t * Math.PI) * (this.ultraLight ? 0.95 : 1.9);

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
      if (t >= 1) {
        const done = d.resolve;
        this.diceAnim = null;
        done?.();
      } else {
        animating = true;
      }
    }

    for (const tv of this.tokens.values()) {
      const a = tv.anim;
      if (!a) continue;
      const elapsed = now - a.startTime;
      const total = a.totalMs;
      if (elapsed >= total) {
        tv.group.position.copy(a.toPos);
        tv.group.rotation.y = this.tileLayouts[tv.targetCell].rotY;
        tv.bodyHolder.position.y = 0.022;
        tv.bodyHolder.scale.setScalar(1);
        tv.currentCell = tv.targetCell;
        const done = a.resolve;
        tv.anim = null;
        this.triggerLandingRipple(tv.targetCell, tv.color);
        done?.();
        continue;
      }
      animating = true;
      if (a.mode === 'jump') {
        const t = elapsed / total;
        tv.group.position.lerpVectors(a.fromPos, a.toPos, t);
        tv.group.position.y = SURFACE_Y + Math.sin(t * Math.PI) * 2.5;
        tv.bodyHolder.scale.set(0.92, 1.15, 0.92);
      } else {
        // Nhảy hop & bounce kiểu con vật qua từng ô + nhún dẹt khi đáp
        const segFloat = elapsed / a.stepMs;
        const segIdx = Math.min(a.path.length - 2, Math.floor(segFloat));
        if (segIdx > a.lastStepIdx) {
          a.lastStepIdx = segIdx;
          a.onStep?.();
        }
        const localT = segFloat - segIdx;
        const fromIdx = a.path[segIdx];
        const toIdx = a.path[segIdx + 1];
        const p1 = this.tileLayouts[fromIdx];
        const p2 = this.tileLayouts[toIdx];
        tv.group.position.x = p1.x + (p2.x - p1.x) * localT;
        tv.group.position.z = p1.z + (p2.z - p1.z) * localT;
        const hop = Math.sin(localT * Math.PI);
        tv.group.position.y = SURFACE_Y + hop * 0.62;
        // Squash khi mới bật/đáp, stretch khi ở đỉnh nhảy
        const sy = 0.84 + hop * 0.34;
        const sxz = 1 / Math.sqrt(sy);
        tv.bodyHolder.scale.set(sxz, sy, sxz);
        tv.group.rotation.y = Math.atan2(p2.x - p1.x, p2.z - p1.z);
      }
    }

    for (const r of this.ripplePool) {
      if (!r.active) continue;
      const t = (now - r.startTime) / r.durationMs;
      if (t >= 1) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      animating = true;
      const ease = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(0.55 + ease * 2.35);
      r.mat.opacity = 0.85 * (1 - t);
    }

    for (let i = this.popAnims.length - 1; i >= 0; i--) {
      const p = this.popAnims[i];
      const t = (now - p.startTime) / p.durationMs;
      if (t >= 1) {
        p.group.scale.setScalar(1);
        this.popAnims.splice(i, 1);
        continue;
      }
      animating = true;
      const s = 1 + Math.pow(2, -9 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) * 0.9;
      p.group.scale.setScalar(Math.max(0.05, s));
    }

    if (this.lastState) {
      const cur = this.lastState.players[this.lastState.current];
      const tv = cur && !cur.bankrupt ? this.tokens.get(cur.id) : null;
      if (tv) {
        this.activeRing.position.x = tv.group.position.x;
        this.activeRing.position.z = tv.group.position.z;
        if (!tv.anim && this.activeArrow.visible) {
          this.activeArrow.position.x = tv.group.position.x;
          this.activeArrow.position.z = tv.group.position.z;
        }
      }
    }

    this.renderer.render(this.scene, this.camera);

    if (animating) {
      this.requestRender();
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.isDragging = true;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.onHoverCell || this.lobbyMode || this.isDragging) return;
    const now = performance.now();
    if (now - this.lastHoverAt < 60) return;
    this.lastHoverAt = now;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.tilePickMeshes, false);
    if (hits.length > 0) {
      const idx = hits[0].object.userData.cellIndex;
      if (typeof idx === 'number') {
        this.lastHoveredIdx = idx;
        this.renderer.domElement.style.cursor = 'pointer';
        this.onHoverCell({ cellIndex: idx, x: e.clientX, y: e.clientY });
        return;
      }
    }
    if (this.lastHoveredIdx !== null) {
      this.lastHoveredIdx = null;
      this.renderer.domElement.style.cursor = 'grab';
      this.onHoverCell(null);
    }
  };

  private onPointerLeave = (): void => {
    this.isDragging = false;
    if (this.lastHoveredIdx !== null) {
      this.lastHoveredIdx = null;
      this.onHoverCell?.(null);
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.isDragging = false;
    if (!this.pointerDownPos) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    this.pointerDownPos = null;
    if (Math.hypot(dx, dy) > 6) return;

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
    this.stopLobbyTimer();
    this.stopIdleBobTimer();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.diceAnim?.resolve) this.diceAnim.resolve();
    for (const tv of this.tokens.values()) {
      if (tv.anim?.resolve) tv.anim.resolve();
    }
    this.resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.controls.removeEventListener('change', this.onControlsChange);
    this.controls.dispose();

    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointerleave', this.onPointerLeave);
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
