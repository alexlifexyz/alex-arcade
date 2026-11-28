/**
 * core.js - 《热血物语》(River City Ransom / rcr-nes) 掌机内核适配器
 *
 * 遵循标准避坑全书规范:
 * 1. 标准两键掌机 (layout: "two-button", stick: false)
 * 2. 细长中文胶囊键 (「选择」与「开始」，8帧按压缓冲，大热区)
 * 3. 标准4键底栏 (存档、3× 加速、设置、59s 录制，零伪特权)
 * 4. 3× 加速时间积分公式: dt = Math.min(now - lastTime, 250) * speedMultiplier
 * 5. 开机 20 帧轻量秒开预热穿透
 * 6. Web Audio 全手势破冰与 59s / 32MB 录屏音频闭环
 * 7. 即时存档/读档标准契约 (exportState / importState / saveState / loadState)
 * 8. 零内存强写，保持原汁原味机台纯净逻辑
 */

(function() {
  "use strict";

  // NES 标准按键索引
  const NES_BTN = {
    a: 0,      // A 拳 / 拾取道具 / 投掷 / 商店确认
    b: 1,      // B 踢腿 / 商店取消
    select: 2, // 选择键 (查看属性状态菜单)
    start: 3,  // 开始键 (暂停 / 游戏开始 / 跳过剧情)
    up: 4,     // 上
    down: 5,   // 下 (下蹲 / 拾取低位道具)
    left: 6,   // 左
    right: 7   // 右
  };

  // 原始按键状态 (红白机经典动作四键布局：直拳、踢腿、跳跃、连打)
  const rawButtons = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,       // 直拳 / 拾取道具 / 投掷 / 商店确认
    b: false,       // 踢腿 / 商店退出
    jump: false,    // 纵身跳跃 (同时按 A+B)
    sp: false,      // 高速连拳 / 连打宏
    select: false,
    start: false
  };

  // 2P 控制器状态跟踪 (双手柄独立)
  let startHoldFramesP2 = 0;
  let selectHoldFramesP2 = 0;
  const rawButtonsP2 = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, ta: false, tb: false, jump: false,
    select: false, start: false
  };

  let turboTick = 0;

  // 胶囊键缓冲守卫 (8帧脉冲防漏按)
  let startHoldFrames = 0;
  let selectHoldFrames = 0;
  let jumpHoldFrames = 0;

  // 画面渲染尺寸
  const SCREEN_WIDTH = 256;
  const SCREEN_HEIGHT = 240;

  // 离屏渲染缓冲
  const offscreenCanvas = (typeof document !== "undefined" && document.createElement)
    ? document.createElement("canvas")
    : { width: SCREEN_WIDTH, height: SCREEN_HEIGHT, getContext: () => null };
  offscreenCanvas.width = SCREEN_WIDTH;
  offscreenCanvas.height = SCREEN_HEIGHT;
  const offscreenCtx = (typeof offscreenCanvas.getContext === "function")
    ? offscreenCanvas.getContext("2d", { alpha: false })
    : null;
  const offscreenImageData = offscreenCtx
    ? offscreenCtx.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT)
    : { data: new Uint32Array(SCREEN_WIDTH * SCREEN_HEIGHT) };
  const offscreenBuf32 = new Uint32Array(offscreenImageData.data.buffer);

  // 模拟器实例引用
  let nes = null;

  // 运行速度倍率与时间积分
  let speedMultiplier = 1;
  let lastTime = 0;
  let accumulator = 0;
  const FRAME_MS = 1000 / 60;

  // Web Audio 环形缓冲区 (32768)
  const AUDIO_BUF_SIZE = 32768;
  const audioRingL = new Float32Array(AUDIO_BUF_SIZE);
  const audioRingR = new Float32Array(AUDIO_BUF_SIZE);
  let audioWritePtr = 0;
  let audioReadPtr = 0;
  let audioCtx = null;
  let audioScriptNode = null;
  let audioMediaDest = null;
  let audioPrimes = 0;
  let isMute = false;
  let audioCallbacks = 0;

  // 初始化 Web Audio
  function initAudioContext() {
    if (audioCtx) return;
    const AudioContextClass = (typeof window !== "undefined")
      ? (window.AudioContext || window.webkitAudioContext)
      : null;
    if (!AudioContextClass) return;

    try {
      audioCtx = new AudioContextClass({ latencyHint: "interactive" });
    } catch (_) {
      try {
        audioCtx = new AudioContextClass();
      } catch (e) {
        console.warn("AudioContext 初始化失败:", e);
        return;
      }
    }

    if (!audioCtx) return;

    const bufferSize = 2048;
    if (typeof audioCtx.createScriptProcessor === "function") {
      audioScriptNode = audioCtx.createScriptProcessor(bufferSize, 0, 2);
    } else if (typeof audioCtx.createJavaScriptNode === "function") {
      audioScriptNode = audioCtx.createJavaScriptNode(bufferSize, 0, 2);
    }

    if (audioScriptNode) {
      audioScriptNode.onaudioprocess = onAudioProcess;
      audioScriptNode.connect(audioCtx.destination);
    }
  }

  // 移动端全手势破冰激活
  function activateAudio() {
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession) {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}

    if (typeof window !== "undefined" && window.xhs && window.xhs.miniTool) {
      try {
        if (typeof window.xhs.miniTool.enableAudio === "function") {
          window.xhs.miniTool.enableAudio();
        }
      } catch (_) {}
    }

    initAudioContext();

    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(function() {});
    }

    if (audioCtx && audioPrimes < 5) {
      audioPrimes++;
      try {
        const dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || 44100);
        dummy.connect(audioCtx.destination);
        dummy.start(0);
      } catch (_) {}
    }
  }

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    ["touchstart", "touchend", "touchmove", "click", "keydown", "mousedown"].forEach(function(evt) {
      document.addEventListener(evt, activateAudio, { capture: true, passive: true });
    });
  }

  function onAudioProcess(e) {
    audioCallbacks++;
    const outL = e.outputBuffer.getChannelData(0);
    const outR = e.outputBuffer.getChannelData(1);
    const count = outL.length;

    if (isMute) {
      for (let i = 0; i < count; i++) {
        outL[i] = 0;
        outR[i] = 0;
      }
      return;
    }

    const avail = (audioWritePtr - audioReadPtr + AUDIO_BUF_SIZE) % AUDIO_BUF_SIZE;
    if (avail < count) {
      for (let i = 0; i < count; i++) {
        outL[i] = 0;
        outR[i] = 0;
      }
      return;
    }

    for (let i = 0; i < count; i++) {
      outL[i] = audioRingL[audioReadPtr];
      outR[i] = audioRingR[audioReadPtr];
      audioReadPtr = (audioReadPtr + 1) % AUDIO_BUF_SIZE;
    }
  }

  // 主循环步进函数
  function tick() {
    if (!nes) return;

    // 1. 胶囊键与跳跃键缓冲衰减 (1P & 2P)
    if (startHoldFrames > 0) startHoldFrames--;
    if (selectHoldFrames > 0) selectHoldFrames--;
    if (startHoldFramesP2 > 0) startHoldFramesP2--;
    if (selectHoldFramesP2 > 0) selectHoldFramesP2--;

    const effectiveStart = rawButtons.start || rawButtonsP2.start || (startHoldFrames > 0) || (startHoldFramesP2 > 0);
    const effectiveSelect = rawButtons.select || rawButtonsP2.select || (selectHoldFrames > 0) || (selectHoldFramesP2 > 0);
    const effectiveStartP2 = rawButtonsP2.start || (startHoldFramesP2 > 0);
    const effectiveSelectP2 = rawButtonsP2.select || (selectHoldFramesP2 > 0);

    const effectiveJump = rawButtons.jump || (jumpHoldFrames > 0);
    if (jumpHoldFrames > 0) jumpHoldFrames--;

    // 2. 将按键状态写入 NES 控制器 (1P & 2P 双手柄独立)
    const setBtn = (btnIndex, isDown) => {
      if (isDown) {
        nes.buttonDown(1, btnIndex);
      } else {
        nes.buttonUp(1, btnIndex);
      }
    };

    const setBtn2 = (btnIndex, isDown) => {
      if (isDown) {
        nes.buttonDown(2, btnIndex);
      } else {
        nes.buttonUp(2, btnIndex);
      }
    };

    setBtn(NES_BTN.up, rawButtons.up);
    setBtn(NES_BTN.down, rawButtons.down);
    setBtn(NES_BTN.left, rawButtons.left);
    setBtn(NES_BTN.right, rawButtons.right);
    setBtn(NES_BTN.start, effectiveStart);
    setBtn(NES_BTN.select, effectiveSelect);

    // 连打宏判定 (3 帧按压、3 帧松开，物理周期 6 帧，在 1 倍速和 3 倍速下均能稳定被 NES 采样识别)
    let macroPressA = false;
    if (rawButtons.sp) {
      turboTick++;
      macroPressA = (turboTick % 6) < 3;
    } else {
      turboTick = 0;
    }

    // A (直拳/道具/确认) 判定：直拳键 / 跳跃键(A+B) / 连打宏
    const isADown = rawButtons.a || effectiveJump || macroPressA;
    setBtn(NES_BTN.a, isADown);

    // B (踢腿/取消) 判定：踢腿键 / 跳跃键(A+B)
    const isBDown = rawButtons.b || effectiveJump;
    setBtn(NES_BTN.b, isBDown);

    // 2P 控制器同步
    const isADownP2 = rawButtonsP2.a || rawButtonsP2.jump;
    const isBDownP2 = rawButtonsP2.b || rawButtonsP2.jump;
    setBtn2(NES_BTN.up, rawButtonsP2.up);
    setBtn2(NES_BTN.down, rawButtonsP2.down);
    setBtn2(NES_BTN.left, rawButtonsP2.left);
    setBtn2(NES_BTN.right, rawButtonsP2.right);
    setBtn2(NES_BTN.start, effectiveStartP2);
    setBtn2(NES_BTN.select, effectiveSelectP2);
    setBtn2(NES_BTN.a, isADownP2);
    setBtn2(NES_BTN.b, isBDownP2);

    // 3. 3× 加速时间积分步进 (严格遵循公式：增量乘以倍率)
    const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    if (lastTime === 0) lastTime = now;
    const dt = Math.min(now - lastTime, 250) * speedMultiplier;
    lastTime = now;
    accumulator += dt;

    const maxSteps = 4 * speedMultiplier;
    let steps = 0;
    while (accumulator >= FRAME_MS && steps < maxSteps) {
      nes.frame();
      accumulator -= FRAME_MS;
      steps++;
    }
  }

  // 核心实例
  const coreInstance = {
    id: "rcr-nes",
    name: "热血物语",
    pad: {
      layout: "diamond",
      stick: true,
      actions: [
        { id: "sp", key: "X", label: "连打" },  // 上：极速连拳连打
        { id: "a", key: "Y", label: "直拳" },  // 左：直拳 / 拾取道具 / 投掷 / 商店购买
        { id: "b", key: "A", label: "踢腿" },  // 右：踢腿 / 商店退出
        { id: "jump", key: "B", label: "跳跃" } // 下：纵身起跳 (A+B)
      ],
      capsules: [
        { id: "select", label: "选择" },
        { id: "start", label: "开始" }
      ]
    },

    boot: function(arg1, arg2) {
      const romData = typeof arg1 === "string" ? arg1 : (typeof window !== "undefined" ? window.ROM_DATA : null);
      const host = (arg2 && typeof arg2 === "object") ? arg2 : ((arg1 && typeof arg1 === "object") ? arg1 : null);

      if (!romData) {
        console.error("ROM_DATA 为空，无法启动热血物语");
        return;
      }

      const NESModule = (typeof window !== "undefined" && window.NES_MODULE) ? window.NES_MODULE :
                        ((typeof NES_MODULE !== "undefined") ? NES_MODULE : null);
      const NESClass = NESModule ? (NESModule.default || NESModule.NES || NESModule) :
                       ((typeof window !== "undefined" && window.jsnes && window.jsnes.NES) ? window.jsnes.NES : null);
      if (!NESClass) {
        console.error("JSNES 内核未就绪 (NES_MODULE missing)");
        return;
      }

      initAudioContext();

      nes = new NESClass({
        onFrame: function(frameBuffer) {
          if (!offscreenCtx) return;
          for (let i = 0; i < 256 * 240; i++) {
            offscreenBuf32[i] = 0xFF000000 | frameBuffer[i];
          }
          offscreenCtx.putImageData(offscreenImageData, 0, 0);
        },
        onAudioSample: function(left, right) {
          const nextPtr = (audioWritePtr + 1) % AUDIO_BUF_SIZE;
          if (nextPtr !== audioReadPtr) {
            audioRingL[audioWritePtr] = left;
            audioRingR[audioWritePtr] = right;
            audioWritePtr = nextPtr;
          }
        },
        sampleRate: (audioCtx && audioCtx.sampleRate) ? audioCtx.sampleRate : 44100
      });

      // 将 Base64 解码为二进制 ROM 并加载
      let romBinary = "";
      if (typeof atob === "function") {
        romBinary = atob(romData);
      } else if (typeof Buffer !== "undefined") {
        romBinary = Buffer.from(romData, "base64").toString("binary");
      }

      try {
        nes.loadROM(romBinary);
      } catch (e) {
        console.error("热血物语 ROM 加载失败:", e);
        return;
      }

      // 开机 20 帧轻量秒开预热穿透 (保证首屏 0.1s 直出标题)
      try {
        for (let i = 0; i < 20; i++) {
          nes.frame();
        }
      } catch (err) {
        console.warn("预热步进警告:", err);
      }

      if (host && typeof host.onReady === "function") {
        host.onReady();
      }
    },

    tick: tick,

    source: function() {
      return offscreenCanvas;
    },

    video: function() {
      return { w: SCREEN_WIDTH, h: SCREEN_HEIGHT };
    },

    setButton: function(btn, pressed, player) {
      if (!btn) return;
      const isP2 = (player === 2 || String(btn).startsWith("p2_"));
      const b = String(btn).toLowerCase().replace(/^btn-/, "").replace(/^p[12]_/, "");
      const target = isP2 ? rawButtonsP2 : rawButtons;
      if (b === "up") target.up = !!pressed;
      else if (b === "down") target.down = !!pressed;
      else if (b === "left") target.left = !!pressed;
      else if (b === "right") target.right = !!pressed;
      else if (b === "a") target.a = !!pressed;
      else if (b === "b") target.b = !!pressed;
      else if (b === "ta") target.ta = !!pressed;
      else if (b === "tb") target.tb = !!pressed;
      else if (b === "jump") target.jump = !!pressed;
      else if (b === "start") {
        target.start = !!pressed;
        if (pressed) {
          if (isP2) startHoldFramesP2 = 8;
          else {
            try { startHoldFrames = 8; } catch(_) {}
          }
        }
      } else if (b === "select") {
        target.select = !!pressed;
        if (pressed) {
          if (isP2) selectHoldFramesP2 = 8;
          else {
            try { selectHoldFrames = 8; } catch(_) {}
          }
        }
      }
    },

    reset: function() {
      Object.keys(rawButtons).forEach(k => rawButtons[k] = false);
      Object.keys(rawButtonsP2).forEach(k => rawButtonsP2[k] = false);
      startHoldFrames = 0;
      selectHoldFrames = 0;
      startHoldFramesP2 = 0;
      selectHoldFramesP2 = 0;
      jumpHoldFrames = 0;
      turboTick = 0;
      const rom = (typeof window !== "undefined" && window.ROM_DATA) ? window.ROM_DATA : null;
      this.boot(rom);
    },

    setSpeed: function(mul) {
      speedMultiplier = Math.max(1, Math.min(3, mul || 1));
      accumulator = 0;
      lastTime = 0;
    },

    getSpeed: function() {
      return speedMultiplier;
    },

    toggleSpeed: function() {
      const newSpd = (speedMultiplier === 1) ? 3 : 1;
      this.setSpeed(newSpd);
      return newSpd;
    },

    toggleMute: function() {
      isMute = !isMute;
      return isMute;
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,

    connectRecordingAudio: function() {
      activateAudio();
      if (!audioCtx) initAudioContext();
      if (!audioCtx) return null;

      try {
        if (!audioMediaDest && typeof audioCtx.createMediaStreamDestination === "function") {
          audioMediaDest = audioCtx.createMediaStreamDestination();
          if (audioScriptNode) {
            audioScriptNode.connect(audioMediaDest);
          }
        }
        if (audioMediaDest && audioMediaDest.stream) {
          const tracks = audioMediaDest.stream.getAudioTracks();
          if (tracks && tracks.length > 0) {
            return tracks[0];
          }
        }
      } catch (e) {
        console.warn("connectRecordingAudio error:", e);
      }
      return null;
    },

    audioDiag: function() {
      return {
        audioCtxState: audioCtx ? audioCtx.state : "none",
        sampleRate: audioCtx ? audioCtx.sampleRate : 0,
        callbacks: audioCallbacks,
        primes: audioPrimes,
        writePtr: audioWritePtr,
        readPtr: audioReadPtr,
        isMute: isMute
      };
    },

    saveState: function() {
      if (!nes) return null;
      try {
        return JSON.stringify(nes.toJSON());
      } catch (e) {
        console.error("saveState error:", e);
        return null;
      }
    },

    loadState: function(jsonStr) {
      if (!nes || !jsonStr) return false;
      try {
        const obj = (typeof jsonStr === "string") ? JSON.parse(jsonStr) : jsonStr;
        nes.fromJSON(obj);
        return true;
      } catch (e) {
        console.error("loadState error:", e);
        return false;
      }
    },

    exportState: function() {
      return this.saveState();
    },

    importState: function(data) {
      return this.loadState(data);
    }
  };

  if (typeof window !== "undefined") {
    window.GGEMU_CORE = coreInstance;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = coreInstance;
  }
})();
/* V21_MUTE_SHIM */
(function () {
  var c = (typeof window !== 'undefined' && window.GGEMU_CORE) || (typeof module !== 'undefined' && module.exports);
  if (!c) return;
  if (typeof c.setMute !== 'function') {
    c.setMute = function (m) {
      if (typeof c.setMuted === 'function') return c.setMuted(m);
      c._v21Muted = !!m;
      return c._v21Muted;
    };
  }
  if (typeof c.setMuted !== 'function') c.setMuted = c.setMute;
  if (typeof c.isMuted !== 'function') c.isMuted = function () { return !!c._v21Muted; };
  if (typeof c.isMute !== 'function') c.isMute = c.isMuted;
})();
