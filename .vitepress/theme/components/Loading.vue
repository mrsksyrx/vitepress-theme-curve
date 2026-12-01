<template>
  <Teleport to="body">
    <Transition name="loading-curtain" mode="out-in" @after-enter="finishCurtainEntry">
      <div v-if="showCurtain" class="loading" @click="dismissLoading">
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
import { resolveLoadingCover } from "@/utils/initTools.mjs";

const store = mainStore();
const { theme } = useData();
const { loadingStatus } = storeToRefs(store);

// 站内跳转统一走幕布：从右侧推入盖住旧页面，换页后向左推出露出新页面
const showCurtain = ref(loadingStatus.value);
const isCurtainEntering = ref(false);
const pendingCurtainExit = ref(false);

// 幕布盖满之前不换页，所以进入动画结束才是安全换页点
const syncCurtain = (loading) => {
  if (loading) {
    pendingCurtainExit.value = false;
    if (!showCurtain.value) {
      isCurtainEntering.value = true;
      showCurtain.value = true;
    } else if (!isCurtainEntering.value) {
      // 幕布已经在位：连续跳转时直接放行
      resolveLoadingCover();
    }
    return;
  }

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
</style>
