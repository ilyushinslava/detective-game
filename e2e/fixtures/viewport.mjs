import { expect } from "@playwright/test";

export const mobileViewports = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];

export async function setMobileSafeArea(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", {
    insets: { top: 30, bottom: 24, topMax: 30, bottomMax: 24 },
  });
}

export async function expectNoDocumentScroll(page) {
  await expect.poll(() => page.evaluate(() => {
    const root = document.scrollingElement;
    return {
      horizontal: root.scrollWidth - root.clientWidth,
      vertical: root.scrollHeight - root.clientHeight,
      left: root.scrollLeft,
      top: root.scrollTop,
    };
  }), { message: "Документ помещается в viewport" })
    .toEqual({ horizontal: 0, vertical: 0, left: 0, top: 0 });
}

export async function expectInSafeArea(locator) {
  const { width, height } = locator.page().viewportSize();
  await expect.poll(async () => {
    const box = await locator.boundingBox();
    if (!box) return { visible: false };
    const excess = [0, -box.x, box.x + box.width - width, 30 - box.y, box.y + box.height - (height - 24)];
    return { visible: true, overflow: Math.max(...excess) };
  }, { message: `${locator} целиком в Safe Area при ${width}×${height}` }).toEqual({ visible: true, overflow: 0 });
  await expect(locator).toBeInViewport({ ratio: 1 });
}

export async function expectNoOverflow(locator) {
  await expect.poll(() => locator.evaluate((element) => ({
    horizontal: element.scrollWidth - element.clientWidth,
    vertical: element.scrollHeight - element.clientHeight,
  })), { message: `${locator} помещает содержимое без прокрутки` }).toEqual({ horizontal: 0, vertical: 0 });
}
