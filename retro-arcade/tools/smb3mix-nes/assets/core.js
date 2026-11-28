// 超级马里奥兄弟3Mix FC/NES 核心适配器 (GGEMU_CORE for JSNES)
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
  var isMute = false;
  var speedMultiplier = 1;
  var rawBinRom = "";

  var holdBuffer = { start: 0, select: 0 };
  var rawButtons = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, x: false, y: false, select: false, start: false
  };

  var NES_BTN = {
    a: 0,
    b: 1,
    select: 2,
    start: 3,
    up: 4,
    down: 5,
    left: 6,
    right: 7
  };

  // 安全可逆「通关攻略」（默认全部关闭，可随时关回原版）
  var cheats = {
    star: false,
    fire: false,
    leaf: false,
    lives: false
  };

  function applyCheats() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    var mem = nes.cpu.mem;
    if (cheats.lives && mem[0x0735] < 10) {
      mem[0x0735] = 10;
    }
    if (cheats.leaf) {
      if (mem[0x00ED] !== 3) mem[0x00ED] = 3;
      mem[0x03DD] = 0x7F;
    } else if (cheats.fire) {
      if (mem[0x00ED] !== 2) mem[0x00ED] = 2;
    }
    if (cheats.star) {
      if (mem[0x0553] < 0x30) mem[0x0553] = 0x50;
    }
  }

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

  function clearAudioRing() {
    sampleBufL.fill(0);
    sampleBufR.fill(0);
    audioWritePtr = 0;
    audioReadPtr = 0;
  }

  function handleAudioSample(left, right) {
    if (isMute) return;
    var nextW = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
    if (nextW === Math.floor(audioReadPtr)) return;
    sampleBufL[audioWritePtr] = left;
    sampleBufR[audioWritePtr] = right;
    audioWritePtr = nextW;
  }

  function audioAvailable() {
    return (audioWritePtr - Math.floor(audioReadPtr) + AUDIO_BUF_SIZE) & (AUDIO_BUF_SIZE - 1);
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
    var rate = audioCtx && audioCtx.sampleRate ? audioCtx.sampleRate : 44100;
    var ratio = 44100 / rate;
    for (var i = 0; i < count; i++) {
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

  function initAudioContext() {
    if (audioCtx) return;
    var AC = typeof window !== "undefined" ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!AC) return;
    try {
      try { audioCtx = new AC({ sampleRate: 44100 }); } catch (_) { audioCtx = new AC(); }
      if (audioCtx.createScriptProcessor) audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
      else if (audioCtx.createJavaScriptNode) audioScriptNode = audioCtx.createJavaScriptNode(2048, 0, 2);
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
    } catch (e) {}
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
        if (typeof window.xhs.miniTool.enableAudio === "function") window.xhs.miniTool.enableAudio();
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
    for (var f = 1; f <= 140; f++) {
      nes.frame();
    }
    clearAudioRing();
  }

  var lastTime = 0;
  var accumulator = 0;

  var padConfig = {
    name: "超级马里奥兄弟3Mix",
    layout: "two-button",
    stick: false,
    layoutConfig: {
      screenInset: 22,
      bezelInset: 10,
      bezelAbove: 72,
      band: 48,
      topPad: 14
    },
    actions: [
      { id: "btn-b", key: "B", label: "B", color: "red" },
      { id: "btn-a", key: "A", label: "A", color: "red" }
    ],
    capsules: [
      { id: "btn-select", label: "选择" },
      { id: "btn-start", label: "开始" }
    ]
  };

  var coreInstance = {
    name: "超级马里奥兄弟3Mix",
    pad: padConfig,

    video: function() { return { w: NES_W, h: NES_H }; },
    source: function() { return offscreenCanvas; },
    _getNes: function() { return nes; },

    boot: function(romInput, host) {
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
      if (!NESClass) return;

      initAudioContext();
      nes = new NESClass({
        onFrame: renderVideoFrame,
        onAudioSample: handleAudioSample,
        sampleRate: audioCtx ? audioCtx.sampleRate : 44100
      });
      nes.loadROM(rawBinRom);
      warmupTitle();
      isBooted = true;
      lastTime = 0;
      accumulator = 0;
      if (host && typeof host.onReady === "function") host.onReady();
    },

    reset: function() {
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
      lastTime = 0;
      accumulator = 0;
      activateAudio();
    },

    tick: function() {
      if (!isBooted || !nes) return;
      var now = typeof performance !== "undefined" ? performance.now() : Date.now();
      if (!lastTime) lastTime = now;
      var dt = Math.min(Math.max(0, now - lastTime), 250) * speedMultiplier;
      lastTime = now;
      accumulator += dt;

      var maxSteps = 4 * speedMultiplier;
      var steps = 0;
      while (accumulator >= FRAME_MS && steps < maxSteps) {
        if (holdBuffer.start > 0) {
          nes.buttonDown(1, NES_BTN.start);
          holdBuffer.start--;
          if (holdBuffer.start === 0 && !rawButtons.start) nes.buttonUp(1, NES_BTN.start);
        }
        if (holdBuffer.select > 0) {
          nes.buttonDown(1, NES_BTN.select);
          holdBuffer.select--;
          if (holdBuffer.select === 0 && !rawButtons.select) nes.buttonUp(1, NES_BTN.select);
        }
        applyCheats();
        nes.frame();
        accumulator -= FRAME_MS;
        steps++;
      }
    },

    setButton: function(btnId, pressed) {
      activateAudio();
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
      var isDown = !!pressed;
      rawButtons[norm] = isDown;

      if (norm === "start") {
        if (isDown) holdBuffer.start = 8;
        if (nes) {
          if (isDown) nes.buttonDown(1, NES_BTN.start);
          else if (holdBuffer.start === 0) nes.buttonUp(1, NES_BTN.start);
        }
        return;
      }
      if (norm === "select") {
        if (isDown) holdBuffer.select = 8;
        if (nes) {
          if (isDown) nes.buttonDown(1, NES_BTN.select);
          else if (holdBuffer.select === 0) nes.buttonUp(1, NES_BTN.select);
        }
        return;
      }

      var targetKey = NES_BTN[norm];
      if (targetKey === undefined) {
        if (norm === "x") targetKey = NES_BTN.b;
        else if (norm === "y") targetKey = NES_BTN.a;
      }
      if (targetKey !== undefined && nes) {
        if (isDown) nes.buttonDown(1, targetKey);
        else nes.buttonUp(1, targetKey);
      }
    },

    buttonDown: function(n) { coreInstance.setButton(n, true); },
    buttonUp: function(n) { coreInstance.setButton(n, false); },
    setSpeed: function(m) { speedMultiplier = Math.max(1, Math.min(Number(m) || 1, 3)); },
    setSpeedMultiplier: function(m) { coreInstance.setSpeed(m); },
    isMuted: function() { return isMute; },
    setMute: function(mute) {
      isMute = !!mute;
      if (audioMasterGain) audioMasterGain.gain.value = isMute ? 0 : 1;
      if (isMute) clearAudioRing();
      else activateAudio();
    },

    getCheats: function() {
      return [
        { id: "star",  name: "幸运星星", desc: "开启星光护体，可随时关回原版", active: !!cheats.star },
        { id: "fire",  name: "火焰花",   desc: "保持火焰变身状态，可随时取消", active: !!cheats.fire },
        { id: "leaf",  name: "超级树叶", desc: "尾巴蓄力满格飞天，可随时取消", active: !!cheats.leaf },
        { id: "lives", name: "蘑菇续关", desc: "保留充足续关次数，不怕掉落重来", active: !!cheats.lives }
      ];
    },

    setCheat: function(id, enabled) {
      if (!(id in cheats)) return;
      cheats[id] = !!enabled;
      if (id === "star" && !enabled && nes && nes.cpu && nes.cpu.mem) {
        nes.cpu.mem[0x0553] = 0;
      }
      if (id === "leaf" && !enabled && nes && nes.cpu && nes.cpu.mem) {
        nes.cpu.mem[0x03DD] = 0;
        if (!cheats.fire && nes.cpu.mem[0x00ED] === 3) nes.cpu.mem[0x00ED] = 1;
      }
      if (id === "fire" && !enabled && nes && nes.cpu && nes.cpu.mem) {
        if (!cheats.leaf && nes.cpu.mem[0x00ED] === 2) nes.cpu.mem[0x00ED] = 1;
      }
    },

    exportState: function() {
      if (!nes) return null;
      try {
        var jsonStr = JSON.stringify(nes.toJSON());
        if (typeof window !== "undefined" && window.LZString) {
          return window.LZString.compressToUTF16(jsonStr);
        }
        return jsonStr;
      } catch (e) { return null; }
    },

    importState: function(raw) {
      if (!nes || !raw) return false;
      try {
        var jsonStr = raw;
        if (typeof window !== "undefined" && window.LZString) {
          var decomp = window.LZString.decompressFromUTF16(raw);
          if (decomp) jsonStr = decomp;
        }
        nes.fromJSON(JSON.parse(jsonStr));
        clearAudioRing();
        activateAudio();
        return true;
      } catch (e) { return false; }
    },

    connectRecordingAudio: function() {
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
      } catch (_) {}
      return null;
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,
    audioDiag: function() {
      return {
        audioCtxState: audioCtx ? audioCtx.state : "none",
        sampleRate: audioCtx ? audioCtx.sampleRate : 0,
        isMute: isMute,
        audioPrimes: audioPrimes,
        available: audioAvailable()
      };
    }
  };

  if (typeof window !== "undefined") {
    window.GGEMU_CORE = coreInstance;
    window.NES_CORE = coreInstance;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = coreInstance;
  }
})();
