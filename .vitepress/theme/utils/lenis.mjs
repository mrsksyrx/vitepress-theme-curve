import Lenis from "lenis";

let lenis = null;

/**
 * 初始化全站唯一的 Lenis 实例。
 * 仅处理桌面滚轮，触屏继续用系统原生滚动。
 * @returns {Lenis|null}
 */
export const initLenis = () => {
  if (lenis || typeof window === "undefined") return lenis;

  lenis = new Lenis({
    autoRaf: true,
    lerp: 0.15,
    smoothWheel: true,
    syncTouch: false,
    anchors: { offset: -80 },
    stopInertiaOnNavigate: true,
    respectReducedMotion: true,
    // 滚轮落在弹窗、小组件面板这类内部可滚动容器上时交给浏览器原生处理，
    // 否则 Lenis 会把事件全吞掉，面板翻不动
    allowNestedScroll: true,
  });

  return lenis;
};

export const destroyLenis = () => {
  lenis?.destroy();
  lenis = null;
};

/**
 * 暂停 / 恢复滚动。弹窗打开时 body 被锁成 overflow: hidden，
 * 若继续让 Lenis 处理滚轮，它会持续累积一个滚不动的目标位置，关闭弹窗后一次性弹回去。
 * @param {boolean} stopped
 */
export const setLenisStopped = (stopped) => {
  if (!lenis) return;
  if (stopped) lenis.stop();
  else lenis.start();
};

/**
 * 用 Lenis 滚动；实例还没挂载时回退到浏览器原生滚动，避免初始化前的调用静默失效。
 * @param {number|string|HTMLElement} target 目标位置、选择器或元素
 * @param {object} options Lenis 滚动参数
 * @returns {boolean} 是否已处理
 */
export const scrollTo = (target = 0, options = {}) => {
  if (typeof window === "undefined") return false;

  if (lenis) {
    lenis.scrollTo(target, options);
    return true;
  }

  const behavior = options.immediate ? "auto" : "smooth";
  if (typeof target === "number") {
    window.scrollTo({ top: target, behavior });
    return true;
  }

  const element = typeof target === "string" ? document.querySelector(target) : target;
  if (!(element instanceof HTMLElement)) return false;

  const top = element.getBoundingClientRect().top + window.scrollY + (options.offset || 0);
  window.scrollTo({ top, behavior });
  return true;
};
