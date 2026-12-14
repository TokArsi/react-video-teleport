interface ElementWithMoveBefore extends Element {
  moveBefore?: (node: Node, child: Node | null) => void;
}

export interface ReparentResult {
  moved: boolean;
  usedMoveBefore: boolean;
}

/**
 * Moves a persistent <video> element into a new container node without destroying
 * its underlying media pipeline.
 *
 * Uses the modern DOM `Element.prototype.moveBefore` primitive when available
 * (atomic reparenting that preserves active playback without pausing), falling back
 * to `appendChild` + playback state preservation on older engines.
 */
export function reparentVideoElement(video: HTMLVideoElement, target: HTMLElement): ReparentResult {
  if (video.parentNode === target) {
    return { moved: false, usedMoveBefore: false };
  }

  const wasPlaying = !video.paused && !video.ended;
  const targetWithMove = target as ElementWithMoveBefore;

  if (typeof targetWithMove.moveBefore === "function" && video.isConnected && target.isConnected) {
    try {
      targetWithMove.moveBefore(video, null);
      return { moved: true, usedMoveBefore: true };
    } catch {
      // Fall through to standard appendChild if moveBefore rejects (e.g. shadow root boundary)
    }
  }

  target.appendChild(video);

  if (wasPlaying && video.paused) {
    // Best-effort seamless resume on engines that auto-pause on DOM reparenting
    void video.play().catch(() => {});
  }

  return { moved: true, usedMoveBefore: false };
}
