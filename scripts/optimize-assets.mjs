// Nén & đóng gói asset từ .tmp-assets → client/public/assets (chạy: node scripts/optimize-assets.mjs)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, quantize, flatten, join, textureCompress } from '@gltf-transform/functions';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const tmp = path.join(root, '.tmp-assets');
const out = path.join(root, 'client', 'public', 'assets');
fs.mkdirSync(path.join(out, 'models'), { recursive: true });

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

const models = {
  // nhà (cấp 1-4)
  'citykit/building-small-a.glb': 'house.glb',
  // khách sạn
  'commercial/low-detail-building-h.glb': 'hotel.glb',
  // trang trí giữa bàn
  'citykit/pavement-fountain.glb': 'fountain.glb',
  'citykit/grass-trees-tall.glb': 'trees.glb',
  // đồng xu
  'platformer/coin.glb': 'coin.glb',
  // quân cờ
  'car/taxi.glb': 'token-taxi.glb',
  'car/police.glb': 'token-police.glb',
  'car/race.glb': 'token-race.glb',
  'car/suv.glb': 'token-suv.glb',
};

let total = 0;
for (const [src, dst] of Object.entries(models)) {
  const doc = await io.read(path.join(tmp, src));
  // bỏ TANGENT (không dùng normal map) để giảm dung lượng
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const t = prim.getAttribute('TANGENT');
      if (t) prim.setAttribute('TANGENT', null);
    }
  }
  await doc.transform(
    dedup(),
    flatten(),
    join({ keepNamed: false }),
    weld(),
    prune(),
    quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }),
  );
  const file = path.join(out, 'models', dst);
  await io.write(file, doc);
  const kb = fs.statSync(file).size / 1024;
  total += kb;
  console.log(`${dst.padEnd(22)} ${kb.toFixed(1)} KB`);
}

// Âm thanh
fs.mkdirSync(path.join(out, 'sounds'), { recursive: true });
for (const s of ['coin', 'placement-a', 'removal-a', 'toggle', 'land', 'jump']) {
  fs.copyFileSync(path.join(tmp, 'sounds', s + '.ogg'), path.join(out, 'sounds', s + '.ogg'));
  total += fs.statSync(path.join(out, 'sounds', s + '.ogg')).size / 1024;
}
// Cờ
fs.mkdirSync(path.join(out, 'flags'), { recursive: true });
for (const f of fs.readdirSync(path.join(tmp, 'flags'))) {
  fs.copyFileSync(path.join(tmp, 'flags', f), path.join(out, 'flags', f));
  total += fs.statSync(path.join(out, 'flags', f)).size / 1024;
}
console.log(`TOTAL (models+sounds+flags) ${total.toFixed(1)} KB`);
