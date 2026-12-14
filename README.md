# react-video-teleport

**[Live Interactive Demo →](https://tokarsi.github.io/react-video-teleport/)**

Zero-dependency React 18/19 library for **seamless DOM teleportation of a single persistent `<video>` element** across arbitrary UI slots (lesson hero ↔ floating mini-player ↔ route transitions) without unmounting or reloading the media stream.

## The Problem

In LMS, video, and podcast apps, navigating from a Lesson page to a Course Catalog (or docking a player into a floating mini-player) normally unmounts the `<video>` component and mounts a new one. Even with `ReactDOM.createPortal`, switching portal targets removes and re-inserts the DOM node, causing playback stalls, HLS re-buffering, or lost state.

## How `react-video-teleport` Solves It

1. **Single persistent `<video>` DOM node:** `<VideoTeleportProvider>` creates one `<video>` element once and parks it in an off-screen connected host whenever no slot is mounted.
2. **Atomic DOM reparenting (`Element.prototype.moveBefore`):** Uses the modern DOM atomic move API (Chrome 133+) to move the live `<video>` node across containers without pausing playback, with automatic fallback to `appendChild` + playback-state preservation on older browsers.
3. **Priority-based slot resolution:** Mount `<VideoSlot id="lesson-hero" priority={10} />` and `<VideoSlot id="mini-player" priority={1} />`. When the user leaves the lesson page, `"lesson-hero"` unmounts and the exact same `<video>` node automatically teleports into `"mini-player"` with zero stream reload.
4. **Zero-rerender selector store (`useSyncExternalStore`):** `<VideoSlot>` subscribes only to `s => s.activeSlotId === id`, so 4×/sec `timeupdate` ticks trigger **zero re-renders** on slots or unrelated controls. Use `useVideoSelector` + `useVideoActions` for fine-grained subscriptions.
5. **External engine hook (`onVideoReady`):** Attach `hls.js`, `dash.js`, or custom analytics directly to the persistent `<video>` DOM element once on mount, with automatic cleanup support.

---

## Quick Usage

```tsx
import { VideoTeleportProvider, VideoSlot, useVideoTeleport } from "react-video-teleport";

function App() {
  return (
    <VideoTeleportProvider initialSrc="/lesson-01.mp4">
      <Router />
      {/* Always mounted at low priority — catches the video whenever hero unmounts */}
      <VideoSlot id="mini-player" priority={1} className="floating-mini-player" />
    </VideoTeleportProvider>
  );
}

function LessonPage() {
  const { state, togglePlay, togglePiP } = useVideoTeleport();

  return (
    <main>
      <VideoSlot
        id="lesson-hero"
        priority={10}
        className="hero-video"
        fallback={<p>Playing in mini-player...</p>}
      />
      <button onClick={togglePlay}>{state.isPlaying ? "Pause" : "Play"}</button>
      <button onClick={togglePiP}>PiP</button>
    </main>
  );
}
```

---

## Run the Interactive Demo

```bash
npm install
npm run demo
```

The demo synthesizes an offline animated `MediaStream` with a live frame counter so you can switch between **Lesson Page**, **Catalog (Floating Mini-Player)**, and **Split View (Pin Toggle)** and observe continuous playback on the exact same `<video>` DOM element.

## Development

```bash
npm run typecheck
npm test
npm run build
npm run demo:build
```

## License

MIT
