import Lenis from "lenis";

let lenis = null;
const scrollSubscribers = new Set();
let offLenisScrollEvent = null;
let nativeScrollHandler = null;

const notifyScrollSubscribers = (payload) => {
  for (const callback of Array.from(scrollSubscribers)) {
    callback(payload);
  }
};

/**
 * 让订阅源跟随 Lenis 实例状态切换：有实例挂 lenis.on("scroll")，
 * 没有实例（首屏子组件先挂载、或 Lenis 已销毁）回退到原生 scroll 事件。
 * 无订阅者时不挂任何监听。
 */
const syncScrollSource = () => {
  if (typeof window === "undefined") return;

  if (scrollSubscribers.size === 0) {
    offLenisScrollEvent?.();
    offLenisScrollEvent = null;
    if (nativeScrollHandler) {
      window.removeEventListener("scroll", nativeScrollHandler);
      nativeScrollHandler = null;
    }
    return;
  }

  if (lenis) {
    if (nativeScrollHandler) {
      window.removeEventListener("scroll", nativeScrollHandler);
      nativeScrollHandler = null;
    }
    if (!offLenisScrollEvent) {
      offLenisScrollEvent = lenis.on("scroll", (instance) => {
        notifyScrollSubscribers({
          scroll: instance.scroll,
          velocity: instance.velocity,
          direction: instance.direction,
        });
      });
    }
    return;
  }

  offLenisScrollEvent?.();
  offLenisScrollEvent = null;
  if (!nativeScrollHandler) {
    nativeScrollHandler = () => {
      notifyScrollSubscribers({
        scroll: window.scrollY,
        velocity: 0,
        direction: 0,
      });
    };
    window.addEventListener("scroll", nativeScrollHandler, { passive: true });
  }
};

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

  syncScrollSource();
  return lenis;
};

export const destroyLenis = () => {
  offLenisScrollEvent?.();
  offLenisScrollEvent = null;
  lenis?.destroy();
  lenis = null;
  syncScrollSource();
};

/**
 * 订阅滚动位置（每帧一次）。Lenis 初始化前临时回退到原生 scroll，实例就绪后自动切到 Lenis 事件。
 * @param {(state: { scroll: number, velocity: number, direction: number }) => void} callback
 * @returns {() => void} 取消订阅
 */
export const onLenisScroll = (callback) => {
  if (typeof window === "undefined" || typeof callback !== "function") return () => {};

  scrollSubscribers.add(callback);
  syncScrollSource();

  return () => {
    scrollSubscribers.delete(callback);
    syncScrollSource();
  };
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
