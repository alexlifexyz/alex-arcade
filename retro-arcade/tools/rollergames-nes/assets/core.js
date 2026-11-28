// 红白机经典动作游戏《暴力溜冰》核心适配器 (GGEMU_CORE for JSNES + Mapper 4)
// 遵循 AGENTS.md 规范：两键掌机 + 32768 环形缓冲区音频 + 四重静音锁 + 59s 录屏分流 + 785 帧秒开标题 + 纯内存复位 + 双向可逆通关攻略
(function() {
  "use strict";

  var NES_W = 256;
  var NES_H = 240;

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

  // 持久化静音配置同步
  try {
    if (typeof localStorage !== "undefined") {
      var sRaw = localStorage.getItem("ggemu_settings");
      if (sRaw) {
        var sParsed = JSON.parse(sRaw);
        if (sParsed && typeof sParsed.sound === "boolean") {
          isMute = !sParsed.sound;
        }
      }
    }
  } catch (_) {}

  var holdBuffer = { start: 0, select: 0, a: 0, b: 0 };
  var rawButtons = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, x: false, y: false, select: false, start: false
  };

  // NES 真实控制器映射: A=跳跃(0), B=攻击(1), Select=选择(2), Start=开始(3)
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

  // 通关攻略（默认全部关闭，100% 双向可逆）
  var cheats = {
    armor: false,
    backup: false,
    special: false
  };

  function applyRomCheatPatches() {
    if (!nes || !nes.rom || !nes.rom.rom) return;
    var romBanks = nes.rom.rom;
    // PRG 0x1f788 -> bank 7, offset 0x3788: DEC $32 (0xC6) <-> LDA $32 (0xA5)
    if (romBanks[7] && romBanks[7].length > 0x3788) {
      romBanks[7][0x3788] = cheats.backup ? 0xA5 : 0xC6;
    }
    // PRG 0x0d2e0 -> bank 3, offset 0x12e0: DEC $94 (0xC6) <-> BIT $94 (0x24)
    if (romBanks[3] && romBanks[3].length > 0x12e0) {
      romBanks[3][0x12e0] = cheats.special ? 0x24 : 0xC6;
    }
  }

  function applyRamCheatEffects() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    if (!cheats.armor) return;
    var mem = nes.cpu.mem;
    // 仅在关卡游玩态（剩余滑手 > 0、计时器 > 0、体力处于 1..11 之间）补满体力 12
    if (mem[0x0032] > 0 && mem[0x0082] > 0 && mem[0x04CE] > 0 && mem[0x04CE] < 12) {
      mem[0x04CE] = 12;
    }
  }

  function getCheats() {
    return [
      {
        id: "armor",
        name: "护具加厚",
        desc: "赛场受创后自动回复体力，取消即恢复正常扣血",
        active: cheats.armor
      },
      {
        id: "backup",
        name: "备用滑手",
        desc: "失误跌落时保留当前滑手数，取消即恢复正常扣减",
        active: cheats.backup
      },
      {
        id: "special",
        name: "能量满格",
        desc: "施展回旋必杀技不消耗次数，取消即恢复正常消耗",
        active: cheats.special
      }
    ];
  }

  function setCheat(id, active) {
    if (cheats[id] !== undefined) {
      cheats[id] = !!active;
      applyRomCheatPatches();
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
  var audioPrimes = 0;
  var recDestNode = null;

  function audioAvailable() {
    return (audioWritePtr - audioReadPtr + AUDIO_BUF_SIZE) % AUDIO_BUF_SIZE;
  }

  function clearAudioRing() {
    audioReadPtr = audioWritePtr;
    sampleBufL.fill(0);
    sampleBufR.fill(0);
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
    var AudioCtxClass = (typeof window !== "undefined") ? (window.AudioContext || window.webkitAudioContext) : null;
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

        var avail = audioAvailable();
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
    if (audioCtx && audioPrimes < 6) {
      audioPrimes++;
      try {
        var dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || 44100);
        dummy.connect(audioCtx.destination);
        dummy.start(0);
      } catch (_) {}
    }
  }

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

  function prepareRomString(data) {
    if (!data) return "";
    var u8 = null;
    if (typeof data === "string") {
      try {
        var dec = atob(data);
        if (dec.indexOf("NES") === 0) {
          u8 = new Uint8Array(dec.length);
          for (var k = 0; k < dec.length; k++) u8[k] = dec.charCodeAt(k);
        }
      } catch (_) {}
      if (!u8) {
        u8 = new Uint8Array(data.length);
        for (var j = 0; j < data.length; j++) u8[j] = data.charCodeAt(j) & 0xff;
      }
    } else if (data instanceof Uint8Array || (data && data.constructor && data.constructor.name === "Uint8Array")) {
      u8 = new Uint8Array(data);
    } else if (data && data.buffer) {
      u8 = new Uint8Array(data.buffer.slice ? data.buffer.slice(data.byteOffset || 0, (data.byteOffset || 0) + data.byteLength) : data.buffer);
    } else if (data && data.byteLength !== undefined) {
      u8 = new Uint8Array(data);
    }
    if (!u8 || u8.length < 16) return "";

    var str = "";
    var CHUNK = 0x8000;
    for (var i = 0; i < u8.length; i += CHUNK) {
      str += String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK));
    }
    return str;
  }

  function warmupTitle() {
    // 步进 785 帧跳过 Ultra Logo 与版权声明，直出《ROLLERGAMES》大标题
    for (var f = 1; f <= 785; f++) {
      nes.frame();
    }
    clearAudioRing();
  }

  // 键盘快捷映射
  var KEY_MAP = {
    38: "up", 87: "up",
    40: "down", 83: "down",
    37: "left", 65: "left",
    39: "right", 68: "right",
    74: "a", 75: "b",
    13: "start", 16: "select"
  };

  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("keydown", function(ev) {
      var mapped = KEY_MAP[ev.keyCode];
      if (mapped && coreInstance) {
        coreInstance.setButton(mapped, true);
        if (ev.preventDefault) ev.preventDefault();
      }
    });
    window.addEventListener("keyup", function(ev) {
      var mapped = KEY_MAP[ev.keyCode];
      if (mapped && coreInstance) {
        coreInstance.setButton(mapped, false);
        if (ev.preventDefault) ev.preventDefault();
      }
    });
  }

  var padConfig = {
    name: "暴力溜冰",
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
    id: "rollergames-nes",
    name: "暴力溜冰",
    pad: padConfig,

    ensureFocus: function() {
      if (typeof window !== "undefined" && typeof window.focus === "function") {
        try { window.focus(); } catch (_) {}
      }
    },

    video: function() {
      return { w: NES_W, h: NES_H };
    },

    source: function() {
      return offscreenCanvas;
    },

    boot: function(romInput, host) {
      if (isBooted && nes) {
        if (host && typeof host.onReady === "function") host.onReady();
        return;
      }

      var src = romInput || (typeof window !== "undefined" ? (window.ROM_BUFFER || window.ROM_DATA) : null);
      rawBinRom = prepareRomString(src);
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
      applyRomCheatPatches();
      warmupTitle();
      isBooted = true;
      console.log("[NES CORE] 《暴力溜冰》美版就绪");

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
      applyRomCheatPatches();

      holdBuffer.start = 0;
      holdBuffer.select = 0;
      holdBuffer.a = 0;
      holdBuffer.b = 0;
      for (var k in rawButtons) rawButtons[k] = false;
      warmupTitle();
      activateAudio();
      console.log("[NES CORE] 纯内存复位完成");
    },

    tick: function() {
      if (!nes) return;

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
        applyRamCheatEffects();
      }
    },

    setButton: function(btnId, pressed) {
      activateAudio();
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
      rawButtons[norm] = !!pressed;

      var targetNesKey = NES_BTN[norm];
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

    getSpeedMultiplier: function() {
      return speedMultiplier;
    },

    getSpeed: function() {
      return speedMultiplier;
    },

    toggleSpeed: function() {
      speedMultiplier = speedMultiplier === 1 ? 3 : 1;
      return speedMultiplier;
    },

    isMuted: function() {
      return isMute;
    },

    isMute: function() {
      return isMute;
    },

    setMute: function(mute) {
      isMute = !!mute;
      if (audioMasterGain) {
        audioMasterGain.gain.value = isMute ? 0 : 1;
      }
      if (isMute) {
        clearAudioRing();
      } else {
        activateAudio();
      }
    },

    setMuted: function(mute) {
      coreInstance.setMute(mute);
    },

    toggleMute: function() {
      coreInstance.setMute(!isMute);
      return isMute;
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
        applyRomCheatPatches();
        clearAudioRing();
        activateAudio();
        return true;
      } catch (e) {
        console.error("[NES STATE] importState error:", e);
        return false;
      }
    },

    saveState: function() {
      return coreInstance.exportState();
    },

    loadState: function(raw) {
      return coreInstance.importState(raw);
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

    getAudioNode: function() {
      return coreInstance.connectRecordingAudio();
    },

    activateAudio: activateAudio,

    resumeAudio: function() {
      if (!isMute && audioCtx && audioCtx.state !== "running") {
        audioCtx.resume().catch(function() {});
      }
    },

    audioDiag: function() {
      return {
        audioCtxState: audioCtx ? audioCtx.state : "none",
        sampleRate: audioCtx ? audioCtx.sampleRate : 0,
        isMute: isMute,
        audioPrimes: audioPrimes,
        available: audioAvailable()
      };
    },

    getCheats: getCheats,
    setCheat: setCheat,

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
