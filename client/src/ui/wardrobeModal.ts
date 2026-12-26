// Modal Tủ Đồ 3D (Wardrobe):
// - Bục xoay 3D Preview độc lập (lazy-load .glb chỉ khi mở, tạm ngủ bàn cờ phía sau & dispose sạch khi đóng)
// - Lưới chọn 14 Con Vật Cube Pets 3.0 đánh dấu "ĐANG TRANG BỊ"
// - Chọn 8 Màu đại diện Board Game (chống trùng màu khi ở Phòng chờ)
// - Lưu localStorage tự động & đồng bộ realtime qua Socket nếu đang ở Phòng chờ
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  PET_CATALOG,
  PLAYER_COLOR_CATALOG,
  getPetById,
  type TokenKey,
} from '../../../shared/types';
import type { NetClient } from '../net';
import type { SoundManager } from '../sound';
import { store } from '../state';
import { animalAvatarSvg, esc, kIcon } from './dom';

export interface WardrobeDeps {
  net: NetClient;
  sound: SoundManager;
  onPauseBoard: (paused: boolean) => void;
  onClose: () => void;
}

export class WardrobeController {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private pedestalMat: THREE.MeshStandardMaterial | null = null;
  private modelPivot: THREE.Group | null = null;
  private currentModel: THREE.Group | null = null;
  private loader: GLTFLoader | null = null;
  private rafId: number | null = null;
  private bounceStart = 0;
  private active = false;
  private loadToken = 0;

  constructor(private readonly deps: WardrobeDeps) {}

