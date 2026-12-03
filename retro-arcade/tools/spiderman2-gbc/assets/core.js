// core-gb.js - 纯净 GB/GBC 标准内核适配器 (GGEMU_CORE for GameBoyCore)
(function () {
  "use strict";

  var GB_W = 160;
  var GB_H = 144;
  var FRAME_MS = 1000 / 60;

  var offscreenCanvas = null;
  var gb = null;
  var cachedRomStr = "";
  var isBooted = false;
  var isMute = false;
  var speedMultiplier = 1;
  var lastTime = 0;
  var accumulator = 0;

  var holdBuffer = { start: 0, select: 0 };
  var rawButtons = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, select: false, start: false
  };

  var GB_KEYS = {
    right: 0, left: 1, up: 2, down: 3,
    a: 4, b: 5, select: 6, start: 7
  };

  // --- 32768 环形音频缓冲 + 四重静音锁 ---
  var AUDIO_BUF_SIZE = 32768;
  var sampleBufL = new Float32Array(AUDIO_BUF_SIZE);
  var sampleBufR = new Float32Array(AUDIO_BUF_SIZE);
  var audioWritePtr = 0;
  var audioReadPtr = 0;
  var audioCtx = null;
  var audioScriptNode = null;
  var masterGain = null;
  var audioPrimes = 0;

  function ensureCanvas() {
    if (offscreenCanvas) return;
    if (typeof document !== "undefined" && document.createElement) {
      offscreenCanvas = document.createElement("canvas");
      offscreenCanvas.width = GB_W;
      offscreenCanvas.height = GB_H;
    }
  }

  function audioAvailable() {
    return (audioWritePtr - Math.floor(audioReadPtr) + AUDIO_BUF_SIZE) & (AUDIO_BUF_SIZE - 1);
  }

  function clearAudioRing() {
    sampleBufL.fill(0);
    sampleBufR.fill(0);
    audioWritePtr = 0;
    audioReadPtr = 0;
  }

  function pushAudioSamples(buf) {
    if (isMute || !buf) return;
    for (var i = 0; i < buf.length; i += 2) {
      if (audioAvailable() >= AUDIO_BUF_SIZE - 2) break;
      sampleBufL[audioWritePtr] = buf[i];
      sampleBufR[audioWritePtr] = buf[i + 1];
      audioWritePtr = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
    }
  }

  function onAudioProcess(e) {
    var outL = e.outputBuffer.getChannelData(0);
    var outR = e.outputBuffer.getChannelData(1);
    if (isMute) {
      outL.fill(0);
      outR.fill(0);
      return;
    }
    var nativeRate = (gb && gb.clocksPerSecond && gb.audioResamplerFirstPassFactor)
      ? (gb.clocksPerSecond / gb.audioResamplerFirstPassFactor)
      : 44100;
    var ratio = nativeRate / ((audioCtx && audioCtx.sampleRate) ? audioCtx.sampleRate : 44100);
    for (var i = 0; i < outL.length; i++) {
      if (audioAvailable() < 2) {
        outL[i] = 0;
        outR[i] = 0;
        continue;
      }
      var r = Math.floor(audioReadPtr);
      var frac = audioReadPtr - r;
      var nextR = (r + 1) & (AUDIO_BUF_SIZE - 1);
      outL[i] = sampleBufL[r] + (sampleBufL[nextR] - sampleBufL[r]) * frac;
      outR[i] = sampleBufR[r] + (sampleBufR[nextR] - sampleBufR[r]) * frac;
      audioReadPtr += ratio;
      if (audioReadPtr >= AUDIO_BUF_SIZE) audioReadPtr -= AUDIO_BUF_SIZE;
    }
  }

  function activateAudio() {
    if (isMute) return;
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}

    if (typeof window !== "undefined" && window.xhs && window.xhs.miniTool && typeof window.xhs.miniTool.enableAudio === "function") {
      try { window.xhs.miniTool.enableAudio(); } catch (_) {}
    }

    if (audioCtx && audioCtx.state === "closed") {
      audioCtx = null;
      audioScriptNode = null;
      masterGain = null;
    }

    if (!audioCtx && typeof window !== "undefined") {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { audioCtx = new AC(); } catch (_) { return; }
    }

    if (audioCtx && (audioCtx.state === "suspended" || audioCtx.state === "interrupted")) {
      audioCtx.resume().catch(function () {});
    }

    if (audioCtx && !audioScriptNode) {
      try {
        masterGain = audioCtx.createGain();
        masterGain.gain.value = isMute ? 0 : 1;
        masterGain.connect(audioCtx.destination);

        audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
        audioScriptNode.onaudioprocess = onAudioProcess;
        audioScriptNode.connect(masterGain);
        audioReadPtr = audioWritePtr;
      } catch (_) {}
    }

    if (audioCtx && audioPrimes < 4) {
      audioPrimes++;
      try {
        var dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || 44100);
        dummy.connect(audioCtx.destination);
        dummy.start(0);
      } catch (_) {}
    }
  }

  function toBinaryString(romData) {
    if (!romData) return "";
    if (typeof romData === "string") {
      if (typeof atob === "function") {
        try { return atob(romData); } catch (_) { return romData; }
      }
      return romData;
    }
    var bytes = (romData instanceof Uint8Array) ? romData : new Uint8Array(romData);
    var chunks = [];
    for (var i = 0; i < bytes.length; i += 8192) {
      var sub = bytes.subarray(i, Math.min(i + 8192, bytes.length));
      var s = "";
      for (var j = 0; j < sub.length; j++) s += String.fromCharCode(sub[j]);
      chunks.push(s);
    }
    return chunks.join("");
  }

  function mountCore() {
    var GameBoyCoreClass = (typeof window !== "undefined" && window.GameBoyCore) ? window.GameBoyCore : null;
    if (!GameBoyCoreClass) throw new Error("GB/GBC 模拟内核未加载");

    if (typeof window !== "undefined" && window.gbSettings) {
      window.gbSettings[0] = !isMute;
      window.gbSettings[1] = false;
      window.gbSettings[4] = true;
    }

    gb = new GameBoyCoreClass(offscreenCanvas, cachedRomStr);
    gb.initSound = function () {
      this.audioResamplerFirstPassFactor = Math.max(Math.min(Math.floor(this.clocksPerSecond / 44100), Math.floor(0xFFFF / 0x1E0)), 1);
      this.downSampleInputDivider = 1 / (this.audioResamplerFirstPassFactor * 0xF0);
      this.audioHandle = {
        writeAudioNoCallback: function (buf) { pushAudioSamples(buf); },
        remainingBuffer: function () { return audioAvailable(); },
        changeVolume: function () {}
      };
      this.initAudioBuffer();
    };
    gb.start();

    if (typeof window !== "undefined" && window.gbSettings) {
      window.gbSettings[0] = !isMute;
    }

    gb.stopEmulator &= 1;

    var cfg = (typeof window !== "undefined" && window.GGEMU_CONFIG) ? window.GGEMU_CONFIG : {};
    var n = typeof cfg.warmupFrames === "number" ? cfg.warmupFrames : 1600;
    if (n < 1600) n = 1600;
    for (var i = 0; i < n; i++) {
      if (i % 160 === 40) gb.JoyPadEvent(GB_KEYS.start, true);
      if (i % 160 === 50) gb.JoyPadEvent(GB_KEYS.start, false);
      if (i % 160 === 90) gb.JoyPadEvent(GB_KEYS.a, true);
      if (i % 160 === 100) gb.JoyPadEvent(GB_KEYS.a, false);
      gb.run();
    }
    gb.JoyPadEvent(GB_KEYS.start, false);
    gb.JoyPadEvent(GB_KEYS.a, false);
    audioReadPtr = audioWritePtr;
  }

  var padConfig = {
    layout: "two-button",
    stick: false,
    actions: [
      { id: "b", label: "B" },
      { id: "a", label: "A" }
    ],
    capsules: [
      { id: "select", label: "SELECT" },
      { id: "start", label: "START" }
    ]
  };

  var core = {
    pad: padConfig,

    video: function () {
      return { w: GB_W, h: GB_H };
    },

    source: function () {
      ensureCanvas();
      return offscreenCanvas;
    },

    ensureFocus: function () {
      if (typeof window !== "undefined" && typeof window.focus === "function") {
        try { window.focus(); } catch (_) {}
      }
    },

    boot: function (romData, host) {
      try {
        ensureCanvas();
        var src = romData || (typeof window !== "undefined" ? (window.ROM_BUFFER || window.ROM_DATA || window.ROM_BASE64) : null);
        cachedRomStr = toBinaryString(src);
        if (!cachedRomStr || cachedRomStr.length < 1024) throw new Error("ROM 数据无效");

        mountCore();
        isBooted = true;
        if (host && typeof host.onReady === "function") host.onReady();
      } catch (err) {
        if (host && typeof host.toast === "function") host.toast("启动失败：" + err.message);
        throw err;
      }
    },

    tick: function () {
      if (!isBooted || !gb) return;
      var now = (typeof performance !== "undefined") ? performance.now() : Date.now();
      if (!lastTime) { lastTime = now; return; }
      var dt = Math.min(now - lastTime, 250) * speedMultiplier;
      lastTime = now;
      accumulator += dt;

      var maxSteps = 4 * speedMultiplier;
      var steps = 0;
      while (accumulator >= FRAME_MS && steps < maxSteps) {
        if (holdBuffer.start > 0) {
          gb.JoyPadEvent(GB_KEYS.start, true);
          holdBuffer.start--;
        } else if (!rawButtons.start) {
          gb.JoyPadEvent(GB_KEYS.start, false);
        }
        if (holdBuffer.select > 0) {
          gb.JoyPadEvent(GB_KEYS.select, true);
          holdBuffer.select--;
        } else if (!rawButtons.select) {
          gb.JoyPadEvent(GB_KEYS.select, false);
        }

        if (typeof window !== "undefined" && window.gbSettings && !isMute) {
          window.gbSettings[0] = true;
        }
        gb.run();
        gb.run();
        accumulator -= FRAME_MS;
        steps++;
      }
      if (accumulator >= FRAME_MS) accumulator = 0;
    },

    setButton: function (btnId, pressed) {
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
      var down = !!pressed;
      if (norm === "x") norm = "a";
      if (norm === "y") norm = "b";

      if (down && !isMute) activateAudio();
      if (norm === "start") {
        rawButtons.start = down;
        if (down) holdBuffer.start = 8;
        if (gb) gb.JoyPadEvent(GB_KEYS.start, down || holdBuffer.start > 0);
        return;
      }
      if (norm === "select") {
        rawButtons.select = down;
        if (down) holdBuffer.select = 8;
        if (gb) gb.JoyPadEvent(GB_KEYS.select, down || holdBuffer.select > 0);
        return;
      }
      if (norm in GB_KEYS) {
        rawButtons[norm] = down;
        if (gb) gb.JoyPadEvent(GB_KEYS[norm], down);
      }
    },

    setSpeed: function (mul) {
      speedMultiplier = Math.max(1, Math.min(mul || 1, 5));
    },

    setSpeedMultiplier: function (mul) {
      this.setSpeed(mul);
    },

    setMute: function (m) {
      isMute = !!m;
      if (masterGain) masterGain.gain.value = isMute ? 0 : 1;
      if (isMute) clearAudioRing();
    },

    setMuted: function (m) {
      this.setMute(m);
    },

    isMuted: function () {
      return isMute;
    },

    isMute: function () {
      return isMute;
    },

    toggleMute: function () {
      this.setMute(!isMute);
      return isMute;
    },


    connectRecordingAudio: function () {
      activateAudio();
      if (!audioCtx || !audioScriptNode || typeof audioCtx.createMediaStreamDestination !== "function") return null;
      try {
        if (!core._recDest) {
          core._recDest = audioCtx.createMediaStreamDestination();
          audioScriptNode.connect(core._recDest);
        }
        var tracks = core._recDest.stream.getAudioTracks();
        return tracks && tracks.length ? tracks[0] : null;
      } catch (_) {
        return null;
      }
    },
    getAudioNode: function () {
      return this.connectRecordingAudio();
    },
    audioDiag: function () {
      return { ok: !!(audioCtx && audioCtx.state === "running"), muted: isMute };
    },
    activateAudio: activateAudio,
    resumeAudio: activateAudio,

    reset: function () {
      if (!cachedRomStr) return;
      ensureCanvas();
      mountCore();
      lastTime = 0;
      accumulator = 0;
    },

    exportState: function () {
      if (!gb || typeof gb.saveState !== "function") return null;
      try {
        var json = JSON.stringify({ v: 1, plat: "gb", state: gb.saveState() });
        if (typeof window !== "undefined" && window.LZString && window.LZString.compressToBase64) {
          return window.LZString.compressToBase64(json);
        }
        return json;
      } catch (_) {
        return null;
      }
    },

    importState: function (raw) {
      if (!gb || !raw || typeof gb.returnFromState !== "function") return false;
      try {
        var json = raw;
        if (typeof window !== "undefined" && window.LZString && window.LZString.decompressFromBase64) {
          var dec = window.LZString.decompressFromBase64(raw);
          if (dec) json = dec;
        }
        var obj = JSON.parse(json);
        if (!obj || obj.plat !== "gb" || !obj.state) return false;
        gb.returnFromState(obj.state);
        return true;
      } catch (_) {
        return false;
      }
    }
  };

  if (typeof window !== "undefined") window.GGEMU_CORE = core;
  if (typeof module !== "undefined" && module.exports) module.exports = core;
})();
