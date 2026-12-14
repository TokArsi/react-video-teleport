import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";

import { reparentVideoElement } from "./reparent.js";
import { resolveActiveSlot, type SlotEntry } from "./slot-registry.js";
import { createTeleportStore, type TeleportStore, type VideoPlaybackState } from "./store.js";

export type { VideoPlaybackState } from "./store.js";

export interface VideoTeleportActions {
  getVideoElement: () => HTMLVideoElement | null;
  loadSource: (src: string, options?: { autoplay?: boolean; poster?: string }) => void;
  setMediaStream: (stream: MediaStream | null, options?: { autoplay?: boolean }) => void;
  play: () => Promise<void>;
  pause: () => void;
  togglePlay: () => Promise<void>;
  seek: (seconds: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  setPlaybackRate: (rate: number) => void;
  togglePiP: () => Promise<void>;
  pinSlot: (slotId: string | null) => void;
  /** Internal slot lifecycle methods used by <VideoSlot> */
  registerSlot: (id: string, container: HTMLElement, priority: number) => void;
  unregisterSlot: (id: string, container: HTMLElement) => void;
}

export interface VideoTeleportContextValue extends VideoTeleportActions {
  state: VideoPlaybackState;
  videoElement: HTMLVideoElement | null;
}

interface InternalContextValue {
  store: TeleportStore;
  actions: VideoTeleportActions;
}

const InternalTeleportContext = createContext<InternalContextValue | null>(null);

export interface VideoTeleportProviderProps {
  children: React.ReactNode;
  initialSrc?: string;
  initialMuted?: boolean;
  playsInline?: boolean;
  controls?: boolean;
  videoClassName?: string;
  /** Enable smooth GPU-accelerated FLIP flight animation when <video> teleports between slots (default: true) */
  animateTeleport?: boolean;
  /** Flight animation duration in ms (default: 380) */
  teleportDurationMs?: number;
  /** Called once when the persistent <video> DOM element is created (ideal for hls.js / analytics) */
  onVideoReady?: (video: HTMLVideoElement) => void | (() => void);
  onTeleport?: (fromSlotId: string | null, toSlotId: string | null) => void;
}

export function VideoTeleportProvider({
  children,
  initialSrc,
  initialMuted = false,
  playsInline = true,
  controls = false,
  videoClassName,
  animateTeleport = true,
  teleportDurationMs = 380,
  onVideoReady,
  onTeleport,
}: VideoTeleportProviderProps): React.JSX.Element {
  const parkingRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const slotsRef = useRef<Map<string, SlotEntry>>(new Map());
  const orderSeqRef = useRef(0);
  const activeSlotIdRef = useRef<string | null>(null);
  const pinnedSlotIdRef = useRef<string | null>(null);
  const onTeleportRef = useRef(onTeleport);
  const onVideoReadyRef = useRef(onVideoReady);
  onTeleportRef.current = onTeleport;
  onVideoReadyRef.current = onVideoReady;

  const storeRef = useRef<TeleportStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = createTeleportStore({
      src: initialSrc ?? null,
      hasMediaStream: false,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      volume: 1,
      muted: initialMuted,
      playbackRate: 1,
      isPiP: false,
      activeSlotId: null,
      leavingSlotId: null,
      isTeleporting: false,
      pinnedSlotId: null,
      mountedSlotIds: [],
      teleportCount: 0,
      lastMoveUsedAtomicApi: false,
    });
  }
  const store = storeRef.current;

  const flightSeqRef = useRef(0);

  const syncSlotAttachment = useCallback(() => {
    const video = videoRef.current;
    const parking = parkingRef.current;
    if (!video || !parking) return;

    const targetSlot = resolveActiveSlot(slotsRef.current, pinnedSlotIdRef.current);
    const targetContainer = targetSlot ? targetSlot.container : parking;
    const nextSlotId = targetSlot ? targetSlot.id : null;
    const prevSlotId = activeSlotIdRef.current;

    const flightToken = ++flightSeqRef.current;
    const { moved, usedMoveBefore, isFlying } = reparentVideoElement(video, targetContainer, {
      animate: animateTeleport && Boolean(targetSlot) && prevSlotId !== null,
      durationMs: teleportDurationMs,
      onFlightEnd: () => {
        if (flightSeqRef.current !== flightToken) return;
        store.setState((prev) =>
          prev.isTeleporting || prev.leavingSlotId !== null
            ? { ...prev, isTeleporting: false, leavingSlotId: null }
            : prev,
        );
      },
    });
    const mountedSlotIds = [...slotsRef.current.keys()];

    if (moved || prevSlotId !== nextSlotId) {
      activeSlotIdRef.current = nextSlotId;
      if (prevSlotId !== nextSlotId) {
        onTeleportRef.current?.(prevSlotId, nextSlotId);
      }
      store.setState((prev) => ({
        ...prev,
        activeSlotId: nextSlotId,
        leavingSlotId: isFlying ? prevSlotId : null,
        isTeleporting: isFlying,
        pinnedSlotId: pinnedSlotIdRef.current,
        mountedSlotIds,
        teleportCount: prevSlotId !== nextSlotId ? prev.teleportCount + 1 : prev.teleportCount,
        lastMoveUsedAtomicApi: moved ? usedMoveBefore : prev.lastMoveUsedAtomicApi,
      }));
    } else {
      store.setState((prev) =>
        prev.mountedSlotIds.length === mountedSlotIds.length &&
        prev.mountedSlotIds.every((id, i) => id === mountedSlotIds[i])
          ? prev
          : { ...prev, mountedSlotIds },
      );
    }
  }, [store, animateTeleport, teleportDurationMs]);

