// 打鸭子 (Duck Hunt NES Zapper) 核心适配器 (GGEMU_CORE for JSNES)
// 遵循 AGENTS.md 规范：三款可选新掌机外壳 + 屏枪直触点射 (Zapper) + 32768 环形缓冲区音频 + 59s 立体声录屏分流 + 纯内存复位 + 四重静音锁
(function() {
  "use strict";

  var NES_W = 256;
  var NES_H = 240;
  var FPS = 60;
  var FRAME_MS = 1000 / FPS;

  var offscreenCanvas = null;
  var offscreenCtx = null;
  var imgData = null;
  var pixelBuf = null;

  if (typeof document !== "undefined" && document.createElement) {
    offscreenCanvas = document.createElement("canvas");
    offscreenCanvas.width = NES_W;
    offscreenCanvas.height = NES_H;
    offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false });
    if (offscreenCtx && offscreenCtx.createImageData) {
      imgData = offscreenCtx.createImageData(NES_W, NES_H);
      pixelBuf = new Uint32Array(imgData.data.buffer);
    }
  }

  var nes = null;
  var isBooted = false;
  var isPaused = false;
  var isMute = false;
  var speedMultiplier = 1;
  var rawBinRom = "";

  var holdBuffer = { start: 0, select: 0 };
  var rawButtons = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, select: false, start: false
  };

  // Zapper 光枪状态、准星坐标与 4 帧扣动扳机保持缓冲 (防止移动端 15ms 瞬时轻触漏帧)
  var zapperDown = false;
  var zapperHoldFrames = 0;
  var aimX = 0.5;
  var aimY = 0.42;
  var aimHoldMs = 0;
  var stickAxisX = 0;
  var stickAxisY = 0;
  var shotSeq = 0;
  var fireButtons = { a: false, b: false, x: false, y: false, l: false, r: false };

  function clamp01(v) {
    var n = Number(v);
    if (!isFinite(n)) return 0.5;
    return n < 0 ? 0 : (n > 1 ? 1 : n);
  }

  var NES_BTN = {
    a: 0,
    b: 1,
    x: 0,
    y: 1,
    l: 2,
    r: 3,
    select: 2,
    start: 3,
    up: 4,
    down: 5,
    left: 6,
    right: 7
  };

  // 32768 环形缓冲区音频
  var AUDIO_BUF_SIZE = 32768;
  var sampleBufL = new Float32Array(AUDIO_BUF_SIZE);
  var sampleBufR = new Float32Array(AUDIO_BUF_SIZE);
  var audioWritePtr = 0;
  var audioReadPtr = 0;

  var audioCtx = null;
  var audioScriptNode = null;
  var audioMasterGain = null;
  var recDestNode = null;
  var audioPrimes = 0;

  function handleAudioSample(left, right) {
    if (isMute) return;
    var nextW = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
    if (nextW === audioReadPtr) return;
    sampleBufL[audioWritePtr] = left;
    sampleBufR[audioWritePtr] = right;
    audioWritePtr = nextW;
  }

  function audioAvailable() {
    return (audioWritePtr - audioReadPtr) & (AUDIO_BUF_SIZE - 1);
  }

  function onAudioProcess(e) {
    var outL = e.outputBuffer.getChannelData(0);
    var outR = e.outputBuffer.getChannelData(1);
    var count = outL.length;

    if (isMute || !isBooted) {
      outL.fill(0);
      outR.fill(0);
      return;
    }

    var avail = audioAvailable();
    if (avail < count) {
      for (var i = 0; i < count; i++) {
        if (audioReadPtr !== audioWritePtr) {
          outL[i] = sampleBufL[audioReadPtr];
          outR[i] = sampleBufR[audioReadPtr];
          audioReadPtr = (audioReadPtr + 1) & (AUDIO_BUF_SIZE - 1);
        } else {
          outL[i] = 0;
          outR[i] = 0;
        }
      }
      return;
    }

    for (var j = 0; j < count; j++) {
      outL[j] = sampleBufL[audioReadPtr];
      outR[j] = sampleBufR[audioReadPtr];
      audioReadPtr = (audioReadPtr + 1) & (AUDIO_BUF_SIZE - 1);
    }
  }

  function initAudioContext() {
    if (audioCtx) return;
    var AC = typeof window !== "undefined" ? (window.AudioContext || window.webkitAudioContext) : null;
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
      if (audioCtx.createGain) {
        audioMasterGain = audioCtx.createGain();
        audioMasterGain.gain.value = isMute ? 0 : 1;
      }
      if (audioScriptNode) {
        audioScriptNode.onaudioprocess = onAudioProcess;
        if (audioMasterGain) {
          audioScriptNode.connect(audioMasterGain);
          audioMasterGain.connect(audioCtx.destination);
        } else {
          audioScriptNode.connect(audioCtx.destination);
        }
      }
    } catch (e) {
      console.warn("[NES AUDIO] initAudioContext failed:", e);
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
    if (audioMasterGain) audioMasterGain.gain.value = isMute ? 0 : 1;
    if (audioCtx && (audioCtx.state === "suspended" || audioCtx.state === "interrupted")) {
      audioCtx.resume().catch(function() {});
    }
    if (audioCtx && audioPrimes < 5) {
      audioPrimes++;
      try {
        var dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || 44100);
        dummy.connect(audioCtx.destination);
        dummy.start(0);
      } catch (_) {}
    }
  }

  function connectRecordingAudio() {
    activateAudio();
    if (!audioCtx) initAudioContext();
    if (!audioCtx) return null;
    try {
      if (!recDestNode && typeof audioCtx.createMediaStreamDestination === "function") {
        recDestNode = audioCtx.createMediaStreamDestination();
        if (audioScriptNode) audioScriptNode.connect(recDestNode);
      }
      if (recDestNode && recDestNode.stream) {
        var tracks = recDestNode.stream.getAudioTracks();
        if (tracks && tracks.length > 0) return tracks[0];
      }
    } catch (err) {
      console.warn("[NES AUDIO] connectRecordingAudio error:", err);
    }
    return null;
  }

  function audioDiag() {
    return {
      audioCtxState: audioCtx ? audioCtx.state : "none",
      sampleRate: audioCtx ? audioCtx.sampleRate : 0,
      audioPrimes: audioPrimes,
      writePtr: audioWritePtr,
      readPtr: audioReadPtr,
      isMute: isMute,
      available: audioAvailable()
    };
  }

  function renderVideoFrame(frameBuffer) {
    if (!pixelBuf || !offscreenCtx || !imgData) return;
    for (var i = 0; i < 61440; i++) {
      pixelBuf[i] = 0xFF000000 | frameBuffer[i];
    }
    offscreenCtx.putImageData(imgData, 0, 0);
  }

  function toBinaryString(data) {
    if (!data) return "";
    if (typeof data === "string") {
      try {
        var decoded = atob(data);
        if (decoded.indexOf("NES") === 0) return decoded;
      } catch (_) {}
      return data;
    }
    var u8 = null;
    if (data instanceof Uint8Array) u8 = data;
    else if (data && data.buffer instanceof ArrayBuffer) u8 = new Uint8Array(data.buffer);
    else if (data instanceof ArrayBuffer) u8 = new Uint8Array(data);
    if (u8) {
      var str = "";
      var CHUNK = 0x8000;
      for (var i = 0; i < u8.length; i += CHUNK) {
        str += String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK));
      }
      return str;
    }
    return "";
  }

  function warmupTitle() {
    for (var f = 0; f < 65; f++) {
      nes.frame();
    }
    audioReadPtr = audioWritePtr;
  }

  function boot(romInput, host) {
    if (isBooted && nes) {
      if (host && typeof host.onReady === "function") host.onReady();
      return;
    }

    var src = romInput || (typeof window !== "undefined" ? (window.ROM_BUFFER || window.ROM_DATA) : null);
    rawBinRom = toBinaryString(src);
    if (!rawBinRom || rawBinRom.length < 1000) {
      console.error("[NES CORE] ROM 数据缺失或无效");
      return;
    }

    var NESClass = (typeof window !== "undefined" && window.NES_MODULE && window.NES_MODULE.default)
      ? window.NES_MODULE.default : null;
    if (!NESClass) {
      console.error("[NES CORE] NES_MODULE 未加载");
      return;
    }

    initAudioContext();
    nes = new NESClass({
      onFrame: renderVideoFrame,
      onAudioSample: handleAudioSample,
      sampleRate: audioCtx ? audioCtx.sampleRate : 44100
    });
    nes.loadROM(rawBinRom);
    warmupTitle();
    aimX = 0.5;
    aimY = 0.42;
    aimHoldMs = 0;
    stickAxisX = 0;
    stickAxisY = 0;
    syncZapperMove();
    isBooted = true;
    console.log("[NES CORE] 打鸭子 NES 光枪引擎加载就绪");

    if (host && typeof host.toast === "function") {
      setTimeout(function() {
        host.toast("方向键/重力瞄准，A/B开枪，也可点屏");
      }, 400);
    }
    if (host && typeof host.onReady === "function") {
      host.onReady();
    }
  }

  function reset() {
    if (!rawBinRom) return;
    var NESClass = (typeof window !== "undefined" && window.NES_MODULE && window.NES_MODULE.default)
      ? window.NES_MODULE.default : null;
    if (!NESClass) return;

    nes = new NESClass({
      onFrame: renderVideoFrame,
      onAudioSample: handleAudioSample,
      sampleRate: audioCtx ? audioCtx.sampleRate : 44100
    });
    nes.loadROM(rawBinRom);
    holdBuffer.start = 0;
    holdBuffer.select = 0;
    zapperDown = false;
    zapperHoldFrames = 0;
    aimX = 0.5;
    aimY = 0.42;
    aimHoldMs = 0;
    stickAxisX = 0;
    stickAxisY = 0;
    for (var k in rawButtons) rawButtons[k] = false;
    for (var fb in fireButtons) fireButtons[fb] = false;
    warmupTitle();
    syncZapperMove();
    activateAudio();
    console.log("[NES CORE] 纯内存复位成功");
  }

  var lastTime = 0;
  var accumulator = 0;

  function tick() {
    if (!isBooted || !nes || isPaused) return;
    var now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!lastTime) lastTime = now;

    var rawDt = Math.min(Math.max(0, now - lastTime), 250);
    var dt = rawDt * speedMultiplier;
    lastTime = now;
    accumulator += dt;

    // 方向键 / 摇杆平滑驱动狙击准星（独立于 3x 倍速，保证手感和精准度）
    var moveDt = Math.min(rawDt, 50);
    if (moveDt > 0) {
      var vx = 0;
      var vy = 0;
      if (Math.abs(stickAxisX) > 0.05 || Math.abs(stickAxisY) > 0.05) {
        vx = Math.max(-1, Math.min(1, stickAxisX));
        vy = Math.max(-1, Math.min(1, stickAxisY));
      } else {
        vx = (rawButtons.right ? 1 : 0) - (rawButtons.left ? 1 : 0);
        vy = (rawButtons.down ? 1 : 0) - (rawButtons.up ? 1 : 0);
        if (vx !== 0 && vy !== 0) {
          vx *= 0.70710678;
          vy *= 0.70710678;
        }
      }
      if (vx !== 0 || vy !== 0) {
        aimHoldMs = Math.min(260, aimHoldMs + moveDt);
        var speed = 0.58 + 0.52 * (aimHoldMs / 260);
        aimX = clamp01(aimX + vx * speed * (moveDt / 1000));
        aimY = clamp01(aimY + vy * speed * (moveDt / 1000));
        syncZapperMove();
      } else {
        aimHoldMs = 0;
      }
    }

    var maxSteps = 4 * speedMultiplier;
    var steps = 0;

    while (accumulator >= FRAME_MS && steps < maxSteps) {
      if (holdBuffer.start > 0) {
        nes.buttonDown(1, NES_BTN.start);
        holdBuffer.start--;
        if (holdBuffer.start === 0 && !rawButtons.start) {
          nes.buttonUp(1, NES_BTN.start);
        }
      }
      if (holdBuffer.select > 0) {
        nes.buttonDown(1, NES_BTN.select);
        holdBuffer.select--;
        if (holdBuffer.select === 0 && !rawButtons.select) {
          nes.buttonUp(1, NES_BTN.select);
        }
      }

      if (zapperHoldFrames > 0) {
        nes.zapperFireDown();
        zapperHoldFrames--;
        if (zapperHoldFrames === 0 && !zapperDown) {
          nes.zapperFireUp();
        }
      } else if (!zapperDown) {
        nes.zapperFireUp();
      }

      nes.frame();
      accumulator -= FRAME_MS;
      steps++;
    }
  }

  function toZapperXY(nx, ny) {
    var x = Math.max(0, Math.min(255, Math.round((Number(nx) || 0) * 255)));
    var y = Math.max(0, Math.min(239, Math.round((Number(ny) || 0) * 239)));
    return { x: x, y: y };
  }

  function syncZapperMove() {
    if (!nes) return;
    var pt = toZapperXY(aimX, aimY);
    nes.zapperMove(pt.x, pt.y);
  }

  function zapperAim(nx, ny) {
    aimX = clamp01(nx);
    aimY = clamp01(ny);
    syncZapperMove();
  }

  function zapper(nx, ny, isDown) {
    if (!nes) return;
    activateAudio();
    if (isDown) {
      if (nx !== undefined && ny !== undefined) {
        aimX = clamp01(nx);
        aimY = clamp01(ny);
      }
      syncZapperMove();
      zapperDown = true;
      zapperHoldFrames = 4;
      shotSeq++;
      nes.zapperFireDown();
    } else {
      zapperDown = false;
      if (zapperHoldFrames === 0) {
        nes.zapperFireUp();
      }
    }
  }

  function setButton(btnId, pressed) {
    if (!btnId) return;
    activateAudio();
    var norm = String(btnId).toLowerCase().replace(/^btn-/, "");
    var isDown = !!pressed;

    if (norm === "start") {
      rawButtons.start = isDown;
      if (isDown) holdBuffer.start = 8;
      if (nes) {
        if (isDown) nes.buttonDown(1, NES_BTN.start);
        else if (holdBuffer.start === 0) nes.buttonUp(1, NES_BTN.start);
      }
      return;
    }

    if (norm === "select") {
      rawButtons.select = isDown;
      if (isDown) holdBuffer.select = 8;
      if (nes) {
        if (isDown) nes.buttonDown(1, NES_BTN.select);
        else if (holdBuffer.select === 0) nes.buttonUp(1, NES_BTN.select);
      }
      return;
    }

    if (norm in fireButtons) {
      var prevFire = !!fireButtons[norm];
      fireButtons[norm] = isDown;
      var anyFire = !!(fireButtons.a || fireButtons.b || fireButtons.x || fireButtons.y || fireButtons.l || fireButtons.r);
      if (isDown && !prevFire) {
        zapper(aimX, aimY, true);
      } else if (!anyFire) {
        zapper(aimX, aimY, false);
      }
      return;
    }

    var code = NES_BTN[norm];
    if (code !== undefined) {
      if (norm in rawButtons) rawButtons[norm] = isDown;
      if (nes) {
        if (isDown) nes.buttonDown(1, code);
        else nes.buttonUp(1, code);
      }
    }
  }

  function setSpeed(multiplier) {
    speedMultiplier = Math.max(1, Math.min(Number(multiplier) || 1, 3));
  }

  function isMuted() { return isMute; }

  function setMute(mute) {
    isMute = !!mute;
    if (audioMasterGain) audioMasterGain.gain.value = isMute ? 0 : 1;
    if (isMute) {
      sampleBufL.fill(0);
      sampleBufR.fill(0);
      audioWritePtr = 0;
      audioReadPtr = 0;
    } else {
      activateAudio();
    }
    try { localStorage.setItem("ggemu_mute", isMute ? "true" : "false"); } catch (_) {}
  }

  function exportState() {
    if (!nes || typeof nes.toJSON !== "function") return null;
    try {
      var json = JSON.stringify(nes.toJSON());
      if (typeof window !== "undefined" && window.LZString) {
        return window.LZString.compressToUTF16(json);
      }
      return json;
    } catch (e) {
      console.error("[NES CORE] exportState 失败:", e);
      return null;
    }
  }

  function importState(raw) {
    if (!nes || !raw || typeof nes.fromJSON !== "function") return false;
    try {
      var json = raw;
      if (typeof window !== "undefined" && window.LZString) {
        var decomp = window.LZString.decompressFromUTF16(raw);
        if (decomp) json = decomp;
      }
      nes.fromJSON(JSON.parse(json));
      activateAudio();
      return true;
    } catch (e) {
      console.error("[NES CORE] importState 失败:", e);
      return false;
    }
  }

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    ["touchstart", "touchend", "touchmove", "click", "keydown", "mousedown"].forEach(function(evt) {
      document.addEventListener(evt, activateAudio, { capture: true, passive: true });
    });
  }

  window.GGEMU_CORE = {
    id: "duck-hunt-nes",
    name: "打鸭子",
    ensureFocus: function() {
      if (typeof window !== "undefined" && typeof window.focus === "function") {
        try { window.focus(); } catch (_) {}
      }
    },
    video: function() { return { w: NES_W, h: NES_H }; },
    source: function() { return offscreenCanvas; },
    pad: {
      name: "打鸭子",
      layout: "two-button",
      stick: true,
      actions: [
        { id: "a", key: "A", label: "A", color: "red" },
        { id: "b", key: "B", label: "B", color: "yellow" }
      ],
      capsules: [
        { id: "select", label: "选择" },
        { id: "start", label: "开始" }
      ]
    },
    boot: boot,
    reset: reset,
    tick: tick,
    zapper: zapper,
    zapperAim: zapperAim,
    getAim: function() {
      return {
        x: aimX,
        y: aimY,
        firing: zapperDown || zapperHoldFrames > 0,
        shotSeq: shotSeq
      };
    },
    setAim: zapperAim,
    setAimStick: function(ax, ay) {
      stickAxisX = Math.max(-1, Math.min(1, Number(ax) || 0));
      stickAxisY = Math.max(-1, Math.min(1, Number(ay) || 0));
    },
    isAimMoving: function() {
      return !!(rawButtons.up || rawButtons.down || rawButtons.left || rawButtons.right ||
        Math.abs(stickAxisX) > 0.05 || Math.abs(stickAxisY) > 0.05);
    },
    _getNes: function() { return nes; },
    setButton: setButton,
    buttonDown: function(n) { setButton(n, true); },
    buttonUp: function(n) { setButton(n, false); },
    setSpeed: setSpeed,
    setSpeedMultiplier: setSpeed,
    getSpeedMultiplier: function() { return speedMultiplier; },
    getSpeed: function() { return speedMultiplier; },
    toggleSpeed: function() { setSpeed(speedMultiplier === 1 ? 3 : 1); return speedMultiplier; },
    isMuted: isMuted,
    isMute: isMuted,
    setMuted: setMute,
    setMute: setMute,
    toggleMute: function() { setMute(!isMute); return isMute; },
    saveState: exportState,
    loadState: importState,
    exportState: exportState,
    importState: importState,
    connectRecordingAudio: connectRecordingAudio,
    getAudioNode: connectRecordingAudio,
    activateAudio: activateAudio,
    resumeAudio: activateAudio,
    audioDiag: audioDiag
  };
})();
