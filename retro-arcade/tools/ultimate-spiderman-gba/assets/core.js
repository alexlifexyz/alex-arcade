// 终极蜘蛛侠 (Ultimate Spider-Man - GBA) 掌机驱动
// 遵循 AGENTS.md v2.1 规范：默认 GBA 拱桥掌机（兼容切换超任四键）+ 四重硬件静音锁 + 59s 录屏音轨 + 双向可逆通关攻略
(function () {
  "use strict";

  var gba = null;
  var canvas = null;
  var isMute = false;
  var speedMultiplier = 1;
  var recAudioDest = null;
  var recAudioTrack = null;
  var hostCallbacks = null;
  var romCache = null;
  var iosKeepAliveAudio = null;
  var audioPrimes = 0;

  var holdFrames = { start: 0, select: 0 };
  var rawHeld = { start: false, select: false };

  // 安全双向可逆「通关攻略」（仅在关卡实战 maxHp > 0 时生效，默认关闭，无敏感词）
  var ADDR_MAX_HP = 0x0200B160;
  var ADDR_CUR_HP = 0x0200B164;
  var ADDR_WEB_FLUID = 0x0200B168;
  var cheatsState = {
    suitPulse: false,
    webRefill: false
  };
  var cheatBackup = {
    suitPulse: null,
    webRefill: null
  };

  var padConfig = {
    name: "终极蜘蛛侠",
    layout: "diamond",
    stick: false,
    actions: [
      { id: "btn-b", key: "B", label: "出拳", color: "yellow" },
      { id: "btn-a", key: "A", label: "跳跃", color: "red" },
      { id: "btn-x", key: "X", label: "踢击", color: "green" },
      { id: "btn-y", key: "Y", label: "蛛丝", color: "blue" }
    ],
    shoulders: [
      { id: "btn-l", label: "L" },
      { id: "btn-r", label: "R" }
    ],
    capsules: [
      { id: "btn-select", label: "选择" },
      { id: "btn-start", label: "开始" }
    ]
  };

  function mapButtonToGbaKey(rawBtnId) {
    if (!gba || !gba.keypad) return -1;
    var norm = String(rawBtnId || "").toLowerCase().replace(/^btn-/, "");
    switch (norm) {
      case "up": return gba.keypad.UP;
      case "down": return gba.keypad.DOWN;
      case "left": return gba.keypad.LEFT;
      case "right": return gba.keypad.RIGHT;
      case "a": return gba.keypad.A;
      case "b": return gba.keypad.B;
      case "x": return gba.keypad.R;
      case "y": return gba.keypad.L;
      case "l": return gba.keypad.L;
      case "r": return gba.keypad.R;
      case "select": return gba.keypad.SELECT;
      case "start": return gba.keypad.START;
      case "gba-a": return gba.keypad.A;
      case "gba-b": return gba.keypad.B;
      case "gba-l": return gba.keypad.L;
      case "gba-r": return gba.keypad.R;
      default: return -1;
    }
  }

  function pressGbaKey(keyIndex, down) {
    if (!gba || !gba.keypad || keyIndex < 0) return;
    if (down) {
      gba.keypad.currentDown &= ~(1 << keyIndex);
    } else {
      gba.keypad.currentDown |= (1 << keyIndex);
    }
  }

  function clearAllInputs() {
    holdFrames.start = 0;
    holdFrames.select = 0;
    rawHeld.start = false;
    rawHeld.select = false;
    if (gba && gba.keypad) {
      gba.keypad.currentDown = 0x03FF;
    }
  }

  function isInStage() {
    if (!gba || !gba.mmu) return false;
    try {
      var maxHp = gba.mmu.loadU16(ADDR_MAX_HP);
      var curHp = gba.mmu.loadU16(ADDR_CUR_HP);
      return maxHp >= 50 && maxHp <= 500 && curHp > 0 && curHp <= 500;
    } catch (_) {
      return false;
    }
  }

  function applyCheatsInTick() {
    if (!isInStage()) return;
    try {
      var maxHp = gba.mmu.loadU16(ADDR_MAX_HP);
      if (cheatsState.suitPulse) {
        var hp = gba.mmu.loadU16(ADDR_CUR_HP);
        if (cheatBackup.suitPulse === null) {
          cheatBackup.suitPulse = hp;
        }
        if (hp < maxHp) {
          gba.mmu.store16(ADDR_CUR_HP, maxHp);
        }
      }
      if (cheatsState.webRefill) {
        var web = gba.mmu.loadU16(ADDR_WEB_FLUID);
        if (cheatBackup.webRefill === null) {
          cheatBackup.webRefill = web;
        }
        if (web < 50) {
          gba.mmu.store16(ADDR_WEB_FLUID, 50);
        }
      }
    } catch (_) {}
  }

  function revertSingleCheat(id) {
    if (!isInStage()) {
      cheatBackup[id] = null;
      return;
    }
    try {
      if (id === "suitPulse" && cheatBackup.suitPulse !== null) {
        var maxHp = gba.mmu.loadU16(ADDR_MAX_HP);
        var valHp = Math.max(1, Math.min(cheatBackup.suitPulse, maxHp));
        gba.mmu.store16(ADDR_CUR_HP, valHp);
      } else if (id === "webRefill" && cheatBackup.webRefill !== null) {
        var valWeb = Math.max(0, Math.min(cheatBackup.webRefill, 400));
        gba.mmu.store16(ADDR_WEB_FLUID, valWeb);
      }
    } catch (_) {}
    cheatBackup[id] = null;
  }

  function clearAudioBuffers() {
    if (!gba || !gba.audio) return;
    var aud = gba.audio;
    try {
      if (aud.buffers && aud.buffers[0] && aud.buffers[1]) {
        if (typeof aud.buffers[0].fill === "function") aud.buffers[0].fill(0);
        if (typeof aud.buffers[1].fill === "function") aud.buffers[1].fill(0);
      }
      if (Array.isArray(aud.fifoA)) aud.fifoA.length = 0;
      if (Array.isArray(aud.fifoB)) aud.fifoB.length = 0;
      aud.fifoASample = 0;
      aud.fifoBSample = 0;
      aud.samplePointer = 0;
      aud.outputPointer = 0;
      aud.backup = 0;
    } catch (_) {}
  }

  function syncAudioHardwareLock() {
    if (!gba || !gba.audio) return;
    var aud = gba.audio;
    aud.masterEnable = !isMute;
    aud.masterVolume = isMute ? 0 : 1.0;
    if (typeof aud.setMute === "function") {
      try { aud.setMute(isMute); } catch (_) {}
    }
    if (isMute) {
      clearAudioBuffers();
      if (iosKeepAliveAudio && typeof iosKeepAliveAudio.pause === "function") {
        try { iosKeepAliveAudio.pause(); } catch (_) {}
      }
      if (aud.context && aud.context.state === "running" && typeof aud.context.suspend === "function") {
        try { aud.context.suspend().catch(function () {}); } catch (_) {}
      }
    } else {
      if (aud.context && aud.jsAudio && typeof aud.jsAudio.connect === "function") {
        try { aud.jsAudio.connect(aud.context.destination); } catch (_) {}
      }
      if (!aud.enabled && typeof aud.writeEnable === "function") {
        try { aud.writeEnable(1); } catch (_) {}
      }
    }
  }

  function ensureIosKeepAliveAudio() {
    if (iosKeepAliveAudio || typeof document === "undefined" || typeof document.createElement !== "function") return;
    try {
      var a = document.createElement("audio");
      a.setAttribute("playsinline", "");
      a.setAttribute("webkit-playsinline", "");
      a.loop = true;
      a.volume = 0.01;
      // 0.1s 极简静音 WAV Data URI，用于穿透 iOS 物理静音键
      a.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
      a.style.display = "none";
      if (document.body && typeof document.body.appendChild === "function") {
        document.body.appendChild(a);
      }
      iosKeepAliveAudio = a;
    } catch (_) {}
  }

  function activateAudio() {
    // 四重静音锁第 4 层：静音状态下彻底阻断全局手势唤醒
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

    ensureIosKeepAliveAudio();
    if (iosKeepAliveAudio && typeof iosKeepAliveAudio.play === "function") {
      try {
        var p = iosKeepAliveAudio.play();
        if (p && typeof p.catch === "function") p.catch(function () {});
      } catch (_) {}
    }

    if (!gba || !gba.audio) return;
    var aud = gba.audio;
    aud.masterEnable = true;
    aud.masterVolume = 1.0;

    var ctx = aud.context;
    if (ctx) {
      if ((ctx.state === "suspended" || ctx.state === "interrupted") && typeof ctx.resume === "function") {
        try { ctx.resume().catch(function () {}); } catch (_) {}
      }
      if (aud.jsAudio && typeof aud.jsAudio.connect === "function") {
        try { aud.jsAudio.connect(ctx.destination); } catch (_) {}
      }
      if (!aud.enabled && typeof aud.writeEnable === "function") {
        try { aud.writeEnable(1); } catch (_) {}
      }
      if (audioPrimes < 5 && typeof ctx.createBuffer === "function" && typeof ctx.createBufferSource === "function") {
        try {
          var buf = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
          var src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(ctx.destination);
          src.start(0);
          audioPrimes++;
        } catch (_) {}
      }
      if (recAudioDest && aud.jsAudio && typeof aud.jsAudio.connect === "function") {
        try { aud.jsAudio.connect(recAudioDest); } catch (_) {}
      }
    }
  }

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    ["touchstart", "touchend", "click", "keydown", "mousedown"].forEach(function (evt) {
      document.addEventListener(evt, activateAudio, { capture: true, passive: true });
    });
  }

  function decodeRomBuffer(targetRom) {
    if (!targetRom) return null;
    if (typeof targetRom === "string") {
      var binaryString = atob(targetRom);
      var len = binaryString.length;
      var bytes = new Uint8Array(len);
      for (var i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      return bytes.buffer;
    }
    if (targetRom instanceof ArrayBuffer) return targetRom;
    if (ArrayBuffer.isView(targetRom)) {
      return targetRom.buffer.slice(targetRom.byteOffset, targetRom.byteOffset + targetRom.byteLength);
    }
    return targetRom;
  }

  // 开机预热脉冲：480 帧静音直达《终极蜘蛛侠》双主角主标题（Start Game）
  function runBootWarmup() {
    if (!gba || !gba.keypad) return;
    var prevEnable = gba.audio ? gba.audio.masterEnable : true;
    if (gba.audio) gba.audio.masterEnable = false;

    gba.keypad.currentDown = 0x03FF;
    for (var f = 1; f <= 480; f++) {
      if (f === 60 || f === 120 || f === 180 || f === 240 || f === 300) {
        pressGbaKey(gba.keypad.START, true);
      } else if (f === 68 || f === 128 || f === 188 || f === 248 || f === 308) {
        pressGbaKey(gba.keypad.START, false);
      } else if (f === 410) {
        pressGbaKey(gba.keypad.B, true);
      } else if (f === 418) {
        pressGbaKey(gba.keypad.B, false);
      }
      gba.step();
    }
    gba.keypad.currentDown = 0x03FF;
    clearAudioBuffers();
    if (gba.audio) gba.audio.masterEnable = !isMute && prevEnable;
  }

  var coreInstance = {
    name: "终极蜘蛛侠",
    pad: padConfig,

    video: function () {
      return { w: 240, h: 160 };
    },

    source: function () {
      return canvas;
    },

    ensureFocus: function () {
      if (typeof window !== "undefined" && typeof window.focus === "function") {
        try { window.focus(); } catch (_) {}
      }
    },

    boot: function (romData, host) {
      hostCallbacks = host || {};

      if (!canvas && typeof document !== "undefined" && typeof document.createElement === "function") {
        canvas = document.createElement("canvas");
        canvas.width = 240;
        canvas.height = 160;
        try {
          canvas.getContext("2d", { colorSpace: "srgb" });
        } catch (_) {}
      }

      if (!gba) {
        gba = new window.GameBoyAdvance();
        if (canvas) gba.setCanvas(canvas);
      }

      try {
        var savedMute = localStorage.getItem("ultimate_spiderman_gba_mute") || localStorage.getItem("ggemu_mute");
        if (savedMute !== null) {
          isMute = (savedMute === "true");
        }
      } catch (_) {}

      var targetRom = romData || (typeof window !== "undefined" ? (window.ROM_BUFFER || window.ROM_DATA || window.ROM_BASE64) : null);
      if (!targetRom && typeof window !== "undefined" && window.ROM_READY && typeof window.ROM_READY.then === "function") {
        window.ROM_READY.then(function (buf) {
          coreInstance.boot(buf, host);
        });
        return;
      }

      try {
        targetRom = decodeRomBuffer(targetRom);
      } catch (err) {
        console.error("ROM 解码失败:", err);
        targetRom = null;
      }

      if (!targetRom) {
        if (hostCallbacks && typeof hostCallbacks.toast === "function") {
          hostCallbacks.toast("ROM 数据加载失败");
        }
        return;
      }

      romCache = targetRom;
      if (!gba.setRom(targetRom)) {
        if (hostCallbacks && typeof hostCallbacks.toast === "function") {
          hostCallbacks.toast("ROM 校验失败");
        }
        return;
      }

      clearAllInputs();
      try {
        runBootWarmup();
      } catch (errStep) {
        console.warn("开机预热轻微异常:", errStep);
      }
      clearAllInputs();
      syncAudioHardwareLock();

      if (hostCallbacks && typeof hostCallbacks.onReady === "function") {
        hostCallbacks.onReady();
      }
    },

    reset: function () {
      if (!gba) return;
      try {
        clearAllInputs();
        cheatBackup.suitPulse = null;
        cheatBackup.webRefill = null;
        var raw = romCache || (typeof window !== "undefined" ? (window.ROM_BUFFER || window.ROM_DATA || window.ROM_BASE64) : null);
        if (raw) {
          raw = decodeRomBuffer(raw);
          gba.setRom(raw);
        }
        runBootWarmup();
        clearAllInputs();
        syncAudioHardwareLock();
        if (!isMute) activateAudio();
      } catch (e) {
        console.warn("reset warning:", e);
      }
    },

    tick: function () {
      if (!gba) return;
      if (holdFrames.start > 0) {
        holdFrames.start--;
        pressGbaKey(gba.keypad.START, true);
        if (holdFrames.start === 0 && !rawHeld.start) {
          pressGbaKey(gba.keypad.START, false);
        }
      }
      if (holdFrames.select > 0) {
        holdFrames.select--;
        pressGbaKey(gba.keypad.SELECT, true);
        if (holdFrames.select === 0 && !rawHeld.select) {
          pressGbaKey(gba.keypad.SELECT, false);
        }
      }
      applyCheatsInTick();

      var steps = speedMultiplier || 1;
      for (var s = 0; s < steps; s++) {
        gba.step();
      }
    },

    setButton: function (btnId, pressed) {
      if (!isMute) activateAudio();
      if (!gba || !gba.keypad) return;
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
      var down = !!pressed;

      if (norm === "start" || norm === "select") {
        rawHeld[norm] = down;
        if (down) holdFrames[norm] = 8;
        pressGbaKey(norm === "start" ? gba.keypad.START : gba.keypad.SELECT, down || holdFrames[norm] > 0);
        return;
      }

      var keyIndex = mapButtonToGbaKey(norm);
      if (keyIndex >= 0) {
        pressGbaKey(keyIndex, down);
      }
    },

    setSpeed: function (mul) {
      speedMultiplier = mul || 1;
    },

    setSpeedMultiplier: function (mul) {
      speedMultiplier = mul || 1;
    },

    getSpeedMultiplier: function () {
      return speedMultiplier;
    },

    setMute: function (mute) {
      isMute = !!mute;
      try {
        localStorage.setItem("ultimate_spiderman_gba_mute", String(isMute));
        localStorage.setItem("ggemu_mute", String(isMute));
      } catch (_) {}
      syncAudioHardwareLock();
      return isMute;
    },

    setMuted: function (mute) {
      return this.setMute(mute);
    },

    isMuted: function () {
      return isMute;
    },

    isMute: function () {
      return isMute;
    },

    toggleMute: function () {
      return this.setMute(!isMute);
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,

    connectRecordingAudio: function (destNode) {
      if (!isMute) activateAudio();
      if (!gba || !gba.audio) return null;
      var aud = gba.audio;
      var ctx = aud.context;
      if (ctx && ctx.state !== "running" && !isMute && typeof ctx.resume === "function") {
        try { ctx.resume().catch(function () {}); } catch (_) {}
      }
      if (!aud.enabled && !isMute && typeof aud.writeEnable === "function") {
        try { aud.writeEnable(1); } catch (_) {}
      }
      if (destNode) {
        recAudioDest = destNode;
        if (aud.jsAudio && typeof aud.jsAudio.connect === "function") {
          try { aud.jsAudio.connect(destNode); } catch (_) {}
        }
        return null;
      }
      if (!ctx || typeof ctx.createMediaStreamDestination !== "function") {
        return null;
      }
      try {
        if (!recAudioDest) {
          recAudioDest = ctx.createMediaStreamDestination();
        }
        if (aud.jsAudio && typeof aud.jsAudio.connect === "function") {
          try { aud.jsAudio.connect(recAudioDest); } catch (_) {}
        }
        var tracks = recAudioDest.stream ? recAudioDest.stream.getAudioTracks() : null;
        recAudioTrack = (tracks && tracks.length) ? tracks[0] : null;
        return recAudioTrack;
      } catch (err) {
        console.error("接入录制音轨失败:", err);
        return null;
      }
    },

    getAudioNode: function () {
      return this.connectRecordingAudio();
    },

    audioDiag: function () {
      var aud = gba && gba.audio ? gba.audio : null;
      var ctx = aud ? aud.context : null;
      return {
        ok: !!ctx && ctx.state === "running" && !isMute,
        muted: isMute,
        contextState: ctx ? ctx.state : "none",
        sampleRate: ctx ? ctx.sampleRate : 0,
        masterEnable: aud ? !!aud.masterEnable : false,
        nodeAttached: !!(aud && aud.jsAudio),
        primes: audioPrimes
      };
    },

    exportState: function () {
      if (!gba || typeof gba.freeze !== "function") return null;
      try {
        var state = gba.freeze();
        var jsonStr = JSON.stringify(state);
        if (typeof window !== "undefined" && window.LZString && window.LZString.compressToBase64) {
          return window.LZString.compressToBase64(jsonStr);
        }
        return jsonStr;
      } catch (e) {
        console.error("即时存档失败:", e);
        return null;
      }
    },

    importState: function (compressed) {
      if (!gba || !compressed) return false;
      try {
        var jsonStr = compressed;
        if (typeof window !== "undefined" && window.LZString && window.LZString.decompressFromBase64) {
          var decompB64 = window.LZString.decompressFromBase64(compressed);
          if (decompB64) jsonStr = decompB64;
        }
        var state = JSON.parse(jsonStr);
        gba.defrost(state);
        cheatBackup.suitPulse = null;
        cheatBackup.webRefill = null;
        if (gba.audio) {
          if (!isMute && typeof gba.audio.writeEnable === "function") {
            gba.audio.writeEnable(1);
          }
          syncAudioHardwareLock();
        }
        if (!isMute) activateAudio();
        return true;
      } catch (e) {
        console.error("即时读档失败:", e);
        return false;
      }
    },

    saveState: function () {
      return coreInstance.exportState();
    },

    loadState: function (compressed) {
      return coreInstance.importState(compressed);
    },

    // v2.1 标准通关攻略列表接口（双向可逆，默认关闭）
    getCheats: function () {
      return [
        {
          id: "suitPulse",
          name: "战衣生命维持",
          desc: "战衣受损时及时补满生命值，轻松应对高难Boss战",
          active: !!cheatsState.suitPulse
        },
        {
          id: "webRefill",
          name: "便携蛛丝补给箱",
          desc: "保持充沛蛛丝储备，高楼飞荡与束缚连招不断档",
          active: !!cheatsState.webRefill
        }
      ];
    },

    setCheat: function (id, on) {
      var val = !!on;
      if (id === "suitPulse" || id === "webRefill") {
        cheatsState[id] = val;
        if (val) {
          applyCheatsInTick();
        } else {
          revertSingleCheat(id);
        }
      }
      return !!cheatsState[id];
    },

    destroy: function () {
      if (gba) {
        if (gba.audio && typeof gba.audio.clear === "function") gba.audio.clear();
        gba = null;
      }
    }
  };

  if (typeof window !== "undefined") {
    window.GGEMU_CORE = coreInstance;
    window.GBA_CORE = coreInstance;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = coreInstance;
  }
})();
