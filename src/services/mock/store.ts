import { createSeedDatabase, type MediNestDatabase } from './seed';

const STORAGE_KEY = 'medinest_db_v1';

let memoryDb: MediNestDatabase | null = null;
const listeners = new Set<() => void>();

export function getDb(): MediNestDatabase {
  if (memoryDb) return memoryDb;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      memoryDb = JSON.parse(raw) as MediNestDatabase;
      return memoryDb;
    }
  } catch {
    // ignore corrupt storage and reseed
  }
  memoryDb = createSeedDatabase();
  persistDb();
  return memoryDb;
}

export function persistDb(): void {
  if (!memoryDb) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryDb));
  } catch {
    // ignore quota errors in private browsing
  }
  listeners.forEach((fn) => fn());
}

export function resetDb(): MediNestDatabase {
  memoryDb = createSeedDatabase();
  persistDb();
  return memoryDb;
}

export function subscribeDb(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}
