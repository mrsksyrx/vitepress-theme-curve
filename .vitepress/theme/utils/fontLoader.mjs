const FONT_STYLESHEET_MAP = {
  lexend: "/fonts/lexend/lexend.css",
  vsans: "https://cdn.jsdmirror.com/gh/CYYYY5/chiyupic@main/fonts/vivosans.css",
  hmos: "https://s1.hdslb.com/bfs/static/jinkela/long/font/regular.css",
  xlfont: "/fonts/xlfont/xlfont.css",
  misans: "/fonts/misans/misans.css",
  firaCode: "/fonts/firacode/firacode.css",
};

const FONT_FAMILY_MAP = {
  lexend: "Lexend",
  vsans: "vivosans",
  hmos: "HarmonyOS_Regular",
  xlfont: "xiaolai",
  misans: "MiSans",
  browserfont: null,
  firaCode: "Fira Code",
};

const STYLE_ID_PREFIX = "curve-font-";
const loadingTasks = new Map();
const FONT_LOAD_TEXT = "LingShiChen123";

const runWhenIdle = (callback) => {
  if (typeof window === "undefined") return;

  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(callback, { timeout: 1500 });
    return;
  }

  window.setTimeout(callback, 1);
};

const appendStylesheet = (key) => {
  if (typeof document === "undefined") return Promise.resolve(false);

  const href = FONT_STYLESHEET_MAP[key];
  if (!href) return Promise.resolve(false);

  const styleId = `${STYLE_ID_PREFIX}${key}`;
  const existingLink = document.getElementById(styleId);
  if (existingLink) return Promise.resolve(true);

  if (loadingTasks.has(styleId)) {
    return loadingTasks.get(styleId);
  }

  const task = new Promise((resolve) => {
    const link = document.createElement("link");
    link.id = styleId;
    link.rel = "stylesheet";
    link.href = href;
    link.crossOrigin = "anonymous";
    link.onload = () => {
      loadingTasks.delete(styleId);
      resolve(true);
    };
    link.onerror = () => {
      loadingTasks.delete(styleId);
      resolve(false);
    };
    document.head.appendChild(link);
  });

  loadingTasks.set(styleId, task);
  return task;
};

const waitForFontReady = async (key) => {
  if (typeof document === "undefined" || !document.fonts) return;

  const fontFamily = FONT_FAMILY_MAP[key];
  if (!fontFamily) return;

  try {
    await Promise.race([
      document.fonts.load(`400 1em "${fontFamily}"`, FONT_LOAD_TEXT),
      new Promise((resolve) => window.setTimeout(resolve, 3000)),
    ]);
  } catch {
    // Ignore font loading failures and keep fallback fonts visible.
  }
};

// 加载单个字体样式表并等待字体就绪；同一字体重复调用会复用缓存任务。
export const ensureFontLoaded = (fontKey, { idle = false } = {}) => {
  if (typeof window === "undefined") return Promise.resolve();
  if (!FONT_STYLESHEET_MAP[fontKey]) return Promise.resolve();

  return new Promise((resolve) => {
    const task = async () => {
      await appendStylesheet(fontKey);
      await waitForFontReady(fontKey);
      resolve();
    };
    if (idle) runWhenIdle(task);
    else task();
  });
};

// 只预加载当前选中的全局字体；Lexend 作为各字体栈的首选项一并预加载。
// 小赖字体仅用于 Banner 副标题，不在全局路径中无条件加载。
export const ensureGlobalFontsLoaded = (fontFamily) => {
  if (typeof window === "undefined") return Promise.resolve();

  const fontKeys = ["lexend"];
  if (fontFamily && FONT_STYLESHEET_MAP[fontFamily]) {
    fontKeys.push(fontFamily);
  }

  return Promise.all(fontKeys.map((key) => ensureFontLoaded(key, { idle: true }))).then(
    () => undefined,
  );
};

export const ensureCodeFontLoaded = () => {
  return ensureFontLoaded("firaCode", { idle: true });
};
