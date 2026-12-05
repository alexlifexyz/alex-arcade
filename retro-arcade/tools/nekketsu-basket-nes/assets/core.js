// 热血篮球 (Nekketsu! Street Basket: Ganbare Dunk Heroes) NES/FC 内核适配器 (GGEMU_CORE for JSNES)
(function () {
  "use strict";

  var NES_W = 256;
  var NES_H = 240;
  var FRAME_MS = 1000 / 60;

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
      try {
        offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false, colorSpace: "srgb" });
      } catch (_) {
        offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false });
      }
      if (offscreenCtx && offscreenCtx.createImageData) {
        imgData = offscreenCtx.createImageData(NES_W, NES_H);
        pixelBuf = new Uint32Array(imgData.data.buffer);
      }
    }
  }

  var nes = null;
  var cachedRomStr = "";
  var isBooted = false;
  var isMute = false;
  var speedMultiplier = 1;
  var lastTime = 0;
  var accumulator = 0;

  var rawButtons = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, select: false, start: false
  };
  var holdBuffer = { start: 0, select: 0 };
  var rawButtonsP2 = { up: false, down: false, left: false, right: false, a: false, b: false, turboA: false, turboB: false, select: false, start: false };
  var holdBufferP2 = { a: 0, b: 0, select: 0, start: 0 };

  var NES_BTN = {
    a: 0, b: 1, select: 2, start: 3,
    up: 4, down: 5, left: 6, right: 7
  };

  // 安全可逆「通关攻略」（默认全部关闭，可随时关回原版，不含任何敏感词）
  var cheats = {
    topgear: false,
    dunkmacro: false
  };
  var macroButtons = { l: false, r: false };
  var backupEquip = null;
  var backupBag = null;

  // 经内存实测验证的顶级装备组合：衬衫 0x09(全属性最高) + 短裤 0x12 + 战靴 0x1F(全属性最高)
  var TOP_SHIRT = 0x09;
  var TOP_PANTS = 0x12;
  var TOP_SHOES = 0x1F;
  // 16 格热门特技装备库（覆盖二段跳、高弹跳、高速、全能套装）
  var TOP_BAG = [0x09, 0x1F, 0x12, 0x08, 0x1C, 0x14, 0x04, 0x0D, 0x1D, 0x16, 0x00, 0x0A, 0x0C, 0x10, 0x11, 0x05];

  function isGameEntered() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return false;
    var mem = nes.cpu.mem;
    // 进入模式/大地图/选人/球场后，0x06d4 >= 2 且非标题清零状态
    return mem[0x06d4] >= 2;
  }

  function restoreTopGear() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    var mem = nes.cpu.mem;
    if (backupEquip && isGameEntered()) {
      for (var i = 0; i < 12; i++) mem[0x06e4 + i] = backupEquip[i];
    }
    if (backupBag && isGameEntered()) {
      for (var j = 0; j < 16; j++) mem[0x00d3 + j] = backupBag[j];
    }
    backupEquip = null;
    backupBag = null;
  }

  function applyCheats() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    var mem = nes.cpu.mem;
    if (!isGameEntered()) return;

    if (cheats.topgear) {
      if (!backupEquip) {
        backupEquip = [];
        for (var i = 0; i < 12; i++) backupEquip.push(mem[0x06e4 + i]);
      }
      if (!backupBag) {
        backupBag = [];
        for (var j = 0; j < 16; j++) backupBag.push(mem[0x00d3 + j]);
      }
      for (var p = 0; p < 4; p++) {
        var base = 0x06e4 + p * 3;
        if (mem[base] === 0xFF) mem[base] = TOP_SHIRT;
        if (mem[base + 1] === 0xFF) mem[base + 1] = TOP_PANTS;
        if (mem[base + 2] === 0xFF) mem[base + 2] = TOP_SHOES;
      }
      for (var k = 0; k < 16; k++) {
        if (mem[0x00d3 + k] === 0xFF) mem[0x00d3 + k] = TOP_BAG[k];
      }
    } else if (backupEquip || backupBag) {
      restoreTopGear();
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
    if (isMute) return;
    if (audioAvailable() >= AUDIO_BUF_SIZE - 2) return;
    sampleBufL[audioWritePtr] = left;
    sampleBufR[audioWritePtr] = right;
    audioWritePtr = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
  }

  function onAudioProcess(e) {
    var outL = e.outputBuffer.getChannelData(0);
    var outR = e.outputBuffer.getChannelData(1);
    if (isMute || !isBooted) {
      outL.fill(0);
      outR.fill(0);
      return;
    }
    var rate = (audioCtx && audioCtx.sampleRate) ? audioCtx.sampleRate : 44100;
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
      if (audioReadPtr >= AUDIO_BUF_SIZE) audioReadPtr -= AUDIO_BUF_SIZE;
    }
  }

  function ensureAudioNodes() {
    if (audioCtx && audioCtx.state === "closed") {
      audioCtx = null;
      audioScriptNode = null;
      masterGain = null;
    }
    if (!audioCtx && typeof window !== "undefined") {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        try { audioCtx = new AC({ sampleRate: 44100 }); } catch (_) { audioCtx = new AC(); }
      } catch (_) {
        return;
      }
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

    ensureAudioNodes();
    if (masterGain) masterGain.gain.value = isMute ? 0 : 1;

    if (audioCtx && (audioCtx.state === "suspended" || audioCtx.state === "interrupted")) {
      audioCtx.resume().catch(function () {});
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

  function renderVideoFrame(fb) {
    if (!pixelBuf || !offscreenCtx || !imgData) return;
    for (var i = 0; i < 61440; i++) {
      pixelBuf[i] = 0xFF000000 | fb[i];
    }
    offscreenCtx.putImageData(imgData, 0, 0);
  }

  function toBinaryString(romData) {
    if (!romData) return "";
    if (typeof romData === "string") {
      if (romData.slice(0, 4) === "NES\x1a") return romData;
      if (typeof atob === "function") return atob(romData);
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
    var n = typeof cfg.warmupFrames === "number" ? cfg.warmupFrames : 120;
    if (!nes) return;
    for (var f = 1; f <= n; f++) {
      if (f >= 68 && f < 76) nes.buttonDown(1, NES_BTN.start);
      else nes.buttonUp(1, NES_BTN.start);
      nes.frame();
    }
    nes.buttonUp(1, NES_BTN.start);
    clearAudioRing();
  }

  var padConfig = {
    name: "热血篮球",
    layout: "two-button",
    stick: false,
    actions: [
      { id: "b", label: "B" },
      { id: "a", label: "A" }
    ],
    capsules: [
      { id: "select", label: "选择" },
      { id: "start", label: "开始" }
    ]
  };

  var core = {
    name: "热血篮球",
    pad: padConfig,

    video: function () {
      return { w: NES_W, h: NES_H };
    },

    source: function () {
      ensureCanvas();
      return offscreenCanvas;
    },

    _getNes: function () {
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

        ensureAudioNodes();
        nes = new NESClass({
          onFrame: renderVideoFrame,
          onAudioSample: handleAudioSample,
          sampleRate: (audioCtx && audioCtx.sampleRate) ? audioCtx.sampleRate : 44100
        });
        nes.loadROM(cachedRomStr);
        isBooted = true;
        lastTime = 0;
        accumulator = 0;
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
      var dt = Math.min(Math.max(0, now - lastTime), 250) * speedMultiplier;
      lastTime = now;
      accumulator += dt;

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
      var macroAB = cheats.dunkmacro && (macroButtons.l || macroButtons.r);
      setBtn(NES_BTN.a, rawButtons.a || macroAB);
      setBtn(NES_BTN.b, rawButtons.b || macroAB);

      var selDown = rawButtons.select || holdBuffer.select > 0;
      var stDown = rawButtons.start || holdBuffer.start > 0;
      if (holdBuffer.select > 0) holdBuffer.select--;
      if (holdBuffer.start > 0) holdBuffer.start--;
      setBtn(NES_BTN.select, selDown);
      setBtn(NES_BTN.start, stDown);

      var maxSteps = 4 * speedMultiplier;
      var steps = 0;
      while (accumulator >= FRAME_MS && steps < maxSteps) {
        accumulator -= FRAME_MS;
        applyCheats();
        nes.frame();
        applyCheats();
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
      if (norm === "x") {
        if (cheats.dunkmacro) {
          macroButtons.r = down;
          if (down && !isMute) activateAudio();
          return;
        }
        norm = "a";
      }
      if (norm === "y") norm = "b";
      if (norm === "l" || norm === "r") {
        macroButtons[norm] = down;
        if (down && !isMute) activateAudio();
        return;
      }
      if (tgtButtons.hasOwnProperty(norm)) {
        tgtButtons[norm] = down;
        if (down && (norm === "start" || norm === "select")) {
          tgtHold[norm] = 8;
        }
      }
      if (down && !isMute) activateAudio();
    },

    setSpeed: function (mul) {
      speedMultiplier = Math.max(1, Math.min(Number(mul) || 1, 5));
    },

    setSpeedMultiplier: function (mul) {
      this.setSpeed(mul);
    },

    setMute: function (m) {
      isMute = !!m;
      if (masterGain) masterGain.gain.value = isMute ? 0 : 1;
      if (isMute) clearAudioRing();
      else activateAudio();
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
        { id: "topgear", name: "最强特技神装", desc: "为全队穿戴高阶衬衫、短裤与战靴并解锁16件特技装备，大幅提升弹跳速度命中，关闭还原", active: !!cheats.topgear },
        { id: "dunkmacro", name: "一键超级灌篮", desc: "按 L 或 R 键（四键版 X 键）同步触发 A+B 超级灌篮与飞踢招式，单手轻松施展", active: !!cheats.dunkmacro }
      ];
    },

    setCheat: function (id, enabled) {
      if (!(id in cheats)) return;
      cheats[id] = !!enabled;
      if (id === "topgear") {
        if (cheats.topgear) applyCheats();
        else restoreTopGear();
      }
      if (id === "dunkmacro" && !cheats.dunkmacro) {
        macroButtons.l = false;
        macroButtons.r = false;
      }
    },

    connectRecordingAudio: function () {
      if (!isMute) activateAudio();
      else ensureAudioNodes();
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
      return {
        ok: !!(audioCtx && audioCtx.state === "running"),
        state: audioCtx ? audioCtx.state : "none",
        sampleRate: audioCtx ? audioCtx.sampleRate : 0,
        muted: isMute,
        available: audioAvailable()
      };
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,

    reset: function () {
      if (!nes || !cachedRomStr) return;
      for (var k in rawButtons) {
        if (rawButtons.hasOwnProperty(k)) rawButtons[k] = false;
      }
      macroButtons.l = false;
      macroButtons.r = false;
      holdBuffer.start = 0;
      holdBuffer.select = 0;
      backupEquip = null;
      backupBag = null;
      nes.loadROM(cachedRomStr);
      lastTime = 0;
      accumulator = 0;
      warmupFrames();
      activateAudio();
    },

    exportState: function () {
      if (!nes) return null;
      try {
        var json = JSON.stringify({ v: 1, plat: "nes", state: nes.toJSON() });
        if (typeof window !== "undefined" && window.LZString && window.LZString.compressToBase64) {
          return window.LZString.compressToBase64(json);
        }
        return json;
      } catch (_) {
        return null;
      }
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
        clearAudioRing();
        activateAudio();
        return true;
      } catch (_) {
        return false;
      }
    }
  };

  if (typeof window !== "undefined") {
    window.GGEMU_CORE = core;
    window.NES_CORE = core;
  }
  if (typeof module !== "undefined" && module.exports) module.exports = core;
})();
