// 超级玛丽跨界版 (Super Mario Crossover) 核心适配器 (GGEMU_CORE for JSNES)
// 遵循 AGENTS.md 规范：新一代拟物掌机外壳 + 32768 环形缓冲区音频 + 59s 立体声录屏分流 + 纯内存复位 + 四重静音锁
(function() {
  "use strict";

  var NES_W = 256;
  var NES_H = 240;
  var FPS = 60;
  var FRAME_MS = 1000 / FPS;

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
  var isPaused = false;
  var isMute = false;
  var speedMultiplier = 1;
  var turboPhase = 0;
  var rawBinRom = "";

  var holdBuffer = { start: 0, select: 0, left: 0, right: 0 };
  var rawButtons = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, x: false, y: false, l: false, r: false, select: false, start: false
  };

  var prevAir = 0;
  var shownSwitchHint = false;
  var cheats = {
    contraLeap: false,
    starArmor: false
  };

  // 全 14 位可选角色表：L / R 肩键支持游戏中途无缝循环切换
  var CHARACTERS = [
    { id: 0,  lance: 0, zh: "马里奥",      en: "MARIO",   tip: "按住射击键加速可大跳",     pal: [0x16, 0x27, 0x18] },
    { id: 8,  lance: 0, zh: "路易吉",      en: "LUIGI",   tip: "全游戏最远跳跃9.5格",     pal: [0x1a, 0x27, 0x17] },
    { id: 3,  lance: 0, zh: "魂斗罗 比尔", en: "BILL",    tip: "八向散弹扫射",             pal: [0x12, 0x36, 0x0f] },
    { id: 3,  lance: 1, zh: "魂斗罗 兰斯", en: "LANCE",   tip: "八向散弹扫射",             pal: [0x1c, 0x36, 0x0f] },
    { id: 1,  lance: 0, zh: "洛克人",      en: "MEGAMAN", tip: "蓄力炮与滑铲",             pal: [0x0f, 0x11, 0x2c] },
    { id: 2,  lance: 0, zh: "萨姆斯",      en: "SAMUS",   tip: "激光与变形球",             pal: [0x16, 0x1a, 0x27] },
    { id: 4,  lance: 0, zh: "林克",        en: "LINK",    tip: "圣剑挥砍与下劈",           pal: [0x29, 0x17, 0x27] },
    { id: 5,  lance: 0, zh: "西蒙",        en: "SIMON",   tip: "圣鞭与二段跳",             pal: [0x07, 0x27, 0x37] },
    { id: 6,  lance: 0, zh: "彼特",        en: "PIT",     tip: "空中多次振翅飞行",         pal: [0x07, 0x26, 0x30] },
    { id: 7,  lance: 0, zh: "阿尔戈斯",    en: "RYGAR",   tip: "圆盾攻击与超高跳",         pal: [0x16, 0x30, 0x0f] },
    { id: 9,  lance: 0, zh: "佛鲁迪",      en: "BASS",    tip: "八向连射与冲刺",           pal: [0x0f, 0x27, 0x00] },
    { id: 10, lance: 0, zh: "龙隼",        en: "RYU",     tip: "忍者镖与飞檐走壁",         pal: [0x22, 0x07, 0x36] },
    { id: 11, lance: 0, zh: "战车 SOPHIA", en: "SOPHIA",  tip: "装甲悬浮喷射",             pal: [0x15, 0x30, 0x0f] },
    { id: 12, lance: 0, zh: "史高治",      en: "SCROOGE", tip: "拐杖踩跳弹飞",             pal: [0x0f, 0x30, 0x16] }
  ];

  var coreToastTimer = null;
  function showToast(msg) {
    if (typeof document === "undefined") return;
    var el = document.getElementById("lab-toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    if (coreToastTimer) clearTimeout(coreToastTimer);
    coreToastTimer = setTimeout(function() {
      if (el.textContent === msg) el.classList.remove("show");
    }, 1800);
  }

  function signedByte(v) {
    return (v & 0x80) ? v - 256 : v;
  }

  function isInGameplay() {
    return !!(nes && nes.cpu && nes.cpu.mem && nes.cpu.mem[0x0771] === 1 && nes.cpu.mem[0x0773] === 3);
  }

  function isCharSelect() {
    return !!(nes && nes.cpu && nes.cpu.mem && nes.cpu.mem[0x0771] === 0 && nes.cpu.mem[0x0747] === 2);
  }

  // 修复选人界面第4~12位角色（含魂斗罗比尔/兰斯、路易吉等）底部彩色预览缺失与散落花砖问题
  var PREVIEW_OAM = {
    3:  [[1,-2,13,0],[18,-1,29,2],[10,-1,27,66],[2,-1,25,130],[9,30,23,192],[1,30,23,128],[9,14,21,64],[1,14,19,128],[17,-2,17,0],[9,-2,15,64]],
    4:  [[0,16,53,128],[8,16,55,192]],
    5:  [[8,2,59,192],[0,2,57,0],[8,18,63,128],[0,18,61,192]],
    6:  [[1,24,27,192],[9,8,25,64],[1,8,23,0],[9,24,29,192]],
    7:  [[0,2,7,0],[8,18,13,128],[0,18,11,192],[8,2,9,64]],
    8:  [[2,20,17,192],[10,20,19,64]],
    12: [[11,26,17,130],[3,26,15,130],[-5,26,13,130],[11,10,11,130],[12,17,9,128],[4,17,7,128],[-4,17,5,192],[12,1,3,64],[4,1,1,0]],
    9:  [[8,7,15,66],[-2,23,13,192],[5,18,11,128],[11,16,9,64],[-2,7,7,0],[4,2,5,64],[9,0,3,0],[6,4,25,3],[6,26,23,130],[-1,23,21,194],[10,20,19,130],[1,9,17,2]],
    10: [[16,1,15,64],[8,1,13,64],[0,1,11,0],[8,17,19,192],[0,17,17,192]],
    11: [[11,30,45,128],[-5,30,45,128],[19,14,43,64],[11,14,41,64],[3,14,39,128],[-5,14,37,64]]
  };

  function attachCharSelectPreviewHook(targetNes) {
    if (!targetNes || !targetNes.mmap || typeof targetNes.mmap.write !== "function") return;
    if (targetNes.mmap.__previewHooked) return;
    targetNes.mmap.__previewHooked = true;
    var origWrite = targetNes.mmap.write.bind(targetNes.mmap);
    targetNes.mmap.write = function(addr, val) {
      if (addr === 0x4014 && targetNes.cpu && targetNes.cpu.mem) {
        var mem = targetNes.cpu.mem;
        var inSelect = (mem[0x0771] === 0 && mem[0x0747] === 2);
        var inIntro = (mem[0x0771] === 1 && mem[0x0773] === 1);
        if (inSelect || inIntro) {
          var cid = mem[0x6026];
          var sprites = PREVIEW_OAM[cid];
          if (sprites) {
            var base = (val << 8);
            for (var s = 0; s < 64; s++) mem[base + s * 4] = 0xF8;
            var ox = inSelect ? 118 : 96;
            var oy = inSelect ? 148 : ((cid === 4 || cid === 8) ? 88 : 90);
            for (var i = 0; i < sprites.length; i++) {
              var sp = sprites[i];
              mem[base + i * 4] = (oy + sp[1]) & 0xFF;
              mem[base + i * 4 + 1] = sp[2];
              mem[base + i * 4 + 2] = sp[3];
              mem[base + i * 4 + 3] = (ox + sp[0]) & 0xFF;
            }
          }
          // 将选人页底部分隔符 0x2D 替换为清晰短横线 0x28，消除花砖字模
          if (inSelect && targetNes.ppu && targetNes.ppu.vramMem) {
            var vram = targetNes.ppu.vramMem;
            if (vram[0x2334] === 0x2D) vram[0x2334] = 0x28;
            if (vram[0x2372] === 0x2D) vram[0x2372] = 0x28;
          }
        }
      }
      return origWrite(addr, val);
    };
  }

  function syncHudAndPalette(ch) {
    if (!nes || !nes.ppu || !nes.ppu.vramMem) return;
    var vram = nes.ppu.vramMem;
    vram[0x3F11] = ch.pal[0];
    vram[0x3F12] = ch.pal[1];
    vram[0x3F13] = ch.pal[2];
    if (typeof nes.ppu.updatePalettes === "function") {
      nes.ppu.updatePalettes();
    }
    for (var i = 0; i < 12; i++) {
      var code = 0x24;
      if (i < ch.en.length) {
        var cc = ch.en.charCodeAt(i);
        if (cc >= 65 && cc <= 90) code = cc - 65 + 0x0A;
      }
      vram[0x2043 + i] = code;
      vram[0x2443 + i] = code;
    }
  }

  function applyCharacter(idx) {
    if (!nes || !nes.cpu || !nes.cpu.mem) return false;
    var ch = CHARACTERS[((idx % CHARACTERS.length) + CHARACTERS.length) % CHARACTERS.length];
    var mem = nes.cpu.mem;
    mem[0x6026] = ch.id;
    mem[0x6C05] = ch.lance;
    // 安全清零上一角色的动画表指针与在场弹道，杜绝空中/射击切换崩溃
    mem[0x6B06] = 0; mem[0x6B07] = 0; mem[0x6B08] = 0;
    mem[0x6C08] = 0; mem[0x6C0B] = 0; mem[0x06DE] = 0;
    mem[0x06FA] = 0; mem[0x075B] = 0;
    for (var i = 0; i < 10; i++) {
      mem[0x6BBD + i] = 0;
      mem[0x6C6B + i] = 0;
    }
    syncHudAndPalette(ch);
    showToast("切换角色：" + ch.zh + "（" + ch.tip + "）");
    return true;
  }

  function findCurrentCharacterIndex() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return 0;
    var cid = nes.cpu.mem[0x6026];
    var lance = nes.cpu.mem[0x6C05] ? 1 : 0;
    for (var i = 0; i < CHARACTERS.length; i++) {
      if (CHARACTERS[i].id === cid && (cid !== 3 || CHARACTERS[i].lance === lance)) {
        return i;
      }
    }
    return 0;
  }

  function cycleCharacter(delta) {
    var cur = findCurrentCharacterIndex();
    return applyCharacter(cur + delta);
  }

  // NES 真实控制器映射
  // 0: A (跳跃), 1: B (射击), 2: Select, 3: Start, 4: Up, 5: Down, 6: Left, 7: Right
  // 针对钻石四键：下方 b 键映射 NES 0 (跳跃)，右方 a 键映射 NES 1 (开火射击)
  var NES_BTN = {
    b: 0,       // 正下方黄色键 -> 跳跃 (NES A)
    a: 1,       // 正右方红色键 -> 开火 (NES B)
    select: 2,
    start: 3,
    up: 4,
    down: 5,
    left: 6,
    right: 7
  };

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

  function handleAudioSample(left, right) {
    if (isMute) return;
    var nextW = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
    if (nextW === audioReadPtr) return;
    sampleBufL[audioWritePtr] = left;
    sampleBufR[audioWritePtr] = right;
    audioWritePtr = nextW;
  }

  function audioAvailable() {
    return (audioWritePtr - audioReadPtr) & (AUDIO_BUF_SIZE - 1);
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

    var avail = audioAvailable();
    if (avail < count) {
      for (var i = 0; i < count; i++) {
        if (audioReadPtr !== audioWritePtr) {
          outL[i] = sampleBufL[audioReadPtr];
          outR[i] = sampleBufR[audioReadPtr];
          audioReadPtr = (audioReadPtr + 1) & (AUDIO_BUF_SIZE - 1);
        } else {
          outL[i] = 0;
          outR[i] = 0;
        }
      }
      return;
    }

    for (var j = 0; j < count; j++) {
      outL[j] = sampleBufL[audioReadPtr];
      outR[j] = sampleBufR[audioReadPtr];
      audioReadPtr = (audioReadPtr + 1) & (AUDIO_BUF_SIZE - 1);
    }
  }

  function initAudioContext() {
    if (audioCtx) return;
    var AC = typeof window !== "undefined" ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!AC) return;
    try {
      try {
        audioCtx = new AC({ sampleRate: 44100 });
      } catch (_) {
        audioCtx = new AC();
      }
      if (audioCtx.createScriptProcessor) {
        audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
      } else if (audioCtx.createJavaScriptNode) {
        audioScriptNode = audioCtx.createJavaScriptNode(2048, 0, 2);
      }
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
    } catch (e) {
      console.warn("[NES AUDIO] initAudioContext failed:", e);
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

  function connectRecordingAudio() {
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
  }

  function audioDiag() {
    return {
      audioCtxState: audioCtx ? audioCtx.state : "none",
      sampleRate: audioCtx ? audioCtx.sampleRate : 0,
      audioPrimes: audioPrimes,
      writePtr: audioWritePtr,
      readPtr: audioReadPtr,
      isMute: isMute,
      available: audioAvailable()
    };
  }

  function renderVideoFrame(frameBuffer) {
    if (!pixelBuf || !offscreenCtx || !imgData) return;
    for (var i = 0; i < 61440; i++) {
      pixelBuf[i] = 0xFF000000 | frameBuffer[i];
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
    if (data instanceof Uint8Array || (data && data.constructor && data.constructor.name === "Uint8Array")) u8 = data;
    else if (data && data.buffer && (data.buffer instanceof ArrayBuffer || (data.buffer.constructor && data.buffer.constructor.name === "ArrayBuffer"))) u8 = new Uint8Array(data.buffer);
    else if (data && (data instanceof ArrayBuffer || (data.constructor && data.constructor.name === "ArrayBuffer") || data.byteLength !== undefined)) u8 = new Uint8Array(data);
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
    // 步进 60 帧直出全彩大标题
    for (var f = 0; f < 60; f++) {
      nes.frame();
    }
    audioReadPtr = audioWritePtr;
  }

  function boot(romInput, host) {
    if (isBooted && nes) {
      if (host && typeof host.onReady === "function") host.onReady();
      return;
    }

    var src = romInput || (typeof window !== "undefined" ? (window.ROM_BUFFER || window.ROM_DATA) : null);
    rawBinRom = toBinaryString(src);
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
    attachCharSelectPreviewHook(nes);
    warmupTitle();
    isBooted = true;
    console.log("[NES CORE] 超级玛丽跨界版 NES 引擎加载就绪");

    if (host && typeof host.onReady === "function") {
      host.onReady();
    }
  }

  function reset() {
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
    attachCharSelectPreviewHook(nes);
    holdBuffer.start = 0;
    holdBuffer.select = 0;
    holdBuffer.left = 0;
    holdBuffer.right = 0;
    prevAir = 0;
    shownSwitchHint = false;
    for (var k in rawButtons) rawButtons[k] = false;
    warmupTitle();
    activateAudio();
    console.log("[NES CORE] 纯内存复位成功");
  }

  var lastTime = 0;
  var accumulator = 0;

  function tick() {
    if (!isBooted || !nes || isPaused) return;
    var now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!lastTime) lastTime = now;

    var dt = Math.min(now - lastTime, 250) * speedMultiplier;
    lastTime = now;
    accumulator += dt;

    var maxSteps = 4 * speedMultiplier;
    var steps = 0;

    while (accumulator >= FRAME_MS && steps < maxSteps) {
      turboPhase = (turboPhase + 1) & 3;

      // START 防漏帧缓冲
      if (holdBuffer.start > 0) {
        nes.buttonDown(1, NES_BTN.start);
        holdBuffer.start--;
        if (holdBuffer.start === 0 && !rawButtons.start) {
          nes.buttonUp(1, NES_BTN.start);
        }
      }
      // SELECT 防漏帧缓冲
      if (holdBuffer.select > 0) {
        nes.buttonDown(1, NES_BTN.select);
        holdBuffer.select--;
        if (holdBuffer.select === 0 && !rawButtons.select) {
          nes.buttonUp(1, NES_BTN.select);
        }
      }
      if (holdBuffer.left > 0) {
        nes.buttonDown(1, NES_BTN.left);
        holdBuffer.left--;
        if (holdBuffer.left === 0 && !rawButtons.left) {
          nes.buttonUp(1, NES_BTN.left);
        }
      }
      if (holdBuffer.right > 0) {
        nes.buttonDown(1, NES_BTN.right);
        holdBuffer.right--;
        if (holdBuffer.right === 0 && !rawButtons.right) {
          nes.buttonUp(1, NES_BTN.right);
        }
      }

      // Turbo X 键（连射模式，每2帧按放一次）
      if (rawButtons.x) {
        if (turboPhase < 2) nes.buttonDown(1, NES_BTN.a); // 开火连发
        else if (!rawButtons.a) nes.buttonUp(1, NES_BTN.a);
      }
      // Turbo Y 键（连跳模式）
      if (rawButtons.y) {
        if (turboPhase < 2) nes.buttonDown(1, NES_BTN.b); // 跳跃连发
        else if (!rawButtons.b) nes.buttonUp(1, NES_BTN.b);
      }

      nes.frame();

      // 局内操作增强与攻略护佑（默认全关，可随时取消恢复原版）
      if (isInGameplay()) {
        if (!shownSwitchHint) {
          shownSwitchHint = true;
          showToast("提示：按上方 L / R 键可游戏中途随时切换角色");
        }
        var mem = nes.cpu.mem;
        var curAir = mem[0x001e];
        if (cheats.contraLeap && curAir === 1 && prevAir !== 1) {
          var cid = mem[0x6026];
          if (cid !== 0 && cid !== 8 && (rawButtons.left || rawButtons.right) && signedByte(mem[0x008e]) < 0) {
            // 为不会助跑的跨界角色提供等效马里奥大跳推力（10.9格跨度，轻松越过8-1大坑）
            mem[0x008e] = 0xF8;
          }
        }
        prevAir = curAir;
        if (cheats.starArmor && mem[0x075f] < 8) {
          mem[0x075f] = 8;
        }
      } else {
        prevAir = 0;
      }

      accumulator -= FRAME_MS;
      steps++;
    }
  }

  function setButton(btnId, pressed) {
    if (!btnId) return;
    activateAudio();
    var norm = String(btnId).toLowerCase().replace(/^btn-/, "");
    var isDown = !!pressed;

    if (norm === "start") {
      rawButtons.start = isDown;
      if (isDown) holdBuffer.start = 8;
      if (nes) {
        if (isDown) nes.buttonDown(1, NES_BTN.start);
        else if (holdBuffer.start === 0) nes.buttonUp(1, NES_BTN.start);
      }
      return;
    }

    if (norm === "select") {
      rawButtons.select = isDown;
      if (isDown) holdBuffer.select = 8;
      if (nes) {
        if (isDown) nes.buttonDown(1, NES_BTN.select);
        else if (holdBuffer.select === 0) nes.buttonUp(1, NES_BTN.select);
      }
      return;
    }

    if (norm === "l" || norm === "r") {
      var wasDown = !!rawButtons[norm];
      rawButtons[norm] = isDown;
      if (isDown && !wasDown) {
        if (isInGameplay()) {
          cycleCharacter(norm === "r" ? 1 : -1);
        } else if (isCharSelect()) {
          if (norm === "r") holdBuffer.right = 4;
          else holdBuffer.left = 4;
        }
      }
      return;
    }

    if (norm === "x") {
      rawButtons.x = isDown;
      if (!isDown && nes && !rawButtons.a) nes.buttonUp(1, NES_BTN.a);
      return;
    }

    if (norm === "y") {
      rawButtons.y = isDown;
      if (!isDown && nes && !rawButtons.b) nes.buttonUp(1, NES_BTN.b);
      return;
    }

    var code = NES_BTN[norm];
    if (code !== undefined) {
      if (norm in rawButtons) rawButtons[norm] = isDown;
      if (nes) {
        if (isDown) nes.buttonDown(1, code);
        else nes.buttonUp(1, code);
      }
    }
  }

  function setSpeed(multiplier) {
    speedMultiplier = Math.max(1, Math.min(Number(multiplier) || 1, 3));
  }

  function isMuted() { return isMute; }

  function setMute(mute) {
    isMute = !!mute;
    if (audioMasterGain) audioMasterGain.gain.value = isMute ? 0 : 1;
    if (isMute) {
      sampleBufL.fill(0);
      sampleBufR.fill(0);
      audioWritePtr = 0;
      audioReadPtr = 0;
    } else {
      activateAudio();
    }
    try { localStorage.setItem("ggemu_mute", isMute ? "true" : "false"); } catch (_) {}
  }

  function exportState() {
    if (!nes || typeof nes.toJSON !== "function") return null;
    try {
      var json = JSON.stringify(nes.toJSON());
      if (typeof window !== "undefined" && window.LZString) {
        return window.LZString.compressToUTF16(json);
      }
      return json;
    } catch (e) {
      console.error("[NES CORE] exportState 失败:", e);
      return null;
    }
  }

  function importState(raw) {
    if (!nes || !raw || typeof nes.fromJSON !== "function") return false;
    try {
      var json = raw;
      if (typeof window !== "undefined" && window.LZString) {
        var decomp = window.LZString.decompressFromUTF16(raw);
        if (decomp) json = decomp;
      }
      nes.fromJSON(JSON.parse(json));
      attachCharSelectPreviewHook(nes);
      activateAudio();
      return true;
    } catch (e) {
      console.error("[NES CORE] importState 失败:", e);
      return false;
    }
  }

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    ["touchstart", "touchend", "touchmove", "click", "keydown", "mousedown"].forEach(function(evt) {
      document.addEventListener(evt, activateAudio, { capture: true, passive: true });
    });
  }

  window.GGEMU_CORE = {
    id: "mario-crossover-nes",
    name: "超级玛丽跨界版",
    ensureFocus: function() {
      if (typeof window !== "undefined" && typeof window.focus === "function") {
        try { window.focus(); } catch (_) {}
      }
    },
    video: function() { return { w: NES_W, h: NES_H }; },
    source: function() { return offscreenCanvas; },
    pad: {
      name: "超级玛丽跨界版",
      layout: "diamond",
      stick: false,
      actions: [
        { id: "b", key: "B", label: "跳跃", color: "yellow" },
        { id: "a", key: "A", label: "射击", color: "red" },
        { id: "x", key: "X", label: "连射", color: "green" },
        { id: "y", key: "Y", label: "连跳", color: "blue" }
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
    setButton: setButton,
    buttonDown: function(n) { setButton(n, true); },
    buttonUp: function(n) { setButton(n, false); },
    getCheats: function() {
      return [
        {
          id: "contraLeap",
          name: "魂斗罗跨界大跳",
          desc: "比尔等不会助跑的角色跑跳获得助推，直接飞跃8-1大坑（游戏内按L/R肩键也可随时换人）",
          active: !!cheats.contraLeap
        },
        {
          id: "starArmor",
          name: "蘑菇王国护佑",
          desc: "保持充足后备生命，高难深坑失误也能原地再战",
          active: !!cheats.starArmor
        }
      ];
    },
    setCheat: function(id, active) {
      if (id in cheats) {
        cheats[id] = !!active;
      }
    },
    switchCharacter: function(delta) {
      return cycleCharacter(delta === -1 ? -1 : 1);
    },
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
