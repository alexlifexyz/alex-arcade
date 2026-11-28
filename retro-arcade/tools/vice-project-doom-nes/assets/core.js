// core.js - 火炮 (Vice: Project Doom - NES) 纯净定制内核适配器 (GGEMU_CORE for JSNES)
(function () {
  "use strict";

  var NES_W = 256;
  var NES_H = 240;
  var FRAME_MS = 1000 / 60;

  var offscreenCanvas = null;
  var offscreenCtx = null;
  var offscreenImg = null;
  var offscreenBuf32 = null;
  var pendingVideoBuf = null;

  function ensureCanvas() {
    if (!offscreenCanvas) {
      if (typeof document !== "undefined" && typeof document.createElement === "function") {
        offscreenCanvas = document.createElement("canvas");
        offscreenCanvas.width = NES_W;
        offscreenCanvas.height = NES_H;
        offscreenCtx = offscreenCanvas.getContext("2d", { colorSpace: "srgb" }) || offscreenCanvas.getContext("2d");
        if (offscreenCtx && typeof offscreenCtx.createImageData === "function") {
          offscreenImg = offscreenCtx.createImageData(NES_W, NES_H);
          offscreenBuf32 = new Uint32Array(offscreenImg.data.buffer);
        }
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
    turboB: false
  };
  var holdBuffer = { start: 0, select: 0 };

  var NES_BTN = {
    a: 0, b: 1, select: 2, start: 3,
    up: 4, down: 5, left: 6, right: 7
  };

  // --- 通关攻略（安全双向可逆内存方案，符合规范第 39 条：全部采用游戏内特工装备术语） ---
  var cheatsState = {
    armor: false,   // 战勤防弹护甲 (0x0280 = 20)
    bullet: false,  // 战术手枪弹药 (0x035F = 99)
    grenade: false, // 高爆手榴爆弹 (0x0360 = 99)
    lives: false    // 特遣后援增援 (0x0362 = 9)
  };

  function applyCheats() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    var mem = nes.cpu.mem;
    if (cheatsState.armor && mem[0x0280] > 0 && mem[0x0280] < 20) {
      mem[0x0280] = 20;
    }
    if (cheatsState.bullet && mem[0x035F] < 90) {
      mem[0x035F] = 99;
    }
    if (cheatsState.grenade && mem[0x0360] < 90) {
      mem[0x0360] = 99;
    }
    if (cheatsState.lives && mem[0x0362] < 9) {
      mem[0x0362] = 9;
    }
  }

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

  function audioAvailable() {
    return (audioWritePtr - Math.floor(audioReadPtr) + AUDIO_BUF_SIZE) & (AUDIO_BUF_SIZE - 1);
  }

  function clearAudioRing() {
    sampleBufL.fill(0);
    sampleBufR.fill(0);
    audioWritePtr = 0;
    audioReadPtr = 0;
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

  var lastOutL = 0;
  var lastOutR = 0;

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

    // 防止后台切回或首次解锁积压过大产生延迟与错音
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
    if (audioCtx) return;
    try {
      var AC = (typeof window !== "undefined") ? (window.AudioContext || window.webkitAudioContext) : null;
      if (!AC) return;
      try {
        audioCtx = new AC({ sampleRate: 44100 });
      } catch (_) {
        audioCtx = new AC();
      }
      masterGain = audioCtx.createGain ? audioCtx.createGain() : null;
      if (masterGain) {
        masterGain.gain.value = isMute ? 0 : 1;
        masterGain.connect(audioCtx.destination);
      }
      if (audioCtx.createScriptProcessor) {
        audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
      } else if (audioCtx.createJavaScriptNode) {
        audioScriptNode = audioCtx.createJavaScriptNode(2048, 0, 2);
      }
      if (audioScriptNode) {
        audioScriptNode.onaudioprocess = onAudioProcess;
        audioScriptNode.connect(masterGain || audioCtx.destination);
      }
    } catch (_) {}
  }

  function activateAudio() {
    if (!audioCtx) initAudioContext();
    if (!audioCtx) return;
    try {
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(function () {});
      }
      if (audioAvailable() > 4096) {
        audioReadPtr = (audioWritePtr - 2048 + AUDIO_BUF_SIZE) & (AUDIO_BUF_SIZE - 1);
      }
      if (masterGain) {
        masterGain.gain.value = isMute ? 0 : 1;
      }
      if (audioPrimes < 3 && !isMute) {
        audioPrimes++;
        var osc = audioCtx.createOscillator();
        var g = audioCtx.createGain();
        g.gain.value = 0.0001;
        osc.connect(g);
        g.connect(masterGain || audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.02);
      }
    } catch (_) {}
  }

  function renderVideoFrame(buffer) {
    pendingVideoBuf = buffer;
  }

  function flushVideoFrame() {
    var buffer = pendingVideoBuf;
    if (!buffer || !offscreenCtx || !offscreenImg || !offscreenBuf32) return;
    pendingVideoBuf = null;
    var len = Math.min(buffer.length, offscreenBuf32.length);
    for (var i = 0; i < len; i++) {
      offscreenBuf32[i] = 0xFF000000 | buffer[i];
    }
    offscreenCtx.putImageData(offscreenImg, 0, 0);
  }

  function toBinaryString(romData) {
    if (!romData) return "";
    if (typeof romData === "string") {
      if (typeof window !== "undefined" && window.atob) {
        try {
          return window.atob(romData);
        } catch (_) {
          return romData;
        }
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
    var n = typeof cfg.warmupFrames === "number" ? cfg.warmupFrames : 300;
    if (!nes) return;
    isWarmup = true;
    for (var f = 0; f < n; f++) {
      nes.frame();
    }
    flushVideoFrame();
    isWarmup = false;
    clearAudioRing();
  }

  var padConfig = {
    layout: "diamond",
    stick: false,
    actions: [
      { id: "b", label: "跳跃", key: "B", role: "跳跃" },
      { id: "a", label: "攻击", key: "A", role: "攻击" },
      { id: "x", label: "换武", key: "X", role: "换武" },
      { id: "y", label: "连击", key: "Y", role: "连击" }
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

    video: function () {
      return { w: NES_W, h: NES_H };
    },

    source: function () {
      ensureCanvas();
      return offscreenCanvas;
    },

    rawNes: function () {
      return nes;
    },

    ensureFocus: function () {
      if (typeof window !== "undefined" && typeof window.focus === "function") {
        try { window.focus(); } catch (_) {}
      }
    },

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

      applyCheats();

      var setBtn = function (idx, down) {
        if (down) nes.buttonDown(1, idx);
        else nes.buttonUp(1, idx);
      };

      setBtn(NES_BTN.up, rawButtons.up);
      setBtn(NES_BTN.down, rawButtons.down);
      setBtn(NES_BTN.left, rawButtons.left);
      setBtn(NES_BTN.right, rawButtons.right);

      // 连击逻辑 (Turbo NES B)
      var turboB = rawButtons.turboB ? ((turboCounter % 4) < 2) : false;
      setBtn(NES_BTN.a, rawButtons.a);
      setBtn(NES_BTN.b, rawButtons.b || turboB);

      var selDown = rawButtons.select || holdBuffer.select > 0;
      var stDown = rawButtons.start || holdBuffer.start > 0;
      if (holdBuffer.select > 0) holdBuffer.select--;
      if (holdBuffer.start > 0) holdBuffer.start--;
      setBtn(NES_BTN.select, selDown);
      setBtn(NES_BTN.start, stDown);

      var maxSteps = 2 * speedMultiplier;
      var steps = 0;
      while (accumulator >= FRAME_MS && steps < maxSteps) {
        accumulator -= FRAME_MS;
        nes.frame();
        steps++;
      }
      if (steps > 0) flushVideoFrame();
      if (accumulator >= FRAME_MS) accumulator = 0;
    },

    setButton: function (btnId, pressed) {
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
      var down = !!pressed;

      // 黄金人机工效与经典手感硬件映射：
      // 正下方 b (黄色主位) -> NES A (跳跃 / 飞车加速)
      // 正右方 a (红色主位) -> NES B (近战斩击 / 枪械射击)
      // 正上方 x (绿色推按) -> NES SELECT (切换战术武器：光剑 / 手枪 / 爆弹)
      // 正左方 y (蓝色位) -> 连打连射攻击 (Turbo NES B)
      // 肩键 l -> NES SELECT (快速换武器)
      // 肩键 r -> 连打连射攻击 (Turbo NES B)
      if (norm === "x" || norm === "l") {
        if (down) holdBuffer.select = 8;
      } else if (norm === "y" || norm === "r") {
        rawButtons.turboB = down;
      } else if (norm === "b") {
        rawButtons.a = down;
      } else if (norm === "a") {
        rawButtons.b = down;
      } else if (norm === "select") {
        rawButtons.select = down;
        if (down) holdBuffer.select = 8;
      } else if (norm === "start") {
        rawButtons.start = down;
        if (down) holdBuffer.start = 8;
      } else if (rawButtons.hasOwnProperty(norm)) {
        rawButtons[norm] = down;
      }

      if (down && !isMute) activateAudio();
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

    getCheats: function () {
      return [
        { id: "armor", name: "战勤防弹护甲", desc: "特工受创体力保持充沛", active: !!cheatsState.armor },
        { id: "bullet", name: "战术手枪弹药", desc: "特工点射子弹自动装填充足", active: !!cheatsState.bullet },
        { id: "grenade", name: "高爆手榴爆弹", desc: "特工携行战术爆弹充足", active: !!cheatsState.grenade },
        { id: "lives", name: "特遣后援出击", desc: "保持行动后备增援名额", active: !!cheatsState.lives }
      ];
    },

    setCheat: function (id, active) {
      if (cheatsState.hasOwnProperty(id)) {
        cheatsState[id] = !!active;
      }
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
      if (!nes || !cachedRomStr) return;
      nes.loadROM(cachedRomStr);
      lastTime = 0;
      accumulator = 0;
      holdBuffer.start = 0;
      holdBuffer.select = 0;
      warmupFrames();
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
        return true;
      } catch (_) {
        return false;
      }
    }
  };

  if (typeof window !== "undefined") window.GGEMU_CORE = core;
  if (typeof module !== "undefined" && module.exports) module.exports = core;
})();
