// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { SplashScreen } from "../SplashScreen";

vi.mock("../../utils/audio", () => ({ soundManager: { play: vi.fn() } }));
vi.mock("../../utils/haptics", () => ({ triggerHaptic: vi.fn() }));

it("releases Enter and Space when the splash starts fading", () => {
  vi.useFakeTimers();
  const onComplete = vi.fn();
  const view = render(<>
    <SplashScreen onComplete={onComplete} />
    <button type="button">Создать партию</button>
  </>);
  try {
    expect(fireEvent.keyDown(window, { code: "Enter", cancelable: true })).toBe(false);
    const opener = screen.getByRole("button", { name: "Создать партию" });
    opener.focus();
    for (const code of ["Enter", "Space"]) {
      expect(fireEvent.keyDown(opener, { code, cancelable: true })).toBe(true);
    }
    expect(onComplete).not.toHaveBeenCalled();
  } finally {
    view.unmount();
    vi.clearAllTimers();
    vi.useRealTimers();
  }
});

it("принимает DPAD_CENTER (keyCode 23) на ТВ и отменяет таймер onComplete при размонтировании", () => {
  vi.useFakeTimers();
  const onComplete = vi.fn();
  const view = render(<SplashScreen isTv onComplete={onComplete} />);
  try {
    expect(fireEvent.keyDown(window, { keyCode: 23, cancelable: true })).toBe(false);
    view.unmount();
    vi.advanceTimersByTime(500);
    expect(onComplete).not.toHaveBeenCalled();
  } finally {
    vi.clearAllTimers();
    vi.useRealTimers();
  }
});
