---
feature: upstream-port-squircle-lenis-curtain
status: delivered
updated: 2026-12-07
source: dev
---

# 从上游移植 squircle 圆角 / Lenis 平滑滚动 / Loading 幕布转场

## Report

**What was built** — 从 `upstream/master` 的 `4922bb47..8819c89` 中挑出三项与上游品牌/内容解耦的改动移植到 `dev`：

1. squircle 圆角：`main.scss` 末尾 `@supports (corner-shape: squircle)` 把 `.s-card` / `.tk-avatar-img` 提到 32px squircle，不支持的浏览器保持 16px。
2. Lenis 平滑滚动：新增 `utils/lenis.mjs`（`initLenis` / `destroyLenis` / `setLenisStopped` / `scrollTo`），`smoothScrolling` 统一转发到 Lenis，`Home.vue` 位置恢复、`initTools.mjs` 跨页锚点补滚、`commonTools.mjs` 的 body 滚动锁一并改走 Lenis。
3. Loading 幕布转场：`routeChange("before")` 返回「幕布盖满后 resolve」的 Promise，交给 `router.onBeforeRouteChange`，实现盖住再换页；弹出层期间由 `.loading-curtain` 做右侧推入/左侧推出；上游的首屏 `initialLoading` 遮罩**没有**引入。

设计文档按本仓库既有约定放在 `agent/`（`srcExclude` 已排除），而非 compose 默认的 `docs/`，因为 `docs/` 会被构建成公开页面并进入 sitemap。

**Verification**

- `pnpm lint` — PASS（exit 0）
- `pnpm build` — PASS（20.95s，产物中已无设计文档，sitemap 首条恢复为站点首页）
- `prettier --check`（本次新增/改写的文件）— PASS；`App.vue` / `store/index.js` / `style/main.scss` / `utils/commonTools.mjs` 在基线 `e4ad484` 上本就不通过，标记 PRE-EXISTING
- Chrome 158 + playwright（dev server）：
  - 幕布出现 t=41ms、URL 变更 t=781ms（幕布先于换页），结束后自动移除
  - 浏览器后退：全程无幕布（popstate 不走 `onBeforeRouteChange`）
  - 首屏无遮罩；`html` 带 `lenis` 类且 `scroll-behavior` 计算值为 `auto`
  - Lenis 滚轮平滑：120ms 时 scrollY=811，1200ms 时=1200
  - 打开设置面板：body `overflowY=hidden` 且 `html` 加 `lenis-stopped`；关闭后两者恢复
  - 跨页锚点：目标标题停在视口 102px 处（期望约 80px 偏移）
  - 面板滚动：设置面板 `.modal-content` 与小组件面板 `.widgets-body` 滚轮后 `scrollTop` 0→400，页面 `scrollY` 保持 0
  - 圆角：`.s-card` 实测 `32px` + `corner-shape: superellipse(2)`
  - 控制台仅剩与本次无关的 fancybox CDN 加载失败（环境性）

## [S1] Problem

上游 `kazukokawagawa/vitepress-theme-curve` 在 `4922bb47` 之后的 48 个提交里带来了若干体验改进，其中三项与上游的品牌、文章、友链内容解耦，本仓库可以直接受用：

1. `@supports (corner-shape: squircle)` 的 squircle 圆角，纯 CSS、可优雅降级；
2. Lenis 桌面端平滑滚动，统一全站滚动观感；
3. Loading 幕布转场：站内跳转时遮罩完整覆盖后才切换路由，替换现有「随机延时 + 先隐藏页面」的加载方案。

本仓库自 `e13b7cf` 分叉后独立演进了 314 个提交，`store`、`App.vue`、`Loading.vue`、`initTools.mjs`、`helper.mjs` 都与上游不同源，因此这三项都是**改写式移植**而非 cherry-pick。上游其余内容（首页标题动画、十年之约、logo/favicon、友链、文章）绑定上游品牌与内容，不在本次范围。

## [S2] Design

### [S2.1] squircle 圆角