  useLayoutEffect(() => {
    const parking = parkingRef.current;
    if (!parking) return;

    const video = document.createElement("video");
    video.playsInline = playsInline;
    video.muted = initialMuted;
    video.controls = controls;
    video.style.width = "100%";
    video.style.height = "100%";
    video.style.display = "block";
    video.style.objectFit = "cover";
    if (videoClassName) video.className = videoClassName;
    if (initialSrc) video.src = initialSrc;

    parking.appendChild(video);
    videoRef.current = video;

    const handlePlay = () => store.setState((s) => (s.isPlaying ? s : { ...s, isPlaying: true }));
    const handlePause = () => store.setState((s) => (!s.isPlaying ? s : { ...s, isPlaying: false }));
    const handleTime = () =>
      store.setState((s) => {
        const nextDuration = Number.isFinite(video.duration) ? video.duration : s.duration;
        if (s.currentTime === video.currentTime && s.duration === nextDuration) return s;
        return { ...s, currentTime: video.currentTime, duration: nextDuration };
      });
    const handleVolume = () =>
      store.setState((s) =>
        s.volume === video.volume && s.muted === video.muted
          ? s
          : { ...s, volume: video.volume, muted: video.muted },
      );
    const handleRate = () =>
      store.setState((s) => (s.playbackRate === video.playbackRate ? s : { ...s, playbackRate: video.playbackRate }));
    const handleEnterPiP = () => store.setState((s) => (s.isPiP ? s : { ...s, isPiP: true }));
    const handleLeavePiP = () => store.setState((s) => (!s.isPiP ? s : { ...s, isPiP: false }));

    video.addEventListener("play", handlePlay);
    video.addEventListener("pause", handlePause);
    video.addEventListener("timeupdate", handleTime);
    video.addEventListener("loadedmetadata", handleTime);
    video.addEventListener("volumechange", handleVolume);
    video.addEventListener("ratechange", handleRate);
    video.addEventListener("enterpictureinpicture", handleEnterPiP);
    video.addEventListener("leavepictureinpicture", handleLeavePiP);

    const cleanupExternal = onVideoReadyRef.current?.(video);
    syncSlotAttachment();

    return () => {
      if (typeof cleanupExternal === "function") cleanupExternal();
      video.removeEventListener("play", handlePlay);
      video.removeEventListener("pause", handlePause);
      video.removeEventListener("timeupdate", handleTime);
      video.removeEventListener("loadedmetadata", handleTime);
      video.removeEventListener("volumechange", handleVolume);
      video.removeEventListener("ratechange", handleRate);
      video.removeEventListener("enterpictureinpicture", handleEnterPiP);
      video.removeEventListener("leavepictureinpicture", handleLeavePiP);
      video.pause();
      video.srcObject = null;
      video.remove();
      videoRef.current = null;
    };
    // Intentionally mounted once for provider lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.controls = controls;
    if (videoClassName !== undefined) video.className = videoClassName;
  }, [controls, videoClassName]);

