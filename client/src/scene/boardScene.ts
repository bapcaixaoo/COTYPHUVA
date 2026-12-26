// Sa bàn 3D Cờ Tỷ Phú Việt Nam (32 ô đối xứng):
// - Chữ to rõ đọc thuận từ camera toàn cảnh (1366×768)
// - Ngoại vi đại dương xanh ngọc + quần đảo nhiệt đới đầy màu sắc, mây & khinh khí cầu
// - Hiệu ứng 4 ô góc: Mở Quà Start, Song Sắt Nhà Tù sập + đèn còi, Lễ Hội pháo hoa, Sân Bay đèn đường băng + bay vòng cung
// - Chế độ chọn ô trực tiếp trên bàn cờ 3D (Lễ Hội / Sân Bay) & Chế độ Siêu nhẹ
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  AIRPORT_INDEX,
  BOARD,
  BOARD_SIZE,
  FESTIVAL_INDEX,
  GROUP_COLORS,
  JAIL_INDEX,
  START_INDEX,
  isOwnable,
} from '../../../shared/board';
import type { GameState, TokenKey } from '../../../shared/types';
import type { CameraPreset, HoveredCellInfo } from '../state';
import { ParticleSystem } from './particleSystem';
import { TextureLibrary } from './tileTextures';

// Bàn cờ 32 ô đúc nổi (Chunky Sculpted Board):
// 4 góc (2.75) + 7 ô/cạnh (1.38) => Tổng cạnh ngoài = 2*2.75 + 7*1.38 = 15.16
// Lòng trong gọn gàng (9.66 × 9.66) để 32 ô to rõ, nhà Lv1-Lv5 bề thế & không có khoảng trống chết!
const CORNER = 2.75;
const TILE_W = 1.38;
const TILE_D = 2.75;
const TILE_H = 0.44;
const SURFACE_Y = TILE_H / 2;
const EDGE_POS = 6.205; // CORNER/2 + 3.5*TILE_W = 1.375 + 4.83 = 6.205
const LOT_Z = -0.26;
const PAWN_LANE_Z = 1.08;

const MODEL_PATHS = {
  // 4 quân cờ Con Vật
  fox: '/assets/kenney/animals/animal-fox.glb',
  duck: '/assets/kenney/animals/animal-chick.glb',
  panda: '/assets/kenney/animals/animal-panda.glb',
  penguin: '/assets/kenney/animals/animal-penguin.glb',

  // Nhà cấp 1-4 & Khách sạn cấp 5
  house1: '/assets/kenney/suburban/building-type-a.glb',
  house2: '/assets/kenney/suburban/building-type-b.glb',
  house3: '/assets/kenney/suburban/building-type-c.glb',
  house4: '/assets/kenney/suburban/building-type-d.glb',
  hotel: '/assets/kenney/commercial/building-skyscraper-a.glb',
  hotelLuxury: '/assets/kenney/commercial/building-skyscraper-c.glb',
  hotelAlt: '/assets/kenney/commercial/building-skyscraper-d.glb',
  landmarkA: '/assets/kenney/commercial/building-skyscraper-e.glb',
  landmarkB: '/assets/kenney/commercial/building-a.glb',
  parasolA: '/assets/kenney/commercial/detail-parasol-a.glb',
  parasolB: '/assets/kenney/commercial/detail-parasol-b.glb',
  awningWide: '/assets/kenney/commercial/detail-awning-wide.glb',

  // Đường phố
  roadStraight: '/assets/kenney/roads/road-straight.glb',
  roadCrossing: '/assets/kenney/roads/road-crossing.glb',
  roadBend: '/assets/kenney/roads/road-bend-square.glb',
  streetLight: '/assets/kenney/roads/light-curved.glb',

  // Công trình đặc trưng góc
  airportBldg: '/assets/kenney/industrial/building-a.glb',
  jailBldg: '/assets/kenney/industrial/building-c.glb',
  container: '/assets/kenney/industrial/shipping-container-a.glb',
  windmill: '/assets/kenney/industrial/windmill.glb',

  // Thiên nhiên & ngoại vi đảo nhiệt đới
  treeOak: '/assets/kenney/nature/tree_oak.glb',
  treePine: '/assets/kenney/nature/tree_pineRoundA.glb',
  treePalmShort: '/assets/kenney/nature/tree_palmShort.glb',
  treePalmTall: '/assets/kenney/nature/tree_palmTall.glb',
  treePalmBend: '/assets/kenney/nature/tree_palmBend.glb',
  treeFall: '/assets/kenney/nature/tree_default_fall.glb',
  bush: '/assets/kenney/nature/plant_bushLarge.glb',
  flowerYellow: '/assets/kenney/nature/flower_yellowA.glb',
  flowerRed: '/assets/kenney/nature/flower_redA.glb',
  flowerPurple: '/assets/kenney/nature/flower_purpleA.glb',
  rock: '/assets/kenney/nature/rock_smallA.glb',
  rockLarge: '/assets/kenney/nature/rock_largeA.glb',
  cliffRock: '/assets/kenney/nature/cliff_block_rock.glb',
  lilyLarge: '/assets/kenney/nature/lily_large.glb',
  bridge: '/assets/kenney/nature/bridge_wood.glb',
  tent: '/assets/kenney/nature/tent_smallOpen.glb',
  mushroom: '/assets/kenney/nature/mushroom_redGroup.glb',
  canoe: '/assets/kenney/nature/canoe.glb',
  campfire: '/assets/kenney/nature/campfire_stones.glb',
  sign: '/assets/kenney/nature/sign.glb',

  // Nhân vật mini
  charA: '/assets/kenney/characters/character-female-a.glb',
  charB: '/assets/kenney/characters/character-male-a.glb',
  charC: '/assets/kenney/characters/character-female-c.glb',

  // Đài phun nước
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
  mode: 'walk' | 'jump' | 'fly';
  path: number[];
  startTime: number;
  stepMs: number;
  totalMs: number;
  lastStepIdx: number;
  lastTrailAt: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  onStep?: (stepIdx: number, cellIdx: number) => void;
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
  impactFired: boolean;
  onImpact?: () => void;
  resolve?: () => void;
}

interface TurnFocusAnim {
  playerId: string;
  startTime: number;
  durationMs: number;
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

export type TargetMode = null | 'festival' | 'airport' | 'demolish' | 'blackout' | 'forcedGift' | 'forcedSell';

interface PopAnim {
  group: THREE.Object3D;
  startTime: number;
  durationMs: number;
}

interface TileShakeAnim {
  cellIndex: number;
  group: THREE.Object3D;
  baseX: number;
  baseZ: number;
  startTime: number;
  durationMs: number;
}

interface FloatingProp {
  obj: THREE.Object3D;
  baseY: number;
  baseAngle: number;
  radius: number;
  speed: number;
  bobAmp: number;
  bobFreq: number;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [0, 14.2, 13.4], target: [0, 0, 0.45] },
  follow: { pos: [0, 10.2, 10.2], target: [0, 0, 0.45] },
  top: { pos: [0, 21.2, 0.01], target: [0, 0, 0] },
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
  // 0 = Start (Góc Dưới-Phải), đi theo chiều kim đồng hồ:
  // 1..7 (cạnh dưới: phải -> trái), 8 = Nhà Tù (Góc Dưới-Trái),
  // 9..15 (cạnh trái: dưới -> trên), 16 = Lễ Hội (Góc Trên-Trái),
  // 17..23 (cạnh trên: trái -> phải), 24 = Sân Bay (Góc Trên-Phải),
  // 25..31 (cạnh phải: trên -> dưới)
  if (i === 0) return { x: EDGE_POS, z: EDGE_POS, rotY: 0, isCorner: true };
  if (i > 0 && i < 8) return { x: (4 - i) * TILE_W, z: EDGE_POS, rotY: 0, isCorner: false };
  if (i === 8) return { x: -EDGE_POS, z: EDGE_POS, rotY: 0, isCorner: true };
  if (i > 8 && i < 16) return { x: -EDGE_POS, z: (12 - i) * TILE_W, rotY: -Math.PI / 2, isCorner: false };
  if (i === 16) return { x: -EDGE_POS, z: -EDGE_POS, rotY: 0, isCorner: true };
  if (i > 16 && i < 24) return { x: (i - 20) * TILE_W, z: -EDGE_POS, rotY: Math.PI, isCorner: false };
  if (i === 24) return { x: EDGE_POS, z: -EDGE_POS, rotY: 0, isCorner: true };
  return { x: EDGE_POS, z: (i - 28) * TILE_W, rotY: Math.PI / 2, isCorner: false };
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
  private readonly ownerPads = new Map<
    number,
    { group: THREE.Group; mat: THREE.MeshBasicMaterial; padMat: THREE.MeshBasicMaterial }
  >();
  private readonly festivalRings = new Map<number, THREE.Mesh>();
  private readonly mortgageOverlays = new Map<number, THREE.Mesh>();
  private readonly targetHighlights = new Map<number, THREE.Mesh>();
  private readonly buildingGroups = new Map<number, { key: string; group: THREE.Group }>();
  private readonly tintedMatCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly badgeMatCache = new Map<string, THREE.SpriteMaterial>();
  private readonly tokens = new Map<string, TokenVisual>();

  private readonly outerWorldGroup = new THREE.Group();
  private readonly decorGroup = new THREE.Group();
  private readonly landmarkLayer = new THREE.Group();
  private readonly tokenLayer = new THREE.Group();
  private readonly buildingLayer = new THREE.Group();
  private readonly rippleLayer = new THREE.Group();
  private readonly targetLayer = new THREE.Group();
  private readonly jailCageGroup = new THREE.Group();
  private readonly runwayLights: THREE.MeshStandardMaterial[] = [];
  private jailSirenRed: THREE.MeshStandardMaterial | null = null;
  private jailSirenBlue: THREE.MeshStandardMaterial | null = null;
  private seaFoamMesh: THREE.Mesh | null = null;
  private readonly floatingProps: FloatingProp[] = [];

  private readonly selectRing: THREE.Mesh;
  private readonly activeRing: THREE.Mesh;
  private readonly activeArrow: THREE.Group;
  private readonly diceMeshes: [THREE.Mesh, THREE.Mesh];

