// 超级魂斗罗 (Super C NES) 核心适配器 (GGEMU_CORE for JSNES)
// 两键掌机，通关笔记增援储备与散弹装备（双向可逆无痕切换），纯内存秒复位，59s 立体声录屏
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
  let cachedBinaryRom = null;
  let isBooted = false;
  let isPaused = false;
  let isMute = false;
  let speedMultiplier = 1;
  let turboTick = 0;

  // 通关笔记进阶走法状态配置 (默认全部关闭，保持原汁原味原版难度)
  let guideUnlocked = false;
  const guideOptions = {
    lives: false,   // 增援储备 (30命持续守护 + DEC指令NOP扣命免疫)
    spread: false   // 散弹装备 (锁定S散弹枪 + 阵亡武器保留)
  };

  try {
    if (typeof localStorage !== "undefined") {
      guideUnlocked = localStorage.getItem("super_contra_guide_unlocked") === "true";
    }
  } catch (_) {}

  // START / SELECT 8 帧按压防漏缓冲
  let startHoldFrames = 0;
  let selectHoldFrames = 0;

  // 虚拟按键状态跟踪 (两键模式，A 跳跃，B 开火射击)
  const rawButtons = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,     // A 跳跃
    b: false,     // B 射击
    tb: false,    // Turbo B 连发射击
    ta: false,    // Turbo A 连发跳跃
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

  // NES Controller 映射表
  // 0: A, 1: B, 2: Select, 3: Start, 4: Up, 5: Down, 6: Left, 7: Right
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

  // Web Audio 状态与录屏流
  let audioCtx = null;
  let audioScriptNode = null;
  let recDestNode = null;
  let audioCallbacks = 0;
  let audioPrimes = 0;
  const AUDIO_BUF_SIZE = 8192;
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
      if (audioCtx.createScriptProcessor) {
        audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
      } else if (audioCtx.createJavaScriptNode) {
        audioScriptNode = audioCtx.createJavaScriptNode(2048, 0, 2);
      }
      if (audioScriptNode) {
        audioScriptNode.onaudioprocess = onAudioProcess;
        audioScriptNode.connect(audioCtx.destination);
      }
    } catch (e) {
      console.warn("initAudioContext failed:", e);
    }
  }

  function activateAudio() {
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

    initAudioContext();

    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(function() {});
    }

    // 播放 1 个采样的静音 BufferSource，强制激活移动端底层硬件通电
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

  function handleAudioSample(left, right) {
    if (isMute) return;
    const nextPtr = (audioWritePtr + 1) % AUDIO_BUF_SIZE;
    if (nextPtr === audioReadPtr) return; // 缓冲区已满
    audioRingL[audioWritePtr] = left;
    audioRingR[audioWritePtr] = right;
    audioWritePtr = nextPtr;
  }

  function renderVideoFrame(buffer) {
    if (!pixelBuf) return;
    for (let i = 0; i < NES_W * NES_H; i++) {
      pixelBuf[i] = 0xFF000000 | buffer[i];
    }
    if (offscreenCtx && imgData) {
      offscreenCtx.putImageData(imgData, 0, 0);
    }
  }

  // 双向可逆通关笔记指令补丁与内存维护
  function applyGuideOption(key, enabled) {
    guideOptions[key] = !!enabled;
    if (!nes) return;

    if (key === "lives") {
      // 1. 增援储备：0x584 原为 D6 53 (DEC $53,X)，打入 NOP NOP (0xEA) 实现扣命免疫
      if (nes.rom && nes.rom.rom && nes.rom.rom[0]) {
        if (guideOptions.lives) {
          nes.rom.rom[0][0x584] = 0xEA;
          nes.rom.rom[0][0x585] = 0xEA;
        } else {
          nes.rom.rom[0][0x584] = 0xD6;
          nes.rom.rom[0][0x585] = 0x53;
        }
      }
      // 2. RAM 级同步：开启时设置 30 命；关闭时若命数超过 3 则恢复为 2
      if (nes.cpu && nes.cpu.mem) {
        if (guideOptions.lives) {
          nes.cpu.mem[0x0053] = 30;
          nes.cpu.mem[0x0054] = 30;
        } else {
          if (nes.cpu.mem[0x0053] > 3) nes.cpu.mem[0x0053] = 2;
          if (nes.cpu.mem[0x0054] > 3) nes.cpu.mem[0x0054] = 2;
        }
      }
    } else if (key === "spread") {
      // 1. 散弹装备：0x662 原为 95 B8 (STA $B8,X 死亡清空武器)，打入 24 B8 (BIT $B8) 死后保留武器
      if (nes.rom && nes.rom.rom && nes.rom.rom[0]) {
        if (guideOptions.spread) {
          nes.rom.rom[0][0x662] = 0x24;
        } else {
          nes.rom.rom[0][0x662] = 0x95;
        }
      }
      // 2. RAM 级同步：开启时锁定为经典 S 散弹枪 (0x02)；关闭时恢复为初始普通武器 (0x00)
      if (nes.cpu && nes.cpu.mem) {
        if (guideOptions.spread) {
          nes.cpu.mem[0x00b8] = 2;
          nes.cpu.mem[0x00b9] = 2;
        } else {
          nes.cpu.mem[0x00b8] = 0;
          nes.cpu.mem[0x00b9] = 0;
        }
      }
    }
  }

  function applyAllGuideOptions() {
    applyGuideOption("lives", guideOptions.lives);
    applyGuideOption("spread", guideOptions.spread);
  }

  let lastTime = 0;
  let accumulator = 0;

  // 主循环调度
  function tick() {
    if (!isBooted || !nes || isPaused) return;

    // 1. 连发按键周期计数 (Turbo A / Turbo B 保持 30Hz 稳定连发)
    turboTick = (turboTick + 1) % 4;
    const isTurboActive = turboTick < 2;

    const btnBActive = rawButtons.b || (rawButtons.tb && isTurboActive);
    const btnAActive = rawButtons.a || (rawButtons.ta && isTurboActive);

    // 2. 8 帧按键防漏缓冲 (1P & 2P)
    if (startHoldFrames > 0) startHoldFrames--;
    if (selectHoldFrames > 0) selectHoldFrames--;
    if (startHoldFramesP2 > 0) startHoldFramesP2--;
    if (selectHoldFramesP2 > 0) selectHoldFramesP2--;

    const effectiveStart = rawButtons.start || rawButtonsP2.start || (startHoldFrames > 0) || (startHoldFramesP2 > 0);
    const effectiveSelect = rawButtons.select || rawButtonsP2.select || (selectHoldFrames > 0) || (selectHoldFramesP2 > 0);
    const effectiveStartP2 = rawButtonsP2.start || (startHoldFramesP2 > 0);
    const effectiveSelectP2 = rawButtonsP2.select || (selectHoldFramesP2 > 0);

    // 3. 将物理按键状态写入 NES 控制器 (1P & 2P 双手柄独立)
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

    // 1P 控制器同步
    setBtn(NES_BTN.up, rawButtons.up);
    setBtn(NES_BTN.down, rawButtons.down);
    setBtn(NES_BTN.left, rawButtons.left);
    setBtn(NES_BTN.right, rawButtons.right);
    setBtn(NES_BTN.b, btnBActive);
    setBtn(NES_BTN.a, btnAActive);
    setBtn(NES_BTN.start, effectiveStart);
    setBtn(NES_BTN.select, effectiveSelect);

    // 2P 控制器同步
    const btnBActiveP2 = rawButtonsP2.b || ((rawButtonsP2.tb || rawButtonsP2.x) && isTurboActive);
    const btnAActiveP2 = rawButtonsP2.a || ((rawButtonsP2.ta || rawButtonsP2.y) && isTurboActive);
    setBtn2(NES_BTN.up, rawButtonsP2.up);
    setBtn2(NES_BTN.down, rawButtonsP2.down);
    setBtn2(NES_BTN.left, rawButtonsP2.left);
    setBtn2(NES_BTN.right, rawButtonsP2.right);
    setBtn2(NES_BTN.b, btnBActiveP2);
    setBtn2(NES_BTN.a, btnAActiveP2);
    setBtn2(NES_BTN.start, effectiveStartP2);
    setBtn2(NES_BTN.select, effectiveSelectP2);

    // 4. 双向可逆通关笔记守护
    if (nes && nes.cpu && nes.cpu.mem) {
      const mem = nes.cpu.mem;
      if (guideOptions.lives) {
        if (mem[0x0053] >= 0 && mem[0x0053] < 10) {
          mem[0x0053] = 30;
        }
        if (mem[0x0054] >= 0 && mem[0x0054] < 10) {
          mem[0x0054] = 30;
        }
      }
      if (guideOptions.spread) {
        if (mem[0x00b8] !== 2) {
          mem[0x00b8] = 2;
        }
        if (mem[0x00b9] !== 2) {
          mem[0x00b9] = 2;
        }
      }
    }

    // 5. 3× 加速时间积分步进 (增量严格乘以倍率)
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
    id: "super-contra-nes",
    name: "超级魂斗罗",
    pad: {
      layout: "two-button",
      stick: false,
      actions: [
        { id: "b", key: "B", label: "开火" },
        { id: "a", key: "A", label: "跳跃" }
      ],
      capsules: [
        { id: "select", label: "选择" },
        { id: "start", label: "开始" }
      ],
      layoutConfig: {
        screenInset: 22,
        bezelInset: 10,
        topPad: 14,
        band: 48
      }
    },

    boot: function(arg1, arg2) {
      const romData = typeof arg1 === "string" ? arg1 : (typeof window !== "undefined" ? window.ROM_DATA : null);
      const host = (arg2 && typeof arg2 === "object") ? arg2 : ((arg1 && typeof arg1 === "object") ? arg1 : null);

      if (!romData) {
        console.error("ROM_DATA 为空，无法启动超级魂斗罗");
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

      nes = new NESClass({
        onFrame: renderVideoFrame,
        onAudioSample: handleAudioSample
      });

      try {
        cachedBinaryRom = (typeof atob === "function") ? atob(romData) : Buffer.from(romData, "base64").toString("binary");
        nes.loadROM(cachedBinaryRom);
      } catch (err) {
        console.error("ROM 加载失败:", err);
        return;
      }

      isBooted = true;
      applyAllGuideOptions();

      // 预热直接穿透开机 8 秒版权等待，首屏瞬间就绪呈现超级魂斗罗经典全彩标题画面
      try {
        for (let f = 0; f < 25; f++) {
          if (f >= 5 && f <= 15) {
            nes.buttonDown(1, NES_BTN.start);
          } else {
            nes.buttonUp(1, NES_BTN.start);
          }
          nes.frame();
        }
        nes.buttonUp(1, NES_BTN.start);
      } catch (e) {
        console.warn("Pre-render frame warn:", e);
      }

      lastTime = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
      accumulator = 0;

      if (host && typeof host.onReady === "function") {
        host.onReady();
      }

      bindGuideModal();
    },

    // 纯内存安全复位契约
    reset: function() {
      if (!cachedBinaryRom) return false;
      const NESModule = (typeof window !== "undefined" && window.NES_MODULE) ? window.NES_MODULE :
                        ((typeof NES_MODULE !== "undefined") ? NES_MODULE : null);
      const NESClass = NESModule ? (NESModule.default || NESModule.NES || NESModule) :
                       ((typeof window !== "undefined" && window.jsnes && window.jsnes.NES) ? window.jsnes.NES : null);
      if (!NESClass) return false;

      nes = new NESClass({
        onFrame: renderVideoFrame,
        onAudioSample: handleAudioSample
      });

      try {
        nes.loadROM(cachedBinaryRom);
      } catch (err) {
        console.error("复位重载 ROM 失败:", err);
        return false;
      }

      applyAllGuideOptions();

      // 秒开穿透
      try {
        for (let f = 0; f < 25; f++) {
          if (f >= 5 && f <= 15) {
            nes.buttonDown(1, NES_BTN.start);
          } else {
            nes.buttonUp(1, NES_BTN.start);
          }
          nes.frame();
        }
        nes.buttonUp(1, NES_BTN.start);
      } catch (_) {}

      // 重置按键状态
      Object.keys(rawButtons).forEach(k => { rawButtons[k] = false; });
      Object.keys(rawButtonsP2).forEach(k => { rawButtonsP2[k] = false; });
      startHoldFrames = 0;
      selectHoldFrames = 0;
      startHoldFramesP2 = 0;
      selectHoldFramesP2 = 0;
      lastTime = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
      accumulator = 0;
      return true;
    },

    tick: tick,

    video: function() {
      return { w: NES_W, h: NES_H };
    },

    source: function() {
      return offscreenCanvas;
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
      else if (b === "ta" || b === "y") target.ta = !!pressed;
      else if (b === "tb" || b === "x") target.tb = !!pressed;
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

    setSpeed: function(mul) {
      speedMultiplier = Math.max(1, Math.min(10, mul || 1));
    },

    setSpeedMultiplier: function(mul) {
      speedMultiplier = Math.max(1, Math.min(10, mul || 1));
    },

    setMuted: function(mute) {
      isMute = !!mute;
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem("super_contra_mute", String(isMute));
        }
      } catch (_) {}
    },

    isMuted: function() {
      return isMute;
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,

    connectRecordingAudio: function(destNode) {
      activateAudio();
      if (!audioCtx) return null;
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(function() {});
      }
      if (!audioScriptNode) {
        try {
          audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
          audioScriptNode.onaudioprocess = onAudioProcess;
          audioScriptNode.connect(audioCtx.destination);
          audioReadPtr = audioWritePtr;
        } catch (e) {
          console.warn("createScriptProcessor fail:", e);
        }
      }
      if (destNode) {
        recDestNode = destNode;
        if (audioScriptNode) {
          try { audioScriptNode.connect(destNode); } catch (_) {}
        }
        return null;
      }
      if (!audioScriptNode || typeof audioCtx.createMediaStreamDestination !== "function") {
        return null;
      }
      try {
        const dest = audioCtx.createMediaStreamDestination();
        audioScriptNode.connect(dest);
        const tracks = dest.stream.getAudioTracks();
        return tracks && tracks.length ? tracks[0] : null;
      } catch (err) {
        console.error("接入录制音轨失败:", err);
        return null;
      }
    },

    audioDiag: function() {
      return {
        ok: audioCallbacks > 0 && !!audioCtx && audioCtx.state === "running",
        contextState: audioCtx ? audioCtx.state : "none",
        sampleRate: audioCtx ? audioCtx.sampleRate : 0,
        callbacks: audioCallbacks,
        nodeAttached: !!audioScriptNode,
        primes: audioPrimes
      };
    },

    // 攻略接口导出
    getGuideOptions: function() {
      return { ...guideOptions };
    },

    setGuideOption: function(key, enabled) {
      applyGuideOption(key, enabled);
      return guideOptions[key];
    },

    getCheats: function() {
      return [
        { id: "spread", name: "散弹枪 S 弹", desc: "开局持经典扇形散弹枪，火力覆盖全屏", active: !!guideOptions.spread },
        { id: "lives", name: "红隼小队援军", desc: "保留充足替补队员，可随时关回原版难度", active: !!guideOptions.lives }
      ];
    },

    setCheat: function(id, on) {
      if (id === "lives" || id === "spread") {
        applyGuideOption(id, !!on);
      }
    },

    exportState: function() {
      if (!nes) throw new Error("游戏尚未就绪");
      const stateObj = nes.toJSON();
      stateObj.__guideOptions = { ...guideOptions };
      const json = JSON.stringify(stateObj);
      if (typeof window !== "undefined" && window.LZString && window.LZString.compressToUTF16) {
        return window.LZString.compressToUTF16(json);
      }
      return json;
    },

    importState: function(compressed) {
      if (!nes || !compressed) return false;
      try {
        let jsonStr = compressed;
        if (typeof window !== "undefined" && window.LZString && window.LZString.decompressFromUTF16) {
          const decomp = window.LZString.decompressFromUTF16(compressed);
          if (decomp) jsonStr = decomp;
        }
        const stateObj = JSON.parse(jsonStr);
        nes.fromJSON(stateObj);
        if (stateObj.__guideOptions) {
          applyGuideOption("lives", stateObj.__guideOptions.lives);
          applyGuideOption("spread", stateObj.__guideOptions.spread);
        }
        return true;
      } catch (e) {
        console.error("即时读档失败:", e);
        return false;
      }
    }
  };

  // 通关笔记弹窗交互逻辑绑定
  function bindGuideModal() {
    if (typeof document === "undefined") return;
    const modal = document.getElementById("guide-modal");
    const openBtn = document.getElementById("btn-guide");
    const closeBtn = document.getElementById("guide-close");
    const followBtn = document.getElementById("btn-guide-follow");
    const descText = document.getElementById("author-desc-text");
    const livesRow = document.getElementById("toggle-lives");
    const spreadRow = document.getElementById("toggle-spread");
    const resetBtn = document.getElementById("btn-guide-reset");
    const toastElem = document.getElementById("toast");

    let toastTimer = null;
    function toast(msg) {
      if (!toastElem) return;
      toastElem.textContent = msg;
      toastElem.className = "toast show";
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastElem.className = "toast";
      }, 2000);
    }

    if (!modal) return;

    function updateGuideUI() {
      if (guideUnlocked) {
        if (followBtn) {
          followBtn.textContent = "已解锁进阶走法（可自由勾选）";
          followBtn.className = "btn-follow unlocked";
        }
        if (descText) {
          descText.textContent = "已关注作者。勾选下方走法即可自由生效，随时可回到原版。";
        }
      } else {
        if (followBtn) {
          followBtn.textContent = "关注作者 获取进阶笔记走法";
          followBtn.className = "btn-follow";
        }
        if (descText) {
          descText.textContent = "先按原版玩。想体验进阶走法，关注作者后即可随心勾选。";
        }
      }

      if (livesRow) {
        if (guideOptions.lives) livesRow.classList.add("active");
        else livesRow.classList.remove("active");
      }
      if (spreadRow) {
        if (guideOptions.spread) spreadRow.classList.add("active");
        else spreadRow.classList.remove("active");
      }
    }

    let lastTouchTime = 0;
    function bindTap(elem, handler) {
      if (!elem || typeof elem.addEventListener !== "function") return;
      elem.addEventListener("touchend", function (ev) {
        lastTouchTime = Date.now();
        if (ev.cancelable) ev.preventDefault();
        ev.stopPropagation();
        handler(ev);
      }, { passive: false });

      elem.addEventListener("click", function (ev) {
        if (Date.now() - lastTouchTime < 600) {
          if (ev.cancelable) ev.preventDefault();
          ev.stopPropagation();
          return;
        }
        handler(ev);
      });
    }

    function openModal(ev) {
      if (ev && ev.cancelable) ev.preventDefault();
      updateGuideUI();
      modal.style.display = "flex";
    }

    if (openBtn) {
      bindTap(openBtn, openModal);
    }

    function closeModal(ev) {
      if (ev && ev.cancelable) ev.preventDefault();
      modal.style.display = "none";
    }

    if (closeBtn) {
      bindTap(closeBtn, closeModal);
    }

    if (modal && typeof modal.addEventListener === "function") {
      modal.addEventListener("click", function (ev) {
        if (ev.target === modal) {
          if (ev.cancelable) ev.preventDefault();
          modal.style.display = "none";
        }
      });
    }

    let followBusy = false;
    function requestUnlock(onSuccess) {
      if (guideUnlocked) {
        if (typeof onSuccess === "function") onSuccess();
        return;
      }

      if (followBusy) return;
      followBusy = true;

      const mt = window.xhs && window.xhs.miniTool;
      let handled = false;

      function grant() {
        if (handled) return;
        handled = true;
        followBusy = false;
        guideUnlocked = true;
        try {
          localStorage.setItem("super_contra_guide_unlocked", "true");
        } catch (_) {}
        updateGuideUI();
        toast("已成功解锁进阶走法，可自由勾选");
        if (typeof onSuccess === "function") onSuccess();
      }

      function deny() {
        if (handled) return;
        handled = true;
        followBusy = false;
        toast("欢迎点击右上角「···」关注 Alex 游戏百宝箱");
      }

      grant();
    }

    if (followBtn) {
      bindTap(followBtn, function (ev) {
        if (guideUnlocked) {
          toast("已关注作者，进阶走法已处于就绪状态");
          return;
        }
        requestUnlock();
      });
    }

    if (livesRow) {
      bindTap(livesRow, function (ev) {
        if (!guideUnlocked) {
          requestUnlock(function () {
            applyGuideOption("lives", true);
            updateGuideUI();
            toast("增援储备已开启");
          });
          return;
        }
        const next = !guideOptions.lives;
        applyGuideOption("lives", next);
        updateGuideUI();
        toast(next ? "增援储备已开启" : "增援储备已取消");
      });
    }

    if (spreadRow) {
      bindTap(spreadRow, function (ev) {
        if (!guideUnlocked) {
          requestUnlock(function () {
            applyGuideOption("spread", true);
            updateGuideUI();
            toast("散弹装备已开启");
          });
          return;
        }
        const next = !guideOptions.spread;
        applyGuideOption("spread", next);
        updateGuideUI();
        toast(next ? "散弹装备已开启" : "散弹装备已取消");
      });
    }

    if (resetBtn) {
      bindTap(resetBtn, function (ev) {
        applyGuideOption("lives", false);
        applyGuideOption("spread", false);
        updateGuideUI();
        toast("已全部恢复原版设定");
      });
    }
  }

  if (typeof window !== "undefined") {
    window.GGEMU_CORE = coreInstance;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = coreInstance;
  }
})();
