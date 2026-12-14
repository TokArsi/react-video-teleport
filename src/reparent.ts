interface ElementWithMoveBefore extends Element {
  moveBefore?: (node: Node, child: Node | null) => void;
}

export interface ReparentOptions {
  /** Enable smooth GPU-accelerated FLIP flight between slots using Web Animations API */
  animate?: boolean;
  /** Flight duration in ms (default: 360) */
  durationMs?: number;
  /** Invoked when the FLIP flight finishes or cancels */
  onFlightEnd?: () => void;
}

export interface ReparentResult {
  moved: boolean;
  usedMoveBefore: boolean;
  isFlying: boolean;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function measureVisibleRect(el: HTMLElement): DOMRect | null {
  if (!el.isConnected || typeof el.getBoundingClientRect !== "function") return null;
  const rect = el.getBoundingClientRect();
  if (rect.width < 16 || rect.height < 16) return null;
  if (rect.right < 0 || rect.bottom < 0) return null;
  return rect;
}

/**
 * Moves a persistent <video> element into a new container node without destroying
 * its underlying media pipeline, optionally running a zero-dependency FLIP
 * transform flight via the Web Animations API.
 */
export function reparentVideoElement(
  video: HTMLVideoElement,
  target: HTMLElement,
  options: ReparentOptions = {},
): ReparentResult {
  if (video.parentNode === target) {
    return { moved: false, usedMoveBefore: false, isFlying: false };
  }

  const shouldAnimate = Boolean(options.animate) && !prefersReducedMotion();
  const firstRect = shouldAnimate ? measureVisibleRect(video) : null;
  const sourceOuter = video.parentElement?.parentElement;
  const firstRadius =
    shouldAnimate && sourceOuter && typeof window !== "undefined" && typeof window.getComputedStyle === "function"
      ? window.getComputedStyle(sourceOuter).borderRadius || "0px"
      : "0px";
  const wasPlaying = !video.paused && !video.ended;
  const targetWithMove = target as ElementWithMoveBefore;
  let usedMoveBefore = false;

  if (typeof targetWithMove.moveBefore === "function" && video.isConnected && target.isConnected) {
    try {
      targetWithMove.moveBefore(video, null);
      usedMoveBefore = true;
    } catch {
      // Fall through to standard appendChild if moveBefore rejects (e.g. shadow root boundary)
    }
  }

  if (!usedMoveBefore) {
    target.appendChild(video);
    if (wasPlaying && video.paused) {
      void video.play().catch(() => {});
    }
  }

  // FLIP flight: smoothly glide the live <video> from previous slot rect to new slot rect
  let isFlying = false;
  if (firstRect && typeof video.animate === "function") {
    const lastRect = measureVisibleRect(video);
    if (lastRect) {
      const dx = firstRect.left - lastRect.left;
      const dy = firstRect.top - lastRect.top;
      const sx = firstRect.width / lastRect.width;
      const sy = firstRect.height / lastRect.height;

      const meaningfulMove =
        Math.abs(dx) > 4 || Math.abs(dy) > 4 || Math.abs(sx - 1) > 0.03 || Math.abs(sy - 1) > 0.03;

      if (meaningfulMove) {
        isFlying = true;
        // Temporarily unclip immediate slot wrappers during flight so the flying video stays visible
        const slotOuter = target.parentElement;
        const dockAncestor = slotOuter?.closest?.("[data-video-teleport-unclip]") as HTMLElement | null;
        const lastRadius =
          slotOuter && typeof window !== "undefined" && typeof window.getComputedStyle === "function"
            ? window.getComputedStyle(slotOuter).borderRadius || "0px"
            : "0px";
        const prevSlotOverflow = slotOuter?.style.overflow ?? "";
        const prevSlotZ = slotOuter?.style.zIndex ?? "";
        const prevDockOverflow = dockAncestor?.style.overflow ?? "";

        if (slotOuter) {
          slotOuter.style.overflow = "visible";
          slotOuter.style.zIndex = "50";
        }
        if (dockAncestor) {
          dockAncestor.style.overflow = "visible";
        }

        const anim = video.animate(
          [
            {
              transformOrigin: "top left",
              transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`,
              borderRadius: firstRadius,
              boxShadow: "0 16px 40px rgba(0, 0, 0, 0.18)",
            },
            {
              transformOrigin: "top left",
              transform: "translate3d(0, 0, 0) scale(1, 1)",
              borderRadius: lastRadius,
              boxShadow: "0 0 0 rgba(0, 0, 0, 0)",
            },
          ],
          {
            duration: options.durationMs ?? 380,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          },
        );

        let settled = false;
        const restore = () => {
          if (settled) return;
          settled = true;
          if (slotOuter) {
            slotOuter.style.overflow = prevSlotOverflow;
            slotOuter.style.zIndex = prevSlotZ;
          }
          if (dockAncestor) {
            dockAncestor.style.overflow = prevDockOverflow;
          }
          options.onFlightEnd?.();
        };
        anim.onfinish = restore;
        anim.oncancel = restore;
      }
    }
  }

  return { moved: true, usedMoveBefore, isFlying };
}
