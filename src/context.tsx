import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { reparentVideoElement } from "./reparent.js";
import { resolveActiveSlot, type SlotEntry } from "./slot-registry.js";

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
  pinnedSlotId: string | null;
  mountedSlotIds: string[];
  teleportCount: number;
  lastMoveUsedAtomicApi: boolean;
}

export interface VideoTeleportContextValue {
  state: VideoPlaybackState;
  videoElement: HTMLVideoElement | null;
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

const VideoTeleportContext = createContext<VideoTeleportContextValue | null>(null);

export interface VideoTeleportProviderProps {
  children: React.ReactNode;
  initialSrc?: string;
  initialMuted?: boolean;
  playsInline?: boolean;
  controls?: boolean;
  videoClassName?: string;
  onTeleport?: (fromSlotId: string | null, toSlotId: string | null) => void;
}

export function VideoTeleportProvider({
  children,
  initialSrc,
  initialMuted = false,
  playsInline = true,
  controls = false,
  videoClassName,
  onTeleport,
}: VideoTeleportProviderProps): React.JSX.Element {
  const parkingRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const slotsRef = useRef<Map<string, SlotEntry>>(new Map());
  const orderSeqRef = useRef(0);
  const activeSlotIdRef = useRef<string | null>(null);
  const pinnedSlotIdRef = useRef<string | null>(null);
  const onTeleportRef = useRef(onTeleport);
  onTeleportRef.current = onTeleport;

  const [state, setState] = useState<VideoPlaybackState>({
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
    pinnedSlotId: null,
    mountedSlotIds: [],
    teleportCount: 0,
    lastMoveUsedAtomicApi: false,
  });

  const syncSlotAttachment = useCallback(() => {
    const video = videoRef.current;
    const parking = parkingRef.current;
    if (!video || !parking) return;

    const targetSlot = resolveActiveSlot(slotsRef.current, pinnedSlotIdRef.current);
    const targetContainer = targetSlot ? targetSlot.container : parking;
    const nextSlotId = targetSlot ? targetSlot.id : null;
    const prevSlotId = activeSlotIdRef.current;

    const { moved, usedMoveBefore } = reparentVideoElement(video, targetContainer);
    const mountedSlotIds = [...slotsRef.current.keys()];

    if (moved || prevSlotId !== nextSlotId) {
      activeSlotIdRef.current = nextSlotId;
      if (prevSlotId !== nextSlotId) {
        onTeleportRef.current?.(prevSlotId, nextSlotId);
      }
      setState((prev) => ({
        ...prev,
        activeSlotId: nextSlotId,
        pinnedSlotId: pinnedSlotIdRef.current,
        mountedSlotIds,
        teleportCount: prevSlotId !== nextSlotId ? prev.teleportCount + 1 : prev.teleportCount,
        lastMoveUsedAtomicApi: moved ? usedMoveBefore : prev.lastMoveUsedAtomicApi,
      }));
    } else {
      setState((prev) =>
        prev.mountedSlotIds.length === mountedSlotIds.length &&
        prev.mountedSlotIds.every((id, i) => id === mountedSlotIds[i])
          ? prev
          : { ...prev, mountedSlotIds },
      );
    }
  }, []);

  // Create persistent <video> element once on mount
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

    const handlePlay = () => setState((s) => ({ ...s, isPlaying: true }));
    const handlePause = () => setState((s) => ({ ...s, isPlaying: false }));
    const handleTime = () =>
      setState((s) => ({
        ...s,
        currentTime: video.currentTime,
        duration: Number.isFinite(video.duration) ? video.duration : s.duration,
      }));
    const handleVolume = () => setState((s) => ({ ...s, volume: video.volume, muted: video.muted }));
    const handleRate = () => setState((s) => ({ ...s, playbackRate: video.playbackRate }));
    const handleEnterPiP = () => setState((s) => ({ ...s, isPiP: true }));
    const handleLeavePiP = () => setState((s) => ({ ...s, isPiP: false }));

    video.addEventListener("play", handlePlay);
    video.addEventListener("pause", handlePause);
    video.addEventListener("timeupdate", handleTime);
    video.addEventListener("loadedmetadata", handleTime);
    video.addEventListener("volumechange", handleVolume);
    video.addEventListener("ratechange", handleRate);
    video.addEventListener("enterpictureinpicture", handleEnterPiP);
    video.addEventListener("leavepictureinpicture", handleLeavePiP);

    syncSlotAttachment();

    return () => {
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

  // Sync dynamic controls/className props
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.controls = controls;
    if (videoClassName !== undefined) video.className = videoClassName;
  }, [controls, videoClassName]);

