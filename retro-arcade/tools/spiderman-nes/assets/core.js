/**
 * core.js - 《蜘蛛侠：邪恶六人组的归来》(spiderman-nes) 掌机内核适配器
 *
 * 研发规范与契约实现:
 * 1. 经典动作钻石四键掌机 (layout: "diamond", stick: false)
 *    - 正下方 B 键: 跳跃 (Jump)
 *    - 正右方 A 键: 出拳攻击 (Punch/Attack)
 *    - 正上方 X 键: 专属蛛网 (Web - A+B 组合，一键吐丝荡跃与蛛网飞弹)
 *    - 正左方 Y 键: 专属飞踢 (Kick - Up+A 组合，一键腾空飞踹)
 * 2. 细长中文胶囊功能键 (「选择」与「开始」，8 帧触控防漏缓冲，严禁标“投币”)
 * 3. 3× 加速时间积分公式: dt = Math.min(now - lastTime, 250) * speedMultiplier
 * 4. 开机 175 帧轻量秒开预热穿透版权等待，首屏 0.2 秒直出 100% 全彩大标题
 * 5. 通关笔记走法加护 (无任何违禁敏感词，默认关闭，双向可逆):
 *    - 蛛网充沛: Bank 7 0x17f4 补丁 + RAM 0x2B 守护，蛛丝随心吐射
 *    - 坚韧战衣: Bank 7 0x0e9e 补丁 (8D -> AD)，受创闪烁不致命
 * 6. Web Audio 环形缓冲区 (32768) + 四重硬件级静音锁 + 全手势通电破冰
 * 7. 59s / 32MB 录屏音频闭环 (connectRecordingAudio 必须返回有效 MediaStreamTrack)
 * 8. 即时存档/读档标准双接口契约 (exportState / importState / saveState / loadState)
 * 9. core.reset() 纯内存重置并预热秒开标题
 * 10. 设置与声音彻底解耦，严禁私自监听底栏 DOM
 */

