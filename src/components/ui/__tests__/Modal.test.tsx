// @vitest-environment jsdom
import React, { useState } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { Modal } from "../Modal";

describe("Modal stack (Escape handling)", () => {
  afterEach(() => {
    cleanup();
  });

  it("при удалении кнопки открытия возвращает фокус на доступное действие", async () => {
    function Page({ open, removed }: { open: boolean; removed?: boolean }) {
      return <>
        {!removed && <button>Открыть</button>}
        <div style={{ display: "none" }}><button>Скрытая</button></div>
        <div {...{ inert: "" }}><button>Недоступная</button></div>
        <button>Вернуться</button>
        <Modal isOpen={open} title="Диалог"><button>Далее</button></Modal>
      </>;
    }
    const page = render(<Page open={false} />);
    screen.getByText("Открыть").focus();
    page.rerender(<Page open />);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText("Далее")));
    page.rerender(<Page open={false} removed />);
    expect(document.activeElement).toBe(screen.getByText("Вернуться"));
  });

  it("закрывает по Escape только верхнюю модалку в стеке (LIFO)", async () => {
    const onCloseFirst = vi.fn();
    const onCloseSecond = vi.fn();
    const onCloseThird = vi.fn();

    const StackedModals: React.FC = () => {
      const [firstOpen, setFirstOpen] = useState(true);
      const [secondOpen, setSecondOpen] = useState(false);
      const [thirdOpen, setThirdOpen] = useState(false);

      return (
        <>
          <Modal
            isOpen={firstOpen}
            onClose={() => {
              onCloseFirst();
              setFirstOpen(false);
            }}
            title="FIRST"
            portal={true}
            zIndexClass="z-popover"
          >
            <button type="button" onClick={() => setSecondOpen(true)}>
              Open Second
            </button>
          </Modal>

          <Modal
            isOpen={secondOpen}
            onClose={() => {
              onCloseSecond();
              setSecondOpen(false);
            }}
            title="SECOND"
            portal={true}
            zIndexClass="z-[70]"
          >
            <button type="button" onClick={() => setThirdOpen(true)}>
              Open Third
            </button>
          </Modal>

          <Modal
            isOpen={thirdOpen}
            onClose={() => {
              onCloseThird();
              setThirdOpen(false);
            }}
            title="THIRD"
            portal={true}
            zIndexClass="z-[75]"
          >
            <div>Third body</div>
          </Modal>
        </>
      );
    };

    render(<StackedModals />);
    expect(screen.getByText("FIRST")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Open Second" }));
    expect(screen.getByText("SECOND")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Open Third" }));
    expect(screen.getByText("THIRD")).toBeDefined();

    // 1-й Escape закрывает только третью
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCloseThird).toHaveBeenCalledTimes(1);
    expect(onCloseSecond).not.toHaveBeenCalled();
    expect(onCloseFirst).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByText("THIRD")).toBeNull();
    });
    expect(screen.getByText("SECOND")).toBeDefined();
    expect(screen.getByText("FIRST")).toBeDefined();

    // 2-й Escape закрывает только вторую
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCloseSecond).toHaveBeenCalledTimes(1);
    expect(onCloseFirst).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByText("SECOND")).toBeNull();
    });
    expect(screen.getByText("FIRST")).toBeDefined();

    // 3-й Escape закрывает первую
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCloseFirst).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.queryByText("FIRST")).toBeNull();
    });
  });

  it("верхняя модалка без onClose не позволяет Escape закрыть нижнюю модалку", () => {
    const onCloseBottom = vi.fn();

    render(
      <>
        <Modal isOpen={true} onClose={onCloseBottom} title="BOTTOM" portal={true}>
          <div>Bottom</div>
        </Modal>
        <Modal isOpen={true} title="TOP_LOCKED" portal={true}>
          <div>Locked</div>
        </Modal>
      </>
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCloseBottom).not.toHaveBeenCalled();
  });

  it("помечает фоновый контент inert при открытии и снимает inert при закрытии", async () => {
    const TestHost: React.FC = () => {
      const [open, setOpen] = useState(true);
      return (
        <div>
          <main data-testid="bg-main">
            <button type="button">Background action</button>
          </main>
          <Modal isOpen={open} onClose={() => setOpen(false)} title="DIALOG" portal={true}>
            <button type="button" onClick={() => setOpen(false)}>Close dialog</button>
          </Modal>
        </div>
      );
    };

    const { container } = render(<TestHost />);

    await waitFor(() => {
      expect(container.hasAttribute("inert")).toBe(true);
      expect(container.getAttribute("aria-hidden")).toBe("true");
    });

    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));

    await waitFor(() => {
      expect(container.hasAttribute("inert")).toBe(false);
      expect(container.getAttribute("aria-hidden")).toBeNull();
    });
  });
});
