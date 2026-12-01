import { nextTick } from "vue";
import { mainStore } from "@/store";
import { scrollTo } from "@/utils/lenis.mjs";

// 必要数据
let loadingTimer = null;
let lastPathName = null;
let loadingCoverResolvers = [];

// 幕布进入动画 0.7s；留出余量后强制放行，避免任何异常路径把导航永久挂住
const CURTAIN_MAX_WAIT = 1200;

/**
 * 等待幕布完全覆盖视口
 * @returns {Promise<void>}
 */
export const waitForLoadingCover = () =>
  new Promise((resolve) => {
    loadingCoverResolvers.push(resolve);
  });

export const resolveLoadingCover = () => {
  const resolvers = loadingCoverResolvers;
  loadingCoverResolvers = [];
  resolvers.forEach((resolve) => resolve());
};

// 是否仅触发跳转后
let isOnlyAfter = false;

// 是否有一笔「跳转前」还没等到对应的「跳转后」
let navPending = false;

/**
 * 判断是否即将导航到的地址和当前地址是相同页面
 * @return {boolean} 为 true 时表示是相同页面
 */
export const isSamePage = (to) => {
  if (typeof window === "undefined") return false;
  // 获取跳转到的页面路径
  const toURL = new URL(to, window.location.origin);
  const targetPathWithoutHash = toURL.pathname;
  // 获取当前页面的路径
  const currentURL = new URL(window.location.href);
  const currentPathWithoutHash = currentURL.pathname;
  return targetPathWithoutHash === currentPathWithoutHash;
};

// 路由跳转前
export const routeChange = (type, to) => {
  if (typeof window === "undefined") return false;
  // 跳转前
  if (type === "before") {
    isOnlyAfter = false;
    navPending = true;
    // const isSame = isSamePage(to);
    // 更改上次路径
    lastPathName = new URL(to, window.location.origin).pathname;
    // 开始动画，并等幕布盖满后再换页。
    // 连续跳转时 loadingStatus 可能已经是 true，Loading 的 watch 不会再次触发，
    // 所以加一条超时赛跑：宁可幕布没盖满就换页，也不能让导航卡死在这里。
    const coverPromise = Promise.race([
      waitForLoadingCover(),
      new Promise((resolve) => {
        setTimeout(resolve, CURTAIN_MAX_WAIT);
      }),
    ]);
    changeLoading({ always: true });
    return coverPromise;
  }
  // 跳转后
  else if (type === "after") {
    const isSame = isSamePage(to);
    const pathName = new URL(to, window.location.origin).pathname;
    // 浏览器前进/后退不走 onBeforeRouteChange，页面此时已经换完了。
    // 再放幕布只会整屏扫进来又扫出去，还会吞掉这段时间的点击，所以直接跳过。
    const isPopState = !navPending;
    navPending = false;
    if (isSame && lastPathName === pathName) {
      if (!isOnlyAfter && !isPopState) changeLoading();
      return false;
    } else if (!isPopState) {
      changeLoading();
    }
    isOnlyAfter = true;
    // 更改上次路径
    lastPathName = new URL(to, window.location.origin).pathname;
  }
};

// 切换加载状态
const changeLoading = (option = {}) => {
  // pinia
  const store = mainStore();
  // 获取配置
  const { status = true, always = false } = option;
  // 清除上一次未触发的定时器，避免旧定时器提前关闭新导航的加载状态
  clearTimeout(loadingTimer);
  loadingTimer = null;
  // 开始加载
  store.loadingStatus = status;
  // 是否不结束
  if (always) return;
  // 随机延时结束
  loadingTimer = setTimeout(
    () => {
      store.loadingStatus = false;
      // 跨页锚点补滚动：幕布期间布局仍在变化，加载结束后再对齐一次锚点，
      // 否则会停在 VitePress 换页瞬间量到的旧位置。
      if (typeof window !== "undefined" && window.location.hash) {
        nextTick(() => {
          requestAnimationFrame(() => {
            try {
              const id = decodeURIComponent(window.location.hash).slice(1);
              const target = document.getElementById(id);
              if (target) {
                const top = window.scrollY + target.getBoundingClientRect().top - 80;
                scrollTo(top, { immediate: true });
              }
            } catch (e) {
              console.warn(e);
            }
          });
        });
      }
      // 定时器已触发，clearTimeout 无效；入口处已有正确清理
    },
    Math.floor(Math.random() * (800 - 260 + 1)) + 260,
  );
};
