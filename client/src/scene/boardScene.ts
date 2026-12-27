// Sa bàn 3D Cờ Tỷ Phú Việt Nam — Hình Thoi Isometric 45° Khóa Cứng Camera
// - Không OrbitControls, không nút xoay/zoom, tự căn giữa cân đối trên cả 1366×768 & 1920×1080
// - Xoay -45° theo chiều kim đồng hồ: Dưới = 0 (XUẤT PHÁT), Trái = 8 (NHÀ TÙ), Trên = 16 (LỄ HỘI), Phải = 24 (SÂN BAY)
// - Lòng giữa sạch đẹp vẽ Bản đồ Việt Nam (Hoàng Sa & Trường Sa), xúc xắc lăn trực tiếp rồi mờ ẩn gọn
// - Nhà Lv1–4, Khách sạn Lv5 & 4 Bãi Biển đặt chính giữa ô nhuộm màu chủ sở hữu (bỏ cắm cờ)
// - Hiệu ứng 4 ô góc + nhà Lễ Hội (x2) phát sáng lấp lánh + Auto FPS Guard & tối ưu WebGL cho máy yếu
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  AIRPORT_INDEX,
  BEACHES,
  BOARD,
  BOARD_SIZE,
  FESTIVAL_INDEX,
  GROUP_COLORS,
  JAIL_INDEX,
  START_INDEX,
  isOwnable,
} from '../../../shared/board';
import { getPetById, type GameState, type TokenKey } from '../../../shared/types';
import type { HoveredCellInfo } from '../state';
import { FestivalAuraSystem, type FestivalTarget } from './festivalAura';
import { ParticleSystem } from './particleSystem';
import { TextureLibrary } from './tileTextures';
import { ZooEnvironment } from './zooEnvironment';

// Tốc độ di chuyển quân cờ Con Vật tăng đúng 1.2x (không ảnh hưởng nhịp thẻ/xúc xắc/tiền)
const PET_SPEED_MULTIPLIER = 1.2;
const STEP_DURATION_MS = Math.round(400 / PET_SPEED_MULTIPLIER); // ~333ms/ô
const STEP_DURATION_ULTRA_MS = Math.round(180 / PET_SPEED_MULTIPLIER); // 150ms/ô

// Bàn cờ 32 ô Hình Thoi 45° tỷ lệ chữ nhật gọn (1.625x):
// 4 góc (2.34) + 7 ô/cạnh (1.44 × 2.34) => Tổng cạnh = 2*2.34 + 7*1.44 = 14.76
// Lòng trung tâm sạch đẹp = 10.08 × 10.08
const CORNER = 2.34;
const TILE_W = 1.44;
const TILE_D = 2.34;
const TILE_H = 0.46;
const SURFACE_Y = TILE_H / 2;
const EDGE_POS = 6.21; // CORNER/2 + 3.5*TILE_W = 1.17 + 5.04 = 6.21
const LOT_Z = 0.0;
const PAWN_LANE_Z = 0.0;
const CENTER_SIZE = 10.08;

const WORLD_MODEL_PATHS = {
  // Nhà cấp 1-4 & Khách sạn cấp 5
  house1: '/assets/kenney/suburban/building-type-a.glb',
  house2: '/assets/kenney/suburban/building-type-b.glb',
  house3: '/assets/kenney/suburban/building-type-c.glb',
  house4: '/assets/kenney/suburban/building-type-d.glb',
  hotel: '/assets/kenney/commercial/building-skyscraper-a.glb',
  hotelLuxury: '/assets/kenney/commercial/building-skyscraper-c.glb',
  hotelAlt: '/assets/kenney/commercial/building-skyscraper-d.glb',
  hotelE: '/assets/kenney/commercial/building-skyscraper-e.glb',
  commercialA: '/assets/kenney/commercial/building-a.glb',
  parasolA: '/assets/kenney/commercial/detail-parasol-a.glb',
  parasolB: '/assets/kenney/commercial/detail-parasol-b.glb',
  awningWide: '/assets/kenney/commercial/detail-awning-wide.glb',

  // Công trình đặc trưng ô góc
  airportBldg: '/assets/kenney/industrial/building-a.glb',
  jailBldg: '/assets/kenney/industrial/building-c.glb',

  // Trang trí phẳng tối giản cho 4 góc nền ngoại vi, thành phố trung tâm & Bãi Biển
  treePalmTall: '/assets/kenney/nature/tree_palmTall.glb',
  treePalmShort: '/assets/kenney/nature/tree_palmShort.glb',
  treePalmBend: '/assets/kenney/nature/tree_palmBend.glb',
  lilyLarge: '/assets/kenney/nature/lily_large.glb',
  flowerYellow: '/assets/kenney/nature/flower_yellowA.glb',
  flowerRed: '/assets/kenney/nature/flower_redA.glb',
  flowerPurple: '/assets/kenney/nature/flower_purpleA.glb',
  bush: '/assets/kenney/nature/plant_bushLarge.glb',
} as const;

type WorldModelKey = keyof typeof WORLD_MODEL_PATHS;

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

interface RippleItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  startTime: number;
  durationMs: number;
}

export type TargetMode = null | 'festival' | 'airport' | 'demolish' | 'blackout' | 'forcedGift' | 'forcedSell';

interface FestivalLaunchAnim {
  startTime: number;
  durationMs: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  targetCell: number;
  lastTrailAt: number;
  resolve: () => void;
}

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

const FACE_INDEX_TO_VALUE = [3, 4, 1, 6, 2, 5];
const BEACH_CELLS = new Set(BEACHES);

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
  // Trong hệ tọa độ boardRoot (đã xoay -45° quanh trục Y):
  // 0 = XUẤT PHÁT (Đỉnh Dưới), 8 = NHÀ TÙ (Đỉnh Trái), 16 = LỄ HỘI (Đỉnh Trên), 24 = SÂN BAY (Đỉnh Phải)
  if (i === 0) return { x: EDGE_POS, z: EDGE_POS, rotY: 0, isCorner: true };
  if (i > 0 && i < 8) return { x: (4 - i) * TILE_W, z: EDGE_POS, rotY: 0, isCorner: false };
  if (i === 8) return { x: -EDGE_POS, z: EDGE_POS, rotY: 0, isCorner: true };
  if (i > 8 && i < 16) return { x: -EDGE_POS, z: (12 - i) * TILE_W, rotY: -Math.PI / 2, isCorner: false };
  if (i === 16) return { x: -EDGE_POS, z: -EDGE_POS, rotY: 0, isCorner: true };
  if (i > 16 && i < 24) return { x: (i - 20) * TILE_W, z: -EDGE_POS, rotY: Math.PI, isCorner: false };
  if (i === 24) return { x: EDGE_POS, z: -EDGE_POS, rotY: 0, isCorner: true };
  return { x: EDGE_POS, z: (i - 28) * TILE_W, rotY: Math.PI / 2, isCorner: false };
}

