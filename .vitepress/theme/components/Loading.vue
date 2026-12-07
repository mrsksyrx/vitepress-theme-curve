<template>
  <Teleport to="body">
    <Transition name="loading-curtain" mode="out-in" @after-enter="finishCurtainEntry">
      <div v-if="showCurtain" :class="['loading', { fade: fadeEntering }]" @click="dismissLoading">
        <img :src="theme.siteMeta.logo" class="logo" alt="loading-logo" />
        <div class="progress-bar">
          <div class="progress-fill" />
        </div>
        <span :class="['tip', { show: showTip }]"> 一直显示？点击任意区域即可关闭 </span>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { storeToRefs } from "pinia";
import { mainStore } from "@/store";
import { consumeFadeCurtain, resolveLoadingCover } from "@/utils/initTools.mjs";

const store = mainStore();
const { theme } = useData();
const { loadingStatus } = storeToRefs(store);

// 站内跳转统一走幕布：从右侧推入盖住旧页面，换页后向左推出露出新页面
const showCurtain = ref(loadingStatus.value);
const isCurtainEntering = ref(false);
const pendingCurtainExit = ref(false);
// 历史跳转（浏览器前进/后退）没有推入的时间窗，进场出场都走渐变，不做位移。
// fadeEntering 要保留到幕布离场结束（下次进入时由新标记覆盖），leave 阶段还要靠它换掉位移
const fadeEntering = ref(false);

// 幕布盖满之前不换页，所以进入动画结束才是安全换页点
const syncCurtain = (loading) => {
  if (loading) {
    pendingCurtainExit.value = false;
    const fade = consumeFadeCurtain();
    if (!showCurtain.value) {
      isCurtainEntering.value = true;
      fadeEntering.value = fade;
      // 渐变期间幕布半透明，先藏住主内容，避免看到内容在半透明幕布下被替换
      store.curtainCovering = fade;
      showCurtain.value = true;
    } else if (!isCurtainEntering.value) {
      // 幕布已经在位：连续跳转时直接放行
      resolveLoadingCover();
    }
    return;
  }

  // 幕布开始离开：主内容要立刻恢复可见，由它自己淡入，与幕布的淡出交叉
  store.curtainCovering = false;
  if (isCurtainEntering.value) {
    pendingCurtainExit.value = true;
  } else {
    showCurtain.value = false;
  }
};

const finishCurtainEntry = () => {
  isCurtainEntering.value = false;
  resolveLoadingCover();
  if (!loadingStatus.value || pendingCurtainExit.value) {
    pendingCurtainExit.value = false;
    store.curtainCovering = false;
    showCurtain.value = false;
  }
};

const dismissLoading = () => {
  store.loadingStatus = false;
};

// 显示提示
const showTip = ref(false);
const showTimeOut = ref(null);

// 监听加载状态
watch(
  () => loadingStatus.value,
  (val) => {
    syncCurtain(val);
    clearTimeout(showTimeOut.value);
    if (val) {
      showTimeOut.value = setTimeout(() => {
        showTip.value = true;
      }, 3000);
    } else {
      showTip.value = false;
    }
  },
);

onBeforeUnmount(() => {
  clearTimeout(showTimeOut.value);
  // 组件销毁（整页刷新等）时不能把主内容留在隐藏状态
  store.curtainCovering = false;
});
</script>

<style lang="scss" scoped>
.loading {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  background-color: var(--main-card-background);
  // 低于播放器，避免切页加载时把播放器盖住
  z-index: var(--z-loading);
  overflow: hidden;
  will-change: transform;
  .logo {
    width: 100px;
    height: 100px;
    animation: loading 2s infinite;
  }
  .progress-bar {
    width: 160px;
    height: 5px;
    margin-top: 20px;
    border-radius: 2px;
    background-color: var(--main-card-second-background);
    overflow: hidden;
    .progress-fill {
      width: 0;
      height: 100%;
      border-radius: 2px;
      background-color: var(--main-color);
      animation: progress 2s ease-out forwards;
    }
  }
  .tip {
    position: absolute;
    bottom: 2rem;
    font-size: 14px;
    opacity: 0;
    transition: opacity 0.3s;
    &.show {
      opacity: 0.6;
    }
  }
}

@keyframes progress {
  0% {
    width: 0%;
  }
  20% {
    width: 30%;
  }
  50% {
    width: 60%;
  }
  80% {
    width: 85%;
  }
  100% {
    width: 100%;
  }
}

// 站内跳转的幕布：从右侧推入盖住旧页面，换页后向左推出露出新页面
.loading-curtain-enter-active,
.loading-curtain-leave-active {
  transition: transform 0.7s cubic-bezier(0.77, 0, 0.175, 1);
}

.loading-curtain-enter-from {
  transform: translateX(100%);
}

.loading-curtain-leave-to {
  transform: translateX(-100%);
}

// 历史跳转：URL 一变新页面马上就要渲染，没有推入的余地，进场出场都用渐变，不做位移。
// 渐变必须用 animation 而不是 transition：transition 要等 Vue 在下一帧摘掉 enter-from
// 才起步，而这一帧常常被换页渲染占着，实测会拖出约 100ms 的空白。
.loading-curtain-enter-active.fade {
  transition: none;
}

.loading-curtain-enter-from.fade {
  transform: none;
}

.loading.fade {
  // 起点不取 0：换页那一刻主线程被渲染占着，首帧可能迟到几帧，
  // 这期间主内容已经藏起来，若幕布还全透明就会闪出底色。留 15% 打底后亮度一路涨到全遮。
  // 不能加 both：forwards 填充会一直占着 opacity，后面的离场渐隐就压不过它。
  animation: curtain-fade-in 0.24s ease-out;
}

// 离场也渐隐：位移换成透明度，幕布淡出的同时主内容按 show 动画淡入
.loading-curtain-leave-active.fade {
  transition: opacity 0.32s ease-in;
}

.loading-curtain-leave-to.fade {
  transform: none;
  opacity: 0;
}

@keyframes curtain-fade-in {
  from {
    opacity: 0.15;
  }
  to {
    opacity: 1;
  }
}
</style>
