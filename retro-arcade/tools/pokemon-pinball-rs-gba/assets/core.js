// 宝可梦弹珠台红蓝宝石 (pokemon-pinball-rs-gba) 官方掌机驱动
// 遵循 AGENTS.md 与 pitfalls.md 避坑准则：纯内存离屏 Canvas + 300 帧 START+A 秒开穿透 + 8 帧防漏缓冲 + 全量按键映射 + LZString 存档 + 读档音频全量唤醒
(function() {
  'use strict';

  var gba = null;
  var canvas = null;
  if (typeof document !== 'undefined' && document.createElement) {
    canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 160;
  }
  var isMute = false;
  var speedMultiplier = 1;
  var animFrameId = null;
  var recAudioDest = null;
  var hostCallbacks = null;
  var targetRomData = null;
  var holdBuffers = {};
  var userPressed = {};

  // 1. 初始化掌机按键配置与布局 (严格遵循 diamond 钻石四键规范，GBA 宽屏紧凑自适应，中文胶囊键)
  var padConfig = {
    name: '宝可梦弹珠台红蓝宝石',
    layout: 'diamond',
    stick: false,
    layoutConfig: {
      screenInset: 22,
      bezelInset: 10,
      bezelAbove: 72,
      band: 48,
      topPad: 14
    },
    actions: [
      { id: 'btn-b', key: 'B', label: 'B', color: 'yellow' },
      { id: 'btn-a', key: 'A', label: 'A', color: 'red' },
      { id: 'btn-x', key: 'X', label: 'X', color: 'green' },
      { id: 'btn-y', key: 'Y', label: 'Y', color: 'blue' }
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

  // 2. 键位映射表 (映射至 GBA 硬件键位索引)
  function mapButtonToGbaKey(btnId) {
    if (!gba || !gba.keypad) return -1;
    var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
    switch (norm) {
      case 'up': return gba.keypad.UP;
      case 'down': return gba.keypad.DOWN;
      case 'left': return gba.keypad.LEFT;
      case 'right': return gba.keypad.RIGHT;
      // 四键超任模式：正下方 B 键对齐 GBA A 键 (黄金人机工效落点，选单确认与对话)
      case 'b': return gba.keypad.A;
      case 'a': return gba.keypad.B;
      case 'x': return gba.keypad.SELECT;
      case 'y': return gba.keypad.START;
      // GBA 双大键模式
      case 'gba-a': return gba.keypad.A;
      case 'gba-b': return gba.keypad.B;
      // 肩键
      case 'l':
      case 'gba-l': return gba.keypad.L;
      case 'r':
      case 'gba-r': return gba.keypad.R;
      // 功能键
      case 'start': return gba.keypad.START;
      case 'select': return gba.keypad.SELECT;
      default: return -1;
    }
  }

  // 3. 音频手势激活与录屏流分流
  var audioPrimes = 0;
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

    if (!gba || !gba.audio) return;
    var ctx = gba.audio.context;

    if (ctx && ctx.state !== "running") {
      ctx.resume().catch(function() {});
    }

    if (ctx && gba.audio.jsAudio) {
      try {
        gba.audio.jsAudio.connect(ctx.destination);
      } catch (_) {}
    }

    if (gba.audio && !gba.audio.enabled) {
      gba.audio.writeEnable(1);
    }

    // 播放 1 个采样的静音 BufferSource，强制激活移动端 WebKit 底层硬件通电
    if (ctx && audioPrimes < 5) {
      audioPrimes++;
      try {
        var dummy = ctx.createBuffer(1, 1, 44100);
        var src = ctx.createBufferSource();
        src.buffer = dummy;
        src.connect(ctx.destination);
        src.start(0);
      } catch (_) {}
    }

    if (recAudioDest && gba.audio.connectRecordingAudio) {
      gba.audio.connectRecordingAudio(recAudioDest);
    }
  }

  // 全手势捕获破冰，杜绝无声
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    ['touchstart', 'touchend', 'touchmove', 'click', 'keydown', 'pointerdown'].forEach(function(evt) {
      document.addEventListener(evt, function() {
        activateAudio();
      }, { passive: true, once: false });
    });
  }

  // 4. 导出符合掌机外壳契约的标准对象
  var coreInstance = {
    id: 'pokemon-pinball-rs-gba',
    title: '宝可梦弹珠台：红蓝宝石',
    name: '宝可梦弹珠台红蓝宝石',
    padConfig: padConfig,

    video: function() {
      return { w: 240, h: 160 };
    },

    source: function() {
      return canvas;
    },

    pad: padConfig,

    boot: function(romData, host) {
      hostCallbacks = host || {};
      targetRomData = romData || (typeof window !== 'undefined' ? (window.ROM_BUFFER || window.ROM_DATA) : null);

      if (!canvas && typeof document !== 'undefined' && document.createElement) {
        canvas = document.createElement('canvas');
        canvas.width = 240;
        canvas.height = 160;
      }

      var GBAClass = (typeof window !== 'undefined' && window.GameBoyAdvance) ? window.GameBoyAdvance : null;
      if (!GBAClass) {
        console.error('[GBA CORE] GameBoyAdvance class not found!');
        return;
      }

      try {
        gba = new GBAClass();
        gba.setCanvas(canvas);
        gba.setRom(targetRomData);
      } catch (e) {
        console.error('[GBA CORE] 初始化内核失败:', e);
        return;
      }

      if (gba.audio) {
        gba.audio.setMute(isMute);
        if (!isMute) {
          gba.audio.writeEnable(1);
        }
      }

      // 秒开穿透步进：仅用 START 脉冲穿透版权声明页（580 帧稳定停靠在白底全彩《Pokémon PINBALL》主标题）
      for (var f = 1; f <= 580; f++) {
        if (f <= 500 && (f % 40 < 15)) {
          gba.keypad.currentDown &= ~(1 << gba.keypad.START);
        } else {
          gba.keypad.currentDown = 0x03FF;
        }
        gba.step();
      }
      if (gba.keypad) {
        gba.keypad.currentDown = 0x03FF;
      }

      coreInstance._gba = gba;
      if (hostCallbacks && typeof hostCallbacks.onReady === 'function') {
        hostCallbacks.onReady();
      }
    },

    init: function(gameCanvas) {
      if (gameCanvas && gameCanvas.id !== 'screen') canvas = gameCanvas;
      coreInstance.boot(window.ROM_DATA || window.ROM_BUFFER, {
        onReady: function() {
          if (animFrameId) cancelAnimationFrame(animFrameId);
          function loop() {
            coreInstance.tick();
            animFrameId = requestAnimationFrame(loop);
          }
          loop();
        }
      });
    },

    reset: function() {
      if (!gba) return;
      if (targetRomData) {
        gba.setRom(targetRomData);
      }
      if (gba.keypad) {
        gba.keypad.currentDown = 0x03FF;
      }
      if (gba.audio && !isMute) {
        gba.audio.writeEnable(1);
      }
      holdBuffers = {};
      userPressed = {};
      for (var f = 1; f <= 580; f++) {
        if (f <= 500 && (f % 40 < 15)) {
          gba.keypad.currentDown &= ~(1 << gba.keypad.START);
        } else {
          gba.keypad.currentDown = 0x03FF;
        }
        gba.step();
      }
      if (gba.keypad) {
        gba.keypad.currentDown = 0x03FF;
      }
    },

    tick: function() {
      if (!gba) return;
      try {
        // 处理按键缓冲防漏帧 (8 帧维持)
        for (var k in holdBuffers) {
          if (holdBuffers.hasOwnProperty(k)) {
            if (holdBuffers[k] > 0) {
              holdBuffers[k]--;
              if (holdBuffers[k] <= 0 && !userPressed[k]) {
                var idx = mapButtonToGbaKey(k);
                if (idx >= 0) {
                  gba.keypad.currentDown |= (1 << idx);
                }
              }
            }
          }
        }

        // 持续守护内核音频使能
        if (!isMute && gba && gba.audio && !gba.audio.enabled) {
          gba.audio.writeEnable(1);
        }

        var steps = Math.max(1, Math.min(speedMultiplier, 3));
        for (var s = 0; s < steps; s++) {
          gba.step();
        }
      } catch (err) {}
    },

    // 标准按键输入分发接口 (8 帧触控防漏缓冲 + Active-Low 电平)
    setButton: function(btnId, pressed) {
      activateAudio();
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");

      // START 键注入 A 键确认双保险
      if (norm === 'start') {
        if (pressed) {
          userPressed['start'] = true;
          holdBuffers['start'] = 8;
          userPressed['a'] = true;
          holdBuffers['a'] = 8;
          gba.keypad.currentDown &= ~(1 << gba.keypad.START);
          gba.keypad.currentDown &= ~(1 << gba.keypad.A);
        } else {
          userPressed['start'] = false;
          userPressed['a'] = false;
          if (holdBuffers['start'] <= 0) {
            gba.keypad.currentDown |= (1 << gba.keypad.START);
          }
          if (holdBuffers['a'] <= 0) {
            gba.keypad.currentDown |= (1 << gba.keypad.A);
          }
        }
        return;
      }

      var keyIdx = mapButtonToGbaKey(norm);
      if (keyIdx >= 0 && gba && gba.keypad) {
        if (pressed) {
          userPressed[norm] = true;
          holdBuffers[norm] = 8;
          gba.keypad.currentDown &= ~(1 << keyIdx);
        } else {
          userPressed[norm] = false;
          if (!holdBuffers[norm] || holdBuffers[norm] <= 0) {
            gba.keypad.currentDown |= (1 << keyIdx);
          }
        }
      }
    },

    buttonDown: function(btnId) {
      coreInstance.setButton(btnId, true);
    },

    buttonUp: function(btnId) {
      coreInstance.setButton(btnId, false);
    },

    setSpeed: function(mul) {
      speedMultiplier = mul || 1;
    },

    setSpeedMultiplier: function(mul) {
      speedMultiplier = mul || 1;
    },

    isMuted: function() {
      return isMute;
    },

    isMute: function() {
      return isMute;
    },

    setMuted: function(mute) {
      coreInstance.setMute(mute);
    },

    toggleMute: function() {
      coreInstance.setMute(!isMute);
      return isMute;
    },

    setMute: function(mute) {
      isMute = !!mute;
      try {
        localStorage.setItem('pokemon-pinball-rs-gba_mute', isMute ? 'true' : 'false');
        localStorage.setItem('ggemu_mute', isMute ? 'true' : 'false');
      } catch (e) {}
      if (gba && gba.audio && gba.audio.setMute) {
        gba.audio.setMute(isMute);
      }
      if (!isMute) {
        activateAudio();
      }
    },

    exportState: function() {
      if (!gba) return null;
      try {
        var rawState = gba.freeze();
        var jsonStr = JSON.stringify(rawState);
        var LZ = (typeof window !== 'undefined' && window.LZString) ? window.LZString : (typeof require !== 'undefined' ? require('../handheld/lzstring.js') : null);
        if (LZ && typeof LZ.compressToUTF16 === 'function') {
          return LZ.compressToUTF16(jsonStr);
        }
        return jsonStr;
      } catch (e) {
        console.error('存档导出失败:', e);
        return null;
      }
    },

    importState: function(compressed) {
      if (!gba || !compressed) return false;
      try {
        var rawState = null;
        if (typeof compressed === 'object') {
          rawState = compressed;
        } else {
          var jsonStr = compressed;
          var LZ = (typeof window !== 'undefined' && window.LZString) ? window.LZString : (typeof require !== 'undefined' ? require('../handheld/lzstring.js') : null);
          if (LZ && typeof LZ.decompressFromUTF16 === 'function') {
            try {
              var decomp = LZ.decompressFromUTF16(compressed);
              if (decomp && (decomp.charAt(0) === '{' || decomp.charAt(0) === '[')) {
                jsonStr = decomp;
              }
            } catch (_) {}
          }
          if (LZ && typeof LZ.decompressFromBase64 === 'function') {
            try {
              var decompB64 = LZ.decompressFromBase64(compressed);
              if (decompB64 && (decompB64.charAt(0) === '{' || decompB64.charAt(0) === '[')) {
                jsonStr = decompB64;
              }
            } catch (_) {}
          }
          var parsed = JSON.parse(jsonStr);
          if (parsed && parsed.state) {
            rawState = parsed.state;
          } else {
            rawState = parsed;
          }
        }
        gba.defrost(rawState);

        // 关键修复：GBA 快照恢复后重新同步音频控制寄存器并全量唤醒 WebAudio (避坑准则第 14、19 条)
        if (gba.audio && !isMute) {
          var io = gba.mmu ? gba.mmu.io : gba.io;
          if (io && io.registers) {
            if (io.SOUNDCNT_LO !== undefined) gba.audio.writeSoundControlLo(io.registers[io.SOUNDCNT_LO >> 1]);
            if (io.SOUNDCNT_HI !== undefined) gba.audio.writeSoundControlHi(io.registers[io.SOUNDCNT_HI >> 1]);
          }
          gba.audio.writeEnable(1);
          if (gba.audio.context && gba.audio.context.state !== "running") {
            gba.audio.context.resume().catch(function() {});
          }
        }
        return true;
      } catch (e) {
        console.error('存档读入失败:', e);
        return false;
      }
    },

    connectRecordingAudio: function(destNode) {
      activateAudio();
      if (!gba || !gba.audio) return null;

      if (!destNode && typeof AudioContext !== "undefined" && gba.audio.context) {
        if (!recAudioDest) {
          recAudioDest = gba.audio.context.createMediaStreamDestination();
        }
        destNode = recAudioDest;
      }

      if (gba.audio.connectRecordingAudio && destNode) {
        gba.audio.connectRecordingAudio(destNode);
      }

      if (destNode && destNode.stream) {
        var tracks = destNode.stream.getAudioTracks();
        if (tracks && tracks.length > 0) {
          return tracks[0];
        }
      }
      return null;
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,
    audioDiag: function() {
      return {
        isMute: isMute,
        hasGba: !!gba,
        hasAudio: !!(gba && gba.audio),
        ctxState: (gba && gba.audio && gba.audio.context) ? gba.audio.context.state : "none",
        enabled: (gba && gba.audio) ? gba.audio.enabled : false
      };
    },

    destroy: function() {
      if (animFrameId) {
        cancelAnimationFrame(animFrameId);
        animFrameId = null;
      }
      if (gba) {
        if (gba.audio && gba.audio.clear) gba.audio.clear();
        gba = null;
      }
    }
  };

  if (typeof window !== 'undefined') {
    window.GGEMU_CORE = coreInstance;
    window.GBA_CORE = coreInstance;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = coreInstance;
  }
})();