  mount(container: HTMLElement): void {
    this.dispose();
    this.active = true;
    this.deps.onPauseBoard(true);

    const snap = store.state.snapshot;
    const myId = store.myPlayerId();
    const me = snap?.status === 'lobby' && myId ? snap.seats.find((s) => s.id === myId) ?? null : null;
    const lockedReady = Boolean(me?.ready);
    const currentPetId: TokenKey = me ? me.token : store.state.prefToken;
    const currentColor: string = me ? me.color : store.state.prefColor;
    const currentPet = getPetById(currentPetId);

    const takenColors = new Map<string, string>();
    if (snap?.status === 'lobby') {
      for (const seat of snap.seats) {
        if (seat.id !== myId) takenColors.set(seat.color.toLowerCase(), seat.name);
      }
    }

    container.innerHTML = `
      <div class="overlay-backdrop" data-modal-backdrop>
        <div class="modal-dialog wardrobe-dialog">
          <div class="modal-head">
            <h3 class="modal-title">🎒 Tủ Đồ 3D — Linh Vật & Màu Đại Diện</h3>
            <button class="btn-icon-sm" data-modal-close title="Đóng">${kIcon('cross', { dark: true, cls: 'k-ico-sm' })}</button>
          </div>
          <div class="wardrobe-body">
            <div class="wardrobe-stage-col">
              <div class="wardrobe-canvas-wrap" data-wardrobe-stage>
                <div class="wardrobe-sparkle" data-wardrobe-sparkle></div>
              </div>
              <div class="wardrobe-pet-meta">
                <strong data-wardrobe-name>${esc(currentPet.emoji)} ${esc(currentPet.name)}</strong>
                <span class="muted" data-wardrobe-desc>${esc(currentPet.desc)}</span>
              </div>
              <div class="wardrobe-color-block">
                <span class="wardrobe-label">Màu đại diện (8 màu tương phản cao)</span>
                <div class="color-swatches">
                  ${PLAYER_COLOR_CATALOG.map((c) => {
                    const takenBy = takenColors.get(c.hex.toLowerCase());
                    const selected = currentColor.toLowerCase() === c.hex.toLowerCase();
                    return `<button
                      type="button"
                      class="color-swatch ${selected ? 'selected' : ''}"
                      data-w-color="${c.hex}"
                      style="--sw-bg:${c.hex};--sw-edge:${c.edge};"
                      title="${takenBy ? `${c.name} — đã chọn bởi ${takenBy}` : c.name}"
                      ${takenBy || lockedReady ? 'disabled' : ''}
                    >${takenBy ? '🔒' : selected ? '✓' : ''}</button>`;
                  }).join('')}
                </div>
                ${lockedReady ? '<span class="muted" style="font-size:11px;font-weight:800;color:#b45309;">Huỷ sẵn sàng để đổi thú hoặc màu</span>' : ''}
              </div>
            </div>

            <div class="wardrobe-grid-col">
              <div class="wardrobe-label">Chọn bạn đồng hành 3D (${PET_CATALOG.length} linh vật)</div>
              <div class="wardrobe-pet-grid">
                ${PET_CATALOG.map((p) => {
                  const equipped = p.id === currentPetId;
                  return `<button
                    type="button"
                    class="wardrobe-pet-card ${equipped ? 'equipped' : ''}"
                    data-w-pet="${p.id}"
                    style="--tok-bg:${p.bg};--tok-edge:${p.edge};"
                    ${lockedReady ? 'disabled' : ''}
                  >
                    ${equipped ? '<span class="equipped-badge">ĐANG TRANG BỊ</span>' : ''}
                    <div class="wpc-avatar">${animalAvatarSvg(p.id, 38)}</div>
                    <strong class="wpc-name">${esc(p.name)}</strong>
                    <span class="wpc-desc">${esc(p.desc)}</span>
                  </button>`;
                }).join('')}
              </div>
            </div>
          </div>
          <div class="modal-foot" style="justify-content:space-between;">
            <span class="muted" style="font-size:12px;font-weight:700;">Tự động lưu lựa chọn cho lần chơi tiếp theo</span>
            <button class="btn btn-primary" data-modal-close>Xong!</button>
          </div>
        </div>
      </div>
    `;

    const stageEl = container.querySelector<HTMLElement>('[data-wardrobe-stage]');
    if (stageEl) this.initThreeStage(stageEl, currentPetId, currentColor);

    container.querySelector('[data-modal-backdrop]')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) this.deps.onClose();
    });
    container.querySelectorAll('[data-modal-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.deps.onClose());
    });

    container.querySelectorAll<HTMLButtonElement>('[data-w-pet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const petId = btn.dataset.wPet as TokenKey;
        const info = getPetById(petId);
        store.savePrefs({ token: petId });
        this.deps.sound.unlock();
        this.deps.sound.play('ui_select', 0.9);
        this.loadPreviewModel(petId);
        this.triggerSparkle(container);

        const nameEl = container.querySelector('[data-wardrobe-name]');
        const descEl = container.querySelector('[data-wardrobe-desc]');
        if (nameEl) nameEl.textContent = `${info.emoji} ${info.name}`;
        if (descEl) descEl.textContent = info.desc;

        container.querySelectorAll<HTMLButtonElement>('[data-w-pet]').forEach((card) => {
          const isEq = card.dataset.wPet === petId;
          card.classList.toggle('equipped', isEq);
          const oldBadge = card.querySelector('.equipped-badge');
          if (isEq && !oldBadge) {
            const b = document.createElement('span');
            b.className = 'equipped-badge';
            b.textContent = 'ĐANG TRANG BỊ';
            card.prepend(b);
          } else if (!isEq && oldBadge) {
            oldBadge.remove();
          }
        });

        if (store.state.snapshot?.status === 'lobby') {
          void this.deps.net.updatePlayer({ token: petId }).then((r) => {
            if (!r.ok) store.toast(r.error, 'err');
          });
        }
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-w-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hex = btn.dataset.wColor!;
        store.savePrefs({ color: hex });
        this.deps.sound.unlock();
        this.deps.sound.play('ui_switch', 0.85);
        if (this.pedestalMat) {
          this.pedestalMat.color.set(hex);
          this.pedestalMat.emissive.set(hex);
        }
        this.bounceStart = performance.now();
        this.triggerSparkle(container);

        container.querySelectorAll<HTMLButtonElement>('[data-w-color]').forEach((sw) => {
          if (sw.disabled) return;
          const isSel = (sw.dataset.wColor ?? '').toLowerCase() === hex.toLowerCase();
          sw.classList.toggle('selected', isSel);
          sw.textContent = isSel ? '✓' : '';
        });

        if (store.state.snapshot?.status === 'lobby') {
          void this.deps.net.updatePlayer({ color: hex }).then((r) => {
            if (!r.ok) store.toast(r.error, 'err');
          });
        }
      });
    });
  }

  private triggerSparkle(container: HTMLElement): void {
    const sp = container.querySelector<HTMLElement>('[data-wardrobe-sparkle]');
    if (!sp) return;
    sp.classList.remove('pop');
    void sp.offsetWidth;
    sp.classList.add('pop');
  }

  private initThreeStage(stageEl: HTMLElement, petId: TokenKey, colorHex: string): void {
    try {
      const size = 250;
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        stencil: false,
        powerPreference: 'low-power',
      });
      renderer.setSize(size, size);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      stageEl.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(34, 1, 0.2, 20);
      camera.position.set(0, 1.55, 3.6);
      camera.lookAt(0, 0.52, 0);

      scene.add(new THREE.HemisphereLight('#ffffff', '#93c5fd', 1.55));
      const key = new THREE.DirectionalLight('#fff4d6', 1.4);
      key.position.set(3, 5, 4);
      scene.add(key);

      const pedestalGeo = new THREE.CylinderGeometry(0.95, 1.08, 0.24, 24);
      const pedestalMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.14,
        roughness: 0.45,
      });
      const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
      pedestal.position.y = -0.12;
      scene.add(pedestal);

      const rimGeo = new THREE.TorusGeometry(0.96, 0.045, 8, 28);
      rimGeo.rotateX(Math.PI / 2);
      const rimMat = new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#f59e0b', emissiveIntensity: 0.35, roughness: 0.3 });
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.position.y = 0.0;
      scene.add(rim);

      const pivot = new THREE.Group();
      scene.add(pivot);

      this.renderer = renderer;
      this.scene = scene;
      this.camera = camera;
      this.pedestalMat = pedestalMat;
      this.modelPivot = pivot;
      this.loader = new GLTFLoader();

      this.loadPreviewModel(petId);
      const tick = (now: number) => {
        if (!this.active || !this.renderer || !this.scene || !this.camera || !this.modelPivot) return;
        this.modelPivot.rotation.y += 0.016;
        if (this.bounceStart > 0) {
          const t = Math.min(1, (now - this.bounceStart) / 420);
          const hop = Math.sin(t * Math.PI) * 0.32;
          const sq = 1 + Math.sin(t * Math.PI * 2) * 0.12 * (1 - t);
          this.modelPivot.position.y = hop;
          this.modelPivot.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
          if (t >= 1) {
            this.bounceStart = 0;
            this.modelPivot.position.y = 0;
            this.modelPivot.scale.setScalar(1);
          }
        }
        this.renderer.render(this.scene, this.camera);
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    } catch (err) {
      console.warn('[Wardrobe] Preview init skipped:', err);
    }
  }

  private disposeObject(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mt of mats) {
          const std = mt as THREE.MeshStandardMaterial;
          if (std.map) std.map.dispose();
          mt?.dispose();
        }
      }
    });
  }

  private loadPreviewModel(petId: TokenKey): void {
    if (!this.loader || !this.modelPivot) return;
    const myToken = ++this.loadToken;
    const info = getPetById(petId);
    this.loader.load(
      info.modelPath,
      (gltf) => {
        if (!this.active || !this.modelPivot || myToken !== this.loadToken) return;
        if (this.currentModel) {
          this.modelPivot.remove(this.currentModel);
          this.disposeObject(this.currentModel);
          this.currentModel = null;
        }
        const root = gltf.scene;
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const scale = 1.32 / Math.max(size.x, size.y, size.z, 0.001);
        root.scale.setScalar(scale);
        root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        root.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            const m = o as THREE.Mesh;
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            for (const mt of mats) {
              const std = mt as THREE.MeshStandardMaterial;
              if (std.map) std.map.colorSpace = THREE.SRGBColorSpace;
            }
          }
        });
        this.currentModel = root;
        this.modelPivot.add(root);
        this.bounceStart = performance.now();
      },
      undefined,
      () => {},
    );
  }

  dispose(): void {
    if (!this.active && !this.renderer) return;
    this.active = false;
    this.loadToken++;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.scene) {
      this.disposeObject(this.scene);
      this.scene.clear();
      this.scene = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      try {
        this.renderer.forceContextLoss();
      } catch {
        // an toàn khi context đã mất
      }
      this.renderer.domElement.remove();
      this.renderer = null;
    }
    this.camera = null;
    this.pedestalMat = null;
    this.modelPivot = null;
    this.currentModel = null;
    this.loader = null;
    this.deps.onPauseBoard(false);
  }
}
