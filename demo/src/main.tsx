import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { VideoSlot, VideoTeleportProvider, useVideoTeleport } from "../../src/index.js";

/**
 * Generates an offline, zero-CORS animated MediaStream with a live frame counter
 * so visitors can visually prove that teleporting <video> across routes never reloads
 * or drops playback state.
 */
function createSyntheticVideoStream(): { stream: MediaStream; stop: () => void } {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext("2d")!;
  let frame = 0;
  const startTime = performance.now();
  let rafId = 0;

  const draw = () => {
    frame += 1;
    const elapsedSec = ((performance.now() - startTime) / 1000).toFixed(2);
    const hue = (frame * 0.7) % 360;

    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, `hsl(${hue}, 65%, 18%)`);
    grad.addColorStop(1, `hsl(${(hue + 60) % 360}, 70%, 10%)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Animated wave
    ctx.strokeStyle = `hsla(${(hue + 140) % 360}, 90%, 65%, 0.75)`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let x = 0; x <= canvas.width; x += 12) {
      const y = 270 + Math.sin(x * 0.014 + frame * 0.06) * 70 + Math.cos(x * 0.007 - frame * 0.04) * 35;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 42px system-ui, sans-serif";
    ctx.fillText("LIVE PERSISTENT <video> STREAM", 48, 96);

    ctx.fillStyle = "#93c5fd";
    ctx.font = "600 32px ui-monospace, monospace";
    ctx.fillText(`Frame: #${String(frame).padStart(5, "0")}   Elapsed: ${elapsedSec}s`, 48, 156);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "400 22px system-ui, sans-serif";
    ctx.fillText("Switch pages or pin mini-player — zero stream reload, exact same DOM node.", 48, 490);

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

function DemoWorkspace() {
  const { state, setMediaStream, togglePlay, toggleMute, togglePiP, pinSlot } = useVideoTeleport();
  const [route, setRoute] = useState<Route>("lesson");

  useEffect(() => {
    const { stream, stop } = createSyntheticVideoStream();
    setMediaStream(stream, { autoplay: true });
    return () => {
      setMediaStream(null);
      stop();
    };
  }, [setMediaStream]);

  const btnStyle = (active: boolean): React.CSSProperties => ({
    padding: "8px 14px",
    borderRadius: 8,
    border: active ? "1px solid #60a5fa" : "1px solid #334155",
    background: active ? "#1d4ed8" : "#1e293b",
    color: "#f8fafc",
    cursor: "pointer",
    fontWeight: 600,
    fontSize: 13,
  });

  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: "28px 20px 120px" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 20 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>react-video-teleport</h1>
          <p style={{ margin: "4px 0 0", color: "#94a3b8", fontSize: 14 }}>
            Active slot: <strong style={{ color: "#60a5fa" }}>{state.activeSlotId ?? "parked"}</strong> &middot; Teleports:{" "}
            <strong>{state.teleportCount}</strong> &middot; Atomic <code>moveBefore</code>:{" "}
            <strong>{state.lastMoveUsedAtomicApi ? "yes" : "fallback"}</strong>
          </p>
        </div>

        <nav style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button style={btnStyle(route === "lesson")} onClick={() => { pinSlot(null); setRoute("lesson"); }}>
            1. Lesson Page (Hero)
          </button>
          <button style={btnStyle(route === "catalog")} onClick={() => { pinSlot(null); setRoute("catalog"); }}>
            2. Browse Catalog (Mini-Player)
          </button>
          <button style={btnStyle(route === "split")} onClick={() => { pinSlot(null); setRoute("split"); }}>
            3. Split View (Pin Toggle)
          </button>
        </nav>
      </header>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 20 }}>
        <button style={btnStyle(false)} onClick={() => void togglePlay()}>
          {state.isPlaying ? "Pause" : "Play"}
        </button>
        <button style={btnStyle(false)} onClick={toggleMute}>
          {state.muted ? "Unmute" : "Mute"}
        </button>
        <button style={btnStyle(false)} onClick={() => void togglePiP()}>
          {state.isPiP ? "Exit PiP" : "Picture-in-Picture"}
        </button>
        {route === "split" && (
          <button
            style={btnStyle(state.pinnedSlotId === "mini-player")}
            onClick={() => pinSlot(state.pinnedSlotId === "mini-player" ? null : "mini-player")}
          >
            {state.pinnedSlotId === "mini-player" ? "Unpin -> Return to Hero" : "Pin to Mini-Player"}
          </button>
        )}
      </div>

      {(route === "lesson" || route === "split") && (
        <section style={{ marginBottom: 24 }}>
          <h2 style={{ fontSize: 16, marginBottom: 10, color: "#cbd5e1" }}>Lesson Hero Slot (priority=10)</h2>
          <VideoSlot
            id="lesson-hero"
            priority={10}
            style={{ width: "100%", aspectRatio: "16 / 9", borderRadius: 14, background: "#0f172a", border: "1px solid #334155" }}
            fallback={
              <span style={{ color: "#94a3b8", fontSize: 14 }}>
                Video is currently playing in Mini-Player — click &ldquo;Unpin&rdquo; to bring it back here.
              </span>
            }
          />
        </section>
      )}

      {route === "catalog" && (
        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 16 }}>
          {["React 19 Architecture", "Next.js SSR & Caching", "Web Components Isolation", "AI-Native DevEx & MCP"].map((title) => (
            <div key={title} style={{ padding: 18, borderRadius: 12, background: "#111827", border: "1px solid #1f2937" }}>
              <h3 style={{ margin: "0 0 8px", fontSize: 16 }}>{title}</h3>
              <p style={{ margin: 0, color: "#94a3b8", fontSize: 13 }}>
                Notice the floating mini-player in the bottom-right corner continues without resetting frames.
              </p>
            </div>
          ))}
        </section>
      )}

      {/* Persistent floating mini-player slot (lower priority = 1) */}
      <aside
        style={{
          position: "fixed",
          right: 20,
          bottom: 20,
          width: 300,
          borderRadius: 12,
          overflow: "hidden",
          boxShadow: "0 16px 40px rgba(0,0,0,0.55)",
          border: "1px solid #334155",
          background: "#0f172a",
          display: state.activeSlotId === "mini-player" || route === "split" ? "block" : "none",
        }}
      >
        <div style={{ padding: "6px 10px", fontSize: 12, color: "#94a3b8", borderBottom: "1px solid #1e293b" }}>
          Floating Mini-Player Slot (priority=1)
        </div>
        <VideoSlot
          id="mini-player"
          priority={1}
          style={{ width: "100%", aspectRatio: "16 / 9", background: "#020617" }}
          fallback={<span style={{ color: "#64748b", fontSize: 12 }}>Docked in Hero</span>}
        />
      </aside>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <VideoTeleportProvider initialMuted>
      <DemoWorkspace />
    </VideoTeleportProvider>
  </React.StrictMode>,
);
