// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  ONBOARDING_TIP_COPY,
  ONBOARDING_TIP_KEYS,
  hasSeenOnboardingTip,
  markOnboardingTipSeen,
  resetOnboardingTips,
  useOnboardingTip,
  type OnboardingTipId,
} from "../onboardingTips";
import { OnboardingTooltip } from "../../components/ui/OnboardingTooltip";

function TestTipHost({ tipId, enabled }: { tipId: OnboardingTipId; enabled: boolean }) {
  const { isVisible, dismiss } = useOnboardingTip(tipId, enabled);
  if (!isVisible) return null;
  return (
    <OnboardingTooltip
      message={ONBOARDING_TIP_COPY[tipId]}
      onDismiss={dismiss}
      testId={`tip-${tipId}`}
    />
  );
}

describe("onboardingTips", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetOnboardingTips();
  });

  it("reads and persists seen flags in localStorage", () => {
    expect(hasSeenOnboardingTip("role_hold_peek")).toBe(false);
    expect(hasSeenOnboardingTip("line_up_categories")).toBe(false);

    markOnboardingTipSeen("role_hold_peek");
    expect(window.localStorage.getItem(ONBOARDING_TIP_KEYS.role_hold_peek)).toBe("1");
    expect(hasSeenOnboardingTip("role_hold_peek")).toBe(true);
    expect(hasSeenOnboardingTip("line_up_categories")).toBe(false);
  });

  it("renders role hold tooltip once and dismisses via 44x44 close button", () => {
    const { unmount } = render(<TestTipHost tipId="role_hold_peek" enabled={true} />);

    expect(screen.getByTestId("tip-role_hold_peek")).toBeTruthy();
    expect(screen.getByText(ONBOARDING_TIP_COPY.role_hold_peek)).toBeTruthy();

    const closeBtn = screen.getByTestId("tip-role_hold_peek-close");
    expect(closeBtn.className).toContain("min-w-[44px]");
    expect(closeBtn.className).toContain("min-h-[44px]");

    fireEvent.click(closeBtn);
    expect(screen.queryByTestId("tip-role_hold_peek")).toBeNull();
    expect(window.localStorage.getItem(ONBOARDING_TIP_KEYS.role_hold_peek)).toBe("1");

    unmount();

    // Повторное монтирование не показывает подсказку на том же устройстве
    render(<TestTipHost tipId="role_hold_peek" enabled={true} />);
    expect(screen.queryByTestId("tip-role_hold_peek")).toBeNull();
  });

  it("does not show tooltip when enabled is false", () => {
    render(<TestTipHost tipId="role_hold_peek" enabled={false} />);
    expect(screen.queryByTestId("tip-role_hold_peek")).toBeNull();
    expect(hasSeenOnboardingTip("role_hold_peek")).toBe(false);
  });

  it("renders LINE_UP tip once and stores its independent flag", () => {
    render(<TestTipHost tipId="line_up_categories" enabled={true} />);

    expect(screen.getByTestId("tip-line_up_categories")).toBeTruthy();
    expect(screen.getByText(ONBOARDING_TIP_COPY.line_up_categories)).toBeTruthy();

    fireEvent.click(screen.getByTestId("tip-line_up_categories-close"));
    expect(screen.queryByTestId("tip-line_up_categories")).toBeNull();
    expect(window.localStorage.getItem(ONBOARDING_TIP_KEYS.line_up_categories)).toBe("1");
    expect(hasSeenOnboardingTip("role_hold_peek")).toBe(false);
  });

  it("dismisses on Escape and does not steal focus from the active control (TV remote safe)", () => {
    const { container } = render(
      <div>
        <button type="button" data-testid="tv-focus-anchor">Start</button>
        <TestTipHost tipId="role_hold_peek" enabled={true} />
      </div>
    );

    const anchor = screen.getByTestId("tv-focus-anchor");
    anchor.focus();
    expect(document.activeElement).toBe(anchor);
    expect(screen.getByTestId("tip-role_hold_peek")).toBeTruthy();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("tip-role_hold_peek")).toBeNull();
    expect(document.activeElement).toBe(anchor);
    expect(container).toBeTruthy();
  });
});
