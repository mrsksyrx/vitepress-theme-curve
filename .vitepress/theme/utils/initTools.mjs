import { nextTick } from "vue";
import { mainStore } from "@/store";
import { scrollTo } from "@/utils/lenis.mjs";

// 必要数据
let loadingTimer = null;
let lastPathName = null;
let loadingCoverResolvers = [];

// 幕布进入动画 0.7s；留出余量后强制放行，避免任何异常路径把导航永久挂住
const CURTAIN_MAX_WAIT = 1200;

// 历史跳转的幕布是渐变盖上的，不需要再等推入动画，滑出前的停留可以短一些
const POP_CURTAIN_HOLD = 380;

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

// 下一次幕布显示是否用渐变代替推入（历史跳转专用）
let fadeCurtain = false;

// 本轮历史跳转的幕布是否已经铺上
let popCurtainActive = false;

/**
 * 取走「渐变盖上」标记，供 Loading 决定这次要不要播推入动画
 * @returns {boolean}
 */
export const consumeFadeCurtain = () => {
  const fade = fadeCurtain;
  fadeCurtain = false;
  return fade;
};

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
    // 正常跳转要推入覆盖，清掉可能残留的渐变标记
    fadeCurtain = false;
    popCurtainActive = false;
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
    // 这类跳转的幕布由 popstate 阶段提前盖上（见 initPopStateCurtain），这里只负责收尾。
    const isPopState = !navPending;
    navPending = false;
    const popCurtain = popCurtainActive;
    popCurtainActive = false;
    if (isSame && lastPathName === pathName) {
      if (!isOnlyAfter && !isPopState) changeLoading();
      return false;
    }
    if (popCurtain) {
      // 新页面渲染完成，重启计时，让幕布停够时长后再向左滑出
      changeLoading({ delay: POP_CURTAIN_HOLD });
    } else if (!isPopState) {
      changeLoading();
    }
    isOnlyAfter = true;
    // 更改上次路径
    lastPathName = pathName;
  }
};

/**
 * 浏览器前进/后退的幕布。
 * VitePress 的 popstate 处理直接 loadPage 再回调 onAfterRouteChanged，
 * URL 一变新页面下一帧就渲染出来了，没有「推入盖住旧页面」的时间窗。
 * 所以在同一轮事件里让幕布快速渐变盖上（同时藏住主内容），
 * 让整个换页过程发生在幕布之下，加载结束后再向左滑出。
 * @param {PopStateEvent} event
 */
const handlePopState = (event) => {
  // 与 VitePress 保持一致：state 为 null 的历史条目它自己也不会处理
  if (!event || event.state === null) return;
  // 只有路径真的变了才铺幕布；同页 hash / query 的后退交给 VitePress 自己恢复滚动位置
  if (lastPathName === new URL(window.location.href).pathname) return;
  fadeCurtain = true;
  popCurtainActive = true;
  isOnlyAfter = false;
  changeLoading({ delay: POP_CURTAIN_HOLD });
};

/**
 * 注册历史跳转的幕布监听
 */
export const initPopStateCurtain = () => {
  if (typeof window === "undefined") return;
  window.addEventListener("popstate", handlePopState);
};

// 切换加载状态
const changeLoading = (option = {}) => {
  // pinia
  const store = mainStore();
  // 获取配置
  const { status = true, always = false, delay } = option;
  // 上一笔还没结束：Loading 的 watch 不会再次触发，渐变标记留着会误伤下一次正常跳转
  if (status && store.loadingStatus) fadeCurtain = false;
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
    delay ?? Math.floor(Math.random() * (800 - 260 + 1)) + 260,
  );
};
