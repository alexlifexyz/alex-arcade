// 加纳战机 (Gun-Nac USA NES) 核心适配器 (GGEMU_CORE for JSNES)
// 1. 标准两键大药丸掌机 (B 主炮连射、A 高能炸弹大招，纯大写字母 B/A)
// 2. 新一代拟物掌机 v2.1 标准契约 (reset + setMute/isMuted + 可逆通关攻略)
// 3. 59s 立体声录屏分流与四重硬件静音锁
// 4. 严禁内核私自监听底栏 DOM，严禁在 B/A 动作键注入 START 脉冲避免暂停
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
    try {
      offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false, colorSpace: "srgb" });
    } catch (_) {
      offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false });
    }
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

  // START / SELECT 8 帧按压防漏脉冲缓冲
  let startHoldFrames = 0;
  let selectHoldFrames = 0;

  // B 键高频连发相位计数器 (按住 B 键爽快连射主炮，绝不触发 START)
  let bRapidPhase = 0;

  // 安全可逆「通关攻略」（默认全部关闭，可随时关回原版）
  // 经反汇编与内存实测确认的地址：
  // - $018D: 备用战机架次（HUD 稳定个位显示 0..9）
  // - $018F: 高能炸弹储备（HUD 稳定个位显示 0..9，原版最大携弹上限 20）
  // - $003B: 炸弹强化阶数（0..2）
  // - $0033 / $0034 / $0032 / $0402..$0407: 主炮等级、形态与激光/子弹槽初始化表
  const cheats = {
    squadron: false,
    bombs: false,
    laser: false
  };
  let backupLives = null;
  let backupBombs = null;
  let backupWeapon = null;

  const WEAPON_A1A5 = [0x60, 0x60, 0x60, 0x62, 0x60];
  const WEAPON_018C_HI = [0x01, 0x02, 0x03, 0x04, 0x06, 0x08, 0x0a, 0xff];
  const WEAPON_018C_LO = [0x01, 0x04, 0xff];
  const W0_OFF = [0x00, 0x03, 0x0a, 0x11, 0x1a, 0x25, 0x30, 0x3d, 0x4a];
  const W0_TBL = [
    0x05,0x0c,0xff,0x03,0x0c,0x02,0x0b,0x02,0x0d,0xff,0x03,0x0c,0x03,0x0a,0x03,0x0e,
    0xff,0x03,0x0c,0x03,0x09,0x03,0x0f,0x02,0x04,0xff,0x03,0x0c,0x03,0x20,0x03,0x22,
    0x03,0x05,0x03,0x03,0xff,0x03,0x0c,0x03,0x08,0x03,0x00,0x03,0x14,0x03,0x16,0xff,
    0x02,0x18,0x02,0x1a,0x03,0x10,0x03,0x12,0x03,0x07,0x03,0x01,0xff,0x03,0x0c,0x02,
    0x10,0x02,0x12,0x03,0x20,0x03,0x22,0x02,0x04,0xff,0x03,0x0c,0x02,0x1c,0x02,0x1e,
    0x03,0x10,0x03,0x12,0x03,0x04,0xff,0x03,0x0c,0x02,0x0b,0x02,0x0d,0x03,0x04,0x03,
    0x06,0x03,0x02,0xff,0x03,0x0c,0x03,0x10,0x03,0x12,0x03,0x08,0x03,0x00,0x02,0x04,
    0xff,0x03,0x0c,0x03,0x10,0x03,0x12,0x03,0x14,0x03,0x16,0xff
  ];
  const W0_RATE_TBL = [7, 5, 4, 3, 2];
  const W1_SLOTS = [2, 2, 2, 2, 2, 3, 3, 3];
  const W1_SPEED = [0x14, 0x10, 0x0e, 0x0c, 0x0a, 0x10, 0x0e, 0x0c];
  const W1_RATE = [5, 6, 7, 8, 10];
  const W2_SPEED = [0xa1, 0x04, 0x04, 0x03, 0x03, 0x03, 0x06, 0x03];
  const W2_RATE = [2, 3, 4, 5, 10];
  const W3_SLOTS = [1, 1, 1, 2, 2, 3, 3, 3];
  const W4_SLOTS = [2, 3, 3, 4, 4, 5, 5, 6];
  const W4_SPEED = [6, 4, 5, 4, 5, 3, 4, 3];
  const W4_RATE = [7, 3, 4, 5, 6];

  function clearBulletSlots(mem) {
    for (let a = 0x072e; a <= 0x0733; a++) mem[a] = 0;
    // 严格按 ROM $9177 仅清空子弹通道 Y=2..7，保留 Y=1 ($0401 炸弹) 不干扰大招
    for (let y = 2; y <= 7; y++) {
      mem[0x0400 + y] = 0;
      mem[0x041c + y] = 0;
      mem[0x0470 + y] = 0;
      mem[0x048c + y] = 0;
      mem[0x0668 + y] = 0;
      mem[0x04c4 + y] = 0;
      mem[0x04a8 + y] = 0;
      mem[0x04e0 + y] = 0;
    }
  }

  function initWeaponNative(mem, type, level) {
    const wt = Math.max(0, Math.min(type | 0, 4));
    const lv = Math.max(0, Math.min(level | 0, 7));
    const turbo = Math.max(0, Math.min(mem[0x003c] | 0, 4));

    clearBulletSlots(mem);
    mem[0x0034] = wt;
    mem[0x0033] = lv;
    mem[0x01a5] = WEAPON_A1A5[wt];
    mem[0x018c] = (mem[0x0032] & 0x80) ? WEAPON_018C_HI[lv] : WEAPON_018C_LO[Math.min(lv, 2)];

    if (wt === 3) {
      // 同步设置 $0032 bit 3 (激光激活位) 与激光发射通道，避免 $06184/$06244 卡死哑火
      mem[0x0032] = mem[0x0032] | 0x09;
      mem[0x0039] = 8;
      mem[0x003a] = 0;
      mem[0x0038] = 0;
      mem[0x0037] = lv * 10;
      const slots = W3_SLOTS[lv];
      mem[0x0036] = slots;
      mem[0x0402] = 5;
      if (slots > 1) mem[0x0404] = 5;
      if (slots > 2) mem[0x0406] = 5;
      return;
    }

    mem[0x0032] = (mem[0x0032] & 0xf7) | 0x01;
    mem[0x003a] = 1;
    mem[0x0039] = 8;

    if (wt === 0) {
      for (let a = 0x0402; a <= 0x0406; a++) mem[a] = 2;
      for (let a = 0x074a; a <= 0x074f; a++) mem[a] = 0;
      const w0Idx = lv < 4 ? lv : ((lv - 4) & 7) + 3;
      let xi = W0_OFF[Math.min(w0Idx, W0_OFF.length - 1)];
      let yi = 0;
      while (xi < W0_TBL.length && W0_TBL[xi] < 0x80 && yi < 6) {
        mem[0x074a + yi] = W0_TBL[xi++];
        mem[0x0766 + yi] = W0_TBL[xi++];
        yi++;
      }
      mem[0x0039] = W0_RATE_TBL[turbo];
    } else if (wt === 1) {
      for (let a = 0x0405; a <= 0x0407; a++) mem[a] = 2;
      mem[0x0037] = lv * 8;
      mem[0x0036] = W1_SLOTS[lv];
      mem[0x0035] = W1_SPEED[lv];
      mem[0x003d] = W1_RATE[turbo];
    } else if (wt === 2) {
      mem[0x0038] = 8;
      mem[0x0037] = lv * 9;
      mem[0x0036] = 3;
      mem[0x0035] = W2_SPEED[lv];
      mem[0x003d] = W2_RATE[turbo];
    } else if (wt === 4) {
      mem[0x0037] = lv * 8;
      mem[0x0036] = W4_SLOTS[lv];
      mem[0x0035] = W4_SPEED[lv];
      mem[0x003d] = W4_RATE[turbo];
    }
  }

  function isStageEntered() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return false;
    const mem = nes.cpu.mem;
    return mem[0x018d] > 0 && mem[0x018d] <= 20 && mem[0x018f] <= 20 && mem[0x0180] >= 1;
  }

  function clearCheatBackups() {
    backupLives = null;
    backupBombs = null;
    backupWeapon = null;
  }

  function restoreSquadron() {
    if (!nes || !nes.cpu || !nes.cpu.mem) {
      backupLives = null;
      return;
    }
    if (backupLives !== null && isStageEntered()) {
      nes.cpu.mem[0x018d] = backupLives;
    }
    backupLives = null;
  }

  function restoreBombs() {
    if (!nes || !nes.cpu || !nes.cpu.mem) {
      backupBombs = null;
      return;
    }
    if (backupBombs !== null && isStageEntered()) {
      nes.cpu.mem[0x018f] = backupBombs;
    }
    backupBombs = null;
  }

  function restoreLaser() {
    if (!nes || !nes.cpu || !nes.cpu.mem) {
      backupWeapon = null;
      return;
    }
    if (backupWeapon !== null && isStageEntered()) {
      initWeaponNative(nes.cpu.mem, backupWeapon.type, backupWeapon.level);
    }
    backupWeapon = null;
  }

  function applyCheats() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    if (!isStageEntered()) return;
    const mem = nes.cpu.mem;

    if (cheats.squadron) {
      if (backupLives === null) backupLives = mem[0x018d];
      if (mem[0x018d] < 9) mem[0x018d] = 9;
    } else if (backupLives !== null) {
      restoreSquadron();
    }

    if (cheats.bombs) {
      if (backupBombs === null) {
        backupBombs = mem[0x018f];
      }
      if (mem[0x018f] < 9) mem[0x018f] = 9;
    } else if (backupBombs !== null) {
      restoreBombs();
    }

    if (cheats.laser) {
      if (backupWeapon === null) {
        backupWeapon = { level: mem[0x0033], type: mem[0x0034] };
      }
      if ((mem[0x0032] & 0x04) === 0 && (mem[0x0034] !== 3 || (mem[0x0032] & 0x08) === 0 || mem[0x0402] === 0)) {
        initWeaponNative(mem, 3, Math.max(mem[0x0033], 2));
      }
    } else if (backupWeapon !== null) {
      restoreLaser();
    }
  }

  // 虚拟按键状态跟踪 (Player 1)
  const rawButtons = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,     // 释放高能炸弹大招
    b: false,     // 主炮连射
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
        audioScriptNode.onaudioprocess = onAudioProcess;
        if (audioMasterGain) {
          audioScriptNode.connect(audioMasterGain);
        } else {
          audioScriptNode.connect(audioCtx.destination);
        }
      }
    } catch (e) {
      console.warn("initAudioContext failed:", e);
    }
  }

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

  function handleAudioSample(left, right) {
    if (isMute || isWarmup) return;
    audioRingL[audioWritePtr] = left;
    audioRingR[audioWritePtr] = right;
    audioWritePtr = (audioWritePtr + 1) % AUDIO_BUF_SIZE;
  }

  function renderVideoFrame(buffer) {
    if (isWarmup || !pixelBuf || !offscreenCtx) return;
    for (let i = 0; i < NES_W * NES_H; i++) {
      pixelBuf[i] = 0xFF000000 | buffer[i];
    }
    offscreenCtx.putImageData(imgData, 0, 0);
  }

  function runWarmupSequence() {
    if (!nes) return;
    const totalFrames = 520;
    try {
      for (let f = 1; f <= totalFrames; f++) {
        isWarmup = (f < totalFrames);
        if (f % 45 === 30 && f <= 480) nes.buttonDown(1, NES_BTN.start);
        if (f % 45 === 36 && f <= 486) nes.buttonUp(1, NES_BTN.start);
        nes.frame();
      }
      nes.buttonUp(1, NES_BTN.start);
    } catch (e) {
      console.warn("预热步进警告:", e);
    } finally {
      isWarmup = false;
    }
  }

  let accumulator = 0;
  let lastTime = 0;

  function syncControllerForFrame() {
    if (startHoldFrames > 0) startHoldFrames--;
    if (selectHoldFrames > 0) selectHoldFrames--;

    const effectiveStart = rawButtons.start || (startHoldFrames > 0);
    const effectiveSelect = rawButtons.select || (selectHoldFrames > 0);

    // B 键主炮内置 15Hz 高频连发脉冲，随真实模拟帧推进以兼容 60Hz/120Hz 屏幕
    let effectiveB = false;
    if (rawButtons.b) {
      effectiveB = (bRapidPhase & 2) === 0;
      bRapidPhase = (bRapidPhase + 1) & 3;
    } else {
      bRapidPhase = 0;
    }

    const setBtn = (btnIndex, isDown) => {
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
    setBtn(NES_BTN.b, effectiveB);
    setBtn(NES_BTN.start, effectiveStart);
    setBtn(NES_BTN.select, effectiveSelect);
  }

  function tick() {
    if (!isBooted || !nes || isPaused) return;

    const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    if (lastTime === 0) lastTime = now;
    const dt = Math.min(now - lastTime, 250) * speedMultiplier;
    lastTime = now;
    accumulator += dt;

    const maxSteps = 4 * speedMultiplier;
    let steps = 0;
    while (accumulator >= FRAME_MS && steps < maxSteps) {
      syncControllerForFrame();
      applyCheats();
      nes.frame();
      applyCheats();
      accumulator -= FRAME_MS;
      steps++;
    }
    if (accumulator >= FRAME_MS) accumulator = 0;
  }

  function getNESClass() {
    const NESModule = (typeof window !== "undefined" && window.NES_MODULE) ? window.NES_MODULE :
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

  const coreInstance = {
    id: "gun-nac-nes",
    name: "加纳战机",
    pad: {
      layout: "two-button",
      stick: true,
      layoutConfig: {
        screenInset: 22,
        bezelInset: 10,
        bezelAbove: 72,
        band: 48,
        topPad: 14
      },
      actions: [
        { id: "b", key: "B", label: "B" },
        { id: "a", key: "A", label: "A" }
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
      const host = (arg2 && typeof arg2 === "object") ? arg2 : ((arg1 && typeof arg1 === "object") ? arg1 : null);

      if (!romData) {
        console.error("ROM_DATA 为空，无法启动加纳战机");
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
        console.error("ROM 加载失败:", err);
        return;
      }

      isBooted = true;
      runWarmupSequence();

      if (host && typeof host.onReady === "function") {
        host.onReady();
      }

      if (typeof window !== "undefined" && typeof document !== "undefined" && typeof document.getElementById === "function") {
        setTimeout(function() {
          const toast = document.getElementById("toast");
          if (toast) {
            toast.textContent = "点击开始出击！十字键机动，按住 B 键暴风连射，A 键释放高能炸弹！";
            toast.classList.add("show");
            setTimeout(function() { toast.classList.remove("show"); }, 3200);
          }
        }, 300);
      }

      if (typeof localStorage !== "undefined") {
        isMute = localStorage.getItem("ggemu_mute") === "true";
      }
      if (audioMasterGain) {
        audioMasterGain.gain.value = isMute ? 0 : 1.0;
      }
    },

    reset: function() {
      if (!cachedRomBinary) {
        console.warn("无 ROM 缓存，无法重置");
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

      Object.keys(rawButtons).forEach(k => { rawButtons[k] = false; });
      startHoldFrames = 0;
      selectHoldFrames = 0;
      bRapidPhase = 0;
      accumulator = 0;
      lastTime = 0;
      speedMultiplier = 1;

      audioWritePtr = 0;
      audioReadPtr = 0;
      audioRingL.fill(0);
      audioRingR.fill(0);
      clearCheatBackups();

      runWarmupSequence();
      activateAudio();
    },

    tick: tick,

    setButton: function(btn, pressed) {
      if (!btn) return;
      const norm = String(btn || "").toLowerCase().replace(/^btn-/, "").replace(/^p[12]_/, "");
      const isDown = !!pressed;
      if (norm === "up") rawButtons.up = isDown;
      else if (norm === "down") rawButtons.down = isDown;
      else if (norm === "left") rawButtons.left = isDown;
      else if (norm === "right") rawButtons.right = isDown;
      else if (norm === "a") {
        rawButtons.a = isDown;
        if (nes) {
          if (isDown) nes.buttonDown(1, NES_BTN.a);
          else nes.buttonUp(1, NES_BTN.a);
        }
      } else if (norm === "b") {
        if (isDown && !rawButtons.b) bRapidPhase = 0;
        rawButtons.b = isDown;
        if (nes) {
          if (isDown) nes.buttonDown(1, NES_BTN.b);
          else nes.buttonUp(1, NES_BTN.b);
        }
      } else if (norm === "start") {
        rawButtons.start = isDown;
        if (isDown) startHoldFrames = 8;
        if (nes) {
          if (isDown) nes.buttonDown(1, NES_BTN.start);
          else if (startHoldFrames === 0) nes.buttonUp(1, NES_BTN.start);
        }
      } else if (norm === "select") {
        rawButtons.select = isDown;
        if (isDown) selectHoldFrames = 8;
        if (nes) {
          if (isDown) nes.buttonDown(1, NES_BTN.select);
          else if (selectHoldFrames === 0) nes.buttonUp(1, NES_BTN.select);
        }
      }
    },

    setStick: function(dx, dy) {
      const THRESHOLD = 0.35;
      rawButtons.left = dx < -THRESHOLD;
      rawButtons.right = dx > THRESHOLD;
      rawButtons.up = dy < -THRESHOLD;
      rawButtons.down = dy > THRESHOLD;
    },

    source: function() {
      return offscreenCanvas;
    },

    _getNes: function() {
      return nes;
    },

    getCheats: function() {
      return [
        {
          id: "squadron",
          name: "多机编队增援",
          desc: "进入关卡后维持 9 架备用战机并自动整编补员，失误坠机也能持续再战，关闭后还原原储备",
          active: !!cheats.squadron
        },
        {
          id: "bombs",
          name: "高能炸弹补给",
          desc: "进入关卡后维持 9 枚高阶全屏炸弹储备并随时补齐，按 A 键清屏解围，关闭后还原原携带量",
          active: !!cheats.bombs
        },
        {
          id: "laser",
          name: "高阶贯穿激光",
          desc: "将主炮切换为高阶贯穿火柱激光，直线横扫成排敌机与掩体，关闭后立即还原原主炮",
          active: !!cheats.laser
        }
      ];
    },

    setCheat: function(id, enabled) {
      if (!(id in cheats)) return;
      cheats[id] = !!enabled;
      if (id === "squadron") {
        if (cheats.squadron) applyCheats();
        else restoreSquadron();
      } else if (id === "bombs") {
        if (cheats.bombs) applyCheats();
        else restoreBombs();
      } else if (id === "laser") {
        if (cheats.laser) applyCheats();
        else restoreLaser();
      }
    },

    video: function() {
      return { w: NES_W, h: NES_H };
    },

    setSpeed: function(mul) {
      speedMultiplier = Number(mul) || 1;
      return speedMultiplier;
    },

    setSpeedMultiplier: function(mul) {
      return this.setSpeed(mul);
    },

    getSpeed: function() {
      return speedMultiplier;
    },

    toggleSpeed: function() {
      if (speedMultiplier === 1) speedMultiplier = 3;
      else speedMultiplier = 1;
      return speedMultiplier;
    },

    setPaused: function(p) {
      isPaused = !!p;
      if (!isPaused) lastTime = 0;
    },

    isPaused: function() {
      return isPaused;
    },

    setMute: function(m) {
      isMute = !!m;
      if (audioMasterGain) {
        audioMasterGain.gain.value = isMute ? 0 : 1.0;
      }
      if (isMute) {
        audioRingL.fill(0);
        audioRingR.fill(0);
        audioReadPtr = audioWritePtr;
      }
      if (typeof localStorage !== "undefined") {
        localStorage.setItem("ggemu_mute", isMute ? "true" : "false");
      }
      if (!isMute) activateAudio();
      return isMute;
    },

    setMuted: function(m) {
      return this.setMute(m);
    },

    isMuted: function() {
      return isMute;
    },

    isMute: function() {
      return isMute;
    },

    toggleMute: function() {
      return this.setMute(!isMute);
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,

    connectRecordingAudio: function() {
      if (!isMute) activateAudio();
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
          if (tracks && tracks.length > 0) return tracks[0];
        }
      } catch (err) {
        console.warn("connectRecordingAudio error:", err);
      }
      return null;
    },

    getAudioNode: function() {
      return this.connectRecordingAudio();
    },

    audioDiag: function() {
      return {
        ok: !!(audioCtx && audioScriptNode),
        contextState: audioCtx ? audioCtx.state : "none",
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
        const raw = JSON.stringify(nes.toJSON());
        if (typeof window !== "undefined" && window.LZString && typeof window.LZString.compressToUTF16 === "function") {
          return "LZ:" + window.LZString.compressToUTF16(raw);
        }
        return raw;
      } catch (e) {
        console.error("saveState error:", e);
        return null;
      }
    },

    loadState: function(stateData) {
      if (!nes || !stateData) return false;
      try {
        let jsonStr = stateData;
        if (typeof stateData === "string" && stateData.startsWith("LZ:")) {
          if (typeof window !== "undefined" && window.LZString && typeof window.LZString.decompressFromUTF16 === "function") {
            jsonStr = window.LZString.decompressFromUTF16(stateData.slice(3));
          }
        }
        const obj = (typeof jsonStr === "string") ? JSON.parse(jsonStr) : jsonStr;
        nes.fromJSON(obj);
        clearCheatBackups();
        audioReadPtr = audioWritePtr;
        activateAudio();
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
