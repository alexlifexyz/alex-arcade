// 洛克人闯超级玛丽 (Super Mario Crossover) 核心适配器 (GGEMU_CORE for JSNES)
// 遵循 AGENTS.md 规范：新一代拟物掌机外壳 + 32768 环形缓冲区音频 + 59s 立体声录屏分流 + 纯内存复位 + 四重静音锁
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
  var turboPhase = 0;
  var rawBinRom = "";

  var holdBuffer = { start: 0, select: 0 };
  var rawButtons = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, x: false, y: false, select: false, start: false
  };

  // NES 真实控制器映射
  // 0: A (跳跃), 1: B (射击), 2: Select, 3: Start, 4: Up, 5: Down, 6: Left, 7: Right
  // 针对钻石四键：下方 b 键映射 NES 0 (跳跃)，右方 a 键映射 NES 1 (开火射击)
  var NES_BTN = {
    b: 0,       // 正下方黄色键 -> 跳跃 (NES A)
    a: 1,       // 正右方红色键 -> 开火 (NES B)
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
    if (data instanceof Uint8Array || (data && data.constructor && data.constructor.name === "Uint8Array")) u8 = data;
    else if (data && data.buffer && (data.buffer instanceof ArrayBuffer || (data.buffer.constructor && data.buffer.constructor.name === "ArrayBuffer"))) u8 = new Uint8Array(data.buffer);
    else if (data && (data instanceof ArrayBuffer || (data.constructor && data.constructor.name === "ArrayBuffer") || data.byteLength !== undefined)) u8 = new Uint8Array(data);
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
    // 步进 60 帧直出全彩大标题
    for (var f = 0; f < 40; f++) {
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
    isBooted = true;
    console.log("[NES CORE] 洛克人闯超级玛丽 NES 引擎加载就绪");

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
    for (var k in rawButtons) rawButtons[k] = false;
    warmupTitle();
    activateAudio();
    console.log("[NES CORE] 纯内存复位成功");
  }

  var lastTime = 0;
  var accumulator = 0;

  function tick() {
    if (!isBooted || !nes || isPaused) return;
    var now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!lastTime) lastTime = now;

    var dt = Math.min(now - lastTime, 250) * speedMultiplier;
    lastTime = now;
    accumulator += dt;

    var maxSteps = 4 * speedMultiplier;
    var steps = 0;

    while (accumulator >= FRAME_MS && steps < maxSteps) {
      turboPhase = (turboPhase + 1) & 3;

      // START 防漏帧缓冲
      if (holdBuffer.start > 0) {
        nes.buttonDown(1, NES_BTN.start);
        holdBuffer.start--;
        if (holdBuffer.start === 0 && !rawButtons.start) {
          nes.buttonUp(1, NES_BTN.start);
        }
      }
      // SELECT 防漏帧缓冲
      if (holdBuffer.select > 0) {
        nes.buttonDown(1, NES_BTN.select);
        holdBuffer.select--;
        if (holdBuffer.select === 0 && !rawButtons.select) {
          nes.buttonUp(1, NES_BTN.select);
        }
      }

      // Turbo X 键（连射模式，每2帧按放一次）
      if (rawButtons.x) {
        if (turboPhase < 2) nes.buttonDown(1, NES_BTN.a); // 开火连发
        else if (!rawButtons.a) nes.buttonUp(1, NES_BTN.a);
      }
      // Turbo Y 键（连跳模式）
      if (rawButtons.y) {
        if (turboPhase < 2) nes.buttonDown(1, NES_BTN.b); // 跳跃连发
        else if (!rawButtons.b) nes.buttonUp(1, NES_BTN.b);
      }

      nes.frame();
      accumulator -= FRAME_MS;
      steps++;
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

    if (norm === "x") {
      rawButtons.x = isDown;
      if (!isDown && nes && !rawButtons.a) nes.buttonUp(1, NES_BTN.a);
      return;
    }

    if (norm === "y") {
      rawButtons.y = isDown;
      if (!isDown && nes && !rawButtons.b) nes.buttonUp(1, NES_BTN.b);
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
    id: "megaman-smb1-nes",
    name: "洛克人闯超级玛丽",
    ensureFocus: function() {
      if (typeof window !== "undefined" && typeof window.focus === "function") {
        try { window.focus(); } catch (_) {}
      }
    },
    video: function() { return { w: NES_W, h: NES_H }; },
    source: function() { return offscreenCanvas; },
    pad: {
      name: "洛克人闯超级玛丽",
      layout: "diamond",
      stick: false,
      actions: [
        { id: "b", key: "B", label: "跳跃", color: "yellow" },
        { id: "a", key: "A", label: "射击", color: "red" },
        { id: "x", key: "X", label: "连射", color: "green" },
        { id: "y", key: "Y", label: "连跳", color: "blue" }
      ],
      capsules: [
        { id: "select", label: "选择" },
        { id: "start", label: "开始" }
      ]
    },
    boot: boot,
    reset: reset,
    tick: tick,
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
