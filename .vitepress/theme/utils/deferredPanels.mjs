import { shallowRef } from "vue";

const IDLE_TIMEOUT_MS = 1500;
const IDLE_FALLBACK_DELAY_MS = 250;

// 等首屏完成两次绘制后再进入空闲阶段，避免和首屏渲染、水合抢主线程。
const afterFirstPaint = () =>
  new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve();
      return;
    }
    if (typeof window.requestAnimationFrame !== "function") {
      window.setTimeout(resolve, 0);
      return;
    }
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(resolve);
    });
  });

// 每个重面板单独占用一次 idle 机会；连续加载而不是并发加载，避免集中解析造成卡顿。
const scheduleIdle = (task) =>
  new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve();
      return;
    }

    const run = () => {
      Promise.resolve()
        .then(task)
        .catch((error) => {
          console.error("延迟加载任务失败：", error);
        })
        .finally(resolve);
    };

    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(run, { timeout: IDLE_TIMEOUT_MS });
    } else {
      window.setTimeout(run, IDLE_FALLBACK_DELAY_MS);
    }
  });

const createPanelLoader = (name, importer) => {
  const component = shallowRef(null);
  let loadPromise = null;

  const load = () => {
    if (component.value) return Promise.resolve(component.value);
    if (!loadPromise) {
      loadPromise = importer()
        .then((module) => {
          component.value = module.default;
          return component.value;
        })
        .catch((error) => {
          // 失败时清掉缓存，用户再次悬停或点击时可以重试。
          console.error(`${name}加载失败：`, error);
          return null;
        })
        .finally(() => {
          loadPromise = null;
        });
    }
    return loadPromise;
  };

  return { component, load };
};

const searchPanel = createPanelLoader("搜索面板", () => import("@/components/Search.vue"));
const settingsPanel = createPanelLoader("设置面板", () => import("@/components/Settings.vue"));

export const searchPanelComponent = searchPanel.component;
export const settingsPanelComponent = settingsPanel.component;
export const loadSearchPanel = searchPanel.load;
export const loadSettingsPanel = settingsPanel.load;

let warmupScheduled = false;

// 搜索优先、设置随后；正常浏览时在首次交互前完成，首次点击若早于预热则直接提权加载。
export const warmDeferredPanels = ({ searchEnabled = true } = {}) => {
  if (warmupScheduled || typeof window === "undefined") return;
  warmupScheduled = true;

  afterFirstPaint().then(async () => {
    if (searchEnabled) await scheduleIdle(loadSearchPanel);
    await scheduleIdle(loadSettingsPanel);
  });
};