function normalizePrototype(
  root: THREE.Object3D,
  maxDim: number,
  opts?: { castShadow?: boolean },
): THREE.Group {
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
      m.castShadow = opts?.castShadow ?? true;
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
  private readonly boardRoot = new THREE.Group();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly textures = new TextureLibrary();
  private readonly loader = new GLTFLoader();
  private readonly resizeObserver: ResizeObserver;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();

  // Scratch vectors/quats để Zero GC trong useFrame/tick
  private readonly _tmpVecA = new THREE.Vector3();
  private readonly _tmpVecB = new THREE.Vector3();
  private readonly _tmpVecC = new THREE.Vector3();
  private readonly _tmpQuat = new THREE.Quaternion();

  private readonly tileLayouts: TileLayout[] = [];
  private readonly tileScreenCache: Array<{ x: number; y: number } | null> = new Array(BOARD_SIZE).fill(null);
  private readonly tilePickMeshes: THREE.Mesh[] = [];
  private readonly tileTopMats = new Map<number, THREE.MeshStandardMaterial>();
  private readonly beachTexOwnerKey = new Map<number, string>();
  private readonly ownerFlagCloths = new Map<number, { mesh: THREE.Mesh; phase: number }>();
  private readonly flagClothMatCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly mortgageOverlays = new Map<number, THREE.Mesh>();
  private readonly targetHighlights = new Map<number, THREE.Mesh>();
  private readonly buildingGroups = new Map<number, { key: string; group: THREE.Group }>();
  private readonly tintedMatCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly badgeMatCache = new Map<string, THREE.SpriteMaterial>();
  private readonly tokens = new Map<string, TokenVisual>();

  private readonly outerWorldGroup = new THREE.Group();
  private readonly zoo: ZooEnvironment;
  private readonly victoryStageGroup = new THREE.Group();
  private readonly victoryRingMat: THREE.MeshBasicMaterial;
  private readonly victoryBeamMat: THREE.MeshBasicMaterial;
  private victoryWinnerId: string | null = null;
  private victoryStartMs = 0;
  private lastVictoryBurstMs = 0;
  private readonly centerCityLayer = new THREE.Group();
  private readonly landmarkLayer = new THREE.Group();
  private readonly tokenLayer = new THREE.Group();
  private readonly buildingLayer = new THREE.Group();
  private readonly rippleLayer = new THREE.Group();
  private readonly targetLayer = new THREE.Group();
  private readonly jailCageGroup = new THREE.Group();

  private readonly startLeds: THREE.MeshStandardMaterial[] = [];
  private readonly runwayLights: THREE.MeshStandardMaterial[] = [];
  private readonly festivalLanterns: THREE.Mesh[] = [];
  private readonly festivalCornerRings: THREE.Mesh[] = [];
  private airportTowerBeacon: THREE.MeshStandardMaterial | null = null;
  private jailSirenRed: THREE.MeshStandardMaterial | null = null;
  private jailSirenBlue: THREE.MeshStandardMaterial | null = null;
  private seaFoamMesh: THREE.Mesh | null = null;
  private centerMat: THREE.MeshStandardMaterial | null = null;
  private festivalCornerStars: THREE.Group | null = null;
  private readonly airplaneGroup = new THREE.Group();
  private airplanePropeller: THREE.Object3D | null = null;
  private readonly festivalRocketGroup = new THREE.Group();
  private festivalLaunchAnim: FestivalLaunchAnim | null = null;

  private readonly selectRing: THREE.Mesh;
  private readonly activeRing: THREE.Mesh;
  private readonly activeArrow: THREE.Group;
  private readonly diceMeshes: [THREE.Mesh, THREE.Mesh];
  private readonly diceMats: THREE.MeshStandardMaterial[];
  private diceFadeStart: number | null = null;
  private diceHideTimer: number | null = null;

  private readonly particles: ParticleSystem;
  private readonly festivalAura: FestivalAuraSystem;
  private lastFestivalTickMs = 0;
  private readonly worldPrototypes = new Map<WorldModelKey, THREE.Group>();
  private readonly petPrototypes = new Map<TokenKey, THREE.Group>();
  private readonly petLoading = new Set<TokenKey>();
  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];
  private readonly ripplePool: RippleItem[] = [];
  private readonly popAnims: PopAnim[] = [];
  private readonly tileShakeAnims: TileShakeAnim[] = [];

  private ultraLight: boolean;
  private paused = false;
  private ambientClock = 0;
  private lastRenderEndMs = 0;
  private lastAmbientTickMs = 0;
  private rafId: number | null = null;
  private lastTickFrameMs = 0;
  private slowFpsAccumMs = 0;
  private autoDegradeFired = false;
  private autoDegradeEnabled = true;

  private lastState: GameState | null = null;
  private pointerDownPos: { x: number; y: number } | null = null;
  private lastHoverAt = 0;
  private lastHoveredIdx: number | null = null;
  private diceAnim: DiceAnim | null = null;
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
  private readonly plinthGeo: THREE.BoxGeometry;
  private readonly hotelPlinthGeo: THREE.BoxGeometry;
  private readonly flagBaseGeo: THREE.CylinderGeometry;
  private readonly flagPoleGeo: THREE.CylinderGeometry;
  private readonly flagFinialGeo: THREE.SphereGeometry;
  private readonly flagClothGeo: THREE.ShapeGeometry;
  private readonly fallbackUmbrellaCanopyGeo: THREE.ConeGeometry;
  private readonly fallbackUmbrellaPoleGeo: THREE.CylinderGeometry;
  private readonly flagBaseMat: THREE.MeshStandardMaterial;
  private readonly flagPoleMat: THREE.MeshStandardMaterial;
  private readonly goldTrimMat: THREE.MeshStandardMaterial;
  private readonly lanternGlowMat: THREE.MeshStandardMaterial;
  private readonly whiteStripeMat: THREE.MeshStandardMaterial;
  private readonly mortgageMat: THREE.MeshBasicMaterial;
  private readonly tokenRingGeo: THREE.RingGeometry;
  private readonly rippleGeo: THREE.RingGeometry;
  private readonly festivalInnerMat: THREE.MeshBasicMaterial;
  private readonly glitterStarMat: THREE.SpriteMaterial;
  private readonly festivalBadgeMat: THREE.SpriteMaterial;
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
    private readonly onAutoDegrade?: () => void,
  ) {
    this.ultraLight = initialUltraLight;
    this.scene = new THREE.Scene();

    // Xoay bàn cờ Hình Thoi 45° chuẩn chiều kim đồng hồ
    this.boardRoot.rotation.y = -Math.PI / 4;
    this.scene.add(this.boardRoot);

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    // FOV 21° & góc nghiêng 27.5° giúp đường chéo ngang rộng bề thế, fit sát màn hình hơn
    this.camera = new THREE.PerspectiveCamera(21, width / height, 1, 220);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !initialUltraLight,
      alpha: true,
      stencil: false,
      powerPreference: 'low-power',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(initialUltraLight ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = !initialUltraLight;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = !initialUltraLight;
    this.maxAniso = this.renderer.capabilities.getMaxAnisotropy() || 8;
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    // Ánh sáng studio 3 điểm cân bằng, trong trẻo (không cháy sáng, tạo khối 3D rõ nét)
    const hemi = new THREE.HemisphereLight('#ffffff', '#38bdf8', 0.92);
    this.scene.add(hemi);

    this.dirLight = new THREE.DirectionalLight('#fff8eb', 1.55);
    this.dirLight.position.set(12, 24, 14);
    this.dirLight.castShadow = !initialUltraLight;
    this.dirLight.shadow.mapSize.set(2048, 2048);
    this.dirLight.shadow.camera.near = 6;
    this.dirLight.shadow.camera.far = 58;
    const d = 12.6;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0004;
    this.dirLight.shadow.normalBias = 0.02;
    this.scene.add(this.dirLight);

    const fillLight = new THREE.DirectionalLight('#7dd3fc', 0.35);
    fillLight.position.set(-14, 9, -12);
    this.scene.add(fillLight);

    // Shared geometries & materials
    this.fallbackHouseGeo = new THREE.BoxGeometry(0.68, 0.56, 0.68);
    this.fallbackHotelGeo = new THREE.BoxGeometry(0.84, 1.32, 0.8);
    this.fallbackHouseMat = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.55 });
    this.fallbackHotelMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 });
    this.plinthGeo = new THREE.BoxGeometry(0.96, 0.08, 0.96);
    this.hotelPlinthGeo = new THREE.BoxGeometry(1.12, 0.11, 1.12);
    this.flagBaseGeo = new THREE.CylinderGeometry(0.15, 0.19, 0.045, 14);
    this.flagPoleGeo = new THREE.CylinderGeometry(0.025, 0.032, 0.86, 8);
    this.flagFinialGeo = new THREE.SphereGeometry(0.045, 8, 8);
    const flagShape = new THREE.Shape();
    flagShape.moveTo(0, 0.15);
    flagShape.lineTo(0.52, 0);
    flagShape.lineTo(0, -0.15);
    flagShape.closePath();
    this.flagClothGeo = new THREE.ShapeGeometry(flagShape);
    this.fallbackUmbrellaCanopyGeo = new THREE.ConeGeometry(0.36, 0.22, 12);
    this.fallbackUmbrellaPoleGeo = new THREE.CylinderGeometry(0.024, 0.028, 0.44, 8);

    this.flagBaseMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.55, metalness: 0.1 });
    this.flagPoleMat = new THREE.MeshStandardMaterial({ color: '#e7d5b8', roughness: 0.62, metalness: 0.05 });

    this.goldTrimMat = new THREE.MeshStandardMaterial({
      color: '#facc15',
      emissive: '#d97706',
      emissiveIntensity: 0.35,
      roughness: 0.32,
      metalness: 0.35,
    });
    this.lanternGlowMat = new THREE.MeshStandardMaterial({
      color: '#fef08a',
      emissive: '#f59e0b',
      emissiveIntensity: 0.95,
      roughness: 0.25,
    });
    this.whiteStripeMat = new THREE.MeshStandardMaterial({ color: '#fffdf7', roughness: 0.5 });

    this.mortgageMat = new THREE.MeshBasicMaterial({
      color: '#475569',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.tokenRingGeo = new THREE.RingGeometry(0.36, 0.5, 24);
    this.tokenRingGeo.rotateX(-Math.PI / 2);
    this.rippleGeo = new THREE.RingGeometry(0.32, 0.52, 28);
    this.rippleGeo.rotateX(-Math.PI / 2);
    this.festivalInnerMat = new THREE.MeshBasicMaterial({
      color: '#facc15',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });

    const starTex = new THREE.TextureLoader().load('/assets/kenney/particles/star_07.png');
    starTex.colorSpace = THREE.SRGBColorSpace;
    this.glitterStarMat = new THREE.SpriteMaterial({
      map: starTex,
      color: '#fef08a',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.festivalBadgeMat = new THREE.SpriteMaterial({
      map: this.textures.createFestivalBadgeTexture(),
      transparent: true,
      depthWrite: false,
    });

    this.targetMatFestival = new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, opacity: 0.52, depthWrite: false });
    this.targetMatAirport = new THREE.MeshBasicMaterial({ color: '#0ea5e9', transparent: true, opacity: 0.45, depthWrite: false });
    this.targetMatDemolish = new THREE.MeshBasicMaterial({ color: '#dc2626', transparent: true, opacity: 0.55, depthWrite: false });
    this.targetMatBlackout = new THREE.MeshBasicMaterial({ color: '#4f46e5', transparent: true, opacity: 0.54, depthWrite: false });
    this.targetMatForcedGift = new THREE.MeshBasicMaterial({ color: '#9333ea', transparent: true, opacity: 0.52, depthWrite: false });
    this.targetMatForcedSell = new THREE.MeshBasicMaterial({ color: '#ea580c', transparent: true, opacity: 0.54, depthWrite: false });

    this.sharedGeos.push(
      this.fallbackHouseGeo,
      this.fallbackHotelGeo,
      this.plinthGeo,
      this.hotelPlinthGeo,
      this.flagBaseGeo,
      this.flagPoleGeo,
      this.flagFinialGeo,
      this.flagClothGeo,
      this.fallbackUmbrellaCanopyGeo,
      this.fallbackUmbrellaPoleGeo,
      this.tokenRingGeo,
      this.rippleGeo,
    );
    this.sharedMats.push(
      this.fallbackHouseMat,
      this.fallbackHotelMat,
      this.flagBaseMat,
      this.flagPoleMat,
      this.goldTrimMat,
      this.lanternGlowMat,
      this.whiteStripeMat,
      this.mortgageMat,
      this.festivalInnerMat,
      this.glitterStarMat,
      this.festivalBadgeMat,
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
    this.zoo = new ZooEnvironment(this.loader);
    this.outerWorldGroup.add(this.zoo.group);
    this.buildBoardBase();
    this.buildJailCageAndSirens();
    this.buildAirplaneMesh();
    this.buildFestivalRocketMesh();

    // Sân khấu hào quang / spotlight chiến thắng trên quân cờ người vô địch
    const vRingGeo = new THREE.RingGeometry(0.55, 1.05, 32);
    vRingGeo.rotateX(-Math.PI / 2);
    this.victoryRingMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const vRing = new THREE.Mesh(vRingGeo, this.victoryRingMat);
    vRing.position.y = 0.04;

    const vBeamGeo = new THREE.CylinderGeometry(1.15, 0.72, 4.6, 20, 1, true);
    this.victoryBeamMat = new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const vBeam = new THREE.Mesh(vBeamGeo, this.victoryBeamMat);
    vBeam.position.y = 2.3;
    this.victoryStageGroup.add(vRing, vBeam);
    this.victoryStageGroup.visible = false;
    this.boardRoot.add(this.victoryStageGroup);
    this.sharedGeos.push(vRingGeo, vBeamGeo);
    this.sharedMats.push(this.victoryRingMat, this.victoryBeamMat);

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
    this.selectRing.position.y = SURFACE_Y + 0.018;
    this.boardRoot.add(this.selectRing);

    // Vòng sáng & mũi tên người đang tới lượt
    const actGeo = new THREE.RingGeometry(0.44, 0.6, 26);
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
    this.boardRoot.add(this.activeRing);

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
    this.boardRoot.add(this.activeArrow);
    this.sharedGeos.push(selGeo, actGeo, arrowConeGeo);
    this.sharedMats.push(selMat, actMat, arrowMat);

    this.outerWorldGroup.visible = true;
    this.scene.add(this.outerWorldGroup);

    this.centerCityLayer.visible = true;
    this.boardRoot.add(this.centerCityLayer);
    this.landmarkLayer.visible = true;
    this.boardRoot.add(this.landmarkLayer);
    this.boardRoot.add(this.buildingLayer);
    this.boardRoot.add(this.tokenLayer);
    this.boardRoot.add(this.rippleLayer);
    this.boardRoot.add(this.targetLayer);
    this.boardRoot.add(this.jailCageGroup);
    this.boardRoot.add(this.airplaneGroup);
    this.boardRoot.add(this.festivalRocketGroup);

    this.particles = new ParticleSystem();
    this.boardRoot.add(this.particles.group);

    this.festivalAura = new FestivalAuraSystem(this.festivalBadgeMat, initialUltraLight);
    this.boardRoot.add(this.festivalAura.group);

    // 2 xúc xắc 3D lăn trực tiếp trên sân bản đồ Việt Nam trung tâm rồi mờ ẩn gọn
    const dieGeo = new THREE.BoxGeometry(0.84, 0.84, 0.84);
    const dieTex = this.textures.createDiceTextures();
    this.diceMats = FACE_INDEX_TO_VALUE.map(
      (v) =>
        new THREE.MeshStandardMaterial({
          map: dieTex[v - 1],
          roughness: 0.3,
          metalness: 0.02,
          transparent: true,
          opacity: 1,
        }),
    );
    this.sharedGeos.push(dieGeo);
    this.sharedMats.push(...this.diceMats);

    const die1 = new THREE.Mesh(dieGeo, this.diceMats);
    const die2 = new THREE.Mesh(dieGeo, this.diceMats);
    die1.castShadow = true;
    die2.castShadow = true;
    die1.position.set(-0.68, SURFACE_Y + 0.42, 0.68);
    die2.position.set(0.68, SURFACE_Y + 0.42, -0.68);
    die1.quaternion.copy(faceToTopQuaternion(1));
    die2.quaternion.copy(faceToTopQuaternion(6));
    die1.visible = false;
    die2.visible = false;
    this.diceMeshes = [die1, die2];
    this.boardRoot.add(die1, die2);

    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('pointerleave', this.onPointerLeave);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);

    this.fitLockedCamera(width, height);
    void this.loadAllAssets();
    this.startAmbientLoop();
    this.requestRender();
  }

  private fitLockedCamera(width: number, height: number): void {
    const aspect = width / Math.max(height, 1);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    // Góc nghiêng 27.5° / FOV 21°: mở rộng đường chéo ngang Nhà Tù ↔ Sân Bay & kéo gần fit màn hình tối ưu
    const elev = (27.5 * Math.PI) / 180;
    const vFov = (this.camera.fov * Math.PI) / 180;
    const tanV = Math.tan(vFov / 2);
    const tanH = tanV * aspect;

    const halfH = 6.5;
    const halfW = 12.0;
    const distV = halfH / tanV;
    const distH = halfW / tanH;
    const dist = Math.max(distV, distH);

    const targetY = 0;
    const targetZ = 0.9;
    this.camera.position.set(0, targetY + dist * Math.sin(elev), targetZ + dist * Math.cos(elev));
    this.camera.lookAt(0, targetY, targetZ);
    this.camera.updateMatrixWorld(true);
    this.boardRoot.updateMatrixWorld(true);

    this.rebuildTileScreenCache();
  }

  private rebuildTileScreenCache(): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const w = rect.width || Math.max(this.container.clientWidth, 320);
    const h = rect.height || Math.max(this.container.clientHeight, 240);
    for (let i = 0; i < BOARD_SIZE; i++) {
      const l = this.tileLayouts[i];
      if (!l) {
        this.tileScreenCache[i] = null;
        continue;
      }
      this._tmpVecA.set(l.x, SURFACE_Y + 0.55, l.z);
      this.boardRoot.localToWorld(this._tmpVecA);
      this._tmpVecA.project(this.camera);
      this.tileScreenCache[i] = {
        x: rect.left + (this._tmpVecA.x * 0.5 + 0.5) * w,
        y: rect.top + (-this._tmpVecA.y * 0.5 + 0.5) * h,
      };
    }
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.requestRender();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden || this.paused) {
      this.stopAmbientLoop();
    } else {
      this.startAmbientLoop();
      this.requestRender();
    }
  };

  private buildOuterOcean(): void {
    // Mặt nước xanh ngọc trong trẻo phủ nền toàn màn hình
    const oceanGeo = new THREE.PlaneGeometry(140, 140);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanTex = this.textures.createOceanTexture();
    const oceanMat = new THREE.MeshStandardMaterial({
      map: oceanTex,
      roughness: 0.34,
      metalness: 0.04,
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.y = -0.62;
    ocean.receiveShadow = false;
    this.outerWorldGroup.add(ocean);

    // Viền bọt biển trắng mảnh theo hình thoi quanh chân bàn cờ
    const foamShape = createRoundedSlabShape(8.62, 8.62, 1.18);
    const foamHole = createRoundedSlabShape(7.72, 7.72, 0.92);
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
    this.seaFoamMesh.rotation.y = -Math.PI / 4;
    this.seaFoamMesh.position.y = -0.58;
    this.outerWorldGroup.add(this.seaFoamMesh);

    this.sharedGeos.push(oceanGeo, foamGeo);
    this.sharedMats.push(oceanMat, foamMat);
  }

  private buildJailCageAndSirens(): void {
    const l = this.tileLayouts[JAIL_INDEX];
    this.jailCageGroup.position.set(l.x, SURFACE_Y, l.z);
    const barMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.45, roughness: 0.45 });
    const barGeo = new THREE.CylinderGeometry(0.045, 0.045, 1.48, 6);
    const topGeo = new THREE.BoxGeometry(1.42, 0.1, 1.42);
    const lockBodyGeo = new THREE.BoxGeometry(0.28, 0.24, 0.12);
    const lockShackleGeo = new THREE.TorusGeometry(0.085, 0.025, 6, 12, Math.PI);
    this.sharedMats.push(barMat);
    this.sharedGeos.push(barGeo, topGeo, lockBodyGeo, lockShackleGeo);

    const roof = new THREE.Mesh(topGeo, barMat);
    roof.position.y = 1.46;
    this.jailCageGroup.add(roof);

    const offsets = [-0.6, -0.3, 0, 0.3, 0.6];
    for (const o of offsets) {
      const b1 = new THREE.Mesh(barGeo, barMat);
      b1.position.set(o, 0.72, 0.62);
      const b2 = new THREE.Mesh(barGeo, barMat);
      b2.position.set(o, 0.72, -0.62);
      const b3 = new THREE.Mesh(barGeo, barMat);
      b3.position.set(0.62, 0.72, o);
      const b4 = new THREE.Mesh(barGeo, barMat);
      b4.position.set(-0.62, 0.72, o);
      this.jailCageGroup.add(b1, b2, b3, b4);
    }

    // Ổ khóa vàng 3D nổi bật trước lồng sắt
    const lockBody = new THREE.Mesh(lockBodyGeo, this.goldTrimMat);
    lockBody.position.set(0, 0.68, 0.68);
    const lockShackle = new THREE.Mesh(lockShackleGeo, this.whiteStripeMat);
    lockShackle.position.set(0, 0.8, 0.68);
    this.jailCageGroup.add(lockBody, lockShackle);

    this.jailCageGroup.visible = false;
  }

  /** Máy bay 3D phong cách low-poly đồng bộ đồ họa Kenney (dùng cho Sân Bay bay vòng cung) */
  private buildAirplaneMesh(): void {
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, metalness: 0.08 });
    const accentMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.38, metalness: 0.06 });
    const tipMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.4 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.2, metalness: 0.3 });

    const fuselageGeo = new THREE.CylinderGeometry(0.28, 0.22, 1.55, 10);
    fuselageGeo.rotateX(Math.PI / 2);
    const fuselage = new THREE.Mesh(fuselageGeo, bodyMat);
    fuselage.castShadow = true;

    const noseGeo = new THREE.SphereGeometry(0.28, 10, 8);
    const nose = new THREE.Mesh(noseGeo, accentMat);
    nose.scale.set(1, 0.9, 1.15);
    nose.position.z = 0.74;

    const cockpitGeo = new THREE.BoxGeometry(0.36, 0.2, 0.44);
    const cockpit = new THREE.Mesh(cockpitGeo, glassMat);
    cockpit.position.set(0, 0.2, 0.36);

    const wingGeo = new THREE.BoxGeometry(2.35, 0.09, 0.56);
    const wing = new THREE.Mesh(wingGeo, accentMat);
    wing.position.set(0, -0.02, 0.08);
    wing.castShadow = true;

    const tipGeo = new THREE.BoxGeometry(0.28, 0.11, 0.58);
    const tipL = new THREE.Mesh(tipGeo, tipMat);
    tipL.position.set(-1.12, -0.01, 0.08);
    const tipR = new THREE.Mesh(tipGeo, tipMat);
    tipR.position.set(1.12, -0.01, 0.08);

    const tailWingGeo = new THREE.BoxGeometry(0.95, 0.07, 0.34);
    const tailWing = new THREE.Mesh(tailWingGeo, bodyMat);
    tailWing.position.set(0, 0.04, -0.66);

    const finGeo = new THREE.BoxGeometry(0.08, 0.48, 0.38);
    const fin = new THREE.Mesh(finGeo, tipMat);
    fin.position.set(0, 0.28, -0.64);

    const propGroup = new THREE.Group();
    propGroup.position.set(0, 0, 1.06);
    const bladeGeo = new THREE.BoxGeometry(0.76, 0.08, 0.04);
    const b1 = new THREE.Mesh(bladeGeo, tipMat);
    const b2 = new THREE.Mesh(bladeGeo, tipMat);
    b2.rotation.z = Math.PI / 2;
    propGroup.add(b1, b2);
    this.airplanePropeller = propGroup;

    this.airplaneGroup.add(fuselage, nose, cockpit, wing, tipL, tipR, tailWing, fin, propGroup);
    this.airplaneGroup.visible = false;

    this.sharedGeos.push(fuselageGeo, noseGeo, cockpitGeo, wingGeo, tipGeo, tailWingGeo, finGeo, bladeGeo);
    this.sharedMats.push(bodyMat, accentMat, tipMat, glassMat);
  }

  /** Đèn lồng pháo hoa 3D bắn vòng cung từ ô Lễ Hội (16) tới nhà mục tiêu */
  private buildFestivalRocketMesh(): void {
    const orbGeo = new THREE.SphereGeometry(0.24, 10, 8);
    const haloGeo = new THREE.RingGeometry(0.28, 0.46, 16);
    const orb = new THREE.Mesh(orbGeo, this.lanternGlowMat);
    const halo = new THREE.Mesh(haloGeo, this.festivalInnerMat);
    this.festivalRocketGroup.add(orb, halo);
    this.festivalRocketGroup.visible = false;
    this.sharedGeos.push(orbGeo, haloGeo);
  }

  private buildBoardBase(): void {
    // 1) Đế bàn cờ 2 tầng cao cấp (tầng trên trắng kem, tầng dưới xanh ngọc đậm + chỉ vàng mảnh) nổi trên mặt nước
    const baseShape = createRoundedSlabShape(7.72, 7.72, 0.88);
    const baseGeo = new THREE.ExtrudeGeometry(baseShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.08,
      bevelSegments: 2,
    });
    baseGeo.rotateX(Math.PI / 2);
    const baseMat = new THREE.MeshStandardMaterial({ color: '#fffbf2', roughness: 0.45, metalness: 0.03 });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = -0.01;
    baseMesh.receiveShadow = true;
    this.boardRoot.add(baseMesh);

    const skirtShape = createRoundedSlabShape(7.84, 7.84, 0.92);
    const skirtGeo = new THREE.ExtrudeGeometry(skirtShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.05,
      bevelSegments: 2,
    });
    skirtGeo.rotateX(Math.PI / 2);
    const skirtMat = new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.5, metalness: 0.08 });
    const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
    skirtMesh.position.y = -0.28;
    this.boardRoot.add(skirtMesh);

    const goldRingShape = createRoundedSlabShape(7.89, 7.89, 0.94);
    const goldRingGeo = new THREE.ExtrudeGeometry(goldRingShape, { depth: 0.045, bevelEnabled: false });
    goldRingGeo.rotateX(Math.PI / 2);
    const goldRingMesh = new THREE.Mesh(goldRingGeo, this.goldTrimMat);
    goldRingMesh.position.y = -0.25;
    this.boardRoot.add(goldRingMesh);

    // Bóng đổ mềm dưới chân bàn cờ nổi trên mặt biển
    const dropShadowGeo = new THREE.PlaneGeometry(17.2, 17.2);
    dropShadowGeo.rotateX(-Math.PI / 2);
    const dropShadowMat = new THREE.MeshBasicMaterial({
      color: '#082f49',
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    const dropShadowMesh = new THREE.Mesh(dropShadowGeo, dropShadowMat);
    dropShadowMesh.position.set(0.32, -0.59, 0.32);
    this.boardRoot.add(dropShadowMesh);

    this.sharedGeos.push(skirtGeo, goldRingGeo, dropShadowGeo);
    this.sharedMats.push(skirtMat, dropShadowMat);

    // 2) Đường viền tách ô màu nâu gỗ mảnh sắc nét
    const grooveGeo = new THREE.PlaneGeometry(14.84, 14.84);
    grooveGeo.rotateX(-Math.PI / 2);
    const grooveMat = new THREE.MeshStandardMaterial({ color: '#5c4330', roughness: 0.88 });
    const grooveMesh = new THREE.Mesh(grooveGeo, grooveMat);
    grooveMesh.position.y = 0.02;
    grooveMesh.receiveShadow = true;
    this.boardRoot.add(grooveMesh);

    // 3) Lòng trung tâm phẳng SẠCH ĐẸP vẽ Bản đồ Việt Nam cách điệu (1024×1024)
    const centerGeo = new THREE.PlaneGeometry(CENTER_SIZE, CENTER_SIZE);
    centerGeo.rotateX(-Math.PI / 2);
    const centerTex = this.textures.createCenterTexture(this.ultraLight ? 2 : 4);
    const centerMat = new THREE.MeshStandardMaterial({ map: centerTex, roughness: 0.78 });
    this.centerMat = centerMat;
    const centerMesh = new THREE.Mesh(centerGeo, centerMat);
    centerMesh.position.y = SURFACE_Y - 0.04;
    centerMesh.receiveShadow = true;
    this.boardRoot.add(centerMesh);

    // 4) 32 khối gạch đúc nổi bo cạnh gọn gàng
    const regShape = createRoundedSlabShape((TILE_W - 0.05) / 2, (TILE_D - 0.05) / 2, 0.07);
    const regularGeo = new THREE.ExtrudeGeometry(regShape, {
      depth: TILE_H - 0.05,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 1,
    });
    regularGeo.rotateX(Math.PI / 2);
    regularGeo.translate(0, (TILE_H - 0.05) / 2, 0);

    const corShape = createRoundedSlabShape((CORNER - 0.05) / 2, (CORNER - 0.05) / 2, 0.11);
    const cornerGeo = new THREE.ExtrudeGeometry(corShape, {
      depth: TILE_H - 0.05,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 1,
    });
    cornerGeo.rotateX(Math.PI / 2);
    cornerGeo.translate(0, (TILE_H - 0.05) / 2, 0);

    const regularSideMat = new THREE.MeshStandardMaterial({ color: '#f5ebd8', roughness: 0.68 });
    const regularTopPlaneGeo = new THREE.PlaneGeometry(TILE_W - 0.07, TILE_D - 0.07);
    regularTopPlaneGeo.rotateX(-Math.PI / 2);
    const cornerTopPlaneGeo = new THREE.PlaneGeometry(CORNER - 0.07, CORNER - 0.07);
    cornerTopPlaneGeo.rotateX(-Math.PI / 2);
    const mortgageRegularGeo = new THREE.PlaneGeometry(TILE_W - 0.08, TILE_D - 0.08);
    mortgageRegularGeo.rotateX(-Math.PI / 2);
    const targetCornerGeo = new THREE.PlaneGeometry(CORNER - 0.08, CORNER - 0.08);
    targetCornerGeo.rotateX(-Math.PI / 2);

    this.sharedGeos.push(
      baseGeo,
      grooveGeo,
      centerGeo,
      regularGeo,
      cornerGeo,
      regularTopPlaneGeo,
      cornerTopPlaneGeo,
      mortgageRegularGeo,
      targetCornerGeo,
    );
    this.sharedMats.push(baseMat, grooveMat, centerMat, regularSideMat);

    for (let i = 0; i < BOARD_SIZE; i++) {
      const layout = computeTileLayout(i);
      this.tileLayouts.push(layout);

      const tileGroup = new THREE.Group();
      tileGroup.position.set(layout.x, 0, layout.z);
      tileGroup.rotation.y = layout.rotY;

      const body = new THREE.Mesh(layout.isCorner ? cornerGeo : regularGeo, regularSideMat);
      body.receiveShadow = true;
      body.castShadow = false;
      body.userData.cellIndex = i;
      tileGroup.add(body);
      this.tilePickMeshes.push(body);

      const topTex = this.textures.createTileTexture(BOARD[i], this.ultraLight ? 2 : this.maxAniso);
      const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.68, metalness: 0.01 });
      this.sharedMats.push(topMat);
      this.tileTopMats.set(i, topMat);
      if (BEACH_CELLS.has(i)) this.beachTexOwnerKey.set(i, '');

      const topMesh = new THREE.Mesh(layout.isCorner ? cornerTopPlaneGeo : regularTopPlaneGeo, topMat);
      topMesh.position.y = SURFACE_Y + 0.002;
      topMesh.receiveShadow = true;
      topMesh.userData.cellIndex = i;
      tileGroup.add(topMesh);
      this.tilePickMeshes.push(topMesh);

      const tMesh = new THREE.Mesh(layout.isCorner ? targetCornerGeo : mortgageRegularGeo, this.targetMatAirport);
      tMesh.position.y = SURFACE_Y + 0.032;
      tMesh.visible = false;
      tileGroup.add(tMesh);
      this.targetHighlights.set(i, tMesh);

      if (isOwnable(i)) {
        const mortMesh = new THREE.Mesh(mortgageRegularGeo, this.mortgageMat);
        mortMesh.position.y = SURFACE_Y + 0.015;
        mortMesh.visible = false;
        tileGroup.add(mortMesh);
        this.mortgageOverlays.set(i, mortMesh);
      }

      this.boardRoot.add(tileGroup);
    }
  }

  private async loadAllAssets(): Promise<void> {
    await this.textures.preloadAssets();
    if (this.disposed) return;

    this.refreshTileTextures();

    const entries = Object.entries(WORLD_MODEL_PATHS) as [WorldModelKey, string][];
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const gltf = await this.loader.loadAsync(url);
          if (this.disposed) return;
          const targetSize =
            key === 'house1' || key === 'house2' || key === 'house3' || key === 'house4'
              ? 1.12
              : key === 'hotel' || key === 'hotelLuxury' || key === 'hotelAlt' || key === 'hotelE'
                ? 1.78
                : key === 'commercialA'
                  ? 1.24
                  : key === 'parasolA' || key === 'parasolB'
                    ? 0.56
                    : key === 'awningWide'
                      ? 0.88
                      : key === 'airportBldg' || key === 'jailBldg'
                        ? 0.82
                        : key === 'treePalmTall'
                          ? 1.08
                          : key === 'treePalmBend' || key === 'treePalmShort'
                            ? 0.78
                            : key === 'lilyLarge'
                              ? 0.8
                              : 0.34;
          const noShadow = key === 'lilyLarge' || key === 'flowerYellow' || key === 'flowerRed' || key === 'flowerPurple';
          this.worldPrototypes.set(key, normalizePrototype(gltf.scene, targetSize, { castShadow: !noShadow }));
        } catch (err) {
          console.warn('[BoardScene] World model load skipped:', key, err);
        }
      }),
    );

    if (this.disposed) return;
    this.assetsReady = true;
    this.buildCenterCity();
    this.buildSpecialCornerLandmarks();
    void this.zoo.loadAll().then(() => {
      if (!this.disposed) {
        if (this.ultraLight) this.zoo.resetPose();
        this.requestRender();
      }
    });
    this.buildingGroups.clear();
    this.buildingLayer.clear();
    if (this.lastState) {
      for (const pl of this.lastState.players) this.ensurePetLoaded(pl.token);
      this.syncState(this.lastState);
    }
    if (!this.ultraLight) this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  /** Lazy-load chỉ những con vật đang tham gia trận đấu */
  ensurePetLoaded(key: TokenKey): void {
    if (this.disposed || this.petPrototypes.has(key) || this.petLoading.has(key)) return;
    this.petLoading.add(key);
    const info = getPetById(key);
    this.loader.load(
      info.modelPath,
      (gltf) => {
        this.petLoading.delete(key);
        if (this.disposed) return;
        const proto = normalizePrototype(gltf.scene, 1.08, { castShadow: true });
        this.petPrototypes.set(key, proto);
        for (const tv of this.tokens.values()) {
          if (tv.tokenKey === key) {
            tv.bodyHolder.clear();
            tv.bodyHolder.add(proto.clone(true));
          }
        }
        if (!this.ultraLight) this.renderer.shadowMap.needsUpdate = true;
        this.requestRender();
      },
      undefined,
      (err) => {
        this.petLoading.delete(key);
        console.warn('[BoardScene] Pet model skipped:', key, err);
      },
    );
  }

  private refreshTileTextures(): void {
    const anisotropy = this.ultraLight ? 2 : this.maxAniso;
    for (let i = 0; i < BOARD_SIZE; i++) {
      const topMesh = this.tilePickMeshes[i * 2 + 1];
      if (!topMesh) continue;
      const mat = topMesh.material as THREE.MeshStandardMaterial;
      const pr = this.lastState?.props[i];
      const ownerColor =
        BEACH_CELLS.has(i) && pr?.owner
          ? this.lastState?.players.find((pl) => pl.id === pr.owner)?.color ?? null
          : null;
      mat.map = this.textures.createTileTexture(BOARD[i], anisotropy, true, ownerColor);
      mat.needsUpdate = true;
      if (BEACH_CELLS.has(i)) this.beachTexOwnerKey.set(i, ownerColor ?? '');
    }
    if (this.centerMat) {
      const prev = this.centerMat.map;
      this.centerMat.map = this.textures.createCenterTexture(anisotropy);
      this.centerMat.needsUpdate = true;
      prev?.dispose();
    }
    const prevBadge = this.festivalBadgeMat.map;
    this.festivalBadgeMat.map = this.textures.createFestivalBadgeTexture(true);
    this.festivalBadgeMat.needsUpdate = true;
    if (prevBadge && prevBadge !== this.festivalBadgeMat.map) prevBadge.dispose();
    this.requestRender();
  }

  private place(parent: THREE.Group, key: WorldModelKey, x: number, y: number, z: number, rotY = 0, scale = 1): THREE.Group | null {
    const proto = this.worldPrototypes.get(key);
    if (!proto) return null;
    const obj = proto.clone(true);
    obj.position.set(x, y, z);
    obj.rotation.y = rotY;
    if (scale !== 1) obj.scale.multiplyScalar(scale);
    parent.add(obj);
    return obj;
  }

  private placeInstanced(
    parent: THREE.Group,
    key: WorldModelKey,
    items: Array<{ x: number; y: number; z: number; rotY?: number; scale?: number }>,
  ): void {
    if (items.length === 0) return;
    const proto = this.worldPrototypes.get(key);
    if (!proto) return;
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
      im.castShadow = false;
      im.receiveShadow = false;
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

  /** Dựng Thành Phố 3D thu nhỏ ở 4 góc phần tư trung tâm, chừa trống quảng trường tròn lăn xúc xắc */
  private buildCenterCity(): void {
    this.centerCityLayer.clear();
    const y = SURFACE_Y - 0.04;

    // Khu Bắc (Cao ốc trung tâm)
    this.place(this.centerCityLayer, 'hotelLuxury', -2.55, y, -2.55, Math.PI * 0.25, 0.84);
    this.place(this.centerCityLayer, 'hotelE', -3.55, y, -2.15, 0, 0.76);
    this.place(this.centerCityLayer, 'hotelAlt', -2.15, y, -3.5, Math.PI * 0.5, 0.72);
    this.place(this.centerCityLayer, 'commercialA', -3.55, y, -3.45, Math.PI * 0.25, 0.8);

    // Khu Đông (Thương mại & Nghỉ dưỡng)
    this.place(this.centerCityLayer, 'hotel', 2.6, y, -2.55, -Math.PI * 0.25, 0.82);
    this.place(this.centerCityLayer, 'commercialA', 3.55, y, -2.1, -Math.PI * 0.5, 0.78);
    this.place(this.centerCityLayer, 'house4', 2.15, y, -3.5, 0, 0.8);
    this.place(this.centerCityLayer, 'awningWide', 3.45, y, -3.45, Math.PI * 0.75, 0.82);
    this.place(this.centerCityLayer, 'parasolA', 2.75, y, -3.75, 0.4, 0.8);

    // Khu Tây (Khu Dân cư)
    this.place(this.centerCityLayer, 'house3', -2.65, y, 2.6, Math.PI * 0.25, 0.84);
    this.place(this.centerCityLayer, 'house2', -3.6, y, 2.05, Math.PI * 0.5, 0.78);
    this.place(this.centerCityLayer, 'house1', -2.1, y, 3.55, Math.PI, 0.78);
    this.place(this.centerCityLayer, 'commercialA', -3.55, y, 3.45, Math.PI * 0.5, 0.76);

    // Khu Nam (Công viên & phố thấp tầng phía gần camera để không che ô cạnh trên)
    this.place(this.centerCityLayer, 'house1', 2.75, y, 2.75, -Math.PI * 0.25, 0.76);
    this.place(this.centerCityLayer, 'house2', 3.65, y, 2.1, -Math.PI * 0.5, 0.72);
    this.place(this.centerCityLayer, 'awningWide', 2.2, y, 3.55, -Math.PI * 0.25, 0.78);
    this.place(this.centerCityLayer, 'parasolB', 3.35, y, 3.45, -0.5, 0.8);

    // Cây dừa, bụi cây & hoa công viên (ngoài vòng xoay r >= 2.25)
    this.placeInstanced(this.centerCityLayer, 'treePalmTall', [
      { x: -1.65, y, z: -2.05, rotY: 0.4, scale: 0.78 },
      { x: 2.05, y, z: -1.65, rotY: 1.5, scale: 0.74 },
      { x: -4.15, y, z: -1.35, rotY: 2.2, scale: 0.72 },
      { x: 4.15, y, z: 1.35, rotY: 0.9, scale: 0.68 },
    ]);
    this.placeInstanced(this.centerCityLayer, 'treePalmShort', [
      { x: -2.05, y, z: 1.75, rotY: 0.8, scale: 0.82 },
      { x: 1.75, y, z: 2.15, rotY: 2.1, scale: 0.8 },
      { x: -1.35, y, z: 4.15, rotY: 1.1, scale: 0.76 },
      { x: 1.45, y, z: -4.15, rotY: 2.6, scale: 0.76 },
    ]);
    this.placeInstanced(this.centerCityLayer, 'treePalmBend', [
      { x: 4.1, y, z: -2.95, rotY: -0.7, scale: 0.74 },
      { x: -4.1, y, z: 2.95, rotY: 2.4, scale: 0.74 },
    ]);
    this.placeInstanced(this.centerCityLayer, 'bush', [
      { x: -1.9, y, z: -4.05, scale: 0.78 },
      { x: 1.9, y, z: 4.05, scale: 0.76 },
      { x: -4.05, y, z: 1.65, scale: 0.74 },
      { x: 4.05, y, z: -1.55, scale: 0.74 },
      { x: -2.65, y, z: -1.45, scale: 0.68 },
      { x: 2.65, y, z: 1.55, scale: 0.68 },
    ]);
    this.placeInstanced(this.centerCityLayer, 'flowerYellow', [
      { x: -2.9, y, z: -1.45, scale: 0.88 },
      { x: 2.9, y, z: -1.45, scale: 0.88 },
      { x: -1.55, y, z: 3.15, scale: 0.84 },
      { x: 1.55, y, z: 3.15, scale: 0.84 },
    ]);
    this.placeInstanced(this.centerCityLayer, 'flowerRed', [
      { x: -1.55, y, z: -3.05, scale: 0.84 },
      { x: 1.55, y, z: -3.05, scale: 0.84 },
      { x: -3.15, y, z: 1.55, scale: 0.84 },
      { x: 3.15, y, z: 1.55, scale: 0.84 },
    ]);
    this.placeInstanced(this.centerCityLayer, 'flowerPurple', [
      { x: -3.85, y, z: -1.55, scale: 0.86 },
      { x: 3.85, y, z: 1.55, scale: 0.86 },
      { x: -1.55, y, z: 3.85, scale: 0.86 },
      { x: 1.55, y, z: -3.85, scale: 0.86 },
    ]);
  }

  private buildSpecialCornerLandmarks(): void {
    this.landmarkLayer.clear();
    this.startLeds.length = 0;
    this.runwayLights.length = 0;
    this.festivalLanterns.length = 0;
    this.festivalCornerRings.length = 0;

    // 1) Ô 0 — XUẤT PHÁT: Cổng chào vàng rực đặt NGAY GIỮA Ô
    const st = this.tileLayouts[START_INDEX];
    const startArch = new THREE.Group();
    startArch.position.set(st.x, SURFACE_Y, st.z);
    startArch.rotation.y = Math.PI / 4;
    const pillarGeo = new THREE.CylinderGeometry(0.095, 0.125, 1.2, 8);
    const beamGeo = new THREE.BoxGeometry(1.26, 0.18, 0.2);
    const p1 = new THREE.Mesh(pillarGeo, this.goldTrimMat);
    p1.position.set(-0.52, 0.6, 0);
    const p2 = new THREE.Mesh(pillarGeo, this.goldTrimMat);
    p2.position.set(0.52, 0.6, 0);
    const beam = new THREE.Mesh(beamGeo, this.goldTrimMat);
    beam.position.set(0, 1.2, 0);
    startArch.add(p1, p2, beam);
    const ledGeo = new THREE.SphereGeometry(0.068, 8, 8);
    for (let k = 0; k < 5; k++) {
      const m = new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#f59e0b', emissiveIntensity: 0.6 });
      this.sharedMats.push(m);
      this.startLeds.push(m);
      const b = new THREE.Mesh(ledGeo, m);
      b.position.set(-0.44 + k * 0.22, 1.33, 0);
      startArch.add(b);
    }
    this.landmarkLayer.add(startArch);

    // 2) Ô 8 — NHÀ TÙ: Trạm gác + đèn cảnh báo đỏ-xanh ngay GIỮA Ô
    const jl = this.tileLayouts[JAIL_INDEX];
    this.place(this.landmarkLayer, 'jailBldg', jl.x, SURFACE_Y, jl.z, Math.PI / 4, 1.06);
    const sirenGeo = new THREE.SphereGeometry(0.12, 8, 8);
    this.jailSirenRed = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 0.9 });
    this.jailSirenBlue = new THREE.MeshStandardMaterial({ color: '#3b82f6', emissive: '#3b82f6', emissiveIntensity: 0.25 });
    const sr = new THREE.Mesh(sirenGeo, this.jailSirenRed);
    sr.position.set(jl.x - 0.14, SURFACE_Y + 0.86, jl.z - 0.14);
    const sb = new THREE.Mesh(sirenGeo, this.jailSirenBlue);
    sb.position.set(jl.x + 0.14, SURFACE_Y + 0.86, jl.z + 0.14);
    this.landmarkLayer.add(sr, sb);

    // 3) Ô 16 — LỄ HỘI: Lung linh, rực rỡ sắc màu với mái che, 2 vòng hào quang sàn, 8 đèn lồng, dây cờ tam giác & 8 sao lấp lánh
    const fs = this.tileLayouts[FESTIVAL_INDEX];
    this.place(this.landmarkLayer, 'awningWide', fs.x, SURFACE_Y, fs.z, Math.PI / 4, 1.24);

    // 2 vòng hào quang đồng tâm phát sáng dưới chân ô Lễ Hội
    const fRingInnerGeo = new THREE.RingGeometry(0.76, 0.94, 32);
    fRingInnerGeo.rotateX(-Math.PI / 2);
    const fRingOuterGeo = new THREE.RingGeometry(1.0, 1.16, 32);
    fRingOuterGeo.rotateX(-Math.PI / 2);
    const fRingInnerMat = new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.88, depthWrite: false });
    const fRingOuterMat = new THREE.MeshBasicMaterial({ color: '#ec4899', transparent: true, opacity: 0.72, depthWrite: false });
    const fRingInner = new THREE.Mesh(fRingInnerGeo, fRingInnerMat);
    fRingInner.position.set(fs.x, SURFACE_Y + 0.036, fs.z);
    const fRingOuter = new THREE.Mesh(fRingOuterGeo, fRingOuterMat);
    fRingOuter.position.set(fs.x, SURFACE_Y + 0.034, fs.z);
    this.festivalCornerRings.push(fRingInner, fRingOuter);
    this.landmarkLayer.add(fRingInner, fRingOuter);

    // 8 đèn lồng đa sắc bay lơ lửng + 8 cờ tam giác sắc màu quanh vành
    const lanGeo = new THREE.SphereGeometry(0.15, 10, 8);
    const pennantGeo = new THREE.ConeGeometry(0.11, 0.24, 3);
    pennantGeo.rotateX(Math.PI);
    const lanColors = ['#fde047', '#f472b6', '#fb923c', '#a78bfa', '#38bdf8', '#4ade80', '#fb7185', '#facc15'];
    lanColors.forEach((col, i) => {
      const m = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.98 });
      this.sharedMats.push(m);
      const sp = new THREE.Mesh(lanGeo, m);
      sp.scale.set(1, 1.24, 1);
      const ang = (i / lanColors.length) * Math.PI * 2 + Math.PI / 8;
      const r = i % 2 === 0 ? 0.62 : 0.78;
      sp.position.set(fs.x + Math.cos(ang) * r, SURFACE_Y + 1.2 + (i % 2) * 0.22, fs.z + Math.sin(ang) * r);
      this.festivalLanterns.push(sp);
      this.landmarkLayer.add(sp);

      const pen = new THREE.Mesh(pennantGeo, m);
      pen.position.set(fs.x + Math.cos(ang) * 0.88, SURFACE_Y + 0.82, fs.z + Math.sin(ang) * 0.88);
      pen.rotation.y = -ang;
      this.landmarkLayer.add(pen);
    });

    const cornerStars = new THREE.Group();
    cornerStars.position.set(fs.x, SURFACE_Y + 1.38, fs.z);
    for (let s = 0; s < 8; s++) {
      const starCol = lanColors[s % lanColors.length];
      const sm = new THREE.SpriteMaterial({
        map: this.glitterStarMat.map,
        color: starCol,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.sharedMats.push(sm);
      const sp = new THREE.Sprite(sm);
      const ang = (s / 8) * Math.PI * 2;
      sp.position.set(Math.cos(ang) * (0.72 + (s % 2) * 0.22), (s % 3) * 0.24, Math.sin(ang) * (0.72 + (s % 2) * 0.22));
      sp.scale.setScalar(s % 2 === 0 ? 0.44 : 0.32);
      cornerStars.add(sp);
    }
    cornerStars.visible = !this.ultraLight;
    this.festivalCornerStars = cornerStars;
    this.landmarkLayer.add(cornerStars);
    this.sharedGeos.push(fRingInnerGeo, fRingOuterGeo, pennantGeo);
    this.sharedMats.push(fRingInnerMat, fRingOuterMat);

    // 4) Ô 24 — SÂN BAY: Nhà ga ngay GIỮA Ô + đài kiểm soát bên cánh & đèn đường băng
    const ap = this.tileLayouts[AIRPORT_INDEX];
    this.place(this.landmarkLayer, 'airportBldg', ap.x, SURFACE_Y, ap.z, Math.PI / 4, 1.06);
    const towerGeo = new THREE.CylinderGeometry(0.09, 0.13, 1.08, 8);
    const tower = new THREE.Mesh(towerGeo, this.whiteStripeMat);
    tower.position.set(ap.x + 0.42, SURFACE_Y + 0.54, ap.z - 0.42);
    this.airportTowerBeacon = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0ea5e9', emissiveIntensity: 1.0 });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), this.airportTowerBeacon);
    beacon.position.set(ap.x + 0.42, SURFACE_Y + 1.14, ap.z - 0.42);
    this.landmarkLayer.add(tower, beacon);
    for (let k = 0; k < 5; k++) {
      const m = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0ea5e9', emissiveIntensity: 0.45 });
      this.sharedMats.push(m);
      this.runwayLights.push(m);
      const led = new THREE.Mesh(ledGeo, m);
      led.position.set(ap.x - 0.68 + k * 0.34, SURFACE_Y + 0.08, ap.z + 0.84);
      this.landmarkLayer.add(led);
    }

    this.sharedGeos.push(pillarGeo, beamGeo, ledGeo, sirenGeo, lanGeo, towerGeo);
    this.sharedMats.push(this.jailSirenRed, this.jailSirenBlue, this.airportTowerBeacon);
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

    const proto = this.petPrototypes.get(tokenKey);
    if (proto) {
      bodyHolder.add(proto.clone(true));
    } else {
      const bodyGeo = new THREE.SphereGeometry(0.34, 12, 10);
      const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45 });
      this.sharedGeos.push(bodyGeo);
      this.sharedMats.push(bodyMat);
      const fallback = new THREE.Mesh(bodyGeo, bodyMat);
      fallback.position.y = 0.34;
      bodyHolder.add(fallback);
      this.ensurePetLoaded(tokenKey);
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

  private getSlotWorldPos(cellIdx: number, slotIndex: number, totalOnCell: number, inJail: boolean): THREE.Vector3 {
    const safeIdx = Number.isInteger(cellIdx) && cellIdx >= 0 && cellIdx < BOARD_SIZE ? cellIdx : START_INDEX;
    const l = this.tileLayouts[safeIdx];
    const cos = Math.cos(l.rotY);
    const sin = Math.sin(l.rotY);
    let lx = l.isCorner ? 0.52 : 0;
    let lz = l.isCorner ? 0.52 : PAWN_LANE_Z;

    if (safeIdx === JAIL_INDEX && inJail) {
      const jailOffsets: [number, number][] = [
        [0.42, -0.42],
        [-0.42, -0.42],
        [0.42, 0.42],
        [-0.42, 0.42],
      ];
      [lx, lz] = jailOffsets[slotIndex % 4];
    } else if (totalOnCell > 1) {
      if (l.isCorner) {
        const cornerSpread: [number, number][] = [
          [-0.56, 0.56],
          [0.56, 0.56],
          [-0.56, -0.52],
          [0.56, -0.52],
        ];
        [lx, lz] = cornerSpread[slotIndex % 4];
      } else if (totalOnCell === 2) {
        [lx, lz] = [slotIndex % 2 === 0 ? -0.36 : 0.36, 0];
      } else {
        const spread: [number, number][] = [
          [-0.34, -0.24],
          [0.34, -0.24],
          [-0.34, 0.24],
          [0.34, 0.24],
        ];
        [lx, lz] = spread[slotIndex % 4];
      }
    }
    return new THREE.Vector3(l.x + lx * cos + lz * sin, SURFACE_Y, l.z - lx * sin + lz * cos);
  }

  private getWalkWaypoint(cellIdx: number): { x: number; z: number } {
    const safeIdx = Number.isInteger(cellIdx) && cellIdx >= 0 && cellIdx < BOARD_SIZE ? cellIdx : START_INDEX;
    const l = this.tileLayouts[safeIdx];
    if (l.isCorner) return { x: l.x, z: l.z };
    return { x: l.x + PAWN_LANE_Z * Math.sin(l.rotY), z: l.z + PAWN_LANE_Z * Math.cos(l.rotY) };
  }

  private getTintedMaterial(
    protoKey: string,
    orig: THREE.Material,
    ownerColor: string,
    blackout: boolean,
    festival: boolean,
  ): THREE.MeshStandardMaterial {
    const key = `${protoKey}|${orig.name}|${ownerColor}|${blackout ? 'dark' : 'lit'}|${festival ? 'fest' : 'n'}`;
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
      mat.color.copy(tint).lerp(new THREE.Color('#ffffff'), 0.12);
      if (festival) {
        mat.emissive.set('#f59e0b');
        mat.emissiveIntensity = 0.26;
      } else {
        mat.emissive.copy(tint);
        mat.emissiveIntensity = 0.12;
      }
      mat.roughness = 0.5;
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

  private houseProtoKeyFor(level: number): WorldModelKey {
    if (level <= 1) return 'house1';
    if (level === 2) return 'house2';
    if (level === 3) return 'house3';
    return 'house4';
  }

  private getFlagClothMaterial(
    ownerColor: string,
    blackout: boolean,
    festival: boolean,
  ): THREE.MeshStandardMaterial {
    const key = `${ownerColor}|${blackout ? 'dark' : 'lit'}|${festival ? 'fest' : 'n'}`;
    const hit = this.flagClothMatCache.get(key);
    if (hit) return hit;
    const mat = new THREE.MeshStandardMaterial({
      color: blackout ? '#334155' : ownerColor,
      emissive: blackout ? '#0f172a' : ownerColor,
      emissiveIntensity: blackout ? 0 : festival ? 0.36 : 0.2,
      roughness: 0.42,
      side: THREE.DoubleSide,
    });
    this.flagClothMatCache.set(key, mat);
    return mat;
  }

  private createOwnerFlagObject(
    cellIdx: number,
    ownerColor: string,
    isBlackout: boolean,
    isFestival: boolean,
    scale = 1,
  ): { group: THREE.Group; clothMesh: THREE.Mesh } {
    const flagGrp = new THREE.Group();

    const base = new THREE.Mesh(this.flagBaseGeo, this.flagBaseMat);
    base.position.y = 0.022;
    base.castShadow = false;
    base.receiveShadow = false;

    const pole = new THREE.Mesh(this.flagPoleGeo, this.flagPoleMat);
    pole.position.y = 0.45;
    pole.castShadow = false;
    pole.receiveShadow = false;

    const finial = new THREE.Mesh(this.flagFinialGeo, this.goldTrimMat);
    finial.position.y = 0.9;
    finial.castShadow = false;
    finial.receiveShadow = false;

    const clothMat = this.getFlagClothMaterial(ownerColor, isBlackout, isFestival);
    const clothMesh = new THREE.Mesh(this.flagClothGeo, clothMat);
    clothMesh.position.set(0.02, 0.72, 0);
    clothMesh.castShadow = false;
    clothMesh.receiveShadow = false;
    clothMesh.userData.cellIndex = cellIdx;

    flagGrp.add(base, pole, finial, clothMesh);
    if (scale !== 1) flagGrp.scale.setScalar(scale);
    return { group: flagGrp, clothMesh };
  }

  private buildBeachCenterVisual(
    cellIdx: number,
    ownerColor: string | null,
    isBlackout: boolean,
    isFestival: boolean,
  ): { group: THREE.Group; flagCloth?: THREE.Mesh } {
    const grp = new THREE.Group();
    const lotZ = LOT_Z;

    // Giữ nguyên cây dừa mini tự nhiên của tiểu cảnh Bãi Biển (KHÔNG nhuộm màu, KHÔNG đặt cục nhà/resort)
    this.place(grp, 'treePalmShort', -0.24, 0.02, lotZ - 0.06, 0.5, 0.85);

    // Dù bãi biển: khi chưa có chủ giữ nguyên màu gốc; khi đã có chủ đổi màu tán dù theo đúng màu chủ sở hữu
    const pKey = cellIdx === 4 || cellIdx === 20 ? 'parasolA' : 'parasolB';
    const pProto = this.worldPrototypes.get(pKey);
    if (pProto) {
      const parasol = pProto.clone(true);
      if (ownerColor) {
        parasol.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            const m = o as THREE.Mesh;
            m.castShadow = false;
            m.receiveShadow = false;
            if (!Array.isArray(m.material)) {
              m.material = this.getTintedMaterial(pKey, m.material, ownerColor, isBlackout, isFestival);
            }
          }
        });
      }
      parasol.position.set(0.22, 0.02, lotZ + 0.04);
      parasol.rotation.y = -0.35;
      parasol.scale.setScalar(ownerColor ? 1.02 : 0.95);
      grp.add(parasol);
    } else if (ownerColor) {
      const pole = new THREE.Mesh(this.fallbackUmbrellaPoleGeo, this.flagPoleMat);
      pole.position.set(0.22, 0.22, lotZ + 0.04);
      pole.castShadow = false;
      pole.receiveShadow = false;
      const canopyMat = this.getFlagClothMaterial(ownerColor, isBlackout, isFestival);
      const canopy = new THREE.Mesh(this.fallbackUmbrellaCanopyGeo, canopyMat);
      canopy.position.set(0.22, 0.44, lotZ + 0.04);
      canopy.castShadow = false;
      canopy.receiveShadow = false;
      grp.add(pole, canopy);
    }

    if (!ownerColor) return { group: grp };

    // Cờ hiệu nhỏ màu chủ sở hữu cạnh dù biển để nhận ra ngay chủ sở hữu mà vẫn giữ trọn thẩm mỹ Bãi Biển
    const { group: beachFlag, clothMesh } = this.createOwnerFlagObject(
      cellIdx,
      ownerColor,
      isBlackout,
      isFestival,
      0.78,
    );
    beachFlag.position.set(0.0, 0, lotZ - 0.14);
    grp.add(beachFlag);
    return { group: grp, flagCloth: clothMesh };
  }

  private clearDynamicMatchResources(): void {
    this.stopVictoryCelebration();
    this.tokenLayer.clear();
    for (const tv of this.tokens.values()) {
      if (tv.anim?.resolve) tv.anim.resolve();
      tv.ringMat.dispose();
    }
    this.tokens.clear();
    this.buildingLayer.clear();
    this.buildingGroups.clear();
    this.ownerFlagCloths.clear();
    const anisotropy = this.ultraLight ? 2 : this.maxAniso;
    for (const beachIdx of BEACH_CELLS) {
      if (this.beachTexOwnerKey.get(beachIdx)) {
        const mat = this.tileTopMats.get(beachIdx);
        if (mat) {
          mat.map = this.textures.createTileTexture(BOARD[beachIdx], anisotropy, false, null);
          mat.needsUpdate = true;
        }
        this.beachTexOwnerKey.set(beachIdx, '');
      }
    }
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
    this.festivalAura.syncTargets([]);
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
    const festivalTargets: FestivalTarget[] = [];

    for (let i = 0; i < BOARD_SIZE; i++) {
      const p = state.props[i];
      if (!p) continue;
      const mort = this.mortgageOverlays.get(i);
      const owner = p.owner ? state.players.find((pl) => pl.id === p.owner) : null;
      const ownerColor = owner?.color ?? '#94a3b8';
      const isFestival = Boolean(p.festival && !p.mortgaged);
      const isBlackout = p.blackoutTurns > 0;
      const isBeach = BEACH_CELLS.has(i);

      if (isFestival) {
        const layout = this.tileLayouts[i];
        const isHotel = p.houses === 5;
        const veilHeight = isHotel ? 2.65 : p.houses > 0 ? 1.18 + p.houses * 0.22 : isBeach ? 1.48 : 0.98;
        const snowHeightMax = isHotel ? 2.9 : p.houses > 0 ? 1.45 + p.houses * 0.24 : isBeach ? 1.65 : 1.18;
        const badgeH = isHotel ? 2.86 : p.houses > 0 ? 1.1 + p.houses * 0.28 : isBeach ? 1.56 : 1.05;
        const auraRadius = isHotel ? 0.92 : p.houses > 0 ? 0.82 : isBeach ? 0.84 : 0.72;
        festivalTargets.push({
          x: layout.x,
          y: SURFACE_Y,
          z: layout.z,
          rotY: layout.rotY,
          auraRadius,
          veilHeight,
          snowHeightMax,
          snowRadiusMin: isHotel ? 0.46 : 0.36,
          snowRadiusMax: isHotel ? 0.92 : 0.82,
          badgeY: SURFACE_Y + badgeH,
        });
      }
      if (mort) mort.visible = p.mortgaged;

      const bKey = `${p.owner ?? ''}|${ownerColor}|${p.houses}|${p.blackoutTurns}|${isFestival ? 1 : 0}|${this.assetsReady ? 'g' : 'f'}`;
      const existing = this.buildingGroups.get(i);
      if (!existing || existing.key !== bKey) {
        if (existing) this.buildingLayer.remove(existing.group);
        this.ownerFlagCloths.delete(i);

        if (isBeach) {
          const desiredOwnerTex = p.owner ? ownerColor : '';
          if (this.beachTexOwnerKey.get(i) !== desiredOwnerTex) {
            const topMat = this.tileTopMats.get(i);
            if (topMat) {
              topMat.map = this.textures.createTileTexture(
                BOARD[i],
                this.ultraLight ? 2 : this.maxAniso,
                false,
                desiredOwnerTex || null,
              );
              topMat.needsUpdate = true;
            }
            this.beachTexOwnerKey.set(i, desiredOwnerTex);
          }

          const layout = this.tileLayouts[i];
          const { group: grp, flagCloth } = this.buildBeachCenterVisual(
            i,
            p.owner ? ownerColor : null,
            isBlackout,
            isFestival,
          );
          if (flagCloth) {
            this.ownerFlagCloths.set(i, { mesh: flagCloth, phase: i * 0.7 });
          }
          grp.position.set(layout.x, SURFACE_Y, layout.z);
          grp.rotation.y = layout.rotY;
          if (isBlackout) {
            const zSprite = this.getBadgeSprite(`CÚP ${p.blackoutTurns}V`, '#312e81', '#a5b4fc', '#fde047');
            zSprite.scale.set(0.76, 0.29, 1);
            zSprite.position.set(0, 1.26, LOT_Z);
            grp.add(zSprite);
          }
          this.buildingLayer.add(grp);
          this.buildingGroups.set(i, { key: bKey, group: grp });
        } else if (p.owner) {
          const layout = this.tileLayouts[i];
          const grp = new THREE.Group();
          grp.position.set(layout.x, SURFACE_Y, layout.z);
          grp.rotation.y = layout.rotY;

          const lotZ = LOT_Z;
          let badgeY = 0.96;

          if (p.houses === 0) {
            // Mới mua đất (level 0): cắm cọc cờ 3D nhỏ gọn mang đúng màu chủ đất
            const { group: flagObj, clothMesh } = this.createOwnerFlagObject(
              i,
              ownerColor,
              isBlackout,
              isFestival,
              1,
            );
            flagObj.position.set(0, 0, lotZ);
            grp.add(flagObj);
            this.ownerFlagCloths.set(i, { mesh: clothMesh, phase: i * 0.7 });
            badgeY = 1.05;
          } else if (p.houses > 0) {
            const isHotel = p.houses === 5;
            const protoKey: WorldModelKey = isHotel
              ? i >= 22
                ? 'hotelLuxury'
                : 'hotelAlt'
              : this.houseProtoKeyFor(p.houses);
            const proto =
              this.worldPrototypes.get(protoKey) ??
              (isHotel ? this.worldPrototypes.get('hotel') : this.worldPrototypes.get('house1'));

            const plinthMat = this.getTintedMaterial(
              isHotel ? 'plinth-hotel' : 'plinth',
              isHotel ? this.goldTrimMat : this.fallbackHouseMat,
              ownerColor,
              isBlackout,
              isFestival,
            );
            const plinth = new THREE.Mesh(isHotel ? this.hotelPlinthGeo : this.plinthGeo, plinthMat);
            plinth.position.set(0, isHotel ? 0.055 : 0.04, lotZ);
            plinth.receiveShadow = true;
            grp.add(plinth);

            if (isHotel) {
              const hMesh = proto ? proto.clone(true) : new THREE.Mesh(this.fallbackHotelGeo, plinthMat);
              if (proto) {
                hMesh.traverse((obj) => {
                  if ((obj as THREE.Mesh).isMesh && !Array.isArray((obj as THREE.Mesh).material)) {
                    (obj as THREE.Mesh).material = this.getTintedMaterial(
                      protoKey,
                      (obj as THREE.Mesh).material as THREE.Material,
                      ownerColor,
                      isBlackout,
                      isFestival,
                    );
                  }
                });
                hMesh.scale.setScalar(1.08);
              }
              hMesh.position.set(0, proto ? 0.098 : 0.68, lotZ);
              grp.add(hMesh);
              badgeY = 2.24;
            } else {
              const levelScale = [0.66, 0.8, 0.94, 1.06][Math.max(0, Math.min(3, p.houses - 1))];
              const hMesh = proto ? proto.clone(true) : new THREE.Mesh(this.fallbackHouseGeo, plinthMat);
              if (proto) {
                hMesh.traverse((obj) => {
                  if ((obj as THREE.Mesh).isMesh && !Array.isArray((obj as THREE.Mesh).material)) {
                    (obj as THREE.Mesh).material = this.getTintedMaterial(
                      protoKey,
                      (obj as THREE.Mesh).material as THREE.Material,
                      ownerColor,
                      isBlackout,
                      isFestival,
                    );
                  }
                });
              }
              hMesh.scale.set(levelScale, levelScale * 1.08, levelScale);
              hMesh.position.set(0, proto ? 0.072 : 0.28 * levelScale, lotZ);
              grp.add(hMesh);
              badgeY = 0.4 + levelScale * 1.02;
            }

            const starLabel = isHotel ? 'KS' : `Lv${p.houses}`;
            const lvlSprite = this.getBadgeSprite(
              starLabel,
              isBlackout ? '#334155' : isHotel ? '#b45309' : ownerColor,
              isHotel || isFestival ? '#fef08a' : '#2d2016',
            );
            lvlSprite.scale.set(isHotel ? 0.78 : 0.68, isHotel ? 0.3 : 0.26, 1);
            lvlSprite.position.set(0, badgeY, lotZ);
            grp.add(lvlSprite);
          }

          if (isBlackout) {
            const zSprite = this.getBadgeSprite(`CÚP ${p.blackoutTurns}V`, '#312e81', '#a5b4fc', '#fde047');
            zSprite.scale.set(0.78, 0.29, 1);
            zSprite.position.set(0, badgeY + (p.houses > 0 ? 0.34 : 0.08), lotZ);
            grp.add(zSprite);
          }

          this.buildingLayer.add(grp);
          this.buildingGroups.set(i, { key: bKey, group: grp });
        } else {
          this.buildingGroups.delete(i);
        }
      }
    }

    this.festivalAura.syncTargets(festivalTargets);
    if (festivalTargets.length > 0 && !this.paused && !document.hidden) {
      this.festivalAura.update(0, this.camera, this.boardRoot);
      this.requestRender();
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
        const safePos = Number.isInteger(pl.position) && pl.position >= 0 && pl.position < BOARD_SIZE ? pl.position : START_INDEX;
        const arr = byCell.get(safePos) ?? [];
        arr.push(pl.id);
        byCell.set(safePos, arr);
      }

      for (const pl of state.players) {
        const safePos = Number.isInteger(pl.position) && pl.position >= 0 && pl.position < BOARD_SIZE ? pl.position : START_INDEX;
        const occupants = byCell.get(safePos) ?? [pl.id];
        const slot = occupants.indexOf(pl.id);
        const targetPos = this.getSlotWorldPos(safePos, Math.max(0, slot), occupants.length, pl.inJail);

        let tv = this.tokens.get(pl.id);
        if (!tv) {
          tv = this.createTokenGroup(pl.token, pl.color);
          tv.id = pl.id;
          tv.currentCell = safePos;
          tv.targetCell = safePos;
          tv.group.position.copy(targetPos);
          tv.group.rotation.y = this.tileLayouts[safePos].rotY;
          this.tokens.set(pl.id, tv);
          this.tokenLayer.add(tv.group);
        } else if (tv.tokenKey !== pl.token || tv.color !== pl.color) {
          tv.tokenKey = pl.token;
          tv.color = pl.color;
          tv.ringMat.color.set(pl.color);
          const proto = this.petPrototypes.get(pl.token);
          if (proto) {
            tv.bodyHolder.clear();
            tv.bodyHolder.add(proto.clone(true));
          } else {
            this.ensurePetLoaded(pl.token);
          }
        }
        tv.bankrupt = pl.bankrupt;
        tv.inJail = pl.inJail;
        tv.group.visible = !pl.bankrupt;
        if (pl.bankrupt) continue;

        if (!tv.anim) {
          tv.currentCell = safePos;
          tv.targetCell = safePos;
          tv.group.position.copy(targetPos);
          tv.group.rotation.y = this.tileLayouts[safePos].rotY;
        } else {
          tv.anim.toPos.copy(targetPos);
          tv.targetCell = safePos;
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
        this.activeArrow.position.set(tv.group.position.x, SURFACE_Y + 1.48, tv.group.position.z);
      }
    } else {
      this.activeRing.visible = false;
      this.activeArrow.visible = false;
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

  triggerTileShake(cellIndex: number, durationMs = 600): void {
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

  /** Tạm ngủ vòng render bàn cờ phía sau khi mở Modal Tủ Đồ 3D */
  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      this.stopAmbientLoop();
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else {
      this.lastTickFrameMs = 0;
      this.slowFpsAccumMs = 0;
      this.startAmbientLoop();
      this.requestRender();
    }
  }

  private startAmbientLoop(): void {
    if (this.ultraLight || this.paused || this.disposed || document.hidden) return;
    this.requestRender();
  }

  private stopAmbientLoop(): void {
    // Đã hợp nhất vào 1 vòng RAF duy nhất trong tick()
  }

  private updateAmbientVisuals(nowMs: number): void {
    if (nowMs - this.lastAmbientTickMs < 40) return;
    const dt = this.lastAmbientTickMs > 0 ? Math.min(0.15, (nowMs - this.lastAmbientTickMs) / 1000) : 0.04;
    this.lastAmbientTickMs = nowMs;
    this.ambientClock += dt * 1.1;

    // 1 vòng duy nhất cập nhật toàn bộ chuyển động Sở Thú 3D ngoại vi
    this.zoo.update(nowMs / 1000);

    // Nhấp nhô nhẹ viền bọt biển
    if (this.seaFoamMesh) {
      const s = 1 + Math.sin(this.ambientClock * 1.4) * 0.015;
      this.seaFoamMesh.scale.set(s, 1, s);
    }

    // Đèn góc XUẤT PHÁT chạy vàng nhẹ
    const stIdx = Math.floor(this.ambientClock * 2.2) % Math.max(1, this.startLeds.length);
    for (let i = 0; i < this.startLeds.length; i++) {
      this.startLeds[i].emissiveIntensity = i === stIdx ? 1.8 : 0.32;
    }

    // Đèn cảnh báo NHÀ TÙ nhấp nháy nhẹ xanh-đỏ thường trực
    if (this.jailSlamStart === null) {
      const fl = Math.floor(this.ambientClock * 1.5) % 2 === 0;
      if (this.jailSirenRed) this.jailSirenRed.emissiveIntensity = fl ? 1.15 : 0.18;
      if (this.jailSirenBlue) this.jailSirenBlue.emissiveIntensity = fl ? 0.18 : 1.15;
    }

    // Đèn lồng LỄ HỘI bập bềnh ấm áp + 2 vòng hào quang sàn + sao lấp lánh xoay quanh ô 16
    for (let i = 0; i < this.festivalLanterns.length; i++) {
      const lan = this.festivalLanterns[i];
      lan.position.y = SURFACE_Y + 1.2 + (i % 2) * 0.22 + Math.sin(this.ambientClock * 2.5 + i * 0.8) * 0.08;
    }
    if (this.festivalCornerRings.length >= 2) {
      const cp = 0.5 + 0.5 * Math.sin(this.ambientClock * 3.2);
      this.festivalCornerRings[0].scale.setScalar(0.95 + cp * 0.14);
      this.festivalCornerRings[1].scale.setScalar(0.97 + (1 - cp) * 0.16);
    }
    if (this.festivalCornerStars && this.festivalCornerStars.visible) {
      this.festivalCornerStars.rotation.y += dt * 1.1;
    }

    // Đèn đường băng SÂN BAY chạy nối đuôi nhau + đài kiểm soát chớp tín hiệu
    if (this.airportPulseStart === null) {
      const apIdx = Math.floor(this.ambientClock * 3.2) % Math.max(1, this.runwayLights.length);
      for (let i = 0; i < this.runwayLights.length; i++) {
        this.runwayLights[i].emissiveIntensity = i === apIdx ? 1.9 : 0.25;
      }
    }
    if (this.airportTowerBeacon) {
      this.airportTowerBeacon.emissiveIntensity = Math.sin(this.ambientClock * 3.6) > 0 ? 1.9 : 0.25;
    }

    // Phất nhẹ lá cờ chủ đất (level 0) & cờ biển ở chế độ Đồ họa Đẹp
    for (const flag of this.ownerFlagCloths.values()) {
      flag.mesh.rotation.y = Math.sin(this.ambientClock * 3.4 + flag.phase) * 0.24;
    }

    // Hiệu ứng Lễ Hội (x2) hào quang & bông tuyết quanh nhà
    this.festivalAura.update(dt, this.camera, this.boardRoot);
  }

  startVictoryCelebration(winnerId: string | null): void {
    this.victoryWinnerId = winnerId;
    this.victoryStartMs = performance.now();
    this.lastVictoryBurstMs = 0;
    if (winnerId) {
      const tv = this.tokens.get(winnerId);
      if (tv) {
        this.victoryStageGroup.position.set(tv.group.position.x, SURFACE_Y, tv.group.position.z);
        this.victoryStageGroup.visible = true;
        this.victoryRingMat.color.set(tv.color);
      }
    } else {
      this.victoryStageGroup.visible = false;
    }
    this.requestRender();
  }

  stopVictoryCelebration(): void {
    const prevId = this.victoryWinnerId;
    this.victoryWinnerId = null;
    this.victoryStageGroup.visible = false;
    if (prevId) {
      const tv = this.tokens.get(prevId);
      if (tv && !tv.anim) {
        tv.bodyHolder.position.set(0, 0.022, 0);
        tv.bodyHolder.rotation.set(0, 0, 0);
        tv.bodyHolder.scale.setScalar(1);
      }
    }
  }

  triggerJailSlam(): void {
    this.jailCageGroup.visible = true;
    this.jailSlamStart = performance.now();
    this.jailCageGroup.position.y = SURFACE_Y + 3.1;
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
    this.turnFocusAnim = { playerId, startTime: performance.now(), durationMs: 820 };
    this.particles.emitTurnHalo(tv.group.position.x, SURFACE_Y, tv.group.position.z, tv.color);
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

  emitDemolishBurst(cellIndex: number): void {
    if (this.ultraLight || !this.tileLayouts[cellIndex]) return;
    const l = this.tileLayouts[cellIndex];
    this.particles.emitDemolishBurst(l.x, SURFACE_Y, l.z);
    this.requestRender();
  }

  emitBlackoutBurst(cellIndex: number): void {
    if (this.ultraLight || !this.tileLayouts[cellIndex]) return;
    const l = this.tileLayouts[cellIndex];
    this.particles.emitBlackoutBurst(l.x, SURFACE_Y, l.z);
    this.requestRender();
  }

  /** Hiệu ứng 3D bắn đèn lồng pháo hoa vòng cung từ ô góc Lễ Hội (16) tới căn nhà đích */
  playFestivalLaunch(targetCell: number): Promise<void> {
    if (this.ultraLight || !this.tileLayouts[targetCell]) return Promise.resolve();
    if (this.festivalLaunchAnim) {
      this.festivalLaunchAnim.resolve();
      this.festivalLaunchAnim = null;
    }
    const fromL = this.tileLayouts[FESTIVAL_INDEX];
    const toL = this.tileLayouts[targetCell];
    const fromPos = new THREE.Vector3(fromL.x, SURFACE_Y + 1.25, fromL.z);
    const toPos = new THREE.Vector3(toL.x, SURFACE_Y + 0.95, toL.z);
    this.festivalRocketGroup.position.copy(fromPos);
    this.festivalRocketGroup.visible = true;
    return new Promise((resolve) => {
      this.festivalLaunchAnim = {
        startTime: performance.now(),
        durationMs: 620,
        fromPos,
        toPos,
        targetCell,
        lastTrailAt: 0,
        resolve,
      };
      this.requestRender();
    });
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
    if (this.diceHideTimer !== null) {
      window.clearTimeout(this.diceHideTimer);
      this.diceHideTimer = null;
    }
    this.diceFadeStart = null;
    for (const m of this.diceMats) m.opacity = 1;
    this.diceMeshes[0].visible = true;
    this.diceMeshes[1].visible = true;

    return new Promise((resolve) => {
      const dur = this.ultraLight ? 340 : 820;
      const yaw1 = (Math.random() - 0.5) * 0.55;
      const yaw2 = (Math.random() - 0.5) * 0.55;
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
          new THREE.Vector3(-1.3, SURFACE_Y + 0.85, 1.3),
          new THREE.Vector3(1.3, SURFACE_Y + 0.85, -1.3),
        ],
        endPos: [
          new THREE.Vector3(-0.72, SURFACE_Y + 0.42, 0.72),
          new THREE.Vector3(0.72, SURFACE_Y + 0.42, -0.72),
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

  private scheduleDiceFade(): void {
    if (this.diceHideTimer !== null) window.clearTimeout(this.diceHideTimer);
    this.diceHideTimer = window.setTimeout(() => {
      this.diceHideTimer = null;
      this.diceFadeStart = performance.now();
      this.requestRender();
    }, 1150);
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
        const cwSteps = steps > 0 ? steps : (to - from + BOARD_SIZE) % BOARD_SIZE || BOARD_SIZE;
        const path: number[] = [from];
        for (let k = 1; k <= cwSteps; k++) {
          path.push((from + k) % BOARD_SIZE);
        }
        const dur = Math.round(((this.ultraLight ? 360 + cwSteps * 14 : 850 + cwSteps * 52) / PET_SPEED_MULTIPLIER) * speedFactor);
        tv.targetCell = to;
        tv.anim = { mode: 'fly', path, startTime: performance.now(), stepMs: dur, totalMs: dur, lastStepIdx: -1, lastTrailAt: 0, fromPos, toPos, onStep, resolve };
      } else if (mode === 'jump') {
        const dur = Math.round(((this.ultraLight ? 260 : 540) / PET_SPEED_MULTIPLIER) * speedFactor);
        tv.targetCell = to;
        tv.anim = { mode: 'jump', path: [from, to], startTime: performance.now(), stepMs: dur, totalMs: dur, lastStepIdx: -1, lastTrailAt: 0, fromPos, toPos, resolve };
      } else {
        const rawSteps = steps !== 0 ? steps : (to - from + BOARD_SIZE) % BOARD_SIZE;
        const dir = rawSteps >= 0 ? 1 : -1;
        const count = Math.min(Math.abs(rawSteps), 16);
        const path: number[] = [from];
        for (let k = 1; k <= count; k++) {
          path.push((((from + k * dir) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE);
        }
        if (path[path.length - 1] !== to) path[path.length - 1] = to;
        const stepMs = Math.round((this.ultraLight ? STEP_DURATION_ULTRA_MS : STEP_DURATION_MS) * speedFactor);
        tv.targetCell = to;
        tv.anim = { mode: 'walk', path, startTime: performance.now(), stepMs, totalMs: Math.max(1, path.length - 1) * stepMs, lastStepIdx: -1, lastTrailAt: 0, fromPos, toPos, onStep, resolve };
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
    slot.durationMs = 540;
    slot.mat.color.set(color);
    slot.mat.opacity = 0.85;
    slot.mesh.position.set(l.x, SURFACE_Y + 0.032, l.z);
    slot.mesh.scale.setScalar(0.55);
    slot.mesh.visible = true;
    this.requestRender();
  }

  triggerBuildingPop(cellIndex: number): void {
    if (this.ultraLight) return;
    const grp = this.buildingGroups.get(cellIndex)?.group;
    if (grp && grp.visible) {
      grp.scale.setScalar(0.12);
      this.popAnims.push({ group: grp, startTime: performance.now(), durationMs: 460 });
    }
    this.requestRender();
  }

  /** Đọc trực tiếp cache tọa độ màn hình 32 ô (ZERO project() mỗi frame!) */
  getCellScreenPosition(cellIndex: number): { x: number; y: number } | null {
    return this.tileScreenCache[cellIndex] ?? null;
  }

  getPlayerScreenPosition(playerId: string): { x: number; y: number } | null {
    const tv = this.tokens.get(playerId);
    if (!tv || tv.bankrupt) return null;
    this._tmpVecB.set(tv.group.position.x, SURFACE_Y + 1.48, tv.group.position.z);
    this.boardRoot.localToWorld(this._tmpVecB);
    this._tmpVecB.project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + (this._tmpVecB.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-this._tmpVecB.y * 0.5 + 0.5) * rect.height,
    };
  }

  setAutoDegradeEnabled(enabled: boolean): void {
    this.autoDegradeEnabled = enabled;
    if (enabled) {
      this.autoDegradeFired = false;
      this.slowFpsAccumMs = 0;
    }
  }

  setUltraLight(on: boolean): void {
    this.ultraLight = on;
    this.renderer.setPixelRatio(on ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.textures.setAnisotropy(on ? 2 : this.maxAniso);
    this.renderer.shadowMap.enabled = !on;
    this.renderer.shadowMap.needsUpdate = !on;
    this.dirLight.castShadow = !on;
    if (this.festivalCornerStars) this.festivalCornerStars.visible = !on;
    this.festivalAura.setUltraLight(on);
    if (this.festivalAura.hasActive()) {
      this.festivalAura.update(0, this.camera, this.boardRoot);
    }
    if (on) {
      this.stopAmbientLoop();
      this.zoo.resetPose();
      for (const flag of this.ownerFlagCloths.values()) flag.mesh.rotation.y = 0;
      this.turnFocusAnim = null;
      this.particles.clear();
    } else {
      this.startAmbientLoop();
    }
    this.resize();
    this.requestRender();
  }

  resize(): void {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 200);
    const height = Math.max(this.container.clientHeight, 200);
    this.renderer.setSize(width, height);
    this.fitLockedCamera(width, height);
    this.requestRender();
  }

  requestRender(): void {
    if (this.disposed || this.paused || this.rafId !== null) return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.rafId = null;
    if (this.disposed || this.paused || this.contextLost) return;

    let animating = false;
    let shadowDirty = false;

    const hasActiveGameplayAnim = Boolean(
      this.diceAnim ||
      this.diceFadeStart !== null ||
      this.jailSlamStart !== null ||
      this.airportPulseStart !== null ||
      this.festivalLaunchAnim ||
      this.turnFocusAnim ||
      this.victoryWinnerId !== null ||
      this.popAnims.length > 0 ||
      this.tileShakeAnims.length > 0 ||
      Array.from(this.tokens.values()).some((tv) => tv.anim !== null),
    );

    // Khi chỉ chạy Sở Thú & đèn nền (không có gameplay anim), giới hạn ~30fps để nhẹ CPU/GPU
    if (!this.ultraLight && !hasActiveGameplayAnim && now - this.lastRenderEndMs < 32) {
      this.rafId = requestAnimationFrame(this.tick);
      return;
    }
    if (this.ultraLight && !hasActiveGameplayAnim && this.festivalAura.hasActive() && now - this.lastRenderEndMs < 40) {
      this.rafId = requestAnimationFrame(this.tick);
      return;
    }

    if (!this.ultraLight && !document.hidden) {
      this.updateAmbientVisuals(now);
      this.lastFestivalTickMs = now;
    } else if (this.ultraLight && !document.hidden && this.festivalAura.hasActive()) {
      const fDt = this.lastFestivalTickMs > 0 ? Math.min(0.1, (now - this.lastFestivalTickMs) / 1000) : 0.04;
      this.lastFestivalTickMs = now;
      this.festivalAura.update(fDt, this.camera, this.boardRoot);
    } else {
      this.lastFestivalTickMs = 0;
    }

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
          const s = 1 - ease;
          mesh.rotation.set(d.spins[i].x * s, d.spins[i].y * s, d.spins[i].z * s);
        } else {
          mesh.quaternion.copy(d.finalQuats[i]);
        }
      }
      shadowDirty = true;
      if (!d.impactFired && t >= 0.78) {
        d.impactFired = true;
        d.onImpact?.();
        if (!this.ultraLight) {
          this.particles.emitDiceBurst(0, SURFACE_Y + 0.3, 0, d.target[0] === d.target[1]);
        }
      }
      if (t >= 1) {
        const done = d.resolve;
        this.diceAnim = null;
        this.scheduleDiceFade();
        done?.();
      } else {
        animating = true;
      }
    }

    if (this.diceFadeStart !== null) {
      const t = Math.min(1, (now - this.diceFadeStart) / 450);
      const op = 1 - t;
      for (let i = 0; i < this.diceMats.length; i++) this.diceMats[i].opacity = op;
      if (t >= 1) {
        this.diceFadeStart = null;
        this.diceMeshes[0].visible = false;
        this.diceMeshes[1].visible = false;
      } else {
        animating = true;
      }
    }

    if (this.jailSlamStart !== null) {
      const elapsed = now - this.jailSlamStart;
      if (elapsed < 1800) {
        animating = true;
        shadowDirty = true;
        const dropT = Math.min(1, elapsed / 320);
        const bounce = dropT < 1 ? 1 - dropT * dropT : Math.abs(Math.sin((elapsed - 320) * 0.015)) * Math.max(0, 1 - (elapsed - 320) / 400) * 0.25;
        this.jailCageGroup.position.y = SURFACE_Y + (dropT < 1 ? bounce * 3.1 : bounce);
        const flash = Math.floor(elapsed / 110) % 2 === 0;
        if (this.jailSirenRed) this.jailSirenRed.emissiveIntensity = flash ? 2.5 : 0.15;
        if (this.jailSirenBlue) this.jailSirenBlue.emissiveIntensity = flash ? 0.15 : 2.5;
      } else {
        this.jailCageGroup.position.y = SURFACE_Y;
        this.jailSlamStart = null;
      }
    }

    if (this.airportPulseStart !== null) {
      const elapsed = now - this.airportPulseStart;
      if (elapsed < 1600) {
        animating = true;
        const activeIdx = Math.floor(elapsed / 100) % Math.max(1, this.runwayLights.length);
        for (let i = 0; i < this.runwayLights.length; i++) {
          this.runwayLights[i].emissiveIntensity = i === activeIdx ? 2.9 : 0.25;
        }
      } else {
        this.airportPulseStart = null;
      }
    }

    for (const tv of this.tokens.values()) {
      const a = tv.anim;
      if (!a) continue;
      shadowDirty = true;
      const elapsed = now - a.startTime;
      if (elapsed >= a.totalMs) {
        tv.group.position.copy(a.toPos);
        tv.group.rotation.set(0, this.tileLayouts[tv.targetCell].rotY, 0);
        tv.bodyHolder.position.set(0, 0.022, 0);
        tv.bodyHolder.rotation.set(0, 0, 0);
        tv.bodyHolder.scale.setScalar(1);
        if (a.mode === 'fly') {
          this.airplaneGroup.visible = false;
          if (!this.ultraLight) this.particles.emitStepDust(a.toPos.x, SURFACE_Y, a.toPos.z);
        }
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
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const maxSeg = Math.max(1, a.path.length - 1);
        const f = ease * maxSeg;
        const curIdx = Math.min(a.path.length - 1, Math.floor(f));
        if (curIdx > a.lastStepIdx) {
          for (let s = a.lastStepIdx + 1; s <= curIdx; s++) {
            a.onStep?.(s, a.path[s]);
          }
          a.lastStepIdx = curIdx;
        }

        const arcY = Math.sin(t * Math.PI) * (2.6 + Math.min(2.0, a.path.length * 0.07));
        this.sampleClockwiseFlightPoint(a.path, f, this._tmpVecC);
        this.sampleClockwiseFlightPoint(a.path, Math.min(maxSeg, f + 0.08), this._tmpVecA);
        const dx = this._tmpVecA.x - this._tmpVecC.x;
        const dz = this._tmpVecA.z - this._tmpVecC.z;
        const yaw =
          dx * dx + dz * dz > 1e-6
            ? Math.atan2(dx, dz)
            : Math.atan2(a.toPos.x - a.fromPos.x, a.toPos.z - a.fromPos.z);
        this._tmpVecC.y = SURFACE_Y + arcY;

        const pitch = -Math.cos(t * Math.PI) * 0.34;
        const bank = -0.22 * Math.sin(t * Math.PI);

        // Hiện máy bay 3D đón & chở con vật bay vòng cung theo chiều kim đồng hồ rồi đáp xuống
        this.airplaneGroup.visible = true;
        this.airplaneGroup.position.copy(this._tmpVecC);
        this.airplaneGroup.position.y += 0.18;
        this.airplaneGroup.rotation.set(pitch, yaw, bank);
        if (this.airplanePropeller) this.airplanePropeller.rotation.z += 0.65;

        tv.group.position.copy(this._tmpVecC);
        tv.group.position.y += t > 0.85 ? (1 - (t - 0.85) / 0.15) * 0.42 : 0.42;
        tv.group.rotation.y = yaw;
        tv.bodyHolder.scale.setScalar(0.86);
        tv.bodyHolder.rotation.set(0, 0, 0);

        if (!this.ultraLight && now - a.lastTrailAt > 44) {
          a.lastTrailAt = now;
          this.particles.emitAirplaneContrail(
            this._tmpVecC.x - Math.sin(yaw) * 0.9,
            this._tmpVecC.y + 0.16,
            this._tmpVecC.z - Math.cos(yaw) * 0.9,
          );
        }
      } else if (a.mode === 'jump') {
        const t = elapsed / a.totalMs;
        tv.group.position.lerpVectors(a.fromPos, a.toPos, t);
        tv.group.position.y = SURFACE_Y + Math.sin(t * Math.PI) * 2.4;
        tv.bodyHolder.scale.set(0.92, 1.15, 0.92);
        tv.bodyHolder.rotation.set(0, 0, 0);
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
        const dx = p2.x - p1.x;
        const dz = p2.z - p1.z;
        const segYaw = Math.atan2(dx, dz);
        const segLen = Math.hypot(dx, dz) || 1;
        const perpX = -dz / segLen;
        const perpZ = dx / segLen;
        this.applyPetWalkMotion(tv, localT, p1, p2, segYaw, perpX, perpZ);
      }
    }

    if (this.festivalLaunchAnim) {
      const fl = this.festivalLaunchAnim;
      const t = Math.min(1, (now - fl.startTime) / fl.durationMs);
      animating = true;
      this.festivalRocketGroup.position.lerpVectors(fl.fromPos, fl.toPos, t);
      this.festivalRocketGroup.position.y += Math.sin(t * Math.PI) * 3.1;
      this.festivalRocketGroup.rotation.z += 0.25;
      if (!this.ultraLight && now - fl.lastTrailAt > 36) {
        fl.lastTrailAt = now;
        this.particles.emitFlightTrail(
          this.festivalRocketGroup.position.x,
          this.festivalRocketGroup.position.y,
          this.festivalRocketGroup.position.z,
        );
      }
      if (t >= 1) {
        this.festivalRocketGroup.visible = false;
        const done = fl.resolve;
        this.festivalLaunchAnim = null;
        done();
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
      r.mesh.scale.setScalar(0.55 + ease * 2.2);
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
      shadowDirty = true;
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
        this.activeArrow.position.set(tv.group.position.x, SURFACE_Y + 1.44 + hop * 0.16, tv.group.position.z);
        this.activeArrow.rotation.y = t * Math.PI * 2;
      }
    }

    if (this.victoryWinnerId) {
      const vt = (now - this.victoryStartMs) / 1000;
      const tv = this.tokens.get(this.victoryWinnerId);
      animating = true;
      if (tv && !tv.bankrupt) {
        this.victoryStageGroup.position.set(tv.group.position.x, SURFACE_Y, tv.group.position.z);
        this.victoryStageGroup.visible = true;
        const pulse = 1 + Math.sin(vt * 6.5) * 0.14;
        this.victoryStageGroup.scale.set(pulse, 1, pulse);
        this.victoryBeamMat.opacity = 0.2 + Math.abs(Math.sin(vt * 4.5)) * 0.18;

        const hop = Math.abs(Math.sin(vt * 6.5)) * 0.62;
        tv.bodyHolder.position.y = 0.022 + hop;
        tv.bodyHolder.rotation.y = vt * 4.4;
        const sy = 0.92 + hop * 0.24;
        tv.bodyHolder.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
        shadowDirty = true;

        if (!this.ultraLight && now - this.lastVictoryBurstMs > 900) {
          this.lastVictoryBurstMs = now;
          this.particles.emitFireworksBurst(tv.group.position.x, SURFACE_Y + 0.4, tv.group.position.z);
        }
      }
    }

    if (this.particles.update(now)) animating = true;

    if (shadowDirty && !this.ultraLight) {
      this.renderer.shadowMap.needsUpdate = true;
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

    // Auto FPS Guard: đo chỉ khi đang có animation liên tục (>28 FPS? reset; <28 FPS >3s => tự hạ đồ họa)
    if (animating && !this.ultraLight && this.autoDegradeEnabled && !this.autoDegradeFired) {
      if (this.lastTickFrameMs > 0) {
        const dtMs = now - this.lastTickFrameMs;
        if (dtMs > 0 && dtMs < 250) {
          const fps = 1000 / dtMs;
          if (fps < 20) {
            this.slowFpsAccumMs += dtMs;
            if (this.slowFpsAccumMs >= 5000) {
              this.autoDegradeFired = true;
              this.slowFpsAccumMs = 0;
              this.onAutoDegrade?.();
            }
          } else {
            this.slowFpsAccumMs = Math.max(0, this.slowFpsAccumMs - dtMs * 2);
          }
        }
      }
      this.lastTickFrameMs = now;
    } else {
      this.lastTickFrameMs = 0;
    }

    const keepAlive =
      animating ||
      (!this.ultraLight && !document.hidden) ||
      (this.ultraLight && !document.hidden && this.festivalAura.hasActive());
    if (keepAlive) this.requestRender();
  };

  /** Nội suy Catmull-Rom 2D theo chiều kim đồng hồ quanh 32 ô (Zero GC) */
  private sampleClockwiseFlightPoint(path: number[], f: number, out: THREE.Vector3): void {
    const n = path.length;
    if (n === 0) return;
    if (n === 1) {
      const wp = this.getWalkWaypoint(path[0]);
      out.set(wp.x, SURFACE_Y, wp.z);
      return;
    }
    const maxSeg = n - 1;
    const clamped = Math.max(0, Math.min(maxSeg, f));
    const i1 = Math.min(maxSeg - 1, Math.floor(clamped));
    const i0 = Math.max(0, i1 - 1);
    const i2 = Math.min(maxSeg, i1 + 1);
    const i3 = Math.min(maxSeg, i1 + 2);
    const t = clamped - i1;
    const t2 = t * t;
    const t3 = t2 * t;

    const p0 = this.getWalkWaypoint(path[i0]);
    const p1 = this.getWalkWaypoint(path[i1]);
    const p2 = this.getWalkWaypoint(path[i2]);
    const p3 = this.getWalkWaypoint(path[i3]);

    const x =
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
    const z =
      0.5 *
      (2 * p1.z +
        (-p0.z + p2.z) * t +
        (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
        (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
    out.set(x, SURFACE_Y, z);
  }

  /** 14 kiểu di chuyển riêng biệt, Zero GC cho từng con vật trong PET_CATALOG */
  private applyPetWalkMotion(
    tv: TokenVisual,
    localT: number,
    p1: { x: number; z: number },
    p2: { x: number; z: number },
    segYaw: number,
    perpX: number,
    perpZ: number,
  ): void {
    const bh = tv.bodyHolder;
    bh.position.set(0, 0.022, 0);
    bh.rotation.set(0, 0, 0);
    bh.scale.setScalar(1);

    if (localT >= 0.86) {
      const landT = (localT - 0.86) / 0.14;
      tv.group.position.set(p2.x, SURFACE_Y, p2.z);
      tv.group.rotation.y = segYaw;
      const squashAmp = tv.tokenKey === 'koala' ? 0.28 : tv.tokenKey === 'bunny' ? 0.24 : 0.16;
      const sy = 1 - Math.sin(landT * Math.PI) * squashAmp;
      const sxz = 1 / Math.sqrt(sy);
      bh.scale.set(sxz, sy, sxz);
      return;
    }

    const u = localT / 0.86;
    const hop = Math.sin(u * Math.PI);
    let x = p1.x + (p2.x - p1.x) * u;
    let z = p1.z + (p2.z - p1.z) * u;
    let y = SURFACE_Y + hop * 0.85;
    let yaw = segYaw;

    switch (tv.tokenKey) {
      case 'fox': {
        // Bật vồ nhanh gọn, chúi người về trước
        y = SURFACE_Y + hop * 0.96;
        bh.rotation.x = 0.34 * hop;
        const sy = 0.88 + hop * 0.28;
        bh.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
        break;
      }
      case 'duck': {
        // Lạch bạch thấp, lắc trái-phải mạnh
        y = SURFACE_Y + hop * 0.34;
        bh.rotation.z = Math.sin(u * Math.PI * 4) * 0.34;
        yaw += Math.sin(u * Math.PI * 4) * 0.22;
        break;
      }
      case 'panda': {
        // Lăn tròn lộn nhào 360° về phía trước
        y = SURFACE_Y + hop * 0.44;
        bh.position.y = 0.36;
        bh.rotation.x = u * Math.PI * 2;
        break;
      }
      case 'penguin': {
        // Chúi bụng trượt mượt sát mặt bàn
        y = SURFACE_Y + hop * 0.16;
        bh.rotation.x = 1.12 * hop;
        bh.rotation.z = Math.sin(u * Math.PI * 3) * 0.18;
        break;
      }
      case 'cat': {
        // Nhảy vòng cung uyển chuyển cao
        y = SURFACE_Y + hop * 1.15;
        bh.rotation.x = -Math.cos(u * Math.PI) * 0.28;
        const sy = 0.92 + hop * 0.24;
        bh.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy) * (1 + hop * 0.18));
        break;
      }
      case 'dog': {
        // Chạy nhảy nhấp 2 nhịp vui vẻ mỗi ô
        y = SURFACE_Y + Math.abs(Math.sin(u * Math.PI * 2)) * 0.56;
        bh.rotation.z = Math.sin(u * Math.PI * 4) * 0.2;
        break;
      }
      case 'bunny': {
        // Bật lò xo cực cao kèm co giãn mạnh
        const tallHop = Math.pow(Math.max(0, hop), 0.72);
        y = SURFACE_Y + tallHop * 1.36;
        const sy = 0.72 + tallHop * 0.52;
        bh.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
        break;
      }
      case 'axolotl': {
        // Bơi lượn sóng hình chữ S lơ lửng
        const sway = Math.sin(u * Math.PI * 2) * 0.22;
        x += perpX * sway;
        z += perpZ * sway;
        y = SURFACE_Y + 0.22 + hop * 0.32;
        bh.rotation.z = Math.cos(u * Math.PI * 2) * 0.28;
        break;
      }
      case 'dragon': {
        // Vỗ cánh lượn bay cao
        y = SURFACE_Y + 0.18 + hop * 1.3 + Math.sin(u * Math.PI * 6) * 0.1;
        bh.rotation.z = Math.sin(u * Math.PI * 2) * 0.26;
        break;
      }
      case 'unicorn': {
        // Nhảy xoay 360° lấp lánh trên không
        y = SURFACE_Y + hop * 1.12;
        bh.rotation.y = u * Math.PI * 2;
        break;
      }
      case 'tiger': {
        // Thu người nén lực rồi vồ bật mạnh về phía trước
        if (u < 0.24) {
          const c = u / 0.24;
          x = p1.x;
          z = p1.z;
          y = SURFACE_Y;
          bh.scale.set(1 + c * 0.18, 1 - c * 0.28, 1 + c * 0.18);
        } else {
          const p = (u - 0.24) / 0.76;
          x = p1.x + (p2.x - p1.x) * p;
          z = p1.z + (p2.z - p1.z) * p;
          const ph = Math.sin(p * Math.PI);
          y = SURFACE_Y + ph * 0.88;
          bh.rotation.x = 0.32 * ph;
        }
        break;
      }
      case 'koala': {
        // Lắc lư ngủ gật, nhảy chậm thấp rồi rơi bịch êm
        y = SURFACE_Y + hop * 0.42;
        bh.rotation.z = Math.sin(u * Math.PI * 2) * 0.24;
        break;
      }
      case 'parrot': {
        // Vỗ cánh bay dập dềnh nhanh
        y = SURFACE_Y + 0.2 + hop * 0.78 + Math.abs(Math.sin(u * Math.PI * 8)) * 0.16;
        bh.rotation.z = Math.sin(u * Math.PI * 4) * 0.32;
        break;
      }
      case 'crab': {
        // Quay ngang 90°, bò ngang 3 bước nhấp nhanh
        y = SURFACE_Y + Math.abs(Math.sin(u * Math.PI * 3)) * 0.24;
        bh.rotation.y = Math.PI / 2;
        bh.rotation.x = Math.sin(u * Math.PI * 6) * 0.22;
        break;
      }
    }

    tv.group.position.set(x, y, z);
    tv.group.rotation.y = yaw;
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.onHoverCell) return;
    const now = performance.now();
    if (now - this.lastHoverAt < 65) return;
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
      this.renderer.domElement.style.cursor = 'default';
      this.onHoverCell(null);
    }
  };

  private onPointerLeave = (): void => {
    if (this.lastHoveredIdx !== null) {
      this.lastHoveredIdx = null;
      this.onHoverCell?.(null);
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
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
    if (this.diceHideTimer !== null) {
      window.clearTimeout(this.diceHideTimer);
      this.diceHideTimer = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.particles.dispose();
    this.festivalAura.dispose();
    if (this.diceAnim?.resolve) this.diceAnim.resolve();
    if (this.festivalLaunchAnim) {
      this.festivalLaunchAnim.resolve();
      this.festivalLaunchAnim = null;
    }
    this.airplaneGroup.visible = false;
    this.festivalRocketGroup.visible = false;
    for (const tv of this.tokens.values()) {
      if (tv.anim?.resolve) tv.anim.resolve();
    }
    this.resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibilityChange);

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
    for (const fm of this.flagClothMatCache.values()) matSet.add(fm);
    this.tintedMatCache.clear();
    this.badgeMatCache.clear();
    this.flagClothMatCache.clear();
    this.ownerFlagCloths.clear();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (m.geometry) geoSet.add(m.geometry);
        if (Array.isArray(m.material)) m.material.forEach((mt) => matSet.add(mt));
        else if (m.material) matSet.add(m.material);
      }
    });
    for (const proto of [...this.worldPrototypes.values(), ...this.petPrototypes.values()]) {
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

    this.zoo.dispose();
    this.textures.disposeAll();
    this.renderer.dispose();
    el.remove();
  }
}
