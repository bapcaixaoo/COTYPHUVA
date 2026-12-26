// Server Express + Socket.IO (phục vụ API, phòng online 1v1 và SPA client build)
import compression from 'compression';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Server, type Socket } from 'socket.io';
import type {
  Ack,
  AnimDonePayload,
  ChatSendPayload,
  CreateRoomPayload,
  JoinResult,
  JoinRoomPayload,
  RematchPayload,
  UpdatePlayerPayload,
} from '../shared/protocol';
import type { Action, GameOptions } from '../shared/types';
import { RoomManager } from './rooms';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const CLIENT_DIR = path.resolve(process.cwd(), 'dist', 'client');
const CLIENT_INDEX = path.join(CLIENT_DIR, 'index.html');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(compression());
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: { origin: true, credentials: true },
  pingInterval: 25_000,
  pingTimeout: 20_000,
  perMessageDeflate: false,
});

const rooms = new RoomManager({
  onState: (roomId, snapshot) => {
    io.to(roomId).emit('room:state', snapshot);
  },
  onEvents: (roomId, seq, events) => {
    io.to(roomId).emit('game:events', { roomId, seq, events });
  },
  onChat: (roomId, message) => {
    io.to(roomId).emit('chat:message', message);
  },
  onRoomClosed: (roomId, reason) => {
    io.to(roomId).emit('room:closed', { roomId, reason });
    io.in(roomId).socketsLeave(roomId);
  },
});

// ----------------------------------------------------------------- API routes

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    status: 'ok',
    uptime: Math.floor(process.uptime()),
    rooms: rooms.stats(),
    timestamp: Date.now(),
  });
});

app.get('/api/rooms/:roomId', (req, res) => {
  const info = rooms.getRoomInfo(req.params.roomId);
  if (!info) {
    res.status(400).json({ ok: false, error: 'Mã phòng không hợp lệ' });
    return;
  }
  res.json(info);
});

// ----------------------------------------------------------------- Static & SPA fallback

if (fs.existsSync(CLIENT_INDEX)) {
  app.use(
    express.static(CLIENT_DIR, {
      index: false,
      maxAge: '7d',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }),
  );

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(CLIENT_INDEX);
  });
} else {
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
      next();
      return;
    }
    res.status(200).json({
      ok: true,
      service: 'co-ty-phu-3d-server',
      message: 'Client build not found in dist/client. Run npm run build:client to serve the web UI.',
    });
  });
}

// ----------------------------------------------------------------- Socket.IO handlers

function reply<T>(ack: unknown, result: Ack<T>) {
  if (typeof ack === 'function') ack(result);
}

function moveSocketToRoom(socket: Socket, newRoomId: string, prevRoomId: string | null) {
  if (prevRoomId && prevRoomId !== newRoomId) {
    void socket.leave(prevRoomId);
  }
  void socket.join(newRoomId);
}

io.on('connection', (socket) => {
  socket.on('room:create', (payload: CreateRoomPayload, ack?: (r: Ack<JoinResult>) => void) => {
    const prev = rooms.socketRoomId(socket.id);
    const res = rooms.createRoom(socket.id, payload ?? {});
    if (!res.ok) {
      reply(ack, res);
      return;
    }
    moveSocketToRoom(socket, res.data.snapshot.roomId, prev);
    reply(ack, { ok: true, data: res.data });
  });

  socket.on('room:join', (payload: JoinRoomPayload, ack?: (r: Ack<JoinResult>) => void) => {
    const prev = rooms.socketRoomId(socket.id);
    const res = rooms.joinRoom(socket.id, payload);
    if (!res.ok) {
      reply(ack, res);
      return;
    }
    moveSocketToRoom(socket, res.data.snapshot.roomId, prev);
    reply(ack, { ok: true, data: res.data });
  });

  socket.on('room:leave', (ack?: (r: Ack) => void) => {
    const prev = rooms.socketRoomId(socket.id);
    if (prev) void socket.leave(prev);
    const res = rooms.leaveRoom(socket.id);
    reply(ack, res.ok ? { ok: true } : res);
  });

  socket.on('lobby:updatePlayer', (payload: UpdatePlayerPayload, ack?: (r: Ack) => void) => {
    const res = rooms.updatePlayer(socket.id, payload ?? {});
    reply(ack, res.ok ? { ok: true } : res);
  });

  socket.on('lobby:updateOptions', (payload: Partial<GameOptions>, ack?: (r: Ack) => void) => {
    const res = rooms.updateOptions(socket.id, payload ?? {});
    reply(ack, res.ok ? { ok: true } : res);
  });

  socket.on('lobby:start', (ack?: (r: Ack) => void) => {
    const res = rooms.startGame(socket.id);
    reply(ack, res.ok ? { ok: true } : res);
  });

  socket.on('room:rematch', (payloadOrAck?: RematchPayload | ((r: Ack) => void), maybeAck?: (r: Ack) => void) => {
    const ack = typeof payloadOrAck === 'function' ? payloadOrAck : maybeAck;
    const payload = typeof payloadOrAck === 'object' && payloadOrAck ? payloadOrAck : undefined;
    const res = rooms.rematch(socket.id, { instant: Boolean(payload?.instant) });
    reply(ack, res.ok ? { ok: true } : res);
  });

  socket.on('game:action', (action: Action, ack?: (r: Ack) => void) => {
    const res = rooms.handleAction(socket.id, action);
    reply(ack, res.ok ? { ok: true } : res);
  });

  socket.on('game:animDone', (payload: AnimDonePayload) => {
    rooms.handleAnimDone(socket.id, payload ?? { seq: 0 });
  });

  socket.on('chat:send', (payload: ChatSendPayload, ack?: (r: Ack) => void) => {
    const res = rooms.sendChat(socket.id, payload ?? {});
    reply(ack, res.ok ? { ok: true } : res);
  });

  socket.on('disconnect', () => {
    rooms.handleDisconnect(socket.id);
  });
});

// ----------------------------------------------------------------- Startup & shutdown

let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] ${signal} received, shutting down...`);
  rooms.shutdown();
  io.close(() => {
    httpServer.close(() => {
      process.exit(0);
    });
  });
  setTimeout(() => process.exit(0), 5_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

if (!process.env.VITEST) {
  httpServer.listen(PORT, HOST, () => {
    console.log(`[server] Cờ Tỷ Phú 3D listening on http://${HOST}:${PORT}`);
  });
}

export { app, httpServer, io, rooms };
