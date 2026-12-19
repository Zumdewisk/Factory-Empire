import { campaignName } from '../engine/landExpansion';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { watchCloudSaves } from '../firebase';
import { listMergedSaveSlots } from '../storage/saveManager';
import type { SaveSlotMeta } from '../types/game';

// Keep an already-open menu current when another device finishes uploading.
export function useSaveSlots(user: User | null) {
  const [slots, setSlots] = useState<SaveSlotMeta[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const remote = useRef<SaveSlotMeta[]>([]);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++generation.current;
    const merged = await listMergedSaveSlots(user, remote.current);
    if (request === generation.current) setSlots(merged.map(slot => ({...slot, name: campaignName(slot.name, slot.seed)})));
  }, [user]);

  useEffect(() => {
    remote.current = [];
    setUnavailable(false);
    void refresh();
    const stop = user?.emailVerified && watchCloudSaves(user, (rows) => {
      remote.current = rows ?? [];
      setUnavailable(rows === null);
      void refresh();
    });
    return () => {
      generation.current++;
      if (stop) stop();
    };
  }, [user, user?.emailVerified, refresh]);

  return { slots, refresh, unavailable };
}
