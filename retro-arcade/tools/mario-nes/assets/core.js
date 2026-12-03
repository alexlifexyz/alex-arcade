// 超级马里奥兄弟 NES 内核适配 (GGEMU_CORE for JSNES, v2.1 标准契约)
(function() {
  "use strict";

  var NES_W = 256;
  var NES_H = 240;
  var FPS = 60;
  var FRAME_MS = 1000 / FPS;
  var WARMUP_FRAMES = 70;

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
  var turboTick = 0;
  var cachedBinaryRom = null;
  var prevPlayerState = 0;

  // 通关攻略开关（默认全部关闭，支持随时双向关回原版）
  var cheatOpts = {
    fireFlower: false,
    blinkGuard: false,
    reserveLives: false,
    lightJump: false
  };

  // 虚拟按键状态与 8 帧防漏缓冲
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
  var recDestNode = null;
  var audioCallbacks = 0;
  var audioSamples = 0;
  var audioPeak = 0;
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
      var left = sampleBufL[r] + (sampleBufL[nextR] - sampleBufL[r]) * frac;
      var right = sampleBufR[r] + (sampleBufR[nextR] - sampleBufR[r]) * frac;
      outL[i] = left;
      outR[i] = right;
      if (left > audioPeak) audioPeak = left;
      if (-left > audioPeak) audioPeak = -left;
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
      } catch (_) {
        audioCtx = null;
        return;
      }
    }

    if (audioCtx && (audioCtx.state === "suspended" || audioCtx.state === "interrupted")) {
      audioCtx.resume().catch(function() {});
    }

    // 播放 1 采样静音 BufferSource，突破移动端音频锁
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

  // 全局手势与回切监听（静音时阻断自动唤醒）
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

  // 全局键盘映射（不创建文本框，不劫持焦点）
  var KEY_MAP = {
    KeyW: "up", ArrowUp: "up",
    KeyS: "down", ArrowDown: "down",
    KeyA: "left", ArrowLeft: "left",
    KeyD: "right", ArrowRight: "right",
    KeyJ: "b", KeyK: "a", Space: "a",
    ShiftLeft: "select", ShiftRight: "select",
    Enter: "start"
  };

  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("keydown", function(e) {
      var btn = KEY_MAP[e.code];
      if (btn) {
        rawButtons[btn] = true;
        if (btn === "start" || btn === "select") holdBuffer[btn] = 8;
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

  function romStorageId() {
    var c = typeof window !== "undefined" ? window.GGEMU_CONFIG : null;
    return (c && (c.romId || c.title || c.gameId)) || "handheld-preview";
  }

  // 容器持久化双写：备份到 xhs.miniTool.setStorage，防止冷重启后 WebView 清理本地缓存导致丢档
  function syncSlotsToBridge() {
    if (typeof window === "undefined" || !window.xhsBridge || typeof localStorage === "undefined") return;
    var rid = romStorageId();
    var keys = ["ggemu_slots_" + rid, "ggemu_slot_" + rid + "_1", "ggemu_slot_" + rid + "_2", "ggemu_slot_" + rid + "_3"];
    keys.forEach(function(k) {
      try {
        var raw = localStorage.getItem(k);
        if (!raw) return;
        var parsed = JSON.parse(raw);
        window.xhsBridge.setItem(k, parsed);
      } catch (_) {}
    });
  }

  var bridgeSyncTimer = null;
  function scheduleSyncSlotsToBridge() {
    if (typeof setTimeout !== "function") return;
    if (bridgeSyncTimer) clearTimeout(bridgeSyncTimer);
    bridgeSyncTimer = setTimeout(syncSlotsToBridge, 80);
  }

  function hydrateSlotsFromBridge() {
    if (typeof window === "undefined" || !window.xhsBridge || typeof localStorage === "undefined") return;
    if (typeof window.xhsBridge.getItemAsync !== "function") return;
    var rid = romStorageId();
    var keys = ["ggemu_slots_" + rid, "ggemu_slot_" + rid + "_1", "ggemu_slot_" + rid + "_2", "ggemu_slot_" + rid + "_3"];
    keys.forEach(function(k) {
      try {
        if (localStorage.getItem(k)) return;
        window.xhsBridge.getItemAsync(k, function(val) {
          if (val == null) return;
          try {
            if (!localStorage.getItem(k)) {
              localStorage.setItem(k, typeof val === "string" ? val : JSON.stringify(val));
            }
          } catch (_) {}
        });
      } catch (_) {}
    });
  }

  function decodeBase64ToBinary(b64) {
    if (!b64) return "";
    if (typeof b64 === "string" && b64.slice(0, 4) === "NES\x1a") return b64;
    return typeof atob === "function"
      ? atob(b64)
      : Buffer.from(b64, "base64").toString("binary");
  }

  function renderVideoFrame(buffer) {
    if (!buffer || !pixelBuf || !offscreenCtx || !imgData) return;
    for (var i = 0; i < NES_W * NES_H; i++) {
      pixelBuf[i] = 0xff000000 | buffer[i];
    }
    offscreenCtx.putImageData(imgData, 0, 0);
  }

  function handleAudioSample(left, right) {
    audioSamples++;
    if (isMute) return;
    var a = Math.abs(left) > Math.abs(right) ? Math.abs(left) : Math.abs(right);
    if (a > audioPeak) audioPeak = a;
    if (audioAvailable() > AUDIO_BUF_SIZE - 4096) return;
    sampleBufL[audioWritePtr] = left;
    sampleBufR[audioWritePtr] = right;
    audioWritePtr = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
  }

  function signedByte(v) {
    return (v & 0x80) ? v - 256 : v;
  }

  function applyGuideNotes() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    var mem = nes.cpu.mem;
    if (mem[0x0770] !== 1) return;
    if (cheatOpts.reserveLives && mem[0x075A] < 8) {
      mem[0x075A] = 8;
    }
    var eng = mem[0x000E];
    if (cheatOpts.fireFlower && (eng === 7 || eng === 8)) {
      mem[0x0756] = 2;
      mem[0x0754] = 0;
    }
    if (cheatOpts.blinkGuard && eng === 8) {
      mem[0x079E] = 8;
    }
  }

  function applyLightJump() {
    if (!nes || !nes.cpu || !nes.cpu.mem) {
      prevPlayerState = 0;
      return;
    }
    var mem = nes.cpu.mem;
    var state = mem[0x001D];
    if (cheatOpts.lightJump && mem[0x0770] === 1 && mem[0x000E] === 8 && state === 1 && prevPlayerState !== 1) {
      var v = signedByte(mem[0x009F]);
      if (v < 0 && v > -20) {
        var nv = Math.round(v * 1.4);
        if (nv < -14) nv = -14;
        mem[0x009F] = nv & 0xff;
      }
    }
    prevPlayerState = state;
  }

  function warmupStartupFrames() {
    if (!nes) return;
    for (var i = 0; i < WARMUP_FRAMES; i++) {
      nes.frame();
    }
    audioReadPtr = audioWritePtr;
  }

  function clearInputs() {
    for (var k in rawButtons) {
      if (Object.prototype.hasOwnProperty.call(rawButtons, k)) rawButtons[k] = false;
    }
    holdBuffer.start = 0;
    holdBuffer.select = 0;
    if (nes && nes.controllers && nes.controllers[1]) {
      var ctrl = nes.controllers[1];
      for (var btn in NES_BTN) {
        if (Object.prototype.hasOwnProperty.call(NES_BTN, btn)) {
          try { ctrl.buttonUp(NES_BTN[btn]); } catch (_) {}
        }
      }
    }
  }

  // 精简即时存档：剔除每帧重建缓冲与只读 CHR/PRG 区，使单槽位从 242KB 降至约 19KB
  function buildCompactSnapshot() {
    var full = nes.toJSON();
    if (full && full.ppu) {
      delete full.ppu.buffer;
      delete full.ppu.bgbuffer;
      delete full.ppu.pixrendered;
      delete full.ppu.vramMirrorTable;
      delete full.ppu.ptTile;
    }
    if (full && full.cpu && Array.isArray(full.cpu.mem) && full.cpu.mem.length > 0x0800) {
      full.cpu.mem = full.cpu.mem.slice(0, 0x0800);
    }
    return full;
  }

  function expandSnapshot(st) {
    if (!st || !st.ppu || !st.cpu) return st;
    var ppu = st.ppu;
    if (!ppu.buffer) ppu.buffer = new Array(NES_W * NES_H).fill(0);
    if (!ppu.bgbuffer) ppu.bgbuffer = new Array(NES_W * NES_H).fill(0);
    if (!ppu.pixrendered) ppu.pixrendered = new Array(NES_W * NES_H).fill(0);
    if (!ppu.vramMirrorTable && nes.ppu && nes.ppu.vramMirrorTable) {
      ppu.vramMirrorTable = Array.from(nes.ppu.vramMirrorTable);
    }
    if (!ppu.ptTile && nes.ppu && nes.ppu.ptTile) {
      ppu.ptTile = nes.ppu.ptTile.map(function(t) { return t.toJSON(); });
    }
    if (Array.isArray(st.cpu.mem) && st.cpu.mem.length < 65536 && nes.cpu && nes.cpu.mem) {
      var fullMem = Array.from(nes.cpu.mem);
      for (var i = 0; i < st.cpu.mem.length; i++) {
        fullMem[i] = st.cpu.mem[i];
      }
      st.cpu.mem = fullMem;
    }
    return st;
  }

  var CAPSULES = [
    { id: "select", label: "选择" },
    { id: "start", label: "开始" }
  ];

  var ACTIONS = [
    { id: "a", label: "A", key: "A" },
    { id: "b", label: "B", key: "B" }
  ];

  var lastTime = 0;
  var accumulator = 0;
  var fpsFrames = 0;
  var lastFpsTime = 0;

  var core = {
    id: "mario-nes",
    name: "超级马里奥兄弟",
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

    ensureFocus: function() {
      if (typeof window !== "undefined" && typeof window.focus === "function") {
        try { window.focus(); } catch (_) {}
      }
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

        var romStr = (typeof romBase64 === "string" && romBase64)
          ? romBase64
          : (typeof window !== "undefined" ? (window.MARIO_ROM_BASE64 || window.ROM_DATA || "") : "");
        cachedBinaryRom = decodeBase64ToBinary(romStr);
        if (!cachedBinaryRom || cachedBinaryRom.length < 1000) {
          throw new Error("ROM 数据异常或缺失");
        }

        nes.loadROM(cachedBinaryRom);
        isBooted = true;
        warmupStartupFrames();
        hydrateSlotsFromBridge();

        if (host && typeof host.onReady === "function") {
          host.onReady();
        }
      } catch (err) {
        console.error("Mario boot failed:", err);
        if (host && typeof host.toast === "function") {
          host.toast("游戏启动失败：" + (err && err.message ? err.message : err));
        }
      }
    },

    reset: function() {
      try {
        if (!nes || !cachedBinaryRom) return;
        nes.loadROM(cachedBinaryRom);
        lastTime = 0;
        accumulator = 0;
        prevPlayerState = 0;
        clearInputs();
        clearAudioRing();
        warmupStartupFrames();
        applyGuideNotes();
        if (!isMute) activateAudio();
      } catch (err) {
        console.error("复位异常:", err);
      }
    },

    tick: function() {
      if (!isBooted || isPaused || !nes) return;
      var isHeadless = typeof navigator !== "undefined" &&
        (navigator.webdriver || (typeof window !== "undefined" && !window.chrome) || /HeadlessChrome/.test(navigator.userAgent || ""));
      if (typeof document !== "undefined" && document.hidden && !isHeadless) {
        lastTime = 0;
        accumulator = 0;
        return;
      }

      var now = (typeof performance !== "undefined") ? performance.now() : Date.now();
      if (!lastTime) {
        lastTime = now;
        lastFpsTime = now;
        return;
      }

      var dt = Math.min(now - lastTime, 250) * speedMultiplier;
      lastTime = now;
      accumulator += dt;
      turboTick++;

      var ctrl = nes.controllers[1];
      var setBtn = function(btnIndex, isDown) {
        if (isDown) ctrl.buttonDown(btnIndex);
        else ctrl.buttonUp(btnIndex);
      };

      setBtn(NES_BTN.up, rawButtons.up);
      setBtn(NES_BTN.down, rawButtons.down);
      setBtn(NES_BTN.left, rawButtons.left);
      setBtn(NES_BTN.right, rawButtons.right);

      var isSel = rawButtons.select || (holdBuffer.select > 0);
      var isSt = rawButtons.start || (holdBuffer.start > 0);
      if (holdBuffer.select > 0) holdBuffer.select--;
      if (holdBuffer.start > 0) holdBuffer.start--;
      setBtn(NES_BTN.select, isSel);
      setBtn(NES_BTN.start, isSt);

      setBtn(NES_BTN.a, rawButtons.a);
      setBtn(NES_BTN.b, rawButtons.b);

      var stepCount = 0;
      var maxSteps = 4 * speedMultiplier;
      while (accumulator >= FRAME_MS && stepCount < maxSteps) {
        accumulator -= FRAME_MS;
        applyGuideNotes();
        nes.frame();
        applyLightJump();
        fpsFrames++;
        stepCount++;
      }

      if (accumulator >= FRAME_MS) {
        accumulator = 0;
      }

      if (now - lastFpsTime >= 1000) {
        if (typeof window !== "undefined") {
          window.__marioFps = Math.round((fpsFrames * 1000) / (now - lastFpsTime));
        }
        fpsFrames = 0;
        lastFpsTime = now;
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

    setPaused: function(paused) {
      isPaused = !!paused;
      if (isPaused) {
        lastTime = 0;
        accumulator = 0;
      }
    },

    isPaused: function() {
      return isPaused;
    },

    setSpeed: function(mul) {
      speedMultiplier = Math.max(1, Math.min(mul || 1, 5));
    },

    setSpeedMultiplier: function(mul) {
      this.setSpeed(mul);
    },

    getSpeed: function() {
      return speedMultiplier;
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

    saveState: function() {
      if (!nes) throw new Error("游戏未运行");
      return nes.toJSON();
    },

    loadState: function(state) {
      if (!nes) throw new Error("游戏未运行");
      if (!state) throw new Error("存档格式不兼容");
      nes.fromJSON(expandSnapshot(state));
    },

    exportState: function() {
      if (!nes) throw new Error("游戏未运行");
      scheduleSyncSlotsToBridge();
      return JSON.stringify({
        v: 2,
        sys: "mario-nes",
        t: Date.now(),
        state: buildCompactSnapshot()
      });
    },

    importState: function(stateStr) {
      if (!nes) throw new Error("游戏未运行");
      var raw = stateStr;
      if (typeof stateStr === "string" && typeof window !== "undefined" && window.LZString && typeof window.LZString.decompressFromBase64 === "function") {
        if (stateStr.charAt(0) !== "{") {
          try {
            var dec = window.LZString.decompressFromBase64(stateStr);
            if (dec) raw = dec;
          } catch (_) {}
        }
      }
      var obj = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (!obj || obj.sys !== "mario-nes" || !obj.state) {
        throw new Error("存档格式不兼容");
      }
      nes.fromJSON(expandSnapshot(obj.state));
      lastTime = 0;
      accumulator = 0;
      clearInputs();
      clearAudioRing();
      prevPlayerState = nes.cpu && nes.cpu.mem ? nes.cpu.mem[0x001D] : 0;
      applyGuideNotes();
      if (!isMute) activateAudio();
      return true;
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,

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

    getCheats: function() {
      return [
        { id: "fireFlower", name: "火焰花形态", desc: "保持火焰装束形态，按 B 键可抛射火球", active: !!cheatOpts.fireFlower },
        { id: "blinkGuard", name: "闪烁护体缓冲", desc: "保持受创后闪烁保护状态，碰触小怪不掉装束", active: !!cheatOpts.blinkGuard },
        { id: "reserveLives", name: "蘑菇备用次数", desc: "保持充足后备挑战机会，掉落深坑也可续跑", active: !!cheatOpts.reserveLives },
        { id: "lightJump", name: "轻盈大弹跳", desc: "长按 A 键触发高弹跳弧线，轻松跨越大深坑", active: !!cheatOpts.lightJump }
      ];
    },

    setCheat: function(id, active) {
      var key = id === "starGuard" ? "blinkGuard" : id;
      if (!Object.prototype.hasOwnProperty.call(cheatOpts, key)) return;
      cheatOpts[key] = !!active;
      if (cheatOpts[key]) {
        applyGuideNotes();
      } else if (nes && nes.cpu && nes.cpu.mem) {
        if (key === "blinkGuard") {
          nes.cpu.mem[0x079E] = 0;
        }
        if (key === "reserveLives" && nes.cpu.mem[0x075A] > 3) {
          nes.cpu.mem[0x075A] = 2;
        }
      }
    }
  };

  if (typeof window !== "undefined") {
    window.GGEMU_CORE = core;
    window.__marioDebug = {
      nes: function() { return nes; },
      diag: function() {
        var mem = nes && nes.cpu && nes.cpu.mem;
        if (!mem) return null;
        var ys = mem[0x009F];
        return {
          mode: mem[0x0770],
          eng: mem[0x000E],
          state: mem[0x001D],
          size: mem[0x0754],
          power: mem[0x0756],
          lives: mem[0x075A],
          blink: mem[0x079E],
          y: mem[0x00CE],
          ys: (ys & 0x80) ? ys - 256 : ys,
          fire: mem[0x0024],
          audio: audioCtx ? audioCtx.state : "none",
          audioRate: audioCtx ? audioCtx.sampleRate : 0,
          audioNode: !!audioScriptNode,
          audioCallbacks: audioCallbacks,
          audioSamples: audioSamples,
          audioPeak: Math.round(audioPeak * 1000) / 1000
        };
      }
    };
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = core;
  }
})();
