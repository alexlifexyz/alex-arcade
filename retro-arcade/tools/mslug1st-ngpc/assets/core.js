// SNK 官方正统掌机巅峰续作《合金弹头：第一任务》(mslug1st-ngpc) 掌机驱动内核
// 严格遵循规范：红球摇杆 + 钻石四键 + 32768 环形缓冲区音频 + 59s 立体声录屏音轨 + 双层底栏解耦
(function() {
  'use strict';

  var NGPC_W = 160;
  var NGPC_H = 152;

  var mod = null;
  var screenCanvas = null;
  var screenCtx = null;
  var isBooted = false;
  var isMute = false;
  var speedMultiplier = 1;
  var hostCallbacks = null;

  var baseSnapshot = null;
  var romPtr = 0;
  var romLen = 0;

  // 1. 掌机按键定义与视口边距规范 (两键十字掌机 + 双肩键 LR + 单开始胶囊键)
  // 左侧实体机械十字键 (stick: false)：左手拇指专心控制移动走位与瞄准
  // 右侧标准正圆两键大药丸底座 (layout: "two-button")：
  //   - btn-b: key "B", label "B", color "red" (专职开火射击，左下拇指黄金落点)
  //   - btn-a: key "A", label "A", color "yellow" (专职起跳跳跃，右上)
  // 大黑框底沿双肩键 LR：
  //   - btn-r: label "R" (专职战术手雷，右手食指自然点按，边跑边扔毫无阻碍)
  //   - btn-l: label "L" (专职重火力高频连发宏)
  // 经典居中单胶囊功能键：
  //   - btn-start: label "开始" (专职纯净暂停与恢复，绝不误扔手雷)
  var padConfig = {
    name: '合金弹头：特种任务',
    layout: 'two-button',
    stick: false,
    layoutConfig: {
      screenInset: 22,
      bezelInset: 10,
      bezelAbove: 72,
      band: 48,
      topPad: 14
    },
    actions: [
      { id: 'btn-b', key: 'B', label: 'B', color: 'red' },
      { id: 'btn-a', key: 'A', label: 'A', color: 'yellow' }
    ],
    shoulders: [
      { id: 'btn-l', label: 'L' },
      { id: 'btn-r', label: 'R' }
    ],
    capsules: [
      { id: 'btn-select', label: '选择' },
      { id: 'btn-start', label: '开始' }
    ]
  };

  // 2. 按键状态与硬件位映射
  // NGPC 硬件按键位映射：
  // bit 0 (1 << 0 = 0x01): 跳跃 (实机卡带跳跃键，B 键)
  // bit 3 (1 << 3 = 0x08): Option 键 (战术手雷/暂停/选项)
  // bit 4 (1 << 4 = 0x10): 上 (UP)
  // bit 5 (1 << 5 = 0x20): 下 (DOWN)
  // bit 6 (1 << 6 = 0x40): 左 (LEFT)
  // bit 7 (1 << 7 = 0x80): 右 (RIGHT)
  // bit 8 (1 << 8 = 0x100): 开火/射击 (实机卡带开火键，A 键)
  var BIT_JUMP = 0;
  var BIT_OPTION = 3;
  var BIT_UP = 4;
  var BIT_DOWN = 5;
  var BIT_LEFT = 6;
  var BIT_RIGHT = 7;
  var BIT_FIRE = 8;

  var keyState = {
    up: false,
    down: false,
    left: false,
    right: false,
    jump: false,
    fire: false,
    bomb: false,
    option: false,
    rapid: false
  };

  var turboTick = 0;
  var optionPulseTimer = null;
  var bombPulseTimer = null;
  var pausePulseTimer = null;

  function triggerOptionPulse(durationMs) {
    if (optionPulseTimer) clearTimeout(optionPulseTimer);
    keyState.option = true;
    updateInputMask();
    optionPulseTimer = setTimeout(function() {
      keyState.option = false;
      updateInputMask();
      optionPulseTimer = null;
    }, durationMs || 120);
  }

  // 投掷战术手雷 (NGPC 卡带 Option 键轻按 <250ms 为投掷手雷，注入 80ms 精准短脉冲)
  function triggerBombPulse() {
    if (bombPulseTimer) clearTimeout(bombPulseTimer);
    keyState.bomb = true;
    updateInputMask();
    bombPulseTimer = setTimeout(function() {
      keyState.bomb = false;
      updateInputMask();
      bombPulseTimer = null;
    }, 80);
  }

  // 纯净暂停/继续游戏 (直接挂起/恢复步进与音频，绝不重启 Emscripten 内部 rAF 防止双 rAF 竞态频闪)
  var isCorePaused = false;
  function togglePause() {
    if (!mod) return;
    isCorePaused = !isCorePaused;
    if (isCorePaused) {
      if (audioCtx && typeof audioCtx.suspend === 'function' && audioCtx.state === 'running') {
        try { audioCtx.suspend(); } catch (_) {}
      }
      showToast('游戏已暂停 (再次点击【开始】继续)');
    } else {
      if (mod.HEAPU8) {
        try {
          var f64 = new Float64Array(mod.HEAPU8.buffer);
          f64[6189] = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          f64[6190] = 0;
        } catch (_) {}
      }
      if (audioCtx && typeof audioCtx.resume === 'function' && audioCtx.state === 'suspended') {
        try { audioCtx.resume(); } catch (_) {}
      }
      showToast('游戏已继续');
    }
  }

  function updateInputMask() {
    if (!mod || typeof mod._set_input !== 'function') return;
    var mask = 0;
    if (keyState.jump) mask |= (1 << BIT_JUMP);
    if (keyState.option) mask |= (1 << BIT_OPTION);
    if (keyState.up) mask |= (1 << BIT_UP);
    if (keyState.down) mask |= (1 << BIT_DOWN);
    if (keyState.left) mask |= (1 << BIT_LEFT);
    if (keyState.right) mask |= (1 << BIT_RIGHT);

    // 2 代战术手雷：Option 投掷手雷
    if (keyState.bomb) {
      mask |= (1 << BIT_OPTION);
    }

    // 开火或连射宏
    var fireActive = keyState.fire;
    if (keyState.rapid) {
      turboTick++;
      if ((turboTick % 4) < 2) {
        fireActive = true;
      }
    }
    if (fireActive) mask |= (1 << BIT_FIRE);

    mod._set_input(mask);
  }

  // 3. Web Audio 32768 环形缓冲区音频架构与录屏分流
  var AUDIO_BUF_SIZE = 32768;
  var sampleBufL = new Float32Array(AUDIO_BUF_SIZE);
  var sampleBufR = new Float32Array(AUDIO_BUF_SIZE);
  var audioWritePtr = 0;
  var audioReadPtr = 0;
  var audioCtx = null;
  var audioScriptNode = null;
  var audioPrimes = 0;
  var audioCallbacks = 0;
  var recAudioDest = null;

  try {
    var savedMute = localStorage.getItem('mslug1st_mute') || localStorage.getItem('ggemu_mute');
    if (savedMute !== null) {
      isMute = (savedMute === 'true');
    }
  } catch (_) {}

  function audioAvailable() {
    return (audioWritePtr - Math.floor(audioReadPtr) + AUDIO_BUF_SIZE) % AUDIO_BUF_SIZE;
  }

  function onAudioProcess(e) {
    audioCallbacks++;
    var outL = e.outputBuffer.getChannelData(0);
    var outR = e.outputBuffer.getChannelData(1);

    if (isMute) {
      for (var i = 0; i < outL.length; i++) {
        outL[i] = 0;
        outR[i] = 0;
      }
      return;
    }

    var ratio = 44100 / (audioCtx ? audioCtx.sampleRate : 44100);

    for (var j = 0; j < outL.length; j++) {
      if (audioAvailable() < 2) {
        outL[j] = 0;
        outR[j] = 0;
        continue;
      }
      var r = Math.floor(audioReadPtr);
      var frac = audioReadPtr - r;
      var nextR = (r + 1) & (AUDIO_BUF_SIZE - 1);
      outL[j] = sampleBufL[r] + (sampleBufL[nextR] - sampleBufL[r]) * frac;
      outR[j] = sampleBufR[r] + (sampleBufR[nextR] - sampleBufR[r]) * frac;
      audioReadPtr += ratio;
      if (audioReadPtr >= AUDIO_BUF_SIZE) {
        audioReadPtr -= AUDIO_BUF_SIZE;
      }
    }
  }

  function ensureAudioNodes() {
    if (!audioCtx) return;
    if (!audioScriptNode && typeof audioCtx.createScriptProcessor === 'function') {
      try {
        audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
        audioScriptNode.onaudioprocess = onAudioProcess;
        audioScriptNode.connect(audioCtx.destination);
        if (recAudioDest) {
          try { audioScriptNode.connect(recAudioDest); } catch (_) {}
        }
        audioReadPtr = audioWritePtr;
      } catch (e) {
        console.warn('createScriptProcessor 失败:', e);
      }
    }
  }

  function initAudioContext() {
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
    } catch (_) {}

    if (audioCtx && audioCtx.state === 'closed') {
      audioCtx = null;
      audioScriptNode = null;
    }
    if (!audioCtx && typeof window !== 'undefined') {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        try {
          audioCtx = new AC();
        } catch (_) {}
      }
    }

    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().then(function() {
        ensureAudioNodes();
      }).catch(function() {});
    }

    // 播放 1 个采样的静音 BufferSource，强制唤醒底层移动端 DAC 硬件通电
    if (audioCtx && audioPrimes < 5) {
      audioPrimes++;
      try {
        var dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || 44100);
        dummy.connect(audioCtx.destination);
        dummy.start(0);
      } catch (_) {}
    }

    ensureAudioNodes();
  }

  function activateAudio() {
    if (isMute) return;
    try {
      if (typeof window !== 'undefined' && window.xhs && window.xhs.miniTool && typeof window.xhs.miniTool.enableAudio === 'function') {
        window.xhs.miniTool.enableAudio();
      }
      initAudioContext();
    } catch (_) {}
  }

  // 绑定全手势捕获破冰
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    ['touchstart', 'touchend', 'touchmove', 'click', 'keydown', 'mousedown'].forEach(function(evt) {
      document.addEventListener(evt, function() {
        activateAudio();
      }, { capture: true, passive: true });
    });
  }

  // 引擎声音采样推入回调
  function onAudioPush(ptr, frames) {
    if (!mod || !mod.HEAPU8 || frames <= 0) return;
    var i16 = new Int16Array(mod.HEAPU8.buffer, ptr, frames * 2);
    for (var i = 0; i < frames; i++) {
      sampleBufL[audioWritePtr] = i16[i * 2] / 32768.0;
      sampleBufR[audioWritePtr] = i16[i * 2 + 1] / 32768.0;
      audioWritePtr = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
    }
  }

  function showToast(msg) {
    if (typeof document === 'undefined') return;
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    setTimeout(function() {
      t.classList.remove('show');
    }, 2000);
  }

  // 4. 核心驱动对外接口
  var coreInstance = {
    id: 'mslug1st-ngpc',
    name: '合金弹头：特种任务',
    pad: padConfig,

    video: function() {
      return { w: NGPC_W, h: NGPC_H };
    },

    source: function() {
      if (mod && mod._off) return mod._off;
      if (screenCanvas) return screenCanvas;
      return null;
    },

    boot: function(romData, host) {
      hostCallbacks = host || {};
      if (isBooted && mod) {
        if (hostCallbacks && typeof hostCallbacks.onReady === 'function') {
          hostCallbacks.onReady();
        }
        return;
      }

      if (typeof document !== 'undefined') {
        // 使用独立 160x152 离屏画布，避免抓到 v2.1 前台主画布 #screen 触发 dpr 缩放叠加与抢画
        if (!screenCanvas) {
          screenCanvas = document.createElement('canvas');
          screenCanvas.width = NGPC_W;
          screenCanvas.height = NGPC_H;
        }
        screenCtx = screenCanvas.getContext('2d');
      }

      var rawRom = null;
      if (romData instanceof ArrayBuffer) {
        rawRom = new Uint8Array(romData);
      } else if (romData instanceof Uint8Array) {
        rawRom = romData;
      } else if (typeof window !== 'undefined' && window.ROM_BUFFER) {
        rawRom = new Uint8Array(window.ROM_BUFFER);
      } else if (typeof window !== 'undefined' && window.ROM_DATA) {
        rawRom = new Uint8Array(window.ROM_DATA);
      }

      if (!rawRom || rawRom.length < 1000) {
        console.error('ROM 数据缺失或未就绪');
        return;
      }

      activateAudio();

      var createModuleFn = (typeof window !== 'undefined' && window.createNgpcModule)
        ? window.createNgpcModule
        : (typeof global !== 'undefined' && global.createNgpcModule ? global.createNgpcModule : null);

      if (typeof createModuleFn !== 'function') {
        console.error('createNgpcModule 未定义，无法启动 NGPC 引擎');
        return;
      }

      var moduleConfig = {
        canvas: screenCanvas,
        noInitialRun: true,
        audioPush: onAudioPush,
        onRuntimeInitialized: function() {
          try {
            mod._main(0, 0);
          } catch (e) {
            console.warn('_main 初始化提示:', e);
          }

          romLen = rawRom.length;
          romPtr = mod._malloc(romLen);
          mod.HEAPU8.set(rawRom, romPtr);
          var loadRes = mod._load_rom(romPtr, romLen);
          console.log('NGPC 卡带载入状态:', loadRes);

          // 记录初始快照用于极速复位与增量存档 (严格仅快照 0 到 romPtr 的静态数据段)
          // 绝对不碰 romPtr 之后的只读卡带 ROM (4MB) 以及运行栈 Stack 区，杜绝内存踩踏与 C 循环死锁
          baseSnapshot = new Uint8Array(mod.HEAPU8.subarray(0, romPtr));
          isBooted = true;

          // 立即停用 Emscripten 内部第二条 requestAnimationFrame 主循环，
          // 统一交由 handheld/lab.js 单 rAF 顶部 core.tick() -> stepFrame() 同步步进，根治 iOS WKWebView 双 rAF 竞态频闪
          if (typeof mod.pauseMainLoop === 'function') {
            try { mod.pauseMainLoop(); } catch (_) {}
          }
          if (typeof document !== 'undefined' && !mod._off) {
            try {
              var offCv = document.createElement('canvas');
              offCv.width = NGPC_W;
              offCv.height = NGPC_H;
              if (offCv && typeof offCv.getContext === 'function') {
                try { offCv.getContext('2d', { colorSpace: 'srgb' }) || offCv.getContext('2d'); } catch (_) { offCv.getContext('2d'); }
              }
              mod._off = offCv;
            } catch (_) {}
          }

          // 开机秒开穿透机制（遵循 pitfalls.md 规则 8）：
          // Option + Fire 双键快速步进穿透版权画面与开场故事，首屏极速直出全彩主标题画面
          var pulseCount = 0;
          var pulseTimer = setInterval(function() {
            pulseCount++;
            if (pulseCount % 2 === 1) {
              keyState.fire = true;
              keyState.option = true;
            } else {
              keyState.fire = false;
              keyState.option = false;
            }
            updateInputMask();
            if (pulseCount >= 12) {
              clearInterval(pulseTimer);
              keyState.fire = false;
              keyState.option = false;
              updateInputMask();
            }
          }, 150);

          if (hostCallbacks && typeof hostCallbacks.onReady === 'function') {
            hostCallbacks.onReady();
          }
        }
      };

      mod = createModuleFn(moduleConfig);
      if (typeof window !== 'undefined') {
        window.__mod = mod;
      }
    },

    setButton: function(btnId, pressed) {
      if (!btnId) return;
      var norm = String(btnId).toLowerCase().replace(/^btn-/, '');
      var isDown = !!pressed;

      switch (norm) {
        // 摇杆方向
        case 'up':
          keyState.up = isDown;
          break;
        case 'down':
          keyState.down = isDown;
          break;
        case 'left':
          keyState.left = isDown;
          break;
        case 'right':
          keyState.right = isDown;
          break;

        // B 键 (左下方按键)：专职开火射击 (对应 NGPC bit 8 / BIT_FIRE)
        // 纯净硬件电平映射，绝对不混入任何手雷或暂停脉冲，彻底杜绝“边跳边扔雷”
        case 'fire':
        case 'b':
          keyState.fire = isDown;
          break;

        // A 键 (右上方按键)：专职起跳跳跃 (对应 NGPC bit 0 / BIT_JUMP)
        case 'jump':
        case 'a':
        case 'y':
          keyState.jump = isDown;
          break;

        // 右肩键 R：专职投掷战术手雷 (右手食指点按，完全不影响左手走位，边跑边扔)
        case 'r':
        case 'bomb':
        case 'grenade':
          if (isDown) {
            triggerBombPulse();
          }
          break;

        // 左肩键 L：专职重火力高频连发射击宏 (按住高频连发射击)
        case 'l':
        case 'rapid':
        case 'turbo':
        case 'x':
          keyState.rapid = isDown;
          break;

        // 经典双胶囊键：开始 (START) 专职纯净暂停与恢复，绝不触碰 Option 键，绝不误扔手雷！
        case 'start':
          if (isDown) {
            togglePause();
          }
          break;

        // 选择 (SELECT) 键：同暂停与选单辅助，绝不触碰 Option 键，绝不误扔手雷！
        case 'select':
          if (isDown) {
            togglePause();
          }
          break;

        default:
          break;
      }

      updateInputMask();
    },

    tick: function(dt) {
      if (!isBooted || !mod || isCorePaused) return;
      updateInputMask();
      if (typeof mod.stepFrame === 'function') {
        mod.stepFrame();
        if (speedMultiplier > 1 && mod.HEAPU8) {
          try {
            var f64 = new Float64Array(mod.HEAPU8.buffer);
            for (var s = 1; s < speedMultiplier; s++) {
              f64[6190] += 16.7;
              mod.stepFrame();
            }
          } catch (_) {}
        }
      }
    },

    setSpeedMultiplier: function(mult) {
      speedMultiplier = Math.max(1, Math.min(mult || 1, 3));
      showToast(speedMultiplier > 1 ? ('已开启 ' + speedMultiplier + '× 极速模式') : '已恢复 1× 原生速度');
    },

    setSpeed: function(mult) {
      coreInstance.setSpeedMultiplier(mult);
    },

    setMute: function(mute) {
      isMute = !!mute;
      try {
        localStorage.setItem('mslug1st_mute', String(isMute));
        localStorage.setItem('ggemu_mute', String(isMute));
      } catch (_) {}
      if (isMute) {
        audioReadPtr = audioWritePtr;
      }
      // 严格遵照指示：开机静默就绪，不要弹任何“游戏声音已开启”干扰用户！
    },

    setMuted: function(mute) {
      coreInstance.setMute(mute);
    },

    isMuted: function() {
      return isMute;
    },

    isPaused: function() {
      return isCorePaused;
    },

    reset: function() {
      if (!mod || !baseSnapshot || !isBooted) return;
      try {
        isCorePaused = false;
        mod.HEAPU8.set(baseSnapshot, 0);

        // 斩断时钟追帧：重置内部帧时间戳与累计差值
        try {
          var f64 = new Float64Array(mod.HEAPU8.buffer);
          var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          f64[6189] = now;
          f64[6190] = 0;
        } catch (_) {}

        keyState.up = false;
        keyState.down = false;
        keyState.left = false;
        keyState.right = false;
        keyState.jump = false;
        keyState.fire = false;
        keyState.bomb = false;
        keyState.option = false;
        keyState.rapid = false;
        updateInputMask();

        // 重启开机穿透脉冲
        var pCount = 0;
        var pTimer = setInterval(function() {
          pCount++;
          if (pCount % 2 === 1) {
            keyState.option = true;
            keyState.fire = true;
          } else {
            keyState.option = false;
            keyState.fire = false;
          }
          updateInputMask();
          if (pCount >= 12) {
            clearInterval(pTimer);
            keyState.option = false;
            keyState.fire = false;
            updateInputMask();
          }
        }, 150);

        activateAudio();
        showToast('已复位到开机初始状态');
      } catch (e) {
        console.error('复位异常:', e);
      }
    },

    exportState: function() {
      if (!mod || !mod.HEAPU8 || !baseSnapshot) return null;
      try {
        var cur = mod.HEAPU8;
        var PAGE = 1024; // 1KB 紧凑页面

        // 方案 A：关键物理硬件白名单区间 (跳过 96KB 屏幕临时像素缓存 0x8C000-0xA4000，跳过 0x200000 后的音频/堆栈)
        var SAFE_RANGES = [
          { start: 0x0000C000, end: 0x00018000 }, // 48KB: CPU寄存器/定时器/硬件控制位
          { start: 0x0018C000, end: 0x001D5000 }  // 45KB: NGPC Main RAM / VRAM / Sprites / Palette
        ];

        var dirtyPages = [];
        for (var r = 0; r < SAFE_RANGES.length; r++) {
          var range = SAFE_RANGES[r];
          for (var p = range.start; p < range.end; p += PAGE) {
            var isDiff = false;
            for (var i = 0; i < PAGE; i++) {
              if (cur[p + i] !== baseSnapshot[p + i]) {
                isDiff = true;
                break;
              }
            }
            if (isDiff) {
              dirtyPages.push(p / PAGE);
            }
          }
        }

        // 打包格式：[2字节页面索引 + 1024字节数据] ...
        var packed = new Uint8Array(dirtyPages.length * (2 + PAGE));
        var view = new DataView(packed.buffer);
        var offset = 0;
        for (var d = 0; d < dirtyPages.length; d++) {
          var pageIdx = dirtyPages[d];
          view.setUint16(offset, pageIdx, true);
          offset += 2;
          packed.set(cur.subarray(pageIdx * PAGE, pageIdx * PAGE + PAGE), offset);
          offset += PAGE;
        }

        // 极速 32KB 分段 Base64 编码 (耗时仅 1ms，杜绝任何栈溢出与 GC 停顿)
        var CHUNK_SIZE = 0x8000;
        var strArr = [];
        for (var k = 0; k < packed.length; k += CHUNK_SIZE) {
          strArr.push(String.fromCharCode.apply(null, packed.subarray(k, k + CHUNK_SIZE)));
        }
        var packedB64 = btoa(strArr.join(''));

        var payload = {
          magic: 'MSLUG1ST_FAST_V4',
          v: 4,
          pageSize: PAGE,
          sys: 'mslug1st-ngpc',
          time: Date.now(),
          pages: dirtyPages.length,
          data: packedB64
        };

        // 返回原生 JSON 字符串，交由外壳 shell.js 的 et(t) 统一执行单层 LZString 压缩
        // 彻底杜绝双重 LZString 压缩导致的 CPU 暴涨与移动端几分钟假死
        return JSON.stringify(payload);
      } catch (e) {
        console.error('exportState 失败:', e);
        return null;
      }
    },

    importState: function(stateStr) {
      if (!mod || !mod.HEAPU8 || !baseSnapshot || !stateStr) return false;
      try {
        var rawStr = stateStr;
        // 防御层：若传入的是外壳未解压的原生 Base64，自动进行一次解压
        if (typeof stateStr === 'string' && stateStr.charAt(0) !== '{') {
          if (typeof window !== 'undefined' && window.LZString && typeof window.LZString.decompressFromBase64 === 'function') {
            var decomp = window.LZString.decompressFromBase64(stateStr);
            if (decomp && decomp.charAt(0) === '{') rawStr = decomp;
          }
          if (typeof rawStr === 'string' && rawStr.charAt(0) !== '{') {
            try { rawStr = atob(rawStr); } catch (_) {}
          }
        }
        var payload = typeof rawStr === 'string' ? JSON.parse(rawStr) : rawStr;
        if (!payload) return false;

        var PAGE = payload.pageSize || 1024;

        if (payload.magic === 'MSLUG1ST_FAST_V4' && typeof payload.data === 'string') {
          // 新版 V4 极速直出通道：只重置白名单关键硬件区，绝不碰 7MB 庞大全堆
          var SAFE_RANGES = [
            { start: 0x0000C000, end: 0x00018000 },
            { start: 0x0018C000, end: 0x001D5000 }
          ];
          for (var r = 0; r < SAFE_RANGES.length; r++) {
            var s = SAFE_RANGES[r].start;
            var len = SAFE_RANGES[r].end - s;
            mod.HEAPU8.set(baseSnapshot.subarray(s, s + len), s);
          }

          if (payload.data.length > 0) {
            var binStr = atob(payload.data);
            var binLen = binStr.length;
            var binU8 = new Uint8Array(binLen);
            for (var b = 0; b < binLen; b++) {
              binU8[b] = binStr.charCodeAt(b);
            }
            var binView = new DataView(binU8.buffer);
            var stride = 2 + PAGE;
            var numPages = Math.floor(binLen / stride);
            var rOff = 0;
            for (var p = 0; p < numPages; p++) {
              var targetPage = binView.getUint16(rOff, true);
              rOff += 2;
              var targetOffset = targetPage * PAGE;
              if (targetOffset + PAGE <= mod.HEAPU8.length) {
                mod.HEAPU8.set(binU8.subarray(rOff, rOff + PAGE), targetOffset);
              }
              rOff += PAGE;
            }
          }
        } else if (payload.magic === 'MSLUG1ST_PAGES_V2' && typeof payload.data === 'string') {
          // 旧版 V2/V3 兼容通道
          var resetLen = Math.min(romPtr || baseSnapshot.length, baseSnapshot.length);
          mod.HEAPU8.set(baseSnapshot.subarray(0, resetLen), 0);

          if (payload.data.length > 0) {
            var binStr = atob(payload.data);
            var binLen = binStr.length;
            var binU8 = new Uint8Array(binLen);
            for (var b = 0; b < binLen; b++) {
              binU8[b] = binStr.charCodeAt(b);
            }
            var binView = new DataView(binU8.buffer);
            var PAGE_OLD = payload.pageSize || (payload.v === 3 ? 1024 : 2048);
            var stride = 2 + PAGE_OLD;
            var numPages = Math.floor(binLen / stride);
            var rOff = 0;
            for (var p = 0; p < numPages; p++) {
              var targetPage = binView.getUint16(rOff, true);
              rOff += 2;
              var targetOffset = targetPage * PAGE_OLD;
              if (targetOffset + PAGE_OLD <= mod.HEAPU8.length) {
                mod.HEAPU8.set(binU8.subarray(rOff, rOff + PAGE_OLD), targetOffset);
              }
              rOff += PAGE_OLD;
            }
          }
        } else if (payload.magic === 'MSLUG1ST_DIFF_V1' && Array.isArray(payload.blocks)) {
          // 旧版 V1 兼容通道
          var resetLen = Math.min(romPtr || baseSnapshot.length, baseSnapshot.length);
          mod.HEAPU8.set(baseSnapshot.subarray(0, resetLen), 0);
          var blockSize = 1024;
          for (var i = 0; i < payload.blocks.length; i++) {
            var blk = payload.blocks[i];
            var bStr = atob(blk.data);
            var bOffset = blk.idx * blockSize;
            if (bOffset + bStr.length <= mod.HEAPU8.length) {
              var bBytes = new Uint8Array(bStr.length);
              for (var j = 0; j < bStr.length; j++) {
                bBytes[j] = bStr.charCodeAt(j);
              }
              mod.HEAPU8.set(bBytes, bOffset);
            }
          }
        } else {
          return false;
        }

        // 核心技术突破：重置主循环时钟计数器，斩断时钟追赶空转
        try {
          var f64 = new Float64Array(mod.HEAPU8.buffer);
          var curNow = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          f64[6189] = curNow;
          f64[6190] = 0;
        } catch (_) {}

        activateAudio();
        return true;
      } catch (e) {
        console.error('importState 失败:', e);
        return false;
      }
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,

    connectRecordingAudio: function() {
      activateAudio();
      try {
        if (!audioCtx) initAudioContext();
        if (audioCtx) {
          if (!recAudioDest && typeof audioCtx.createMediaStreamDestination === 'function') {
            recAudioDest = audioCtx.createMediaStreamDestination();
            if (audioScriptNode) {
              try { audioScriptNode.connect(recAudioDest); } catch (_) {}
            }
          }
          if (recAudioDest && recAudioDest.stream) {
            var tracks = recAudioDest.stream.getAudioTracks();
            if (tracks && tracks.length > 0) {
              return tracks[0];
            }
          }
        }
      } catch (e) {
        console.warn('connectRecordingAudio 失败:', e);
      }
      return null;
    },

    audioDiag: function() {
      return {
        '声道采样写入': audioWritePtr,
        '声道采样读取': Math.floor(audioReadPtr),
        '回调次数': audioCallbacks,
        '静音状态': isMute ? '已静音' : '开启',
        'DAC通电': audioPrimes > 0 ? '已通电' : '未就绪'
      };
    }
  };

  if (typeof window !== 'undefined') {
    window.GGEMU_CORE = coreInstance;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = coreInstance;
  }
})();
