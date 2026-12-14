export interface VideoPlaybackState {
  src: string | null;
  hasMediaStream: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  playbackRate: number;
  isPiP: boolean;
  activeSlotId: string | null;
  leavingSlotId: string | null;
  isTeleporting: boolean;
  pinnedSlotId: string | null;
  mountedSlotIds: string[];
  teleportCount: number;
  lastMoveUsedAtomicApi: boolean;
}

export type StoreListener = () => void;

export interface TeleportStore {
  getSnapshot: () => VideoPlaybackState;
  subscribe: (listener: StoreListener) => () => void;
  setState: (updater: (prev: VideoPlaybackState) => VideoPlaybackState) => void;
}

/**
 * Tiny zero-dependency external store compatible with React 18/19 `useSyncExternalStore`.
 * Lets `<VideoSlot>` and UI controls subscribe to narrow slices (e.g. `activeSlotId`)
 * so high-frequency `timeupdate` ticks cause zero unnecessary re-renders.
 */
export function createTeleportStore(initialState: VideoPlaybackState): TeleportStore {
  let state = initialState;
  const listeners = new Set<StoreListener>();

  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setState: (updater) => {
      const next = updater(state);
      if (Object.is(next, state)) return;
      state = next;
      for (const listener of listeners) {
        listener();
      }
    },
  };
}
