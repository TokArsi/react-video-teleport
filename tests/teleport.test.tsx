import { act, cleanup, render } from "@testing-library/react";
import React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  Object.defineProperty(HTMLMediaElement.prototype, "pause", {
    configurable: true,
    value: vi.fn(),
  });
  Object.defineProperty(HTMLMediaElement.prototype, "play", {
    configurable: true,
    value: vi.fn().mockResolvedValue(undefined),
  });
});

import {
  VideoSlot,
  VideoTeleportProvider,
  reparentVideoElement,
  resolveActiveSlot,
  useVideoActions,
  useVideoSelector,
  useVideoTeleport,
  type SlotEntry,
} from "../src/index.js";

afterEach(() => {
  cleanup();
});

describe("resolveActiveSlot", () => {
  const mkSlot = (id: string, priority: number, order: number): SlotEntry => ({
    id,
    container: document.createElement("div"),
    priority,
    order,
  });

  it("picks highest priority slot, breaking ties by most recent mount order", () => {
    const map = new Map<string, SlotEntry>([
      ["mini", mkSlot("mini", 1, 1)],
      ["hero-a", mkSlot("hero-a", 10, 2)],
      ["hero-b", mkSlot("hero-b", 10, 3)],
    ]);
    expect(resolveActiveSlot(map, null)?.id).toBe("hero-b");
  });

  it("respects explicit pinnedSlotId when mounted and falls back when unmounted", () => {
    const map = new Map<string, SlotEntry>([
      ["mini", mkSlot("mini", 1, 1)],
      ["hero", mkSlot("hero", 10, 2)],
    ]);
    expect(resolveActiveSlot(map, "mini")?.id).toBe("mini");
    expect(resolveActiveSlot(map, "non-existent")?.id).toBe("hero");
  });
});

describe("reparentVideoElement", () => {
  it("uses moveBefore when available on connected elements", () => {
    const hostA = document.createElement("div");
    const hostB = document.createElement("div");
    const video = document.createElement("video");
    document.body.append(hostA, hostB);
    hostA.appendChild(video);

    const moveBeforeSpy = vi.fn((node: Node) => {
      hostB.appendChild(node);
    });
    (hostB as HTMLElement & { moveBefore?: typeof moveBeforeSpy }).moveBefore = moveBeforeSpy;

    const result = reparentVideoElement(video, hostB);
    expect(result).toEqual({ moved: true, usedMoveBefore: true, isFlying: false });
    expect(moveBeforeSpy).toHaveBeenCalledTimes(1);
    expect(video.parentNode).toBe(hostB);

    hostA.remove();
    hostB.remove();
  });

  it("falls back to appendChild when moveBefore is absent", () => {
    const hostA = document.createElement("div");
    const hostB = document.createElement("div");
    const video = document.createElement("video");
    hostA.appendChild(video);

    const result = reparentVideoElement(video, hostB);
    expect(result).toEqual({ moved: true, usedMoveBefore: false, isFlying: false });
    expect(video.parentNode).toBe(hostB);
  });
});

describe("VideoTeleportProvider & VideoSlot", () => {
  it("teleports the EXACT same <video> DOM node between hero and mini-player on unmount", () => {
    const onTeleport = vi.fn();

    function App({ showHero }: { showHero: boolean }) {
      return (
        <VideoTeleportProvider onTeleport={onTeleport}>
          {showHero && <VideoSlot id="hero" priority={10} />}
          <VideoSlot id="mini" priority={1} />
        </VideoTeleportProvider>
      );
    }

    const { container, rerender } = render(<App showHero={true} />);
    const heroSlot = container.querySelector('[data-video-slot="hero"]');
    const miniSlot = container.querySelector('[data-video-slot="mini"]');
    const videoInHero = heroSlot?.querySelector("video");

    expect(videoInHero).toBeTruthy();
    expect(miniSlot?.querySelector("video")).toBeNull();

    // Unmount hero slot (simulating route navigation): exact same DOM node moves to mini-player
    rerender(<App showHero={false} />);
    const videoInMini = miniSlot?.querySelector("video");
    expect(videoInMini).toBe(videoInHero);
    expect(onTeleport).toHaveBeenLastCalledWith("hero", "mini");
  });

  it("exposes reactive activeSlotId and pinSlot via useVideoTeleport", () => {
    let pinFn: ((id: string | null) => void) | null = null;

    function Inspector() {
      const { state, pinSlot } = useVideoTeleport();
      pinFn = pinSlot;
      return <span data-testid="active">{state.activeSlotId ?? "none"}</span>;
    }

    const { getByTestId, rerender } = render(
      <VideoTeleportProvider>
        <VideoSlot id="hero" priority={10} />
        <VideoSlot id="mini" priority={1} />
        <Inspector />
      </VideoTeleportProvider>,
    );

    expect(getByTestId("active").textContent).toBe("hero");
    expect(pinFn).toBeTruthy();

    act(() => {
      pinFn?.("mini");
    });
    rerender(
      <VideoTeleportProvider>
        <VideoSlot id="hero" priority={10} />
        <VideoSlot id="mini" priority={1} />
        <Inspector />
      </VideoTeleportProvider>,
    );
    expect(getByTestId("active").textContent).toBe("mini");
  });

  it("causes ZERO re-renders on activeSlot subscribers during 50 high-frequency timeupdate ticks", () => {
    let slotObserverRenders = 0;
    let timeObserverRenders = 0;
    let capturedVideo: HTMLVideoElement | null = null;
    const onCleanup = vi.fn();

    function SlotObserver() {
      slotObserverRenders += 1;
      const activeSlotId = useVideoSelector((s) => s.activeSlotId);
      return <span data-testid="slot-obs">{activeSlotId}</span>;
    }

    function TimeObserver() {
      timeObserverRenders += 1;
      const currentTime = useVideoSelector((s) => s.currentTime);
      return <span data-testid="time-obs">{currentTime}</span>;
    }

    function ActionOnly() {
      const actions = useVideoActions();
      capturedVideo = actions.getVideoElement();
      return null;
    }

    const { getByTestId, unmount } = render(
      <VideoTeleportProvider
        onVideoReady={(video) => {
          capturedVideo = video;
          return onCleanup;
        }}
      >
        <VideoSlot id="hero" priority={10} />
        <SlotObserver />
        <TimeObserver />
        <ActionOnly />
      </VideoTeleportProvider>,
    );

    const rendersBeforeTicks = slotObserverRenders;
    const timeRendersBefore = timeObserverRenders;
    expect(capturedVideo).toBeInstanceOf(HTMLVideoElement);

    act(() => {
      for (let t = 1; t <= 50; t++) {
        capturedVideo!.currentTime = t;
        capturedVideo!.dispatchEvent(new Event("timeupdate"));
      }
    });

    expect(getByTestId("time-obs").textContent).toBe("50");
    expect(timeObserverRenders).toBeGreaterThan(timeRendersBefore);
    // Critical assertion: narrow selector prevents ANY re-render on timeupdate!
    expect(slotObserverRenders).toBe(rendersBeforeTicks);

    unmount();
    expect(onCleanup).toHaveBeenCalledTimes(1);
  });
});