在 `.vitepress/theme/style/main.scss` 末尾追加一段 `@supports (corner-shape: squircle)` 规则，把 `.s-card` 与 `.tk-avatar-img` 的 `border-radius` 提到 `32px` 并启用 `corner-shape: squircle`。

- 只在支持 `corner-shape` 的浏览器生效（当前为较新 Chromium），其余浏览器保持 `16px` 现状，无需 JS 探测。
- 不复制上游在 `RewardBtn.vue` / `Link.vue` / `About.vue` 里的局部 squircle：本仓库没有 `About.vue`，另两处属上游单独审美选择，不在本次「只加圆角」范围内。
- 已知取舍：支持与否会让新旧浏览器圆角观感不一致，这是渐进增强的预期行为；带组件级 `border-radius` 的卡片（如 `.more-card` 的 28px，scoped 样式带 `[data-v-*]` 属性选择器，特异性高于裸 `.s-card`）保持自己的圆角，不加入 squircle。

### [S2.2] Lenis 平滑滚动

- 新增 `.vitepress/theme/utils/lenis.mjs`：单例 `initLenis()` / `destroyLenis()` / `setLenisStopped()` / `scrollTo(target, options)`。`scrollTo` 在 Lenis 未挂载时回退到原生 `window.scrollTo`，保证 SSR 与初始化前调用不报错。
- 参数沿用上游：`smoothWheel: true`、`syncTouch: false`（触屏保持系统原生滚动）、`lerp: 0.15`、`respectReducedMotion: true`、`anchors.offset: -80`、`stopInertiaOnNavigate: true`。
- **必须开 `allowNestedScroll: true`**：Lenis 默认把滚轮事件全部吃掉，浮层内部的可滚动容器（设置面板 `.modal-content`、小组件面板 `.widgets-body`，还有播放器列表、BottomPills、移动端菜单等）会直接翻不动。开启后滚轮落在嵌套可滚容器上时交给浏览器原生处理，滚到该容器末端才继续驱动页面。这既是修复，也是恢复 Lenis 引入前的原生行为。
- `package.json` 增加 `lenis` 依赖；`theme/index.mjs` 引入 `lenis/dist/lenis.css`。
- **CSS 平滑滚动冲突要自己处理**：上游依赖的 `lenis.css` 在 1.3.29 里已经不含 `scroll-behavior: auto !important`，而 `main.scss` 有全局 `html { scroll-behavior: smooth }`。Lenis 会给自己所在的 `html` 加 `.lenis` 类，因此在 `html` 规则里补 `&.lenis { scroll-behavior: auto }` 精确压制，保留非 Lenis 场景的平滑滚动。
- `App.vue` 在 `onMounted` 初始化、`onBeforeUnmount` 销毁。
- `utils/helper.mjs` 的 `smoothScrolling` 改为转发 `scrollTo`，保留既有调用约定：`number` → 滚动到该高度、`HTMLElement` / `"#id"` → 带 `-80` 顶栏偏移、其他 → 回顶。这样 `Toc.vue`、`Comments/index.vue`、`Home.vue`、`Banner.vue` 等既有调用点不用逐个改。
- 本仓库特有的三处必须一并改走 Lenis，否则会和 Lenis 内部滚动位置打架：
  - `Home.vue` 的 `restoreScrollY`（翻页返回时恢复位置）；
  - `initTools.mjs` 加载结束后的跨页锚点补滚（原 `behavior: "instant"` → `scrollTo(top, { immediate: true })`）；
  - `commonTools.mjs` 的 `lockBodyScroll` / `unlockBodyScroll`：弹窗打开时 body 被锁成 `overflow: hidden`，若继续让 Lenis 处理滚轮，它会累积一个滚不动的目标位置，关弹窗后一次性弹回去。改为在引用计数 0↔1 的边界上调 `setLenisStopped()`。
