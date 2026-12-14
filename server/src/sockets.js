import { Server } from 'socket.io';
import crypto from 'node:crypto';
import { bus } from './services/events.js';

const EVENTS = ['activity', 'task', 'stage', 'pipeline', 'agentRun', 'agentOutput', 'taskOutput', 'integration', 'approval', 'build', 'testResult', 'planLimits'];

export function attachSockets(httpServer, config) {
  const io = new Server(httpServer, { serveClient: false, cors: { origin: [`http://127.0.0.1:${config.port}`, 'http://localhost:5173', 'http://127.0.0.1:5173'] } });
  io.use((socket, next) => {
    const t = String(socket.handshake.auth?.token ?? '');
    const ok = t.length === config.apiToken.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(config.apiToken));
    next(ok ? undefined : new Error('unauthorized'));
  });
  const handlers = EVENTS.map((e) => [e, (payload) => io.emit(e, payload)]);
  for (const [e, h] of handlers) bus.on(e, h);
  return { io, close: () => { for (const [e, h] of handlers) bus.off(e, h); io.close(); } };
}
