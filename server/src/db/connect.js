import mongoose from 'mongoose';

export async function connectDb(uri, { serverSelectionTimeoutMS = 5000 } = {}) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS, maxPoolSize: 10 });
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  return mongoose.connection;
}

export function dbState() {
  return ['disconnected', 'connected', 'connecting', 'disconnecting'][mongoose.connection.readyState] ?? 'unknown';
}

export async function disconnectDb() { await mongoose.disconnect(); }