  private readonly particles: ParticleSystem;
  private skyTexture: THREE.Texture | null = null;
  private readonly outerFog = new THREE.Fog('#c8eeff', 28, 72);
  private readonly prototypes = new Map<ModelKey, THREE.Group>();
  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];
  private readonly ripplePool: RippleItem[] = [];
  private readonly popAnims: PopAnim[] = [];
  private readonly tileShakeAnims: TileShakeAnim[] = [];

  private ultraLight: boolean;
  private lobbyMode = true;
  private lobbyAngle = 0.55;
  private ambientTimerId: number | null = null;
  private ambientClock = 0;
  private lastRenderEndMs = 0;
  private rafId: number | null = null;
  private lastState: GameState | null = null;
  private pointerDownPos: { x: number; y: number } | null = null;
  private isDragging = false;
  private lastHoverAt = 0;
  private lastHoveredIdx: number | null = null;
  private diceAnim: DiceAnim | null = null;
  private cameraAnim: CameraAnim | null = null;
  private turnFocusAnim: TurnFocusAnim | null = null;
  private jailSlamStart: number | null = null;
  private airportPulseStart: number | null = null;
  private targetMode: TargetMode = null;
  private targetAllowed = new Set<number>();
  private disposed = false;
  private assetsReady = false;
  private contextLost = false;

  private readonly fallbackHouseGeo: THREE.BoxGeometry;
  private readonly fallbackHotelGeo: THREE.BoxGeometry;
  private readonly fallbackHouseMat: THREE.MeshStandardMaterial;
  private readonly fallbackHotelMat: THREE.MeshStandardMaterial;
  private readonly ownerLotPadGeo: THREE.PlaneGeometry;
  private readonly ownerFrameHGeo: THREE.BoxGeometry;
  private readonly ownerFrameVGeo: THREE.BoxGeometry;
  private readonly plinthGeo: THREE.BoxGeometry;
  private readonly hotelPlinthGeo: THREE.BoxGeometry;
  private readonly goldTrimMat: THREE.MeshStandardMaterial;
  private readonly mortgageMat: THREE.MeshBasicMaterial;
  private readonly tokenRingGeo: THREE.RingGeometry;
  private readonly rippleGeo: THREE.RingGeometry;
  private readonly festivalRingGeo: THREE.RingGeometry;
  private readonly festivalRingMat: THREE.MeshBasicMaterial;
  private readonly targetMatFestival: THREE.MeshBasicMaterial;
  private readonly targetMatAirport: THREE.MeshBasicMaterial;
  private readonly targetMatDemolish: THREE.MeshBasicMaterial;
  private readonly targetMatBlackout: THREE.MeshBasicMaterial;
  private readonly targetMatForcedGift: THREE.MeshBasicMaterial;
  private readonly targetMatForcedSell: THREE.MeshBasicMaterial;
  private readonly maxAniso: number;

  constructor(
    private readonly container: HTMLElement,
    initialUltraLight: boolean,
    private readonly onSelectCell: (cellIndex: number) => void,
    private readonly onHoverCell?: (info: HoveredCellInfo | null) => void,
    private readonly onRender?: () => void,
  ) {
    this.ultraLight = initialUltraLight;
    this.scene = new THREE.Scene();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.2, 110);
    this.camera.position.set(...CAMERA_PRESETS.overview.pos);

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
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = !initialUltraLight;
    this.maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 4);
    container.appendChild(this.renderer.domElement);

    const skyLoader = new THREE.TextureLoader();
    skyLoader.load(
      '/assets/kenney/skybox/skybox-day.jpg',
      (tex) => {
        if (this.disposed) {
          tex.dispose();
          return;
        }
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        this.skyTexture = tex;
        if (!this.ultraLight) {
          this.scene.background = tex;
          this.scene.fog = this.outerFog;
          this.requestRender();
        }
      },
      undefined,
      () => {},
    );

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 26;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.18;
    this.controls.minPolarAngle = 0.08;
    this.controls.target.set(...CAMERA_PRESETS.overview.target);
    this.controls.addEventListener('change', this.onControlsChange);

    // Ánh sáng nhiệt đới tươi sáng
    const hemi = new THREE.HemisphereLight('#fffdf5', '#7ec8e3', 1.5);
    this.scene.add(hemi);

    this.dirLight = new THREE.DirectionalLight('#fff2d2', 1.4);
    this.dirLight.position.set(9, 17, 11);
    this.dirLight.castShadow = !initialUltraLight;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 48;
    const d = 11.2;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0005;
    this.scene.add(this.dirLight);

    const fillLight = new THREE.DirectionalLight('#bae6fd', 0.45);
    fillLight.position.set(-10, 8, -9);
    this.scene.add(fillLight);

    // Geometry dùng chung
    this.fallbackHouseGeo = new THREE.BoxGeometry(0.68, 0.58, 0.68);
    this.fallbackHotelGeo = new THREE.BoxGeometry(0.88, 1.38, 0.82);
    this.fallbackHouseMat = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.55 });
    this.fallbackHotelMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 });
    this.ownerLotPadGeo = new THREE.PlaneGeometry(TILE_W - 0.16, 1.24);
    this.ownerLotPadGeo.rotateX(-Math.PI / 2);
    this.ownerFrameHGeo = new THREE.BoxGeometry(TILE_W - 0.08, 0.044, 0.085);
    this.ownerFrameVGeo = new THREE.BoxGeometry(0.085, 0.044, TILE_D - 0.08);
    this.plinthGeo = new THREE.BoxGeometry(0.98, 0.08, 0.98);
    this.hotelPlinthGeo = new THREE.BoxGeometry(1.12, 0.11, 1.12);
    this.goldTrimMat = new THREE.MeshStandardMaterial({
      color: '#facc15',
      emissive: '#d97706',
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.35,
    });

    this.mortgageMat = new THREE.MeshBasicMaterial({
      color: '#475569',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.tokenRingGeo = new THREE.RingGeometry(0.29, 0.42, 24);
    this.tokenRingGeo.rotateX(-Math.PI / 2);
    this.rippleGeo = new THREE.RingGeometry(0.32, 0.52, 32);
    this.rippleGeo.rotateX(-Math.PI / 2);
    this.festivalRingGeo = new THREE.RingGeometry(0.58, 0.74, 32);
    this.festivalRingGeo.rotateX(-Math.PI / 2);
    this.festivalRingMat = new THREE.MeshBasicMaterial({
      color: '#facc15',
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.targetMatFestival = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.targetMatAirport = new THREE.MeshBasicMaterial({
      color: '#0ea5e9',
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.targetMatDemolish = new THREE.MeshBasicMaterial({
      color: '#dc2626',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.targetMatBlackout = new THREE.MeshBasicMaterial({
      color: '#4f46e5',
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    });
    this.targetMatForcedGift = new THREE.MeshBasicMaterial({
      color: '#9333ea',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.targetMatForcedSell = new THREE.MeshBasicMaterial({
      color: '#ea580c',
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    });

    this.sharedGeos.push(
      this.fallbackHouseGeo,
      this.fallbackHotelGeo,
      this.ownerLotPadGeo,
      this.ownerFrameHGeo,
      this.ownerFrameVGeo,
      this.plinthGeo,
      this.hotelPlinthGeo,
      this.tokenRingGeo,
      this.rippleGeo,
      this.festivalRingGeo,
    );
    this.sharedMats.push(
      this.fallbackHouseMat,
      this.fallbackHotelMat,
      this.goldTrimMat,
      this.mortgageMat,
      this.festivalRingMat,
      this.targetMatFestival,
      this.targetMatAirport,
      this.targetMatDemolish,
      this.targetMatBlackout,
      this.targetMatForcedGift,
      this.targetMatForcedSell,
    );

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
      this.ripplePool.push({ mesh, mat, active: false, startTime: 0, durationMs: 560 });
    }

    this.buildOuterOcean();
    this.buildBoardBase();
    this.buildJailCageAndSirens();

    // Vòng chọn ô
    const selGeo = new THREE.PlaneGeometry(TILE_W + 0.1, TILE_D + 0.1);
    selGeo.rotateX(-Math.PI / 2);
    const selMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.selectRing = new THREE.Mesh(selGeo, selMat);
    this.selectRing.visible = false;
    this.selectRing.position.y = SURFACE_Y + 0.018;
    this.scene.add(this.selectRing);

    // Vòng sáng & mũi tên người đang tới lượt
    const actGeo = new THREE.RingGeometry(0.35, 0.5, 28);
    actGeo.rotateX(-Math.PI / 2);
    const actMat = new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    });
    this.activeRing = new THREE.Mesh(actGeo, actMat);
    this.activeRing.visible = false;
    this.activeRing.position.y = SURFACE_Y + 0.028;
    this.scene.add(this.activeRing);

    this.activeArrow = new THREE.Group();
    const arrowConeGeo = new THREE.ConeGeometry(0.16, 0.32, 4);
    arrowConeGeo.rotateX(Math.PI);
    const arrowMat = new THREE.MeshStandardMaterial({
      color: '#facc15',
      emissive: '#f59e0b',
      emissiveIntensity: 0.4,
      roughness: 0.3,
    });
    this.activeArrow.add(new THREE.Mesh(arrowConeGeo, arrowMat));
    this.activeArrow.visible = false;
    this.scene.add(this.activeArrow);
    this.sharedGeos.push(selGeo, actGeo, arrowConeGeo);
    this.sharedMats.push(selMat, actMat, arrowMat);

    this.outerWorldGroup.visible = !initialUltraLight;
    this.decorGroup.visible = !initialUltraLight;
    this.landmarkLayer.visible = !initialUltraLight;
    this.scene.add(this.outerWorldGroup);
    this.scene.add(this.decorGroup);
    this.scene.add(this.landmarkLayer);
    this.scene.add(this.buildingLayer);
    this.scene.add(this.tokenLayer);
    this.scene.add(this.rippleLayer);
    this.scene.add(this.targetLayer);
    this.scene.add(this.jailCageGroup);

    this.particles = new ParticleSystem();
    this.scene.add(this.particles.group);

    // 2 xúc xắc 3D cỡ lớn trong Khay Đấu Xúc Xắc (Dice Arena)
    const dieGeo = new THREE.BoxGeometry(0.78, 0.78, 0.78);
    const dieTex = this.textures.createDiceTextures();
    const dieMats = FACE_INDEX_TO_VALUE.map(
      (v) => new THREE.MeshStandardMaterial({ map: dieTex[v - 1], roughness: 0.32, metalness: 0.02 }),
    );
    this.sharedGeos.push(dieGeo);
    this.sharedMats.push(...dieMats);

    const die1 = new THREE.Mesh(dieGeo, dieMats);
    const die2 = new THREE.Mesh(dieGeo, dieMats);
    die1.castShadow = true;
    die2.castShadow = true;
    die1.position.set(-0.78, SURFACE_Y + 0.52, 2.25);
    die2.position.set(0.78, SURFACE_Y + 0.52, 2.25);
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
    this.startAmbientLoop();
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
      this.stopAmbientLoop();
    } else {
      this.startAmbientLoop();
      this.requestRender();
    }
  };

  private buildOuterOcean(): void {
    // Mặt đại dương xanh ngọc rộng bao quanh bàn cờ
    const oceanGeo = new THREE.CircleGeometry(58, 48);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanTex = this.textures.createOceanTexture();
    const oceanMat = new THREE.MeshStandardMaterial({
      map: oceanTex,
      roughness: 0.28,
      metalness: 0.08,
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.y = -0.58;
    ocean.receiveShadow = true;
    this.outerWorldGroup.add(ocean);

    // Vòng bọt biển trắng nhấp nhô quanh chân đảo đá bàn cờ
    const foamShape = createRoundedSlabShape(9.5, 9.5, 1.45);
    const foamHole = createRoundedSlabShape(8.35, 8.35, 1.05);
    foamShape.holes.push(foamHole);
    const foamGeo = new THREE.ShapeGeometry(foamShape);
    foamGeo.rotateX(Math.PI / 2);
    const foamMat = new THREE.MeshBasicMaterial({
      color: '#ecfeff',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.seaFoamMesh = new THREE.Mesh(foamGeo, foamMat);
    this.seaFoamMesh.position.y = -0.78;
    this.outerWorldGroup.add(this.seaFoamMesh);

    this.sharedGeos.push(oceanGeo, foamGeo);
    this.sharedMats.push(oceanMat, foamMat);

    // Mây trắng bông bềnh + khinh khí cầu rực rỡ
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
    const puffGeo = new THREE.SphereGeometry(0.62, 10, 8);
    this.sharedGeos.push(puffGeo);
    this.sharedMats.push(cloudMat);

    const cloudAngles = [0.2, 1.45, 2.6, 3.85, 5.1];
    cloudAngles.forEach((ang, i) => {
      const grp = new THREE.Group();
      const s = 0.85 + (i % 3) * 0.2;
      const p1 = new THREE.Mesh(puffGeo, cloudMat);
      const p2 = new THREE.Mesh(puffGeo, cloudMat);
      const p3 = new THREE.Mesh(puffGeo, cloudMat);
      p1.scale.set(1.2 * s, 0.65 * s, 0.9 * s);
      p2.position.set(0.65 * s, -0.06 * s, 0.08 * s);
      p2.scale.set(0.95 * s, 0.55 * s, 0.8 * s);
      p3.position.set(-0.62 * s, -0.08 * s, -0.05 * s);
      p3.scale.set(0.9 * s, 0.52 * s, 0.78 * s);
      grp.add(p1, p2, p3);
      const rad = 14.5 + (i % 2) * 3.2;
      const by = 4.6 + (i % 3) * 0.9;
      grp.position.set(Math.cos(ang) * rad, by, Math.sin(ang) * rad);
      this.outerWorldGroup.add(grp);
      this.floatingProps.push({
        obj: grp,
        baseY: by,
        baseAngle: ang,
        radius: rad,
        speed: 0.015 + (i % 2) * 0.008,
        bobAmp: 0.18,
        bobFreq: 0.6 + i * 0.12,
      });
    });

    // 2 khinh khí cầu nhiều màu (đặt xa khung để tạo chiều sâu, không chắn bàn cờ)
    const balloonDefs = [
      { ang: 0.85, rad: 16.2, y: 5.8, c1: '#fb7185', c2: '#fde047' },
      { ang: 3.95, rad: 17.0, y: 6.4, c1: '#34d399', c2: '#a78bfa' },
    ];
    const bGeo = new THREE.SphereGeometry(0.75, 12, 10);
    const basketGeo = new THREE.BoxGeometry(0.28, 0.24, 0.28);
    const basketMat = new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.85 });
    const ropeGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.55, 6);
    this.sharedGeos.push(bGeo, basketGeo, ropeGeo);
    this.sharedMats.push(basketMat);

    for (const def of balloonDefs) {
      const grp = new THREE.Group();
      const bMat = new THREE.MeshStandardMaterial({ color: def.c1, roughness: 0.5 });
      const stripeMat = new THREE.MeshStandardMaterial({ color: def.c2, roughness: 0.5 });
      this.sharedMats.push(bMat, stripeMat);
      const hull = new THREE.Mesh(bGeo, bMat);
      hull.scale.set(1, 1.15, 1);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.09, 6, 16), stripeMat);
      band.rotation.x = Math.PI / 2;
      const basket = new THREE.Mesh(basketGeo, basketMat);
      basket.position.y = -1.25;
      const rope = new THREE.Mesh(ropeGeo, basketMat);
      rope.position.y = -0.95;
      grp.add(hull, band, basket, rope);
      grp.position.set(Math.cos(def.ang) * def.rad, def.y, Math.sin(def.ang) * def.rad);
      this.outerWorldGroup.add(grp);
      this.floatingProps.push({
        obj: grp,
        baseY: def.y,
        baseAngle: def.ang,
        radius: def.rad,
        speed: -0.022,
        bobAmp: 0.34,
        bobFreq: 0.85,
      });
    }
  }

  private buildOuterIslands(): void {
    // 7 cụm đảo nhiệt đới rực rỡ quanh bàn cờ
    const sandMat = new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.88 });
    const turfMat = new THREE.MeshStandardMaterial({ color: '#4ade80', roughness: 0.85 });
    const islandGeo = new THREE.CylinderGeometry(1.0, 1.35, 0.5, 12);
    const turfGeo = new THREE.CylinderGeometry(0.84, 0.96, 0.22, 12);
    this.sharedGeos.push(islandGeo, turfGeo);
    this.sharedMats.push(sandMat, turfMat);

    const islands = [
      { x: -12.8, z: 9.2, s: 1.7, kind: 'tropical' },
      { x: 12.8, z: 9.4, s: 1.55, kind: 'camp' },
      { x: -13.6, z: -2.0, s: 1.85, kind: 'lighthouse' },
      { x: 13.4, z: -1.8, s: 1.65, kind: 'tropical' },
      { x: -11.6, z: -11.8, s: 1.5, kind: 'palm' },
      { x: 11.6, z: -11.6, s: 1.8, kind: 'autumn' },
      { x: 0.4, z: -13.2, s: 1.45, kind: 'pond' },
    ];

    const palmsTall: Array<{ x: number; y: number; z: number; rotY?: number; scale?: number }> = [];
    const palmsBend: Array<{ x: number; y: number; z: number; rotY?: number; scale?: number }> = [];
    const rocks: Array<{ x: number; y: number; z: number; rotY?: number; scale?: number }> = [];
    const lilies: Array<{ x: number; y: number; z: number; rotY?: number; scale?: number }> = [];
    const flowersY: Array<{ x: number; y: number; z: number; rotY?: number; scale?: number }> = [];
    const flowersR: Array<{ x: number; y: number; z: number; rotY?: number; scale?: number }> = [];

    for (const isl of islands) {
      const base = new THREE.Mesh(islandGeo, sandMat);
      base.scale.set(isl.s, 1, isl.s * 0.88);
      base.position.set(isl.x, -0.45, isl.z);
      base.receiveShadow = true;
      this.outerWorldGroup.add(base);

      const grass = new THREE.Mesh(turfGeo, turfMat);
      grass.scale.set(isl.s, 1, isl.s * 0.88);
      grass.position.set(isl.x, -0.14, isl.z);
      grass.receiveShadow = true;
      this.outerWorldGroup.add(grass);

      const yTop = -0.04;
      palmsTall.push({ x: isl.x - 0.35 * isl.s, y: yTop, z: isl.z - 0.1, rotY: isl.x, scale: 1.15 });
      palmsBend.push({ x: isl.x + 0.38 * isl.s, y: yTop, z: isl.z + 0.15, rotY: isl.z, scale: 1.05 });
      rocks.push({ x: isl.x + 0.6 * isl.s, y: -0.35, z: isl.z - 0.55 * isl.s, rotY: isl.x + isl.z, scale: 0.9 });
      lilies.push({ x: isl.x - 1.3 * isl.s, y: -0.55, z: isl.z + 0.9, rotY: isl.x, scale: 1.1 });
      flowersY.push({ x: isl.x - 0.1, y: yTop, z: isl.z + 0.45 * isl.s, rotY: 0.5, scale: 1.2 });
      flowersR.push({ x: isl.x + 0.28, y: yTop, z: isl.z - 0.35 * isl.s, rotY: 1.2, scale: 1.2 });

      if (isl.kind === 'camp') {
        this.place(this.outerWorldGroup, 'tent', isl.x, yTop, isl.z + 0.08, 0.4, 1.1);
        this.place(this.outerWorldGroup, 'campfire', isl.x - 0.42, yTop, isl.z + 0.48, 0, 1.1);
      } else if (isl.kind === 'lighthouse') {
        this.place(this.outerWorldGroup, 'windmill', isl.x - 0.15, yTop, isl.z - 0.2, 0.7, 1.35);
      } else if (isl.kind === 'autumn') {
        this.place(this.outerWorldGroup, 'treeFall', isl.x - 0.1, yTop, isl.z - 0.1, 0.8, 1.35);
      } else if (isl.kind === 'tropical') {
        this.place(this.outerWorldGroup, 'canoe', isl.x + 1.15 * isl.s, -0.52, isl.z + 0.65, 0.6, 1.15);
      }
    }

    this.placeInstanced(this.outerWorldGroup, 'treePalmTall', palmsTall);
    this.placeInstanced(this.outerWorldGroup, 'treePalmBend', palmsBend);
    this.placeInstanced(this.outerWorldGroup, 'rockLarge', rocks);
    this.placeInstanced(this.outerWorldGroup, 'lilyLarge', lilies);
    this.placeInstanced(this.outerWorldGroup, 'flowerYellow', flowersY);
    this.placeInstanced(this.outerWorldGroup, 'flowerRed', flowersR);
  }

  private buildJailCageAndSirens(): void {
    const l = this.tileLayouts[JAIL_INDEX];
    this.jailCageGroup.position.set(l.x, SURFACE_Y, l.z);
    const barMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.55, roughness: 0.4 });
    const barGeo = new THREE.CylinderGeometry(0.044, 0.044, 1.42, 6);
    const topGeo = new THREE.BoxGeometry(1.44, 0.095, 1.44);
    this.sharedMats.push(barMat);
    this.sharedGeos.push(barGeo, topGeo);

    const roof = new THREE.Mesh(topGeo, barMat);
    roof.position.y = 1.38;
    this.jailCageGroup.add(roof);

    const offsets = [-0.62, -0.31, 0, 0.31, 0.62];
    for (const o of offsets) {
      const b1 = new THREE.Mesh(barGeo, barMat);
      b1.position.set(o, 0.7, 0.65);
      const b2 = new THREE.Mesh(barGeo, barMat);
      b2.position.set(o, 0.7, -0.65);
      const b3 = new THREE.Mesh(barGeo, barMat);
      b3.position.set(0.65, 0.7, o);
      const b4 = new THREE.Mesh(barGeo, barMat);
      b4.position.set(-0.65, 0.7, o);
      this.jailCageGroup.add(b1, b2, b3, b4);
    }

    const sirenGeo = new THREE.SphereGeometry(0.15, 10, 8);
    this.jailSirenRed = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 0.2,
    });
    this.jailSirenBlue = new THREE.MeshStandardMaterial({
      color: '#3b82f6',
      emissive: '#3b82f6',
      emissiveIntensity: 0.2,
    });
    const sRed = new THREE.Mesh(sirenGeo, this.jailSirenRed);
    sRed.position.set(-0.34, 1.52, 0);
    const sBlue = new THREE.Mesh(sirenGeo, this.jailSirenBlue);
    sBlue.position.set(0.34, 1.52, 0);
    this.jailCageGroup.add(sRed, sBlue);
    this.sharedGeos.push(sirenGeo);
    this.sharedMats.push(this.jailSirenRed, this.jailSirenBlue);

    this.jailCageGroup.visible = false;
  }

  private buildBoardBase(): void {
    // 1) Tầng đá đảo tự nhiên (Layered Island Stone Cliff)
    const cliffShape = createRoundedSlabShape(8.46, 8.46, 1.15);
    const cliffGeo = new THREE.ExtrudeGeometry(cliffShape, {
      depth: 0.62,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.14,
      bevelSegments: 2,
    });
    cliffGeo.rotateX(Math.PI / 2);
    const cliffMat = new THREE.MeshStandardMaterial({ color: '#9c8f7e', roughness: 0.9, metalness: 0.02 });
    const cliffMesh = new THREE.Mesh(cliffGeo, cliffMat);
    cliffMesh.position.y = -0.52;
    cliffMesh.receiveShadow = true;
    this.scene.add(cliffMesh);

    // 2) Hộp gỗ gụ cao cấp bo cạnh (Carved Mahogany Box Base)
    const woodShape = createRoundedSlabShape(7.92, 7.92, 0.96);
    const woodGeo = new THREE.ExtrudeGeometry(woodShape, {
      depth: 0.56,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.09,
      bevelSegments: 2,
    });
    woodGeo.rotateX(Math.PI / 2);
    const woodMat = new THREE.MeshStandardMaterial({ color: '#7c431f', roughness: 0.68, metalness: 0.05 });
    const woodMesh = new THREE.Mesh(woodGeo, woodMat);
    woodMesh.position.y = -0.02;
    woodMesh.receiveShadow = true;
    woodMesh.castShadow = true;
    this.scene.add(woodMesh);

    // 3) Viền vỉa hè lát đá sáng sạch chạy dọc 4 cạnh & rãnh gỗ tối giữa các ô
    const curbShape = createRoundedSlabShape(7.72, 7.72, 0.72);
    const curbGeo = new THREE.ExtrudeGeometry(curbShape, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 });
    curbGeo.rotateX(Math.PI / 2);
    const curbMat = new THREE.MeshStandardMaterial({ color: '#ebe3d5', roughness: 0.82 });
    const curbMesh = new THREE.Mesh(curbGeo, curbMat);
    curbMesh.position.y = 0.02;
    curbMesh.receiveShadow = true;
    this.scene.add(curbMesh);

    const grooveGeo = new THREE.PlaneGeometry(15.22, 15.22);
    grooveGeo.rotateX(-Math.PI / 2);
    const grooveMat = new THREE.MeshStandardMaterial({ color: '#4a2c17', roughness: 0.9 });
    const grooveMesh = new THREE.Mesh(grooveGeo, grooveMat);
    grooveMesh.position.y = 0.028;
    grooveMesh.receiveShadow = true;
    this.scene.add(grooveMesh);

    // 4) Sân công viên trung tâm thu gọn khít lòng 9.66 × 9.66 (hết khoảng trống chết)
    const centerGeo = new THREE.PlaneGeometry(9.66, 9.66);
    centerGeo.rotateX(-Math.PI / 2);
    const centerTex = this.textures.createCenterTexture(this.ultraLight ? 2 : 4);
    const centerMat = new THREE.MeshStandardMaterial({ map: centerTex, roughness: 0.85 });
    const centerMesh = new THREE.Mesh(centerGeo, centerMat);
    centerMesh.position.y = SURFACE_Y - 0.035;
    centerMesh.receiveShadow = true;
    this.scene.add(centerMesh);

    // 5) Khay Đấu Xúc Xắc đúc nổi cỡ lớn (Sculpted Dice Arena) ở trung tâm phía trước
    const arenaGroup = new THREE.Group();
    arenaGroup.position.set(0, SURFACE_Y - 0.01, 2.25);
    const trayGeo = new THREE.BoxGeometry(3.48, 0.16, 2.16);
    const trayMat = new THREE.MeshStandardMaterial({ color: '#784421', roughness: 0.62 });
    const trayBase = new THREE.Mesh(trayGeo, trayMat);
    trayBase.receiveShadow = true;
    trayBase.castShadow = true;
    arenaGroup.add(trayBase);

    const feltGeo = new THREE.PlaneGeometry(3.04, 1.72);
    feltGeo.rotateX(-Math.PI / 2);
    const feltMat = new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.92 });
    const felt = new THREE.Mesh(feltGeo, feltMat);
    felt.position.y = 0.084;
    felt.receiveShadow = true;
    arenaGroup.add(felt);

    // 4 thành gỗ/đá bo quanh khay xúc xắc
    const rimHGeo = new THREE.BoxGeometry(3.48, 0.28, 0.22);
    const rimVGeo = new THREE.BoxGeometry(0.22, 0.28, 1.72);
    const rimTop = new THREE.Mesh(rimHGeo, trayMat);
    rimTop.position.set(0, 0.18, -0.97);
    rimTop.castShadow = true;
    const rimBot = new THREE.Mesh(rimHGeo, trayMat);
    rimBot.position.set(0, 0.18, 0.97);
    rimBot.castShadow = true;
    const rimL = new THREE.Mesh(rimVGeo, trayMat);
    rimL.position.set(-1.63, 0.18, 0);
    rimL.castShadow = true;
    const rimR = new THREE.Mesh(rimVGeo, trayMat);
    rimR.position.set(1.63, 0.18, 0);
    rimR.castShadow = true;
    arenaGroup.add(rimTop, rimBot, rimL, rimR);
    this.scene.add(arenaGroup);

    // 6) 2 chồng thẻ 3D Cơ Hội & Khí Vận cỡ lớn rõ mặt thẻ
    const deckGeo = new THREE.BoxGeometry(1.96, 0.34, 1.28);
    const deckTopGeo = new THREE.PlaneGeometry(1.9, 1.22);
    deckTopGeo.rotateX(-Math.PI / 2);
    const chanceDeckMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.48 });
    const chestDeckMat = new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.48 });
    const chanceTopTex = this.textures.createDeckTopTexture('chance');
    const chestTopTex = this.textures.createDeckTopTexture('chest');
    const chanceTopMat = new THREE.MeshStandardMaterial({ map: chanceTopTex, roughness: 0.45 });
    const chestTopMat = new THREE.MeshStandardMaterial({ map: chestTopTex, roughness: 0.45 });

    const chanceGroup = new THREE.Group();
    chanceGroup.position.set(-2.95, SURFACE_Y + 0.14, 2.15);
    chanceGroup.rotation.y = 0.22;
    const chanceDeck = new THREE.Mesh(deckGeo, chanceDeckMat);
    chanceDeck.castShadow = true;
    chanceDeck.receiveShadow = true;
    const chanceTop = new THREE.Mesh(deckTopGeo, chanceTopMat);
    chanceTop.position.y = 0.172;
    chanceGroup.add(chanceDeck, chanceTop);
    this.scene.add(chanceGroup);

    const chestGroup = new THREE.Group();
    chestGroup.position.set(2.95, SURFACE_Y + 0.14, -2.15);
    chestGroup.rotation.y = -0.22;
    const chestDeck = new THREE.Mesh(deckGeo, chestDeckMat);
    chestDeck.castShadow = true;
    chestDeck.receiveShadow = true;
    const chestTop = new THREE.Mesh(deckTopGeo, chestTopMat);
    chestTop.position.y = 0.172;
    chestGroup.add(chestDeck, chestTop);
    this.scene.add(chestGroup);

    // 7) 32 khối gạch đúc nổi bo cạnh (Chunky Beveled Tile Blocks) có rãnh tách ô rõ rệt
    const regShape = createRoundedSlabShape((TILE_W - 0.06) / 2, (TILE_D - 0.06) / 2, 0.08);
    const regularGeo = new THREE.ExtrudeGeometry(regShape, {
      depth: TILE_H - 0.06,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    regularGeo.rotateX(Math.PI / 2);
    regularGeo.translate(0, (TILE_H - 0.06) / 2, 0);

    const corShape = createRoundedSlabShape((CORNER - 0.06) / 2, (CORNER - 0.06) / 2, 0.12);
    const cornerGeo = new THREE.ExtrudeGeometry(corShape, {
      depth: TILE_H - 0.06,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    cornerGeo.rotateX(Math.PI / 2);
    cornerGeo.translate(0, (TILE_H - 0.06) / 2, 0);

    const regularSideMat = new THREE.MeshStandardMaterial({ color: '#ece0c8', roughness: 0.68 });
    const regularTopPlaneGeo = new THREE.PlaneGeometry(TILE_W - 0.09, TILE_D - 0.09);
    regularTopPlaneGeo.rotateX(-Math.PI / 2);
    const cornerTopPlaneGeo = new THREE.PlaneGeometry(CORNER - 0.09, CORNER - 0.09);
    cornerTopPlaneGeo.rotateX(-Math.PI / 2);
    const mortgageRegularGeo = new THREE.PlaneGeometry(TILE_W - 0.1, TILE_D - 0.1);
    mortgageRegularGeo.rotateX(-Math.PI / 2);
    const targetCornerGeo = new THREE.PlaneGeometry(CORNER - 0.1, CORNER - 0.1);
    targetCornerGeo.rotateX(-Math.PI / 2);
    const groupMoldingGeo = new THREE.BoxGeometry(TILE_W - 0.14, 0.055, 0.34);

    this.sharedGeos.push(
      cliffGeo,
      woodGeo,
      curbGeo,
      grooveGeo,
      centerGeo,
      trayGeo,
      feltGeo,
      rimHGeo,
      rimVGeo,
      deckGeo,
      deckTopGeo,
      regularGeo,
      cornerGeo,
      regularTopPlaneGeo,
      cornerTopPlaneGeo,
      mortgageRegularGeo,
      targetCornerGeo,
      groupMoldingGeo,
    );
    this.sharedMats.push(
      cliffMat,
      woodMat,
      curbMat,
      grooveMat,
      centerMat,
      trayMat,
      feltMat,
      chanceDeckMat,
      chestDeckMat,
      chanceTopMat,
      chestTopMat,
      regularSideMat,
    );

    const groupMatCache = new Map<string, THREE.MeshStandardMaterial>();

    for (let i = 0; i < BOARD_SIZE; i++) {
      const layout = computeTileLayout(i);
      this.tileLayouts.push(layout);

      const tileGroup = new THREE.Group();
      tileGroup.position.set(layout.x, 0, layout.z);
      tileGroup.rotation.y = layout.rotY;

      const body = new THREE.Mesh(layout.isCorner ? cornerGeo : regularGeo, regularSideMat);
      body.receiveShadow = true;
      body.castShadow = true;
      body.userData.cellIndex = i;
      tileGroup.add(body);
      this.tilePickMeshes.push(body);

      const topTex = this.textures.createTileTexture(BOARD[i], this.ultraLight ? 2 : this.maxAniso);
      const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.66, metalness: 0.01 });
      this.sharedMats.push(topMat);

      const topMesh = new THREE.Mesh(layout.isCorner ? cornerTopPlaneGeo : regularTopPlaneGeo, topMat);
      topMesh.position.y = SURFACE_Y + 0.002;
      topMesh.receiveShadow = true;
      topMesh.userData.cellIndex = i;
      tileGroup.add(topMesh);
      this.tilePickMeshes.push(topMesh);

      // Gờ nổi 3D dải màu nhóm tỉnh thành (chỉ cho ô đất property)
      const cell = BOARD[i];
      if (cell.type === 'property' && cell.group) {
        let gm = groupMatCache.get(cell.group);
        if (!gm) {
          gm = new THREE.MeshStandardMaterial({
            color: GROUP_COLORS[cell.group],
            roughness: 0.42,
            metalness: 0.04,
          });
          groupMatCache.set(cell.group, gm);
          this.sharedMats.push(gm);
        }
        const mold = new THREE.Mesh(groupMoldingGeo, gm);
        mold.position.set(0, SURFACE_Y + 0.025, -TILE_D / 2 + 0.22);
        mold.castShadow = true;
        mold.receiveShadow = true;
        tileGroup.add(mold);
      }

      // Lớp highlight chọn ô (Lễ Hội / Sân Bay / Phá nhà / Cúp điện / Tặng / Bán)
      const tMesh = new THREE.Mesh(layout.isCorner ? targetCornerGeo : mortgageRegularGeo, this.targetMatAirport);
      tMesh.position.y = SURFACE_Y + 0.032;
      tMesh.visible = false;
      tileGroup.add(tMesh);
      this.targetHighlights.set(i, tMesh);

      if (isOwnable(i)) {
        // Đế sân & khung viền sáng rõ theo màu chủ sở hữu (thay thế hoàn toàn cắm cờ)
        const padGroup = new THREE.Group();
        const frameMat = new THREE.MeshBasicMaterial({ color: '#94a3b8' });
        const padMat = new THREE.MeshBasicMaterial({
          color: '#94a3b8',
          transparent: true,
          opacity: 0.3,
          depthWrite: false,
        });
        this.sharedMats.push(frameMat, padMat);

        const lotPad = new THREE.Mesh(this.ownerLotPadGeo, padMat);
        lotPad.position.set(0, SURFACE_Y + 0.008, LOT_Z);

        const topBar = new THREE.Mesh(this.ownerFrameHGeo, frameMat);
        topBar.position.set(0, SURFACE_Y + 0.022, -TILE_D / 2 + 0.05);
        const botBar = new THREE.Mesh(this.ownerFrameHGeo, frameMat);
        botBar.position.set(0, SURFACE_Y + 0.022, TILE_D / 2 - 0.05);
        const leftBar = new THREE.Mesh(this.ownerFrameVGeo, frameMat);
        leftBar.position.set(-TILE_W / 2 + 0.05, SURFACE_Y + 0.022, 0);
        const rightBar = new THREE.Mesh(this.ownerFrameVGeo, frameMat);
        rightBar.position.set(TILE_W / 2 - 0.05, SURFACE_Y + 0.022, 0);

        padGroup.add(lotPad, topBar, botBar, leftBar, rightBar);
        padGroup.visible = false;
        tileGroup.add(padGroup);
        this.ownerPads.set(i, { group: padGroup, mat: frameMat, padMat });

        const festRing = new THREE.Mesh(this.festivalRingGeo, this.festivalRingMat);
        festRing.position.set(0, SURFACE_Y + 0.036, LOT_Z);
        festRing.visible = false;
        tileGroup.add(festRing);
        this.festivalRings.set(i, festRing);

        const mortMesh = new THREE.Mesh(mortgageRegularGeo, this.mortgageMat);
        mortMesh.position.y = SURFACE_Y + 0.015;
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
              ? 0.76
              : key === 'house1' || key === 'house2' || key === 'house3' || key === 'house4'
                ? 1.18
                : key === 'hotel' || key === 'hotelLuxury' || key === 'hotelAlt'
                  ? 1.85
                  : isRoad
                    ? 1.12
                    : key === 'streetLight'
                      ? 0.78
                      : key === 'fountain'
                        ? 2.25
                        : key === 'landmarkA'
                          ? 1.65
                          : key === 'landmarkB'
                            ? 1.25
                            : key === 'parasolA' || key === 'parasolB'
                              ? 0.48
                              : key === 'awningWide'
                                ? 0.82
                                : key === 'windmill'
                                  ? 1.05
                                  : key === 'airportBldg' || key === 'jailBldg'
                                    ? 0.68
                                    : key === 'container'
                                      ? 0.46
                                      : key === 'treeOak' || key === 'treePine' || key === 'treeFall'
                                        ? 0.88
                                        : key === 'treePalmTall'
                                          ? 1.08
                                          : key === 'treePalmBend' || key === 'treePalmShort'
                                            ? 0.82
                                            : key === 'bridge'
                                              ? 1.08
                                              : key === 'tent'
                                                ? 0.6
                                                : key === 'canoe'
                                                  ? 0.66
                                                  : key === 'campfire'
                                                    ? 0.34
                                                    : key === 'sign'
                                                      ? 0.42
                                                      : key === 'rockLarge'
                                                        ? 0.78
                                                        : key === 'lilyLarge'
                                                          ? 0.56
                                                          : key === 'mushroom'
                                                            ? 0.28
                                                            : key === 'bush'
                                                              ? 0.36
                                                              : key === 'flowerYellow' || key === 'flowerRed' || key === 'flowerPurple'
                                                                ? 0.26
                                                                : key === 'rock'
                                                                  ? 0.32
                                                                  : key === 'charA' || key === 'charB' || key === 'charC'
                                                                    ? 0.46
                                                                    : 0.55;
          this.prototypes.set(key, normalizePrototype(gltf.scene, targetSize, { flattenY: isRoad }));
        } catch (err) {
          console.warn('[BoardScene] Model load skipped:', key, err);
        }
      }),
    );

    if (this.disposed) return;
    this.assetsReady = true;
    this.buildCenterDecor();
    this.buildSpecialLandmarks();
    this.buildOuterIslands();
    this.rebuildAllTokenMeshes();
    this.buildingGroups.clear();
    this.buildingLayer.clear();
    if (this.lastState) this.syncState(this.lastState);
    if (!this.ultraLight) this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  private refreshTileTextures(): void {
    const anisotropy = this.ultraLight ? 2 : this.maxAniso;
    for (let i = 0; i < BOARD_SIZE; i++) {
      const topMesh = this.tilePickMeshes[i * 2 + 1];
      if (!topMesh) continue;
      const mat = topMesh.material as THREE.MeshStandardMaterial;
      mat.map = this.textures.createTileTexture(BOARD[i], anisotropy, true);
      mat.needsUpdate = true;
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

  private placeInstanced(
    parent: THREE.Group,
    key: ModelKey,
    items: Array<{ x: number; y: number; z: number; rotY?: number; scale?: number }>,
  ): void {
    if (items.length === 0) return;
    const proto = this.prototypes.get(key);
    if (!proto) return;
    if (items.length === 1) {
      const it = items[0];
      this.place(parent, key, it.x, it.y, it.z, it.rotY ?? 0, it.scale ?? 1);
      return;
    }
    proto.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    proto.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshes.push(obj as THREE.Mesh);
    });

    const instanceMat = new THREE.Matrix4();
    const finalMat = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const yAxis = new THREE.Vector3(0, 1, 0);

    for (const m of meshes) {
      const im = new THREE.InstancedMesh(m.geometry, m.material, items.length);
      im.castShadow = m.castShadow;
      im.receiveShadow = m.receiveShadow;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        pos.set(it.x, it.y, it.z);
        quat.setFromAxisAngle(yAxis, it.rotY ?? 0);
        const s = it.scale ?? 1;
        scl.set(s, s, s);
        instanceMat.compose(pos, quat, scl);
        finalMat.multiplyMatrices(instanceMat, m.matrixWorld);
        im.setMatrixAt(i, finalMat);
      }
      im.instanceMatrix.needsUpdate = true;
      parent.add(im);
    }
  }

  private buildCenterDecor(): void {
    this.decorGroup.clear();
    const y = SURFACE_Y - 0.032;

    const R = 4.25;
    const roadY = y + 0.002;
    const bendItems = [
      { x: R, y: roadY, z: R, rotY: 0 },
      { x: -R, y: roadY, z: R, rotY: -Math.PI / 2 },
      { x: -R, y: roadY, z: -R, rotY: Math.PI },
      { x: R, y: roadY, z: -R, rotY: Math.PI / 2 },
    ];
    this.placeInstanced(this.decorGroup, 'roadBend', bendItems);
    this.placeInstanced(
      this.decorGroup,
      'streetLight',
      bendItems.map((c) => ({ x: c.x * 0.84, y, z: c.z * 0.84, rotY: c.rotY + Math.PI / 4 })),
    );

    const straightItems: Array<{ x: number; y: number; z: number; rotY?: number }> = [];
    const crossItems: Array<{ x: number; y: number; z: number; rotY?: number }> = [];
    for (let k = -3; k <= 3; k++) {
      const target = k === 0 ? crossItems : straightItems;
      target.push({ x: k * 1.1, y: roadY, z: R, rotY: 0 });
      target.push({ x: k * 1.1, y: roadY, z: -R, rotY: 0 });
      target.push({ x: -R, y: roadY, z: k * 1.1, rotY: Math.PI / 2 });
      target.push({ x: R, y: roadY, z: k * 1.1, rotY: Math.PI / 2 });
    }
    this.placeInstanced(this.decorGroup, 'roadStraight', straightItems);
    this.placeInstanced(this.decorGroup, 'roadCrossing', crossItems);

    // Quảng trường đá bát giác nâng tầng cho Đài Phun Nước trung tâm
    const plazaGeo = new THREE.CylinderGeometry(2.05, 2.22, 0.14, 8);
    const plazaMat = new THREE.MeshStandardMaterial({ color: '#f3ead8', roughness: 0.78 });
    const plaza = new THREE.Mesh(plazaGeo, plazaMat);
    plaza.position.set(0, y + 0.06, -0.55);
    plaza.receiveShadow = true;
    this.decorGroup.add(plaza);
    this.sharedGeos.push(plazaGeo);
    this.sharedMats.push(plazaMat);

    this.place(this.decorGroup, 'fountain', 0, y + 0.13, -0.55, 0, 1.0);
    this.place(this.decorGroup, 'parasolA', 1.88, y, 0.55, 0.35, 1.15);
    this.place(this.decorGroup, 'parasolB', -1.88, y, 0.55, -0.45, 1.1);

    // Hồ nước nhỏ + cầu gỗ gọn gàng góc trên-trái lòng công viên
    const pondGeo = new THREE.CircleGeometry(1.12, 28);
    pondGeo.rotateX(-Math.PI / 2);
    const pondMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.22, metalness: 0.1 });
    const pond = new THREE.Mesh(pondGeo, pondMat);
    pond.position.set(-2.65, y + 0.015, -1.65);
    this.decorGroup.add(pond);
    this.sharedGeos.push(pondGeo);
    this.sharedMats.push(pondMat);
    this.place(this.decorGroup, 'bridge', -2.65, y + 0.015, -1.65, 0.55, 1.05);
    this.place(this.decorGroup, 'lilyLarge', -3.15, y + 0.022, -1.25, 0.4, 0.85);
    this.place(this.decorGroup, 'treePalmShort', -3.35, y, -2.45, 0.4, 1.15);

    // 2 toà nhà biểu tượng + cụm cây rậm rạp vừa mắt
    this.place(this.decorGroup, 'landmarkA', -2.95, y, -3.15, Math.PI / 4, 1.0);
    this.place(this.decorGroup, 'landmarkB', 2.95, y, 2.75, -Math.PI / 4, 1.05);

    this.placeInstanced(this.decorGroup, 'treeOak', [
      { x: 2.95, y, z: 0.15, rotY: 0.3, scale: 1.15 },
      { x: -1.15, y, z: -3.25, rotY: 2.1, scale: 1.15 },
      { x: -3.32, y, z: 0.82, rotY: 1.5, scale: 1.15 },
      { x: 1.45, y, z: -3.25, rotY: 0.6, scale: 1.1 },
    ]);
    this.placeInstanced(this.decorGroup, 'treePine', [
      { x: 2.15, y, z: -3.35, rotY: 1.1, scale: 1.12 },
      { x: 3.35, y, z: 1.35, rotY: 0.7, scale: 1.12 },
      { x: -3.45, y, z: -0.35, rotY: 2.0, scale: 1.05 },
    ]);
    this.place(this.decorGroup, 'treeFall', 3.45, y, -0.75, 0.9, 1.05);
    this.placeInstanced(this.decorGroup, 'bush', [
      { x: 1.82, y, z: -0.15, rotY: 0.4, scale: 1.15 },
      { x: -1.82, y, z: -0.15, rotY: 1.2, scale: 1.15 },
      { x: 1.05, y, z: -2.25, rotY: 2.2, scale: 1.15 },
      { x: -1.15, y, z: -2.18, rotY: 0.9, scale: 1.15 },
    ]);
    this.placeInstanced(this.decorGroup, 'flowerYellow', [
      { x: -3.1, y, z: -1.9, rotY: 0.2, scale: 1.2 },
      { x: -1.45, y, z: 0.95, rotY: 0.8, scale: 1.2 },
    ]);
    this.placeInstanced(this.decorGroup, 'flowerRed', [
      { x: -1.65, y, z: -0.65, rotY: 1.2, scale: 1.2 },
      { x: 1.25, y, z: -2.75, rotY: 1.6, scale: 1.2 },
    ]);
    this.placeInstanced(this.decorGroup, 'flowerPurple', [
      { x: 2.15, y, z: 0.12, rotY: 0.3, scale: 1.2 },
      { x: 2.48, y, z: 0.72, rotY: 2.0, scale: 1.2 },
    ]);
    this.place(this.decorGroup, 'mushroom', 2.82, y, -0.45, 0.6, 1.2);
    this.place(this.decorGroup, 'charA', 1.48, y, -0.58, -Math.PI / 3, 1.2);
    this.place(this.decorGroup, 'charB', -1.48, y, -0.56, Math.PI / 3, 1.2);
  }

  private buildSpecialLandmarks(): void {
    this.landmarkLayer.clear();
    this.runwayLights.length = 0;
    const grassY = 0.02;

    const placeOnEdge = (cellIdx: number, key: ModelKey, lx: number, lz: number, rotY = 0, scale = 1) => {
      const l = this.tileLayouts[cellIdx];
      const cos = Math.cos(l.rotY);
      const sin = Math.sin(l.rotY);
      this.place(
        this.landmarkLayer,
        key,
        l.x + lx * cos + lz * sin,
        grassY,
        l.z - lx * sin + lz * cos,
        l.rotY + rotY,
        scale,
      );
    };

    // Ô 0 — BẮT ĐẦU: nhân vật vẫy chào + biển hiệu cỡ lớn
    placeOnEdge(START_INDEX, 'charA', 1.65, 1.65, -Math.PI * 0.75, 1.38);
    placeOnEdge(START_INDEX, 'sign', 1.85, 0.9, -Math.PI / 4, 1.32);
    placeOnEdge(START_INDEX, 'flowerRed', 1.78, 1.28, 0.4, 1.32);

    // Ô 8 — NHÀ TÙ: trạm gác lớn
    placeOnEdge(JAIL_INDEX, 'jailBldg', -1.68, 1.68, Math.PI * 0.75, 1.38);

    // Ô 16 — LỄ HỘI: mái che rực rỡ + dù + nhân vật ăn mừng
    placeOnEdge(FESTIVAL_INDEX, 'awningWide', -1.62, -1.62, Math.PI * 0.25, 1.34);
    placeOnEdge(FESTIVAL_INDEX, 'parasolA', -0.82, -1.85, 0.5, 1.28);
    placeOnEdge(FESTIVAL_INDEX, 'parasolB', -1.85, -0.78, -0.4, 1.28);
    placeOnEdge(FESTIVAL_INDEX, 'charC', -1.18, -1.48, Math.PI / 4, 1.35);

    // Ô 24 — SÂN BAY: nhà ga lớn + container + đèn đường băng chạy sáng
    placeOnEdge(AIRPORT_INDEX, 'airportBldg', 1.68, -1.68, -Math.PI * 0.25, 1.38);
    placeOnEdge(AIRPORT_INDEX, 'container', 1.82, -0.7, Math.PI / 2, 1.28);
    const ledGeo = new THREE.SphereGeometry(0.088, 8, 8);
    this.sharedGeos.push(ledGeo);
    const ap = this.tileLayouts[AIRPORT_INDEX];
    for (let k = 0; k < 5; k++) {
      const m = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#0ea5e9',
        emissiveIntensity: 0.45,
      });
      this.sharedMats.push(m);
      this.runwayLights.push(m);
      const led = new THREE.Mesh(ledGeo, m);
      led.position.set(ap.x - 0.9 + k * 0.45, SURFACE_Y + 0.08, ap.z - 1.18);
      this.landmarkLayer.add(led);
    }

    // 4 Bãi Biển (ô 4, 12, 20, 28): cây dừa + dù biển + thuyền kayak phóng to rõ nét
    for (const bIdx of [4, 12, 20, 28]) {
      placeOnEdge(bIdx, 'treePalmBend', -0.42, 1.68, 0.4, 1.28);
      placeOnEdge(bIdx, bIdx === 4 || bIdx === 20 ? 'parasolA' : 'parasolB', 0.42, 1.64, -0.3, 1.28);
      placeOnEdge(bIdx, 'canoe', 0, 2.02, Math.PI / 2, 1.12);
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
      const bodyGeo = new THREE.SphereGeometry(0.24, 14, 12);
      const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45 });
      this.sharedGeos.push(bodyGeo);
      this.sharedMats.push(bodyMat);
      const fallback = new THREE.Mesh(bodyGeo, bodyMat);
      fallback.position.y = 0.24;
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
    const l = this.tileLayouts[cellIdx] ?? this.tileLayouts[0];
    const cos = Math.cos(l.rotY);
    const sin = Math.sin(l.rotY);
    let lx = 0;
    // Đứng sát dải vỉa hè ngoài (+lz = +1.08) để quân cờ KHÔNG BAO GIỜ xuyên qua nhà lớn giữa ô
    let lz = l.isCorner ? 0.0 : PAWN_LANE_Z;

    if (cellIdx === JAIL_INDEX && inJail) {
      const jailOffsets: [number, number][] = [
        [0.32, -0.32],
        [-0.32, -0.32],
        [0.32, 0.32],
        [-0.32, 0.32],
      ];
      [lx, lz] = jailOffsets[slotIndex % 4];
    } else if (totalOnCell > 1) {
      if (l.isCorner) {
        const cornerSpread: [number, number][] = [
          [-0.48, 0.24],
          [0.48, 0.24],
          [-0.48, -0.36],
          [0.48, -0.36],
        ];
        [lx, lz] = cornerSpread[slotIndex % cornerSpread.length];
      } else if (totalOnCell === 2) {
        const spread: [number, number][] = [
          [-0.38, PAWN_LANE_Z],
          [0.38, PAWN_LANE_Z],
        ];
        [lx, lz] = spread[slotIndex % 2];
      } else {
        const spread: [number, number][] = [
          [-0.4, PAWN_LANE_Z - 0.14],
          [0.4, PAWN_LANE_Z - 0.14],
          [-0.4, PAWN_LANE_Z + 0.12],
          [0.4, PAWN_LANE_Z + 0.12],
        ];
        [lx, lz] = spread[slotIndex % spread.length];
      }
    }
    return new THREE.Vector3(l.x + lx * cos + lz * sin, SURFACE_Y, l.z - lx * sin + lz * cos);
  }

  private getWalkWaypoint(cellIdx: number): { x: number; z: number } {
    const l = this.tileLayouts[cellIdx] ?? this.tileLayouts[0];
    if (l.isCorner) return { x: l.x, z: l.z };
    const sin = Math.sin(l.rotY);
    const cos = Math.cos(l.rotY);
    return { x: l.x + PAWN_LANE_Z * sin, z: l.z + PAWN_LANE_Z * cos };
  }

  private getTintedMaterial(
    protoKey: string,
    orig: THREE.Material,
    ownerColor: string,
    blackout: boolean,
  ): THREE.MeshStandardMaterial {
    const key = `${protoKey}|${orig.name}|${ownerColor}|${blackout ? 'dark' : 'lit'}`;
    const hit = this.tintedMatCache.get(key);
    if (hit) return hit;

    const base = orig as THREE.MeshStandardMaterial;
    const mat = base.clone();
    if (blackout) {
      mat.color.set('#334155');
      mat.emissive.set('#0f172a');
      mat.emissiveIntensity = 0;
      mat.roughness = 0.88;
    } else {
      const tint = new THREE.Color(ownerColor);
      mat.color.copy(tint).lerp(new THREE.Color('#ffffff'), 0.22);
      mat.emissive.copy(tint);
      mat.emissiveIntensity = 0.08;
      mat.roughness = 0.52;
    }
    this.tintedMatCache.set(key, mat);
    return mat;
  }

  private getBadgeSprite(label: string, bg: string, border: string, textColor = '#ffffff'): THREE.Sprite {
    const key = `${label}|${bg}|${border}|${textColor}`;
    let mat = this.badgeMatCache.get(key);
    if (!mat) {
      const tex = this.textures.createBadgeTexture(label, bg, border, textColor);
      mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
      this.badgeMatCache.set(key, mat);
    }
    const sp = new THREE.Sprite(mat);
    sp.scale.set(0.68, 0.255, 1);
    return sp;
  }

  private houseProtoKeyFor(level: number): ModelKey {
    if (level <= 1) return 'house1';
    if (level === 2) return 'house2';
    if (level === 3) return 'house3';
    return 'house4';
  }

  private clearDynamicMatchResources(): void {
    this.tokenLayer.clear();
    for (const tv of this.tokens.values()) {
      if (tv.anim?.resolve) tv.anim.resolve();
      tv.ringMat.dispose();
    }
    this.tokens.clear();
    this.buildingLayer.clear();
    this.buildingGroups.clear();
    this.popAnims.length = 0;
    this.tileShakeAnims.length = 0;
    this.particles.clear();
    for (const r of this.ripplePool) {
      r.active = false;
      r.mesh.visible = false;
    }
    this.activeRing.visible = false;
    this.activeArrow.visible = false;
    this.jailCageGroup.visible = false;
    for (const p of this.ownerPads.values()) p.group.visible = false;
    for (const r of this.festivalRings.values()) r.visible = false;
    for (const m of this.mortgageOverlays.values()) m.visible = false;
  }

  syncState(state: GameState | null, opts?: { skipTokens?: boolean; skipDice?: boolean }): void {
    this.lastState = state;
    if (!state) {
      this.clearDynamicMatchResources();
      this.requestRender();
      return;
    }

    let anyInJail = false;

    for (let i = 0; i < BOARD_SIZE; i++) {
      const p = state.props[i];
      if (!p) continue;
      const ownerPad = this.ownerPads.get(i);
      const fest = this.festivalRings.get(i);
      const mort = this.mortgageOverlays.get(i);
      const owner = p.owner ? state.players.find((pl) => pl.id === p.owner) : null;
      const ownerColor = owner?.color ?? '#94a3b8';

      if (ownerPad) {
        if (p.owner) {
          ownerPad.group.visible = true;
          const dark = p.blackoutTurns > 0;
          ownerPad.mat.color.set(dark ? '#334155' : ownerColor);
          ownerPad.padMat.color.set(dark ? '#0f172a' : ownerColor);
          ownerPad.padMat.opacity = dark ? 0.42 : p.houses === 0 ? 0.34 : 0.24;
        } else {
          ownerPad.group.visible = false;
        }
      }
      if (fest) fest.visible = Boolean(p.festival && !p.mortgaged);
      if (mort) mort.visible = p.mortgaged;

      const isBlackout = p.blackoutTurns > 0;
      const bKey = `${p.owner ?? ''}|${ownerColor}|${p.houses}|${p.blackoutTurns}|${this.assetsReady ? 'g' : 'f'}`;
      const existing = this.buildingGroups.get(i);
      if (!existing || existing.key !== bKey) {
        if (existing) this.buildingLayer.remove(existing.group);
        if (p.owner && (p.houses > 0 || isBlackout)) {
          const layout = this.tileLayouts[i];
          const grp = new THREE.Group();
          grp.position.set(layout.x, SURFACE_Y, layout.z);
          grp.rotation.y = layout.rotY;

          const lotZ = LOT_Z;
          let badgeY = 0.72;

          if (p.houses > 0) {
            const isHotel = p.houses === 5;
            const protoKey: ModelKey = isHotel
              ? i >= 22
                ? 'hotelLuxury'
                : 'hotelAlt'
              : this.houseProtoKeyFor(p.houses);
            const proto =
              this.prototypes.get(protoKey) ??
              (isHotel ? this.prototypes.get('hotel') : this.prototypes.get('house1'));

            // Bệ nền nhuộm màu chủ sở hữu (nhìn từ trên cao cũng phân biệt rõ chủ nhà)
            const plinthMat = this.getTintedMaterial(
              isHotel ? 'plinth-hotel' : 'plinth',
              isHotel ? this.goldTrimMat : this.fallbackHouseMat,
              ownerColor,
              isBlackout,
            );
            const plinth = new THREE.Mesh(isHotel ? this.hotelPlinthGeo : this.plinthGeo, plinthMat);
            plinth.position.set(0, isHotel ? 0.055 : 0.04, lotZ);
            plinth.receiveShadow = true;
            grp.add(plinth);

            if (isHotel) {
              const scale = 1.14;
              const hMesh = proto
                ? proto.clone(true)
                : new THREE.Mesh(this.fallbackHotelGeo, plinthMat);
              if (proto) {
                hMesh.traverse((obj) => {
                  if ((obj as THREE.Mesh).isMesh) {
                    const m = obj as THREE.Mesh;
                    if (!Array.isArray(m.material)) {
                      m.material = this.getTintedMaterial(protoKey, m.material, ownerColor, isBlackout);
                    }
                  }
                });
                hMesh.scale.setScalar(scale);
              }
              hMesh.position.set(0, proto ? 0.098 : 0.72, lotZ);
              grp.add(hMesh);
              badgeY = 2.38;
            } else {
              // 1 căn nhà lớn giữa ô, Lv1 đã to hơn con vật -> lớn dần ấn tượng Lv1 -> Lv4
              const levelScale = [0.68, 0.82, 0.96, 1.08][Math.max(0, Math.min(3, p.houses - 1))];
              const hMesh = proto
                ? proto.clone(true)
                : new THREE.Mesh(this.fallbackHouseGeo, plinthMat);
              if (proto) {
                hMesh.traverse((obj) => {
                  if ((obj as THREE.Mesh).isMesh) {
                    const m = obj as THREE.Mesh;
                    if (!Array.isArray(m.material)) {
                      m.material = this.getTintedMaterial(protoKey, m.material, ownerColor, isBlackout);
                    }
                  }
                });
              }
              hMesh.scale.set(levelScale, levelScale * 1.1, levelScale);
              hMesh.position.set(0, proto ? 0.072 : 0.3 * levelScale, lotZ);
              grp.add(hMesh);
              badgeY = 0.42 + levelScale * 1.06;
            }

            // Huy hiệu cấp nhà gọn gàng mang màu chủ sở hữu
            const starLabel = isHotel ? '🏨 KS' : '★'.repeat(p.houses);
            const lvlSprite = this.getBadgeSprite(
              starLabel,
              isBlackout ? '#334155' : isHotel ? '#b45309' : ownerColor,
              isHotel ? '#fef08a' : '#2d2016',
            );
            lvlSprite.scale.set(isHotel ? 0.92 : 0.78, isHotel ? 0.34 : 0.29, 1);
            lvlSprite.position.set(0, badgeY, lotZ);
            grp.add(lvlSprite);
          }

          if (isBlackout) {
            const zSprite = this.getBadgeSprite(
              `⚡ ${p.blackoutTurns}`,
              '#312e81',
              '#a5b4fc',
              '#fde047',
            );
            zSprite.scale.set(0.76, 0.29, 1);
            zSprite.position.set(0, badgeY + (p.houses > 0 ? 0.36 : 0.08), lotZ);
            grp.add(zSprite);
          }

          this.buildingLayer.add(grp);
          this.buildingGroups.set(i, { key: bKey, group: grp });
        } else {
          this.buildingGroups.delete(i);
        }
      }
    }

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
        if (pl.inJail) anyInJail = true;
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
    } else {
      anyInJail = state.players.some((p) => !p.bankrupt && p.inJail);
    }

    if (this.jailSlamStart === null) {
      this.jailCageGroup.visible = anyInJail;
      this.jailCageGroup.position.y = SURFACE_Y;
    }

    const cur = state.players[state.current];
    if (cur && !cur.bankrupt && state.phase !== 'gameOver') {
      const tv = this.tokens.get(cur.id);
      if (tv) {
        this.activeRing.visible = true;
        this.activeRing.position.x = tv.group.position.x;
        this.activeRing.position.z = tv.group.position.z;
        this.activeArrow.visible = true;
        this.activeArrow.position.set(tv.group.position.x, SURFACE_Y + 1.08, tv.group.position.z);
      }
    } else {
      this.activeRing.visible = false;
      this.activeArrow.visible = false;
    }

    if (!opts?.skipDice && state.dice && !this.diceAnim) {
      this.diceMeshes[0].quaternion.copy(faceToTopQuaternion(state.dice[0]));
      this.diceMeshes[1].quaternion.copy(faceToTopQuaternion(state.dice[1]));
    }

    if (!this.ultraLight) this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  setTargetMode(mode: TargetMode, allowedCells?: number[]): void {
    this.targetMode = mode;
    this.targetAllowed = new Set(allowedCells ?? []);
    const mat =
      mode === 'festival'
        ? this.targetMatFestival
        : mode === 'demolish'
          ? this.targetMatDemolish
          : mode === 'blackout'
            ? this.targetMatBlackout
            : mode === 'forcedGift'
              ? this.targetMatForcedGift
              : mode === 'forcedSell'
                ? this.targetMatForcedSell
                : this.targetMatAirport;
    for (const [idx, mesh] of this.targetHighlights) {
      const active = mode !== null && (mode === 'airport' ? idx !== AIRPORT_INDEX : this.targetAllowed.has(idx));
      mesh.visible = active;
      if (active) mesh.material = mat;
    }
    this.requestRender();
  }

  triggerTileShake(cellIndex: number, durationMs = 620): void {
    if (this.ultraLight) return;
    const grp = this.buildingGroups.get(cellIndex)?.group;
    const l = this.tileLayouts[cellIndex];
    if (!grp || !l) return;
    this.tileShakeAnims.push({
      cellIndex,
      group: grp,
      baseX: l.x,
      baseZ: l.z,
      startTime: performance.now(),
      durationMs,
    });
    this.requestRender();
  }

  setLobbyMode(on: boolean): void {
    if (this.lobbyMode === on) return;
    this.lobbyMode = on;
    if (on) {
      this.startAmbientLoop();
    } else {
      this.setCameraPreset('overview');
    }
  }

  private startAmbientLoop(): void {
    this.stopAmbientLoop();
    if (this.ultraLight || this.disposed || document.hidden) return;
    this.ambientTimerId = window.setInterval(() => {
      if (this.ultraLight || this.disposed || document.hidden || this.contextLost || this.rafId !== null) return;
      if (performance.now() - this.lastRenderEndMs < 110) return;
      this.ambientClock += 0.14;

      if (this.lobbyMode) {
        this.lobbyAngle += 0.0065;
        const r = 18.2;
        this.camera.position.set(Math.sin(this.lobbyAngle) * r, 11.2, Math.cos(this.lobbyAngle) * r);
        this.camera.lookAt(0, 0, 0);
      }

      // Nhấp nhô nhẹ bọt biển quanh đảo
      if (this.seaFoamMesh) {
        const s = 1 + Math.sin(this.ambientClock * 1.4) * 0.018;
        this.seaFoamMesh.scale.set(s, 1, s);
      }

      // Mây & khinh khí cầu trôi êm
      for (const fp of this.floatingProps) {
        const a = fp.baseAngle + this.ambientClock * fp.speed;
        fp.obj.position.set(
          Math.cos(a) * fp.radius,
          fp.baseY + Math.sin(this.ambientClock * fp.bobFreq) * fp.bobAmp,
          Math.sin(a) * fp.radius,
        );
      }

      // Nhấp nháy nhẹ vòng Lễ Hội
      this.festivalRingMat.opacity = 0.62 + Math.sin(this.ambientClock * 3.2) * 0.25;

      this.requestRender();
    }, 140);
  }

  private stopAmbientLoop(): void {
    if (this.ambientTimerId !== null) {
      window.clearInterval(this.ambientTimerId);
      this.ambientTimerId = null;
    }
  }

  triggerJailSlam(): void {
    this.jailCageGroup.visible = true;
    this.jailSlamStart = performance.now();
    this.jailCageGroup.position.y = SURFACE_Y + 3.2;
    this.requestRender();
  }

  triggerAirportRunway(): void {
    this.airportPulseStart = performance.now();
    this.requestRender();
  }

  triggerTurnFocus(playerId: string): void {
    if (this.ultraLight || this.disposed) return;
    const tv = this.tokens.get(playerId);
    if (!tv || tv.bankrupt) return;
    this.turnFocusAnim = { playerId, startTime: performance.now(), durationMs: 850 };
    this.particles.emitTurnHalo(tv.group.position.x, SURFACE_Y, tv.group.position.z, tv.color);
    this.requestRender();
  }

  focusPlayerTile(cellIndex: number): void {
    const l = this.tileLayouts[cellIndex];
    if (!l) return;
    this.cameraAnim = {
      startTime: performance.now(),
      durationMs: this.ultraLight ? 160 : 480,
      fromPos: this.camera.position.clone(),
      toPos: new THREE.Vector3(l.x * 0.55, 10.6, l.z * 0.55 + 9.8),
      fromTarget: this.controls.target.clone(),
      toTarget: new THREE.Vector3(l.x * 0.48, 0, l.z * 0.48),
    };
    this.requestRender();
  }

  emitBuyBurst(cellIndex: number, color: string): void {
    if (this.ultraLight || !this.tileLayouts[cellIndex]) return;
    const l = this.tileLayouts[cellIndex];
    this.particles.emitBuyBurst(l.x, SURFACE_Y, l.z, color);
    this.requestRender();
  }

  emitBuildBurst(cellIndex: number, isHotel: boolean): void {
    if (this.ultraLight || !this.tileLayouts[cellIndex]) return;
    const l = this.tileLayouts[cellIndex];
    this.particles.emitBuildBurst(l.x, SURFACE_Y, l.z, isHotel);
    this.requestRender();
  }

  emitPassGoBurst(cellIndex: number): void {
    if (this.ultraLight || !this.tileLayouts[cellIndex]) return;
    const l = this.tileLayouts[cellIndex];
    this.particles.emitPassGoBurst(l.x, SURFACE_Y, l.z);
    this.requestRender();
  }

  emitStartGiftBurst(cellIndex: number): void {
    if (this.ultraLight || !this.tileLayouts[cellIndex]) return;
    const l = this.tileLayouts[cellIndex];
    this.particles.emitStartGiftBurst(l.x, SURFACE_Y, l.z);
    this.requestRender();
  }

  emitFireworksBurst(cellIndex: number): void {
    if (this.ultraLight || !this.tileLayouts[cellIndex]) return;
    const l = this.tileLayouts[cellIndex];
    this.particles.emitFireworksBurst(l.x, SURFACE_Y, l.z);
    this.requestRender();
  }

  emitCardBurst(cellIndex: number, deck: 'chance' | 'chest'): void {
    if (this.ultraLight || !this.tileLayouts[cellIndex]) return;
    const l = this.tileLayouts[cellIndex];
    this.particles.emitCardBurst(l.x, SURFACE_Y, l.z, deck);
    this.requestRender();
  }

  emitJailPuff(cellIndex: number): void {
    if (this.ultraLight || !this.tileLayouts[cellIndex]) return;
    const l = this.tileLayouts[cellIndex];
    this.particles.emitJailPuff(l.x, SURFACE_Y, l.z);
    this.requestRender();
  }

  setSelectedCell(cellIndex: number | null): void {
    if (cellIndex === null || !this.tileLayouts[cellIndex]) {
      this.selectRing.visible = false;
    } else {
      const l = this.tileLayouts[cellIndex];
      this.selectRing.visible = true;
      this.selectRing.position.set(l.x, SURFACE_Y + 0.018, l.z);
      this.selectRing.rotation.y = l.rotY;
      this.selectRing.scale.set(l.isCorner ? CORNER / TILE_W : 1, 1, 1);
    }
    this.requestRender();
  }

  playDiceRoll(d: [number, number], onImpact?: () => void): Promise<void> {
    if (this.diceAnim?.resolve) this.diceAnim.resolve();
    return new Promise((resolve) => {
      const dur = this.ultraLight ? 340 : 850;
      const yaw1 = (Math.random() - 0.5) * 0.65;
      const yaw2 = (Math.random() - 0.5) * 0.65;
      const qEnd1 = new THREE.Quaternion()
        .setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw1)
        .multiply(faceToTopQuaternion(d[0]));
      const qEnd2 = new THREE.Quaternion()
        .setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw2)
        .multiply(faceToTopQuaternion(d[1]));

      this.diceAnim = {
        startTime: performance.now(),
        durationMs: dur,
        target: d,
        startPos: [
          new THREE.Vector3(-0.78, SURFACE_Y + 0.52, 2.25),
          new THREE.Vector3(0.78, SURFACE_Y + 0.52, 2.25),
        ],
        endPos: [
          new THREE.Vector3(-0.74, SURFACE_Y + 0.52, 2.25),
          new THREE.Vector3(0.74, SURFACE_Y + 0.52, 2.25),
        ],
        spins: [
          new THREE.Euler(Math.PI * 3.5, Math.PI * 2.5, Math.PI * 1.5),
          new THREE.Euler(Math.PI * 2.5, -Math.PI * 3.2, Math.PI * 2),
        ],
        finalQuats: [qEnd1, qEnd2],
        impactFired: false,
        onImpact,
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
    mode: 'walk' | 'jump' | 'fly',
    speedFactor = 1,
    onStep?: (stepIdx: number, cellIdx: number) => void,
  ): Promise<void> {
    const tv = this.tokens.get(playerId);
    if (!tv) return Promise.resolve();
    if (tv.anim?.resolve) tv.anim.resolve();

    return new Promise((resolve) => {
      const fromPos = tv.group.position.clone();
      const toPos = this.getSlotWorldPos(to, 0, 1, to === JAIL_INDEX && mode === 'jump');
      if (mode === 'fly') {
        const dur = Math.round((this.ultraLight ? 320 : 920) * speedFactor);
        tv.targetCell = to;
        tv.anim = {
          mode: 'fly',
          path: [from, to],
          startTime: performance.now(),
          stepMs: dur,
          totalMs: dur,
          lastStepIdx: -1,
          lastTrailAt: 0,
          fromPos,
          toPos,
          resolve,
        };
      } else if (mode === 'jump') {
        const dur = Math.round((this.ultraLight ? 260 : 540) * speedFactor);
        tv.targetCell = to;
        tv.anim = {
          mode: 'jump',
          path: [from, to],
          startTime: performance.now(),
          stepMs: dur,
          totalMs: dur,
          lastStepIdx: -1,
          lastTrailAt: 0,
          fromPos,
          toPos,
          resolve,
        };
      } else {
        const rawSteps = steps !== 0 ? steps : (to - from + BOARD_SIZE) % BOARD_SIZE;
        const dir = rawSteps >= 0 ? 1 : -1;
        const count = Math.min(Math.abs(rawSteps), 16);
        const path: number[] = [from];
        for (let k = 1; k <= count; k++) {
          path.push((((from + k * dir) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE);
        }
        if (path[path.length - 1] !== to) path[path.length - 1] = to;
        const stepMs = Math.round((this.ultraLight ? 180 : 420) * speedFactor);
        tv.targetCell = to;
        tv.anim = {
          mode: 'walk',
          path,
          startTime: performance.now(),
          stepMs,
          totalMs: Math.max(1, path.length - 1) * stepMs,
          lastStepIdx: -1,
          lastTrailAt: 0,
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
    if (this.ultraLight || !this.tileLayouts[cellIndex]) return;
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
    if (grp && grp.visible) {
      grp.scale.setScalar(0.12);
      this.popAnims.push({ group: grp, startTime: performance.now(), durationMs: 480 });
    }
    this.requestRender();
  }

  getCellScreenPosition(cellIndex: number): { x: number; y: number } | null {
    const l = this.tileLayouts[cellIndex];
    if (!l) return null;
    const v = new THREE.Vector3(l.x, SURFACE_Y + 0.6, l.z).project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    };
  }

  getPlayerScreenPosition(playerId: string): { x: number; y: number } | null {
    const tv = this.tokens.get(playerId);
    if (!tv || tv.bankrupt) return null;
    const v = new THREE.Vector3(tv.group.position.x, SURFACE_Y + 1.15, tv.group.position.z).project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    };
  }

  setUltraLight(on: boolean): void {
    this.ultraLight = on;
    this.renderer.setPixelRatio(on ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.textures.setAnisotropy(on ? 2 : this.maxAniso);
    this.renderer.shadowMap.enabled = !on;
    this.renderer.shadowMap.needsUpdate = !on;
    this.dirLight.castShadow = !on;
    this.outerWorldGroup.visible = !on;
    this.decorGroup.visible = !on;
    this.landmarkLayer.visible = !on;
    this.scene.background = on ? null : this.skyTexture;
    this.scene.fog = on ? null : this.skyTexture ? this.outerFog : null;
    if (on) {
      this.stopAmbientLoop();
      this.turnFocusAnim = null;
      this.particles.clear();
    } else {
      this.startAmbientLoop();
    }
    this.resize();
    this.requestRender();
  }

  setCameraPreset(preset: CameraPreset): void {
    if (preset === 'follow' && this.lastState) {
      const cur = this.lastState.players[this.lastState.current];
      if (cur) {
        this.focusPlayerTile(cur.position);
        return;
      }
    }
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

    if (!this.lobbyMode && this.controls.update()) animating = true;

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
          const s = 1 - ease;
          mesh.rotation.set(d.spins[i].x * s, d.spins[i].y * s, d.spins[i].z * s);
        } else {
          mesh.quaternion.copy(d.finalQuats[i]);
        }
      }
      if (!d.impactFired && t >= 0.78) {
        d.impactFired = true;
        d.onImpact?.();
        if (!this.ultraLight) {
          this.particles.emitDiceBurst(0, SURFACE_Y + 0.35, 2.02, d.target[0] === d.target[1]);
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

    // Hiệu ứng sập song sắt Nhà Tù + chớp đèn đỏ/xanh
    if (this.jailSlamStart !== null) {
      const elapsed = now - this.jailSlamStart;
      if (elapsed < 1800) {
        animating = true;
        const dropT = Math.min(1, elapsed / 320);
        const bounce = dropT < 1 ? 1 - dropT * dropT : Math.abs(Math.sin((elapsed - 320) * 0.015)) * Math.max(0, 1 - (elapsed - 320) / 400) * 0.25;
        this.jailCageGroup.position.y = SURFACE_Y + (dropT < 1 ? bounce * 3.2 : bounce);
        const flash = Math.floor(elapsed / 120) % 2 === 0;
        if (this.jailSirenRed) this.jailSirenRed.emissiveIntensity = flash ? 2.4 : 0.15;
        if (this.jailSirenBlue) this.jailSirenBlue.emissiveIntensity = flash ? 0.15 : 2.4;
      } else {
        this.jailCageGroup.position.y = SURFACE_Y;
        if (this.jailSirenRed) this.jailSirenRed.emissiveIntensity = 0.2;
        if (this.jailSirenBlue) this.jailSirenBlue.emissiveIntensity = 0.2;
        this.jailSlamStart = null;
      }
    }

    // Hiệu ứng đèn đường băng Sân Bay chạy đuổi
    if (this.airportPulseStart !== null) {
      const elapsed = now - this.airportPulseStart;
      if (elapsed < 1600) {
        animating = true;
        const activeIdx = Math.floor(elapsed / 110) % Math.max(1, this.runwayLights.length);
        this.runwayLights.forEach((m, i) => {
          m.emissiveIntensity = i === activeIdx ? 2.8 : 0.25;
        });
      } else {
        this.runwayLights.forEach((m) => (m.emissiveIntensity = 0.45));
        this.airportPulseStart = null;
      }
    }

    for (const tv of this.tokens.values()) {
      const a = tv.anim;
      if (!a) continue;
      const elapsed = now - a.startTime;
      if (elapsed >= a.totalMs) {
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
      if (a.mode === 'fly') {
        const t = elapsed / a.totalMs;
        tv.group.position.lerpVectors(a.fromPos, a.toPos, t);
        tv.group.position.y = SURFACE_Y + Math.sin(t * Math.PI) * 4.2;
        tv.bodyHolder.scale.set(0.96, 1.1, 0.96);
        tv.group.rotation.y = Math.atan2(a.toPos.x - a.fromPos.x, a.toPos.z - a.fromPos.z);
        if (!this.ultraLight && now - a.lastTrailAt > 45) {
          a.lastTrailAt = now;
          this.particles.emitFlightTrail(tv.group.position.x, tv.group.position.y, tv.group.position.z);
        }
      } else if (a.mode === 'jump') {
        const t = elapsed / a.totalMs;
        tv.group.position.lerpVectors(a.fromPos, a.toPos, t);
        tv.group.position.y = SURFACE_Y + Math.sin(t * Math.PI) * 2.5;
        tv.bodyHolder.scale.set(0.92, 1.15, 0.92);
      } else {
        const segFloat = elapsed / a.stepMs;
        const segIdx = Math.min(a.path.length - 2, Math.floor(segFloat));
        const fromIdx = a.path[segIdx];
        const toIdx = a.path[segIdx + 1];
        if (segIdx > a.lastStepIdx) {
          a.lastStepIdx = segIdx;
          a.onStep?.(segIdx, fromIdx);
          if (!this.ultraLight) {
            const lp = this.tileLayouts[fromIdx];
            this.particles.emitStepDust(lp.x, SURFACE_Y, lp.z);
          }
        }
        const localT = segFloat - segIdx;
        const p1 = this.getWalkWaypoint(fromIdx);
        const p2 = this.getWalkWaypoint(toIdx);
        if (localT < 0.85) {
          // Pha bật nhảy vòng cung cao rõ rệt
          const u = localT / 0.85;
          tv.group.position.x = p1.x + (p2.x - p1.x) * u;
          tv.group.position.z = p1.z + (p2.z - p1.z) * u;
          const hop = Math.sin(u * Math.PI);
          tv.group.position.y = SURFACE_Y + hop * 0.88;
          const sy = 0.84 + hop * 0.34;
          const sxz = 1 / Math.sqrt(sy);
          tv.bodyHolder.scale.set(sxz, sy, sxz);
        } else {
          // Nhịp nghỉ micro ~63ms khi tiếp đất kèm cú nhún nảy nhẹ để kịp đếm từng ô
          const landT = (localT - 0.85) / 0.15;
          tv.group.position.x = p2.x;
          tv.group.position.z = p2.z;
          tv.group.position.y = SURFACE_Y;
          const sy = 1 - Math.sin(landT * Math.PI) * 0.18;
          const sxz = 1 / Math.sqrt(sy);
          tv.bodyHolder.scale.set(sxz, sy, sxz);
        }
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
      r.mesh.scale.setScalar(0.55 + ease * 2.4);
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

    for (let i = this.tileShakeAnims.length - 1; i >= 0; i--) {
      const sh = this.tileShakeAnims[i];
      const t = (now - sh.startTime) / sh.durationMs;
      if (t >= 1) {
        sh.group.position.x = sh.baseX;
        sh.group.position.z = sh.baseZ;
        this.tileShakeAnims.splice(i, 1);
        continue;
      }
      animating = true;
      const amp = (1 - t) * 0.14;
      sh.group.position.x = sh.baseX + Math.sin(t * Math.PI * 12) * amp;
      sh.group.position.z = sh.baseZ + Math.cos(t * Math.PI * 10) * amp * 0.7;
    }

    if (this.turnFocusAnim) {
      const f = this.turnFocusAnim;
      const t = (now - f.startTime) / f.durationMs;
      const tv = this.tokens.get(f.playerId);
      if (t >= 1 || !tv || tv.bankrupt || tv.anim) {
        if (tv && !tv.anim) {
          tv.bodyHolder.position.y = 0.022;
          tv.bodyHolder.scale.setScalar(1);
        }
        this.turnFocusAnim = null;
      } else {
        animating = true;
        const hop = Math.abs(Math.sin(t * Math.PI * 2)) * (1 - t * 0.45);
        tv.bodyHolder.position.y = 0.022 + hop * 0.24;
        const sy = 0.94 + hop * 0.14;
        const sxz = 1 / Math.sqrt(sy);
        tv.bodyHolder.scale.set(sxz, sy, sxz);
        this.activeArrow.position.set(tv.group.position.x, SURFACE_Y + 1.05 + hop * 0.16, tv.group.position.z);
        this.activeArrow.rotation.y = t * Math.PI * 2;
      }
    }

    if (this.particles.update(now)) animating = true;

    if (animating && !this.ultraLight) {
      if (this.diceAnim || this.jailSlamStart !== null || this.popAnims.length > 0 || Array.from(this.tokens.values()).some((tv) => tv.anim !== null)) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }

    if (this.lastState) {
      const cur = this.lastState.players[this.lastState.current];
      const tv = cur && !cur.bankrupt ? this.tokens.get(cur.id) : null;
      if (tv) {
        this.activeRing.position.x = tv.group.position.x;
        this.activeRing.position.z = tv.group.position.z;
        if (!tv.anim && this.activeArrow.visible && !this.turnFocusAnim) {
          this.activeArrow.position.x = tv.group.position.x;
          this.activeArrow.position.z = tv.group.position.z;
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.lastRenderEndMs = performance.now();
    this.onRender?.();

    if (animating) this.requestRender();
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
        this.renderer.domElement.style.cursor =
          this.targetMode && (this.targetMode === 'airport' ? idx !== AIRPORT_INDEX : this.targetAllowed.has(idx))
            ? 'crosshair'
            : 'pointer';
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
      if (typeof idx === 'number') this.onSelectCell(idx);
    }
  };

  dispose(): void {
    this.disposed = true;
    this.stopAmbientLoop();
    this.turnFocusAnim = null;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.particles.dispose();
    if (this.skyTexture) {
      this.skyTexture.dispose();
      this.skyTexture = null;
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
    for (const tm of this.tintedMatCache.values()) matSet.add(tm);
    for (const bm of this.badgeMatCache.values()) matSet.add(bm);
    this.tintedMatCache.clear();
    this.badgeMatCache.clear();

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
