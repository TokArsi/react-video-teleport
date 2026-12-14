import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import {
  VideoSlot,
  VideoTeleportProvider,
  useVideoActions,
  useVideoSelector,
} from "../../src/index.js";
import "./styles.css";

/**
 * Generates an understated studio-style synthetic video MediaStream with a live
 * SMPTE timecode and frame counter so visitors can verify zero stream resets
 * during DOM teleportation without relying on external video hosts.
 */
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

    // Charcoal studio surface
    ctx.fillStyle = "#141413";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle architectural grid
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

    // Top metadata bar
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

    // Center editorial title & SMPTE clock
    ctx.fillStyle = "#fafaf9";
    ctx.font = "600 54px -apple-system, BlinkMacSystemFont, Inter, sans-serif";
    ctx.fillText("Atomic DOM Reparenting", 64, 290);

    ctx.fillStyle = "#a1a1aa";
    ctx.font = "400 26px -apple-system, BlinkMacSystemFont, Inter, sans-serif";
    ctx.fillText("Switch views or dock into the mini-player — playback never resets.", 64, 342);

    ctx.fillStyle = "#f4f4f5";
    ctx.font = "500 68px ui-monospace, Menlo, monospace";
    ctx.fillText(formatTimecode(elapsedMs), 64, 460);

    // Calm moving scrubber bar at bottom
    const barX = 64;
    const barY = 630;
    const barW = canvas.width - 128;
    const progress = (elapsedMs % 15000) / 15000;

    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(barX, barY, barW, 4);
    ctx.fillStyle = "#fafaf9";
    ctx.fillRect(barX, barY, barW * progress, 4);

    // Subtle audio-like bars on right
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

const LESSONS = [
  { num: "01", title: "Why createPortal pauses media elements", desc: "Remove + insert cycles reset browser playback pipelines.", duration: "08:14" },
  { num: "02", title: "Atomic reparenting with Element.moveBefore", desc: "Moving a connected <video> across parents without tearing down frames.", duration: "11:40" },
  { num: "03", title: "Zero-rerender slots via useSyncExternalStore", desc: "Isolating 4Hz timeupdate ticks away from layout slots.", duration: "09:25" },
  { num: "04", title: "Attaching hls.js through onVideoReady", desc: "Keeping one adaptive stream alive across SPA routes.", duration: "12:05" },
];

function TelemetryStrip() {
  const activeSlotId = useVideoSelector((s) => s.activeSlotId);
  const teleportCount = useVideoSelector((s) => s.teleportCount);
  const usedAtomic = useVideoSelector((s) => s.lastMoveUsedAtomicApi);

  return (
    <div className="telemetry">
      <span className="telemetry-item">
        <span className="live-dot" />
        slot: <strong>{activeSlotId ?? "parked"}</strong>
      </span>
      <span className="telemetry-item">
        teleports: <strong>{teleportCount}</strong>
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
          <button data-active={route === "lesson"} onClick={() => navigate("lesson")}>
            Lesson
          </button>
          <button data-active={route === "catalog"} onClick={() => navigate("catalog")}>
            Courses
          </button>
          <button data-active={route === "split"} onClick={() => navigate("split")}>
            Side by side
          </button>
        </nav>
      </header>

      {(route === "lesson" || route === "split") && (
        <>
          <div className="stage-card">
            <VideoSlot
              id="lesson-hero"
              priority={10}
              className="hero-slot"
              fallback={
                <div className="slot-fallback">
                  <span>Playing in the floating mini-player</span>
                  <button className="btn" onClick={() => actions.pinSlot(null)}>
                    Return video here
                  </button>
                </div>
              }
            />

            <div className="control-bar">
              <div className="control-group">
                <button className="btn btn-primary" onClick={() => void actions.togglePlay()}>
                  {isPlaying ? "Pause" : "Play"}
                </button>
                <button className="btn" onClick={actions.toggleMute}>
                  {muted ? "Unmute" : "Mute"}
                </button>
                <button className="btn" onClick={() => void actions.togglePiP()}>
                  {isPiP ? "Exit PiP" : "PiP"}
                </button>
                {route === "split" && (
                  <button
                    className="btn"
                    onClick={() => actions.pinSlot(pinnedSlotId === "mini-player" ? null : "mini-player")}
                  >
                    {pinnedSlotId === "mini-player" ? "Dock to hero" : "Send to mini-player"}
                  </button>
                )}
              </div>

              <TelemetryStrip />
            </div>
          </div>

          <div className="lesson-notes">
            <div className="note-box">
              <h3>Try switching to “Courses”</h3>
              <p>
                The hero slot unmounts and the exact same <code>&lt;video&gt;</code> node automatically moves to the
                lower-priority mini-player in the corner — watch the frame counter keep ticking without a hiccup.
              </p>
            </div>
            <div className="note-box">
              <h3>Zero slot re-renders</h3>
              <p>
                Each <code>&lt;VideoSlot&gt;</code> subscribes only to <code>activeSlotId === id</code> via{" "}
                <code>useSyncExternalStore</code>, so playback ticks never re-render your layout.
              </p>
            </div>
          </div>
        </>
      )}

      {route === "catalog" && (
        <section>
          <div className="catalog-header">
            <h2>Course Curriculum</h2>
            <span>Click any lesson to dock the video back to hero</span>
          </div>
          <div className="catalog-list">
            {LESSONS.map((lesson) => (
              <div key={lesson.num} className="catalog-row" onClick={() => navigate("lesson")}>
                <span className="catalog-num">{lesson.num}</span>
                <div className="catalog-info">
                  <h3>{lesson.title}</h3>
                  <p>{lesson.desc}</p>
                </div>
                <span className="catalog-meta">{lesson.duration}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <aside
        className="mini-dock"
        style={{
          display: activeSlotId === "mini-player" || route === "split" ? "block" : "none",
        }}
      >
        <div className="mini-header">
          <span className="mini-header-left">
            <span className="live-dot" />
            Mini-player
          </span>
          <div className="mini-actions">
            <button className="mini-icon-btn" onClick={() => void actions.togglePlay()}>
              {isPlaying ? "Pause" : "Play"}
            </button>
            <button className="mini-icon-btn" onClick={() => navigate("lesson")}>
              Expand
            </button>
          </div>
        </div>
        <VideoSlot
          id="mini-player"
          priority={1}
          className="mini-slot"
          fallback={<div className="slot-fallback">Docked in lesson view</div>}
        />
      </aside>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <VideoTeleportProvider initialMuted>
      <DemoApp />
    </VideoTeleportProvider>
  </React.StrictMode>,
);
