// 热血格斗双虎版 (Nekketsu Kakutou Densetsu) FC/NES 核心适配器 (v2.1 拟物掌机)
(function() {
  "use strict";

  var NES_W = 256;
  var NES_H = 240;
  var OUT_W = 512;
  var OUT_H = 480;
  var FPS = 60;
  var FRAME_MS = 1000 / FPS;

  var offscreenCanvas = null;
  var offscreenCtx = null;
  var imgData = null;
  var pixelBuf = null;
  var rawRgbBuf = new Uint32Array(NES_W * NES_H);

  function ensureCanvas() {
    if (offscreenCanvas) return;
    if (typeof document !== "undefined" && document.createElement) {
      offscreenCanvas = document.createElement("canvas");
      offscreenCanvas.width = OUT_W;
      offscreenCanvas.height = OUT_H;
      offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false });
      if (offscreenCtx && offscreenCtx.createImageData) {
        imgData = offscreenCtx.createImageData(OUT_W, OUT_H);
        pixelBuf = new Uint32Array(imgData.data.buffer);
      }
    }
  }
  ensureCanvas();

  var nes = null;
  var isBooted = false;
  var isMute = false;
  var speedMultiplier = 1;
  var rawBinRom = "";

  var holdBuffer = {
    start: 0,
    select: 0,
    a: 0,
    b: 0,
    y: 0
  };

  var rawButtons = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,
    b: false,
    x: false,
    y: false,
    l: false,
    r: false,
    select: false,
    start: false
  };
  var rawButtonsP2 = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, x: false, y: false,
    select: false, start: false
  };
  var holdBufferP2 = { select: 0, start: 0, a: 0, b: 0, y: 0 };

  // 状态机驱动的一键二段连招系统（实时监控 0x049E 动作帧与 0x0473 垂直速度）
  // X: 0.15s 凌空飞踢 (0xEA) -> 落地 0xcd 瞬间零误差接旋转滚球 (0xD4)，按住 X 落地连滚
  // R: 0.15s 升空重拳 (0xE9) -> 落地 0xcd 瞬间零误差接落地旋风腿 (0xD3)
  // L: 空中龙神拳 (0xD6，未觉醒 Bit2 时自动出落地旋风腿 0xD3)
  var pendingSkill = null;
  var lastFacingDir = 7; // NES_BTN.right
  var skill = {
    kind: null,    // "kickRoll" (X), "punchSpin" (R), "airDragon" (L), "landSpinKick" (L fallback)
    srcBtn: null,
    phase: "idle", // "idle" | "waitReady" | "jump" | "airWaitB" | "fireAirB" | "airWaitA" | "fireAirA" | "airWaitFallA" | "waitLandA" | "waitLandB" | "fireLandA" | "fireLandB" | "cooldown"
    t: 0,
    dir: 7
  };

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

  // 安全可逆「通关攻略」（默认全部关闭，可随时关回原版；绝不改 0x0409 防花屏、绝不改 0x04D6 防方向异常）
  var cheats = {
    allskills: false,
    onekey: false,
    vitality: false,
    power: false
  };

  // 备份原始技能位 (0x0605) 与四维属性，确保关闭攻略时精确可逆还原
  var backupSkills = null;
  var backupStats = null;

  function isInBattle() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return false;
    var mem = nes.cpu.mem;
    return mem[0x04C2] > 0 && mem[0x05EB] >= 60;
  }

  function resolveFacingDir() {
    if (rawButtons.left && !rawButtons.right) return NES_BTN.left;
    if (rawButtons.right && !rawButtons.left) return NES_BTN.right;
    return lastFacingDir;
  }

  function isGroundReady(act) {
    return act === 0x80 || act === 0x81 || act === 0x83 || act === 0x84 || act === 0x9e;
  }

  function isAirAct(act) {
    return act === 0x85 || act === 0x86;
  }

  // 严禁包含 0x4d！落地顺序为 0x4d (前摇4帧) -> 0xcd (有效触发帧)，提前在 0x4d 按下会丢失上升沿导致哑火
  function isLandReady(act) {
    return act === 0xcd;
  }

  function isAirOrLanding(act) {
    var base = act & 0x7f;
    return base === 0x05 || base === 0x06 || base === 0x4d || base === 0x69 || base === 0x6a || base === 0x56 || base === 0x57;
  }

  function restoreSkills() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    if (backupSkills !== null && isInBattle()) {
      nes.cpu.mem[0x0605] = backupSkills;
    }
    backupSkills = null;
  }

  function restorePowerStats() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    var mem = nes.cpu.mem;
    if (backupStats && isInBattle()) {
      mem[0x04C6] = backupStats[0];
      mem[0x04CA] = backupStats[1];
      mem[0x04CE] = backupStats[2];
      mem[0x04D2] = backupStats[3];
    }
    backupStats = null;
  }

  function applyCheats() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    var mem = nes.cpu.mem;

    // 仅在对局激活态下安全介入，严禁在标题/选人菜单阶段改写，避免污染控制器状态
    if (!isInBattle()) return;

    // 1. 全套招牌招式 / 一键二段连招：开启 1P 全部 8 项原版招牌招式位 (0x0605 = 0xFF)
    //    Bit7=高速拳 Bit6=高速腿 Bit5=落地旋风腿 Bit4=旋转滚球 Bit3=强化摔 Bit2=空中龙神拳 Bit1=空中龙神脚 Bit0=地面重击
    var needAllSkills = cheats.allskills || cheats.onekey;
    if (needAllSkills) {
      if (backupSkills === null) backupSkills = mem[0x0605];
      if (mem[0x0605] !== 0xFF) mem[0x0605] = 0xFF;
    } else if (backupSkills !== null) {
      restoreSkills();
    }

    // 2. 满格体力保持：维持 1P 体力饱满 (0x04C2 / 0x05EB)
    if (cheats.vitality) {
      var baseMax = mem[0x05EB];
      if (baseMax >= 60 && baseMax <= 255 && mem[0x04C2] < baseMax) {
        mem[0x04C2] = baseMax;
      }
    }

    // 3. 双虎强化体格：提升 1P 防/拳/踢/投至官方双虎高阶水准（严禁改 0x04D6 防方向异常、严禁改 0x0409 防花屏）
    if (cheats.power) {
      if (!backupStats) {
        backupStats = [mem[0x04C6], mem[0x04CA], mem[0x04CE], mem[0x04D2]];
      }
      if (mem[0x04C6] < 95) mem[0x04C6] = 95;
      if (mem[0x04CA] < 99) mem[0x04CA] = 99;
      if (mem[0x04CE] < 99) mem[0x04CE] = 99;
      if (mem[0x04D2] < 94) mem[0x04D2] = 94;
    } else if (backupStats) {
      restorePowerStats();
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
  var recDestNode = null;
  var audioPrimes = 0;

  function clearAudioRing() {
    sampleBufL.fill(0);
    sampleBufR.fill(0);
    audioWritePtr = 0;
    audioReadPtr = 0;
  }

  function handleAudioSample(left, right) {
    if (isMute) return;
    var nextW = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
    if (nextW === Math.floor(audioReadPtr)) return;
    sampleBufL[audioWritePtr] = left;
    sampleBufR[audioWritePtr] = right;
    audioWritePtr = nextW;
  }

  function audioAvailable() {
    return (audioWritePtr - Math.floor(audioReadPtr) + AUDIO_BUF_SIZE) & (AUDIO_BUF_SIZE - 1);
  }

  function onAudioProcess(e) {
    var outL = e.outputBuffer.getChannelData(0);
    var outR = e.outputBuffer.getChannelData(1);
    var count = outL.length;
    if (isMute || !isBooted) {
      outL.fill(0);
      outR.fill(0);
      return;
    }
    var rate = audioCtx && audioCtx.sampleRate ? audioCtx.sampleRate : 44100;
    var ratio = 44100 / rate;
    for (var i = 0; i < count; i++) {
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

  function initAudioContext() {
    if (audioCtx) return;
    var AC = typeof window !== "undefined" ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!AC) return;
    try {
      try { audioCtx = new AC({ sampleRate: 44100 }); } catch (_) { audioCtx = new AC(); }
      if (audioCtx.createScriptProcessor) audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
      else if (audioCtx.createJavaScriptNode) audioScriptNode = audioCtx.createJavaScriptNode(2048, 0, 2);
      if (audioCtx.createGain) {
        audioMasterGain = audioCtx.createGain();
        audioMasterGain.gain.value = isMute ? 0 : 1;
      }
      if (audioScriptNode) {
        audioScriptNode.onaudioprocess = onAudioProcess;
        if (audioMasterGain) {
          audioScriptNode.connect(audioMasterGain);
          audioMasterGain.connect(audioCtx.destination);
        } else {
          audioScriptNode.connect(audioCtx.destination);
        }
      }
    } catch (_) {}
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
        if (typeof window.xhs.miniTool.enableAudio === "function") window.xhs.miniTool.enableAudio();
      } catch (_) {}
    }
    initAudioContext();
    if (audioMasterGain) audioMasterGain.gain.value = isMute ? 0 : 1;
    if (audioCtx && (audioCtx.state === "suspended" || audioCtx.state === "interrupted")) {
      audioCtx.resume().catch(function() {});
    }
    if (audioCtx && audioPrimes < 5) {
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
    ["touchstart", "touchend", "click", "keydown", "mousedown"].forEach(function(evt) {
      document.addEventListener(evt, function() {
        if (!isMute) activateAudio();
      }, { capture: true, passive: true });
    });
  }

  function renderVideoFrame(frameBuffer) {
    if (!pixelBuf || !offscreenCtx || !imgData) return;
    // 先写入 256x240 原生像素，再用 Scale2x (EPX) 实时高清化为 512x480 锐利人物画面
    var sp = rawRgbBuf;
    for (var i = 0; i < 61440; i++) {
      sp[i] = 0xFF000000 | frameBuffer[i];
    }
    var dp = pixelBuf;
    for (var y = 0; y < NES_H; y++) {
      var row = y * NES_W;
      var up = (y > 0 ? y - 1 : y) * NES_W;
      var dn = (y < NES_H - 1 ? y + 1 : y) * NES_W;
      var d0 = (y << 1) * OUT_W;
      var d1 = d0 + OUT_W;
      for (var x = 0; x < NES_W; x++) {
        var P = sp[row + x];
        var A = sp[up + x];
        var D = sp[dn + x];
        var C = sp[row + (x > 0 ? x - 1 : x)];
        var B = sp[row + (x < NES_W - 1 ? x + 1 : x)];
        var dx = x << 1;
        if (C !== B && A !== D) {
          dp[d0 + dx] = (C === A) ? C : P;
          dp[d0 + dx + 1] = (A === B) ? B : P;
          dp[d1 + dx] = (D === C) ? C : P;
          dp[d1 + dx + 1] = (B === D) ? D : P;
        } else {
          dp[d0 + dx] = P;
          dp[d0 + dx + 1] = P;
          dp[d1 + dx] = P;
          dp[d1 + dx + 1] = P;
        }
      }
    }
    offscreenCtx.putImageData(imgData, 0, 0);
  }

  function toBinaryString(data) {
    if (!data) return "";
    if (typeof data === "string") {
      try {
        var decoded = atob(data);
        if (decoded.indexOf("NES") === 0) return decoded;
      } catch (_) {}
      return data;
    }
    var u8 = null;
    if (data instanceof Uint8Array) u8 = data;
    else if (data && data.buffer instanceof ArrayBuffer) u8 = new Uint8Array(data.buffer);
    else if (data instanceof ArrayBuffer) u8 = new Uint8Array(data);
    if (u8) {
      var str = "";
      var CHUNK = 0x8000;
      for (var i = 0; i < u8.length; i += CHUNK) {
        str += String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK));
      }
      return str;
    }
    return "";
  }

  function warmupTitle() {
    // 第 160 帧跳过版权声明页、第 240 帧跳过草地等待动画，第 280 帧直出 10 色全彩招牌大标题
    for (var f = 1; f <= 280; f++) {
      if (f === 160 || f === 240) nes.buttonDown(1, NES_BTN.start);
      if (f === 168 || f === 248) nes.buttonUp(1, NES_BTN.start);
      nes.frame();
    }
    nes.buttonUp(1, NES_BTN.start);
    clearAudioRing();
  }

  function resetInputState() {
    for (var k in rawButtons) rawButtons[k] = false;
    for (var h in holdBuffer) holdBuffer[h] = 0;
    pendingSkill = null;
    lastFacingDir = NES_BTN.right;
    skill.kind = null;
    skill.srcBtn = null;
    skill.phase = "idle";
    skill.t = 0;
  }

  function resolveSkillKindForBtn(srcBtn) {
    if (srcBtn === "x") return "kickRoll";
    if (srcBtn === "r") return "punchSpin";
    if (srcBtn === "l") {
      var hasAirDragon = !!(nes && nes.cpu && nes.cpu.mem && ((nes.cpu.mem[0x0605] & 0x04) !== 0));
      return (cheats.allskills || cheats.onekey || hasAirDragon) ? "airDragon" : "landSpinKick";
    }
    return "kickRoll";
  }

  function beginSkill(kind, act, srcBtn) {
    skill.kind = kind;
    skill.srcBtn = srcBtn || null;
    skill.dir = resolveFacingDir();
    skill.t = 0;
    if (isLandReady(act)) {
      // 恰好处于落地有效帧 0xcd：零延迟直出旋转滚球 (0xD4) 或落地旋风腿 (0xD3)
      skill.phase = (kind === "kickRoll") ? "fireLandA" : "fireLandB";
    } else if (act === 0x4d) {
      // 落地前摇 0x4d：保持松开等待下一帧进入 0xcd，拿到完整上升沿零失误出招
      skill.phase = (kind === "kickRoll") ? "waitLandA" : "waitLandB";
    } else if (isAirAct(act)) {
      // 已在空中 (0x85 / 0x86)：X 立即凌空飞踢再接滚球，R 立即升空重拳再接旋风腿，L 下坠出龙神拳
      if (kind === "kickRoll") skill.phase = "fireAirB";
      else if (kind === "punchSpin") skill.phase = "fireAirA";
      else if (kind === "airDragon") skill.phase = "airWaitFallA";
      else skill.phase = "waitLandB";
    } else if (!isGroundReady(act)) {
      // 正在出拳/踢腿/硬直收招中，等回到可操控态自动衔接，绝不吞键
      skill.phase = "waitReady";
    } else {
      skill.phase = "jump";
    }
  }

  function stepOneGameFrame() {
    if (!nes) return;

    if (rawButtons.left && !rawButtons.right) lastFacingDir = NES_BTN.left;
    else if (rawButtons.right && !rawButtons.left) lastFacingDir = NES_BTN.right;

    // 提前刷新攻略位，确保本帧判断 0x0605 技能掩码时已是最新状态
    applyCheats();

    var inBattle = isInBattle();
    var mLeft = false;
    var mRight = false;
    var mA = false;
    var mB = false;

    if (!inBattle) {
      pendingSkill = null;
      skill.kind = null;
      skill.srcBtn = null;
      skill.phase = "idle";
      skill.t = 0;
    } else {
      var act = nes.cpu.mem[0x049E];
      var vy = nes.cpu.mem[0x0473];
      var req = pendingSkill;
      if (!req) {
        if (rawButtons.x) req = { srcBtn: "x" };
        else if (rawButtons.r) req = { srcBtn: "r" };
        else if (rawButtons.l) req = { srcBtn: "l" };
      }
      pendingSkill = null;

      if (req) {
        var reqKind = resolveSkillKindForBtn(req.srcBtn);
        if (skill.phase === "idle") {
          beginSkill(reqKind, act, req.srcBtn);
        } else if (reqKind !== skill.kind && (skill.phase === "waitReady" || skill.phase === "jump")) {
          skill.kind = reqKind;
          skill.srcBtn = req.srcBtn;
        }
      }

      if (skill.phase !== "idle") {
        var useLeft = (skill.dir === NES_BTN.left);
        var setMacroDir = function() {
          if (useLeft) mLeft = true;
          else mRight = true;
        };

        if (skill.phase === "waitReady") {
          skill.t++;
          skill.dir = resolveFacingDir();
          if (isLandReady(act)) {
            skill.phase = (skill.kind === "kickRoll") ? "fireLandA" : "fireLandB";
            skill.t = 0;
          } else if (act === 0x4d) {
            skill.phase = (skill.kind === "kickRoll") ? "waitLandA" : "waitLandB";
            skill.t = 0;
          } else if (isAirAct(act)) {
            if (skill.kind === "kickRoll") skill.phase = "fireAirB";
            else if (skill.kind === "punchSpin") skill.phase = "fireAirA";
            else if (skill.kind === "airDragon") skill.phase = "airWaitFallA";
            else skill.phase = "waitLandB";
            skill.t = 0;
          } else if (isGroundReady(act)) {
            skill.phase = "jump";
            skill.t = 0;
          } else if (skill.t >= 28) {
            skill.phase = "idle";
            skill.kind = null;
            skill.srcBtn = null;
            skill.t = 0;
          }
        } else if (skill.phase === "jump") {
          // 起跳同时给足方向，保证面朝左/右起跳完全一致
          setMacroDir();
          mA = true;
          mB = true;
          skill.t++;
          if (isAirAct(act) || skill.t >= 6) {
            if (skill.kind === "kickRoll") skill.phase = "airWaitB";
            else if (skill.kind === "punchSpin") skill.phase = "airWaitA";
            else if (skill.kind === "airDragon") skill.phase = "airWaitFallA";
            else skill.phase = "waitLandB";
            skill.t = 0;
          }
        } else if (skill.phase === "airWaitB") {
          // 凌空飞踢 (0xEA)：起跳入空 5 帧后按 B，0.15 秒极速凌空冲刺
          setMacroDir();
          skill.t++;
          if (isLandReady(act)) {
            skill.phase = "fireLandA";
            skill.t = 0;
          } else if (act === 0x4d) {
            skill.phase = "waitLandA";
            skill.t = 0;
          } else if ((isAirAct(act) && skill.t >= 5) || skill.t >= 9) {
            skill.phase = "fireAirB";
            skill.t = 0;
          }
        } else if (skill.phase === "fireAirB") {
          setMacroDir();
          mB = true;
          skill.t++;
          if (skill.t >= 6) {
            // 凌空飞踢发出后自动松开按键，监听落地 0xcd 无缝接旋转滚球 (0xD4)
            skill.phase = "waitLandA";
            skill.t = 0;
          }
        } else if (skill.phase === "airWaitA") {
          // 升空重拳 (0xE9)：起跳入空 5 帧后按 A，0.15 秒凌空重拳
          setMacroDir();
          skill.t++;
          if (isLandReady(act)) {
            skill.phase = "fireLandB";
            skill.t = 0;
          } else if (act === 0x4d) {
            skill.phase = "waitLandB";
            skill.t = 0;
          } else if ((isAirAct(act) && skill.t >= 5) || skill.t >= 9) {
            skill.phase = "fireAirA";
            skill.t = 0;
          }
        } else if (skill.phase === "fireAirA") {
          setMacroDir();
          mA = true;
          skill.t++;
          if (skill.t >= 6) {
            // 升空重拳发出后自动松开按键，监听落地 0xcd 无缝接落地旋风腿 (0xD3)
            skill.phase = "waitLandB";
            skill.t = 0;
          }
        } else if (skill.phase === "airWaitFallA") {
          // 空中龙神拳 (0xD6)：监控 0x0473 垂直速度转负 (vy >= 0x80) 瞬间精准按 A
          setMacroDir();
          skill.t++;
          if (isLandReady(act)) {
            skill.phase = "fireLandA";
            skill.t = 0;
          } else if ((isAirAct(act) && vy >= 0x80) || skill.t >= 22) {
            skill.phase = "fireLandA";
            skill.t = 0;
          }
        } else if (skill.phase === "waitLandA") {
          // 旋转滚球 (0xD4)：在空中及 0x4d 落地前摇全程保持松开 A/B，到达 0xcd 瞬间零误差出滚球
          skill.t++;
          if (rawButtons.left && !rawButtons.right) skill.dir = NES_BTN.left;
          else if (rawButtons.right && !rawButtons.left) skill.dir = NES_BTN.right;
          if (isLandReady(act)) {
            skill.phase = "fireLandA";
            skill.t = 0;
          } else if (skill.t >= 55 || (skill.t >= 6 && !isAirOrLanding(act))) {
            // 若中途被敌人击中或提前回到站立态，立刻归还控制权，绝不卡手
            skill.phase = "idle";
            skill.kind = null;
            skill.srcBtn = null;
            skill.t = 0;
          }
        } else if (skill.phase === "waitLandB") {
          // 落地旋风腿 (0xD3)：在空中及 0x4d 落地前摇全程保持松开 A/B，到达 0xcd 瞬间零误差出旋风腿
          skill.t++;
          if (rawButtons.left && !rawButtons.right) skill.dir = NES_BTN.left;
          else if (rawButtons.right && !rawButtons.left) skill.dir = NES_BTN.right;
          if (isLandReady(act)) {
            skill.phase = "fireLandB";
            skill.t = 0;
          } else if (skill.t >= 55 || (skill.t >= 6 && !isAirOrLanding(act))) {
            skill.phase = "idle";
            skill.kind = null;
            skill.srcBtn = null;
            skill.t = 0;
          }
        } else if (skill.phase === "fireLandA") {
          setMacroDir();
          mA = true;
          skill.t++;
          if (skill.t >= 6) {
            skill.phase = "cooldown";
            skill.t = 0;
          }
        } else if (skill.phase === "fireLandB") {
          setMacroDir();
          mB = true;
          skill.t++;
          if (skill.t >= 6) {
            skill.phase = "cooldown";
            skill.t = 0;
          }
        } else if (skill.phase === "cooldown") {
          skill.t++;
          if (!skill.srcBtn || !rawButtons[skill.srcBtn]) {
            skill.phase = "idle";
            skill.kind = null;
            skill.srcBtn = null;
            skill.t = 0;
          } else if (skill.kind === "kickRoll" && isLandReady(act) && skill.t >= 4) {
            // 按住 X 落地无缝连滚！
            skill.dir = resolveFacingDir();
            skill.phase = "fireLandA";
            skill.t = 0;
          } else if (skill.kind === "punchSpin" && isLandReady(act) && skill.t >= 4) {
            // 按住 R 落地连续旋风腿！
            skill.dir = resolveFacingDir();
            skill.phase = "fireLandB";
            skill.t = 0;
          } else if (skill.t >= 14 && (isGroundReady(act) || skill.t >= 34)) {
            beginSkill(resolveSkillKindForBtn(skill.srcBtn), act, skill.srcBtn);
          }
        }
      }
    }

    // 合并真实按键与防漏缓冲
    var menuXAsA = !inBattle && rawButtons.x;
    var menuRAsB = !inBattle && rawButtons.r;
    var menuLAsSelect = !inBattle && rawButtons.l;

    var jumpDown = rawButtons.b || holdBuffer.b > 0;
    var punchDown = rawButtons.a || holdBuffer.a > 0 || menuXAsA;
    var kickDown = rawButtons.y || holdBuffer.y > 0 || menuRAsB;
    var startDown = rawButtons.start || holdBuffer.start > 0;
    var selectDown = rawButtons.select || holdBuffer.select > 0 || menuLAsSelect;

    if (holdBuffer.start > 0) holdBuffer.start--;
    if (holdBuffer.select > 0) holdBuffer.select--;
    if (holdBuffer.a > 0) holdBuffer.a--;
    if (holdBuffer.b > 0) holdBuffer.b--;
    if (holdBuffer.y > 0) holdBuffer.y--;

    var macroActive = (skill.phase !== "idle" && skill.phase !== "cooldown" && skill.phase !== "waitReady");
    var macroHoldsAir = (skill.phase === "waitLandA" || skill.phase === "waitLandB");
    var nesUp = macroActive ? false : rawButtons.up;
    var nesDown = macroActive ? false : rawButtons.down;
    var nesLeft = (macroActive && !macroHoldsAir) ? mLeft : rawButtons.left;
    var nesRight = (macroActive && !macroHoldsAir) ? mRight : rawButtons.right;
    var nesA = macroActive ? mA : (punchDown || jumpDown);
    var nesB = macroActive ? mB : (kickDown || jumpDown);

    var setCtrl = function(idx, down) {
      if (down) nes.buttonDown(1, idx);
      else nes.buttonUp(1, idx);
    };

    setCtrl(NES_BTN.up, nesUp);
    setCtrl(NES_BTN.down, nesDown);
    setCtrl(NES_BTN.left, nesLeft);
    setCtrl(NES_BTN.right, nesRight);
    setCtrl(NES_BTN.a, nesA);
    setCtrl(NES_BTN.b, nesB);
    setCtrl(NES_BTN.start, startDown);
    setCtrl(NES_BTN.select, selectDown);

    var setCtrl2 = function(idx, down) {
      if (down) nes.buttonDown(2, idx);
      else nes.buttonUp(2, idx);
    };
    var p2Punch = rawButtonsP2.a || holdBufferP2.a > 0;
    var p2Kick = rawButtonsP2.y || holdBufferP2.y > 0;
    var p2Jump = rawButtonsP2.b || holdBufferP2.b > 0 || rawButtonsP2.x;
    var p2Start = rawButtonsP2.start || holdBufferP2.start > 0;
    var p2Select = rawButtonsP2.select || holdBufferP2.select > 0;
    if (holdBufferP2.a > 0) holdBufferP2.a--;
    if (holdBufferP2.y > 0) holdBufferP2.y--;
    if (holdBufferP2.b > 0) holdBufferP2.b--;
    if (holdBufferP2.start > 0) holdBufferP2.start--;
    if (holdBufferP2.select > 0) holdBufferP2.select--;
    setCtrl2(NES_BTN.up, rawButtonsP2.up);
    setCtrl2(NES_BTN.down, rawButtonsP2.down);
    setCtrl2(NES_BTN.left, rawButtonsP2.left);
    setCtrl2(NES_BTN.right, rawButtonsP2.right);
    setCtrl2(NES_BTN.a, p2Punch || p2Jump);
    setCtrl2(NES_BTN.b, p2Kick || p2Jump);
    setCtrl2(NES_BTN.start, p2Start);
    setCtrl2(NES_BTN.select, p2Select);

    applyCheats();
    nes.frame();
  }

  var lastTime = 0;
  var accumulator = 0;

  var padConfig = {
    name: "热血格斗双虎版",
    layout: "diamond",
    stick: false,
    layoutConfig: {
      screenInset: 22,
      bezelInset: 10,
      bezelAbove: 72,
      band: 48,
      topPad: 14
    },
    actions: [
      { id: "btn-b", key: "B", label: "跳跃", role: "跳跃" },
      { id: "btn-a", key: "A", label: "出拳", role: "出拳" },
      { id: "btn-y", key: "Y", label: "踢腿", role: "踢腿" },
      { id: "btn-x", key: "X", label: "绝招", role: "绝招" }
    ],
    capsules: [
      { id: "btn-select", label: "选择" },
      { id: "btn-start", label: "开始" }
    ],
    shoulders: [
      { id: "btn-l", key: "L", label: "龙神" },
      { id: "btn-r", key: "R", label: "旋风" }
    ]
  };

  var coreInstance = {
    id: "nekketsu-kakutou-plus-nes",
    name: "热血格斗双虎版",
    pad: padConfig,

    video: function() { return { w: OUT_W, h: OUT_H }; },
    source: function() { ensureCanvas(); return offscreenCanvas; },
    _getNes: function() { return nes; },

    boot: function(romInput, host) {
      if (isBooted && nes) {
        if (host && typeof host.onReady === "function") host.onReady();
        return;
      }
      var src = romInput || (typeof window !== "undefined" ? (window.ROM_BUFFER || window.ROM_DATA || window.ROM_BASE64) : null);
      rawBinRom = toBinaryString(src);
      if (!rawBinRom || rawBinRom.length < 1000) {
        console.error("[NES CORE] ROM 数据缺失或无效");
        return;
      }
      var NESClass = (typeof window !== "undefined" && window.NES_MODULE && window.NES_MODULE.default)
        ? window.NES_MODULE.default
        : ((typeof NES_MODULE !== "undefined" && NES_MODULE.default) ? NES_MODULE.default : null);
      if (!NESClass) return;

      ensureCanvas();
      initAudioContext();
      nes = new NESClass({
        onFrame: renderVideoFrame,
        onAudioSample: handleAudioSample,
        sampleRate: audioCtx ? audioCtx.sampleRate : 44100
      });
      nes.loadROM(rawBinRom);
      resetInputState();
      backupSkills = null;
      backupStats = null;
      warmupTitle();
      isBooted = true;
      lastTime = 0;
      accumulator = 0;
      if (host && typeof host.onReady === "function") host.onReady();
    },

    reset: function() {
      if (!rawBinRom || !nes) return;
      nes.loadROM(rawBinRom);
      resetInputState();
      backupSkills = null;
      backupStats = null;
      warmupTitle();
      lastTime = 0;
      accumulator = 0;
      activateAudio();
    },

    tick: function() {
      if (!isBooted || !nes) return;
      var now = typeof performance !== "undefined" ? performance.now() : Date.now();
      if (!lastTime) lastTime = now;
      var dt = Math.min(Math.max(0, now - lastTime), 250) * speedMultiplier;
      lastTime = now;
      accumulator += dt;

      var maxSteps = 4 * speedMultiplier;
      var steps = 0;
      while (accumulator >= FRAME_MS && steps < maxSteps) {
        stepOneGameFrame();
        accumulator -= FRAME_MS;
        steps++;
      }
    },

    // 单步调试/压测接口（直接驱动 1 帧含宏与攻略逻辑）
    stepFrame: function() {
      if (!isBooted || !nes) return;
      stepOneGameFrame();
    },

    setButton: function(btnId, pressed, player) {
      var isP2 = (player === 2 || String(btnId || "").startsWith("p2_"));
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "").replace(/^p[12]_/, "");
      var isDown = !!pressed;
      if (isDown && !isMute) activateAudio();
      if (isP2) {
        if (rawButtonsP2.hasOwnProperty(norm)) rawButtonsP2[norm] = isDown;
        if (isDown && holdBufferP2.hasOwnProperty(norm)) holdBufferP2[norm] = (norm === "start" || norm === "select") ? 8 : 5;
        return;
      }

      if (rawButtons.hasOwnProperty(norm)) {
        rawButtons[norm] = isDown;
      }

      if (isDown) {
        if (norm === "left") lastFacingDir = NES_BTN.left;
        else if (norm === "right") lastFacingDir = NES_BTN.right;

        if (norm === "start") holdBuffer.start = 8;
        else if (norm === "select") holdBuffer.select = 8;
        else if (norm === "b") holdBuffer.b = 6;
        else if (norm === "a") holdBuffer.a = 4;
        else if (norm === "y") holdBuffer.y = 4;
        else if (norm === "x") pendingSkill = { srcBtn: "x" };
        else if (norm === "l") pendingSkill = { srcBtn: "l" };
        else if (norm === "r") pendingSkill = { srcBtn: "r" };
      }
    },

    buttonDown: function(n) { coreInstance.setButton(n, true); },
    buttonUp: function(n) { coreInstance.setButton(n, false); },
    setSpeed: function(m) { speedMultiplier = Math.max(1, Math.min(Number(m) || 1, 3)); },
    setSpeedMultiplier: function(m) { coreInstance.setSpeed(m); },

    isMuted: function() { return isMute; },
    isMute: function() { return isMute; },
    setMute: function(mute) {
      isMute = !!mute;
      if (audioMasterGain) audioMasterGain.gain.value = isMute ? 0 : 1;
      if (isMute) clearAudioRing();
      else activateAudio();
      return isMute;
    },
    setMuted: function(mute) { return coreInstance.setMute(mute); },
    toggleMute: function() { return coreInstance.setMute(!isMute); },

    getCheats: function() {
      return [
        { id: "allskills", name: "全套招牌招式", desc: "解锁全部8种原版招牌招式，单按A出高速连拳、Y出高速连踢，关闭还原", active: !!cheats.allskills },
        { id: "onekey",    name: "一键二段连招", desc: "X键飞踢接旋转滚球(按住连滚)、R键升空重拳接旋风腿、L键空中俯冲拳，全角色通用", active: !!cheats.onekey },
        { id: "vitality",  name: "满格体力保持", desc: "对局中保持饱满体力状态，可随时关回原版难度", active: !!cheats.vitality },
        { id: "power",     name: "双虎强化体格", desc: "提升防拳踢投至双虎高阶水准，不影响方向手感，关闭精确还原", active: !!cheats.power }
      ];
    },

    setCheat: function(id, enabled) {
      if (!(id in cheats)) return;
      var on = !!enabled;
      cheats[id] = on;
      if ((id === "allskills" || id === "onekey") && !cheats.allskills && !cheats.onekey) {
        restoreSkills();
      }
      if (id === "power" && !on) restorePowerStats();
      if (on) applyCheats();
    },

    exportState: function() {
      if (!nes) return null;
      try {
        var jsonStr = JSON.stringify(nes.toJSON());
        if (typeof window !== "undefined" && window.LZString && window.LZString.compressToBase64) {
          return window.LZString.compressToBase64(jsonStr);
        }
        return jsonStr;
      } catch (e) { return null; }
    },

    importState: function(raw) {
      if (!nes || !raw) return false;
      try {
        var jsonStr = raw;
        if (typeof window !== "undefined" && window.LZString) {
          if (jsonStr.charAt(0) !== "{") {
            var dec = window.LZString.decompressFromBase64
              ? window.LZString.decompressFromBase64(raw)
              : null;
            if ((!dec || dec.charAt(0) !== "{") && window.LZString.decompressFromUTF16) {
              dec = window.LZString.decompressFromUTF16(raw);
            }
            if (dec) jsonStr = dec;
          }
        }
        nes.fromJSON(JSON.parse(jsonStr));
        resetInputState();
        for (var bi = 0; bi < 8; bi++) nes.buttonUp(1, bi);
        backupSkills = null;
        backupStats = null;
        clearAudioRing();
        activateAudio();
        return true;
      } catch (e) { return false; }
    },

    saveState: function() { return coreInstance.exportState(); },
    loadState: function(raw) { return coreInstance.importState(raw); },

    connectRecordingAudio: function() {
      if (!isMute) activateAudio();
      if (!audioCtx) initAudioContext();
      if (!audioCtx) return null;
      try {
        if (!recDestNode && typeof audioCtx.createMediaStreamDestination === "function") {
          recDestNode = audioCtx.createMediaStreamDestination();
          if (audioScriptNode) audioScriptNode.connect(recDestNode);
        }
        if (recDestNode && recDestNode.stream) {
          var tracks = recDestNode.stream.getAudioTracks();
          if (tracks && tracks.length > 0 && tracks[0].readyState === "live") {
            return tracks[0];
          }
          if (typeof audioCtx.createMediaStreamDestination === "function") {
            recDestNode = audioCtx.createMediaStreamDestination();
            if (audioScriptNode) audioScriptNode.connect(recDestNode);
            tracks = recDestNode.stream.getAudioTracks();
            if (tracks && tracks.length > 0) return tracks[0];
          }
        }
      } catch (_) {}
      return null;
    },

    getAudioNode: function() { return coreInstance.connectRecordingAudio(); },
    activateAudio: activateAudio,
    resumeAudio: activateAudio,
    audioDiag: function() {
      return {
        audioCtxState: audioCtx ? audioCtx.state : "none",
        sampleRate: audioCtx ? audioCtx.sampleRate : 0,
        isMute: isMute,
        audioPrimes: audioPrimes,
        available: audioAvailable()
      };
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
