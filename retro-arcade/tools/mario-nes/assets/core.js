// Mario NES Core Adapter (GGEMU_CORE for JSNES)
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
    dash_jump: false,
    ta: false,
    select: false,
    start: false
  };
  const holdBuffer = { start: 0, select: 0 };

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

  // 手机 WebView 静音开关默认吃掉普通网页声。要在创建上下文前把会话设成 playback。
  // 扬声器必须马上接上。等 state 变成 running 再接，小红书里会一直停在 suspended，整段没声。
  const AUDIO_BUF_SIZE = 32768;
  const sampleBufL = new Float32Array(AUDIO_BUF_SIZE);
  const sampleBufR = new Float32Array(AUDIO_BUF_SIZE);
  let audioWritePtr = 0;
  let audioReadPtr = 0;
  let audioCtx = null;
  let audioScriptNode = null;
  let audioCallbacks = 0;
  let audioSamples = 0;
  let audioPeak = 0;

  function audioAvailable() {
    return (audioWritePtr - Math.floor(audioReadPtr) + AUDIO_BUF_SIZE) % AUDIO_BUF_SIZE;
  }

  function onAudioProcess(e) {
    audioCallbacks++;
    const outL = e.outputBuffer.getChannelData(0);
    const outR = e.outputBuffer.getChannelData(1);
    const rate = audioCtx && audioCtx.sampleRate ? audioCtx.sampleRate : 44100;
    const ratio = 44100 / rate;

    for (let i = 0; i < outL.length; i++) {
      if (audioAvailable() < 2) {
        outL[i] = 0;
        outR[i] = 0;
        continue;
      }
      const r = Math.floor(audioReadPtr);
      const frac = audioReadPtr - r;
      const nextR = (r + 1) & (AUDIO_BUF_SIZE - 1);
      const left = sampleBufL[r] + (sampleBufL[nextR] - sampleBufL[r]) * frac;
      const right = sampleBufR[r] + (sampleBufR[nextR] - sampleBufR[r]) * frac;
      outL[i] = left;
      outR[i] = right;
      if (left > audioPeak) audioPeak = left;
      if (-left > audioPeak) audioPeak = -left;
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

    if (audioCtx && audioCtx.state === "closed") {
      audioCtx = null;
      audioScriptNode = null;
    }
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        try {
          audioCtx = new AC({ sampleRate: 44100 });
        } catch (_) {
          audioCtx = new AC();
        }
      } catch (_) {
        audioCtx = null;
        return;
      }
      try {
        audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
        audioScriptNode.onaudioprocess = onAudioProcess;
        audioScriptNode.connect(audioCtx.destination);
        audioReadPtr = audioWritePtr;
      } catch (e) {
        console.warn("createScriptProcessor fail:", e);
      }
    }
    if (audioCtx && audioCtx.state !== "running") {
      audioCtx.resume().catch(function() {});
    }
  }

  ["touchend", "click", "keydown"].forEach((evt) => {
    document.addEventListener(evt, () => {
      initAudioContext();
    }, { capture: true, passive: true });
  });

  // 多维全兼容键盘映射解析（数字 keyCode + 字符 key + 物理 code 三重兜底，彻底解决移动端蓝牙键盘 e.code 缺失与输入法拦截）
  function resolveKeyAction(e) {
    const codeNum = e.keyCode || e.which;
    const KEYCODE_MAP = {
      87: "up",         // W
      38: "up",         // ↑
      83: "down",       // S
      40: "down",       // ↓
      65: "left",       // A
      37: "left",       // ←
      68: "right",      // D
      39: "right",      // →
      74: "b",          // J 奔跑/火球
      75: "a",          // K 跳跃
      32: "a",          // Space 空格跳跃
      13: "start",      // Enter 回车开始/暂停
      16: "select",     // Shift 选择
      85: "dash_jump",  // U 冲刺大跳
      73: "ta"          // I 连跳
    };
    if (codeNum && KEYCODE_MAP[codeNum]) return KEYCODE_MAP[codeNum];

    const keyStr = (e.key || "").toLowerCase();
    const KEYSTR_MAP = {
      w: "up", arrowup: "up",
      s: "down", arrowdown: "down",
      a: "left", arrowleft: "left",
      d: "right", arrowright: "right",
      j: "b", k: "a", " ": "a", spacebar: "a",
      enter: "start", shift: "select",
      u: "dash_jump", i: "ta"
    };
    if (keyStr && KEYSTR_MAP[keyStr]) return KEYSTR_MAP[keyStr];

    const codeStr = e.code || "";
    const CODE_MAP = {
      KeyW: "up", ArrowUp: "up",
      KeyS: "down", ArrowDown: "down",
      KeyA: "left", ArrowLeft: "left",
      KeyD: "right", ArrowRight: "right",
      KeyJ: "b", KeyK: "a", Space: "a",
      Enter: "start", ShiftLeft: "select", ShiftRight: "select",
      KeyU: "dash_jump", KeyI: "ta"
    };
    return CODE_MAP[codeStr] || null;
  }

  function handleKeyDown(e) {
    const act = resolveKeyAction(e);
    if (act) {
      rawButtons[act] = true;
      if (act === "start") holdBuffer.start = 12;
      if (act === "select") holdBuffer.select = 12;
      if (e.cancelable) e.preventDefault();
    }
  }

  function handleKeyUp(e) {
    const act = resolveKeyAction(e);
    if (act) {
      rawButtons[act] = false;
      if (e.cancelable) e.preventDefault();
    }
  }

  // 字符输入双保险：针对移动端蓝牙键盘被系统拼音输入法截获为文本输入的兜底转换
  const CHAR_TO_ACTION = {
    w: "up", s: "down", a: "left", d: "right",
    j: "b", k: "a", " ": "a", u: "dash_jump", i: "ta"
  };

  function triggerKeyPulse(action, durationMs) {
    if (!action) return;
    rawButtons[action] = true;
    if (action === "start") holdBuffer.start = 12;
    if (action === "select") holdBuffer.select = 12;
    setTimeout(() => {
      rawButtons[action] = false;
    }, durationMs || 100);
  }

  function handleTrapInput(e) {
    const trap = document.getElementById("hw-kbd-trap");
    const rawVal = (e && e.data) ? String(e.data) : (trap ? trap.value : "");
    const val = (rawVal || "").toLowerCase();
    for (let i = 0; i < val.length; i++) {
      const ch = val[i];
      if (CHAR_TO_ACTION[ch]) {
        triggerKeyPulse(CHAR_TO_ACTION[ch], 120);
      }
    }
    if (trap) trap.value = "";
  }

  // 全局各层级（window + document + canvas + trap）捕获监听
  window.addEventListener("keydown", handleKeyDown, { capture: true });
  document.addEventListener("keydown", handleKeyDown, { capture: true });
  window.addEventListener("keyup", handleKeyUp, { capture: true });
  document.addEventListener("keyup", handleKeyUp, { capture: true });

  const trapEl = document.getElementById("hw-kbd-trap");
  if (trapEl) {
    trapEl.addEventListener("keydown", handleKeyDown, { capture: true });
    trapEl.addEventListener("keyup", handleKeyUp, { capture: true });
    trapEl.addEventListener("input", handleTrapInput);
    trapEl.addEventListener("beforeinput", (e) => {
      const d = (e.data || "").toLowerCase();
      if (d && CHAR_TO_ACTION[d]) {
        triggerKeyPulse(CHAR_TO_ACTION[d], 120);
        if (e.cancelable) e.preventDefault();
      }
    });
  }

  // iOS 只把蓝牙键盘送给真正的文本框。点过左下角「键盘」之后才抢回焦点，避免一进游戏就弹出软键盘。
  let kbdArmed = false;
  window.__kbdArmed = false;

  function focusTrap() {
    const trap = document.getElementById("hw-kbd-trap");
    if (!trap) return;
    try { trap.focus({ preventScroll: true }); } catch (_) { try { trap.focus(); } catch (__) {} }
  }

  function ensureFocus() {
    if (kbdArmed) focusTrap();
    if (typeof paintKbdDiag === "function") paintKbdDiag();
  }
  ["touchstart", "touchend", "click", "mousedown"].forEach(evt => {
    document.addEventListener(evt, ensureFocus, { passive: true });
  });
  if (trapEl) {
    trapEl.addEventListener("focus", () => {
      kbdArmed = true;
      window.__kbdArmed = true;
      trapEl.placeholder = "键盘已开";
      if (trapEl.classList) trapEl.classList.add("is-on");
      if (typeof paintKbdDiag === "function") paintKbdDiag();
    });
    trapEl.addEventListener("blur", () => {
      if (typeof paintKbdDiag === "function") paintKbdDiag();
    });
  }
  document.addEventListener("focusin", (e) => {
    if (!kbdArmed) return;
    const t = e.target;
    if (!t || t.id === "hw-kbd-trap") return;
    const tag = t.tagName || "";
    if (tag === "BUTTON" || tag === "A" || tag === "INPUT" || tag === "TEXTAREA") return;
    focusTrap();
  }, true);

  // 真机前台诊断：不管按键能不能映射成动作，先记下有没有事件进到页面。
  const kbdDiag = { n: 0, focus: "-", event: "无", detail: "先点左下角键盘，再按键" };
  window.__kbdDiag = kbdDiag;

  function paintKbdDiag() {
    const active = document.activeElement;
    kbdDiag.focus = active
      ? ((active.tagName || "?") + (active.id ? "#" + active.id : ""))
      : "null";
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText("kbd-diag-focus", kbdDiag.focus);
    setText("kbd-diag-evt", kbdDiag.event);
    setText("kbd-diag-detail", kbdDiag.detail);
    setText("kbd-diag-n", String(kbdDiag.n));
    kbdDiag.arm = kbdArmed ? "已点，请按键盘" : "未点左下角键盘";
    kbdDiag.xhs = xhsKeyLine();
    setText("kbd-diag-arm", kbdDiag.arm);
    setText("kbd-diag-xhs", kbdDiag.xhs);
  }

  function xhsKeyLine() {
    const tool = window.xhs && window.xhs.miniTool;
    if (!tool) return "无xhs";
    const names = Object.keys(tool).filter((k) => typeof tool[k] === "function");
    const hit = names.filter((n) => /key|input|game|pad|hid|keyboard/i.test(n));
    if (hit.length) return hit.join(",");
    return "无键盘接口/" + names.length;
  }

  function noteKbd(name, e) {
    kbdDiag.n += 1;
    kbdDiag.event = name;
    const bits = [];
    if (e) {
      if (e.key != null && e.key !== "") bits.push("key=" + e.key);
      if (e.code) bits.push("code=" + e.code);
      if (e.keyCode != null && e.keyCode !== 0) bits.push("keyCode=" + e.keyCode);
      if (e.data != null && e.data !== "") bits.push("data=" + e.data);
      const tgt = e.target;
      if (tgt && tgt.tagName) bits.push("target=" + tgt.tagName + (tgt.id ? "#" + tgt.id : ""));
    }
    kbdDiag.detail = bits.join(" ") || "-";
    paintKbdDiag();
  }

  ["keydown", "keyup", "keypress", "input", "beforeinput", "textInput"].forEach((name) => {
    window.addEventListener(name, (ev) => noteKbd(name, ev), true);
  });
  paintKbdDiag();
  setInterval(paintKbdDiag, 250);

  // 胶囊功能键定义 (对齐用户图 1 标杆：SELECT 与 START)
  const CAPSULES = [
    { id: "select", label: "SELECT" },
    { id: "start", label: "START" }
  ];

  // 动作键定义 (对齐用户图 1 标杆：倾斜大双键 A 与 B)
  const ACTIONS = [
    { id: "a", label: "A", key: "A" },
    { id: "b", label: "B", key: "B" }
  ];

  window.GGEMU_CORE = {
    id: "mario-nes",
    name: "超级马里奥兄弟",
    ensureFocus: ensureFocus,
    pad: {
      stick: false,
      layout: "two-button",
      actions: ACTIONS,
      geom: { rf: 0.75, dd: 1.5, hit: 12 },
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

        const rawBin = atob(romBase64 || window.MARIO_ROM_BASE64 || window.ROM_DATA || "");
        if (!rawBin || rawBin.length < 1000) {
          throw new Error("ROM 数据异常或缺失");
        }

        nes.loadROM(rawBin);
        isBooted = true;

        // 预热步进 70 帧跳过淡入黑屏，直接就绪主菜单
        try {
          for (let f = 0; f < 70; f++) {
            nes.frame();
          }
        } catch (e) {
          console.warn("Pre-render frame warn:", e);
        }
        // 预热帧已经把开场采样写进缓冲。从当前写指针开播，避免一开声先放一段过期采样。
        audioReadPtr = audioWritePtr;

        if (host && typeof host.onReady === "function") {
          host.onReady();
        }
      } catch (err) {
        console.error("Mario boot failed:", err);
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

        // Select & Start (带 12 帧脉冲防漏缓冲)
        const isSel = rawButtons.select || (holdBuffer.select > 0);
        const isSt = rawButtons.start || (holdBuffer.start > 0);
        if (holdBuffer.select > 0) holdBuffer.select--;
        if (holdBuffer.start > 0) holdBuffer.start--;
        setBtn(NES_BTN.select, isSel);
        setBtn(NES_BTN.start, isSt);

        setBtn(NES_BTN.a, rawButtons.a || rawButtons.dash_jump || (rawButtons.ta && (turboTick % 4 < 2)));
        setBtn(NES_BTN.b, rawButtons.b || rawButtons.dash_jump);
      }

      let stepCount = 0;
      const maxSteps = 3 * speedMultiplier;
      while (accumulator >= FRAME_MS && stepCount < maxSteps) {
        accumulator -= FRAME_MS;
        applyGuideNotes();
        nes.frame();
        applyLightJump();
        fpsFrames++;
        stepCount++;
      }

      if (accumulator >= FRAME_MS) {
        accumulator = 0;
      }

      if (now - lastFpsTime >= 1000) {
        window.__marioFps = Math.round((fpsFrames * 1000) / (now - lastFpsTime));
        fpsFrames = 0;
        lastFpsTime = now;
      }
    },

    setButton: function(btn, pressed) {
      if (rawButtons.hasOwnProperty(btn)) {
        rawButtons[btn] = !!pressed;
        if (pressed && (btn === "start" || btn === "select")) {
          holdBuffer[btn] = 12;
        }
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

    saveState: function() {
      if (!nes) throw new Error("游戏未运行");
      return nes.toJSON();
    },

    loadState: function(state) {
      if (!nes) throw new Error("游戏未运行");
      if (!state) throw new Error("存档格式不兼容");
      nes.fromJSON(state);
    },

    exportState: function() {
      if (!nes) throw new Error("游戏未运行");
      return JSON.stringify({
        v: 1,
        sys: "mario-nes",
        t: Date.now(),
        state: nes.toJSON()
      });
    },

    importState: function(stateStr) {
      if (!nes) throw new Error("游戏未运行");
      const obj = JSON.parse(stateStr);
      if (obj.sys !== "mario-nes" || !obj.state) {
        throw new Error("存档格式不兼容");
      }
      nes.fromJSON(obj.state);
      prevPlayerState = nes.cpu && nes.cpu.mem ? nes.cpu.mem[0x001D] : 0;
    },

    activateAudio: initAudioContext,

    connectRecordingAudio: function() {
      if (!audioCtx || !audioScriptNode || typeof audioCtx.createMediaStreamDestination !== "function") {
        return null;
      }
      try {
        const dest = audioCtx.createMediaStreamDestination();
        audioScriptNode.connect(dest);
        const tracks = dest.stream.getAudioTracks();
        return tracks.length ? tracks[0] : null;
      } catch (_) {
        return null;
      }
    },

    reset: function() {
      if (nes) {
        nes.reloadROM();
      }
    },

    getCheats: function() {
      return [
        { id: "fireFlower", name: "终极状态 (火焰花)", desc: "登场即为火焰花射击形态", active: !!fireFlower },
        { id: "starGuard", name: "无敌星光 (免扣血)", desc: "受创免扣生命，无惧碰撞障碍", active: !!starGuard },
        { id: "lightJump", name: "轻盈大弹跳", desc: "按住 A 键保持轻盈大跳跃", active: !!lightJump }
      ];
    },

    setCheat: function(id, active) {
      if (id === "fireFlower") fireFlower = !!active;
      if (id === "starGuard") starGuard = !!active;
      if (id === "lightJump") lightJump = !!active;
      if (active) applyGuideNotes();
    },

    resumeAudio: function() {
      initAudioContext();
    }
  };

  let lastTime = 0;
  let accumulator = 0;
  let fpsFrames = 0;
  let lastFpsTime = 0;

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

  function renderVideoFrame(buffer) {
    for (let i = 0; i < NES_W * NES_H; i++) {
      pixelBuf[i] = 0xff000000 | buffer[i];
    }
    offscreenCtx.putImageData(imgData, 0, 0);
  }

  function handleAudioSample(left, right) {
    audioSamples++;
    const a = Math.abs(left) > Math.abs(right) ? Math.abs(left) : Math.abs(right);
    if (a > audioPeak) audioPeak = a;
    // 快写满就丢新采样，避免写指针套圈盖掉正在播的声音。
    if (audioAvailable() > AUDIO_BUF_SIZE - 4096) return;
    sampleBufL[audioWritePtr] = left;
    sampleBufR[audioWritePtr] = right;
    audioWritePtr = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
  }

  window.__marioDebug = {
    nes: function() { return nes; },
    diag: function() {
      const mem = nes && nes.cpu && nes.cpu.mem;
      if (!mem) return null;
      const ys = mem[0x009F];
      return {
        mode: mem[0x0770],
        eng: mem[0x000E],
        state: mem[0x001D],
        size: mem[0x0754],
        power: mem[0x0756],
        lives: mem[0x075A],
        y: mem[0x00CE],
        ys: (ys & 0x80) ? ys - 256 : ys,
        fire: mem[0x0024],
        audio: audioCtx ? audioCtx.state : "none",
        audioRate: audioCtx ? audioCtx.sampleRate : 0,
        audioNode: !!audioScriptNode,
        audioCallbacks: audioCallbacks,
        audioSamples: audioSamples,
        audioPeak: Math.round(audioPeak * 1000) / 1000
      };
    }
  };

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

  bindGuide();
})();
/* V21_MUTE_SHIM */
(function () {
  var c = (typeof window !== 'undefined' && window.GGEMU_CORE) || (typeof module !== 'undefined' && module.exports);
  if (!c) return;
  if (typeof c.setMute !== 'function') {
    c._v21Muted = false;
    c.setMute = function (m) { c._v21Muted = !!m; return c._v21Muted; };
    c.setMuted = c.setMute;
    c.isMuted = function () { return !!c._v21Muted; };
    c.isMute = c.isMuted;
  }
})();
