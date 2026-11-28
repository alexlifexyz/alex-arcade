// 红白机经典动作中文神作《上尉密令：美国队长》核心适配器 (GGEMU_CORE for JSNES + Mapper 192 CHR-RAM)
// 遵循 AGENTS.md 规范：两键掌机 + 32768 环形缓冲区音频 + 四重静音锁 + 59s 录屏分流 + Mapper 192 中文动态字模 + 秒开脉冲 + 纯内存复位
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

  // NES 真实控制器映射: A=跳跃(0), B=攻击/飞盾(1), Select=选择(2), Start=开始(3)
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

  // Mapper 192 (外星汉化 FS308: MMC3 + 4KB CHR-RAM banks 8..11) 状态存储
  var chrRam = new Uint8Array(4096);
  var slotBanks = new Int32Array(8);
  var chrRamTiles = null;

  function rebuildChrRamTiles(nesInst) {
    if (!nesInst || !nesInst.ppu || !nesInst.ppu.ptTile || !nesInst.ppu.ptTile[0]) return;
    var TileClass = nesInst.ppu.ptTile[0].constructor;
    if (!chrRamTiles) {
      chrRamTiles = new Array(256);
      for (var i = 0; i < 256; i++) chrRamTiles[i] = new TileClass();
    }
    for (var t = 0; t < 256; t++) {
      var tileBase = t * 16;
      for (var y = 0; y < 8; y++) {
        chrRamTiles[t].setScanline(y, chrRam[tileBase + y], chrRam[tileBase + y + 8]);
      }
    }
  }

  function setupMapper192(nesInst) {
    if (!nesInst || !nesInst.mmap || !nesInst.ppu) return;
    rebuildChrRamTiles(nesInst);

    var mmap = nesInst.mmap;
    var ppu = nesInst.ppu;
    var origLoad1k = mmap.load1kVromBank.bind(mmap);

    mmap.load1kVromBank = function(bank1k, addr) {
      var slot = (addr >> 10) & 7;
      slotBanks[slot] = bank1k;
      if (bank1k >= 8 && bank1k <= 11) {
        ppu.triggerRendering();
        var srcOff = (bank1k - 8) * 1024;
        for (var i = 0; i < 1024; i++) {
          ppu.vramMem[addr + i] = chrRam[srcOff + i];
        }
        var baseTile = addr >> 4;
        var ramTileOff = (bank1k - 8) * 64;
        for (var n = 0; n < 64; n++) {
          ppu.ptTile[baseTile + n] = chrRamTiles[ramTileOff + n];
        }
        return;
      }
      origLoad1k(bank1k, addr);
    };

    var origVramWrite = ppu.vramWrite.bind(ppu);
    ppu.vramWrite = function(val) {
      var addr = ppu.vramAddress & 0x3fff;
      if (addr < 0x2000) {
        var slot = (addr >> 10) & 7;
        var bank = slotBanks[slot];
        if (bank >= 8 && bank <= 11) {
          ppu.triggerRendering();
          var ramOff = (bank - 8) * 1024 + (addr & 1023);
          chrRam[ramOff] = val;
          ppu.vramMem[addr] = val;
          var tileOff = (bank - 8) * 64 + ((addr & 1023) >> 4);
          var y = addr & 7;
          var base = addr & 0xfff0;
          chrRamTiles[tileOff].setScanline(y, ppu.vramMem[base + y], ppu.vramMem[base + y + 8]);
          ppu.ptTile[addr >> 4] = chrRamTiles[tileOff];
          ppu._incrementVramAddress();
          ppu.cntsFromAddress();
          ppu.regsFromAddress();
          return;
        }
      }
      origVramWrite(val);
    };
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

  // 读取 ROM 并自动把 Mapper 192 映射为 MMC3 装载
  function preparePatchedRomString(data) {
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

    // 检测若是 Mapper 192 则在内存副本临时置为 Mapper 4 (MMC3) 以便装载
    var origMapper = (u8[6] >> 4) | (u8[7] & 0xf0);
    if (origMapper === 192) {
      u8[6] = (u8[6] & 0x0f) | (4 << 4);
      u8[7] = (u8[7] & 0x0f);
    }

    var str = "";
    var CHUNK = 0x8000;
    for (var i = 0; i < u8.length; i += CHUNK) {
      str += String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK));
    }
    return str;
  }

  function warmupTitle() {
    // 步进 420 帧并在 f=260/360 触发 START 脉冲，跳过版权字母页与 Data East 过场，直出中文大标题
    for (var f = 1; f <= 420; f++) {
      if (f === 260 || f === 360) nes.buttonDown(1, NES_BTN.start);
      if (f === 268 || f === 368) nes.buttonUp(1, NES_BTN.start);
      nes.frame();
    }
    nes.buttonUp(1, NES_BTN.start);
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
    name: "上尉密令：美国队长",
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
    name: "上尉密令：美国队长",
    pad: padConfig,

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
      rawBinRom = preparePatchedRomString(src);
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
      chrRam.fill(0);
      slotBanks.fill(0);
      chrRamTiles = null;

      nes = new NESClass({
        onFrame: renderVideoFrame,
        onAudioSample: handleAudioSample,
        sampleRate: audioCtx ? audioCtx.sampleRate : 44100
      });
      nes.loadROM(rawBinRom);
      setupMapper192(nes);
      warmupTitle();
      isBooted = true;
      console.log("[NES CORE] 《上尉密令：美国队长》Mapper 192 中文版就绪");

      if (host && typeof host.onReady === "function") {
        host.onReady();
      }
    },

    reset: function() {
      if (!rawBinRom) return;
      var NESClass = (typeof window !== "undefined" && window.NES_MODULE && window.NES_MODULE.default)
        ? window.NES_MODULE.default : null;
      if (!NESClass) return;

      chrRam.fill(0);
      slotBanks.fill(0);
      chrRamTiles = null;

      nes = new NESClass({
        onFrame: renderVideoFrame,
        onAudioSample: handleAudioSample,
        sampleRate: audioCtx ? audioCtx.sampleRate : 44100
      });
      nes.loadROM(rawBinRom);
      setupMapper192(nes);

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

    isMuted: function() {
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

    exportState: function() {
      if (!nes) return null;
      try {
        var rawState = nes.toJSON();
        rawState.mapper192 = {
          chrRam: Array.from(chrRam),
          slotBanks: Array.from(slotBanks)
        };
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
        if (rawState.mapper192) {
          if (Array.isArray(rawState.mapper192.chrRam)) chrRam.set(rawState.mapper192.chrRam);
          if (Array.isArray(rawState.mapper192.slotBanks)) slotBanks.set(rawState.mapper192.slotBanks);
        }
        chrRamTiles = null;
        setupMapper192(nes);
        // 重新绑定当前 slot 的 CHR-RAM tile
        for (var sl = 0; sl < 8; sl++) {
          if (slotBanks[sl] >= 8 && slotBanks[sl] <= 11) {
            nes.mmap.load1kVromBank(slotBanks[sl], sl * 1024);
          }
        }
        clearAudioRing();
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