- `commonTools.mjs` **必须用相对路径**引入 `lenis.mjs`：它被 `.vitepress/config.mjs` 直接导入，构建设置阶段走 Node，没有 `@` 别名。改用 `@/utils/lenis.mjs` 会让 `pnpm build` 在加载 config 时直接失败。

### [S2.3] Loading 幕布转场

状态契约：

- 只保留 `loadingStatus`（由路由跳转驱动），**不引入上游的 `initialLoading` 首屏遮罩**。原因：上游把 `initialLoading` 默认设为 `true`，`Loading` 组件经 `Teleport` 渲染，遮罩会出现在 SSR 的 HTML 里；禁用 JS 的访客将看到一个永远退不掉的遮罩，且已 SSR 出来的正文被白白盖住。本仓库原本就有「不阻塞 SSR 首屏」的设计（`store` 里原有注释），这里沿用。
- `loadingStatus` 不在 `PERSIST_PATHS` 白名单内，不随持久化写入 localStorage。

遮罩契约：

- 站内跳转统一用 `loading-curtain` 幕布：`enter-from: translateX(100%)`、`leave-to: translateX(-100%)`，0.7s `cubic-bezier(0.77, 0, 0.175, 1)`。
- 层级沿用本仓库变量：遮罩 `z-index: var(--z-loading)`（9000），低于播放器 `--z-player`（10000）。播放器与抬高后的左侧菜单（`--z-loading + 1`）在幕布期间保持可见，是既有设计，不改成上游的 `9999`。
- `initTools.mjs` 新增 `waitForLoadingCover()` / `resolveLoadingCover()`：`routeChange("before")` 返回一个在幕布完全覆盖后才 resolve 的 Promise；`theme/index.mjs` 把它作为 `router.onBeforeRouteChange` 的返回值交给 VitePress（1.6.4 的实现是 `if ((await router.onBeforeRouteChange?.(href)) === false) return`，返回值非 `false` 即继续，所以返回 Promise 只延迟换页、不取消导航）。幕布在进入动画 `after-enter` 时 resolve；若幕布已在显示中（连续跳转）则立即 resolve。
- **超时兜底必须保留**：连续快速跳转时 `loadingStatus` 已经是 `true`，`Loading` 的 watch 不会再次触发，那个新 Promise 永远等不到 resolve，导航会永久挂住。因此 `routeChange("before")` 用 `Promise.race` 加一条 1200ms 上限。
- 首次路由不参与幕布：`index.mjs` 用 `isInitialRoute` 标记跳过 `routeChange`（但首次的图片懒加载增强仍然执行）。
- **浏览器前进/后退也走幕布，但进场出场都改成渐变**：VitePress 1.6.4 的 popstate 路径直接 `loadPage` 后调 `onAfterRouteChanged`，不经过 `onBeforeRouteChange`，URL 一变新页面下一帧就渲染出来，没有「推入盖住旧页面」的时间窗。`initTools.mjs` 的 `initPopStateCurtain()` 在 `enhanceApp` 里挂一个 popstate 监听，在**同一轮事件**里把 `fadeCurtain` 置位并 `changeLoading({ delay: POP_CURTAIN_HOLD })`：`Loading.vue` 消费该标记后跳过推入（`.loading-curtain-enter-from.fade { transform: none }`、enter-active 不再走 transform），改用 `curtain-fade-in` 渐变；`after` 阶段重启一次 380ms 计时后，离场也不再左滑，改为 `.loading-curtain-leave-to.fade { transform: none; opacity: 0 }` 渐隐，与主内容淡入交叉。这样前进方向（点击链接、`router.go`）保持原来的推入覆盖，后退/前进键也能看到同一套幕布。
- **渐变期间必须同时藏住主内容**：渐变意味着幕布在一段时间里半透明，而 VitePress 换页就发生在这一两百毫秒内，不藏住内容就会看到文字在半透明幕布下被整块换掉。`store.curtainCovering`（不入 `PERSIST_PATHS`，不持久化）驱动 `App.vue` 的 `.main-layout.is-covered`：`animation: none` + `opacity: 0`（`show` 动画用 `forwards` 永久占着 opacity，不先取消动画这条兜不住），幕布开始离开时清除，`show` 动画随之重播，正好与揭幕同步淡入。
- **渐变要用 animation，不能只用 transition**：Vue 的 `enter-active` 过渡要等下一帧摘掉 `enter-from` 才起步，而那一帧常被换页渲染占着，实测会拖出约 100ms 的「内容已藏、幕布全透明」空窗。改成元素自带的 `animation: curtain-fade-in` 后由浏览器按插入时刻计时；`from` 取 `0.15` 而非 `0`，进一步抹掉首帧仍是全透明的可能。进入动画**不能带 `both`/`forwards`**：填充会把 opacity 钉在 1，离场的渐隐压不过它；`fade` 类则要留到离场结束（下次进入时由新标记覆盖），leave 阶段正靠它把位移换成透明度。
- 判定必须收窄：popstate 只在 `event.state !== null`（与 VitePress 一致）**且** 目标 pathname 与 `lastPathName` 不同（真正跨页）时才铺幕布，否则同页 hash / query 的后退会被整屏幕布盖掉，VitePress 的位置恢复也失去意义。`popCurtainActive` 让 `after` 阶段只对「本轮真的铺过幕布」的跳转收尾，`changeLoading` 在 `loadingStatus` 已为 true 时清掉 `instantCurtain`，避免残留标记让下一次正常跳转跳掉推入动画。
- 点击遮罩仍然无条件关闭加载态（沿用原实现），用于「加载卡住」时自救；正常跳转中点击则会随该次跳转的 `after` 重新进入，最终仍会正常收起。
- 页面不再在加载期间 `display: none`：移除 `App.vue` 的 `&.loading { display: none }`。幕布已完整覆盖视口，隐藏页面只会制造布局测量为 0 的问题。`FooterLink` / `Footer` / `footer-credit` 的 `v-show="!loadingStatus"` 保留不动（被幕布遮住，无视觉影响）。
- `Home.vue` 的滚动位置恢复仍监听 `store.loadingStatus`（既然没有 `initialLoading`，语义与之前一致）。
- 上游最终把移动端幕布方向适配整段注释掉了，本仓库同样不做方向适配。

