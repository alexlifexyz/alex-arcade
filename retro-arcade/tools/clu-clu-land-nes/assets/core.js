// 红白机经典多合一神作《可鲁冒险世界》(小金鱼 / Clu Clu Land) 核心适配器 (GGEMU_CORE for JSNES)
// 遵循 AGENTS.md 规范：新一代拟物掌机外壳 + 32768 环形缓冲区音频 + 59s 立体声录屏分流 + 纯内存复位 + 四重静音锁 + setButton契约
(function() {
  "use strict";

  var NES_W = 256;
  var NES_H = 240;
  var FPS = 60;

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

  var holdBuffer = { start: 0, select: 0, a: 0, b: 0 };
  var rawButtons = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, x: false, y: false, select: false, start: false
  };

  // NES 真实控制器映射
  // 0: A (声波攻击/旋转), 1: B (声波攻击), 2: Select, 3: Start, 4: Up, 5: Down, 6: Left, 7: Right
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

  // 32768 环形缓冲区音频
  var AUDIO_BUF_SIZE = 32768;
  var sampleBufL = new Float32Array(AUDIO_BUF_SIZE);
  var sampleBufR = new Float32Array(AUDIO_BUF_SIZE);
  var audioWritePtr = 0;
  var audioReadPtr = 0;
  var audioCtx = null;
  var audioScriptNode = null;
  var audioMasterGain = null;
  var audioPrimes = 0;
  var recDestNode = null;

  function audioAvailable() {
    return (audioWritePtr - audioReadPtr + AUDIO_BUF_SIZE) % AUDIO_BUF_SIZE;
  }

  function handleAudioSample(left, right) {
    if (isMute) return;
    var next = (audioWritePtr + 1) % AUDIO_BUF_SIZE;
    if (next === audioReadPtr) return;
    sampleBufL[audioWritePtr] = Math.max(-1, Math.min(1, left || 0));
    sampleBufR[audioWritePtr] = Math.max(-1, Math.min(1, right !== undefined ? right : left || 0));
    audioWritePtr = next;
  }

  function initAudioContext() {
    if (audioCtx) return;
    var AudioCtxClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtxClass) return;
    try {
      audioCtx = new AudioCtxClass();
      audioMasterGain = audioCtx.createGain();
      audioMasterGain.gain.value = isMute ? 0 : 1;
      audioMasterGain.connect(audioCtx.destination);

      audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
      audioScriptNode.onaudioprocess = function(ev) {
        var outL = ev.outputBuffer.getChannelData(0);
        var outR = ev.outputBuffer.getChannelData(1);
        var len = outL.length;

        if (isMute) {
          outL.fill(0);
          outR.fill(0);
          return;
        }

        var avail = (audioWritePtr - audioReadPtr + AUDIO_BUF_SIZE) % AUDIO_BUF_SIZE;
        if (avail < len) {
          outL.fill(0);
          outR.fill(0);
          return;
        }

        for (var i = 0; i < len; i++) {
          outL[i] = sampleBufL[audioReadPtr];
          outR[i] = sampleBufR[audioReadPtr];
          audioReadPtr = (audioReadPtr + 1) % AUDIO_BUF_SIZE;
        }
      };
      audioScriptNode.connect(audioMasterGain);
    } catch (e) {
      console.warn("[NES AUDIO] init error:", e);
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

  // 绑定触控全手势破冰
  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    ["touchstart", "touchend", "touchmove", "click", "keydown", "mousedown"].forEach(function(evt) {
      document.addEventListener(evt, activateAudio, { capture: true, passive: true });
    });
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
    for (var f = 0; f < 60; f++) {
      nes.frame();
    }
    audioReadPtr = audioWritePtr;
  }

  var padConfig = {
    name: '可鲁冒险世界',
    layout: 'two-button',
    stick: false,
    layoutConfig: {
      screenInset: 22,
      bezelInset: 10,
      bezelAbove: 72,
      band: 48,
      topPad: 14
    },
    actions: [
      { id: 'btn-b', key: 'B', label: 'B', color: 'red' },
      { id: 'btn-a', key: 'A', label: 'A', color: 'red' }
    ],
    capsules: [
      { id: 'btn-select', label: '选择' },
      { id: 'btn-start', label: '开始' }
    ]
  };

  var coreInstance = {
    name: "可鲁冒险世界",
    pad: padConfig,

    video: function() {
      return { w: NES_W, h: NES_H };
    },

    source: function() {
      return offscreenCanvas;
    },

    ensureFocus: function() {
      if (typeof window !== "undefined" && typeof window.focus === "function") {
        try { window.focus(); } catch (_) {}
      }
    },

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
      console.log("[NES CORE] 《可鲁冒险世界》NES 引擎加载就绪");

      if (host && typeof host.onReady === "function") {
        host.onReady();
      }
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
      holdBuffer.a = 0;
      holdBuffer.b = 0;
      for (var k in rawButtons) rawButtons[k] = false;
      warmupTitle();
      activateAudio();
      console.log("[NES CORE] 游戏纯内存复位就绪");
    },

    tick: function() {
      if (!nes) return;

      // 维护 8 帧防漏缓冲
      for (var bKey in holdBuffer) {
        if (holdBuffer[bKey] > 0) {
          holdBuffer[bKey]--;
          if (holdBuffer[bKey] <= 0 && !rawButtons[bKey]) {
            var nId = NES_BTN[bKey];
            if (nId !== undefined) nes.buttonUp(1, nId);
          }
        }
      }

      var steps = speedMultiplier || 1;
      for (var s = 0; s < steps; s++) {
        nes.frame();
      }
    },

    setButton: function(btnId, pressed) {
      activateAudio();
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
      rawButtons[norm] = !!pressed;

      var targetNesKey = NES_BTN[norm];
      // 两键/四键兼容：x 映射 b，y 映射 a
      if (targetNesKey === undefined) {
        if (norm === "x") targetNesKey = NES_BTN.b;
        else if (norm === "y") targetNesKey = NES_BTN.a;
      }

      if (targetNesKey !== undefined && nes) {
        if (pressed) {
          holdBuffer[norm] = 8;
          nes.buttonDown(1, targetNesKey);
        } else {
          if (!holdBuffer[norm] || holdBuffer[norm] <= 0) {
            nes.buttonUp(1, targetNesKey);
          }
        }
      }
    },

    buttonDown: function(btnId) {
      coreInstance.setButton(btnId, true);
    },

    buttonUp: function(btnId) {
      coreInstance.setButton(btnId, false);
    },

    setSpeed: function(mul) {
      speedMultiplier = mul || 1;
    },

    setSpeedMultiplier: function(mul) {
      speedMultiplier = mul || 1;
    },

    isMuted: function() {
      return isMute;
    },

    setMute: function(mute) {
      isMute = !!mute;
      if (audioMasterGain) {
        audioMasterGain.gain.value = isMute ? 0 : 1;
      }
      if (!isMute) {
        activateAudio();
      }
    },

    exportState: function() {
      if (!nes) return null;
      try {
        var rawState = nes.toJSON();
        var jsonStr = JSON.stringify(rawState);
        var LZ = (typeof window !== "undefined" && window.LZString)
          ? window.LZString
          : (typeof require !== "undefined" ? require("../handheld/lzstring.js") : null);
        if (LZ && typeof LZ.compressToUTF16 === "function") {
          return LZ.compressToUTF16(jsonStr);
        }
        return jsonStr;
      } catch (e) {
        console.error("[NES STATE] exportState error:", e);
        return null;
      }
    },

    importState: function(compressed) {
      if (!nes || !compressed) return false;
      try {
        var jsonStr = compressed;
        var LZ = (typeof window !== "undefined" && window.LZString)
          ? window.LZString
          : (typeof require !== "undefined" ? require("../handheld/lzstring.js") : null);
        if (LZ && typeof LZ.decompressFromUTF16 === "function") {
          var decomp = LZ.decompressFromUTF16(compressed);
          if (decomp) jsonStr = decomp;
        }
        var rawState = JSON.parse(jsonStr);
        nes.fromJSON(rawState);
        activateAudio();
        return true;
      } catch (e) {
        console.error("[NES STATE] importState error:", e);
        return false;
      }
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
      } catch (err) {
        console.warn("[NES AUDIO] connectRecordingAudio error:", err);
      }
      return null;
    },

    activateAudio: activateAudio,
    audioDiag: function() {
      return {
        audioCtxState: audioCtx ? audioCtx.state : "none",
        sampleRate: audioCtx ? audioCtx.sampleRate : 0,
        isMute: isMute,
        audioPrimes: audioPrimes,
        available: audioAvailable()
      };
    },

    destroy: function() {
      if (nes) nes = null;
      if (audioCtx) {
        try { audioCtx.close(); } catch (_) {}
        audioCtx = null;
      }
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
