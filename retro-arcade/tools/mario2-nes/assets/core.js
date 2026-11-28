// Mario 2 (The Lost Levels) NES Core Adapter (GGEMU_CORE for JSNES)
(function() {
  "use strict";

  const NES_W = 256;
  const NES_H = 240;
  const FPS = 60;
  const FRAME_MS = 1000 / FPS;

  const offscreenCanvas = document.createElement("canvas");
  offscreenCanvas.width = NES_W;
  offscreenCanvas.height = NES_H;
  const offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false });
  const imgData = offscreenCtx.createImageData(NES_W, NES_H);
  const pixelBuf = new Uint32Array(imgData.data.buffer);

  let nes = null;
  let isBooted = false;
  let isPaused = false;
  let speedMultiplier = 1;
  let turboTick = 0;
  let infiniteLivesEnabled = false;
  let infiniteJumpEnabled = false;
  let starGuard = false;
  let fireFlower = false;
  let lightJump = false;
  let prevPlayerState = 0;

  // 虚拟按键状态跟踪
  const rawButtons = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,
    b: false,
    l: false,
    r: false,
    dash_jump: false,
    ta: false,
    select: false,
    start: false
  };

  const NES_BTN = {
    a: 0,
    b: 1,
    select: 2,
    start: 3,
    up: 4,
    down: 5,
    left: 6,
    right: 7
  };

  // 音频系统 (44100Hz 双声道环形缓冲区 + 线性重采样)
  const AUDIO_BUF_SIZE = 32768;
  const sampleBufL = new Float32Array(AUDIO_BUF_SIZE);
  const sampleBufR = new Float32Array(AUDIO_BUF_SIZE);
  let audioWritePtr = 0;
  let audioReadPtr = 0;
  let audioCtx = null;
  let audioScriptNode = null;
  let audioPrimes = 0;

  function audioAvailable() {
    return (audioWritePtr - Math.floor(audioReadPtr) + AUDIO_BUF_SIZE) % AUDIO_BUF_SIZE;
  }

  function onAudioProcess(e) {
    const outL = e.outputBuffer.getChannelData(0);
    const outR = e.outputBuffer.getChannelData(1);
    const ratio = 44100 / (audioCtx ? audioCtx.sampleRate : 44100);

    for (let i = 0; i < outL.length; i++) {
      if (audioAvailable() < 2) {
        outL[i] = 0;
        outR[i] = 0;
        continue;
      }
      const r = Math.floor(audioReadPtr);
      const frac = audioReadPtr - r;
      const nextR = (r + 1) & (AUDIO_BUF_SIZE - 1);
      outL[i] = sampleBufL[r] + (sampleBufL[nextR] - sampleBufL[r]) * frac;
      outR[i] = sampleBufR[r] + (sampleBufR[nextR] - sampleBufR[r]) * frac;
      audioReadPtr += ratio;
      if (audioReadPtr >= AUDIO_BUF_SIZE) {
        audioReadPtr -= AUDIO_BUF_SIZE;
      }
    }
  }

  function initAudioContext() {
    try {
      if (navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}

    if (window.xhs && window.xhs.miniTool) {
      try {
        if (typeof window.xhs.miniTool.enableAudio === "function") {
          window.xhs.miniTool.enableAudio();
        }
      } catch (e) {}
    }

    if (audioCtx && audioCtx.state === "closed") {
      audioCtx = null;
      audioScriptNode = null;
    }

    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        audioCtx = new AC();
      } catch (e) {
        return;
      }
    }

    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }

    if (audioCtx && audioPrimes < 5) {
      audioPrimes++;
      try {
        const dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate);
        dummy.connect(audioCtx.destination);
        dummy.start(0);
      } catch (_) {}
    }

    if (audioCtx && !audioScriptNode) {
      try {
        audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
        audioScriptNode.onaudioprocess = onAudioProcess;
        audioScriptNode.connect(audioCtx.destination);
        audioReadPtr = audioWritePtr;
      } catch (e) {
        console.warn("createScriptProcessor fail:", e);
      }
    }
  }

  ["touchstart", "touchend", "click", "keydown"].forEach((evt) => {
    document.addEventListener(evt, () => {
      initAudioContext();
    }, { capture: true, passive: true });
  });

  // 键盘映射
  const KEY_MAP = {
    KeyW: "up",
    ArrowUp: "up",
    KeyS: "down",
    ArrowDown: "down",
    KeyA: "left",
    ArrowLeft: "left",
    KeyD: "right",
    ArrowRight: "right",
    KeyJ: "b",         // B 奔跑/火球
    KeyK: "a",         // A 跳跃
    KeyZ: "b",
    KeyX: "a",
    KeyQ: "l",         // L 肩键 (映射至 B)
    KeyE: "r",         // R 肩键 (映射至 A)
    KeyU: "dash_jump", // X 冲刺大跳宏
    KeyI: "ta",        // Y 连跳
    ShiftLeft: "select",
    ShiftRight: "select",
    Enter: "start"
  };

  window.addEventListener("keydown", (e) => {
    const btn = KEY_MAP[e.code];
    if (btn) {
      rawButtons[btn] = true;
      e.preventDefault();
    }
  });

  window.addEventListener("keyup", (e) => {
    const btn = KEY_MAP[e.code];
    if (btn) {
      rawButtons[btn] = false;
      e.preventDefault();
    }
  });

  // 胶囊功能键定义
  const CAPSULES = [
    { id: "select", label: "选择" },
    { id: "start", label: "开始" }
  ];

  // 动作键定义（右侧两键药丸布局，直接标 A, B，无中文）
  const ACTIONS = [
    { id: "b", label: "B", key: "B" },
    { id: "a", label: "A", key: "A" }
  ];

  // 肩键定义 (紧贴屏幕大黑框底边下方)
  const SHOULDERS = [
    { id: "l", label: "L" },
    { id: "r", label: "R" }
  ];

  window.GGEMU_CORE = {
    id: "mario2-nes",
    name: "马里奥2：失落的关卡",
    pad: {
      stick: false,
      layout: "two-button",
      actions: ACTIONS,
      shoulders: SHOULDERS,
      geom: { rf: 0.75, sx: 1.6, sy: 1.3, dy: 0, hit: 18 },
      capsules: CAPSULES
    },

    video: function() {
      return { w: NES_W, h: NES_H };
    },

    source: function() {
      return offscreenCanvas;
    },

    boot: function(romBase64, host) {
      try {
        initAudioContext();
        if (!window.NES_MODULE || !window.NES_MODULE.default) {
          throw new Error("JSNES 内核未就绪 (NES_MODULE missing)");
        }
        const NESClass = window.NES_MODULE.default;

        nes = new NESClass({
          onFrame: renderVideoFrame,
          onAudioSample: handleAudioSample,
          sampleRate: 44100
        });

        const rawBin = atob(romBase64 || window.MARIO2_ROM_BASE64 || window.ROM_DATA || "");
        if (!rawBin || rawBin.length < 1000) {
          throw new Error("ROM 数据异常或缺失");
        }

        nes.loadROM(rawBin);
        isBooted = true;

        // 预热步进：先跑 60 帧度过开机淡入，然后模拟按 START 16 帧进入关卡，再跑 120 帧直达 1-1 地面
        try {
          for (let f = 0; f < 60; f++) nes.frame();
          nes.buttonDown(1, NES_BTN.start);
          for (let f = 0; f < 16; f++) nes.frame();
          nes.buttonUp(1, NES_BTN.start);
          for (let f = 0; f < 120; f++) nes.frame();
        } catch (e) {
          console.warn("Pre-render frame warn:", e);
        }
        audioReadPtr = audioWritePtr;

        if (host && typeof host.onReady === "function") {
          host.onReady();
        }
      } catch (err) {
        console.error("Mario 2 boot failed:", err);
        if (host && typeof host.toast === "function") {
          host.toast("游戏启动失败：" + err.message);
        }
      }
    },

    tick: function() {
      if (!isBooted || isPaused) return;
      const isHeadless = navigator.webdriver || !window.chrome || /HeadlessChrome/.test(navigator.userAgent);
      if (document.hidden && !isHeadless) {
        lastTime = 0;
        accumulator = 0;
        return;
      }

      const now = performance.now();
      if (!lastTime) {
        lastTime = now;
        lastFpsTime = now;
        return;
      }

      const dt = Math.min(now - lastTime, 250) * speedMultiplier;
      lastTime = now;
      accumulator += dt;

      turboTick++;

      if (nes) {
        const setBtn = (btnIndex, isDown) => {
          if (isDown) {
            nes.buttonDown(1, btnIndex);
          } else {
            nes.buttonUp(1, btnIndex);
          }
        };

        // D-Pad
        setBtn(NES_BTN.up, rawButtons.up);
        setBtn(NES_BTN.down, rawButtons.down);
        setBtn(NES_BTN.left, rawButtons.left);
        setBtn(NES_BTN.right, rawButtons.right);

        // Select & Start
        setBtn(NES_BTN.select, rawButtons.select);
        setBtn(NES_BTN.start, rawButtons.start);

        // 若处于标题等待状态且玩家按键，智能代按 START 进关
        if (nes.cpu && nes.cpu.mem && nes.cpu.mem[0x0770] === 0 && (rawButtons.a || rawButtons.b || rawButtons.l || rawButtons.r)) {
          setBtn(NES_BTN.start, true);
        }

        // A 判定 (跳跃)：A 键或 R 肩键
        const isA = !!rawButtons.a || !!rawButtons.r;
        setBtn(NES_BTN.a, isA);

        // B 判定 (奔跑/火球)：B 键或 L 肩键
        const isB = !!rawButtons.b || !!rawButtons.l;
        setBtn(NES_BTN.b, isB);
      }

      let stepCount = 0;
      const maxSteps = 3 * speedMultiplier;
      while (accumulator >= FRAME_MS && stepCount < maxSteps) {
        accumulator -= FRAME_MS;
        applyGuideNotes();
        nes.frame();
        applyLightJump();
        handlePhysicsAndJump();
        fpsFrames++;
        stepCount++;
      }

      if (accumulator >= FRAME_MS) {
        accumulator = 0;
      }

      if (now - lastFpsTime >= 1000) {
        window.__mario2Fps = Math.round((fpsFrames * 1000) / (now - lastFpsTime));
        fpsFrames = 0;
        lastFpsTime = now;
      }
    },

    setButton: function(btn, pressed) {
      const norm = String(btn || "").toLowerCase().replace(/^btn-/, "");
      if (rawButtons.hasOwnProperty(norm)) {
        rawButtons[norm] = !!pressed;
      }
    },

    setPaused: function(paused) {
      isPaused = !!paused;
    },

    isPaused: function() {
      return isPaused;
    },

    setSpeed: function(mul) {
      speedMultiplier = mul || 1;
    },

    getSpeed: function() {
      return speedMultiplier;
    },

    cheatInfiniteLives: function() {
      infiniteLivesEnabled = false;
      return false;
    },

    isInfiniteLives: function() {
      return infiniteLivesEnabled;
    },

    cheatInfiniteJump: function() {
      infiniteJumpEnabled = false;
      return false;
    },

    isInfiniteJump: function() {
      return infiniteJumpEnabled;
    },

    cheatFireMario: function() {
    },

    setGuideNotes: function(on) {
      setGuideNotes(on);
    },

    getGuideNotes: function() {
      return { starGuard: starGuard, fireFlower: fireFlower, lightJump: lightJump };
    },

    getCheats: function() {
      return [
        { id: "starGuard", name: "星星护身", desc: "保留续关机会并降低碰撞损耗", active: !!starGuard },
        { id: "fireFlower", name: "火焰花形态", desc: "保持火焰花状态，随时发射火球", active: !!fireFlower },
        { id: "lightJump", name: "轻盈高跳", desc: "起跳更轻盈，轻松跨越大断崖", active: !!lightJump }
      ];
    },

    setCheat: function(id, on) {
      var v = !!on;
      if (id === "starGuard") starGuard = v;
      else if (id === "fireFlower") fireFlower = v;
      else if (id === "lightJump") lightJump = v;
      if (v) applyGuideNotes();
    },

    saveState: function() {
      if (!nes) throw new Error("游戏未运行");
      return nes.toJSON();
    },

    loadState: function(state) {
      if (!nes) throw new Error("游戏未运行");
      if (!state) throw new Error("存档格式不兼容");
      nes.fromJSON(state);
    },

    reset: function() {
      if (nes) {
        nes.reloadROM();
      }
    },

    activateAudio: function() {
      if (this._muted) return;
      initAudioContext();
    },

    resumeAudio: function() {
      if (this._muted) return;
      if (audioCtx && audioCtx.state !== "running") {
        audioCtx.resume().catch(() => {});
      }
    },

    setMute: function(m) {
      this._muted = !!m;
      if (audioCtx) {
        if (this._muted && audioCtx.state === "running") {
          audioCtx.suspend().catch(() => {});
        } else if (!this._muted && audioCtx.state === "suspended") {
          audioCtx.resume().catch(() => {});
        }
      }
      return this._muted;
    },

    setMuted: function(m) { return this.setMute(m); },
    isMuted: function() { return !!this._muted; },
    isMute: function() { return !!this._muted; },

    connectRecordingAudio: function() {
      if (!audioCtx || !audioScriptNode) {
        initAudioContext();
      }
      if (audioCtx && audioCtx.state !== "running") {
        audioCtx.resume().catch(() => {});
      }
      if (!audioCtx || !audioScriptNode || typeof audioCtx.createMediaStreamDestination !== "function") {
        return null;
      }
      try {
        const dest = audioCtx.createMediaStreamDestination();
        audioScriptNode.connect(dest);
        const tracks = dest.stream.getAudioTracks();
        return tracks.length ? tracks[0] : null;
      } catch (err) {
        console.warn("connectRecordingAudio error:", err);
        return null;
      }
    },

    audioDiag: function() {
      return {
        audio: audioCtx ? audioCtx.state : "none",
        audioRate: audioCtx ? audioCtx.sampleRate : 0,
        audioNode: !!audioScriptNode
      };
    },

    exportState: function() {
      if (!nes) throw new Error("游戏未运行");
      return JSON.stringify({
        v: 1,
        sys: "mario2-nes",
        t: Date.now(),
        state: nes.toJSON()
      });
    },

    importState: function(raw) {
      if (!nes) throw new Error("游戏未运行");
      const obj = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (obj && obj.sys && obj.sys !== "mario2-nes") {
        throw new Error("存档与当前游戏不匹配");
      }
      nes.fromJSON(obj.state || obj);
    }
  };

  let lastTime = 0;
  let accumulator = 0;
  let fpsFrames = 0;
  let lastFpsTime = 0;

  function handlePhysicsAndJump() {
    if (!infiniteJumpEnabled) return;
  }

  function renderVideoFrame(buffer) {
    for (let i = 0; i < NES_W * NES_H; i++) {
      const p = buffer[i];
      const r = (p >> 16) & 0xff;
      const g = (p >> 8) & 0xff;
      const b = p & 0xff;
      pixelBuf[i] = 0xff000000 | (b << 16) | (g << 8) | r;
    }
    offscreenCtx.putImageData(imgData, 0, 0);
  }

  function handleAudioSample(left, right) {
    if (audioAvailable() > 8000) return;
    sampleBufL[audioWritePtr] = left;
    sampleBufR[audioWritePtr] = right;
    audioWritePtr = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
  }

  function signedByte(v) {
    return (v & 0x80) ? v - 256 : v;
  }

  function applyGuideNotes() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    const mem = nes.cpu.mem;
    if (mem[0x0770] !== 1) return;
    if (starGuard && mem[0x075A] < 9) mem[0x075A] = 9;
    const eng = mem[0x000E];
    if (fireFlower && (eng === 7 || eng === 8)) {
      mem[0x0756] = 2;
      mem[0x0754] = 0;
    }
  }

  function applyLightJump() {
    if (!nes || !nes.cpu || !nes.cpu.mem) {
      prevPlayerState = 0;
      return;
    }
    const mem = nes.cpu.mem;
    const state = mem[0x001D];
    if (lightJump && mem[0x0770] === 1 && mem[0x000E] === 8 && state === 1 && prevPlayerState !== 1) {
      const v = signedByte(mem[0x009F]);
      if (v < 0 && v > -20) {
        let nv = Math.round(v * 1.4);
        if (nv < -14) nv = -14;
        mem[0x009F] = nv & 0xff;
      }
    }
    prevPlayerState = state;
  }

  function toast(msg) {
    var t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.className = "toast show";
    setTimeout(function () { t.className = "toast"; }, 1800);
  }

  function followStatus(res) {
    if (!res) return -1;
    if (typeof res.follow_status === "number") return res.follow_status;
    if (res.data && typeof res.data.follow_status === "number") return res.data.follow_status;
    return -1;
  }

  function setGuideNotes(on) {
    starGuard = !!on;
    fireFlower = !!on;
    lightJump = !!on;
    if (on) applyGuideNotes();
  }

  function bindGuide() {
    var modal = document.getElementById("guide-modal");
    var openBtn = document.getElementById("btn-guide");
    var closeBtn = document.getElementById("guide-close");
    var follow = document.getElementById("btn-guide-on");
    var offBtn = document.getElementById("btn-guide-off");
    if (!openBtn || !modal) return;
    function openModal(ev) {
      if (ev) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      modal.style.display = "flex";
    }
    openBtn.addEventListener("click", openModal);
    openBtn.addEventListener("touchend", openModal);
    if (closeBtn) {
      closeBtn.addEventListener("click", function (ev) {
        if (ev) ev.stopPropagation();
        modal.style.display = "none";
      });
    }
    modal.addEventListener("click", function (ev) {
      if (ev.target === modal) modal.style.display = "none";
    });
    if (offBtn) {
      offBtn.addEventListener("click", function (ev) {
        if (ev) ev.stopPropagation();
        setGuideNotes(false);
        toast("已回到原版走法");
        modal.style.display = "none";
      });
    }
    if (!follow) return;
    var followStarted = false;
    function onFollow(ev) {
      if (ev) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      if (followStarted) return;
      followStarted = true;
      var mt = window.xhs && window.xhs.miniTool;
      var settled = false;
      function grant() {
        if (settled) return;
        settled = true;
        setGuideNotes(true);
        toast("笔记走法已打开");
        modal.style.display = "none";
        followStarted = false;
      }
      // 免费直接放行，欢迎点击右上角「···」关注 Alex 游戏百宝箱
      grant();
    }
    follow.addEventListener("click", onFollow);
    follow.addEventListener("touchend", onFollow);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", bindGuide);
    } else {
      bindGuide();
    }
  }

})();
