!function () {
  "use strict";

  const NES_W = 256;
  const NES_H = 240;
  const FPS = 60;
  const FRAME_MS = 1000 / FPS;

  // NES 标准手柄映射码
  const NES_BTN = {
    a: 0,       // 跳跃
    b: 1,       // 攻击
    select: 2,  // 选人
    start: 3,   // 开始/暂停
    up: 4,      // 向上移动
    down: 5,    // 向下移动
    left: 6,    // 向左移动
    right: 7    // 向右移动
  };

  let nes = null;
  let cachedRawBin = null;
  let NESClassRef = null;
  let isBooted = false;
  let isPaused = false;
  let speedMultiplier = 1;
  let lastTime = 0;
  let accumulator = 0;
  let turboTimer = 0;
  let hasEnteredBattle = false;

  // 按键防漏保底计数器 (确保真机轻点也能维持 8 帧被 NES CPU 完整采样)
  let startHoldFrames = 0;
  let selectHoldFrames = 0;
  let aHoldFrames = 0;
  let bHoldFrames = 0;
  let superStep = 0; // 必杀技绝招微步进时序状态机

  // 通关笔记状态管理（默认均关闭，需关注作者解锁）
  let guideUnlocked = false;
  const guideOptions = {
    lives: false,       // 增援储备（无数条命）
    invincible: false   // 龟壳防护（免伤不减体力，直接无敌）
  };

  try {
    if (typeof localStorage !== "undefined") {
      if (localStorage.getItem("tmnt3_guide_unlocked") === "true") {
        guideUnlocked = true;
      }
      if (localStorage.getItem("tmnt3_opt_lives") === "true") {
        guideOptions.lives = true;
      }
      if (localStorage.getItem("tmnt3_opt_invincible") === "true") {
        guideOptions.invincible = true;
      }
    }
  } catch (_) {}

  function applyGuideOption(key, val) {
    guideOptions[key] = !!val;
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem("tmnt3_opt_" + key, val ? "true" : "false");
      }
    } catch (_) {}

    if (nes && nes.cpu && nes.cpu.mem) {
      const mem = nes.cpu.mem;
      if (key === "lives" && !val) {
        if (mem[0x04F1] > 0 && mem[0x006A] > 3) {
          mem[0x006A] = 3;
        }
      }
      if (key === "invincible" && !val) {
        if (mem[0x04F1] > 0x27) {
          mem[0x04F1] = 0x27;
        }
      }
    }
  }

  // 离线渲染画板
  const offscreen = document.createElement("canvas");
  offscreen.width = NES_W;
  offscreen.height = NES_H;
  const offscreenCtx = offscreen.getContext("2d");
  const imgData = offscreenCtx.createImageData(NES_W, NES_H);
  const pixelBuf = new Uint32Array(imgData.data.buffer);

  // 音频系统 (44100Hz 双声道环形缓冲区，四重硬件级静音锁支持)
  const AUDIO_BUF_SIZE = 32768;
  const sampleBufL = new Float32Array(AUDIO_BUF_SIZE);
  const sampleBufR = new Float32Array(AUDIO_BUF_SIZE);
  let audioWritePtr = 0;
  let audioReadPtr = 0;
  let audioCtx = null;
  let audioScriptNode = null;
  let audioMasterGain = null;
  let audioMediaDest = null;
  let audioPrimes = 0;
  let isMute = false;

  try {
    if (typeof localStorage !== "undefined") {
      isMute = (localStorage.getItem("ggemu_mute") === "true");
    }
  } catch (_) {}

  function audioAvailable() {
    return (audioWritePtr - Math.floor(audioReadPtr) + AUDIO_BUF_SIZE) % AUDIO_BUF_SIZE;
  }

  function onAudioProcess(e) {
    const outL = e.outputBuffer.getChannelData(0);
    const outR = e.outputBuffer.getChannelData(1);

    // 第一重静音锁：若处于静音状态，强行全零静音输出，杜绝任何采样泄露
    if (isMute) {
      for (let i = 0; i < outL.length; i++) {
        outL[i] = 0;
        outR[i] = 0;
      }
      return;
    }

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
      } catch (_) {}
    }

    if (audioCtx && audioCtx.state === "closed") {
      audioCtx = null;
      audioScriptNode = null;
      audioMasterGain = null;
    }
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        audioCtx = new AC({ sampleRate: 44100 });
      } catch (e) {
        try { audioCtx = new AC(); } catch (_) { return; }
      }
    }

    // 第二重静音锁：主增益节点 (GainNode)，静音时置零 0.0，杜绝任何通电声
    if (!audioMasterGain && audioCtx && audioCtx.createGain) {
      try {
        audioMasterGain = audioCtx.createGain();
        audioMasterGain.gain.value = isMute ? 0 : 1.0;
        audioMasterGain.connect(audioCtx.destination);
      } catch (e) {
        console.warn("createGain fail:", e);
      }
    }

    if (audioCtx.state === "suspended" && !isMute) {
      audioCtx.resume().catch(() => {});
    }

    // 播放 1 个采样的静音 BufferSource，强制唤醒底层音频硬件
    if (audioCtx && audioPrimes < 5 && !isMute) {
      audioPrimes++;
      try {
        const dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate);
        dummy.connect(audioMasterGain || audioCtx.destination);
        dummy.start(0);
      } catch (_) {}
    }

    if (audioCtx && !audioScriptNode) {
      try {
        audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
        audioScriptNode.onaudioprocess = onAudioProcess;
        if (audioMasterGain) {
          audioScriptNode.connect(audioMasterGain);
        } else {
          audioScriptNode.connect(audioCtx.destination);
        }
        audioReadPtr = audioWritePtr;
      } catch (e) {
        console.warn("createScriptProcessor fail:", e);
      }
    }
  }

  function activateAudio() {
    // 第三重静音锁：在静音状态下严禁唤醒音频硬件，彻底阻断任何手势漏音
    if (isMute) return;
    try {
      initAudioContext();
    } catch (_) {}
  }

  // 手机全事件捕获监听，用户点触激活 WebAudio（静音时不唤醒）
  ["touchstart", "touchend", "touchmove", "click", "keydown", "mousedown"].forEach((evt) => {
    document.addEventListener(evt, () => {
      if (!isMute) activateAudio();
    }, { capture: true, passive: true });
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !isMute) {
      activateAudio();
    }
  });

  function renderVideoFrame(buffer) {
    for (let i = 0; i < NES_W * NES_H; i++) {
      pixelBuf[i] = 0xff000000 | buffer[i];
    }
    offscreenCtx.putImageData(imgData, 0, 0);
  }

  function handleAudioSample(left, right) {
    if (audioAvailable() > AUDIO_BUF_SIZE - 4096) return;
    sampleBufL[audioWritePtr] = left;
    sampleBufR[audioWritePtr] = right;
    audioWritePtr = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
  }

  // 虚拟按键原始状态表
  const rawButtons = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,      // NES A 跳跃
    b: false,      // NES B 攻击
    select: false, // 选人
    start: false,  // 开始/暂停
    sp: false,     // X 极速连击
    ab: false      // A 一键绝招宏 (A+B)
  };

  // 2P 控制器状态跟踪 (双手柄独立)
  let startHoldFramesP2 = 0;
  let selectHoldFramesP2 = 0;
  const rawButtonsP2 = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, ta: false, tb: false, jump: false,
    select: false, start: false
  };

  // 胶囊功能键定义 (对齐标杆：选择与开始)
  const CAPSULES = [
    { id: "select", label: "选择" },
    { id: "start", label: "开始" }
  ];

  // 动作键定义（经典钻石四键：上X必杀、下B跳跃、右A攻击、左Y连发；纯英文字母粗体铭文）
  const ACTIONS = [
    { id: "x", label: "X", key: "X" },  // 正上方：四龟专属大绝招 (A+B)
    { id: "a", label: "A", key: "A" },  // 正右方：普通攻击 (FC B 键)
    { id: "b", label: "B", key: "B" },  // 正下方：跳跃 (FC A 键)
    { id: "y", label: "Y", key: "Y" }   // 正左方：连发攻击 (Turbo Attack)
  ];

  window.GGEMU_CORE = {
    id: "tmnt3-nes",
    name: "忍者神龟3：曼哈顿计划",
    pad: {
      stick: false,
      layout: "diamond",
      actions: ACTIONS,
      geom: { rf: 0.62, dd: 1.5, hit: 10 },
      capsules: CAPSULES
    },

    video: function () {
      return { w: NES_W, h: NES_H };
    },

    source: function () {
      return offscreen;
    },

    activateAudio: activateAudio,
    resumeAudio: function () {
      if (isMute) return;
      if (audioCtx && audioCtx.state !== "running") {
        audioCtx.resume().catch(() => {});
      }
    },

    // 第四重静音锁：标准静音双向契约接口与环形缓冲区彻底清零
    setMute: function (m) {
      isMute = !!m;
      if (audioMasterGain) {
        try {
          audioMasterGain.gain.setValueAtTime(isMute ? 0 : 1.0, audioCtx ? audioCtx.currentTime : 0);
        } catch (_) {
          audioMasterGain.gain.value = isMute ? 0 : 1.0;
        }
      }
      if (isMute) {
        sampleBufL.fill(0);
        sampleBufR.fill(0);
        audioReadPtr = audioWritePtr;
      }
      try {
        localStorage.setItem("ggemu_mute", isMute ? "true" : "false");
      } catch (_) {}
      return isMute;
    },

    setMuted: function (m) {
      return this.setMute(m);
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

    connectRecordingAudio: function () {
      if (!audioCtx || !audioScriptNode) {
        initAudioContext();
      }
      if (!isMute && audioCtx && audioCtx.state !== "running") {
        audioCtx.resume().catch(() => {});
      }
      if (!audioCtx || !audioScriptNode || typeof audioCtx.createMediaStreamDestination !== "function") {
        return null;
      }
      try {
        if (!audioMediaDest) {
          audioMediaDest = audioCtx.createMediaStreamDestination();
          if (audioMasterGain) {
            audioMasterGain.connect(audioMediaDest);
          } else {
            audioScriptNode.connect(audioMediaDest);
          }
        }
        const tracks = audioMediaDest.stream.getAudioTracks();
        return tracks.length ? tracks[0] : null;
      } catch (err) {
        console.warn("connectRecordingAudio error:", err);
        return null;
      }
    },

    audioDiag: function () {
      return {
        audio: audioCtx ? audioCtx.state : "none",
        audioRate: audioCtx ? audioCtx.sampleRate : 0,
        audioNode: !!audioScriptNode
      };
    },

    // 即时存档与读档标准接口
    saveState: function () {
      if (!nes) throw new Error("游戏未运行");
      return nes.toJSON();
    },

    loadState: function (state) {
      if (!nes) throw new Error("游戏未运行");
      if (!state) throw new Error("存档格式不兼容");
      nes.fromJSON(state);
    },

    getState: function () {
      if (!nes) throw new Error("游戏未运行");
      return nes.toJSON();
    },

    exportState: function () {
      if (!nes) throw new Error("游戏未运行");
      return JSON.stringify({
        v: 1,
        sys: "tmnt3-nes",
        t: Date.now(),
        state: nes.toJSON()
      });
    },

    importState: function (stateStr) {
      if (!nes) throw new Error("游戏未运行");
      const obj = JSON.parse(stateStr);
      if (obj && obj.state) {
        nes.fromJSON(obj.state);
      } else {
        throw new Error("存档格式错误");
      }
    },

    boot: function (romBase64, host) {
      isPaused = false;
      try {
        activateAudio();
        if (!window.NES_MODULE || !window.NES_MODULE.default) {
          throw new Error("JSNES 内核未就绪 (NES_MODULE missing)");
        }
        NESClassRef = window.NES_MODULE.default;

        nes = new NESClassRef({
          onFrame: renderVideoFrame,
          onAudioSample: handleAudioSample,
          sampleRate: 44100
        });

        const rawBase64 = (typeof romBase64 === "string" && romBase64.length > 100)
          ? romBase64
          : (typeof window.TMNT3_ROM_BASE64 === "string" && window.TMNT3_ROM_BASE64.length > 100)
            ? window.TMNT3_ROM_BASE64
            : (typeof window.ROM_DATA === "string" && window.ROM_DATA.length > 100)
              ? window.ROM_DATA
              : "";

        const rawBin = atob(rawBase64);
        if (!rawBin || rawBin.length < 16000) {
          throw new Error("ROM 数据异常或缺失");
        }
        cachedRawBin = rawBin;

        nes.loadROM(cachedRawBin);
        isBooted = true;
        hasEnteredBattle = false;

        // 1. 预热 10 帧让 JSNES 内存及 PPU 图层就绪
        for (let f = 0; f < 10; f++) nes.frame();
        // 2. 秒开穿透：穿透原版卡带 Konami 250 帧纯文字版权等待期
        if (nes.cpu && nes.cpu.mem) {
          nes.cpu.mem[0x004a] = 1;
        }
        // 3. 推进 70 帧直达 100% 全彩大标题画面 (mem[0x0020] = 2)，手柄完全就绪
        for (let f = 0; f < 70; f++) nes.frame();
        audioReadPtr = audioWritePtr;
        if (audioMasterGain) {
          audioMasterGain.gain.value = isMute ? 0 : 1.0;
        }

        isPaused = false;
        if (host && typeof host.onReady === "function") {
          host.onReady();
        }
        setTimeout(function() {
          showToast("按【开始】或【跳跃】进入游戏");
        }, 120);
      } catch (err) {
        console.error("忍者神龟3启动异常:", err);
        if (host && typeof host.onError === "function") {
          host.onError(err);
        }
      }
    },

    tick: function () {
      if (!isBooted || !nes || isPaused) return;

      const now = performance.now();
      if (!lastTime) {
        lastTime = now;
        return;
      }
      const dt = Math.min(now - lastTime, 250) * speedMultiplier;
      lastTime = now;
      accumulator += dt;

      turboTimer = (turboTimer + 1) % 6;
      // 极速连击 X 键：每 3 帧交替触发攻击
      const turboAttack = rawButtons.sp && (turboTimer < 3);

      // 处理【开始】与【选择】的按键保底，确保真机轻按 100% 被 NES 读到 (1P & 2P)
      if (startHoldFrames > 0) startHoldFrames--;
      if (selectHoldFrames > 0) selectHoldFrames--;
      if (startHoldFramesP2 > 0) startHoldFramesP2--;
      if (selectHoldFramesP2 > 0) selectHoldFramesP2--;

      const effectiveStart = rawButtons.start || rawButtonsP2.start || (startHoldFrames > 0) || (startHoldFramesP2 > 0);
      const effectiveSelect = rawButtons.select || rawButtonsP2.select || (selectHoldFrames > 0) || (selectHoldFramesP2 > 0);
      const effectiveStartP2 = rawButtonsP2.start || (startHoldFramesP2 > 0);
      const effectiveSelectP2 = rawButtonsP2.select || (selectHoldFramesP2 > 0);

      // 一键必杀绝招宏：四龟专属大绝招 (快速从 B 到 A 极速滑键时序，第 1 帧先轻起跳，第 2 帧起立即爆发专属绝技)
      let superJump = false;   // NES 跳跃 (B 键)
      let superAttack = false; // NES 攻击 (A 键)
      if (superStep > 0) {
        if (superStep >= 14) {
          // 极速起跳帧: 只输入跳跃 (NES A 键)
          superJump = true;
          superAttack = false;
        } else {
          // 紧随大绝招帧: 起跳瞬间爆发出四龟专属绝技 (NES A + NES B)
          superJump = true;
          superAttack = true;
        }
        superStep--;
      } else if (rawButtons.ab) {
        superJump = true;
        superAttack = true;
      }

      // 动作按键 8 帧轻触缓冲与必杀宏
      const effectiveJump = rawButtons.jump || (aHoldFrames > 0) || superJump;
      if (aHoldFrames > 0) aHoldFrames--;

      const effectiveAttack = rawButtons.b || (bHoldFrames > 0) || turboAttack || superAttack;
      if (bHoldFrames > 0) bHoldFrames--;

      const setBtn = (btnIndex, isDown) => {
        if (isDown) {
          nes.buttonDown(1, btnIndex);
        } else {
          nes.buttonUp(1, btnIndex);
        }
      };

      const setBtn2 = (btnIndex, isDown) => {
        if (isDown) {
          nes.buttonDown(2, btnIndex);
        } else {
          nes.buttonUp(2, btnIndex);
        }
      };

      // 方向摇杆
      setBtn(NES_BTN.up, rawButtons.up);
      setBtn(NES_BTN.down, rawButtons.down);
      setBtn(NES_BTN.left, rawButtons.left);
      setBtn(NES_BTN.right, rawButtons.right);

      // 选择与开始
      setBtn(NES_BTN.select, effectiveSelect);
      setBtn(NES_BTN.start, effectiveStart);

      // 动作按键：跳跃(A) 与 攻击(B)
      setBtn(NES_BTN.a, effectiveJump);
      setBtn(NES_BTN.b, effectiveAttack);

      // 2P 控制器同步
      const effectiveJumpP2 = rawButtonsP2.jump || rawButtonsP2.b;
      const effectiveAttackP2 = rawButtonsP2.a || rawButtonsP2.x || rawButtonsP2.y;
      setBtn2(NES_BTN.up, rawButtonsP2.up);
      setBtn2(NES_BTN.down, rawButtonsP2.down);
      setBtn2(NES_BTN.left, rawButtonsP2.left);
      setBtn2(NES_BTN.right, rawButtonsP2.right);
      setBtn2(NES_BTN.select, effectiveSelectP2);
      setBtn2(NES_BTN.start, effectiveStartP2);
      setBtn2(NES_BTN.a, effectiveJumpP2);
      setBtn2(NES_BTN.b, effectiveAttackP2);

      // 进阶通关笔记常驻内存守护 (仅守护 1P 角色，严禁修改敌人血量)
      if (nes && nes.cpu && nes.cpu.mem) {
        const mem = nes.cpu.mem;
        if (mem[0x04F1] > 0) { // 关卡战斗中
          if (guideOptions.lives) {
            mem[0x006A] = 9; // 1P 增援储备保持 9 条命
          }
          if (guideOptions.invincible) {
            mem[0x04F1] = 0x7F; // 1P 龟壳防护满血 (127点体力，受创与必杀不耗血，杜绝乱写零页指针破坏底部HUD)
          }
        }
      }

      let stepCount = 0;
      const maxSteps = 3 * speedMultiplier;
      while (accumulator >= FRAME_MS && stepCount < maxSteps) {
        accumulator -= FRAME_MS;
        stepCount++;
        nes.frame();
      }

      if (accumulator >= FRAME_MS) {
        accumulator = 0;
      }
    },

    setSpeed: function (mul) {
      speedMultiplier = Math.max(1, mul || 1);
    },

    setSpeedMultiplier: function (mul) {
      speedMultiplier = Math.max(1, mul || 1);
    },

    getSpeed: function () {
      return speedMultiplier;
    },

    setButton: function(btn, pressed, player) {
      if (!btn) return;
      const isP2 = (player === 2 || String(btn).startsWith("p2_"));
      const b = String(btn).toLowerCase().replace(/^btn-/, "").replace(/^p[12]_/, "");
      const target = isP2 ? rawButtonsP2 : rawButtons;
      const inBattle = !!(nes && nes.cpu && nes.cpu.mem && nes.cpu.mem[0x04F1] > 0);

      if (nes && nes.cpu && nes.cpu.mem && nes.cpu.mem[0x04F1] > 0) {
        hasEnteredBattle = true;
      }

      if (b === "up") target.up = !!pressed;
      else if (b === "down") target.down = !!pressed;
      else if (b === "left") target.left = !!pressed;
      else if (b === "right") target.right = !!pressed;
      else if (b === "b" || b === "jump") {
        // 正下方 B 键：跳跃 (FC 原生 A 键)
        target.jump = !!pressed;
        if (pressed && !isP2) {
          aHoldFrames = 8;
          if (!hasEnteredBattle) startHoldFrames = 8; // 选单阶段双保险
        }
      }
      else if (b === "a" || b === "attack") {
        // 正右方 A 键：普通攻击 (FC 原生 B 键)
        target.b = !!pressed;
        if (pressed && !isP2) {
          bHoldFrames = 8;
          if (!hasEnteredBattle) startHoldFrames = 8; // 选单阶段双保险
        }
      }
      else if (b === "y" || b === "sp" || b === "turbo") {
        // 正左方 Y 键：连发攻击 (Turbo Attack)
        target.sp = !!pressed;
        if (pressed && !isP2 && !hasEnteredBattle) {
          startHoldFrames = 8;
        }
      }
      else if (b === "x" || b === "ab" || b === "special") {
        // 正上方 X 键：四只神龟专属大绝招 (快速从 B 到 A 极速连携必杀)
        target.ab = !!pressed;
        if (pressed && !isP2) {
          superStep = 15;
          if (!hasEnteredBattle) startHoldFrames = 8;
        }
      }
      else if (b === "ta") target.ta = !!pressed;
      else if (b === "tb") target.tb = !!pressed;
      else if (b === "start") {
        target.start = !!pressed;
        if (pressed) {
          if (isP2) startHoldFramesP2 = 8;
          else {
            try {
              startHoldFrames = 8;
              aHoldFrames = 8; // 双保险：兼顾原版卡带不同选单分别认 START 或 A 键确认
            } catch(_) {}
          }
        }
      } else if (b === "select") {
        target.select = !!pressed;
        if (pressed) {
          if (isP2) selectHoldFramesP2 = 8;
          else {
            try { selectHoldFrames = 8; } catch(_) {}
          }
        }
      }
    },

    setPause: function (p) {
      isPaused = p;
    },

    isPaused: function () {
      return isPaused;
    },

        getCheats: function() {
      return [
        { id: "lives", name: "增援储备 (后备充沛)", desc: "四龟战力充沛，后备增援持续在线", active: !!guideOptions.lives },
        { id: "invincible", name: "龟壳防护 (免受重创)", desc: "坚固龟壳抵御冲击，免受重创扣血", active: !!guideOptions.invincible }
      ];
    },

    setCheat: function(id, active) {
      applyGuideOption(id, !!active);
    },

    reset: function () {
      if (!cachedRawBin) {
        console.warn("无 ROM 缓存，无法复位");
        return;
      }
      try {
        isPaused = true;
        if (!NESClassRef && window.NES_MODULE && window.NES_MODULE.default) {
          NESClassRef = window.NES_MODULE.default;
        }
        if (!NESClassRef) return;

        // 纯内存创建全新干净的 NES 实例，彻底规避 Mapper 芯片寄存器未重置导致的 invalid opcode 崩溃
        nes = new NESClassRef({
          onFrame: renderVideoFrame,
          onAudioSample: handleAudioSample,
          sampleRate: 44100
        });
        nes.loadROM(cachedRawBin);
        isBooted = true;
        hasEnteredBattle = false;

        // 清空所有手柄状态与连击状态机
        Object.keys(rawButtons).forEach(k => { rawButtons[k] = false; });
        Object.keys(rawButtonsP2).forEach(k => { rawButtonsP2[k] = false; });
        startHoldFrames = 0;
        selectHoldFrames = 0;
        // 重置按键状态与缓冲
        Object.keys(rawButtons).forEach(k => { rawButtons[k] = false; });
        Object.keys(rawButtonsP2).forEach(k => { rawButtonsP2[k] = false; });
        startHoldFrames = 0;
        selectHoldFrames = 0;
        startHoldFramesP2 = 0;
        selectHoldFramesP2 = 0;
        aHoldFrames = 0;
        bHoldFrames = 0;
        superStep = 0;
        lastTime = 0;
        accumulator = 0;

        // 重新执行开机秒开穿透直出 100% 全彩大标题
        for (let f = 0; f < 10; f++) nes.frame();
        if (nes.cpu && nes.cpu.mem) {
          nes.cpu.mem[0x004a] = 1;
        }
        for (let f = 0; f < 70; f++) nes.frame();
        audioReadPtr = audioWritePtr;
        if (audioMasterGain) {
          audioMasterGain.gain.value = isMute ? 0 : 1.0;
        }

        isPaused = false;
        console.log("忍者神龟3纯内存复位成功，直出全彩大标题");
      } catch (err) {
        console.error("忍者神龟3复位异常:", err);
        isPaused = false;
      }
    }
  };

  // 提示信息浮层
  function showToast(msg) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.className = "toast show";
    clearTimeout(t._timer);
    t._timer = setTimeout(function () {
      t.className = "toast";
    }, 2200);
  }

  // 通关笔记弹窗绑定与交互逻辑
  function bindGuideModal() {
    if (typeof document === "undefined") return;
    const modal = document.getElementById("guide-modal");
    const openBtn = document.getElementById("btn-guide");
    const closeBtn = document.getElementById("guide-close");
    const followBtn = document.getElementById("btn-guide-follow");
    const descText = document.getElementById("author-desc-text");
    const livesRow = document.getElementById("toggle-lives");
    const invRow = document.getElementById("toggle-invincible");
    const resetBtn = document.getElementById("btn-guide-reset");
    const toastElem = document.getElementById("toast");

    let toastTimer = null;
    function toast(msg) {
      if (!toastElem) return;
      toastElem.textContent = msg;
      toastElem.className = "toast show";
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastElem.className = "toast";
      }, 2000);
    }

    if (!modal) return;

    function updateGuideUI() {
      if (guideUnlocked) {
        if (followBtn) {
          followBtn.textContent = "已解锁进阶走法（可自由勾选）";
          followBtn.className = "btn-follow unlocked";
        }
        if (descText) {
          descText.textContent = "已关注作者。勾选下方走法即可自由生效，随时可回到原版。";
        }
      } else {
        if (followBtn) {
          followBtn.textContent = "关注作者 获取进阶笔记走法";
          followBtn.className = "btn-follow";
        }
        if (descText) {
          descText.textContent = "先按原版玩。想体验进阶走法，关注作者后即可随心勾选。";
        }
      }

      if (livesRow) {
        if (guideOptions.lives) livesRow.classList.add("active");
        else livesRow.classList.remove("active");
      }
      if (invRow) {
        if (guideOptions.invincible) invRow.classList.add("active");
        else invRow.classList.remove("active");
      }
    }

    let lastTouchTime = 0;
    function bindTap(elem, handler) {
      if (!elem || typeof elem.addEventListener !== "function") return;
      elem.addEventListener("touchend", function (ev) {
        lastTouchTime = Date.now();
        if (ev.cancelable) ev.preventDefault();
        ev.stopPropagation();
        handler(ev);
      }, { passive: false });

      elem.addEventListener("click", function (ev) {
        if (Date.now() - lastTouchTime < 600) {
          if (ev.cancelable) ev.preventDefault();
          ev.stopPropagation();
          return;
        }
        handler(ev);
      });
    }

    function openModal(ev) {
      if (ev && ev.cancelable) ev.preventDefault();
      updateGuideUI();
      modal.style.display = "flex";
    }

    if (openBtn) {
      bindTap(openBtn, openModal);
    }

    function closeModal(ev) {
      if (ev && ev.cancelable) ev.preventDefault();
      modal.style.display = "none";
    }

    if (closeBtn) {
      bindTap(closeBtn, closeModal);
    }

    if (modal && typeof modal.addEventListener === "function") {
      modal.addEventListener("click", function (ev) {
        if (ev.target === modal) {
          if (ev.cancelable) ev.preventDefault();
          modal.style.display = "none";
        }
      });
    }

    let followBusy = false;
    function requestUnlock(onSuccess) {
      if (guideUnlocked) {
        if (typeof onSuccess === "function") onSuccess();
        return;
      }

      if (followBusy) return;
      followBusy = true;

      const mt = window.xhs && window.xhs.miniTool;
      let handled = false;

      function grant() {
        if (handled) return;
        handled = true;
        followBusy = false;
        guideUnlocked = true;
        try {
          localStorage.setItem("tmnt3_guide_unlocked", "true");
        } catch (_) {}
        updateGuideUI();
        toast("已成功解锁进阶走法，可自由勾选");
        if (typeof onSuccess === "function") onSuccess();
      }

      function deny() {
        if (handled) return;
        handled = true;
        followBusy = false;
        toast("欢迎点击右上角「···」关注 Alex 游戏百宝箱");
      }

      grant();
    }

    if (followBtn) {
      bindTap(followBtn, function (ev) {
        if (guideUnlocked) {
          toast("已关注作者，进阶走法已处于就绪状态");
          return;
        }
        requestUnlock();
      });
    }

    if (livesRow) {
      bindTap(livesRow, function (ev) {
        if (!guideUnlocked) {
          requestUnlock(function () {
            applyGuideOption("lives", true);
            updateGuideUI();
            toast("增援储备已开启");
          });
          return;
        }
        const next = !guideOptions.lives;
        applyGuideOption("lives", next);
        updateGuideUI();
        toast(next ? "增援储备已开启" : "增援储备已取消");
      });
    }

    if (invRow) {
      bindTap(invRow, function (ev) {
        if (!guideUnlocked) {
          requestUnlock(function () {
            applyGuideOption("invincible", true);
            updateGuideUI();
            toast("龟壳防护已开启");
          });
          return;
        }
        const next = !guideOptions.invincible;
        applyGuideOption("invincible", next);
        updateGuideUI();
        toast(next ? "龟壳防护已开启" : "龟壳防护已取消");
      });
    }

    if (resetBtn) {
      bindTap(resetBtn, function (ev) {
        applyGuideOption("lives", false);
        applyGuideOption("invincible", false);
        updateGuideUI();
        toast("已全部回到原版走法");
      });
    }

    updateGuideUI();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", bindGuideModal);
    } else {
      bindGuideModal();
    }
  }
}();
