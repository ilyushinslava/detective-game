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

// Проверяем строки по отдельности, чтобы учитывать переносы и обрезку предками.
export async function expectCompactLayout(page, root = page.locator("body")) {
  await expectNoDocumentScroll(page);
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => root.evaluate(scope => {
    const issues = new Set();
    function insideInputPadding(input, button) {
      return button.getBoundingClientRect().left >= input.getBoundingClientRect().right -
        parseFloat(getComputedStyle(input).paddingRight) - 1;
    }
    function check(rect, el, label) {
      let left = 0, right = innerWidth, top = 30, bottom = innerHeight - 24;
      for (let p = el; p; p = p.parentElement) {
        const style = getComputedStyle(p);
        if (style.opacity === "0" || style.visibility === "hidden") return;
        const box = p.getBoundingClientRect();
        if (style.overflowX !== "visible") {
          left = Math.max(left, box.left);
          right = Math.min(right, box.right);
        }
        if (style.overflowY !== "visible") {
          top = Math.max(top, box.top);
          bottom = Math.min(bottom, box.bottom);
        }
      }
      if (rect.left < left - 1 || rect.right > right + 1 || rect.top < top - 1 || rect.bottom > bottom + 1)
        issues.add(label + " " + [rect.left, rect.top, rect.right, rect.bottom, left, top, right, bottom].map(Math.round));
    }
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.textContent.trim() || node.parentElement.closest("svg,script,style,.sr-only")) continue;
      range.selectNodeContents(node);
      for (const rect of range.getClientRects())
        if (rect.width) check(rect, node.parentElement, node.textContent.trim().slice(0, 25));
    }
    const controls = [...scope.querySelectorAll("button,[role=button],input")]
      .filter(el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
    for (const [i, el] of controls.entries()) {
      const box = el.getBoundingClientRect();
      const label = el.innerText || el.ariaLabel || el.title || el.tagName;
      check(box, el.parentElement, label);
      for (const other of controls.slice(i + 1)) {
        if (el.contains(other)) continue;
        // Кнопка показа пароля занимает зарезервированный отступ поля.
        if (el.matches("input") && el.parentElement === other.parentElement &&
            insideInputPadding(el, other)) continue;
        // Личная отметка расположена поверх портрета. Центр карты должен оставаться доступен.
        if (el.matches("[role=button]") && other.matches("[data-testid^=dossier-stamp-btn-]") &&
            el.parentElement === other.parentElement &&
            el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))) continue;
        const b = other.getBoundingClientRect();
        if (Math.min(box.right, b.right) - Math.max(box.left, b.left) > 1 &&
            Math.min(box.bottom, b.bottom) - Math.max(box.top, b.top) > 1)
          issues.add(label + " пересекает " + (other.innerText || other.ariaLabel || other.tagName));
      }
    }
    return [...issues];
  })).toEqual([]);
}
