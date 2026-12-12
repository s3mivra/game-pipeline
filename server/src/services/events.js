import { EventEmitter } from 'node:events';
import { ActivityLog } from '../models/index.js';

/** In-process event bus; the socket layer subscribes and fans out to authenticated clients. */
export const bus = new EventEmitter();
bus.setMaxListeners(50);

export async function logActivity({ project, task, level = 'info', source, message, data }) {
  const entry = await ActivityLog.create({ project, task, level, source, message: String(message).slice(0, 4000), data });
  bus.emit('activity', entry.toObject());
  return entry;
}

export function emitTaskUpdate(task) {
  bus.emit('task', { _id: task._id, project: task.project, stage: task.stage, key: task.key, status: task.status, attempts: task.attempts, error: task.error });
}