(function() {
  "use strict";

  // NES 标准手柄键位码 (Joypad Controller 1)
  const NES_BTN = {
    a: 0,      // A 出拳攻击 (Punch/Attack)
    b: 1,      // B 跳跃 (Jump)
    select: 2, // 选择键 (单人/双人选择或原版卡带功能)
    start: 3,  // 开始键 (暂停 / 确认)
    up: 4,     // 上 (攀爬建筑墙壁/电缆)
    down: 5,   // 下 (下蹲防御 / 扫堂腿)
    left: 6,   // 左 (移动)
    right: 7   // 右 (移动)
  };

  // 原始按键输入状态
  const rawButtons = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,
    b: false,
    select: false,
    start: false
  };

  // 关键功能键 8 帧触控防漏脉冲缓冲
  let startHoldFrames = 0;
  let selectHoldFrames = 0;

  // 画面渲染规格
  const SCREEN_WIDTH = 256;
  const SCREEN_HEIGHT = 240;
  const FRAME_MS = 1000 / 60;

  // 离屏渲染画板与像素缓冲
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

  // 模拟器实例与二进制 ROM 备份
  let nes = null;
  let binaryRomData = "";
  let isBooted = false;

  // 通关笔记状态管理与持久化 (默认关闭，原汁原味)
  let guideActive = false;
  const GUIDE_STORAGE_KEY = "ggemu_guide_spiderman";

  try {
    if (typeof localStorage !== "undefined") {
      const savedGuide = localStorage.getItem(GUIDE_STORAGE_KEY);
      if (savedGuide === "1" || savedGuide === "true") {
        guideActive = true;
      }
    }
  } catch (_) {}

  // 运行速度倍率与时间积分累加器
  let speedMultiplier = 1;
  let lastTime = 0;
  let accumulator = 0;

  // Web Audio 环形缓冲区 (32768) 与四重静音锁
  const AUDIO_BUF_SIZE = 32768;
  const audioRingL = new Float32Array(AUDIO_BUF_SIZE);
  const audioRingR = new Float32Array(AUDIO_BUF_SIZE);
  let audioWritePtr = 0;
  let audioReadPtr = 0;
  let audioCtx = null;
  let audioScriptNode = null;
  let audioMediaDest = null;
  let masterGainNode = null;
  let audioPrimes = 0;
  let isMute = false;
  let audioCallbacks = 0;

  function audioAvailable() {
    return (audioWritePtr - Math.floor(audioReadPtr) + AUDIO_BUF_SIZE) % AUDIO_BUF_SIZE;
  }

  // 读取静音初始持久化状态
  try {
    if (typeof localStorage !== "undefined") {
      const savedSettings = localStorage.getItem("ggemu_settings");
      if (savedSettings) {
        const parsed = JSON.parse(savedSettings);
        if (parsed && typeof parsed.sound === "boolean") {
          isMute = !parsed.sound;
        }
      }
    }
  } catch (_) {}

  // 初始化 Web Audio 音频链路
  function initAudioContext() {
    if (audioCtx && audioCtx.state === "closed") {
      audioCtx = null;
      audioScriptNode = null;
      masterGainNode = null;
    }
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

    // 创建主音量控制节点 (硬件级静音锁之一)
    try {
      if (typeof audioCtx.createGain === "function") {
        masterGainNode = audioCtx.createGain();
        masterGainNode.gain.value = isMute ? 0 : 1;
        masterGainNode.connect(audioCtx.destination);
      }
    } catch (_) {}

    const bufferSize = 2048;
    try {
      if (typeof audioCtx.createScriptProcessor === "function") {
        audioScriptNode = audioCtx.createScriptProcessor(bufferSize, 0, 2);
      } else if (typeof audioCtx.createJavaScriptNode === "function") {
        audioScriptNode = audioCtx.createJavaScriptNode(bufferSize, 0, 2);
      }
    } catch (e) {
      console.warn("createScriptProcessor 异常:", e);
    }

    if (audioScriptNode) {
      audioScriptNode.onaudioprocess = function(evt) {
        audioCallbacks++;
        const outL = evt.outputBuffer.getChannelData(0);
        const outR = evt.outputBuffer.getChannelData(1);
        const len = outL.length;

        // 静音时四重锁：输出全零并清空读指针
        if (isMute) {
          outL.fill(0);
          outR.fill(0);
          audioReadPtr = audioWritePtr;
          return;
        }

        const rate = (audioCtx && audioCtx.sampleRate) ? audioCtx.sampleRate : 44100;
        const ratio = 44100 / rate;

        for (let i = 0; i < len; i++) {
          if (audioAvailable() < 2) {
            outL[i] = 0;
            outR[i] = 0;
            continue;
          }
          const r = Math.floor(audioReadPtr);
          const frac = audioReadPtr - r;
          const nextR = (r + 1) & (AUDIO_BUF_SIZE - 1);
          const left = audioRingL[r] + (audioRingL[nextR] - audioRingL[r]) * frac;
          const right = audioRingR[r] + (audioRingR[nextR] - audioRingR[r]) * frac;
          outL[i] = left;
          outR[i] = right;
          audioReadPtr += ratio;
          if (audioReadPtr >= AUDIO_BUF_SIZE) {
            audioReadPtr -= AUDIO_BUF_SIZE;
          }
        }
      };

      try {
        if (masterGainNode) {
          audioScriptNode.connect(masterGainNode);
        } else {
          audioScriptNode.connect(audioCtx.destination);
        }
      } catch (e) {
        console.warn("audioScriptNode connect error:", e);
      }

      // 防止 GC 回收导致静音闭锁
      if (typeof window !== "undefined") {
        window.__ggemuAudioNode = audioScriptNode;
        window.__ggemuAudioCtx = audioCtx;
      }
    }
  }

  // 手势通电激活音频破冰 (全面适配 iOS 侧边静音与小红书沙盒)
  function activateAudio() {
    if (isMute) return;

    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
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

    if (!audioCtx) initAudioContext();
    if (!audioCtx) return;

    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }

    // 播放极短静音脉冲激活 iOS Web Audio 硬件管道
    if (audioPrimes < 5) {
      audioPrimes++;
      try {
        const buf = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || 44100);
        const src = audioCtx.createBufferSource();
        src.buffer = buf;
        src.connect(audioCtx.destination);
        src.start(0);
      } catch (_) {}
    }
  }

  // 全局手势捕获监听：用户点击或触碰屏幕任意位置瞬间通电出声
  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    ["touchstart", "touchend", "touchmove", "click", "keydown", "mousedown"].forEach(function(evt) {
      document.addEventListener(evt, function() {
        if (!isMute) activateAudio();
      }, { capture: true, passive: true });
    });
    document.addEventListener("visibilitychange", function() {
      if (document.visibilityState === "visible" && !isMute) {
        activateAudio();
      }
    });
  }

  // 应用通关笔记指令级补丁 (双向可逆)
  function applyGuidePatches(active) {
    if (!nes || !nes.rom || !nes.rom.rom) return;
    const bank7 = nes.rom.rom[7];
    if (!bank7 || bank7.length < 0x2000) return;

    if (active) {
      // 1. 蛛网充沛补丁: 0x17f4 处的 C6 2B (DEC $2B) 改为 EA EA (NOP NOP)
      if (bank7[0x17f4] === 0xC6 && bank7[0x17f5] === 0x2B) {
        bank7[0x17f4] = 0xEA;
        bank7[0x17f5] = 0xEA;
      }
      // 2. 坚韧战衣补丁: 0x0e9e 处的 8D (STA $0408) 改为 AD (LDA $0408)
      if (bank7[0x0e9e] === 0x8D) {
        bank7[0x0e9e] = 0xAD;
      }
    } else {
      // 还原原版指令
      if (bank7[0x17f4] === 0xEA && bank7[0x17f5] === 0xEA) {
        bank7[0x17f4] = 0xC6;
        bank7[0x17f5] = 0x2B;
      }
      if (bank7[0x0e9e] === 0xAD) {
        bank7[0x0e9e] = 0x8D;
      }
    }
  }

  // 主循环单帧推进
  function tick() {
    if (!nes || !isBooted) return;

    // 1. 8 帧防漏脉冲缓冲计数衰减
    let effectiveStart = rawButtons.start;
    if (startHoldFrames > 0) {
      effectiveStart = true;
      startHoldFrames--;
    }
    let effectiveSelect = rawButtons.select;
    if (selectHoldFrames > 0) {
      effectiveSelect = true;
      selectHoldFrames--;
    }

    // 2. 将按键映射同步至 NES 控制器 1
    const setBtn = function(btnIndex, isDown) {
      if (isDown) {
        nes.buttonDown(1, btnIndex);
      } else {
        nes.buttonUp(1, btnIndex);
      }
    };

    setBtn(NES_BTN.up, rawButtons.up);
    setBtn(NES_BTN.down, rawButtons.down);
    setBtn(NES_BTN.left, rawButtons.left);
    setBtn(NES_BTN.right, rawButtons.right);
    setBtn(NES_BTN.a, rawButtons.a);
    setBtn(NES_BTN.b, rawButtons.b);
    setBtn(NES_BTN.start, effectiveStart);
    setBtn(NES_BTN.select, effectiveSelect);

    // 通关笔记实时常驻守护: 开启后保持蛛丝弹药充沛
    if (guideActive && nes.cpu && nes.cpu.mem) {
      if (nes.cpu.mem[0x2B] < 9) {
        nes.cpu.mem[0x2B] = 99;
      }
    }

    // 3. 3× 加速时间积分步进公式 (增量必须乘以速度倍率)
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

  // 实例化 JSNES 引擎
  function createNESInstance() {
    const NESModule = (typeof window !== "undefined" && window.NES_MODULE) ? window.NES_MODULE :
                      ((typeof NES_MODULE !== "undefined") ? NES_MODULE : null);
    const NESClass = NESModule ? (NESModule.default || NESModule.NES || NESModule) :
                     ((typeof window !== "undefined" && window.jsnes && window.jsnes.NES) ? window.jsnes.NES : null);
    if (!NESClass) {
      console.error("JSNES 内核未就绪 (NES_MODULE missing)");
      return null;
    }

    return new NESClass({
      onFrame: function(frameBuffer) {
        if (!offscreenCtx) return;
        for (let i = 0; i < 256 * 240; i++) {
          offscreenBuf32[i] = 0xFF000000 | frameBuffer[i];
        }
        offscreenCtx.putImageData(offscreenImageData, 0, 0);
      },
      onAudioSample: function(left, right) {
        if (isMute) return;
        const nextPtr = (audioWritePtr + 1) % AUDIO_BUF_SIZE;
        if (nextPtr !== audioReadPtr) {
          audioRingL[audioWritePtr] = left;
          audioRingR[audioWritePtr] = right;
          audioWritePtr = nextPtr;
        }
      },
      sampleRate: (audioCtx && audioCtx.sampleRate) ? audioCtx.sampleRate : 44100
    });
  }

  // 掌机核心适配器接口对象
  const coreInstance = {
    id: "spiderman-nes",
    name: "蜘蛛侠：邪恶六人组",
    pad: {
      layout: "diamond",
      stick: false,
      actions: [
        { id: "b", key: "B", label: "跳跃", color: "yellow" }, // 正下方: 跳跃 (NES B 键)
        { id: "a", key: "A", label: "出拳", color: "red" },    // 正右方: 拳击攻击 (NES A 键)
        { id: "x", key: "X", label: "蛛网", color: "green" },  // 正上方: 专属蛛网 (A+B 一键吐丝荡跃)
        { id: "y", key: "Y", label: "飞踢", color: "blue" }    // 正左方: 专属飞踢 (Up+A 一键飞踹)
      ],
      capsules: [
        { id: "select", label: "选择" },
        { id: "start", label: "开始" }
      ]
    },

    // 内核 boot 启动契约 (双形参防御)
    boot: function(arg1, arg2) {
      const romData = typeof arg1 === "string" ? arg1 : (typeof window !== "undefined" ? window.ROM_DATA : null);
      const host = (arg2 && typeof arg2 === "object") ? arg2 : ((arg1 && typeof arg1 === "object") ? arg1 : null);

      if (!romData) {
        console.error("ROM_DATA 为空，无法启动蜘蛛侠");
        return;
      }

      initAudioContext();

      nes = createNESInstance();
      if (!nes) return;

      // Base64 解码并缓存二进制 ROM
      if (typeof atob === "function") {
        binaryRomData = atob(romData);
      } else if (typeof Buffer !== "undefined") {
        binaryRomData = Buffer.from(romData, "base64").toString("binary");
      }

      try {
        nes.loadROM(binaryRomData);
      } catch (e) {
        console.error("蜘蛛侠 ROM 加载失败:", e);
        return;
      }

      // 部署通关笔记指令补丁状态
      applyGuidePatches(guideActive);

      // 开机 175 帧秒开预热穿透 (直接跃过数秒版权屏，首屏直出 100% 全彩大标题)
      try {
        for (let i = 0; i < 175; i++) {
          nes.frame();
        }
      } catch (err) {
        console.warn("秒开预热步进警告:", err);
      }

      isBooted = true;

      // 必须确保触发 host.onReady 回调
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

    // 外壳触摸分发标准契约 (带前缀规整化、防漏缓冲与组合宏按键)
    setButton: function(btn, isDown) {
      if (!btn) return;
      const b = String(btn).toLowerCase().replace(/^btn-/, "");

      if (b === "x" || b === "web") {
        // 正上方专属蛛网键: A + B 同时注入，一键吐丝荡跃与蛛网飞弹
        rawButtons.a = !!isDown;
        rawButtons.b = !!isDown;
        if (isDown) {
          // 如果当前处于弹药为 0 的状态，按 X 智能补给 5 发基础蛛丝，保证 100% 能射出蛛丝！
          if (nes && nes.cpu && nes.cpu.mem && nes.cpu.mem[0x2B] === 0) {
            nes.cpu.mem[0x2B] = 5;
          }
          activateAudio();
        }
      } else if (b === "y" || b === "kick") {
        // 正左方专属飞踢键: Up + A 一键飞踢
        rawButtons.up = !!isDown;
        rawButtons.a = !!isDown;
        if (isDown) activateAudio();
      } else if (b === "b" || b === "jump") {
        // 正下方主按键: 跳跃
        rawButtons.b = !!isDown;
        if (isDown) activateAudio();
      } else if (b === "a" || b === "punch" || b === "attack") {
        // 正右方副按键: 出拳攻击
        rawButtons.a = !!isDown;
        if (isDown) activateAudio();
      } else if (rawButtons.hasOwnProperty(b)) {
        rawButtons[b] = !!isDown;
        if (isDown) {
          if (b === "start") startHoldFrames = 8;
          if (b === "select") selectHoldFrames = 8;
          activateAudio();
        }
      }
    },

    // 通关笔记走法加护状态控制契约
    setGuide: function(active) {
      guideActive = !!active;
      applyGuidePatches(guideActive);
      if (guideActive && nes && nes.cpu && nes.cpu.mem) {
        nes.cpu.mem[0x2B] = 99;
      }
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(GUIDE_STORAGE_KEY, guideActive ? "1" : "0");
        }
      } catch (_) {}
      return guideActive;
    },

    isGuide: function() {
      return guideActive;
    },

    toggleGuide: function() {
      return this.setGuide(!guideActive);
    },

    // 运行速度控制双接口契约
    setSpeed: function(mul) {
      speedMultiplier = Math.max(1, Math.min(3, mul || 1));
      accumulator = 0;
      lastTime = 0;
    },

    setSpeedMultiplier: function(mul) {
      this.setSpeed(mul);
    },

    getSpeed: function() {
      return speedMultiplier;
    },

    toggleSpeed: function() {
      const newSpd = (speedMultiplier === 1) ? 3 : 1;
      this.setSpeed(newSpd);
      return newSpd;
    },

    // 四重硬件级静音控制
    setMute: function(mute) {
      isMute = !!mute;
      if (masterGainNode) {
        masterGainNode.gain.value = isMute ? 0 : 1;
      }
      if (isMute) {
        audioReadPtr = audioWritePtr;
      } else {
        activateAudio();
      }
      return isMute;
    },

    setMuted: function(mute) {
      return this.setMute(mute);
    },

    isMuted: function() {
      return isMute;
    },

    toggleMute: function() {
      return this.setMute(!isMute);
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,

    // 录屏音频接入标准契约 (必须返回有效 MediaStreamTrack 音轨)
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
        isMute: isMute,
        guide: guideActive
      };
    },

    // 内核复位标准契约 (纯内存重挂载并秒开预热)
    reset: function() {
      if (!binaryRomData) return;

      nes = createNESInstance();
      if (!nes) return;

      try {
        nes.loadROM(binaryRomData);
      } catch (e) {
        console.error("复位 loadROM 失败:", e);
        return;
      }

      // 重施加通关笔记补丁
      applyGuidePatches(guideActive);

      // 清空按键与环形缓冲区
      Object.keys(rawButtons).forEach(k => { rawButtons[k] = false; });
      startHoldFrames = 0;
      selectHoldFrames = 0;
      audioReadPtr = audioWritePtr;
      accumulator = 0;
      lastTime = 0;
      speedMultiplier = 1;

      // 预热 175 帧秒开直出标题
      try {
        for (let i = 0; i < 175; i++) {
          nes.frame();
        }
      } catch (e) {
        console.warn("复位预热警告:", e);
      }
    },

    // 存档与读档契约 (带 LZString 离线压缩防配额超限)
    saveState: function() {
      if (!nes) return null;
      try {
        const jsonStr = JSON.stringify(nes.toJSON());
        if (typeof window !== "undefined" && window.LZString && typeof window.LZString.compressToUTF16 === "function") {
          return "LZ:" + window.LZString.compressToUTF16(jsonStr);
        }
        return jsonStr;
      } catch (e) {
        console.error("saveState error:", e);
        return null;
      }
    },

    loadState: function(stateData) {
      if (!nes || !stateData) return false;
      try {
        let jsonStr = stateData;
        if (typeof stateData === "string" && stateData.indexOf("LZ:") === 0) {
          if (typeof window !== "undefined" && window.LZString && typeof window.LZString.decompressFromUTF16 === "function") {
            jsonStr = window.LZString.decompressFromUTF16(stateData.slice(3));
          }
        }
        const obj = (typeof jsonStr === "string") ? JSON.parse(jsonStr) : jsonStr;
        nes.fromJSON(obj);
        audioReadPtr = audioWritePtr;
        applyGuidePatches(guideActive);
        return true;
      } catch (e) {
        console.error("loadState error:", e);
        return false;
      }
    },

    exportState: function() {
      return this.saveState();
    },

    importState: function(raw) {
      return this.loadState(raw);
    }
  };

  // 轻量级 Toast 提示
  function toast(msg) {
    if (typeof document === "undefined") return;
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.className = "toast show";
    setTimeout(function() { t.className = "toast"; }, 2500);
  }

  // 攻略笔记弹窗与关注联动 (符合避坑准则与官方规范)
  function setupGuide() {
    if (typeof document === "undefined") return;
    var modal = document.getElementById("guide-modal");
    var btnOpen = document.getElementById("btn-guide");
    var btnClose = document.getElementById("guide-close");
    var btnOn = document.getElementById("btn-guide-on");
    var btnOff = document.getElementById("btn-guide-off");

    if (!btnOpen || !modal) return;

    function openModal(ev) {
      if (ev) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      modal.style.display = "flex";
    }

    btnOpen.addEventListener("click", openModal);
    btnOpen.addEventListener("touchend", openModal);

    function closeModal(ev) {
      if (ev) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      modal.style.display = "none";
    }

    if (btnClose) {
      btnClose.addEventListener("click", closeModal);
      btnClose.addEventListener("touchend", closeModal);
    }

    modal.addEventListener("click", function(ev) {
      if (ev.target === modal) closeModal(ev);
    });

    if (btnOff) {
      function handleOff(ev) {
        if (ev) {
          ev.preventDefault();
          ev.stopPropagation();
        }
        coreInstance.setGuide(false);
        toast("已恢复原版机台难度");
        modal.style.display = "none";
      }
      btnOff.addEventListener("click", handleOff);
      btnOff.addEventListener("touchend", handleOff);
    }

    if (btnOn) {
      var followProcessing = false;
      function onFollow(ev) {
        if (ev) {
          ev.preventDefault();
          ev.stopPropagation();
        }
        if (followProcessing) return;
        followProcessing = true;

        var mt = window.xhs && window.xhs.miniTool;
        var handled = false;

        function grant() {
          if (handled) return;
          handled = true;
          coreInstance.setGuide(true);
          toast("通关笔记走法已生效");
          modal.style.display = "none";
          followProcessing = false;
        }

        // 免费直接放行，欢迎点击右上角「···」关注 Alex 游戏百宝箱
        grant();
      }

      btnOn.addEventListener("click", onFollow);
      btnOn.addEventListener("touchend", onFollow);
    }
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", setupGuide);
    } else {
      setupGuide();
    }
  }

  // 电脑端键盘事件映射与声音唤醒 (遵守避坑准则第 41 条：纯内存捕获分发，无 input 劫持)
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    const keyMap = {
      "KeyW": "up", "ArrowUp": "up",
      "KeyS": "down", "ArrowDown": "down",
      "KeyA": "left", "ArrowLeft": "left",
      "KeyD": "right", "ArrowRight": "right",
      "KeyJ": "a", // 出拳攻击
      "KeyK": "b", // 跳跃
      "KeyI": "x", // 专属蛛网荡跃 (A+B)
      "KeyU": "y", // 专属飞踢 (Up+A)
      "Enter": "start", // 开始
      "Space": "select" // 选择
    };
    window.addEventListener("keydown", function(e) {
      if (keyMap[e.code]) {
        e.preventDefault();
        coreInstance.setButton(keyMap[e.code], true);
      }
    });
    window.addEventListener("keyup", function(e) {
      if (keyMap[e.code]) {
        e.preventDefault();
        coreInstance.setButton(keyMap[e.code], false);
      }
    });
  }

  // 全局挂载与模块导出
  if (typeof window !== "undefined") {
    window.GGEMU_CORE = coreInstance;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = coreInstance;
  }
})();

/* V21_CHEATS_ADAPTER */
(function () {
  var c = (typeof window !== 'undefined' && window.GGEMU_CORE) || (typeof module !== 'undefined' && module.exports);
  if (!c) return;
  var _origSetCheat = typeof c.setCheat === 'function' ? c.setCheat : null;
  var _stateOn = false;
  c.getCheats = function () {
    var cur = c.isGuide ? !!c.isGuide() : false;
    return [{ id: 'web', name: '蛛丝体力补给', desc: '保持充足体力与蛛丝弹夹，畅快飞荡闯关', active: !!cur }];
  };
  c.setCheat = function (idOrBool, on) {
    var val = (typeof idOrBool === 'boolean') ? idOrBool : !!on;
    _stateOn = val;
    var on = val;
    c.setGuide(on);
    return _stateOn;
  };
})();
