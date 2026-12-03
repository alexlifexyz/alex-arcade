/**
 * core.js - 世嘉 Mega Drive / Genesis 纯 JS (asm.js) 掌机通用内核适配器 (GGEMU_CORE)
 *
 * 架构特点:
 * 1. 基于 PicoDrive 纯 ES5 asm.js (无 WebAssembly 依赖)，100% 兼容小红书移动端沙盒与 iOS WKWebView
 * 2. 动态分辨率 (320x224 / 256x224 自动适配) + 宽屏防溢黑框 layoutConfig
 * 3. 现代 32768 环形缓冲区音频 + 线性插值重采样 + iOS 6 阶段破冰 + 四重静音锁 + 59s 录屏音频分流
 * 4. 标准 setButton 前缀规整契约 + 8 帧功能键防漏脉冲缓冲
 * 5. setSpeed / setSpeedMultiplier 3x 变速时间积分 + 自动降采样防爆音
 * 6. exportState / importState 配合 LZString 高效压缩即时存档与读档
 * 7. reset() 纯内存重启与秒开脉冲预热
 */
(function() {
  "use strict";

  var cfg = (typeof window !== "undefined" && window.GGEMU_CONFIG) ? window.GGEMU_CONFIG : {};
  var gameName = cfg.gameName || cfg.title || "世嘉游戏";
  var WARMUP_FRAMES = typeof cfg.warmupFrames === "number" ? cfg.warmupFrames : 60;
  var WARMUP_START_PULSES = !!cfg.warmupStartPulses;

  // 默认屏宽高 (MD H40)
  var curW = 320;
  var curH = 224;

  var offscreenCanvas = null;
  var offscreenCtx = null;
  var imgData = null;

  function ensureCanvasSize(w, h) {
    if (!offscreenCanvas && typeof document !== "undefined" && document.createElement) {
      offscreenCanvas = document.createElement("canvas");
      offscreenCanvas.width = w;
      offscreenCanvas.height = h;
      offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false });
    }
    if (offscreenCanvas && (offscreenCanvas.width !== w || offscreenCanvas.height !== h)) {
      offscreenCanvas.width = w;
      offscreenCanvas.height = h;
      imgData = null;
    }
    if (offscreenCtx && (!imgData || imgData.width !== w || imgData.height !== h)) {
      imgData = offscreenCtx.createImageData(w, h);
    }
    curW = w;
    curH = h;
  }

  ensureCanvasSize(curW, curH);

  // 核心句柄
  var M = null;
  var api = {};
  var BTN = {};
  var isBooted = false;
  var bootPending = false;
  var pendingHost = null;
  var speedMultiplier = 1;
  var lastTime = 0;
  var frameAccumulator = 0;
  var targetFrameMs = 1000 / 60;

  // 按键与 8 帧防漏缓冲
  var rawButtons = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, c: false, x: false, y: false, z: false,
    l: false, r: false, start: false, select: false, mode: false
  };
  var holdBuffer = { start: 0, select: 0 };
  var rawButtonsP2 = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, c: false, x: false, y: false, z: false,
    l: false, r: false, start: false, select: false, mode: false
  };
  var holdBufferP2 = { start: 0, select: 0 };

  // ==========================================
  // 现代 32768 环形缓冲区 (Ring Buffer) 音频架构
  // ==========================================
  var RING_SIZE = 32768;
  var ringL = new Float32Array(RING_SIZE);
  var ringR = new Float32Array(RING_SIZE);
  var audioWritePtr = 0;
  var audioReadPtr = 0.0;
  var MD_SAMPLE_RATE = 44100;

  var audioCtx = null;
  var audioScriptNode = null;
  var masterGainNode = null;
  var mediaStreamDest = null;
  var isMute = false;
  var primeCount = 0;
  var audioCallbacks = 0;

  try {
    if (typeof localStorage !== "undefined") {
      var savedSet = localStorage.getItem("ggemu_settings");
      if (savedSet) {
        var parsedSet = JSON.parse(savedSet);
        if (parsedSet && typeof parsedSet.sound === "boolean") {
          isMute = !parsedSet.sound;
        }
      }
    }
  } catch (_) {}

  function availableSamples() {
    var rFloor = Math.floor(audioReadPtr);
    return (audioWritePtr - rFloor + RING_SIZE) & (RING_SIZE - 1);
  }

  function clearAudioRing() {
    audioReadPtr = audioWritePtr;
    ringL.fill(0);
    ringR.fill(0);
  }

  function pushAudioSamples(audioData) {
    if (!audioData || !audioData.length || isMute) return;
    var samples = audioData.length >> 1;
    var stride = speedMultiplier > 1 ? Math.floor(speedMultiplier) : 1;
    // 防止写入积压过长产生延迟
    if (availableSamples() > 14000) return;

    for (var i = 0; i < samples; i += stride) {
      ringL[audioWritePtr] = audioData[i << 1] / 32768.0;
      ringR[audioWritePtr] = audioData[(i << 1) + 1] / 32768.0;
      audioWritePtr = (audioWritePtr + 1) & (RING_SIZE - 1);
    }
  }

  if (typeof window !== "undefined") {
    window.GENESIS_AUDIO_HOOK = pushAudioSamples;
  }

  function onAudioProcess(e) {
    audioCallbacks++;
    var outL = e.outputBuffer.getChannelData(0);
    var outR = e.outputBuffer.getChannelData(1);
    var len = outL.length;

    // 四重静音锁第 3 重：回调函数内绝对零输出
    if (isMute) {
      for (var z = 0; z < len; z++) {
        outL[z] = 0.0;
        outR[z] = 0.0;
      }
      return;
    }

    var hostRate = (audioCtx && audioCtx.sampleRate) ? audioCtx.sampleRate : 44100;
    var step = MD_SAMPLE_RATE / hostRate;

    for (var i = 0; i < len; i++) {
      if (availableSamples() < 2) {
        outL[i] = 0.0;
        outR[i] = 0.0;
        continue;
      }
      var idx0 = Math.floor(audioReadPtr) & (RING_SIZE - 1);
      var idx1 = (idx0 + 1) & (RING_SIZE - 1);
      var frac = audioReadPtr - Math.floor(audioReadPtr);
      outL[i] = ringL[idx0] + (ringL[idx1] - ringL[idx0]) * frac;
      outR[i] = ringR[idx0] + (ringR[idx1] - ringR[idx0]) * frac;

      audioReadPtr += step;
      if (audioReadPtr >= RING_SIZE) audioReadPtr -= RING_SIZE;
    }
  }

  function ensureAudioSession() {
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}
    try {
      if (typeof window !== "undefined" && window.xhs && window.xhs.setInnerAudioOption) {
        window.xhs.setInnerAudioOption({ obeyMuteSwitch: false });
      }
    } catch (_) {}
  }

  function activateAudio() {
    // 四重静音锁第 4 重：静音状态下绝对拒绝手势唤醒通电
    if (isMute) return;
    if (typeof window === "undefined") return;
    ensureAudioSession();

    if (audioCtx && audioCtx.state === "closed") {
      audioCtx = null;
      audioScriptNode = null;
      masterGainNode = null;
    }

    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        audioCtx = new AC();
      } catch (_) {
        audioCtx = null;
        return;
      }
    }

    if (!masterGainNode) {
      masterGainNode = audioCtx.createGain();
      masterGainNode.gain.value = isMute ? 0.0 : 1.0;
      masterGainNode.connect(audioCtx.destination);
    }

    if (audioCtx.state !== "running") {
      try { audioCtx.resume(); } catch (_) {}
    }

    // 6 阶段 iOS WebKit DAC 破冰脉冲
    if (primeCount < 6) {
      primeCount++;
      try {
        var bSrc = audioCtx.createBufferSource();
        bSrc.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate);
        bSrc.connect(masterGainNode);
        if (bSrc.start) bSrc.start(0);
      } catch (_) {}
    }

    if (!audioScriptNode && typeof audioCtx.createScriptProcessor === "function") {
      audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
      audioScriptNode.onaudioprocess = onAudioProcess;
      audioScriptNode.connect(masterGainNode);
      audioReadPtr = audioWritePtr;
    }
  }

  if (typeof document !== "undefined" && document.addEventListener) {
    ["touchstart", "touchend", "click", "keydown"].forEach(function(evt) {
      document.addEventListener(evt, function() {
        if (!isMute && (!audioScriptNode || primeCount < 6 || (audioCtx && audioCtx.state !== "running"))) {
          activateAudio();
        }
      }, true);
    });
  }

  // 键盘快捷映射 (配合全屏直控与桌面测试)
  var KEY_MAP = {
    38: "up", 87: "up",
    40: "down", 83: "down",
    37: "left", 65: "left",
    39: "right", 68: "right",
    74: "a",    // J -> A
    75: "b",    // K -> B
    76: "x",    // L -> X (MD C)
    85: "y",    // U -> Y (MD C)
    13: "start",
    16: "select"
  };

  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("keydown", function(ev) {
      var mapped = KEY_MAP[ev.keyCode];
      if (mapped && coreInstance) {
        coreInstance.setButton(mapped, true);
        if (ev.preventDefault) ev.preventDefault();
      }
    });
    window.addEventListener("keyup", function(ev) {
      var mapped = KEY_MAP[ev.keyCode];
      if (mapped && coreInstance) {
        coreInstance.setButton(mapped, false);
        if (ev.preventDefault) ev.preventDefault();
      }
    });
  }

  function computeMaskFrom(btns, hb) {
    var mask = 0;
    if (btns.up) mask |= BTN.UP;
    if (btns.down) mask |= BTN.DOWN;
    if (btns.left) mask |= BTN.LEFT;
    if (btns.right) mask |= BTN.RIGHT;
    if (btns.b) mask |= BTN.C;
    if (btns.a) mask |= BTN.B;
    if (btns.x) mask |= BTN.A;
    if (btns.y || btns.c || btns.l || btns.r) mask |= BTN.MODE;
    if (btns.start || hb.start > 0) mask |= BTN.START;
    if (btns.select || btns.mode || hb.select > 0) mask |= BTN.MODE;
    return mask;
  }

  function computeInputMask() { return computeMaskFrom(rawButtons, holdBuffer); }
  function computeInputMaskP2() { return computeMaskFrom(rawButtonsP2, holdBufferP2); }

  function tickHoldBuffers() {
    if (holdBuffer.start > 0) holdBuffer.start--;
    if (holdBuffer.select > 0) holdBuffer.select--;
    if (holdBufferP2.start > 0) holdBufferP2.start--;
    if (holdBufferP2.select > 0) holdBufferP2.select--;
  }

  function renderFrame() {
    if (!isBooted || !M || !offscreenCtx) return;
    var w = api.getVideoW();
    var h = api.getVideoH();
    if (w <= 0 || h <= 0) return;

    ensureCanvasSize(w, h);
    var ptr = api.getVideoBuf();
    if (!ptr) return;

    var pixels = imgData.data;
    var heap16 = M.HEAPU16;
    var base = ptr >> 1;
    var total = w * h;

    for (var i = 0; i < total; i++) {
      var px = heap16[base + i];
      var d = i << 2;
      pixels[d] = ((px >> 11) & 0x1f) << 3;
      pixels[d + 1] = ((px >> 5) & 0x3f) << 2;
      pixels[d + 2] = (px & 0x1f) << 3;
      pixels[d + 3] = 255;
    }

    offscreenCtx.putImageData(imgData, 0, 0);
  }

  function runWarmupFrames() {
    for (var f = 1; f <= WARMUP_FRAMES; f++) {
      var m = 0;
      if (WARMUP_START_PULSES) {
        if ((f >= 30 && f <= 35) || (f >= 90 && f <= 95) || (f >= 150 && f <= 155) || (f >= 210 && f <= 215)) {
          m = BTN.START;
        }
      }
      api.setInput(0, m);
      api.setInput(1, 0);
      api.runFrame();
    }
    api.setInput(0, 0);
    renderFrame();
  }

  function getRomBytes(romArg) {
    if (romArg instanceof ArrayBuffer) return new Uint8Array(romArg);
    if (romArg && romArg.buffer instanceof ArrayBuffer) return new Uint8Array(romArg.buffer, romArg.byteOffset, romArg.byteLength);
    if (typeof window !== "undefined") {
      if (window.ROM_BUFFER instanceof ArrayBuffer) return new Uint8Array(window.ROM_BUFFER);
      if (window.ROM_DATA instanceof ArrayBuffer) return new Uint8Array(window.ROM_DATA);
      if (typeof window.ROM_BASE64 === "string") {
        var bStr = window.atob(window.ROM_BASE64);
        var arr = new Uint8Array(bStr.length);
        for (var i = 0; i < bStr.length; i++) arr[i] = bStr.charCodeAt(i);
        return arr;
      }
    }
    return null;
  }

  function bytesToBase64(bytes) {
    var bin = "";
    var chunk = 32768;
    for (var i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    if (typeof window !== "undefined" && typeof window.btoa === "function") {
      return window.btoa(bin);
    }
    return Buffer.from(bytes).toString("base64");
  }

  function base64ToBytes(b64) {
    if (typeof window !== "undefined" && typeof window.atob === "function") {
      var bin = window.atob(b64);
      var out = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(b64, "base64"));
  }

  function finishBoot(romArg, host) {
    try {
      M = (typeof window !== "undefined" && window.GenesisModule) ? window.GenesisModule : null;
      if (!M) throw new Error("MD 内核模块未加载");

      api = {
        init: M.cwrap("pico_init", "number", []),
        getRomBuf: M.cwrap("pico_get_rom_buffer", "number", ["number"]),
        loadRom: M.cwrap("pico_load_rom", "number", ["string"]),
        reset: M.cwrap("pico_reset", null, []),
        setInput: M.cwrap("pico_set_input", null, ["number", "number"]),
        runFrame: M.cwrap("pico_run_frame", null, []),
        getVideoBuf: M.cwrap("pico_get_video_buffer", "number", []),
        getVideoW: M.cwrap("pico_get_video_width", "number", []),
        getVideoH: M.cwrap("pico_get_video_height", "number", []),
        isPal: M.cwrap("pico_is_pal", "number", []),
        stateSave: M.cwrap("pico_state_save", "number", []),
        stateLoad: M.cwrap("pico_state_load", "number", []),
        getStateBuf: M.cwrap("pico_get_state_buffer", "number", []),
        getStateSize: M.cwrap("pico_get_state_size", "number", []),
        getStateLoadBuf: M.cwrap("pico_get_state_load_buffer", "number", ["number"])
      };

      BTN = {
        UP: M.ccall("pico_get_button_up", "number", [], []),
        DOWN: M.ccall("pico_get_button_down", "number", [], []),
        LEFT: M.ccall("pico_get_button_left", "number", [], []),
        RIGHT: M.ccall("pico_get_button_right", "number", [], []),
        A: M.ccall("pico_get_button_a", "number", [], []),
        B: M.ccall("pico_get_button_b", "number", [], []),
        C: M.ccall("pico_get_button_c", "number", [], []),
        START: M.ccall("pico_get_button_start", "number", [], []),
        MODE: M.ccall("pico_get_button_mode", "number", [], [])
      };

      if (!api.init()) throw new Error("pico_init 初始化失败");

      var romBytes = getRomBytes(romArg);
      if (!romBytes || !romBytes.length) throw new Error("未找到有效 MD ROM 数据");

      var romPtr = api.getRomBuf(romBytes.length);
      if (!romPtr) throw new Error("分配 ROM 缓冲区失败");
      M.HEAPU8.set(romBytes, romPtr);

      if (!api.loadRom((cfg.gameId || "game") + ".md")) {
        throw new Error("加载 MD 卡带失败");
      }

      targetFrameMs = api.isPal() ? (1000 / 50) : (1000 / 60);
      isBooted = true;
      bootPending = false;

      // 清掉初始杂音并预热秒开大标题
      runWarmupFrames();
      clearAudioRing();
      lastTime = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
      frameAccumulator = 0;

      if (host && typeof host.onReady === "function") host.onReady();
    } catch (err) {
      bootPending = false;
      console.error("[MD CORE] boot error:", err);
      if (host && typeof host.toast === "function") {
        host.toast("启动失败: " + (err && err.message ? err.message : err));
      }
    }
  }

  var padConfig = {
    name: gameName,
    layout: "diamond",
    stick: false,
    layoutConfig: {
      screenInset: 22,
      bezelInset: 10,
      bezelAbove: 72,
      band: 48,
      topPad: 14
    },
    actions: [
      { id: "btn-b", key: "B", label: "跳跃", color: "yellow" },
      { id: "btn-a", key: "A", label: "射击", color: "red" },
      { id: "btn-x", key: "X", label: "切枪", color: "green" },
      { id: "btn-y", key: "Y", label: "锁定", color: "blue" }
    ],
    capsules: [
      { id: "btn-select", label: "选择" },
      { id: "btn-start", label: "开始" }
    ],
    shoulders: [
      { id: "btn-l", label: "L" },
      { id: "btn-r", label: "R" }
    ]
  };

  var coreInstance = {
    id: "md",
    name: "世嘉五代",
    pad: padConfig,

    video: function() {
      return { w: curW, h: curH };
    },

    source: function() {
      return offscreenCanvas;
    },

    boot: function(romArg, host) {
      if (isBooted) {
        if (host && typeof host.onReady === "function") host.onReady();
        return;
      }
      pendingHost = host || null;
      if (typeof window !== "undefined" && window.picoRuntimeReady) {
        finishBoot(romArg, pendingHost);
      } else if (!bootPending) {
        bootPending = true;
        var origReady = (typeof window !== "undefined") ? window.onPicoReady : null;
        if (typeof window !== "undefined") {
          window.onPicoReady = function() {
            if (typeof origReady === "function") {
              try { origReady(); } catch (_) {}
            }
            if (!isBooted) finishBoot(romArg, pendingHost);
          };
        }
      }
    },

    tick: function() {
      if (!isBooted) return;
      if (typeof document !== "undefined" && document.hidden) {
        lastTime = 0;
        frameAccumulator = 0;
        return;
      }
      var now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
      if (!lastTime) {
        lastTime = now;
        return;
      }
      var dt = Math.min(now - lastTime, 250) * speedMultiplier;
      lastTime = now;
      frameAccumulator += dt;

      var maxSteps = Math.max(3, Math.ceil(3 * speedMultiplier));
      var steps = 0;
      while (frameAccumulator >= targetFrameMs && steps < maxSteps) {
        api.setInput(0, computeInputMask());
        api.setInput(1, computeInputMaskP2());
        api.runFrame();
        tickHoldBuffers();
        frameAccumulator -= targetFrameMs;
        steps++;
      }
      if (frameAccumulator >= targetFrameMs) frameAccumulator = 0;
      if (steps > 0) renderFrame();
    },

    setButton: function(btnId, pressed, player) {
      activateAudio();
      var isP2 = (player === 2 || String(btnId || "").startsWith("p2_"));
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "").replace(/^p[12]_/, "");
      var target = isP2 ? rawButtonsP2 : rawButtons;
      var hb = isP2 ? holdBufferP2 : holdBuffer;
      target[norm] = !!pressed;
      if (pressed && (norm === "start" || norm === "select")) {
        hb[norm] = 8;
      }
    },

    setSpeed: function(mult) {
      var n = Number(mult);
      speedMultiplier = (n && n > 1) ? Math.min(n, 6) : 1;
    },

    setSpeedMultiplier: function(mult) {
      coreInstance.setSpeed(mult);
    },

    setMute: function(muted) {
      isMute = !!muted;
      if (masterGainNode && audioCtx) {
        masterGainNode.gain.setValueAtTime(isMute ? 0.0 : 1.0, audioCtx.currentTime || 0);
      }
      if (isMute) {
        clearAudioRing();
      } else {
        activateAudio();
      }
    },

    isMuted: function() {
      return isMute;
    },

    isMute: function() {
      return isMute;
    },

    setMuted: function(muted) {
      coreInstance.setMute(muted);
    },

    toggleMute: function() {
      coreInstance.setMute(!isMute);
      return isMute;
    },

    getSpeed: function() {
      return speedMultiplier;
    },

    getSpeedMultiplier: function() {
      return speedMultiplier;
    },

    toggleSpeed: function() {
      coreInstance.setSpeed(speedMultiplier === 1 ? 3 : 1);
      return speedMultiplier;
    },

    buttonDown: function(btnId) {
      coreInstance.setButton(btnId, true);
    },

    buttonUp: function(btnId) {
      coreInstance.setButton(btnId, false);
    },

    getAudioNode: function() {
      return coreInstance.connectRecordingAudio();
    },

    saveState: function() {
      return coreInstance.exportState();
    },

    loadState: function(raw) {
      return coreInstance.importState(raw);
    },

    ensureFocus: function() {
      if (typeof window !== "undefined" && typeof window.focus === "function") { try { window.focus(); } catch (_) {} }
    },

    activateAudio: activateAudio,

    resumeAudio: function() {
      if (!isMute && audioCtx && audioCtx.state !== "running") {
        try { audioCtx.resume(); } catch (_) {}
      }
    },

    connectRecordingAudio: function() {
      activateAudio();
      if (!audioCtx || !audioScriptNode || typeof audioCtx.createMediaStreamDestination !== "function") {
        return null;
      }
      try {
        if (!mediaStreamDest) {
          mediaStreamDest = audioCtx.createMediaStreamDestination();
          audioScriptNode.connect(mediaStreamDest);
        }
        var tracks = mediaStreamDest.stream.getAudioTracks();
        return tracks && tracks.length ? tracks[0] : null;
      } catch (_) {
        return null;
      }
    },

    audioDiag: function() {
      return {
        ok: audioCallbacks > 0 && !!audioCtx && audioCtx.state === "running",
        contextState: audioCtx ? audioCtx.state : "none",
        sampleRate: audioCtx ? audioCtx.sampleRate : 0,
        callbacks: audioCallbacks,
        primes: primeCount,
        isMute: isMute
      };
    },

    exportState: function() {
      if (!isBooted) return null;
      try {
        if (!api.stateSave()) return null;
        var ptr = api.getStateBuf();
        var size = api.getStateSize();
        if (!ptr || size <= 0) return null;
        var bytes = new Uint8Array(M.HEAPU8.buffer, ptr, size);
        var b64 = bytesToBase64(bytes);
        var payload = JSON.stringify({ v: 1, sys: "md", s: b64 });
        var LZ = (typeof window !== "undefined" && window.LZString) ? window.LZString : null;
        if (LZ && typeof LZ.compressToUTF16 === "function") {
          return LZ.compressToUTF16(payload);
        }
        return payload;
      } catch (e) {
        console.error("[MD STATE] export error:", e);
        return null;
      }
    },

    importState: function(raw) {
      if (!isBooted || !raw) return false;
      try {
        var jsonStr = raw;
        var LZ = (typeof window !== "undefined" && window.LZString) ? window.LZString : null;
        if (LZ && typeof LZ.decompressFromUTF16 === "function") {
          var dec = LZ.decompressFromUTF16(raw);
          if (dec && dec.charAt(0) === "{") jsonStr = dec;
        }
        var obj = JSON.parse(jsonStr);
        if (!obj || obj.sys !== "md" || !obj.s) return false;
        var bytes = base64ToBytes(obj.s);
        var ptr = api.getStateLoadBuf(bytes.length);
        if (!ptr) return false;
        M.HEAPU8.set(bytes, ptr);
        var ok = api.stateLoad();
        if (ok) {
          clearAudioRing();
          renderFrame();
        }
        return !!ok;
      } catch (e) {
        console.error("[MD STATE] import error:", e);
        return false;
      }
    },

    reset: function() {
      if (!isBooted) return;
      Object.keys(rawButtons).forEach(function(k) { rawButtons[k] = false; });
      Object.keys(rawButtonsP2).forEach(function(k) { rawButtonsP2[k] = false; });
      holdBuffer.start = 0;
      holdBuffer.select = 0;
      holdBufferP2.start = 0;
      holdBufferP2.select = 0;
      api.reset();
      runWarmupFrames();
      clearAudioRing();
      frameAccumulator = 0;
      lastTime = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    }
  };

  if (typeof window !== "undefined") {
    window.GGEMU_CORE = coreInstance;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = coreInstance;
  }
})();
