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
