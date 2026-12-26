import { describe, expect, it } from 'vitest';
import { RoomManager } from '../server/rooms';

function createManager() {
  const closed: Array<{ roomId: string; reason: string }> = [];
  const mgr = new RoomManager({
    onState: () => {},
    onEvents: () => {},
    onChat: () => {},
    onReveal: () => {},
    onRoomClosed: (roomId, reason) => {
      closed.push({ roomId, reason });
    },
  });
  return { mgr, closed };
}

describe('RoomManager Garbage Collector & memory hygiene', () => {
  it('xóa phòng trống (0 kết nối) sau 90s nhưng giữ lại ở mốc 60s để kịp F5', () => {
    const { mgr } = createManager();
    const res = mgr.createRoom('s1', { name: 'An' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const roomId = res.data.snapshot.roomId;
    mgr.handleDisconnect('s1');

    const now = Date.now();
    expect(mgr.runGarbageCollection(now + 60_000)).toBe(0);
    expect(mgr.stats().total).toBe(1);

    expect(mgr.runGarbageCollection(now + 91_000)).toBe(1);
    expect(mgr.stats().total).toBe(0);
    expect(mgr.getRoomInfo(roomId)?.exists).toBe(false);
    mgr.shutdown();
  });

  it('xóa phòng finished không còn người sau 15s', () => {
    const { mgr } = createManager();
    const c = mgr.createRoom('s1', { name: 'An' });
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    const roomId = c.data.snapshot.roomId;
    mgr.joinRoom('s2', { roomId, name: 'Bình' });
    mgr.startGame('s1');
    mgr.handleAction('s1', { type: 'resign' }); // kết thúc trận 1v1

    mgr.handleDisconnect('s1');
    mgr.handleDisconnect('s2');

    const now = Date.now();
    expect(mgr.runGarbageCollection(now + 10_000)).toBe(0);
    expect(mgr.runGarbageCollection(now + 16_000)).toBe(1);
    expect(mgr.stats().total).toBe(0);
    mgr.shutdown();
  });

  it('đóng phòng finished còn người xem sau 5 phút và gửi thông báo', () => {
    const { mgr, closed } = createManager();
    const c = mgr.createRoom('s1', { name: 'An' });
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    const roomId = c.data.snapshot.roomId;
    mgr.joinRoom('s2', { roomId, name: 'Bình' });
    mgr.startGame('s1');
    mgr.handleAction('s1', { type: 'resign' });

    const now = Date.now();
    expect(mgr.runGarbageCollection(now + 4 * 60_000)).toBe(0);
    expect(mgr.runGarbageCollection(now + 5 * 60_000 + 1_000)).toBe(1);
    expect(closed).toHaveLength(1);
    expect(closed[0].roomId).toBe(roomId);
    expect(closed[0].reason).toContain('5 phút');
    mgr.shutdown();
  });

  it('tự đóng phòng treo/bỏ dở không có hoạt động sau 25 phút', () => {
    const { mgr, closed } = createManager();
    const c = mgr.createRoom('s1', { name: 'An' });
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    const roomId = c.data.snapshot.roomId;

    const now = Date.now();
    expect(mgr.runGarbageCollection(now + 20 * 60_000)).toBe(0);
    expect(mgr.runGarbageCollection(now + 25 * 60_000 + 1_000)).toBe(1);
    expect(closed).toHaveLength(1);
    expect(closed[0].roomId).toBe(roomId);
    expect(closed[0].reason).toContain('25 phút');
    mgr.shutdown();
  });
});

describe('RoomManager Wardrobe pets & anti-duplicate colors', () => {
  it('áp dụng đúng pet và color hợp lệ khi tạo phòng', () => {
    const { mgr } = createManager();
    const res = mgr.createRoom('s1', { name: 'An', token: 'dragon', color: 'royal' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.snapshot.seats[0].token).toBe('dragon');
    expect(res.data.snapshot.seats[0].color).toBe('#7C3AED');
    mgr.shutdown();
  });

  it('tự gán màu trống kế tiếp nếu người mới vào trùng màu', () => {
    const { mgr } = createManager();
    const c = mgr.createRoom('s1', { name: 'An', token: 'fox', color: 'coral' });
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    const roomId = c.data.snapshot.roomId;
    const j = mgr.joinRoom('s2', { roomId, name: 'Bình', token: 'fox', color: 'coral' });
    expect(j.ok).toBe(true);
    if (!j.ok) return;
    const seats = j.data.snapshot.seats;
    expect(seats[0].color).toBe('#E63946');
    expect(seats[1].color).not.toBe(seats[0].color);
    // Cả 2 đều được phép dùng cùng pet nếu thích, phân biệt bằng màu
    expect(seats[1].token).toBe('fox');
    mgr.shutdown();
  });

  it('chặn đổi sang màu đang bị người khác chiếm và cho phép đổi sang màu/pet trống', () => {
    const { mgr } = createManager();
    const c = mgr.createRoom('s1', { name: 'An', token: 'cat', color: 'ocean' });
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    const roomId = c.data.snapshot.roomId;
    mgr.joinRoom('s2', { roomId, name: 'Bình', token: 'dog', color: 'teal' });

    const fail = mgr.updatePlayer('s2', { color: 'ocean' });
    expect(fail.ok).toBe(false);

    const okColor = mgr.updatePlayer('s2', { color: 'saffron', token: 'unicorn' });
    expect(okColor.ok).toBe(true);

    const s2 = mgr.createRoom('s3', { name: 'Chi' });
    expect(s2.ok).toBe(true);
    mgr.shutdown();
  });
});
