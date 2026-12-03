(function () {
  "use strict";

  let vidW = 384;
  let vidH = 224;
  let outW = 384;
  let outH = 224;
  let drawRect = { x: 0, y: 0, w: 384, h: 224 };
  let orient = 0;
  let rotCanvas = null;
  let rotCtx = null;
  let uprightCanvas = null;
  let uprightCtx = null;
  const AUDIO_RATE = 44100;
  let emu = null;
  let isStarted = false;
  let isCrashed = false;
  let speedMultiplier = 1;
  let frameIntervalMs = 1000 / 59.63;

  const offscreenCanvas = document.createElement("canvas");
  offscreenCanvas.width = vidW;
  offscreenCanvas.height = vidH;
  let offscreenCtx = null;
  try {
    offscreenCtx = offscreenCanvas.getContext("2d", { colorSpace: "srgb" });
  } catch (_) {}
  if (!offscreenCtx) offscreenCtx = offscreenCanvas.getContext("2d");
  let imgData = null;

  function base64ToUint8Array(b64) {
    const binStr = window.atob(b64);
    const len = binStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    return bytes;
  }

  function uint8ArrayToBase64(u8) {
    let str = "";
    const CHUNK_SIZE = 32768;
    for (let i = 0; i < u8.length; i += CHUNK_SIZE) {
      str += String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK_SIZE));
    }
    return window.btoa(str);
  }

  const wasiImports = {
    clock_time_get: function () { return 0; },
    fd_close: function () { return 8; },
    fd_fdstat_get: function () { return 8; },
    fd_fdstat_set_flags: function () { return 8; },
    fd_prestat_get: function () { return 8; },
    fd_prestat_dir_name: function () { return 8; },
    fd_read: function () { return 8; },
    fd_seek: function () { return 8; },
    fd_write: function () { return 8; },
    path_open: function () { return 44; },
    proc_exit: function () { throw new Error("内核退出"); }
  };

  const btnState = {};
  const holdBuffer = {};
  const btnStateP2 = {};
  const holdBufferP2 = {};

  const BTN_MAP = {
    up: 1,
    down: 2,
    left: 4,
    right: 8,
    y: 16,        // 射击
    b: 32,        // 炸弹
    a: 48,        // 绝招（射击+炸弹 16 | 32）
    x: 16,        // 连发（高频自动射击）
    start: 64,    // 开始
    coin: 128,    // 投币
    select: 128,  // 投币（外壳 SELECT 键）
    attack: 16,
    jump: 32,
    kill: 48,
    burst: 16,
    defend: 16,
    c: 48,
    lp: 16,
    mp: 32,
    hp: 65536,
    lk: 1 << 17,
    mk: 1 << 18,
    hk: 1 << 19,
    f1: 16,
    f1b: 16,
    f1c: 16
  };

  let turboCounter = 0;
  let emuFrameCount = 0;
  let autoCoinStage = 0;
  let autoCoinFrames = 0;
  let cleanStateReady = false;
  let pendingStartAfterBoot = false;

  function computeInputs() {
    let mask = 0;
    for (const k in btnState) {
      if ((btnState[k] || (holdBuffer[k] && holdBuffer[k] > 0)) && BTN_MAP[k]) {
        mask |= BTN_MAP[k];
      }
    }
    // 连发逻辑：X 键按下时隔帧送射击信号
    if (btnState.x && ((turboCounter >> 1) & 1) === 0) {
      mask |= 16;
    }
    // 物理防互冲：上下不共存，左右不共存
    if ((mask & 3) === 3) mask &= ~3;
    if ((mask & 12) === 12) mask &= ~12;

    let mask2 = 0;
    for (const k in btnStateP2) {
      if ((btnStateP2[k] || (holdBufferP2[k] && holdBufferP2[k] > 0)) && BTN_MAP[k]) {
        mask2 |= BTN_MAP[k];
      }
    }
    if (btnStateP2.x && ((turboCounter >> 1) & 1) === 0) {
      mask2 |= 16;
    }
    if ((mask2 & 3) === 3) mask2 &= ~3;
    if ((mask2 & 12) === 12) mask2 &= ~12;

    return (mask & 0xFFFF00FF) | ((mask2 & 0xFF) << 8);
  }

  const KEY_MAP = {
    38: "up", 87: "up",
    40: "down", 83: "down",
    37: "left", 65: "left",
    39: "right", 68: "right",
    74: "y",      // J 射击
    75: "b",      // K 炸弹
    76: "a",      // L 绝招
    85: "x",      // U 连发
    53: "coin",   // 5 投币
    13: "start",  // Enter 开始
    49: "start"   // 1 开始
  };

  window.addEventListener("keydown", function (e) {
    const btn = KEY_MAP[e.keyCode];
    if (btn) {
      setButton(btn, true);
      e.preventDefault();
    }
  });

  window.addEventListener("keyup", function (e) {
    const btn = KEY_MAP[e.keyCode];
    if (btn) {
      setButton(btn, false);
      e.preventDefault();
    }
  });

  // 音频环形缓冲区与四重硬件静音锁
  const RING_SIZE = 32768;
  const ringL = new Float32Array(RING_SIZE);
  const ringR = new Float32Array(RING_SIZE);
  let ringWrite = 0;
  let ringRead = 0;
  let audioCtx = null;
  let scriptNode = null;
  let masterGainNode = null;
  let recDest = null;
  let audioCallbacks = 0;
  let primeCount = 0;
  let isMuted = false;

  function availableAudioSamples() {
    return (ringWrite - Math.floor(ringRead) + RING_SIZE) % RING_SIZE;
  }

  function sampleAudio() {
    if (!scriptNode || !emu) return;
    const len = emu.g_audiolen();
    if (len <= 0) return;
    const audioData = new Int16Array(emu.memory.buffer, emu.g_audio(), 2 * len);
    const step = speedMultiplier > 1 ? speedMultiplier : 1;
    if (availableAudioSamples() > 8820) return;
    for (let i = 0; i < len; i += step) {
      ringL[ringWrite] = audioData[2 * i] / 32768;
      ringR[ringWrite] = audioData[2 * i + 1] / 32768;
      ringWrite = (ringWrite + 1) & (RING_SIZE - 1);
    }
  }

  function onAudioProcess(e) {
    audioCallbacks++;
    const outL = e.outputBuffer.getChannelData(0);
    const outR = e.outputBuffer.getChannelData(1);

    // 四重硬件静音锁：静音时全零输出
    if (isMuted) {
      for (let i = 0; i < outL.length; i++) {
        outL[i] = 0;
        outR[i] = 0;
      }
      return;
    }

    const ratio = AUDIO_RATE / (audioCtx ? audioCtx.sampleRate : AUDIO_RATE);
    for (let i = 0; i < outL.length; i++) {
      if (availableAudioSamples() < 2) {
        outL[i] = 0;
        outR[i] = 0;
        continue;
      }
      const idx = Math.floor(ringRead);
      const frac = ringRead - idx;
      const nextIdx = (idx + 1) & (RING_SIZE - 1);
      outL[i] = ringL[idx] + (ringL[nextIdx] - ringL[idx]) * frac;
      outR[i] = ringR[idx] + (ringR[nextIdx] - ringR[idx]) * frac;
      ringRead += ratio;
      if (ringRead >= RING_SIZE) ringRead -= RING_SIZE;
    }
  }

  function configureAudioSession() {
    try {
      if (navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (e) {}
  }

  function activateAudio() {
    if (isMuted) return;
    configureAudioSession();
    if (audioCtx && audioCtx.state === "closed") {
      audioCtx = null;
      scriptNode = null;
      masterGainNode = null;
    }
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      try {
        audioCtx = new AudioContextClass();
      } catch (e) {
        audioCtx = null;
        return;
      }
      if (typeof audioCtx.createScriptProcessor !== "function") return;
      masterGainNode = audioCtx.createGain();
      masterGainNode.gain.value = isMuted ? 0 : 1;
      masterGainNode.connect(audioCtx.destination);
    }

    const resumePromise = audioCtx.state === "running" ? null : audioCtx.resume();

    // 移动端 WebKit DAC 通电破冰
    if (audioCtx && primeCount < 6) {
      primeCount++;
      try {
        const dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate);
        dummy.connect(audioCtx.destination);
        if (dummy.start) dummy.start(0);
        else if (dummy.noteOn) dummy.noteOn(0);
      } catch (e) {}
    }

    try {
      if (window.xhs && window.xhs.miniTool && typeof window.xhs.miniTool.enableAudio === "function") {
        window.xhs.miniTool.enableAudio();
      }
    } catch (e) {}

    Promise.resolve(resumePromise).then(function () {
      if (audioCtx && audioCtx.state === "running" && !scriptNode) {
        scriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
        scriptNode.onaudioprocess = onAudioProcess;
        if (masterGainNode) {
          scriptNode.connect(masterGainNode);
        } else {
          scriptNode.connect(audioCtx.destination);
        }
        if (recDest) {
          try { scriptNode.connect(recDest); } catch (e) {}
        }
        ringRead = ringWrite;
        setTimeout(function () {
          if (audioCallbacks === 0 && window.GGEMU_TOAST) {
            window.GGEMU_TOAST("音频：音频节点未回调（容器未输出音频）");
          }
        }, 1500);
      }
    }).catch(function () {});
  }

  const AUDIO_GESTURES = ["touchstart", "touchend", "touchmove", "click", "keydown", "mousedown"];
  AUDIO_GESTURES.forEach(function (evt) {
    document.addEventListener(evt, function () {
      if (!scriptNode || primeCount < 6 || (audioCtx && audioCtx.state !== "running")) {
        activateAudio();
      }
    }, true);
  });

  let lastFrameTime = 0;
  let accumTime = 0;
  let fpsFrameCount = 0;
  let lastFpsTime = 0;

  function renderFrame() {
    if (!emu || !imgData) return;
    const vPtr = emu.g_video();
    const vBytes = new Uint8Array(emu.memory.buffer, vPtr, vidW * vidH * 4);
    imgData.data.set(vBytes);

    if (orient & 1) {
      rotCtx.putImageData(imgData, 0, 0);
      if (orient & 2) {
        uprightCtx.setTransform(0, 1, -1, 0, vidH, 0);
      } else {
        uprightCtx.setTransform(0, -1, 1, 0, 0, vidW);
      }
      uprightCtx.imageSmoothingEnabled = false;
      uprightCtx.drawImage(rotCanvas, 0, 0);
      uprightCtx.setTransform(1, 0, 0, 1, 0, 0);
      offscreenCtx.imageSmoothingEnabled = true;
      offscreenCtx.drawImage(uprightCanvas, drawRect.x, drawRect.y, drawRect.w, drawRect.h);
    } else {
      offscreenCtx.putImageData(imgData, 0, 0);
    }
  }

  // 状态快照保存与恢复
  let statePtr = 0;
  let stateAllocSize = 0;

  function saveNativeState() {
    const sz = emu.g_state_size();
    if (sz !== stateAllocSize) {
      if (statePtr) emu.g_free(statePtr);
      statePtr = emu.g_malloc(sz);
      stateAllocSize = sz;
    }
    emu.g_state_save(statePtr);
    return new Uint8Array(emu.memory.buffer, statePtr, sz).slice();
  }

  function loadNativeState(bytes) {
    const sz = emu.g_state_size();
    if (bytes.length !== sz) throw new Error("存档与当前游戏不匹配");
    if (sz !== stateAllocSize) {
      if (statePtr) emu.g_free(statePtr);
      statePtr = emu.g_malloc(sz);
      stateAllocSize = sz;
    }
    new Uint8Array(emu.memory.buffer, statePtr, sz).set(bytes);
    emu.g_state_load(statePtr);
    ringRead = ringWrite;
    renderFrame();
  }

  let initialCleanState = null;

  function setButton(btnId, isPressed, player) {
    const isP2 = (player === 2 || String(btnId || "").startsWith("p2_"));
    const norm = String(btnId || "").toLowerCase().replace(/^btn-/, "").replace(/^p[12]_/, "");
    const targetState = isP2 ? btnStateP2 : btnState;
    const targetHold = isP2 ? holdBufferP2 : holdBuffer;
    targetState[norm] = !!isPressed;
    if (isPressed) {
      targetHold[norm] = 8;
      if (!isP2 && norm === "start" && autoCoinStage < 2) {
        pendingStartAfterBoot = true;
      }
    }
  }

  const coinCapsule = {
    id: "coin",
    label: "投币",
    follow: {
      soft: true,
      title: "关注一下，币接着投",
      body: "关注作者，下次打开还能接着投。",
      hint: "先玩再关，这局照样能投",
      cancelText: "先玩再关",
      okText: "关注继续"
    }
  };

  const padConfig = {
    stick: true,
    layout: "diamond",
    layoutConfig: {
      screenInset: 22,
      bezelInset: 10,
      bezelAbove: 72,
      band: 48,
      topPad: 14
    },
    actions: [
      { id: "y", label: "射击", key: "Y" },
      { id: "b", label: "炸弹", key: "B" },
      { id: "a", label: "绝招", key: "A" },
      { id: "x", label: "连发", key: "X" }
    ],
    geom: { rf: 0.62, dd: 1.5, hit: 14 },
    capsules: [coinCapsule, { id: "start", label: "开始" }]
  };

  window.GGEMU_CORE = {
    id: "cps1",
    name: "街机",
    pad: padConfig,
    video: function () {
      return { w: outW, h: outH };
    },
    source: function () {
      return offscreenCanvas;
    },
    boot: function (romBase64, host) {
      try {
        configureAudioSession();
        const romDataStr = romBase64 || (typeof window !== "undefined" ? window.ROM_DATA : null);
        if (!romDataStr) {
          throw new Error("ROM 数据缺失");
        }
        const romBytes = base64ToUint8Array(romDataStr);
        const magic = String.fromCharCode(romBytes[0], romBytes[1], romBytes[2], romBytes[3]);
        if (magic !== "GGP1" && magic !== "GGP2") {
          throw new Error("ROM 包格式不对, 请用 build_rom.js 重新打包");
        }

        const driverName = "samuraia";
        let headerOffset = 24;
        if (magic === "GGP1") headerOffset = 8;

        const dv = new DataView(romBytes.buffer, romBytes.byteOffset, romBytes.byteLength);
        const romCount = dv.getUint32(4, true);

        emu = window.GGEMU_CPS1_CREATE(wasiImports);
        emu._initialize();

        let p = headerOffset + 8 * romCount;
        for (let i = 0; i < romCount; i++) {
          const loadAddr = dv.getUint32(headerOffset + 8 * i, true);
          const size = dv.getUint32(headerOffset + 4 + 8 * i, true);
          const ptr = emu.g_malloc(size);
          new Uint8Array(emu.memory.buffer, ptr, size).set(romBytes.subarray(p, p + size));
          emu.g_addrom(ptr, size, loadAddr | 0);
          p += size;
        }

        const pDriver = emu.g_malloc(driverName.length + 1);
        const driverBytes = new Uint8Array(emu.memory.buffer, pDriver, driverName.length + 1);
        for (let i = 0; i < driverName.length; i++) {
          driverBytes[i] = driverName.charCodeAt(i);
        }
        driverBytes[driverName.length] = 0;

        const initRes = emu.g_init(AUDIO_RATE, pDriver);
        if (initRes !== 0) throw new Error("内核初始化失败(" + initRes + ")");

        frameIntervalMs = 100000 / emu.g_fps();
        vidW = emu.g_width();
        vidH = emu.g_height();
        orient = emu.g_orient();

        if (orient & 1) {
          rotCanvas = document.createElement("canvas");
          rotCanvas.width = vidW;
          rotCanvas.height = vidH;
          try {
            rotCtx = rotCanvas.getContext("2d", { colorSpace: "srgb" });
          } catch (_) {}
          if (!rotCtx) rotCtx = rotCanvas.getContext("2d");

          uprightCanvas = document.createElement("canvas");
          uprightCanvas.width = vidH;
          uprightCanvas.height = vidW;
          try {
            uprightCtx = uprightCanvas.getContext("2d", { colorSpace: "srgb" });
          } catch (_) {}
          if (!uprightCtx) uprightCtx = uprightCanvas.getContext("2d");

          // 竖版街机全机型满宽贴边：640x480（标准 4:3，aspect 1.333）确保小红书真机视口（390x720~852）下
          // 外黑框与画面 100% 紧贴手机两端，与正常掌机完全对齐、左右零黑边
          outW = 640;
          outH = 480;
          drawRect = { x: 0, y: 0, w: outW, h: outH };
          offscreenCanvas.width = outW;
          offscreenCanvas.height = outH;
        } else {
          outW = vidW;
          outH = vidH;
          drawRect = { x: 0, y: 0, w: vidW, h: vidH };
          offscreenCanvas.width = vidW;
          offscreenCanvas.height = vidH;
        }
        imgData = offscreenCtx.createImageData(vidW, vidH);

        // 预步进 160 帧直接跳过蓝屏硬件自检，后续帧在 tick() 内分片推进至全彩大标题并预投首币
        for (let f = 0; f < 160; f++) {
          emu.g_frame(0, 0);
        }
        emu.g_frame(0, 1);
        renderFrame();
        emuFrameCount = 161;
        autoCoinStage = 0;
        autoCoinFrames = 0;
        cleanStateReady = false;
        pendingStartAfterBoot = false;

        initialCleanState = saveNativeState();
      } catch (err) {
        if (host && typeof host.toast === "function") {
          host.toast("模拟器启动失败：" + (err && err.message ? err.message : err));
        }
        console.error("boot error:", err);
        return;
      }

      isStarted = true;
      if (host && typeof host.onReady === "function") {
        host.onReady();
      }
    },
    tick: function () {
      if (!isStarted || isCrashed) return;
      if (document.hidden) {
        lastFrameTime = 0;
        accumTime = 0;
        return;
      }
      const now = performance.now();
      if (!lastFrameTime) {
        lastFrameTime = now;
        lastFpsTime = now;
        return;
      }

      if (autoCoinStage === 0 && emuFrameCount < 580) {
        const deadline = Date.now() + 45;
        let fastSteps = 0;
        try {
          while (emuFrameCount < 580 && (fastSteps < 10 || Date.now() < deadline) && fastSteps < 32) {
            const needRender = (emuFrameCount === 579 || fastSteps === 31);
            emu.g_frame(0, needRender ? 1 : 0);
            emuFrameCount++;
            fastSteps++;
          }
          if (emuFrameCount >= 580) {
            autoCoinStage = 1;
            autoCoinFrames = 0;
          }
          renderFrame();
        } catch (err) {
          isCrashed = true;
          console.error("boot fast-forward error:", err);
        }
        lastFrameTime = now;
        accumTime = 0;
        return;
      }

      const dt = Math.min(now - lastFrameTime, 250) * speedMultiplier;
      lastFrameTime = now;
      accumTime += dt;

      const maxSteps = 3 * speedMultiplier;
      let steps = 0;
      try {
        while (accumTime >= frameIntervalMs && steps < maxSteps) {
          accumTime -= frameIntervalMs;
          const isLastStep = !(accumTime >= frameIntervalMs && steps + 1 < maxSteps);

          let mask = computeInputs();
          if (autoCoinStage === 1) {
            if (autoCoinFrames < 8) {
              mask |= 128;
              autoCoinFrames++;
            } else if (autoCoinFrames < 28) {
              autoCoinFrames++;
            } else {
              autoCoinStage = 2;
              if (!cleanStateReady) {
                initialCleanState = saveNativeState();
                cleanStateReady = true;
              }
              if (pendingStartAfterBoot) {
                pendingStartAfterBoot = false;
                holdBuffer.start = 8;
              }
            }
          }

          emu.g_frame(mask, isLastStep ? 1 : 0);
          emuFrameCount++;

          // 递减防漏按键缓冲 (1P & 2P)
          for (const k in holdBuffer) {
            if (holdBuffer[k] > 0) holdBuffer[k]--;
          }
          for (const k in holdBufferP2) {
            if (holdBufferP2[k] > 0) holdBufferP2[k]--;
          }
          turboCounter++;

          sampleAudio();
          if (isLastStep) {
            renderFrame();
          }
          steps++;
        }
        if (accumTime >= frameIntervalMs) {
          accumTime = 0;
        }
        fpsFrameCount += steps;
        if (now - lastFpsTime >= 1000) {
          window.__cps1Fps = Math.round((fpsFrameCount * 1000) / (now - lastFpsTime));
          fpsFrameCount = 0;
          lastFpsTime = now;
        }
      } catch (err) {
        isCrashed = true;
        console.error("tick error:", err);
        if (window.GGEMU_TOAST) {
          window.GGEMU_TOAST("模拟器出错：" + (err && err.message ? err.message : err));
        }
      }
    },
    setButton: setButton,
    activateAudio: activateAudio,
    resumeAudio: activateAudio,
    isMuted: function () {
      return isMuted;
    },
    isMute: function () {
      return isMuted;
    },
    setMute: function (flag) {
      isMuted = !!flag;
      if (masterGainNode) {
        masterGainNode.gain.value = isMuted ? 0 : 1;
      }
      if (isMuted) {
        ringRead = ringWrite;
        for (let i = 0; i < RING_SIZE; i++) {
          ringL[i] = 0;
          ringR[i] = 0;
        }
      }
    },
    setMuted: function (flag) {
      this.setMute(flag);
    },
    toggleMute: function () {
      this.setMute(!isMuted);
      return isMuted;
    },
    audioDiag: function () {
      return {
        ok: audioCallbacks > 0 && !!audioCtx && audioCtx.state === "running",
        contextState: audioCtx ? audioCtx.state : "none",
        sampleRate: audioCtx ? audioCtx.sampleRate : 0,
        callbacks: audioCallbacks,
        nodeAttached: !!scriptNode,
        primes: primeCount,
        fps: window.__cps1Fps || 0
      };
    },
    reset: function () {
      if (!emu || !initialCleanState) return;
      try {
        loadNativeState(initialCleanState);
        ringRead = ringWrite = 0;
        for (let i = 0; i < RING_SIZE; i++) {
          ringL[i] = 0;
          ringR[i] = 0;
        }
        for (const k in btnState) btnState[k] = false;
        for (const k in holdBuffer) holdBuffer[k] = 0;
        for (const k in btnStateP2) btnStateP2[k] = false;
        for (const k in holdBufferP2) holdBufferP2[k] = 0;
        pendingStartAfterBoot = false;
        if (cleanStateReady) {
          emuFrameCount = 610;
          autoCoinStage = 2;
        } else {
          emuFrameCount = 161;
          autoCoinStage = 0;
          autoCoinFrames = 0;
        }

        // 步进 4 帧并渲染
        for (let f = 0; f < 4; f++) {
          emu.g_frame(0, 0);
        }
        emu.g_frame(0, 1);
        renderFrame();

        lastFrameTime = 0;
        accumTime = 0;
        isCrashed = false;
        if (!isMuted) activateAudio();
      } catch (err) {
        console.error("reset error:", err);
      }
    },
    exportState: function () {
      if (!isStarted) throw new Error("游戏尚未启动");
      return JSON.stringify({
        v: 1,
        sys: "cps1",
        s: uint8ArrayToBase64(saveNativeState())
      });
    },
    importState: function (jsonStr) {
      if (!jsonStr) return false;
      let stateObj = null;
      if (typeof jsonStr === "object") {
        stateObj = jsonStr;
      } else {
        let s = jsonStr;
        if (typeof window !== "undefined" && window.LZString) {
          try {
            const decomp = window.LZString.decompressFromUTF16(jsonStr);
            if (decomp && (decomp.charAt(0) === "{" || decomp.charAt(0) === "[")) s = decomp;
          } catch (_) {}
        }
        stateObj = JSON.parse(s);
      }
      if (stateObj && stateObj.s) {
        loadNativeState(base64ToUint8Array(stateObj.s));
      }
      autoCoinStage = 2;
      pendingStartAfterBoot = false;
      isCrashed = false;
      if (!isMuted) activateAudio();
      return true;
    },
    setSpeed: function (mult) {
      speedMultiplier = (mult && mult > 1) ? mult : 1;
    },
    setSpeedMultiplier: function (mult) {
      speedMultiplier = (mult && mult > 1) ? mult : 1;
    },
    getAudioNode: function () {
      return masterGainNode || scriptNode || null;
    },
    connectRecordingAudio: function () {
      if (isMuted) return null;
      activateAudio();
      if (!audioCtx || typeof audioCtx.createMediaStreamDestination !== "function") {
        return null;
      }
      let track = null;
      if (recDest && recDest.stream) {
        const prevTracks = recDest.stream.getAudioTracks();
        if (prevTracks && prevTracks.length && prevTracks[0].readyState === "live") {
          track = prevTracks[0];
        } else {
          recDest = null;
        }
      }
      if (!recDest) {
        try {
          recDest = audioCtx.createMediaStreamDestination();
          if (scriptNode) {
            scriptNode.connect(recDest);
          }
        } catch (e) {
          return null;
        }
      }
      const tracks = recDest.stream.getAudioTracks();
      return tracks && tracks.length ? tracks[0] : track;
    },
    legacyState: function () {
      return null;
    }
  };
})();