  const actions = useMemo<VideoTeleportActions>(
    () => ({
      getVideoElement: () => videoRef.current,
      registerSlot: (id, container, priority) => {
        orderSeqRef.current += 1;
        slotsRef.current.set(id, { id, container, priority, order: orderSeqRef.current });
        syncSlotAttachment();
      },
      unregisterSlot: (id, container) => {
        const existing = slotsRef.current.get(id);
        if (existing && existing.container === container) {
          slotsRef.current.delete(id);
          syncSlotAttachment();
        }
      },
      loadSource: (src, options) => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = null;
        video.src = src;
        if (options?.poster !== undefined) video.poster = options.poster;
        store.setState((s) => ({ ...s, src, hasMediaStream: false, currentTime: 0 }));
        if (options?.autoplay) void video.play().catch(() => {});
      },
      setMediaStream: (stream, options) => {
        const video = videoRef.current;
        if (!video) return;
        if (stream) video.removeAttribute("src");
        video.srcObject = stream;
        store.setState((s) => ({ ...s, src: null, hasMediaStream: Boolean(stream) }));
        if (stream && options?.autoplay) void video.play().catch(() => {});
      },
      play: async () => {
        await videoRef.current?.play();
      },
      pause: () => {
        videoRef.current?.pause();
      },
      togglePlay: async () => {
        const video = videoRef.current;
        if (!video) return;
        if (video.paused) await video.play();
        else video.pause();
      },
      seek: (seconds) => {
        const video = videoRef.current;
        if (!video) return;
        const clamped = Math.max(0, Number.isFinite(video.duration) ? Math.min(seconds, video.duration) : seconds);
        video.currentTime = clamped;
        store.setState((s) => ({ ...s, currentTime: clamped }));
      },
      setVolume: (volume) => {
        const video = videoRef.current;
        if (!video) return;
        const clamped = Math.max(0, Math.min(1, volume));
        video.volume = clamped;
        if (clamped > 0 && video.muted) video.muted = false;
      },
      toggleMute: () => {
        const video = videoRef.current;
        if (!video) return;
        video.muted = !video.muted;
      },
      setPlaybackRate: (rate) => {
        const video = videoRef.current;
        if (!video) return;
        video.playbackRate = Math.max(0.25, Math.min(4, rate));
      },
      togglePiP: async () => {
        const video = videoRef.current;
        if (!video || typeof document === "undefined") return;
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else if (typeof video.requestPictureInPicture === "function") {
          await video.requestPictureInPicture();
        }
      },
      pinSlot: (slotId) => {
        pinnedSlotIdRef.current = slotId;
        syncSlotAttachment();
      },
    }),
    [store, syncSlotAttachment],
  );

  // Context value identity is completely stable — provider never re-renders children on state ticks
  const internalValue = useMemo<InternalContextValue>(() => ({ store, actions }), [store, actions]);

  return (
    <InternalTeleportContext.Provider value={internalValue}>
      <div
        ref={parkingRef}
        data-video-teleport-parking="true"
        aria-hidden="true"
        style={{
          position: "fixed",
          width: 1,
          height: 1,
          overflow: "hidden",
          opacity: 0,
          pointerEvents: "none",
          left: -9999,
          top: -9999,
        }}
      />
      {children}
    </InternalTeleportContext.Provider>
  );
}

function useInternalContext(): InternalContextValue {
  const ctx = useContext(InternalTeleportContext);
  if (!ctx) {
    throw new Error("VideoTeleport hooks and <VideoSlot> must be used within a <VideoTeleportProvider>.");
  }
  return ctx;
}

/**
 * Subscribe to a narrow slice of playback state via `useSyncExternalStore`.
 * Components only re-render when the selected value actually changes (`Object.is`).
 */
export function useVideoSelector<T>(selector: (state: VideoPlaybackState) => T): T {
  const { store } = useInternalContext();
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getSnapshot()),
    () => selector(store.getSnapshot()),
  );
}

/**
 * Stable playback actions without subscribing to any playback state changes.
 */
export function useVideoActions(): VideoTeleportActions {
  return useInternalContext().actions;
}

/**
 * Convenience hook returning full playback state + actions.
 * Prefer `useVideoSelector` + `useVideoActions` in performance-critical UI.
 */
export function useVideoTeleport(): VideoTeleportContextValue {
  const { actions } = useInternalContext();
  const state = useVideoSelector((s) => s);
  return {
    ...actions,
    state,
    videoElement: actions.getVideoElement(),
  };
}

export interface VideoSlotProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "children"> {
  /** Unique slot identifier (e.g. "lesson-hero", "mini-player", "catalog-preview") */
  id: string;
  /** Higher priority wins automatically when multiple slots are mounted simultaneously (default: 0) */
  priority?: number;
  /** Optional placeholder rendered when another slot currently holds the <video> */
  fallback?: React.ReactNode;
}

export function VideoSlot({
  id,
  priority = 0,
  fallback,
  style,
  ...divProps
}: VideoSlotProps): React.JSX.Element {
  const { registerSlot, unregisterSlot } = useVideoActions();
  // Narrow subscriptions: <VideoSlot> NEVER re-renders on timeupdate, volume, or playback ticks
  const isActive = useVideoSelector((s) => s.activeSlotId === id);
  // Suppress fallback on the source slot while the <video> is actively flying away from it
  const isLeaving = useVideoSelector((s) => s.leavingSlotId === id);
  const hostRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    registerSlot(id, el, priority);
    return () => unregisterSlot(id, el);
  }, [id, priority, registerSlot, unregisterSlot]);

  return (
    <div
      {...divProps}
      data-video-slot={id}
      data-video-slot-active={isActive ? "true" : "false"}
      data-video-slot-leaving={isLeaving ? "true" : "false"}
      style={{ position: "relative", overflow: "hidden", ...style }}
    >
      <div ref={hostRef} style={{ width: "100%", height: "100%" }} />
      {!isActive && !isLeaving && fallback ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {fallback}
        </div>
      ) : null}
    </div>
  );
}
