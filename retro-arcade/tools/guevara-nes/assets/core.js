// core-nes.js - 纯净 NES/FC 标准内核适配器 (GGEMU_CORE for JSNES)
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
      offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false });
      imgData = offscreenCtx.createImageData(NES_W, NES_H);
      pixelBuf = new Uint32Array(imgData.data.buffer);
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

  // 通关攻略状态（默认开启 9 命续航，支持双人）
  var guideState = {
    reserveLives: true,
    armorShield: false,
    laserGear: false,
    rapidFire: false,
    tankEndure: false
  };
  var rapidTick = 0;
  var prevLaserOn = false;
  var prevShieldOn = false;

  function applyGuideStep() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    var mem = nes.cpu.mem;
    var lives = mem[0x0028];
    var livesP2 = mem[0x0029];
    if (guideState.reserveLives) {
      if (lives >= 1 && lives < 9) mem[0x0028] = 9;
      if (livesP2 >= 1 && livesP2 < 9) mem[0x0029] = 9;
    }
    if (lives < 1 || lives > 9) return;
    if (guideState.armorShield) {
      mem[0x0680] = 120;
      prevShieldOn = true;
    } else if (prevShieldOn) {
      mem[0x0680] = 0;
      prevShieldOn = false;
    }
    if (guideState.laserGear) {
      mem[0x0600] = 4;
      prevLaserOn = true;
    } else if (prevLaserOn) {
      if (mem[0x0600] === 4) mem[0x0600] = 0;
      prevLaserOn = false;
    }
    if (guideState.tankEndure && mem[0x04C2] > 0 && mem[0x04C2] < 240) {
      mem[0x04C2] = 240;
    }
  }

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
    if (isMute) {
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
      try {
        try { audioCtx = new AC({ sampleRate: 44100 }); } catch (_) { audioCtx = new AC(); }
      } catch (_) {
        return;
      }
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
    var n = typeof cfg.warmupFrames === "number" ? cfg.warmupFrames : 420;
    var pulses = [15, 120, 230, 340];
    if (!nes) return;
    for (var f = 1; f <= n; f++) {
      var pressStart = false;
      for (var p = 0; p < pulses.length; p++) {
        if (f >= pulses[p] && f < pulses[p] + 6) { pressStart = true; break; }
      }
      if (pressStart) nes.buttonDown(1, NES_BTN.start);
      else nes.buttonUp(1, NES_BTN.start);
      nes.frame();
    }
    nes.buttonUp(1, NES_BTN.start);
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
      return { w: NES_W, h: NES_H };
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
        var mod = (typeof window !== "undefined" && window.NES_MODULE) ? window.NES_MODULE : (typeof NES_MODULE !== "undefined" ? NES_MODULE : null);
        var NESClass = mod ? (mod.NES || (mod.default && (mod.default.NES || mod.default))) : null;
        if (!NESClass) throw new Error("NES 模拟内核未加载");

        var src = romData || (typeof window !== "undefined" ? (window.ROM_BUFFER || window.ROM_DATA || window.ROM_BASE64) : null);
        cachedRomStr = toBinaryString(src);
        if (!cachedRomStr || cachedRomStr.length < 1000) throw new Error("ROM 数据无效");

        nes = new NESClass({
          onFrame: renderVideoFrame,
          onAudioSample: handleAudioSample,
          sampleRate: 44100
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
      setBtn(NES_BTN.a, rawButtons.a);
      var fireB = rawButtons.b;
      if (fireB && guideState.rapidFire) {
        rapidTick = (rapidTick + 1) & 3;
        fireB = rapidTick < 2;
      } else {
        rapidTick = 0;
      }
      setBtn(NES_BTN.b, fireB);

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
        applyGuideStep();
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
      if (norm === "x") norm = "a";
      if (norm === "y") norm = "b";
      if (tgtButtons.hasOwnProperty(norm)) {
        tgtButtons[norm] = down;
        if (down && (norm === "start" || norm === "select")) {
          tgtHold[norm] = 8;
        }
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
        { id: "reserveLives", name: "战地增援", desc: "保持充裕后备兵力（9 名），随时可取消恢复原版消耗", active: !!guideState.reserveLives },
        { id: "armorShield", name: "战地护体", desc: "开启护体防撞保护轻松突围，关闭即恢复正常受击", active: !!guideState.armorShield },
        { id: "laserGear", name: "强力激光炮", desc: "进关后切换 L 型激光重炮（B 键射击，A 键手榴弹与进出战车）", active: !!guideState.laserGear },
        { id: "rapidFire", name: "连发火力", desc: "按住 B 键自动高频连射，不干扰 A 键手榴弹与操作战车", active: !!guideState.rapidFire },
        { id: "tankEndure", name: "战车持久", desc: "乘上战地坦克后自动保持耐久充沛，关闭即恢复原版油耗", active: !!guideState.tankEndure }
      ];
    },

    setCheat: function (id, active) {
      if (typeof id === "boolean") {
        var on = id;
        guideState.reserveLives = on;
        guideState.armorShield = on;
        guideState.laserGear = on;
        guideState.rapidFire = on;
        guideState.tankEndure = on;
        return;
      }
      if (id === "all") {
        var on = !!active;
        guideState.reserveLives = on;
        guideState.armorShield = on;
        guideState.laserGear = on;
        guideState.rapidFire = on;
        guideState.tankEndure = on;
        return;
      }
      if (guideState.hasOwnProperty(id)) {
        guideState[id] = !!active;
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
      for (var k in rawButtons) { if (rawButtons.hasOwnProperty(k)) rawButtons[k] = false; }
      holdBuffer.start = 0;
      holdBuffer.select = 0;
      rapidTick = 0;
      nes.loadROM(cachedRomStr);
      lastTime = 0;
      accumulator = 0;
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
        return true;
      } catch (_) {
        return false;
      }
    }
  };

  if (typeof window !== "undefined") window.GGEMU_CORE = core;
  if (typeof module !== "undefined" && module.exports) module.exports = core;
})();
