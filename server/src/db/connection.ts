import mongoose from 'mongoose';
import { env } from '../config/env.js';

let supportsTransactions = false;

export async function connectDatabase(): Promise<void> {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 8000,
    maxPoolSize: 20,
  });

  // Detect replica set / Atlas support for multi-document transactions
  try {
    const admin = mongoose.connection.db?.admin();
    const hello = await admin?.command({ hello: 1 });
    supportsTransactions = Boolean(hello?.setName || hello?.msg === 'isdbgrid');
  } catch {
    supportsTransactions = false;
  }

  console.log(
    `[db] Connected to MongoDB (${supportsTransactions ? 'transactions enabled' : 'standalone atomic mode'})`
  );
}

export function canUseTransactions(): boolean {
  return supportsTransactions;
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
