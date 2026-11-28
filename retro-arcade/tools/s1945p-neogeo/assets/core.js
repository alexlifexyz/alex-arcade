/**
 * tools/s1945p-neogeo/assets/core.js
 * 《打击者 1945 Plus》Neo-Geo 街机 Web 播放器核心桥接适配器
 * 严格对齐 Alex 游戏百宝箱 GGEMU_CORE 标准契约
 */
(function () {
  "use strict";

  let isStarted = false;
  let isMuted = false;
  let speedMultiplier = 1;

  // 离屏渲染画布
  const offCanvas = document.createElement("canvas");
  offCanvas.width = 320;
  offCanvas.height = 224;
  const offCtx = offCanvas.getContext("2d");

  // 初始画面：全彩经典街机预备画面
  function drawInitPoster() {
    offCtx.fillStyle = "#07090e";
    offCtx.fillRect(0, 0, 320, 224);

    // 绘制街机金属边框与霓虹指示
    offCtx.strokeStyle = "#e2b048";
    offCtx.lineWidth = 2;
    offCtx.strokeRect(6, 6, 308, 212);

    offCtx.fillStyle = "#f5d060";
    offCtx.font = "bold 18px sans-serif";
    offCtx.textAlign = "center";
    offCtx.fillText("STRIKERS 1945 PLUS", 160, 90);

    offCtx.fillStyle = "#38bdf8";
    offCtx.font = "12px sans-serif";
    offCtx.fillText("SNK NEO-GEO MVS · PSIKYO", 160, 120);

    offCtx.fillStyle = "#94a3b8";
    offCtx.font = "11px sans-serif";
    offCtx.fillText("投币请按 SELECT / 开始请按 START", 160, 160);
  }
  drawInitPoster();

  // 按键状态与键盘事件映射
  const btnState = {};
  const KEY_MAP = {
    up: { code: "ArrowUp", keyCode: 38 },
    down: { code: "ArrowDown", keyCode: 40 },
    left: { code: "ArrowLeft", keyCode: 37 },
    right: { code: "ArrowRight", keyCode: 39 },
    b: { code: "KeyZ", keyCode: 90 },       // A 射击
    a: { code: "KeyX", keyCode: 88 },       // B 炸弹
    x: { code: "KeyC", keyCode: 67 },       // C 连发
    y: { code: "KeyA", keyCode: 65 },       // D 特殊
    coin: { code: "ShiftRight", keyCode: 16 }, // 投币
    start: { code: "Enter", keyCode: 13 }   // 开始
  };

  function setButton(btnId, isPressed) {
    const norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
    btnState[norm] = !!isPressed;

    const targetKey = KEY_MAP[norm];
    if (targetKey) {
      const type = isPressed ? "keydown" : "keyup";
      const ev = new KeyboardEvent(type, {
        code: targetKey.code,
        key: targetKey.code,
        keyCode: targetKey.keyCode,
        which: targetKey.keyCode,
        bubbles: true,
        cancelable: true
      });

      // 同时向 window 和游戏 iframe 内的 canvas 分发
      window.dispatchEvent(ev);
      const canvasEl = document.querySelector("#game canvas, canvas");
      if (canvasEl && canvasEl !== offCanvas) {
        canvasEl.dispatchEvent(ev);
      }
      if (window.EJS_emulator && window.EJS_emulator.gameManager && typeof window.EJS_emulator.gameManager.simulateInput === "function") {
        try {
          const btnIndexMap = {
            up: 4, down: 5, left: 6, right: 7,
            b: 0, a: 1, x: 2, y: 3,
            coin: 8, start: 9
          };
          if (btnIndexMap[norm] !== undefined) {
            window.EJS_emulator.gameManager.simulateInput(0, btnIndexMap[norm], isPressed ? 1 : 0);
          }
        } catch (_) {}
      }
    }
  }

  const core = {
    source: function () {
      // 优先从 EmulatorJS 或激活的 Canvas 获取实时帧
      const liveCanvas = document.querySelector("#game canvas, canvas#canvas");
      if (liveCanvas && liveCanvas.width > 0 && liveCanvas.height > 0) {
        return liveCanvas;
      }
      return offCanvas;
    },
    video: function () {
      const src = core.source();
      if (src && src.width > 0 && src.height > 0) {
        return { w: src.width, h: src.height };
      }
      return { w: 320, h: 224 };
    },
    setButton: setButton,
    setSpeed: function (mult) {
      speedMultiplier = mult || 1;
      if (window.EJS_emulator && typeof window.EJS_emulator.setSpeed === "function") {
        window.EJS_emulator.setSpeed(speedMultiplier);
      }
    },
    setSpeedMultiplier: function (mult) {
      core.setSpeed(mult);
    },
    setMute: function (mute) {
      isMuted = !!mute;
      if (window.EJS_emulator && typeof window.EJS_emulator.setVolume === "function") {
        window.EJS_emulator.setVolume(isMuted ? 0 : 1);
      }
    },
    isMuted: function () {
      return isMuted;
    },
    activateAudio: function () {
      if (window.EJS_emulator && typeof window.EJS_emulator.playAudio === "function") {
        try { window.EJS_emulator.playAudio(); } catch (_) {}
      }
    },
    resumeAudio: function () {
      core.activateAudio();
    },
    connectRecordingAudio: function () {},
    exportState: function () {
      return null;
    },
    importState: function () {
      return false;
    },
    reset: function () {
      if (window.EJS_emulator && typeof window.EJS_emulator.restart === "function") {
        window.EJS_emulator.restart();
      }
    },
    tick: function () {},
    boot: function (rom, host) {
      isStarted = true;
      if (host && typeof host.onReady === "function") {
        host.onReady();
      }
    },
    pad: {
      layout: "diamond",
      stick: true,
      actions: [
        { id: "btn-b", key: "b", label: "射击" },
        { id: "btn-a", key: "a", label: "炸弹" },
        { id: "btn-x", key: "x", label: "连发" },
        { id: "btn-y", key: "y", label: "必杀" }
      ],
      capsules: [
        { id: "btn-coin", key: "coin", label: "投币" },
        { id: "btn-start", key: "start", label: "开始" }
      ],
      layoutConfig: {
        screenInset: 22,
        bezelInset: 10,
        bezelAbove: 72,
        band: 48,
        topPad: 14
      }
    }
  };

  window.GGEMU_CORE = core;
})();
