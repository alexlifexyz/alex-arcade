// core.js - 格瓦拉街机版 (SNK 1987 Guevara / FBNeo 纯 JS 适配器)
(function () {
  "use strict";

  var VID_W = 400;
  var VID_H = 224;
  // 按 d_snk.cpp 官方物理比例 3:4 输出 300x400 满屏零黑边画面（对应街机竖屏 CRT）
  var OUT_W = 300;
  var OUT_H = 400;
  var AUDIO_RATE = 44100;

  var emu = null;
  var isStarted = false;
  var isCrashed = false;
  var isMuted = false;
  var speedMultiplier = 1;
  var frameIntervalMs = 1000 / 60;
  var emuFrameCount = 0;
  var autoCoinStage = 0;
  var autoCoinFrames = 0;
  var pendingStartAfterBoot = false;
  var initialCleanState = null;

  var guideState = {
    rapidFire: false,
    fastRotate: false
  };
  var rapidTick = 0;
  var rotPulseTick = 0;

  // 离屏画布：rawCanvas(400x224) -> uprightCanvas(224x400) -> offscreenCanvas(640x480 4:3 带复古街机铭牌侧框)
  var rawCanvas = document.createElement("canvas");
  rawCanvas.width = VID_W;
  rawCanvas.height = VID_H;
  var rawCtx = null;
  try { rawCtx = rawCanvas.getContext("2d", { colorSpace: "srgb" }); } catch (_) {}
  if (!rawCtx) rawCtx = rawCanvas.getContext("2d");
  var imgData = null;

  var uprightCanvas = document.createElement("canvas");
  uprightCanvas.width = VID_H;
  uprightCanvas.height = VID_W;
  var uprightCtx = null;
  try { uprightCtx = uprightCanvas.getContext("2d", { colorSpace: "srgb" }); } catch (_) {}
  if (!uprightCtx) uprightCtx = uprightCanvas.getContext("2d");

  var offscreenCanvas = document.createElement("canvas");
  offscreenCanvas.width = OUT_W;
  offscreenCanvas.height = OUT_H;
  var offscreenCtx = null;
  try { offscreenCtx = offscreenCanvas.getContext("2d", { colorSpace: "srgb" }); } catch (_) {}
  if (!offscreenCtx) offscreenCtx = offscreenCanvas.getContext("2d");

  var bezelPainted = false;

  function paintArcadeSideBezel() {
    if (!offscreenCtx || bezelPainted) return;
    bezelPainted = true;
    offscreenCtx.fillStyle = "#000000";
    offscreenCtx.fillRect(0, 0, OUT_W, OUT_H);
  }

  function toUint8Array(src) {
    if (!src) return null;
    if (src instanceof Uint8Array) return src;
    if (src instanceof ArrayBuffer) return new Uint8Array(src);
    if (typeof src === "string") {
      var bin = (typeof atob === "function") ? atob(src) : Buffer.from(src, "base64").toString("binary");
      var arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return arr;
    }
    return null;
  }

  function uint8ToBase64(u8) {
    var s = "";
    var chunk = 32768;
    for (var i = 0; i < u8.length; i += chunk) {
      s += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
    }
    return (typeof btoa === "function") ? btoa(s) : Buffer.from(s, "binary").toString("base64");
  }

  function base64ToUint8(b64) {
    var bin = (typeof atob === "function") ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  var wasiImports = {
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
    proc_exit: function () { throw new Error("内核退出"); },
    environ_sizes_get: function () { return 0; },
    environ_get: function () { return 0; },
    args_sizes_get: function () { return 0; },
    args_get: function () { return 0; }
  };

  var btnState = {};
  var holdBuffer = {};

  function setButton(btnId, pressed) {
    var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
    btnState[norm] = !!pressed;
    if (pressed) {
      holdBuffer[norm] = 8;
      if (norm === "start" && autoCoinStage < 2) {
        pendingStartAfterBoot = true;
      }
      if (!isMuted) activateAudio();
    }
  }

  function isDown(name) {
    return !!(btnState[name] || (holdBuffer[name] && holdBuffer[name] > 0));
  }

  function computeInputMask() {
    var mask = 0;
    if (isDown("up")) mask |= 1;
    if (isDown("down")) mask |= 2;
    if (isDown("left")) mask |= 4;
    if (isDown("right")) mask |= 8;

    // B: 机枪射击 (fire1), A: 手雷/上下战车 (fire2)
    var shootDown = isDown("b");
    if (shootDown && guideState.rapidFire) {
      rapidTick = (rapidTick + 1) & 3;
      shootDown = rapidTick < 2;
    } else if (!shootDown) {
      rapidTick = 0;
    }
    if (shootDown) mask |= 16;
    if (isDown("a")) mask |= 32;

    if (isDown("start")) mask |= 64;
    if (isDown("select") || isDown("coin")) mask |= 128;

    // 旋转枪口：Y 或 L 左旋，X 或 R 右旋
    var rotL = isDown("y") || isDown("l");
    var rotR = isDown("x") || isDown("r");
    if (guideState.fastRotate && (rotL || rotR)) {
      rotPulseTick = (rotPulseTick + 1) & 1;
      if (rotPulseTick === 1) {
        if (rotL) mask |= 256;
        if (rotR) mask |= 512;
      }
    } else {
      if (rotL) mask |= 256;
      if (rotR) mask |= 512;
    }
    return mask;
  }

  // --- 32768 环形音频缓冲 + 四重静音锁 + 隐藏 audio 穿透 ---
  var RING_SIZE = 32768;
  var ringL = new Float32Array(RING_SIZE);
  var ringR = new Float32Array(RING_SIZE);
  var ringWrite = 0;
  var ringRead = 0;
  var audioCtx = null;
  var scriptNode = null;
  var masterGainNode = null;
  var recDest = null;
  var audioCallbacks = 0;
  var hiddenAudioEl = null;

  function availableAudioSamples() {
    return (ringWrite - Math.floor(ringRead) + RING_SIZE) & (RING_SIZE - 1);
  }

  function clearAudioRing() {
    ringL.fill(0);
    ringR.fill(0);
    ringRead = 0;
    ringWrite = 0;
  }

  function sampleAudio() {
    if (!emu || isMuted) return;
    var len = emu.g_audiolen();
    if (len <= 0) return;
    var audioData = new Int16Array(emu.memory.buffer, emu.g_audio(), len * 2);
    var step = speedMultiplier > 1 ? speedMultiplier : 1;
    if (availableAudioSamples() > 8820) {
      ringRead = (ringWrite - 4096 + RING_SIZE) & (RING_SIZE - 1);
    }
    for (var i = 0; i < len; i += step) {
      ringL[ringWrite] = audioData[2 * i] / 32768;
      ringR[ringWrite] = audioData[2 * i + 1] / 32768;
      ringWrite = (ringWrite + 1) & (RING_SIZE - 1);
    }
  }

  function onAudioProcess(e) {
    audioCallbacks++;
    var outL = e.outputBuffer.getChannelData(0);
    var outR = e.outputBuffer.getChannelData(1);
    if (isMuted) {
      outL.fill(0);
      outR.fill(0);
      return;
    }
    var rate = audioCtx && audioCtx.sampleRate ? audioCtx.sampleRate : AUDIO_RATE;
    var ratio = AUDIO_RATE / rate;
    for (var i = 0; i < outL.length; i++) {
      if (availableAudioSamples() < 2) {
        outL[i] = 0;
        outR[i] = 0;
        continue;
      }
      var idx = Math.floor(ringRead);
      var frac = ringRead - idx;
      var nextIdx = (idx + 1) & (RING_SIZE - 1);
      outL[i] = ringL[idx] + (ringL[nextIdx] - ringL[idx]) * frac;
      outR[i] = ringR[idx] + (ringR[nextIdx] - ringR[idx]) * frac;
      ringRead += ratio;
      if (ringRead >= RING_SIZE) ringRead -= RING_SIZE;
    }
  }

  function ensureSilentMediaElement() {
    if (hiddenAudioEl || typeof document === "undefined" || !document.createElement) return;
    try {
      var a = document.createElement("audio");
      a.setAttribute("playsinline", "");
      a.setAttribute("webkit-playsinline", "");
      a.loop = true;
      a.volume = 0.01;
      a.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
      hiddenAudioEl = a;
    } catch (_) {}
  }

  function activateAudio() {
    if (isMuted) return;
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}
    try {
      if (typeof window !== "undefined" && window.xhs && window.xhs.miniTool && typeof window.xhs.miniTool.enableAudio === "function") {
        window.xhs.miniTool.enableAudio();
      }
    } catch (_) {}

    ensureSilentMediaElement();
    if (hiddenAudioEl && hiddenAudioEl.paused) {
      try { var p = hiddenAudioEl.play(); if (p && p.catch) p.catch(function () {}); } catch (_) {}
    }

    if (audioCtx && audioCtx.state === "closed") {
      audioCtx = null;
      scriptNode = null;
      masterGainNode = null;
    }
    if (!audioCtx && typeof window !== "undefined") {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        try { audioCtx = new AC({ sampleRate: AUDIO_RATE }); } catch (_) {
          try { audioCtx = new AC(); } catch (_) { audioCtx = null; }
        }
      }
    }
    if (!audioCtx) return;

    if (!masterGainNode && typeof audioCtx.createGain === "function") {
      masterGainNode = audioCtx.createGain();
      masterGainNode.gain.value = isMuted ? 0 : 1;
      masterGainNode.connect(audioCtx.destination);
    }
    if (audioCtx.state !== "running" && typeof audioCtx.resume === "function") {
      try { audioCtx.resume().catch(function () {}); } catch (_) {}
    }
    if (!scriptNode && typeof audioCtx.createScriptProcessor === "function") {
      try {
        var b = audioCtx.createBufferSource();
        b.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || AUDIO_RATE);
        b.connect(audioCtx.destination);
        b.start(0);
      } catch (_) {}
      scriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
      scriptNode.onaudioprocess = onAudioProcess;
      if (masterGainNode) scriptNode.connect(masterGainNode);
      else scriptNode.connect(audioCtx.destination);
      if (recDest) {
        try { scriptNode.connect(recDest); } catch (_) {}
      }
    }
  }

  if (typeof document !== "undefined" && document.addEventListener) {
    ["touchstart", "touchend", "click", "keydown", "mousedown"].forEach(function (ev) {
      document.addEventListener(ev, function () {
        if (!isMuted && (!scriptNode || (audioCtx && audioCtx.state !== "running"))) {
          activateAudio();
        }
      }, true);
    });
  }

  function renderFrame() {
    if (!emu || !imgData) return;
    var vPtr = emu.g_video();
    var vBytes = new Uint8Array(emu.memory.buffer, vPtr, VID_W * VID_H * 4);
    imgData.data.set(vBytes);

    if (rawCtx && uprightCtx && offscreenCtx) {
      rawCtx.putImageData(imgData, 0, 0);
      // orient=1 (vertical): rotate 90 CCW (270 deg) -> 224x400 upright
      uprightCtx.setTransform(0, -1, 1, 0, 0, VID_W);
      uprightCtx.imageSmoothingEnabled = false;
      uprightCtx.drawImage(rawCanvas, 0, 0);
      uprightCtx.setTransform(1, 0, 0, 1, 0, 0);

      // 3:4 街机 CRT 满屏零黑边绘制
      offscreenCtx.imageSmoothingEnabled = true;
      offscreenCtx.drawImage(uprightCanvas, 0, 0, OUT_W, OUT_H);
    }
  }

  var statePtr = 0;
  var stateAllocSize = 0;

  function saveNativeState() {
    var sz = emu.g_state_size();
    if (sz !== stateAllocSize) {
      if (statePtr) emu.g_free(statePtr);
      statePtr = emu.g_malloc(sz);
      stateAllocSize = sz;
    }
    emu.g_state_save(statePtr);
    return new Uint8Array(emu.memory.buffer, statePtr, sz).slice();
  }

  function loadNativeState(bytes) {
    var sz = emu.g_state_size();
    if (!bytes || bytes.length !== sz) throw new Error("存档长度不匹配");
    if (sz !== stateAllocSize) {
      if (statePtr) emu.g_free(statePtr);
      statePtr = emu.g_malloc(sz);
      stateAllocSize = sz;
    }
    new Uint8Array(emu.memory.buffer, statePtr, sz).set(bytes);
    emu.g_state_load(statePtr);
    clearAudioRing();
    renderFrame();
  }

  var padConfig = {
    stick: true,
    layout: "diamond",
    actions: [
      { id: "y", label: "左旋", key: "Y" },
      { id: "b", label: "射击", key: "B" },
      { id: "a", label: "手雷", key: "A" },
      { id: "x", label: "右旋", key: "X" }
    ]
  };

  var lastFrameTime = 0;
  var accumTime = 0;

  var core = {
    id: "arcade",
    name: "街机",
    pad: padConfig,

    video: function () {
      return { w: OUT_W, h: OUT_H };
    },

    source: function () {
      return offscreenCanvas;
    },

    boot: function (romData, host) {
      try {
        var createFn = (typeof window !== "undefined" && window.GGEMU_SNK_CREATE) ? window.GGEMU_SNK_CREATE : null;
        if (!createFn) throw new Error("SNK 街机内核未加载");

        var src = romData || (typeof window !== "undefined" ? (window.ROM_BUFFER || window.ROM_DATA || window.ROM_BASE64) : null);
        var romBytes = toUint8Array(src);
        if (!romBytes || romBytes.length < 16) throw new Error("街机 ROM 数据无效");
        var magic = String.fromCharCode(romBytes[0], romBytes[1], romBytes[2], romBytes[3]);
        if (magic !== "GGS1") throw new Error("街机 ROM 格式标识不匹配");

        emu = createFn({ wasi_snapshot_preview1: wasiImports });
        emu._initialize();

        var dv = new DataView(romBytes.buffer, romBytes.byteOffset, romBytes.byteLength);
        var romCount = dv.getUint32(4, true);
        var p = 8 + romCount * 8;
        for (var i = 0; i < romCount; i++) {
          var slotIdx = dv.getUint32(8 + i * 8, true);
          var sz = dv.getUint32(8 + i * 8 + 4, true);
          var ptr = emu.g_malloc(sz);
          new Uint8Array(emu.memory.buffer, ptr, sz).set(romBytes.subarray(p, p + sz));
          emu.g_addrom(ptr, sz, slotIdx);
          p += sz;
        }

        var drv = "gwarj";
        var pDrv = emu.g_malloc(drv.length + 1);
        var drvArr = new Uint8Array(emu.memory.buffer, pDrv, drv.length + 1);
        for (var j = 0; j < drv.length; j++) drvArr[j] = drv.charCodeAt(j);
        drvArr[drv.length] = 0;

        var rc = emu.g_init(AUDIO_RATE, pDrv);
        if (rc !== 0) throw new Error("驱动初始化失败 (" + rc + ")");

        VID_W = emu.g_width();
        VID_H = emu.g_height();
        frameIntervalMs = 100000 / emu.g_fps();
        rawCanvas.width = VID_W;
        rawCanvas.height = VID_H;
        uprightCanvas.width = VID_H;
        uprightCanvas.height = VID_W;
        imgData = rawCtx.createImageData(VID_W, VID_H);
        bezelPainted = false;

        // 跳过蓝屏硬件自检，直出格瓦拉高清开场肖像并分片继续预热投币
        for (var f = 0; f < 340; f++) {
          emu.g_frame(0);
        }
        renderFrame();
        emuFrameCount = 340;
        autoCoinStage = 0;
        autoCoinFrames = 0;
        pendingStartAfterBoot = false;
        initialCleanState = saveNativeState();
        isStarted = true;

        if (host && typeof host.onReady === "function") host.onReady();
      } catch (err) {
        isCrashed = true;
        if (host && typeof host.toast === "function") {
          host.toast("启动失败：" + (err && err.message ? err.message : err));
        }
        throw err;
      }
    },

    tick: function () {
      if (!isStarted || isCrashed || !emu) return;
      if (typeof document !== "undefined" && document.hidden) {
        lastFrameTime = 0;
        accumTime = 0;
        return;
      }
      var now = (typeof performance !== "undefined") ? performance.now() : Date.now();
      if (!lastFrameTime) {
        lastFrameTime = now;
        return;
      }

      // 分片过渡至可投币时机（f=730 之后）并自动投 2 枚币
      if (autoCoinStage === 0 && emuFrameCount < 730) {
        var step = 0;
        while (emuFrameCount < 730 && step < 24) {
          emu.g_frame(0);
          emuFrameCount++;
          step++;
        }
        if (emuFrameCount >= 730) {
          autoCoinStage = 1;
          autoCoinFrames = 0;
        }
        renderFrame();
        lastFrameTime = now;
        accumTime = 0;
        return;
      }

      var dt = Math.min(now - lastFrameTime, 250) * speedMultiplier;
      lastFrameTime = now;
      accumTime += dt;

      var maxSteps = 3 * speedMultiplier;
      var steps = 0;
      while (accumTime >= frameIntervalMs && steps < maxSteps) {
        accumTime -= frameIntervalMs;
        var mask = computeInputMask();
        if (autoCoinStage === 1) {
          if (autoCoinFrames < 8 || (autoCoinFrames >= 16 && autoCoinFrames < 24)) {
            mask |= 128; // 自动投 2 枚币
          }
          autoCoinFrames++;
          if (autoCoinFrames >= 30) {
            autoCoinStage = 2;
            initialCleanState = saveNativeState();
            if (pendingStartAfterBoot) {
              pendingStartAfterBoot = false;
              holdBuffer.start = 8;
            }
          }
        }
        emu.g_frame(mask);
        emuFrameCount++;
        for (var k in holdBuffer) {
          if (holdBuffer.hasOwnProperty(k) && holdBuffer[k] > 0) holdBuffer[k]--;
        }
        sampleAudio();
        steps++;
      }
      if (accumTime >= frameIntervalMs) accumTime = 0;
      if (steps > 0) renderFrame();
    },

    setButton: setButton,
    setSpeed: function (mul) { speedMultiplier = Math.max(1, Math.min(mul || 1, 5)); },
    setSpeedMultiplier: function (mul) { this.setSpeed(mul); },

    setMute: function (m) {
      isMuted = !!m;
      if (masterGainNode) masterGainNode.gain.value = isMuted ? 0 : 1;
      if (isMuted) clearAudioRing();
    },
    setMuted: function (m) { this.setMute(m); },
    isMuted: function () { return isMuted; },
    isMute: function () { return isMuted; },
    toggleMute: function () { this.setMute(!isMuted); return isMuted; },

    getCheats: function () {
      return [
        { id: "rapidFire", name: "连续射击", desc: "按住 B 键自动高频连射，不干扰 A 键手雷与战车", active: !!guideState.rapidFire },
        { id: "fastRotate", name: "点按步进转枪", desc: "放慢枪口步进旋转频率，方便精准微调瞄准角度", active: !!guideState.fastRotate }
      ];
    },

    setCheat: function (id, active) {
      if (typeof id === "boolean" || id === "all") {
        var on = (typeof id === "boolean") ? id : !!active;
        guideState.rapidFire = on;
        guideState.fastRotate = on;
        return;
      }
      if (guideState.hasOwnProperty(id)) {
        guideState[id] = !!active;
      }
    },

    connectRecordingAudio: function () {
      if (isMuted) return null;
      activateAudio();
      if (!audioCtx || !scriptNode || typeof audioCtx.createMediaStreamDestination !== "function") return null;
      try {
        if (!recDest) {
          recDest = audioCtx.createMediaStreamDestination();
          scriptNode.connect(recDest);
        }
        var tracks = recDest.stream.getAudioTracks();
        return tracks && tracks.length ? tracks[0] : null;
      } catch (_) {
        return null;
      }
    },

    getAudioNode: function () {
      return this.connectRecordingAudio();
    },

    audioDiag: function () {
      return { ok: audioCallbacks > 0 && !!audioCtx && audioCtx.state === "running", muted: isMuted };
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,

    reset: function () {
      if (!emu || !initialCleanState) return;
      for (var k in btnState) { if (btnState.hasOwnProperty(k)) btnState[k] = false; }
      for (var h in holdBuffer) { if (holdBuffer.hasOwnProperty(h)) holdBuffer[h] = 0; }
      rapidTick = 0;
      rotPulseTick = 0;
      pendingStartAfterBoot = false;
      loadNativeState(initialCleanState);
      for (var f = 0; f < 4; f++) emu.g_frame(0);
      renderFrame();
      lastFrameTime = 0;
      accumTime = 0;
      isCrashed = false;
      if (!isMuted) activateAudio();
    },

    exportState: function () {
      if (!isStarted || !emu) return null;
      var json = JSON.stringify({ v: 1, plat: "snk_gwarj", s: uint8ToBase64(saveNativeState()) });
      if (typeof window !== "undefined" && window.LZString && window.LZString.compressToBase64) {
        return window.LZString.compressToBase64(json);
      }
      return json;
    },

    importState: function (raw) {
      if (!emu || !raw) return false;
      try {
        var json = raw;
        if (typeof window !== "undefined" && window.LZString && window.LZString.decompressFromBase64) {
          var dec = window.LZString.decompressFromBase64(raw);
          if (dec) json = dec;
        }
        var obj = JSON.parse(json);
        if (!obj || obj.plat !== "snk_gwarj" || !obj.s) return false;
        loadNativeState(base64ToUint8(obj.s));
        autoCoinStage = 2;
        pendingStartAfterBoot = false;
        if (!isMuted) activateAudio();
        return true;
      } catch (_) {
        return false;
      }
    }
  };

  if (typeof window !== "undefined") window.GGEMU_CORE = core;
  if (typeof module !== "undefined" && module.exports) module.exports = core;
})();
