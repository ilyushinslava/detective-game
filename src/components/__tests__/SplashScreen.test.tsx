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
