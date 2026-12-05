// core.js - 街头霸王12人FC版 (sf2-6p-nes) 标准掌机适配器
(function () {
  "use strict";

  var NES_W = 256;
  var NES_H = 240;
  var FRAME_MS = 1000 / 60;

  var offscreenCanvas = null;
  var offscreenCtx = null;
  var offscreenImg = null;

  function ensureCanvas() {
    if (!offscreenCanvas && typeof document !== "undefined" && typeof document.createElement === "function") {
      offscreenCanvas = document.createElement("canvas");
      offscreenCanvas.width = NES_W;
      offscreenCanvas.height = NES_H;
      offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false });
      if (offscreenCtx && typeof offscreenCtx.createImageData === "function") {
        offscreenImg = offscreenCtx.createImageData(NES_W, NES_H);
      }
    }
  }

  var nes = null;
  var cachedRomStr = "";
  var isBooted = false;
  var isWarmup = false;
  var isMute = false;
  var speedMultiplier = 1;
  var lastTime = 0;
  var accumulator = 0;
  var turboCounter = 0;
  var nesSampleRate = 44100;

  var rawButtons = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, select: false, start: false,
    turboA: false, turboB: false
  };
  var holdBuffer = { start: 0, select: 0, a: 0, b: 0 };
  var rawButtonsP2 = { up: false, down: false, left: false, right: false, a: false, b: false, turboA: false, turboB: false, select: false, start: false };
  var holdBufferP2 = { a: 0, b: 0, select: 0, start: 0 };

  var NES_BTN = {
    a: 0, b: 1, select: 2, start: 3,
    up: 4, down: 5, left: 6, right: 7
  };

  // --- 32768 环形音频缓冲区 + 四重硬件级静音锁 ---
  var AUDIO_BUF_SIZE = 32768;
  var sampleBufL = new Float32Array(AUDIO_BUF_SIZE);
  var sampleBufR = new Float32Array(AUDIO_BUF_SIZE);
  var audioWritePtr = 0;
  var audioReadPtr = 0;
  var audioCtx = null;
  var audioScriptNode = null;
  var masterGain = null;
  var audioPrimes = 0;
  var lastOutL = 0;
  var lastOutR = 0;

  function audioAvailable() {
    return (audioWritePtr - Math.floor(audioReadPtr) + AUDIO_BUF_SIZE) & (AUDIO_BUF_SIZE - 1);
  }

  function clearAudioRing() {
    sampleBufL.fill(0);
    sampleBufR.fill(0);
    audioWritePtr = 0;
    audioReadPtr = 0;
    lastOutL = 0;
    lastOutR = 0;
  }

  function handleAudioSample(left, right) {
    if (isWarmup || isMute) return;
    var nextW = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
    if (nextW === Math.floor(audioReadPtr)) {
      audioReadPtr = (Math.floor(audioReadPtr) + 1) & (AUDIO_BUF_SIZE - 1);
    }
    sampleBufL[audioWritePtr] = left;
    sampleBufR[audioWritePtr] = right;
    audioWritePtr = nextW;
  }

  function onAudioProcess(e) {
    var outL = e.outputBuffer.getChannelData(0);
    var outR = e.outputBuffer.getChannelData(1);
    var len = outL.length;
    if (isMute || !isBooted || (masterGain && masterGain.gain.value === 0)) {
      outL.fill(0);
      outR.fill(0);
      lastOutL = 0;
      lastOutR = 0;
      return;
    }
    var rate = (audioCtx && audioCtx.sampleRate) ? audioCtx.sampleRate : nesSampleRate;
    var avail = audioAvailable();
    if (avail > 8192) {
      audioReadPtr = (audioWritePtr - 2048 + AUDIO_BUF_SIZE) & (AUDIO_BUF_SIZE - 1);
      avail = 2048;
    }
    if (rate === nesSampleRate) {
      var rIdx = Math.floor(audioReadPtr) & (AUDIO_BUF_SIZE - 1);
      for (var i = 0; i < len; i++) {
        if (avail > 0) {
          lastOutL = sampleBufL[rIdx];
          lastOutR = sampleBufR[rIdx];
          outL[i] = lastOutL;
          outR[i] = lastOutR;
          rIdx = (rIdx + 1) & (AUDIO_BUF_SIZE - 1);
          avail--;
        } else {
          lastOutL *= 0.92;
          lastOutR *= 0.92;
          outL[i] = lastOutL;
          outR[i] = lastOutR;
        }
      }
      audioReadPtr = rIdx;
      return;
    }
    var ratio = nesSampleRate / rate;
    for (var j = 0; j < len; j++) {
      if (audioAvailable() < 2) {
        lastOutL *= 0.92;
        lastOutR *= 0.92;
        outL[j] = lastOutL;
        outR[j] = lastOutR;
        continue;
      }
      var r = Math.floor(audioReadPtr);
      var frac = audioReadPtr - r;
      var nextR = (r + 1) & (AUDIO_BUF_SIZE - 1);
      lastOutL = sampleBufL[r] + (sampleBufL[nextR] - sampleBufL[r]) * frac;
      lastOutR = sampleBufR[r] + (sampleBufR[nextR] - sampleBufR[r]) * frac;
      outL[j] = lastOutL;
      outR[j] = lastOutR;
      audioReadPtr += ratio;
      if (audioReadPtr >= AUDIO_BUF_SIZE) audioReadPtr -= AUDIO_BUF_SIZE;
    }
  }

  function initAudioContext() {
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
    if (audioCtx) return;
    try {
      var AC = (typeof window !== "undefined") ? (window.AudioContext || window.webkitAudioContext) : null;
      if (!AC) return;
      try { audioCtx = new AC({ sampleRate: 44100 }); } catch (_) { audioCtx = new AC(); }
      if (audioCtx.sampleRate) nesSampleRate = audioCtx.sampleRate;
      masterGain = audioCtx.createGain ? audioCtx.createGain() : null;
      if (masterGain) {
        masterGain.gain.value = isMute ? 0 : 1;
        masterGain.connect(audioCtx.destination);
      }
      audioScriptNode = audioCtx.createScriptProcessor
        ? audioCtx.createScriptProcessor(2048, 0, 2)
        : (audioCtx.createJavaScriptNode ? audioCtx.createJavaScriptNode(2048, 0, 2) : null);
      if (audioScriptNode) {
        audioScriptNode.onaudioprocess = onAudioProcess;
        audioScriptNode.connect(masterGain || audioCtx.destination);
      }
    } catch (_) {}
  }

  function activateAudio() {
    if (isMute) return;
    if (!audioCtx) initAudioContext();
    if (!audioCtx) return;
    try {
      if (audioCtx.state === "suspended" || audioCtx.state === "interrupted") {
        audioCtx.resume().catch(function () {});
      }
      if (audioAvailable() > 4096) {
        audioReadPtr = (audioWritePtr - 2048 + AUDIO_BUF_SIZE) & (AUDIO_BUF_SIZE - 1);
      }
      if (masterGain) masterGain.gain.value = 1;
      if (audioPrimes < 4 && !isMute) {
        audioPrimes++;
        var dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || 44100);
        dummy.connect(masterGain || audioCtx.destination);
        dummy.start(0);
      }
    } catch (_) {}
  }

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    ["touchstart", "touchend", "click", "keydown", "mousedown"].forEach(function (evt) {
      document.addEventListener(evt, function () {
        if (!isMute) activateAudio();
      }, { capture: true, passive: true });
    });
  }

  function renderVideoFrame(buffer) {
    if (!offscreenCtx || !offscreenImg) return;
    var data = offscreenImg.data;
    var len = buffer.length;
    for (var i = 0; i < len; i++) {
      var pixel = buffer[i];
      var idx = i << 2;
      data[idx] = pixel & 0xff;
      data[idx + 1] = (pixel >> 8) & 0xff;
      data[idx + 2] = (pixel >> 16) & 0xff;
      data[idx + 3] = 0xff;
    }
    offscreenCtx.putImageData(offscreenImg, 0, 0);
  }

  function toBinaryString(romData) {
    if (!romData) return "";
    if (typeof romData === "string") {
      if (romData.slice(0, 4) === "NES\x1a") return romData;
      if (typeof window !== "undefined" && window.atob) {
        try { return window.atob(romData); } catch (_) { return romData; }
      }
      if (typeof Buffer !== "undefined") return Buffer.from(romData, "base64").toString("binary");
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

  function warmupFrames() {
    var cfg = (typeof window !== "undefined" && window.GGEMU_CONFIG) ? window.GGEMU_CONFIG : {};
    var n = typeof cfg.warmupFrames === "number" ? cfg.warmupFrames : 60;
    if (!nes) return;
    isWarmup = true;
    for (var f = 1; f <= n; f++) {
      
      nes.frame();
    }
    nes.buttonUp(1, NES_BTN.start);
    isWarmup = false;
    clearAudioRing();
  }

  var padConfig = {
    layout: "diamond",
    stick: false,
    actions: [
      { id: "b", label: "B", key: "B", role: "拳击" },
      { id: "a", label: "A", key: "A", role: "踢击" },
      { id: "x", label: "X", key: "X", role: "连踢" },
      { id: "y", label: "Y", key: "Y", role: "连拳" }
    ],
    capsules: [
      { id: "select", label: "选择" },
      { id: "start", label: "开始" }
    ],
    shoulders: [
      { id: "l", key: "L" },
      { id: "r", key: "R" }
    ]
  };

  var core = {
    pad: padConfig,

    video: function () { return { w: NES_W, h: NES_H }; },
    source: function () { ensureCanvas(); return offscreenCanvas; },
    rawNes: function () { return nes; },

    boot: function (romData, host) {
      try {
        ensureCanvas();
        var NESClass = (typeof window !== "undefined" && window.NES_MODULE && window.NES_MODULE.default)
          ? window.NES_MODULE.default
          : ((typeof NES_MODULE !== "undefined" && NES_MODULE.default) ? NES_MODULE.default : null);
        if (!NESClass) throw new Error("NES 模拟内核未加载");

        var src = romData || (typeof window !== "undefined" ? (window.ROM_BUFFER || window.ROM_DATA || window.ROM_BASE64) : null);
        cachedRomStr = toBinaryString(src);
        if (!cachedRomStr || cachedRomStr.length < 1000) throw new Error("ROM 数据无效");

        initAudioContext();
        nes = new NESClass({
          onFrame: renderVideoFrame,
          onAudioSample: handleAudioSample,
          sampleRate: nesSampleRate
        });
        nes.loadROM(cachedRomStr);
        isBooted = true;
        warmupFrames();

        if (host && typeof host.onReady === "function") host.onReady();
      } catch (err) {
        if (host && typeof host.toast === "function") host.toast("启动失败：" + err.message);
        throw err;
      }
    },

    tick: function () {
      if (!isBooted || !nes) return;
      var now = (typeof performance !== "undefined") ? performance.now() : Date.now();
      if (!lastTime) {
        lastTime = now;
        return;
      }
      var dt = Math.min(now - lastTime, 250) * speedMultiplier;
      lastTime = now;
      accumulator += dt;
      turboCounter++;

      var setBtn = function (idx, down) {
        if (down) nes.buttonDown(1, idx);
        else nes.buttonUp(1, idx);
      };
      var setBtn2 = function (idx, down) {
        if (down) nes.buttonDown(2, idx);
        else nes.buttonUp(2, idx);
      };
      setBtn2(NES_BTN.up, rawButtonsP2.up);
      setBtn2(NES_BTN.down, rawButtonsP2.down);
      setBtn2(NES_BTN.left, rawButtonsP2.left);
      setBtn2(NES_BTN.right, rawButtonsP2.right);
      var aDownP2 = rawButtonsP2.a || rawButtonsP2.turboA || holdBufferP2.a > 0;
      var bDownP2 = rawButtonsP2.b || rawButtonsP2.turboB || holdBufferP2.b > 0;
      var selDownP2 = rawButtonsP2.select || holdBufferP2.select > 0;
      var stDownP2 = rawButtonsP2.start || holdBufferP2.start > 0;
      if (holdBufferP2.a > 0) holdBufferP2.a--;
      if (holdBufferP2.b > 0) holdBufferP2.b--;
      if (holdBufferP2.select > 0) holdBufferP2.select--;
      if (holdBufferP2.start > 0) holdBufferP2.start--;
      setBtn2(NES_BTN.a, aDownP2);
      setBtn2(NES_BTN.b, bDownP2);
      setBtn2(NES_BTN.select, selDownP2);
      setBtn2(NES_BTN.start, stDownP2);

      setBtn(NES_BTN.up, rawButtons.up);
      setBtn(NES_BTN.down, rawButtons.down);
      setBtn(NES_BTN.left, rawButtons.left);
      setBtn(NES_BTN.right, rawButtons.right);

      var turboA = rawButtons.turboA ? ((turboCounter % 4) < 2) : false;
      var turboB = rawButtons.turboB ? ((turboCounter % 4) < 2) : false;
      var aDown = rawButtons.a || holdBuffer.a > 0 || turboA;
      var bDown = rawButtons.b || holdBuffer.b > 0 || turboB;
      var selDown = rawButtons.select || holdBuffer.select > 0;
      var stDown = rawButtons.start || holdBuffer.start > 0;
      if (holdBuffer.a > 0) holdBuffer.a--;
      if (holdBuffer.b > 0) holdBuffer.b--;
      if (holdBuffer.select > 0) holdBuffer.select--;
      if (holdBuffer.start > 0) holdBuffer.start--;

      setBtn(NES_BTN.a, aDown);
      setBtn(NES_BTN.b, bDown);
      setBtn(NES_BTN.select, selDown);
      setBtn(NES_BTN.start, stDown);

      var maxSteps = 4 * speedMultiplier;
      var steps = 0;
      while (accumulator >= FRAME_MS && steps < maxSteps) {
        accumulator -= FRAME_MS;
        nes.frame();
        steps++;
      }
      if (accumulator >= FRAME_MS) accumulator = 0;
    },

    setButton: function (btnId, pressed, player) {
      var isP2 = (player === 2 || String(btnId || "").startsWith("p2_"));
      var tgtButtons = isP2 ? rawButtonsP2 : rawButtons;
      var tgtHold = isP2 ? holdBufferP2 : holdBuffer;
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "").replace(/^p[12]_/, "");
      var down = !!pressed;
      if (norm === "x" || norm === "r") {
        tgtButtons.turboA = down;
      } else if (norm === "y" || norm === "l") {
        tgtButtons.turboB = down;
      } else if (norm === "b") {
        tgtButtons.b = down;
        if (down) tgtHold.b = 8;
      } else if (norm === "a") {
        tgtButtons.a = down;
        if (down) tgtHold.a = 8;
      } else if (norm === "select") {
        tgtButtons.select = down;
        if (down) tgtHold.select = 8;
      } else if (norm === "start") {
        tgtButtons.start = down;
        if (down) tgtHold.start = 8;
      } else if (tgtButtons.hasOwnProperty(norm)) {
        tgtButtons[norm] = down;
      }

      if (down && !isMute) activateAudio();
    },

    setSpeed: function (mul) { speedMultiplier = Math.max(1, Math.min(mul || 1, 5)); },
    setSpeedMultiplier: function (mul) { this.setSpeed(mul); },

    setMute: function (m) {
      isMute = !!m;
      if (masterGain) masterGain.gain.value = isMute ? 0 : 1;
      if (isMute) clearAudioRing();
    },
    setMuted: function (m) { this.setMute(m); },
    isMuted: function () { return isMute; },
    isMute: function () { return isMute; },
    toggleMute: function () { this.setMute(!isMute); return isMute; },

    getCheats: function () { return []; },
    setCheat: function () {},

    connectRecordingAudio: function () {
      if (!audioCtx) initAudioContext();
      if (!isMute) activateAudio();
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
    getAudioNode: function () { return this.connectRecordingAudio(); },
    audioDiag: function () { return { ok: !!(audioCtx && audioCtx.state === "running"), muted: isMute }; },
    activateAudio: activateAudio,
    resumeAudio: activateAudio,

    reset: function () {
      if (!nes || !cachedRomStr) return;
      nes.loadROM(cachedRomStr);
      lastTime = 0;
      accumulator = 0;
      Object.keys(rawButtons).forEach(function (k) { rawButtons[k] = false; });
      holdBuffer.start = 0;
      holdBuffer.select = 0;
      holdBuffer.a = 0;
      holdBuffer.b = 0;
      warmupFrames();
      if (!isMute) activateAudio();
    },

    exportState: function () {
      if (!nes) return null;
      var json = JSON.stringify({ v: 1, plat: "nes", state: nes.toJSON() });
      if (typeof window !== "undefined" && window.LZString && window.LZString.compressToBase64) {
        return window.LZString.compressToBase64(json);
      }
      return json;
    },

    importState: function (raw) {
      if (!nes || !raw) return false;
      try {
        var json = raw;
        if (typeof window !== "undefined" && window.LZString && window.LZString.decompressFromBase64) {
          var dec = window.LZString.decompressFromBase64(raw);
          if (dec) json = dec;
        }
        var obj = JSON.parse(json);
        if (!obj || obj.plat !== "nes" || !obj.state) return false;
        nes.fromJSON(obj.state);
        lastTime = 0;
        accumulator = 0;
        if (!isMute) activateAudio();
        return true;
      } catch (_) {
        return false;
      }
    }
  };

  if (typeof window !== "undefined") window.GGEMU_CORE = core;
  if (typeof module !== "undefined" && module.exports) module.exports = core;
})();
