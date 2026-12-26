# CREDITS – Nguồn tài nguyên

Tất cả asset được tải về và lưu trực tiếp trong `client/public/assets/` (không hotlink). Script tải lại: `scripts/fetch-assets.ps1`, nén: `scripts/optimize-assets.mjs`.

| Asset | Nguồn (GitHub public) | Tác giả | Giấy phép |
|---|---|---|---|
| `models/house.glb`, `fountain.glb`, `trees.glb`; âm thanh `placement-a`, `removal-a`, `toggle` | [KenneyNL/Starter-Kit-City-Builder](https://github.com/KenneyNL/Starter-Kit-City-Builder) | Kenney (kenney.nl) | Asset: **CC0 1.0** (repo code: MIT) |
| `models/coin.glb`; âm thanh `coin`, `land`, `jump` | [KenneyNL/Starter-Kit-3D-Platformer](https://github.com/KenneyNL/Starter-Kit-3D-Platformer) | Kenney | Asset: **CC0 1.0** (repo code: MIT) |
| `models/hotel.glb` (City Kit Commercial), `token-*.glb` (Car Kit) | [shorepine/kenney](https://github.com/shorepine/kenney) – mirror các bộ Kenney | Kenney | **CC0 1.0** (`kenney-LICENSE.txt`) |
| `flags/*.svg` | [lipis/flag-icons](https://github.com/lipis/flag-icons) | Panayiotis Lipiridis & contributors | **MIT** (`flag-icons-LICENSE.txt`) |
| `emoji/*.png` (Fluent Emoji 3D, thu nhỏ 96px) | [microsoft/fluentui-emoji](https://github.com/microsoft/fluentui-emoji) | Microsoft | **MIT** (`fluentui-emoji-LICENSE.txt`) |

Các model đã được xử lý bằng [glTF-Transform](https://github.com/donmccurdy/glTF-Transform) (MIT): bỏ tangent, gộp mesh, weld, quantize (KHR_mesh_quantization).
Xúc xắc, bàn cờ, chữ và một số hiệu ứng âm thanh (xúc xắc, tích-tắc) được tạo bằng code.

Thư viện: [three.js](https://github.com/mrdoob/three.js) (MIT), [Socket.IO](https://github.com/socketio/socket.io) (MIT), [Express](https://github.com/expressjs/express) (MIT).
