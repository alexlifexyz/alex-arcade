// 超级玛丽世界巡游3D - GGEMU_CORE 掌机 v2.1 标准适配器
(function (global) {
  "use strict";

  var World = global.MWT3D_WORLD;
  var Renderer = global.MWT3D_RENDERER;
  var Audio = global.MWT_AUDIO;

  var FPS = 60;
  var FRAME_MS = 1000 / FPS;
  var isBooted = false;
  var isPaused = false;
  var speedMultiplier = 1;
  var lastTime = 0;
  var accumulator = 0;

  var coreToastTimer = null;
  function showToast(msg) {
    if (typeof document === "undefined") return;
    var el = document.getElementById("lab-toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    if (coreToastTimer) clearTimeout(coreToastTimer);
    coreToastTimer = setTimeout(function () {
      if (el.textContent === msg) el.classList.remove("show");
    }, 1600);
  }

  function boot(romBase64, host) {
    Renderer.init();
    World.boot();
    Renderer.render();
    isBooted = true;
    isPaused = false;
    lastTime = 0;
    accumulator = 0;
    Audio.activate();
    if (host && typeof host.onReady === "function") {
      host.onReady();
    }
  }

  var goOverlay = null;
  var goBtn = null;
  var goSub = null;
  var goFollowed = false;
  var goFollowQueried = false;
  var goFollowPending = false;

  function queryGoFollowStatus() {
    if (goFollowQueried) return;
    goFollowQueried = true;
    try {
      if (typeof localStorage !== "undefined" && localStorage.getItem("xhs_followed_alex_v1") === "1") {
        goFollowed = true;
      }
    } catch (_) {}
  }

  function refreshGoBtnText() {
    if (!goBtn || !goSub) return;
    goBtn.textContent = "点击原地免费续关";
    goSub.textContent = "保留当前关卡与分数 · 欢迎点击右上角「···」关注 Alex 游戏百宝箱";
    goBtn.style.background = "linear-gradient(135deg, #10b981, #059669)";
  }

  function doContinueSuccess(msg) {
    goFollowPending = false;
    Audio.activate();
    if (World.continueGame && World.continueGame()) {
      Renderer.render();
      if (goOverlay) goOverlay.style.display = "none";
      showToast(msg || "续关成功，保留进度继续闯关");
    }
  }

  function triggerFollowContinue() {
    if (goFollowPending) return;
    Audio.activate();
    goFollowed = true;
    try { localStorage.setItem("xhs_followed_alex_v1", "1"); } catch (_) {}
    refreshGoBtnText();
    doContinueSuccess("已为你原地满血续关，欢迎点击右上角「···」关注 Alex 游戏百宝箱");
  }

  function syncGameOverOverlay() {
    if (typeof document === "undefined" || !document.body) return;
    var isGo = World.state && World.state().mode === "gameover";
    if (!isGo) {
      if (goOverlay) goOverlay.style.display = "none";
      return;
    }
    queryGoFollowStatus();
    if (!goOverlay) {
      goOverlay = document.createElement("div");
      goOverlay.id = "mwt-go-follow-wrap";
      goOverlay.style.cssText = "position:fixed;z-index:9998;display:none;flex-direction:column;align-items:center;justify-content:center;pointer-events:auto;box-sizing:border-box;padding:0 12px;";
      goBtn = document.createElement("button");
      goBtn.type = "button";
      goBtn.style.cssText = "border:2px solid #ffe070;border-radius:999px;color:#ffffff;font-size:13px;font-weight:700;padding:10px 18px;box-shadow:0 6px 18px rgba(0,0,0,0.45);cursor:pointer;letter-spacing:0.4px;font-family:PingFang SC,sans-serif;max-width:100%;white-space:nowrap;";
      goSub = document.createElement("div");
      goSub.style.cssText = "margin-top:6px;font-size:11px;color:#ffe8a3;text-shadow:0 1px 3px rgba(0,0,0,0.9);font-family:PingFang SC,sans-serif;text-align:center;";
      goBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        triggerFollowContinue();
      });
      goBtn.addEventListener("touchstart", function (ev) {
        ev.stopPropagation();
      }, { passive: true });
      goOverlay.appendChild(goBtn);
      goOverlay.appendChild(goSub);
      document.body.appendChild(goOverlay);
      refreshGoBtnText();
    }
    var scr = typeof document.querySelector === "function" ? document.querySelector("#play canvas") : null;
    if (scr && scr.getBoundingClientRect) {
      var r = scr.getBoundingClientRect();
      if (r.width > 40 && r.height > 40) {
        goOverlay.style.left = r.left + "px";
        goOverlay.style.top = (r.top + r.height * 0.40) + "px";
        goOverlay.style.width = r.width + "px";
        goOverlay.style.height = (r.height * 0.36) + "px";
      }
    }
    goOverlay.style.display = "flex";
  }

  function tick() {
    if (!isBooted || isPaused) return;
    var now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    if (!lastTime) {
      lastTime = now;
      World.stepFrame();
      Renderer.render();
      syncGameOverOverlay();
      return;
    }
    var dt = Math.min(now - lastTime, 120) * speedMultiplier;
    lastTime = now;
    accumulator += dt;
    var steps = 0;
    var maxSteps = 3 * speedMultiplier;
    while (accumulator >= FRAME_MS && steps < maxSteps) {
      World.stepFrame();
      accumulator -= FRAME_MS;
      steps++;
    }
    if (accumulator >= FRAME_MS) accumulator = 0;
    if (steps > 0) Renderer.render();
    syncGameOverOverlay();
  }

  function setButton(btnId, pressed) {
    if (!btnId) return;
    Audio.activate();
    var norm = String(btnId).toLowerCase().replace(/^btn-/, "");
    World.setButton(norm, !!pressed);
  }

  function reset() {
    World.clearButtons();
    World.reset();
    Renderer.render();
    lastTime = 0;
    accumulator = 0;
    if (!Audio.isMuted()) Audio.activate();
  }

  function exportState() {
    try {
      var json = World.exportState();
      if (typeof global.LZString !== "undefined" && typeof global.LZString.compressToBase64 === "function") {
        return global.LZString.compressToBase64(json);
      }
      return json;
    } catch (e) {
      return null;
    }
  }

  function importState(raw) {
    if (!raw) return false;
    try {
      var json = raw;
      if (typeof global.LZString !== "undefined" && typeof global.LZString.decompressFromBase64 === "function") {
        var dec = global.LZString.decompressFromBase64(raw);
        if (dec && dec.charAt(0) === "{") json = dec;
      }
      var ok = World.importState(json);
      if (ok) {
        Renderer.render();
        if (!Audio.isMuted()) Audio.activate();
      }
      return ok;
    } catch (e) {
      return false;
    }
  }

  function setSpeed(mul) {
    speedMultiplier = Math.max(1, Math.min(Number(mul) || 1, 3));
    Audio.setSpeed(speedMultiplier);
  }

  global.GGEMU_CORE = {
    id: "mario-world-tour-3d",
    name: "超级玛丽世界巡游3D",
    video: function () { return { w: Renderer.W, h: Renderer.H }; },
    source: function () { return Renderer.canvas(); },
    pad: {
      name: "超级玛丽世界巡游3D",
      layout: "diamond",
      stick: false,
      actions: [
        { id: "b", key: "B", label: "跳跃", color: "yellow" },
        { id: "a", key: "A", label: "加速", color: "red" },
        { id: "x", key: "X", label: "切国", color: "green" },
        { id: "y", key: "Y", label: "大跳", color: "blue" }
      ],
      shoulders: [
        { id: "l", key: "L" },
        { id: "r", key: "R" }
      ],
      capsules: [
        { id: "select", label: "选择" },
        { id: "start", label: "开始" }
      ]
    },
    boot: boot,
    reset: reset,
    tick: tick,
    stepFrame: function () { World.stepFrame(); Renderer.render(); },
    setButton: setButton,
    buttonDown: function (n) { setButton(n, true); },
    buttonUp: function (n) { setButton(n, false); },
    setPaused: function (p) { isPaused = !!p; Audio.setPaused(isPaused); },
    isPaused: function () { return isPaused; },
    setSpeed: setSpeed,
    setSpeedMultiplier: setSpeed,
    getSpeedMultiplier: function () { return speedMultiplier; },
    getSpeed: function () { return speedMultiplier; },
    exportState: exportState,
    importState: importState,
    saveState: exportState,
    loadState: importState,
    activateAudio: function () { Audio.activate(); },
    resumeAudio: function () { Audio.resume(); },
    connectRecordingAudio: function () { return Audio.connectRecordingAudio(); },
    getAudioNode: function () { return Audio.connectRecordingAudio(); },
    setMute: function (m) { Audio.setMute(m); },
    setMuted: function (m) { Audio.setMute(m); },
    isMuted: function () { return Audio.isMuted(); },
    isMute: function () { return Audio.isMuted(); },
    toggleMute: function () {
      var next = !Audio.isMuted();
      Audio.setMute(next);
      return next;
    },
    getCheats: function () { return World.getCheats(); },
    setCheat: function (id, on) { World.setCheat(id, on); },
    continueGame: function () { return World.continueGame ? World.continueGame() : false; },
    switchCountry: function (d) {
      var c = World.switchCountry(d);
      Renderer.render();
      showToast("切换国家：" + c.zh + " · " + c.musicLabel);
      return c;
    }
  };
})(typeof window !== "undefined" ? window : global);
