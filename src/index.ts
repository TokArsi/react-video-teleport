export {
  VideoSlot,
  VideoTeleportProvider,
  useVideoActions,
  useVideoSelector,
  useVideoTeleport,
  type VideoPlaybackState,
  type VideoSlotProps,
  type VideoTeleportActions,
  type VideoTeleportContextValue,
  type VideoTeleportProviderProps,
} from "./context.js";
export { reparentVideoElement, type ReparentOptions, type ReparentResult } from "./reparent.js";
export { resolveActiveSlot, type SlotEntry } from "./slot-registry.js";
export { createTeleportStore, type TeleportStore } from "./store.js";
