// Super Mario Bros. 3 NES Core Adapter (GGEMU_CORE for JSNES)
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

  function ensureCanvas() {
    if (offscreenCanvas) return;
    if (typeof document !== "undefined" && document.createElement) {
      offscreenCanvas = document.createElement("canvas");
      offscreenCanvas.width = NES_W;
      offscreenCanvas.height = NES_H;
      offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false });
      imgData = offscreenCtx.createImageData(NES_W, NES_H);
      pixelBuf = new Uint32Array(imgData.data.buffer);
    }
  }

  var nes = null;
  var isBooted = false;
  var isPaused = false;
  var isMute = false;
  var speedMultiplier = 1;
  var guideNotesEnabled = false;
  var cachedBinaryRom = null;

  // 虚拟按键状态跟踪 + 关键键 8 帧防漏缓冲
  var rawButtons = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,
    b: false,
    select: false,
    start: false
  };
  var holdBuffer = { start: 0, select: 0 };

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

  // 手机端环形音频缓冲与四重硬件级静音锁
  var AUDIO_BUF_SIZE = 32768;
  var sampleBufL = new Float32Array(AUDIO_BUF_SIZE);
  var sampleBufR = new Float32Array(AUDIO_BUF_SIZE);
  var audioWritePtr = 0;
  var audioReadPtr = 0;
  var audioCtx = null;
  var audioScriptNode = null;
  var masterGain = null;
  var audioCallbacks = 0;
  var recDestNode = null;
  var audioPrimes = 0;

  function audioAvailable() {
    return (audioWritePtr - Math.floor(audioReadPtr) + AUDIO_BUF_SIZE) & (AUDIO_BUF_SIZE - 1);
  }

  function clearAudioRing() {
    sampleBufL.fill(0);
    sampleBufR.fill(0);
    audioWritePtr = 0;
    audioReadPtr = 0;
  }

  function onAudioProcess(e) {
    audioCallbacks++;
    var outL = e.outputBuffer.getChannelData(0);
    var outR = e.outputBuffer.getChannelData(1);
    if (isMute) {
      outL.fill(0);
      outR.fill(0);
      return;
    }
    var rate = audioCtx && audioCtx.sampleRate ? audioCtx.sampleRate : 44100;
    var ratio = 44100 / rate;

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
      if (audioReadPtr >= AUDIO_BUF_SIZE) {
        audioReadPtr -= AUDIO_BUF_SIZE;
      }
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

    if (audioCtx && audioCtx.state === "closed") {
      audioCtx = null;
      audioScriptNode = null;
      masterGain = null;
    }

    if (!audioCtx && typeof window !== "undefined") {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        try {
          audioCtx = new AC({ sampleRate: 44100 });
        } catch (_) {
          audioCtx = new AC();
        }
      } catch (e) {
        audioCtx = null;
        return;
      }
    }

    if (audioCtx && (audioCtx.state === "suspended" || audioCtx.state === "interrupted")) {
      audioCtx.resume().catch(function() {});
    }

    // 播放 1 个采样的静音 BufferSource，强制激活移动端底层硬件
    if (audioCtx && audioPrimes < 5) {
      audioPrimes++;
      try {
        var dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || 44100);
        dummy.connect(audioCtx.destination);
        dummy.start(0);
      } catch (_) {}
    }

    if (audioCtx && !audioScriptNode) {
      try {
        masterGain = audioCtx.createGain();
        masterGain.gain.value = isMute ? 0 : 1;
        masterGain.connect(audioCtx.destination);

        audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
        audioScriptNode.onaudioprocess = onAudioProcess;
        audioScriptNode.connect(masterGain);
        if (recDestNode) {
          try { audioScriptNode.connect(recDestNode); } catch (_) {}
        }
        audioReadPtr = audioWritePtr;
      } catch (e) {
        console.warn("createScriptProcessor fail:", e);
      }
    }
  }

  // 手机全手势捕获监听，用户任意点触瞬间激活 WebAudio
  if (typeof document !== "undefined" && document.addEventListener) {
    ["touchstart", "touchend", "touchmove", "click", "keydown", "mousedown"].forEach(function(evt) {
      document.addEventListener(evt, function() {
        if (!isMute) activateAudio();
      }, { capture: true, passive: true });
    });

    document.addEventListener("visibilitychange", function() {
      if (document.visibilityState === "visible" && !isMute) {
        activateAudio();
      }
    });
  }

  // 键盘映射 (全局监听，纯内存捕获，严禁 focus input)
  var KEY_MAP = {
    KeyW: "up", ArrowUp: "up",
    KeyS: "down", ArrowDown: "down",
    KeyA: "left", ArrowLeft: "left",
    KeyD: "right", ArrowRight: "right",
    KeyJ: "b", KeyK: "a",
    ShiftLeft: "select", ShiftRight: "select",
    Enter: "start"
  };

  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("keydown", function(e) {
      var btn = KEY_MAP[e.code];
      if (btn) {
        rawButtons[btn] = true;
        if (e.preventDefault) e.preventDefault();
      }
    });

    window.addEventListener("keyup", function(e) {
      var btn = KEY_MAP[e.code];
      if (btn) {
        rawButtons[btn] = false;
        if (e.preventDefault) e.preventDefault();
      }
    });
  }

  // 掌机外壳规范：两键倾斜布局 (A在右上、B在左下)
  var CAPSULES = [
    { id: "select", label: "选择" },
    { id: "start", label: "开始" }
  ];

  var ACTIONS = [
    { id: "a", label: "A", key: "A" },
    { id: "b", label: "B", key: "B" }
  ];

  function renderVideoFrame(buffer) {
    if (!buffer || !pixelBuf || !offscreenCtx || !imgData) return;
    for (var i = 0; i < NES_W * NES_H; i++) {
      pixelBuf[i] = 0xFF000000 | buffer[i];
    }
    offscreenCtx.putImageData(imgData, 0, 0);
  }

  function handleAudioSample(left, right) {
    if (isMute) return;
    var nextPtr = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
    if (nextPtr === Math.floor(audioReadPtr)) return;
    sampleBufL[audioWritePtr] = left;
    sampleBufR[audioWritePtr] = right;
    audioWritePtr = nextPtr;
  }

  function decodeBase64ToBinary(b64) {
    if (!b64) return "";
    if (typeof b64 === "string" && b64.slice(0, 4) === "NES\x1a") return b64;
    var binStr = typeof atob === "function"
      ? atob(b64)
      : Buffer.from(b64, "base64").toString("binary");
    return binStr;
  }

  // 通关攻略（默认关闭、双向可逆）
  var cheatOpts = { leaf: false, pmeter: false, reserve: false };

  function applyResidentCheats() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    var mem = nes.cpu.mem;
    if (guideNotesEnabled || cheatOpts.reserve) {
      if (mem[0x0736] < 98) mem[0x0736] = 98;
    }
    if (guideNotesEnabled || cheatOpts.leaf) {
      if (mem[0x00ED] < 3) mem[0x00ED] = 3;
    }
    if (guideNotesEnabled || cheatOpts.pmeter) {
      mem[0x03DD] = 0x7F;
    }
  }

  function warmupStartupFrames() {
    if (!nes) return;
    for (var i = 0; i < 25; i++) {
      nes.frame();
    }
    audioReadPtr = audioWritePtr;
  }

  var lastTime = 0;
  var accumulator = 0;

  var core = {
    id: "mario3-nes",
    name: "超级马里奥兄弟3",
    pad: {
      stick: false,
      layout: "two-button",
      layoutConfig: {
        screenInset: 20,
        bezelInset: 10,
        bezelAbove: 46,
        band: 44,
        topPad: 14
      },
      actions: ACTIONS,
      geom: { rf: 0.75, dd: 1.5, hit: 12 },
      capsules: CAPSULES
    },

    video: function() {
      return { w: NES_W, h: NES_H };
    },

    source: function() {
      ensureCanvas();
      return offscreenCanvas;
    },

    boot: function(romBase64, host) {
      try {
        ensureCanvas();
        if (!isMute) activateAudio();
        var NESClass = (typeof window !== "undefined" && window.NES_MODULE && window.NES_MODULE.default)
          ? window.NES_MODULE.default
          : null;
        if (!NESClass) {
          throw new Error("JSNES 内核未就绪 (NES_MODULE missing)");
        }

        nes = new NESClass({
          onFrame: renderVideoFrame,
          onAudioSample: handleAudioSample,
          sampleRate: 44100
        });

        var romData = (typeof romBase64 === "string")
          ? romBase64
          : (typeof window !== "undefined" ? (window.ROM_DATA || window.SMB3_ROM_BASE64) : "");
        cachedBinaryRom = decodeBase64ToBinary(romData);
        if (!cachedBinaryRom || cachedBinaryRom.length < 1000) {
          throw new Error("ROM 数据无效");
        }
        nes.loadROM(cachedBinaryRom);
        isBooted = true;
        warmupStartupFrames();

        if (host && host.onReady) {
          host.onReady();
        }
        if (host && host.toast) {
          setTimeout(function() {
            host.toast("按开始键进入大地图，开启经典背景音乐");
          }, 800);
        }
      } catch (err) {
        console.error("马里奥3代内核启动失败:", err);
        if (host && host.toast) {
          host.toast("模拟器启动失败：" + (err && err.message ? err.message : err));
        }
      }
    },

    reset: function() {
      try {
        if (!nes || !cachedBinaryRom) return;
        nes.loadROM(cachedBinaryRom);
        lastTime = 0;
        accumulator = 0;
        for (var k in rawButtons) {
          if (Object.prototype.hasOwnProperty.call(rawButtons, k)) rawButtons[k] = false;
        }
        holdBuffer.start = 0;
        holdBuffer.select = 0;
        warmupStartupFrames();
        applyResidentCheats();
        if (!isMute) activateAudio();
      } catch (err) {
        console.error("复位异常:", err);
      }
    },

    ensureFocus: function() {
      if (typeof window !== "undefined" && typeof window.focus === "function") {
        try { window.focus(); } catch (_) {}
      }
    },

    tick: function() {
      if (!nes || isPaused || !isBooted) return;

      var now = (typeof performance !== "undefined") ? performance.now() : Date.now();
      if (!lastTime) {
        lastTime = now;
        return;
      }

      var dt = Math.min(now - lastTime, 250) * speedMultiplier;
      lastTime = now;
      accumulator += dt;

      var ctrl = nes.controllers[1];
      var setBtn = function(btnIdx, pressed) {
        if (pressed) ctrl.buttonDown(btnIdx);
        else ctrl.buttonUp(btnIdx);
      };

      var selDown = rawButtons.select || holdBuffer.select > 0;
      var stDown = rawButtons.start || holdBuffer.start > 0;
      if (holdBuffer.select > 0) holdBuffer.select--;
      if (holdBuffer.start > 0) holdBuffer.start--;

      setBtn(NES_BTN.start, stDown);
      setBtn(NES_BTN.select, selDown);
      setBtn(NES_BTN.a, rawButtons.a);
      setBtn(NES_BTN.b, rawButtons.b);
      setBtn(NES_BTN.up, rawButtons.up);
      setBtn(NES_BTN.down, rawButtons.down);
      setBtn(NES_BTN.left, rawButtons.left);
      setBtn(NES_BTN.right, rawButtons.right);

      var stepCount = 0;
      var maxSteps = 4 * speedMultiplier;
      while (accumulator >= FRAME_MS && stepCount < maxSteps) {
        accumulator -= FRAME_MS;
        stepCount++;
        applyResidentCheats();
        nes.frame();
      }

      if (accumulator >= FRAME_MS) {
        accumulator = 0;
      }
    },

    setButton: function(btnId, pressed) {
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
      if (norm === "x") norm = "a";
      if (norm === "y") norm = "b";
      var val = !!pressed;
      if (Object.prototype.hasOwnProperty.call(rawButtons, norm)) {
        rawButtons[norm] = val;
        if (val && (norm === "start" || norm === "select")) {
          holdBuffer[norm] = 8;
        }
      }
      if (val && !isMute) activateAudio();
    },

    setSpeed: function(speed) {
      speedMultiplier = Math.max(1, Math.min(speed || 1, 5));
    },

    setSpeedMultiplier: function(speed) {
      this.setSpeed(speed);
    },

    setMuted: function(muted) {
      isMute = !!muted;
      if (masterGain) masterGain.gain.value = isMute ? 0 : 1;
      if (isMute) {
        clearAudioRing();
      } else {
        activateAudio();
      }
      return isMute;
    },

    setMute: function(muted) { return this.setMuted(muted); },
    isMuted: function() { return isMute; },
    isMute: function() { return isMute; },
    toggleMute: function() { return this.setMuted(!isMute); },

    setGuideNotes: function(enable) {
      guideNotesEnabled = !!enable;
      applyResidentCheats();
      return guideNotesEnabled;
    },

    isGuideNotes: function() {
      return guideNotesEnabled;
    },

    isVipActive: function() {
      return guideNotesEnabled;
    },

    setVipActive: function(active) {
      return this.setGuideNotes(active);
    },

    getCheats: function() {
      return [
        { id: "leaf", name: "超级狸猫叶", desc: "保持飞天狸猫形态，可挥尾攻击与缓降", active: !!cheatOpts.leaf },
        { id: "pmeter", name: "P槽蓄力起飞", desc: "助跑能量保持饱满，随时展翅升空", active: !!cheatOpts.pmeter },
        { id: "reserve", name: "蘑菇小屋续关", desc: "保留充足挑战次数，随时可关回原版", active: !!cheatOpts.reserve }
      ];
    },

    setCheat: function(id, on) {
      if (!Object.prototype.hasOwnProperty.call(cheatOpts, id)) return;
      cheatOpts[id] = !!on;
      if (cheatOpts[id]) {
        applyResidentCheats();
      } else if (nes && nes.cpu && nes.cpu.mem) {
        if (id === "reserve" && nes.cpu.mem[0x0736] > 4) {
          nes.cpu.mem[0x0736] = 4;
        }
        if (id === "pmeter") {
          nes.cpu.mem[0x03DD] = 0;
        }
      }
    },

    exportState: function() {
      if (!nes) throw new Error("游戏未运行");
      var json = JSON.stringify({
        v: 1,
        sys: "mario3-nes",
        t: Date.now(),
        state: nes.toJSON()
      });
      if (typeof window !== "undefined" && window.LZString && typeof window.LZString.compressToBase64 === "function") {
        return window.LZString.compressToBase64(json);
      }
      return json;
    },

    importState: function(stateStr) {
      if (!nes) throw new Error("游戏未运行");
      var raw = stateStr;
      if (typeof stateStr === "string" && typeof window !== "undefined" && window.LZString && typeof window.LZString.decompressFromBase64 === "function") {
        try {
          var dec = window.LZString.decompressFromBase64(stateStr);
          if (dec) raw = dec;
        } catch (_) {}
      }
      var obj = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (!obj || obj.sys !== "mario3-nes" || !obj.state) {
        throw new Error("存档格式不兼容");
      }
      nes.fromJSON(obj.state);
      applyResidentCheats();
      if (!isMute) activateAudio();
      return true;
    },

    activateAudio: activateAudio,

    connectRecordingAudio: function(destNode) {
      activateAudio();
      if (!audioCtx) return null;
      if (audioCtx.state === "suspended" || audioCtx.state === "interrupted") {
        audioCtx.resume().catch(function() {});
      }
      if (!audioScriptNode) {
        try {
          masterGain = audioCtx.createGain();
          masterGain.gain.value = isMute ? 0 : 1;
          masterGain.connect(audioCtx.destination);
          audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
          audioScriptNode.onaudioprocess = onAudioProcess;
          audioScriptNode.connect(masterGain);
          audioReadPtr = audioWritePtr;
        } catch (e) {
          console.warn("createScriptProcessor fail:", e);
        }
      }
      if (destNode) {
        recDestNode = destNode;
        if (audioScriptNode) {
          try { audioScriptNode.connect(destNode); } catch (_) {}
        }
        return null;
      }
      if (!audioScriptNode || typeof audioCtx.createMediaStreamDestination !== "function") {
        return null;
      }
      try {
        if (!core._recDest) {
          core._recDest = audioCtx.createMediaStreamDestination();
          audioScriptNode.connect(core._recDest);
        }
        var tracks = core._recDest.stream.getAudioTracks();
        return tracks && tracks.length ? tracks[0] : null;
      } catch (err) {
        console.error("接入录制音轨失败:", err);
        return null;
      }
    },

    getAudioNode: function() {
      return this.connectRecordingAudio();
    },

    audioDiag: function() {
      return {
        ok: audioCallbacks > 0 && !!audioCtx && audioCtx.state === "running",
        contextState: audioCtx ? audioCtx.state : "none",
        sampleRate: audioCtx ? audioCtx.sampleRate : 0,
        callbacks: audioCallbacks,
        nodeAttached: !!audioScriptNode,
        primes: audioPrimes,
        muted: isMute
      };
    },

    resumeAudio: function() {
      if (!isMute) activateAudio();
    }
  };

  if (typeof window !== "undefined") window.GGEMU_CORE = core;
  if (typeof module !== "undefined" && module.exports) module.exports = core;
})();
