import { AnimatePresence, motion } from "motion/react";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import {
  VideoSlot,
  VideoTeleportProvider,
  useVideoActions,
  useVideoSelector,
} from "../../src/index.js";
import "./styles.css";

function createStudioStream(): { stream: MediaStream; stop: () => void } {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d")!;
  let frame = 0;
  const start = performance.now();
  let rafId = 0;

  const formatTimecode = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const mins = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const secs = String(totalSec % 60).padStart(2, "0");
    const centis = String(Math.floor((ms % 1000) / 10)).padStart(2, "0");
    return `00:${mins}:${secs}.${centis}`;
  };

  const draw = () => {
    frame += 1;
    const elapsedMs = performance.now() - start;

    ctx.fillStyle = "#141413";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "rgba(255, 255, 255, 0.045)";
    ctx.lineWidth = 1;
    for (let x = 80; x < canvas.width; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 80; y < canvas.height; y += 80) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.arc(64, 62, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#a1a1aa";
    ctx.font = "500 20px ui-monospace, Menlo, monospace";
    ctx.fillText("SINGLE DOM <video> NODE", 84, 69);

    ctx.textAlign = "right";
    ctx.fillStyle = "#e4e4e7";
    ctx.fillText(`FRAME ${String(frame).padStart(5, "0")}`, canvas.width - 64, 69);
    ctx.textAlign = "left";

    ctx.fillStyle = "#fafaf9";
    ctx.font = "600 54px -apple-system, BlinkMacSystemFont, Inter, sans-serif";
    ctx.fillText("Atomic DOM Reparenting", 64, 290);

    ctx.fillStyle = "#a1a1aa";
    ctx.font = "400 26px -apple-system, BlinkMacSystemFont, Inter, sans-serif";
    ctx.fillText("Switch views or dock into the mini-player — playback never resets.", 64, 342);

    ctx.fillStyle = "#f4f4f5";
    ctx.font = "500 68px ui-monospace, Menlo, monospace";
    ctx.fillText(formatTimecode(elapsedMs), 64, 460);

    const barX = 64;
    const barY = 630;
    const barW = canvas.width - 128;
    const progress = (elapsedMs % 15000) / 15000;

    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(barX, barY, barW, 4);
    ctx.fillStyle = "#fafaf9";
    ctx.fillRect(barX, barY, barW * progress, 4);

    for (let i = 0; i < 18; i++) {
      const h = 10 + Math.abs(Math.sin(frame * 0.08 + i * 0.6)) * 32;
      ctx.fillStyle = "rgba(244, 244, 245, 0.28)";
      ctx.fillRect(canvas.width - 64 - i * 10, 456 - h, 4, h);
    }

    rafId = requestAnimationFrame(draw);
  };

  draw();
  const stream = canvas.captureStream(30);
  return {
    stream,
    stop: () => {
      cancelAnimationFrame(rafId);
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}

type Route = "lesson" | "catalog" | "split";

const TABS: Array<{ id: Route; label: string }> = [
  { id: "lesson", label: "Lesson" },
  { id: "catalog", label: "Courses" },
  { id: "split", label: "Side by side" },
];

const LESSONS = [
  { num: "01", title: "Why createPortal pauses media elements", desc: "Remove + insert cycles reset browser playback pipelines.", duration: "08:14" },
  { num: "02", title: "Atomic reparenting with Element.moveBefore", desc: "Moving a connected <video> across parents without tearing down frames.", duration: "11:40" },
  { num: "03", title: "Zero-rerender slots via useSyncExternalStore", desc: "Isolating 4Hz timeupdate ticks away from layout slots.", duration: "09:25" },
  { num: "04", title: "Attaching hls.js through onVideoReady", desc: "Keeping one adaptive stream alive across SPA routes.", duration: "12:05" },
];

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

function TelemetryStrip() {
  const activeSlotId = useVideoSelector((s) => s.activeSlotId);
  const teleportCount = useVideoSelector((s) => s.teleportCount);
  const usedAtomic = useVideoSelector((s) => s.lastMoveUsedAtomicApi);

  return (
    <div className="telemetry">
      <span className="telemetry-item">
        <span className="live-dot" />
        slot:{" "}
        <motion.strong
          key={activeSlotId ?? "parked"}
          initial={{ opacity: 0, y: -3 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          {activeSlotId ?? "parked"}
        </motion.strong>
      </span>
      <span className="telemetry-item">
        teleports:{" "}
        <motion.strong
          key={teleportCount}
          initial={{ scale: 1.25 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 500, damping: 28 }}
        >
          {teleportCount}
        </motion.strong>
      </span>
      <span className="telemetry-item">
        method: <strong>{usedAtomic ? "moveBefore" : "appendChild"}</strong>
      </span>
    </div>
  );
}

function DemoApp() {
  const actions = useVideoActions();
  const isPlaying = useVideoSelector((s) => s.isPlaying);
  const muted = useVideoSelector((s) => s.muted);
  const isPiP = useVideoSelector((s) => s.isPiP);
  const activeSlotId = useVideoSelector((s) => s.activeSlotId);
  const leavingSlotId = useVideoSelector((s) => s.leavingSlotId);
  const pinnedSlotId = useVideoSelector((s) => s.pinnedSlotId);

  const [route, setRoute] = useState<Route>("lesson");

  useEffect(() => {
    const { stream, stop } = createStudioStream();
    actions.setMediaStream(stream, { autoplay: true });
    return () => {
      actions.setMediaStream(null);
      stop();
    };
  }, [actions]);

  const navigate = (next: Route) => {
    actions.pinSlot(null);
    setRoute(next);
  };

  const showMiniDock =
    activeSlotId === "mini-player" || (route === "split" && leavingSlotId !== "mini-player");

  return (
    <div className="page">
      <header className="topbar">
        <div className="brand">
          <h1 className="brand-title">
            <a href="https://github.com/TokArsi/react-video-teleport" target="_blank" rel="noreferrer">
              react-video-teleport
            </a>
            <span className="version-tag">v0.2.0</span>
          </h1>
          <p className="brand-sub">Persistent &lt;video&gt; DOM teleportation across React slots</p>
        </div>

        <nav className="segmented" aria-label="View mode">
          {TABS.map((tab) => {
            const active = route === tab.id;
            return (
              <button key={tab.id} data-active={active} onClick={() => navigate(tab.id)}>
                {active && (
                  <motion.span
                    layoutId="active-tab-pill"
                    className="segmented-pill"
                    transition={{ type: "spring", stiffness: 460, damping: 34 }}
                  />
                )}
                <span className="segmented-label">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {(route === "lesson" || route === "split") && (
        <div className="stage-card" data-video-teleport-unclip="true">
          <VideoSlot
            id="lesson-hero"
            priority={10}
            className="hero-slot"
            fallback={
              <motion.div
                className="slot-fallback"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.25 }}
              >
                <span>Playing in the floating mini-player</span>
                <motion.button whileTap={{ scale: 0.96 }} className="btn" onClick={() => actions.pinSlot(null)}>
                  Return video here
                </motion.button>
              </motion.div>
            }
          />

          <div className="control-bar">
            <div className="control-group">
              <motion.button
                whileTap={{ scale: 0.96 }}
                className="btn btn-primary"
                onClick={() => void actions.togglePlay()}
              >
                {isPlaying ? "Pause" : "Play"}
              </motion.button>
              <motion.button whileTap={{ scale: 0.96 }} className="btn" onClick={actions.toggleMute}>
                {muted ? "Unmute" : "Mute"}
              </motion.button>
              <motion.button whileTap={{ scale: 0.96 }} className="btn" onClick={() => void actions.togglePiP()}>
                {isPiP ? "Exit PiP" : "PiP"}
              </motion.button>
              {route === "split" && (
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  className="btn"
                  onClick={() => actions.pinSlot(pinnedSlotId === "mini-player" ? null : "mini-player")}
                >
                  {pinnedSlotId === "mini-player" ? "Dock to hero" : "Send to mini-player"}
                </motion.button>
              )}
            </div>

            <TelemetryStrip />
          </div>
        </div>
      )}

      <AnimatePresence mode="wait">
        {(route === "lesson" || route === "split") && (
          <motion.div
            key="notes"
            className="lesson-notes"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
          >
            <div className="note-box">
              <h3>Smooth FLIP flight across slots</h3>
              <p>
                Switch to <strong>Courses</strong> or dock in <strong>Side by side</strong> — the exact same{" "}
                <code>&lt;video&gt;</code> glides directly into the mini-player without dropping frames.
              </p>
            </div>
            <div className="note-box">
              <h3>Zero slot re-renders</h3>
              <p>
                Each <code>&lt;VideoSlot&gt;</code> subscribes only to <code>activeSlotId === id</code> via{" "}
                <code>useSyncExternalStore</code>, keeping layout untouched during playback ticks.
              </p>
            </div>
          </motion.div>
        )}

        {route === "catalog" && (
          <motion.section
            key="catalog"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
          >
            <div className="catalog-header">
              <h2>Course Curriculum</h2>
              <span>Click any lesson to fly the video back to hero</span>
            </div>
            <div className="catalog-list">
              {LESSONS.map((lesson, idx) => (
                <motion.div
                  key={lesson.num}
                  className="catalog-row"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24, delay: idx * 0.045, ease: EASE_OUT_EXPO }}
                  whileHover={{ x: 3 }}
                  whileTap={{ scale: 0.995 }}
                  onClick={() => navigate("lesson")}
                >
                  <span className="catalog-num">{lesson.num}</span>
                  <div className="catalog-info">
                    <h3>{lesson.title}</h3>
                    <p>{lesson.desc}</p>
                  </div>
                  <span className="catalog-meta">{lesson.duration}</span>
                </motion.div>
              ))}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Kept laid out (never display:none) so FLIP always measures its exact destination rect */}
      <motion.aside
        className="mini-dock"
        data-video-teleport-unclip="true"
        initial={false}
        animate={{
          opacity: showMiniDock ? 1 : 0,
          y: showMiniDock ? 0 : 12,
        }}
        transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
        style={{
          pointerEvents: showMiniDock ? "auto" : "none",
        }}
      >
        <div className="mini-header">
          <span className="mini-header-left">
            <span className="live-dot" />
            Mini-player
          </span>
          <div className="mini-actions">
            <motion.button
              whileTap={{ scale: 0.94 }}
              className="mini-icon-btn"
              onClick={() => void actions.togglePlay()}
            >
              {isPlaying ? "Pause" : "Play"}
            </motion.button>
            <motion.button whileTap={{ scale: 0.94 }} className="mini-icon-btn" onClick={() => navigate("lesson")}>
              Expand
            </motion.button>
          </div>
        </div>
        <VideoSlot
          id="mini-player"
          priority={1}
          className="mini-slot"
          fallback={<div className="slot-fallback">Docked in lesson view</div>}
        />
      </motion.aside>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <VideoTeleportProvider initialMuted animateTeleport>
      <DemoApp />
    </VideoTeleportProvider>
  </React.StrictMode>,
);
