import { useEffect, useState } from 'react';
import { subscribeDb } from '@/services/mock/store';

/**
 * Triggers a re-render whenever the local mock database updates (cross-role live demo).
 */
export function useStoreVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => subscribeDb(() => setVersion((v) => v + 1)), []);
  return version;
}