## [S3] Out of Scope

- 上游的首页标题动画（`Banner.vue` 重写、`Title Xiaolai` 字体子集、`Chiyu's Logbook` 文案）。
- 十年之约模块（`tenYear.mjs`、`Countdown` / `Timing` 嵌入、`About` 区块）与 `timeTools` 剩余时间按小时的显示口径变更。
- logo / favicon 资源、`linkData.mjs` 友链、`posts/` 文章、页脚虫洞链接。
- `.gitignore` 的 `.vitepress/.temp`：本仓库使用 VitePress 1.6.4，不产生该目录。

## Tasks

- [x] T1: 追加 squircle 圆角规则 — acceptance: `main.scss` 末尾存在 `@supports (corner-shape: squircle)` 段，`pnpm build` 通过，未支持该属性的浏览器仍为 16px
- [x] T2: 接入 Lenis 依赖与 `utils/lenis.mjs` — acceptance: `lenis` 出现在 `dependencies`，`pnpm build` 通过，`smoothScrolling` 走 `scrollTo` 且无滚动的原生回退路径报错
- [x] T3: 改造 Loading 幕布与路由等待 — acceptance: 站内跳转时幕布完整覆盖后才换页（幕布出现时间早于 URL 变更），幕布结束后自动移除，首屏不出现遮罩，播放器层级不被遮罩盖住，连续快速点击不会卡死
- [x] T4: 验证 — acceptance: `pnpm lint` 与 `pnpm build` 通过，运行时实际走查跳转、锚点、Toc、翻页返回位置
- [x] T5（2026-12-07 追加）: 补齐浏览器前进/后退的转场 — acceptance: 后退时幕布由 popstate 起渐变盖上（首帧 15% 打底、0.24s 到全遮），换页完成后渐隐（幕布左边界全程为 0，不做位移），渐变期间主内容不可见，同页 hash 后退不铺幕布，连续后退不卡死，滚动位置仍能恢复，前进方向仍是右侧推入

