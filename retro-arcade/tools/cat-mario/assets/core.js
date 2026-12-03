// 猫版超级玛丽 (Syobon Action / Cat Mario) 掌机适配核心 (GGEMU_CORE)
// 全面适配最新一代拟物掌机 v2.1 (shared/handheld/lab.js) + 真全量存档/读档 + 全部按键真实响应 + 59s 立体声录屏
(function() {
  "use strict";

  var GAME_W = 480;
  var GAME_H = 420;

  var offscreenCanvas = null;
  var offscreenCtx = null;
  var pauseBackdrop = null;
  var mod = null;
  var dlmInstance = null;
  var isBooted = false;
  var isPaused = false;
  var isMute = false;
  var speedMultiplier = 1;
  var hostRef = null;

  // 独立按键状态跟踪，彻底消除多键共享比特导致的抬起串扰
  var heldButtons = Object.create(null);

  if (typeof document !== "undefined" && document.createElement) {
    offscreenCanvas = document.createElement("canvas");
    offscreenCanvas.width = GAME_W;
    offscreenCanvas.height = GAME_H;
    offscreenCtx = offscreenCanvas.getContext("2d");
  }

  function getDlm() {
    return (mod && mod.DLM) || (typeof window !== "undefined" && window.DLM) || null;
  }

  function recomputeKeyMask() {
    var mask = 0;
    if (heldButtons.left) mask |= 1;
    if (heldButtons.right) mask |= 2;
    if (heldButtons.down) mask |= 4;
    if (heldButtons.up || heldButtons.b || heldButtons.x || heldButtons.y || heldButtons.r || heldButtons.a) mask |= 16;
    if (heldButtons.a || heldButtons.r) mask |= 32;
    var dlm = getDlm();
    if (dlm) {
      dlm.key = mask;
    }
    return mask;
  }

  function clearHeldKeys() {
    heldButtons = Object.create(null);
    var dlm = getDlm();
    if (dlm) {
      dlm.key = 0;
      dlm.touch = 0;
      dlm.mouse = 0;
    }
  }

  // 通过推进虚拟时钟，穿透 33ms 帧节流门禁与开局 30 帧黑屏 LIVES 过渡页，直出全彩关卡画面
  function advanceFrames(count) {
    if (!mod || !mod["_dlm_frame"]) return;
    var base = Date.now();
    for (var i = 0; i < count; i++) {
      mod._simTime = base + (i + 1) * 40;
      try { mod["_dlm_frame"](); } catch (_) {}
    }
    mod._simTime = undefined;
    if (mod.HEAP32 && typeof mod._gettime === "function") {
      try {
        mod.HEAP32[9364] = ((Date.now() % 268435455) - 40) | 0;
      } catch (_) {}
    }
  }

  function forceRedrawFrame() {
    if (!mod || !mod["_dlm_frame"]) return;
    if (isPaused) {
      drawPauseOverlay();
      return;
    }
    mod._simTime = Date.now() + 40;
    try { mod["_dlm_frame"](); } catch (_) {}
    mod._simTime = undefined;
  }

  function hookSpriteRedraws() {
    var dlm = getDlm();
    if (!dlm || !Array.isArray(dlm.images)) return;
    for (var i = 0; i < dlm.images.length; i++) {
      var entry = dlm.images[i];
      if (entry && entry.img && !entry.img.__cmHooked) {
        entry.img.__cmHooked = true;
        if (!entry.img.complete && typeof entry.img.addEventListener === "function") {
          entry.img.addEventListener("load", function() {
            if (isBooted && !isPaused) forceRedrawFrame();
          });
        }
      }
    }
  }

  function drawPauseOverlay() {
    if (!offscreenCtx) return;
    try {
      if (!pauseBackdrop) {
        pauseBackdrop = offscreenCtx.getImageData(0, 0, GAME_W, GAME_H);
      } else {
        offscreenCtx.putImageData(pauseBackdrop, 0, 0);
      }
      offscreenCtx.save();
      offscreenCtx.fillStyle = "rgba(8, 10, 18, 0.56)";
      offscreenCtx.fillRect(0, 0, GAME_W, GAME_H);

      var bw = 276;
      var bh = 86;
      var bx = (GAME_W - bw) / 2;
      var by = (GAME_H - bh) / 2;
      offscreenCtx.fillStyle = "rgba(20, 24, 34, 0.94)";
      offscreenCtx.fillRect(bx, by, bw, bh);
      offscreenCtx.strokeStyle = "rgba(255, 255, 255, 0.72)";
      offscreenCtx.lineWidth = 2;
      offscreenCtx.strokeRect(bx, by, bw, bh);

      offscreenCtx.fillStyle = "#ffffff";
      offscreenCtx.textAlign = "center";
      offscreenCtx.textBaseline = "middle";
      offscreenCtx.font = "bold 22px PingFang SC, sans-serif";
      offscreenCtx.fillText("游戏已暂停", GAME_W / 2, by + 32);
      offscreenCtx.fillStyle = "rgba(255, 224, 130, 0.95)";
      offscreenCtx.font = "14px PingFang SC, sans-serif";
      offscreenCtx.fillText("再按 START 键继续挑战", GAME_W / 2, by + 62);
      offscreenCtx.restore();
    } catch (_) {}
  }

  function togglePause() {
    if (!isBooted) return;
    isPaused = !isPaused;
    if (isPaused) {
      pauseBackdrop = null;
      drawPauseOverlay();
      if (hostRef && typeof hostRef.toast === "function") {
        try { hostRef.toast("已暂停，再按 START 继续"); } catch (_) {}
      }
    } else {
      if (pauseBackdrop && offscreenCtx) {
        try { offscreenCtx.putImageData(pauseBackdrop, 0, 0); } catch (_) {}
      }
      pauseBackdrop = null;
      forceRedrawFrame();
      if (hostRef && typeof hostRef.toast === "function") {
        try { hostRef.toast("继续游戏"); } catch (_) {}
      }
    }
  }

  function restartLevel() {
    if (!mod) return;
    isPaused = false;
    pauseBackdrop = null;
    clearHeldKeys();
    try {
      if (mod["_dlm_start"]) mod["_dlm_start"]();
      advanceFrames(36);
      if (hostRef && typeof hostRef.toast === "function") {
        try { hostRef.toast("已重开当前关卡"); } catch (_) {}
      }
    } catch (e) {
      console.warn("[CatMario] restartLevel error:", e);
    }
  }

  function setButton(btnId, isPressed) {
    var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
    var pressed = !!isPressed;
    var wasPressed = !!heldButtons[norm];

    if (norm === "start") {
      heldButtons.start = pressed;
      if (pressed && !wasPressed && isBooted) {
        var c2 = (mod && mod.HEAP32) ? (mod.HEAP32[2] | 0) : 1;
        if (c2 === 1 || isPaused) {
          togglePause();
        } else {
          var dlm = getDlm();
          if (dlm) dlm.key |= 32;
          forceRedrawFrame();
          if (dlm) dlm.key &= ~32;
        }
      }
      return;
    }

    if (norm === "select" || norm === "l") {
      heldButtons[norm] = pressed;
      if (pressed && !wasPressed && isBooted) {
        restartLevel();
      }
      return;
    }

    if (pressed && isPaused && (norm === "a" || norm === "b")) {
      togglePause();
      return;
    }

    switch (norm) {
      case "left":
      case "right":
      case "down":
      case "up":
      case "b":
      case "a":
      case "x":
      case "y":
      case "r":
        heldButtons[norm] = pressed;
        break;
      case "jump":
        heldButtons.b = pressed;
        break;
      case "action":
        heldButtons.a = pressed;
        break;
    }

    recomputeKeyMask();
  }

  function boot(rom, host) {
    if (!offscreenCanvas) return;
    hostRef = host || null;
    isPaused = false;
    pauseBackdrop = null;
    clearHeldKeys();

    mod = {
      canvas: offscreenCanvas,
      status: "loading",
      _muted: isMute,
      setStatus: function(text) { mod.status = text; }
    };

    if (typeof Dlm === "function") {
      dlmInstance = Dlm(mod);
    }

    if (mod["_dlm_init"]) {
      try { mod["_dlm_init"](); } catch (e) { console.warn("[CatMario] _dlm_init warning:", e); }
    }
    hookSpriteRedraws();

    if (mod["_dlm_start"]) {
      try { mod["_dlm_start"](); } catch (e) { console.warn("[CatMario] _dlm_start warning:", e); }
    }

    // 预热推进 36 帧（模拟 40ms/帧步进），穿透黑屏开场直出 Level 1-1 全彩画面
    advanceFrames(36);

    isBooted = true;
    console.log("[CatMario] 掌机 v2.1 核心加载就绪，分辨率: 480x420");

    if (host && typeof host.onReady === "function") {
      host.onReady();
    }
  }

  function tick() {
    if (!isBooted || isPaused || !mod || !mod["_dlm_frame"]) return;

    try {
      mod["_dlm_frame"]();
      if (speedMultiplier > 1) {
        var extra = speedMultiplier - 1;
        for (var s = 0; s < extra; s++) {
          mod._simTime = Date.now() + (s + 1) * 38;
          mod["_dlm_frame"]();
        }
        mod._simTime = undefined;
      }
    } catch (e) {
      mod._simTime = undefined;
      console.warn("[CatMario] tick error:", e);
    }
  }

  // 纯内存复位契约（对应 v2.1 掌机 openResetConfirm 复位二次确认弹窗）
  function reset() {
    if (!mod) return;
    isPaused = false;
    pauseBackdrop = null;
    clearHeldKeys();
    try {
      if (mod["_dlm_reset"]) mod["_dlm_reset"]();
      if (mod["_dlm_start"]) mod["_dlm_start"]();
      advanceFrames(36);
      if (!isMute) activateAudio();
      console.log("[CatMario] 纯内存复位回到 1-1 开头就绪");
    } catch (e) {
      console.warn("[CatMario] reset error:", e);
    }
  }

  // 紧凑零游程 RLE 编码，高效序列化全部静态全局内存状态（约 350KB -> 数 KB）
  function rleEncode(u8) {
    var out = [];
    var i = 0;
    var len = u8.length;
    while (i < len) {
      if (u8[i] === 0) {
        var z = 0;
        while (i + z < len && u8[i + z] === 0 && z < 65535) z++;
        if (z >= 4) {
          out.push(0, 0, (z >> 8) & 255, z & 255);
          i += z;
          continue;
        }
      }
      if (u8[i] === 0) {
        out.push(0, 1);
      } else {
        out.push(u8[i]);
      }
      i++;
    }
    var bytes = new Uint8Array(out);
    var bin = "";
    var chunk = 8192;
    for (var p = 0; p < bytes.length; p += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(p, Math.min(p + chunk, bytes.length)));
    }
    return btoa(bin);
  }

  function rleDecode(b64, targetLen) {
    var bin = atob(b64);
    var src = new Uint8Array(bin.length);
    for (var j = 0; j < bin.length; j++) src[j] = bin.charCodeAt(j);
    var dst = new Uint8Array(targetLen);
    var si = 0;
    var di = 0;
    while (si < src.length && di < targetLen) {
      var v = src[si++];
      if (v === 0 && si < src.length) {
        var tag = src[si++];
        if (tag === 0 && si + 1 < src.length) {
          var cnt = (src[si] << 8) | src[si + 1];
          si += 2;
          di += cnt;
        } else {
          dst[di++] = 0;
        }
      } else {
        dst[di++] = v;
      }
    }
    return dst;
  }

  function exportState() {
    try {
      var staticLen = (mod && mod.getStaticSize) ? mod.getStaticSize() : 350544;
      var ramB64 = "";
      if (mod && mod.HEAPU8) {
        ramB64 = rleEncode(mod.HEAPU8.subarray(0, staticLen));
      }
      var dlm = getDlm();
      var state = {
        v: 2,
        id: "cat-mario",
        len: staticLen,
        ram: ramB64,
        bgm: dlm ? (dlm.bgmPlaying | 0) : 0,
        data: (typeof localStorage !== "undefined" && localStorage.getItem("data")) || "",
        score: (typeof localStorage !== "undefined" && localStorage.getItem("dlm_score")) || "",
        ts: Date.now()
      };
      var json = JSON.stringify(state);
      if (typeof LZString !== "undefined" && LZString.compressToBase64) {
        return LZString.compressToBase64(json);
      }
      return json;
    } catch (e) {
      console.warn("[CatMario] exportState error:", e);
      return "";
    }
  }

  function importState(raw) {
    if (!raw) return false;
    try {
      var jsonStr = raw;
      if (typeof LZString !== "undefined" && LZString.decompressFromBase64 && raw.charAt(0) !== "{") {
        var dec = LZString.decompressFromBase64(raw);
        if (dec) jsonStr = dec;
      }
      var obj = JSON.parse(jsonStr);
      if (!obj || obj.id !== "cat-mario") return false;
      if (typeof localStorage !== "undefined") {
        if (obj.data) localStorage.setItem("data", obj.data);
        if (obj.score) localStorage.setItem("dlm_score", obj.score);
      }
      if (obj.ram && mod && mod.HEAPU8) {
        var len = obj.len || mod.getStaticSize();
        var bytes = rleDecode(obj.ram, len);
        mod.HEAPU8.set(bytes.subarray(0, Math.min(bytes.length, mod.HEAPU8.length)), 0);
        if (mod.HEAP32) {
          mod.HEAP32[9364] = ((Date.now() % 268435455) - 40) | 0;
        }
        var dlm = getDlm();
        if (dlm && typeof obj.bgm === "number") {
          dlm.bgmPlaying = obj.bgm;
          dlm.bgmCurrent = 0;
          if (!isMute && dlm.bgmUpdate) {
            try { dlm.bgmUpdate(); } catch (_) {}
          }
        }
      }
      isPaused = false;
      pauseBackdrop = null;
      clearHeldKeys();
      forceRedrawFrame();
      return true;
    } catch (e) {
      console.warn("[CatMario] importState error:", e);
      return false;
    }
  }

  function setMute(m) {
    isMute = !!m;
    if (mod) mod._muted = isMute;
    var dlm = getDlm();
    if (typeof localStorage !== "undefined") {
      try {
        if (isMute) {
          localStorage.setItem("disableSe", "1");
          localStorage.setItem("disableBgm", "1");
        } else {
          localStorage.removeItem("disableSe");
          localStorage.removeItem("disableBgm");
        }
      } catch (_) {}
    }
    if (dlm) {
      if (dlm.masterGain && dlm.audioCtx) {
        try {
          dlm.masterGain.gain.setValueAtTime(isMute ? 0 : 1.0, dlm.audioCtx.currentTime);
        } catch (_) {}
      }
      if (isMute) {
        if (dlm.bgmSource) {
          try { dlm.bgmSource.stop(0); } catch (_) {}
          dlm.bgmSource = null;
          dlm.bgmCurrent = 0;
        }
      } else {
        activateAudio();
        if (dlm.bgmUpdate) {
          try { dlm.bgmUpdate(); } catch (_) {}
        }
      }
    }
  }

  function isMuted() {
    return isMute;
  }

  function setSpeed(mult) {
    speedMultiplier = Math.max(1, Math.min(3, mult || 1));
  }

  function activateAudio() {
    if (isMute) return;
    var dlm = getDlm();
    if (!dlm) return;
    var audioCtx = dlm.audioCtx;
    if (audioCtx) {
      if (audioCtx.state === "suspended") {
        try { audioCtx.resume(); } catch (_) {}
      }
      if (mod && typeof mod.unlockAudio === "function") {
        try { mod.unlockAudio(); mod.unlockAudio = null; } catch (_) {}
      }
      if (dlm.bgmUpdate) {
        try { dlm.bgmUpdate(); } catch (_) {}
      }
    }
  }

  function connectRecordingAudio() {
    if (!isMute) activateAudio();
    var dlm = getDlm();
    if (dlm && dlm.recordingDest && dlm.recordingDest.stream) {
      try {
        var tracks = dlm.recordingDest.stream.getAudioTracks();
        if (tracks && tracks.length > 0) return tracks[0];
      } catch (_) {}
    }
    return null;
  }

  function audioDiag() {
    var dlm = getDlm();
    return {
      booted: isBooted,
      muted: isMute,
      hasCtx: !!(dlm && dlm.audioCtx),
      hasRecDest: !!(dlm && dlm.recordingDest)
    };
  }

  var padConfig = {
    name: "猫版超级玛丽",
    layout: "two-button",
    stick: false,
    actions: [
      { id: "b", key: "B", label: "跳跃", color: "yellow" },
      { id: "a", key: "A", label: "高跳", color: "red" }
    ],
    capsules: [
      { id: "select", label: "重开" },
      { id: "start", label: "暂停" }
    ]
  };

  window.GGEMU_CORE = {
    id: "cat-mario",
    name: "猫版超级玛丽",
    ensureFocus: function() {
      if (typeof window !== "undefined" && typeof window.focus === "function") {
        try { window.focus(); } catch (_) {}
      }
    },
    video: function() { return { w: GAME_W, h: GAME_H }; },
    source: function() { return offscreenCanvas; },
    pad: padConfig,
    boot: boot,
    reset: reset,
    tick: tick,
    setButton: setButton,
    buttonDown: function(n) { setButton(n, true); },
    buttonUp: function(n) { setButton(n, false); },
    setSpeed: setSpeed,
    setSpeedMultiplier: setSpeed,
    getSpeedMultiplier: function() { return speedMultiplier; },
    getSpeed: function() { return speedMultiplier; },
    toggleSpeed: function() { setSpeed(speedMultiplier === 1 ? 3 : 1); return speedMultiplier; },
    isMuted: isMuted,
    isMute: isMuted,
    setMuted: setMute,
    setMute: setMute,
    toggleMute: function() { setMute(!isMute); return isMute; },
    saveState: exportState,
    loadState: importState,
    exportState: exportState,
    importState: importState,
    connectRecordingAudio: connectRecordingAudio,
    getAudioNode: connectRecordingAudio,
    activateAudio: activateAudio,
    resumeAudio: activateAudio,
    audioDiag: audioDiag
  };
})();