  const registerSlot = useCallback(
    (id: string, container: HTMLElement, priority: number) => {
      orderSeqRef.current += 1;
      slotsRef.current.set(id, { id, container, priority, order: orderSeqRef.current });
      syncSlotAttachment();
    },
    [syncSlotAttachment],
  );

  const unregisterSlot = useCallback(
    (id: string, container: HTMLElement) => {
      const existing = slotsRef.current.get(id);
      if (existing && existing.container === container) {
        slotsRef.current.delete(id);
        syncSlotAttachment();
      }
    },
    [syncSlotAttachment],
  );

  const loadSource = useCallback((src: string, options?: { autoplay?: boolean; poster?: string }) => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = null;
    video.src = src;
    if (options?.poster !== undefined) video.poster = options.poster;
    setState((s) => ({ ...s, src, hasMediaStream: false, currentTime: 0 }));
    if (options?.autoplay) {
      void video.play().catch(() => {});
    }
  }, []);

  const setMediaStream = useCallback((stream: MediaStream | null, options?: { autoplay?: boolean }) => {
    const video = videoRef.current;
    if (!video) return;
    if (stream) video.removeAttribute("src");
    video.srcObject = stream;
    setState((s) => ({ ...s, src: null, hasMediaStream: Boolean(stream) }));
    if (stream && options?.autoplay) {
      void video.play().catch(() => {});
    }
  }, []);

  const play = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    await video.play();
  }, []);

  const pause = useCallback(() => {
    videoRef.current?.pause();
  }, []);

  const togglePlay = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) await video.play();
    else video.pause();
  }, []);

  const seek = useCallback((seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    const clamped = Math.max(0, Number.isFinite(video.duration) ? Math.min(seconds, video.duration) : seconds);
    video.currentTime = clamped;
    setState((s) => ({ ...s, currentTime: clamped }));
  }, []);

  const setVolume = useCallback((volume: number) => {
    const video = videoRef.current;
    if (!video) return;
    const clamped = Math.max(0, Math.min(1, volume));
    video.volume = clamped;
    if (clamped > 0 && video.muted) video.muted = false;
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = Math.max(0.25, Math.min(4, rate));
  }, []);

  const togglePiP = useCallback(async () => {
    const video = videoRef.current;
    if (!video || typeof document === "undefined") return;
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
    } else if (typeof video.requestPictureInPicture === "function") {
      await video.requestPictureInPicture();
    }
  }, []);

  const pinSlot = useCallback(
    (slotId: string | null) => {
      pinnedSlotIdRef.current = slotId;
      syncSlotAttachment();
    },
    [syncSlotAttachment],
  );

  const value = useMemo<VideoTeleportContextValue>(
    () => ({
      state,
      videoElement: videoRef.current,
      loadSource,
      setMediaStream,
      play,
      pause,
      togglePlay,
      seek,
      setVolume,
      toggleMute,
      setPlaybackRate,
      togglePiP,
      pinSlot,
      registerSlot,
      unregisterSlot,
    }),
    [
      state,
      loadSource,
      setMediaStream,
      play,
      pause,
      togglePlay,
      seek,
      setVolume,
      toggleMute,
      setPlaybackRate,
      togglePiP,
      pinSlot,
      registerSlot,
      unregisterSlot,
    ],
  );

  return (
    <VideoTeleportContext.Provider value={value}>
      {/* Hidden parking container keeps the <video> connected in DOM when no slot is mounted */}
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
    </VideoTeleportContext.Provider>
  );
}

export function useVideoTeleport(): VideoTeleportContextValue {
  const ctx = useContext(VideoTeleportContext);
  if (!ctx) {
    throw new Error("useVideoTeleport must be used within a <VideoTeleportProvider>.");
  }
  return ctx;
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
  const { state, registerSlot, unregisterSlot } = useVideoTeleport();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const isActive = state.activeSlotId === id;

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
      style={{ position: "relative", overflow: "hidden", ...style }}
    >
      <div ref={hostRef} style={{ width: "100%", height: "100%" }} />
      {!isActive && fallback ? (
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
