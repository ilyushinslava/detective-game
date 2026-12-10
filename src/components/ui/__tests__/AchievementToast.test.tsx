// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AchievementToast } from "../AchievementToast";
import { soundManager } from "../../../utils/audio";
import type { Achievement } from "../../../data/achievements";

vi.mock("../../../utils/audio", () => ({ soundManager: { play: vi.fn() } }));
vi.mock("../../../utils/haptics", () => ({ triggerHaptic: vi.fn() }));

it("preserves the original notification lifetime across repeated reconnect overlays", () => {
  vi.useFakeTimers();
  try {
    const achievement = {
      title: "Ночной налёт",
      description: "Одержите победу за Маньяка в режиме «Почерк убийцы».",
      rewardCoins: 150,
    } as Achievement;
    const onClose = vi.fn();
    const toast = (obscured: boolean) => (
      <AchievementToast achievement={achievement} onClose={onClose} obscured={obscured} />
    );
    const { rerender, unmount } = render(toast(false));
    const notification = screen.getByRole("alert");
    expect(notification.className).toContain("md:bottom-6");
    expect(notification.className).toContain("md:right-6");
    const description = screen.getByText(achievement.description);
    expect(description.className).not.toContain("line-clamp");
    const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
    advance(1000);
    rerender(toast(true));
    expect(notification.style.visibility).toBe("hidden");
    advance(1000);
    rerender(toast(false));
    expect(screen.getByRole("alert")).toBe(notification);
    rerender(toast(true));
    advance(2000);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(soundManager.play).toHaveBeenCalledTimes(1);
    unmount();
  } finally {
    vi.useRealTimers();
  }
});
