import React from "react";

const MOTION_ONLY_PROPS = new Set([
  "initial",
  "animate",
  "exit",
  "transition",
  "variants",
  "whileHover",
  "whileTap",
  "whileFocus",
  "whileDrag",
  "whileInView",
  "drag",
  "dragConstraints",
  "dragElastic",
  "layout",
  "layoutId",
  "onAnimationComplete",
  "onAnimationStart",
  "viewport",
]);

/**
 * Лёгкий детерминированный мок framer-motion для jsdom-тестов:
 * AnimatePresence не удерживает размонтируемые элементы до конца exit-анимации,
 * а motion.* рендерят обычные DOM-теги без проброса служебных пропов.
 */
export function createFramerMotionMock() {
  const cache = new Map<string, React.ForwardRefExoticComponent<any>>();

  const createMotionComponent = (tag: string) =>
    React.forwardRef((props: any, ref: any) => {
      const clean: Record<string, any> = {};
      for (const key of Object.keys(props)) {
        if (!MOTION_ONLY_PROPS.has(key)) clean[key] = props[key];
      }
      return React.createElement(tag, { ...clean, ref }, props.children);
    });

  const motion = new Proxy(
    {},
    {
      get: (_target, tag: string) => {
        if (!cache.has(tag)) cache.set(tag, createMotionComponent(tag));
        return cache.get(tag);
      },
    }
  );

  const passthrough = ({ children }: { children?: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children);

  return {
    motion,
    AnimatePresence: passthrough,
    MotionConfig: passthrough,
    LayoutGroup: passthrough,
    useReducedMotion: () => false,
  };
}