## Journey log

- **上游 `lenis.css` 不再处理 CSS 平滑滚动冲突**：1.3.29 的 `lenis.css` 里已经没有 `scroll-behavior: auto` 规则，照抄上游代码会让 `main.scss` 的全局 `html { scroll-behavior: smooth }` 与 Lenis 同时生效、滚动被两套机制拉扯。改为在 `html` 规则里补 `&.lenis { scroll-behavior: auto }`，只在 Lenis 挂载后压制。
- **放弃上游的首屏遮罩（`initialLoading`）**：上游把它默认设为 `true`，而 `Loading` 走 `Teleport`，遮罩会出现在 SSR 的 HTML 里——禁用 JS 的访客会永久看到遮罩，已 SSR 的正文也被白白盖住。本仓库原本就明确「不阻塞 SSR 首屏」，因此只保留跳转幕布。
- **审查发现 popstate 会漏掉幕布前置钩子**：VitePress 1.6.4 的前进/后退直接 `loadPage` 后调 `onAfterRouteChanged`，不经 `onBeforeRouteChange`。照搬「after 里无条件开遮罩」会让后退时页面已换完才开始整屏扫入，还会吞掉这段时间的点击。用 `navPending` 区分「有 before 的跳转」与「历史跳转」。
- **设计文档一度被发布到线上**：本仓库 `srcExclude` 只排除 `README` / `TODO` / `AGENTS` / `agent`，`docs/` 会被构建成公开页面并排进 sitemap 首条。文档已移到 `agent/compose/spec/`，后续 feature 文档都放这里。
- **内部工具文件被 `config.mjs` 在 Node 侧导入**：`commonTools.mjs` 由 `.vitepress/config.mjs` 直接 import，构建设置阶段没有 `@` 别名，所以它对 `lenis.mjs` 只能用相对路径；用 `@/utils/lenis.mjs` 会让 `pnpm build` 在加载 config 时就失败。
- **Lenis 默认会让所有浮层内的滚动容器失效**：这个仓库的浮层大量依赖「整屏 fixed 面板 + 内部 `overflow: auto`」（设置面板、小组件面板、播放器列表、BottomPills、移动端菜单），而 Lenis 会吞掉滚轮事件，只驱动页面本身。用户实测「设置面板翻不动 / 小组件面板也翻不动」即由此而来。解法是 `allowNestedScroll: true`（而非给每个容器逐个加 `data-lenis-prevent`）。**接 Lenis 这类全局滚轮接管库时，先盘点站内所有内部可滚动浮层。**
- **后退没有转场，是因为 popstate 拿不到「盖住再换页」的机会**：原本 `after` 阶段对历史跳转直接跳过 `changeLoading()`（理由是「页面已换完，再放幕布只会扫进来又扫出去」），实际体验就是后退毫无动画。popstate 里再补一次 `window.scrollTo` 也来不及——VitePress 的 `loadPage` 在同一轮事件里就启动，内容在一两帧内换掉。可行解不是延迟换页（popstate 不可取消、也不该去改 `history.state` 骗过 VitePress 的 `e.state === null` 分支），而是**接受「先换页」、把幕布改成快速渐变**：既然遮不住切换前的一瞬，就让主内容立刻隐身、幕布从 popstate 那一刻开始渐显，换页整个发生在幕布之下。第一版做成了「瞬时铺满」再左滑揭幕，实测太生硬（整块幕布凭空出现、出场又是位移，两套观感打架），最终进退场统一成纯渐变、不做位移，配合主内容隐藏与淡入，才和前进方向的推入覆盖接得上。**代价是这段转场永远不会有「从右侧推入盖住旧页面」的过程，因为旧页面在 URL 变化时就已经被替换，任何覆盖动画都只能盖住新页面。**
