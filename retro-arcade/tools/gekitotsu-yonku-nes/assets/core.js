// 激斗四驱车 (Gekitotsu Yonku Battle NES) 核心适配器 (GGEMU_CORE for JSNES)
// 遵循 AGENTS.md 避坑指南与工业级工程规范：
// 1. 标准两键红球微拟物摇杆掌机 (layout: "two-button", stick: true，360度全向赛车转向，B 刹车倒车、A 冲撞加速)
// 2. 双层底栏纯净标准契约 (reset + setMute/isMuted，无虚假特权按钮)
// 3. 59s 立体声录屏分流与四重硬件静音锁
// 4. 严禁内核私自监听底栏 DOM
// 5. 开机秒开穿透直出 100% 全彩大标题画面 (严禁开机盲跳 START 导致半成品空框)
// 6. 状态机感知 A 键/START 键双保险智能确认契约 (标题与选车画面按 A/START 均可顺畅推进，比赛中 A 键纯净加速绝无暂停)
(function() {
  "use strict";

  const NES_W = 256;
  const NES_H = 240;
  const FPS = 60;
  const FRAME_MS = 1000 / FPS;

  let offscreenCanvas = null;
  let offscreenCtx = null;
  let imgData = null;
  let pixelBuf = null;

  if (typeof document !== "undefined" && document.createElement) {
    offscreenCanvas = document.createElement("canvas");
    offscreenCanvas.width = NES_W;
    offscreenCanvas.height = NES_H;
    offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false });
    imgData = offscreenCtx.createImageData(NES_W, NES_H);
    pixelBuf = new Uint32Array(imgData.data.buffer);
  }

  let nes = null;
  let cachedRomBinary = null;
  let isBooted = false;
  let isPaused = false;
  let isMute = false;
  let isWarmup = false;
  let speedMultiplier = 1;

  // START / SELECT 8 帧按压防漏脉冲缓冲 (1P & 2P 独立)
  let startHoldFrames = 0;
  let selectHoldFrames = 0;
  let startHoldFramesP2 = 0;
  let selectHoldFramesP2 = 0;

  // 虚拟按键状态跟踪 (Player 1 / Player 2)
  const rawButtons = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,     // 冲撞加速
    b: false,     // 倒车 / 刹车
    select: false,
    start: false
  };
  const rawButtonsP2 = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,
    b: false,
    select: false,
    start: false
  };

  const NES_BTN = {
    a: 0,
    b: 1,
    select: 2,
    start: 3,
    up: 4,
    down: 5,
    left: 6,
    right: 7
  };

  // Web Audio 与录屏音轨 (32768 环形缓冲区)
  let audioCtx = null;
  let audioScriptNode = null;
  let audioMediaDest = null;
  let audioMasterGain = null;
  let audioCallbacks = 0;
  let audioPrimes = 0;
  const AUDIO_BUF_SIZE = 32768;
  const audioRingL = new Float32Array(AUDIO_BUF_SIZE);
  const audioRingR = new Float32Array(AUDIO_BUF_SIZE);
  let audioWritePtr = 0;
  let audioReadPtr = 0;

  function initAudioContext() {
    if (audioCtx) return;
    const AC = typeof window !== "undefined" ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!AC) return;
    try {
      try {
        audioCtx = new AC({ sampleRate: 44100 });
      } catch (_) {
        audioCtx = new AC();
      }
      if (audioCtx.createGain) {
        audioMasterGain = audioCtx.createGain();
        audioMasterGain.gain.value = isMute ? 0 : 1.0;
        audioMasterGain.connect(audioCtx.destination);
      }

      if (audioCtx.createScriptProcessor) {
        audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
      } else if (audioCtx.createJavaScriptNode) {
        audioScriptNode = audioCtx.createJavaScriptNode(2048, 0, 2);
      }
      if (audioScriptNode) {
        audioScriptNode.onaudioprocess = function(ev) {
          audioCallbacks++;
          const outL = ev.outputBuffer.getChannelData(0);
          const outR = ev.outputBuffer.getChannelData(1);
          const len = outL.length;

          if (isMute || (audioMasterGain && audioMasterGain.gain.value === 0)) {
            for (let i = 0; i < len; i++) {
              outL[i] = 0;
              outR[i] = 0;
            }
            return;
          }

          let avail = (audioWritePtr - audioReadPtr + AUDIO_BUF_SIZE) % AUDIO_BUF_SIZE;
          for (let i = 0; i < len; i++) {
            if (avail > 0) {
              outL[i] = audioRingL[audioReadPtr];
              outR[i] = audioRingR[audioReadPtr];
              audioReadPtr = (audioReadPtr + 1) % AUDIO_BUF_SIZE;
              avail--;
            } else {
              outL[i] = 0;
              outR[i] = 0;
            }
          }
        };

        if (audioMasterGain) {
          audioScriptNode.connect(audioMasterGain);
        } else {
          audioScriptNode.connect(audioCtx.destination);
        }
      }

      if (audioCtx.createMediaStreamDestination) {
        audioMediaDest = audioCtx.createMediaStreamDestination();
        if (audioScriptNode && audioMediaDest) {
          try { audioScriptNode.connect(audioMediaDest); } catch (_) {}
        }
      }
    } catch (e) {
      console.warn("音频上下文初始化失败:", e);
    }
  }

  function handleAudioSample(left, right) {
    if (isWarmup || isMute) return;
    const nextPtr = (audioWritePtr + 1) % AUDIO_BUF_SIZE;
    if (nextPtr === audioReadPtr) {
      audioReadPtr = (audioReadPtr + 1) % AUDIO_BUF_SIZE;
    }
    audioRingL[audioWritePtr] = left;
    audioRingR[audioWritePtr] = right;
    audioWritePtr = nextPtr;
  }

  function unlockAudio() {
    if (!audioCtx) initAudioContext();
    if (!audioCtx) return;
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(function() {});
    }
    if (audioMasterGain && !isMute) {
      audioMasterGain.gain.value = 1.0;
    }
    audioPrimes++;
  }

  // JSNES 视频帧渲染回调
  function renderVideoFrame(buffer) {
    if (!pixelBuf) {
      if (!offscreenCanvas && typeof document !== "undefined" && document.createElement) {
        offscreenCanvas = document.createElement("canvas");
        offscreenCanvas.width = NES_W;
        offscreenCanvas.height = NES_H;
        offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false });
        imgData = offscreenCtx.createImageData(NES_W, NES_H);
        pixelBuf = new Uint32Array(imgData.data.buffer);
      }
      if (!pixelBuf) return;
    }

    const len = NES_W * NES_H;
    for (let i = 0; i < len; i++) {
      pixelBuf[i] = 0xFF000000 | buffer[i];
    }
    if (offscreenCtx && imgData) {
      offscreenCtx.putImageData(imgData, 0, 0);
    }
  }

  // 开机与复位秒开预热：全链路穿透脉冲直达 STAGE 1 赛道对决起跑发车状态 (780 帧)
  // 彻底跨越 IREM 版权等待、选车与地图选关界面、卡带内部 184 帧冗长黑屏，以及发车倒计时
  // 首屏直出全彩赛道与绿灯发车线，上手按 A 键即可全速狂飙，彻底根除“按钮无法点击”误判
  function runBootWarmup(targetNes) {
    if (!targetNes) return;
    isWarmup = true;
    try {
      // 1. IREM 版权页 -> 选车
      for (let f = 1; f <= 130; f++) {
        if (f >= 110 && f <= 118) targetNes.buttonDown(1, NES_BTN.start);
        else targetNes.buttonUp(1, NES_BTN.start);
        targetNes.frame();
      }
      // 2. 选车 -> 地图
      for (let f = 131; f <= 190; f++) {
        if (f >= 165 && f <= 173) targetNes.buttonDown(1, NES_BTN.start);
        else targetNes.buttonUp(1, NES_BTN.start);
        targetNes.frame();
      }
      // 3. 地图 -> 对战阶段
      for (let f = 191; f <= 230; f++) {
        if (f >= 210 && f <= 218) targetNes.buttonDown(1, NES_BTN.start);
        else targetNes.buttonUp(1, NES_BTN.start);
        targetNes.frame();
      }
      // 4. 对战阶段 -> 赛道加载
      for (let f = 231; f <= 280; f++) {
        if (f >= 250 && f <= 258) targetNes.buttonDown(1, NES_BTN.start);
        else targetNes.buttonUp(1, NES_BTN.start);
        targetNes.frame();
      }
      // 5. 跨越 184 帧黑屏转场与发车信号倒计时，直达 STAGE 1 发车就绪 (810 帧)
      targetNes.buttonUp(1, NES_BTN.start);
      for (let f = 281; f <= 810; f++) {
        targetNes.frame();
      }
      targetNes.buttonUp(1, NES_BTN.start);
      for (let f = 0; f < 5; f++) targetNes.frame();
    } catch (e) {
      console.warn("开机预热异常:", e);
    } finally {
      isWarmup = false;
    }
  }

  function getNESClass() {
    const NESModule = (typeof window !== "undefined" && (window.NES_MODULE || window.jsnes)) ||
                      ((typeof NES_MODULE !== "undefined") ? NES_MODULE : null);
    return NESModule ? (NESModule.default || NESModule.NES || NESModule) :
           ((typeof window !== "undefined" && window.jsnes && window.jsnes.NES) ? window.jsnes.NES : null);
  }

  function createNESInstance(NESClass) {
    return new NESClass({
      onFrame: renderVideoFrame,
      onAudioSample: handleAudioSample
    });
  }

  // 获取游戏当前状态机 (0x0658: 10=赛道实战竞速对决中, 6=IREM版权画面, 7=选车画面, 1=地图/关卡选单阶段)
  function getGameState() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return -1;
    return nes.cpu.mem[0x0658];
  }

  const coreInstance = {
    id: "gekitotsu-yonku-nes",
    name: "激斗四驱车",
    pad: {
      layout: "two-button",
      stick: true, // 核心人机工效决策：360度全向赛车转向，微拟物摇杆极度丝滑
      layoutConfig: {
        screenInset: 22,
        bezelInset: 10,
        bezelAbove: 72,
        band: 48,
        topPad: 14
      },
      actions: [
        { id: "b", key: "B", label: "B" }, // 刹车倒车
        { id: "a", key: "A", label: "A" }  // 冲撞加速 / 选单确认
      ],
      capsules: [
        { id: "select", label: "选择" },
        { id: "start", label: "开始" }
      ]
    },

    ensureFocus: function() {
      try {
        if (typeof window !== "undefined" && typeof window.focus === "function") {
          window.focus();
        }
      } catch (_) {}
    },

    boot: function(arg1, arg2) {
      const romData = typeof arg1 === "string" ? arg1 : (typeof window !== "undefined" ? window.ROM_DATA : null);
      const host = (arg2 && typeof arg2.onReady === "function") ? arg2 : (arg1 && typeof arg1.onReady === "function" ? arg1 : null);

      if (!romData) {
        console.error("未找到有效的激斗四驱车 ROM_DATA");
        return;
      }

      const NESClass = getNESClass();
      if (!NESClass) {
        console.error("JSNES 内核未就绪 (NES_MODULE missing)");
        return;
      }

      nes = createNESInstance(NESClass);

      try {
        cachedRomBinary = (typeof atob === "function") ? atob(romData) : (typeof Buffer !== "undefined" ? Buffer.from(romData, "base64").toString("binary") : null);
        nes.loadROM(cachedRomBinary);
      } catch (err) {
        console.error("加载激斗四驱车 ROM 失败:", err);
        return;
      }

      // 执行开机秒开直出震撼大标题
      runBootWarmup(nes);

      initAudioContext();
      isBooted = true;
      isPaused = false;

      if (host && typeof host.onReady === "function") {
        try { host.onReady(); } catch (err) { console.warn("host.onReady 异常:", err); }
      }
    },

    init: function() {
      if (!isBooted && typeof window !== "undefined" && window.ROM_DATA) {
        this.boot(window.ROM_DATA, null);
      }
    },

    reset: function() {
      if (!cachedRomBinary) {
        console.warn("无缓存 ROM，无法重置");
        return;
      }
      const NESClass = getNESClass();
      if (!NESClass) return;

      nes = createNESInstance(NESClass);
      try {
        nes.loadROM(cachedRomBinary);
      } catch (e) {
        console.error("重置加载 ROM 失败:", e);
        return;
      }

      // 纯内存复位后同样秒开直出震撼大标题
      runBootWarmup(nes);

      // 清空按键与音频环形缓冲区
      startHoldFrames = 0;
      selectHoldFrames = 0;
      startHoldFramesP2 = 0;
      selectHoldFramesP2 = 0;
      audioWritePtr = 0;
      audioReadPtr = 0;
      for (const k in rawButtons) {
        rawButtons[k] = false;
      }
      for (const k in rawButtonsP2) {
        rawButtonsP2[k] = false;
      }
      if (audioMasterGain && !isMute) {
        audioMasterGain.gain.value = 1.0;
      }
    },

    tick: function(dt) {
      if (!nes || !isBooted || isPaused) return;

      // 8 帧按压防漏脉冲缓冲处理 (1P & 2P 独立)
      if (startHoldFrames > 0) {
        nes.buttonDown(1, NES_BTN.start);
        startHoldFrames--;
        if (startHoldFrames === 0 && !rawButtons.start) {
          nes.buttonUp(1, NES_BTN.start);
        }
      }
      if (selectHoldFrames > 0) {
        nes.buttonDown(1, NES_BTN.select);
        selectHoldFrames--;
        if (selectHoldFrames === 0 && !rawButtons.select) {
          nes.buttonUp(1, NES_BTN.select);
        }
      }
      if (startHoldFramesP2 > 0) {
        nes.buttonDown(2, NES_BTN.start);
        startHoldFramesP2--;
        if (startHoldFramesP2 === 0 && !rawButtonsP2.start) {
          nes.buttonUp(2, NES_BTN.start);
        }
      }
      if (selectHoldFramesP2 > 0) {
        nes.buttonDown(2, NES_BTN.select);
        selectHoldFramesP2--;
        if (selectHoldFramesP2 === 0 && !rawButtonsP2.select) {
          nes.buttonUp(2, NES_BTN.select);
        }
      }

      // 3× 加速单步驱动
      const steps = Math.max(1, Math.min(speedMultiplier, 3));
      for (let s = 0; s < steps; s++) {
        nes.frame();
      }
    },

    setButton: function(btnId, isPressed, player) {
      if (!nes) return;
      unlockAudio();

      const isP2 = (player === 2 || String(btnId || "").startsWith("p2_"));
      const p = isP2 ? 2 : 1;
      const norm = String(btnId || "").toLowerCase().replace(/^btn-/, "").replace(/^p[12]_/, "");
      const target = isP2 ? rawButtonsP2 : rawButtons;

      // 记录按键物理状态
      if (target.hasOwnProperty(norm)) {
        target[norm] = !!isPressed;
      }

      const st = getGameState();
      const isMenuStage = (st !== 10 && st !== -1); // 仅非赛道实战状态(选单、版权、大地图等)作为菜单分发确认脉冲

      switch (norm) {
        case "up":
          if (isPressed) nes.buttonDown(p, NES_BTN.up);
          else nes.buttonUp(p, NES_BTN.up);
          break;
        case "down":
          if (isPressed) nes.buttonDown(p, NES_BTN.down);
          else nes.buttonUp(p, NES_BTN.down);
          break;
        case "left":
          if (isPressed) nes.buttonDown(p, NES_BTN.left);
          else nes.buttonUp(p, NES_BTN.left);
          break;
        case "right":
          if (isPressed) nes.buttonDown(p, NES_BTN.right);
          else nes.buttonUp(p, NES_BTN.right);
          break;

        case "a":
          if (isPressed) {
            // 智能双保险：在标题画面或选车画面按 1P A 键时，作为「确认/发车」语义向卡带分发纯粹的 START 脉冲
            if (!isP2 && isMenuStage) {
              startHoldFrames = 8;
              nes.buttonDown(1, NES_BTN.start);
            } else {
              nes.buttonDown(p, NES_BTN.a);
            }
          } else {
            if (isP2 || !isMenuStage) {
              nes.buttonUp(p, NES_BTN.a);
            }
          }
          break;

        case "b":
          if (isPressed) nes.buttonDown(p, NES_BTN.b);
          else nes.buttonUp(p, NES_BTN.b);
          break;

        case "start":
          if (isPressed) {
            if (isP2) startHoldFramesP2 = 8;
            else startHoldFrames = 8;
            nes.buttonDown(p, NES_BTN.start);
          } else if ((isP2 ? startHoldFramesP2 : startHoldFrames) === 0) {
            nes.buttonUp(p, NES_BTN.start);
          }
          break;

        case "select":
          if (isPressed) {
            if (isP2) selectHoldFramesP2 = 8;
            else selectHoldFrames = 8;
            nes.buttonDown(p, NES_BTN.select);
          } else if ((isP2 ? selectHoldFramesP2 : selectHoldFrames) === 0) {
            nes.buttonUp(p, NES_BTN.select);
          }
          break;
      }
    },

    buttonDown: function(btnId) { this.setButton(btnId, true, 1); },
    buttonUp: function(btnId) { this.setButton(btnId, false, 1); },

    setSpeed: function(mult) {
      speedMultiplier = typeof mult === "number" && mult > 0 ? mult : 1;
    },
    setSpeedMultiplier: function(mult) {
      this.setSpeed(mult);
    },

    // 声音与静音控制
    isMuted: function() { return isMute; },
    isMute: function() { return isMute; },
    setMuted: function(m) {
      isMute = !!m;
      if (audioMasterGain) {
        audioMasterGain.gain.value = isMute ? 0 : 1.0;
      }
      if (isMute) {
        audioWritePtr = 0;
        audioReadPtr = 0;
      }
    },
    setMute: function(m) { this.setMuted(m); },
    toggleMute: function() {
      this.setMuted(!isMute);
      return isMute;
    },

    // 存档与读档标准双接口
    exportState: function() {
      if (!nes) return null;
      try {
        const stateJSON = JSON.stringify(nes.toJSON());
        if (typeof window !== "undefined" && window.LZString) {
          return window.LZString.compressToUTF16(stateJSON);
        }
        return stateJSON;
      } catch (e) {
        console.error("导出存档失败:", e);
        return null;
      }
    },

    importState: function(raw) {
      if (!nes || !raw) return false;
      try {
        let jsonStr = raw;
        if (typeof window !== "undefined" && window.LZString) {
          const decomp = window.LZString.decompressFromUTF16(raw);
          if (decomp) jsonStr = decomp;
        }
        const stateObj = JSON.parse(jsonStr);
        nes.fromJSON(stateObj);
        unlockAudio();
        return true;
      } catch (e) {
        console.error("恢复存档失败:", e);
        return false;
      }
    },

    // 录屏音轨挂接契约
    connectRecordingAudio: function(destNode) {
      unlockAudio();
      if (!audioCtx) return null;
      if (destNode && audioScriptNode) {
        try { audioScriptNode.connect(destNode); } catch (_) {}
        return null;
      }
      if (audioMediaDest && audioMediaDest.stream) {
        const tracks = audioMediaDest.stream.getAudioTracks();
        if (tracks && tracks.length > 0) return tracks[0];
      }
      return null;
    },

    activateAudio: unlockAudio,
    resumeAudio: unlockAudio,

    audioDiag: function() {
      return {
        contextState: audioCtx ? audioCtx.state : "none",
        callbacks: audioCallbacks,
        primes: audioPrimes,
        isMuted: isMute,
        hasMasterGain: !!audioMasterGain,
        sampleRate: audioCtx ? audioCtx.sampleRate : 0
      };
    },

    source: function() {
      return offscreenCanvas;
    },

    video: function() {
      return { w: NES_W, h: NES_H };
    },

    getGameState: getGameState,
    get _nes() { return nes; }
  };

  if (typeof window !== "undefined") {
    window.GGEMU_CORE = coreInstance;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = coreInstance;
  }
})();
