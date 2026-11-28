// 官方正统 32 位经典模拟经营神作《牧场物语：矿石镇的伙伴们 女孩篇 中文版》掌机驱动
// 遵循 AGENTS.md 规范：红球摇杆 + 钻石四键（交谈/农具/口哨/奔跑）+ 32768 环形缓冲区音频 + 59s 立体声录屏分流
(function() {
  'use strict';

  var gba = null;
  var canvas = null;
  var isMute = false;
  var speedMultiplier = 1;
  var recAudioDest = null;
  var hostCallbacks = null;

  // 8 帧防漏缓冲计数器 (仅用于 SELECT / START 胶囊功能键)
  var selectHoldFrames = 0;
  var startHoldFrames = 0;

  // 时间积分平滑推进：消除帧率波动导致的音频欠载卡顿
  var timeAccumulator = 0;
  var FRAME_DURATION = 1000 / 59.7275; // ~16.7431ms
  var MAX_STEPS_PER_TICK = 4;

  // 1. 初始化掌机按键配置与布局 (严格遵循 diamond 钻石四键规范，GBA 宽屏紧凑自适应，中文胶囊键)
  var padConfig = {
    name: '牧场物语矿石镇女孩',
    layout: 'diamond',
    stick: true,
    layoutConfig: {
      screenInset: 22,
      bezelInset: 10,
      bezelAbove: 72,
      band: 48,
      topPad: 14
    },
    // 人机工效设计：
    // 正下方黄色 B 键：交谈 / 拾取 / 调查 / 确认 (GBA 原生 A 键)
    // 正右方红色 A 键：使用背包农具 / 取消 (GBA 原生 B 键)
    // 正上方绿色 X 键：口哨唤马犬 / 快捷键 (GBA 原生 L 键)
    // 正左方蓝色 Y 键：奔跑加速 (GBA 原生 R 键)
    actions: [
      { id: 'btn-b', key: 'B', label: '交谈', sub: '拾取', color: 'yellow' },
      { id: 'btn-a', key: 'A', label: '农具', sub: '取消', color: 'red' },
      { id: 'btn-x', key: 'X', label: '口哨', sub: '快捷', color: 'green' },
      { id: 'btn-y', key: 'Y', label: '奔跑', sub: '加速', color: 'blue' }
    ],
    capsules: [
      { id: 'btn-select', label: '选择' },
      { id: 'btn-start', label: '开始' }
    ]
  };

  // 2. 键位映射表 (前缀规整化，映射至 GBA 硬件键位索引)
  function mapButtonToGbaKey(rawBtnId) {
    if (!gba || !gba.keypad) return -1;
    var norm = String(rawBtnId || "").toLowerCase().replace(/^btn-/, "");
    switch (norm) {
      case 'up': return gba.keypad.UP;
      case 'down': return gba.keypad.DOWN;
      case 'left': return gba.keypad.LEFT;
      case 'right': return gba.keypad.RIGHT;
      // 正下方黄色 B 键 -> 交谈 / 拾取 / 菜单确认 (GBA 原生 A 键)
      case 'b': return gba.keypad.A;
      // 正右方红色 A 键 -> 使用背包农具 / 菜单取消 (GBA 原生 B 键)
      case 'a': return gba.keypad.B;
      // 正上方绿色 X 键 -> 口哨唤马犬 / 道具快捷键 (GBA 原生 L 键)
      case 'x': return gba.keypad.L;
      // 正左方蓝色 Y 键 -> 奔跑加速 (GBA 原生 R 键)
      case 'y': return gba.keypad.R;
      // 顶部肩键
      case 'l': return gba.keypad.L;
      case 'r': return gba.keypad.R;
      // 经典胶囊键
      case 'select': return gba.keypad.SELECT;
      case 'start': return gba.keypad.START;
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
      gba.audio.enabled = true;
    }

    // 播放 1 个采样的静音 BufferSource，强制激活移动端 WebKit 底层硬件通电
    if (ctx && audioPrimes < 5) {
      audioPrimes++;
      try {
        var dummy = ctx.createBufferSource();
        dummy.buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
        dummy.connect(ctx.destination);
        dummy.start(0);
      } catch (_) {}
    }

    if (recAudioDest && gba.audio.connectRecordingAudio) {
      gba.audio.connectRecordingAudio(recAudioDest);
    }
  }

  // 绑定全手势捕获破冰
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    ["touchstart", "touchend", "touchmove", "click", "keydown", "mousedown"].forEach(function(evt) {
      document.addEventListener(evt, activateAudio, { capture: true, passive: true });
    });
  }

  // 4. 高性能抗卡顿音频流水线增强与时钟断层自愈
  function enhanceAudioPipeline(emulator) {
    if (!emulator || !emulator.audio) return;
    var audio = emulator.audio;
    if (audio._enhanced) return;
    audio._enhanced = true;

    // 扩充至 32768 采样大容量环形缓冲区 (覆盖 ~1 秒音频，杜绝环形卷绕溢出)
    var NEW_BUFFER_SIZE = 32768;
    audio.maxSamples = NEW_BUFFER_SIZE;
    audio.sampleMask = NEW_BUFFER_SIZE - 1;
    audio.buffers = [new Float32Array(NEW_BUFFER_SIZE), new Float32Array(NEW_BUFFER_SIZE)];
    audio.samplePointer = 0;
    audio.outputPointer = 0;

    var targetWatermark = 4096; // 目标健康水位
    var lastLeft = 0;
    var lastRight = 0;

    // 接管 audioProcess 核心回调 (动态重采样 + 线性插值 + 软衰减)
    audio.audioProcess = function(audioProcessingEvent) {
      var left = audioProcessingEvent.outputBuffer.getChannelData(0);
      var right = audioProcessingEvent.outputBuffer.getChannelData(1);
      var bufLen = audioProcessingEvent.outputBuffer.length;

      if (!this.masterEnable || isMute) {
        for (var k = 0; k < bufLen; ++k) {
          left[k] = 0;
          right[k] = 0;
        }
        return;
      }

      var o = this.outputPointer;
      var sp = this.samplePointer;
      var available = (sp - (o | 0)) & this.sampleMask;

      // 动态自适应重采样速率控制 (Dynamic Rate Control，防抖平滑)
      var baseRatio = this.sampleRate / (this.context ? this.context.sampleRate : 48000);
      var dynamicRatio = baseRatio;
      if (available < targetWatermark * 0.4) {
        dynamicRatio = baseRatio * 0.99;
      } else if (available > targetWatermark * 1.6) {
        dynamicRatio = baseRatio * 1.01;
      }

      for (var i = 0; i < bufLen; ++i, o += dynamicRatio) {
        if (o >= this.maxSamples) {
          o -= this.maxSamples;
        }

        var curAvailable = (sp - (o | 0)) & this.sampleMask;
        if (curAvailable < 2) {
          // 缓冲区枯竭时软衰减守护，杜绝粗暴填零产生刺耳咔哒爆音
          lastLeft *= 0.92;
          lastRight *= 0.92;
          left[i] = lastLeft;
          right[i] = lastRight;
          continue;
        }

        // 高质量双通道线性插值取样 (消除高频混叠毛刺)
        var idx0 = o | 0;
        var frac = o - idx0;
        var idx1 = (idx0 + 1) & this.sampleMask;

        var l0 = this.buffers[0][idx0];
        var l1 = this.buffers[0][idx1];
        var r0 = this.buffers[1][idx0];
        var r1 = this.buffers[1][idx1];

        lastLeft = l0 + frac * (l1 - l0);
        lastRight = r0 + frac * (r1 - r0);

        left[i] = lastLeft;
        right[i] = lastRight;
      }

      this.outputPointer = o;
    };

    // 重写 updateTimers：防止读档时钟跳跃引发递归死循环 Maximum call stack size exceeded
    audio.updateTimers = function() {
      var cycles = this.cpu.cycles;
      if (!this.enabled) return;

      // 时钟断层自愈对齐：若时间戳严重滞后于当前 CPU 周期，直接快进对齐，杜绝死循环
      var ONE_FRAME_CYCLES = 280896;
      if (this.nextEvent < cycles - ONE_FRAME_CYCLES) this.nextEvent = cycles;
      if (this.nextSample < cycles - ONE_FRAME_CYCLES) this.nextSample = cycles;
      if (this.channel4 && this.channel4.next < cycles - ONE_FRAME_CYCLES) this.channel4.next = cycles;
      if (this.channel3Next < cycles - ONE_FRAME_CYCLES) this.channel3Next = cycles;

      var loopLimit = 32;
      while (loopLimit-- > 0) {
        if (cycles < this.nextEvent && cycles < this.nextSample) break;

        if (cycles >= this.nextEvent) {
          this.nextEvent = Infinity;
          if (this.squareChannels[0].playing) this.updateSquareChannel(this.squareChannels[0], cycles);
          if (this.squareChannels[1].playing) this.updateSquareChannel(this.squareChannels[1], cycles);

          if (this.enableChannel3 && this.playingChannel3) {
            if (cycles >= this.channel3Next) {
              if (this.channel3Write) {
                var sample = this.waveData[this.channel3Pointer >> 1];
                this.channel3Sample = (((sample >> ((this.channel3Pointer & 1) << 2)) & 0xF) - 0x8) / 8;
                this.channel3Pointer = (this.channel3Pointer + 1);
                if (this.channel3Dimension && this.channel3Pointer >= 64) this.channel3Pointer -= 64;
                else if (!this.channel3Bank && this.channel3Pointer >= 32) this.channel3Pointer -= 32;
                else if (this.channel3Pointer >= 64) this.channel3Pointer -= 32;
              }
              this.channel3Next += this.channel3Interval;
              if (this.channel3Interval && this.nextEvent > this.channel3Next) this.nextEvent = this.channel3Next;
            }
            if (this.channel3Timed && cycles >= this.channel3End) this.playingChannel3 = false;
          }

          if (this.enableChannel4 && this.playingChannel4) {
            if (this.channel4.timed && cycles >= this.channel4.end) this.playingChannel4 = false;
            else {
              if (cycles >= this.channel4.next) {
                this.channel4.lfsr >>= 1;
                var sample4 = this.channel4.lfsr & 1;
                this.channel4.lfsr |= (((this.channel4.lfsr >> 1) & 1) ^ sample4) << (this.channel4.width - 1);
                this.channel4.next += this.channel4.interval;
                this.channel4.sample = (sample4 - 0.5) * 2 * this.channel4.volume;
              }
              this.updateEnvelope(this.channel4, cycles);
              if (this.nextEvent > this.channel4.next) this.nextEvent = this.channel4.next;
              if (this.channel4.timed && this.nextEvent > this.channel4.end) this.nextEvent = this.channel4.end;
            }
          }
        }

        if (cycles >= this.nextSample) {
          this.sample();
          this.nextSample += this.sampleInterval;
        }
        this.nextEvent = Math.ceil(this.nextEvent);
      }

      if (this.nextSample < cycles) this.nextSample = cycles;
      if (this.nextEvent < cycles) this.nextEvent = cycles;
    };
  }

  // 5. 音频系统深度同步与硬件寄存器原子重放 (读档后彻底杜绝变调、卡顿与静音)
  function resyncAudioState(emulator) {
    if (!emulator || !emulator.audio) return;
    var audio = emulator.audio;
    enhanceAudioPipeline(emulator);

    var io = emulator.io;
    var regs = io ? io.registers : null;

    // 1. 原子清空环形缓冲区与 FIFO，预置理想水位防抖
    var targetWatermark = 4096;
    audio.samplePointer = targetWatermark;
    audio.outputPointer = 0;
    if (audio.buffers && audio.buffers[0] && audio.buffers[1]) {
      audio.buffers[0].fill(0);
      audio.buffers[1].fill(0);
    }
    audio.fifoA = [];
    audio.fifoB = [];
    audio.fifoASample = 0;
    audio.fifoBSample = 0;

    // 2. 重新绑定 Direct Sound 的 DMA 通道 (恢复 DMA 传输)
    if (emulator.irq && emulator.irq.dma && emulator.mmu) {
      for (var d = 0; d < emulator.irq.dma.length; d++) {
        var dmaInfo = emulator.irq.dma[d];
        if (dmaInfo && dmaInfo.enable && io) {
          if (dmaInfo.dest === (emulator.mmu.BASE_IO | io.FIFO_A_LO)) {
            audio.dmaA = d;
            dmaInfo.dstControl = 2;
          } else if (dmaInfo.dest === (emulator.mmu.BASE_IO | io.FIFO_B_LO)) {
            audio.dmaB = d;
            dmaInfo.dstControl = 2;
          }
        }
      }
    }

    // 3. 完整重放所有音频硬件寄存器 (恢复 PSG 与 Direct Sound 混音)
    if (regs && io) {
      try {
        var sndX = regs[io.SOUNDCNT_X >> 1] || 0;
        audio.writeEnable(sndX & 0x0080);

        var sndLo = regs[io.SOUNDCNT_LO >> 1] || 0;
        audio.writeSoundControlLo(sndLo & 0xFF77);
        var sndHi = regs[io.SOUNDCNT_HI >> 1] || 0;
        audio.writeSoundControlHi(sndHi & 0xFF0F);

        audio.writeSquareChannelSweep(0, regs[io.SOUND1CNT_LO >> 1] || 0);
        audio.writeSquareChannelDLE(0, regs[io.SOUND1CNT_HI >> 1] || 0);
        audio.writeSquareChannelFC(0, regs[io.SOUND1CNT_X >> 1] || 0);

        audio.writeSquareChannelDLE(1, regs[io.SOUND2CNT_LO >> 1] || 0);
        audio.writeSquareChannelFC(1, regs[io.SOUND2CNT_HI >> 1] || 0);

        audio.writeChannel3Lo(regs[io.SOUND3CNT_LO >> 1] || 0);
        audio.writeChannel3Hi(regs[io.SOUND3CNT_HI >> 1] || 0);
        audio.writeChannel3X(regs[io.SOUND3CNT_X >> 1] || 0);

        audio.writeChannel4LE(regs[io.SOUND4CNT_LO >> 1] || 0);
        audio.writeChannel4FC(regs[io.SOUND4CNT_HI >> 1] || 0);

        for (var w = 0; w < 4; w++) {
          var wOffsetLo = io.WAVE_RAM0_LO + w * 4;
          var wOffsetHi = wOffsetLo + 2;
          audio.writeWaveData(wOffsetLo - io.WAVE_RAM0_LO, regs[wOffsetLo >> 1] || 0, 2);
          audio.writeWaveData(wOffsetHi - io.WAVE_RAM0_LO, regs[wOffsetHi >> 1] || 0, 2);
        }
      } catch (e) {
        console.warn("重放声音寄存器时遇到非致命警告:", e);
      }
    }

    // 4. 对齐音频时钟为未来基准，杜绝采样补发风暴
    var curCycles = emulator.cpu ? emulator.cpu.cycles : 0;
    audio.nextEvent = curCycles + 1024;
    audio.nextSample = curCycles + (audio.sampleInterval || 377);
    if (audio.channel4) audio.channel4.next = curCycles + (audio.channel4.interval || 32);
    audio.channel3Next = curCycles + (audio.channel3Interval || 100);
    audio.enabled = !isMute;

    if (audio.context && !isMute && audio.jsAudio) {
      try {
        audio.jsAudio.connect(audio.context.destination);
      } catch (_) {}
    }
  }

  // 6. 秒开穿透步进函数 (160 帧预热直达女孩篇全彩大标题)
  function fastForwardToTitle(emulator) {
    if (!emulator) return;
    try {
      for (var f = 0; f < 160; f++) {
        // 在第 60 帧和第 120 帧轻按 START 穿透商标 Logo
        if (f === 60 || f === 120) {
          emulator.keypad.currentDown &= ~(1 << emulator.keypad.START);
        } else {
          emulator.keypad.currentDown |= (1 << emulator.keypad.START);
        }
        emulator.step();
      }
      emulator.keypad.currentDown = 0x03FF;
    } catch (e) {
      console.warn("秒开穿透遇到异常:", e);
    }
  }

  // 6. 统一核心驱动接口暴露 (GGEMU_CORE 标准协议)
  var coreInstance = {
    pad: padConfig,

    source: function() {
      return canvas;
    },

    video: function() {
      return { w: 240, h: 160 };
    },

    boot: function(romData, host) {
      hostCallbacks = host || {};

      // 准备离屏/主画布
      if (!canvas && typeof document !== 'undefined' && document.createElement) {
        canvas = document.createElement('canvas');
        canvas.width = 240;
        canvas.height = 160;
      }

      // 实例化 GBA 引擎
      if (!gba) {
        gba = new window.GameBoyAdvance();
        if (canvas) {
          gba.setCanvas(canvas);
        }
      }

      function onRomBufferReady(buf) {
        try {
          gba.setRom(buf);
          enhanceAudioPipeline(gba);
          fastForwardToTitle(gba);
          if (hostCallbacks && typeof hostCallbacks.onReady === 'function') {
            hostCallbacks.onReady();
          }
          console.log('牧场物语：矿石镇女孩篇 模拟引擎初始化成功，准备就绪');
        } catch (err) {
          console.error('加载女孩篇 ROM 失败:', err);
        }
      }

      if (window.ROM_BUFFER) {
        onRomBufferReady(window.ROM_BUFFER);
      } else if (window.ROM_READY && typeof window.ROM_READY.then === 'function') {
        window.ROM_READY.then(onRomBufferReady).catch(function(e) {
          console.error('ROM_READY rejected:', e);
        });
      } else {
        var timer = setInterval(function() {
          if (window.ROM_BUFFER) {
            clearInterval(timer);
            onRomBufferReady(window.ROM_BUFFER);
          }
        }, 30);
      }
    },

    tick: function(dt) {
      if (!gba) return;

      // 8 帧防漏缓冲递减推进
      if (selectHoldFrames > 0) {
        selectHoldFrames--;
        if (selectHoldFrames === 0 && gba.keypad) {
          gba.keypad.currentDown |= (1 << gba.keypad.SELECT);
        }
      }
      if (startHoldFrames > 0) {
        startHoldFrames--;
        if (startHoldFrames === 0 && gba.keypad) {
          gba.keypad.currentDown |= (1 << gba.keypad.START);
        }
      }

      // 核心时钟锁相平滑帧推进 (严格对齐 59.7275 FPS)
      var delta = Math.min(Number(dt) || 16.7, 100) * speedMultiplier;
      timeAccumulator += delta;

      var stepCount = 0;
      while (timeAccumulator >= FRAME_DURATION && stepCount < MAX_STEPS_PER_TICK * speedMultiplier) {
        gba.step();
        timeAccumulator -= FRAME_DURATION;
        stepCount++;
      }

      if (timeAccumulator > FRAME_DURATION * 2) {
        timeAccumulator = 0;
      }
    },

    setButton: function(btnId, isPressed) {
      if (!gba || !gba.keypad) return;
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
      var keyIndex = mapButtonToGbaKey(btnId);
      if (keyIndex < 0) return;

      // SELECT 与 START 胶囊功能键 8 帧防漏缓冲处理
      if (norm === 'select') {
        if (isPressed) {
          selectHoldFrames = 8;
          gba.keypad.currentDown &= ~(1 << gba.keypad.SELECT);
        } else if (selectHoldFrames <= 0) {
          gba.keypad.currentDown |= (1 << gba.keypad.SELECT);
        }
      } else if (norm === 'start') {
        if (isPressed) {
          startHoldFrames = 8;
          gba.keypad.currentDown &= ~(1 << gba.keypad.START);
        } else if (startHoldFrames <= 0) {
          gba.keypad.currentDown |= (1 << gba.keypad.START);
        }
      } else {
        // Active-Low: 0 为按下, 1 为松开
        if (isPressed) {
          gba.keypad.currentDown &= ~(1 << keyIndex);
        } else {
          gba.keypad.currentDown |= (1 << keyIndex);
        }
      }

      if (isPressed && !isMute) {
        activateAudio();
      }
    },

    setSpeed: function(mult) {
      speedMultiplier = Math.max(1, Math.min(Number(mult) || 1, 5));
      console.log('游戏速度设为:', speedMultiplier);
    },

    setSpeedMultiplier: function(mult) {
      this.setSpeed(mult);
    },

    reset: function() {
      if (!gba) return;
      try {
        if (window.ROM_BUFFER) {
          gba.setRom(window.ROM_BUFFER);
          enhanceAudioPipeline(gba);
          gba.keypad.currentDown = 0x03FF;
          fastForwardToTitle(gba);
          if (gba.audio && !isMute) {
            gba.audio.enabled = true;
          }
          console.log('牧场物语：矿石镇女孩篇 一键复位重启成功');
        }
      } catch (e) {
        console.error('复位失败:', e);
      }
    },

    // 标准内核级即时状态导出 (Savestate + SRAM 双保险，高性能纯 JSON 输出)
    exportState: function() {
      if (!gba || typeof gba.freeze !== 'function') return null;
      try {
        var state = gba.freeze();
        var sramB64 = "";
        if (gba.mmu && gba.mmu.save) {
          var buf = gba.mmu.save.buffer || (gba.mmu.save.view && gba.mmu.save.view.buffer);
          if (buf) {
            var bytes = new Uint8Array(buf);
            var bin = "";
            var CHUNK = 8192;
            for (var i = 0; i < bytes.length; i += CHUNK) {
              bin += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + CHUNK, bytes.length)));
            }
            sramB64 = btoa(bin);
          }
        }
        var bundle = {
          version: 2,
          state: state,
          sram: sramB64
        };
        // 外壳 deck/shell.js 会统一使用 LZString 压缩，此处直接导出原始 JSON，杜绝双重耗时压缩
        return JSON.stringify(bundle);
      } catch (e) {
        console.error('即时存档失败:', e);
        return null;
      }
    },

    // 标准内核级即时状态恢复 (时钟断层自愈 + 寄存器重放 + 音频防抖唤醒)
    importState: function(compressed) {
      if (!gba || !compressed) return false;
      try {
        var jsonStr = compressed;
        if (typeof compressed === 'object' && compressed !== null) {
          jsonStr = JSON.stringify(compressed);
        } else if (typeof compressed === 'string') {
          // 兼容解压：外壳已解压的直接是 JSON，若为历史旧版 base64 则安全解压
          if (compressed.charCodeAt(0) !== 123 && compressed.charCodeAt(0) !== 91) {
            if (typeof window !== "undefined" && window.LZString && window.LZString.decompressFromBase64) {
              try {
                var decomp = window.LZString.decompressFromBase64(compressed);
                if (decomp && (decomp.charCodeAt(0) === 123 || decomp.charCodeAt(0) === 91)) {
                  jsonStr = decomp;
                }
              } catch (_) {}
            }
          }
        }

        var parsed = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
        if (!parsed) return false;

        // 兼容单 state 与 bundle 结构
        var realState = parsed.state || parsed;

        // 1. 若包含卡带静态 SRAM，精准还原写回 MMU
        if (parsed.sram && gba.mmu && gba.mmu.save) {
          try {
            var rawBin = atob(parsed.sram);
            var sramBytes = new Uint8Array(rawBin.length);
            for (var s = 0; s < rawBin.length; s++) sramBytes[s] = rawBin.charCodeAt(s);
            var destBuf = gba.mmu.save.buffer || (gba.mmu.save.view && gba.mmu.save.view.buffer);
            if (destBuf) {
              new Uint8Array(destBuf).set(sramBytes);
            }
          } catch (_) {}
        }

        // 2. 核心运行态反冻结
        gba.defrost(realState);

        // 3. 声音硬件寄存器重放、DMA 重绑定与环形缓冲区防抖对齐
        resyncAudioState(gba);

        // 4. 重置主循环时间积分器，杜绝读档后突发追帧掉帧卡顿
        timeAccumulator = 0;

        activateAudio();
        console.log('即时读档成功，对局已完美回滚至保存状态');
        return true;
      } catch (e) {
        console.error('即时读档失败:', e);
        return false;
      }
    },

    saveState: function() {
      return coreInstance.exportState();
    },

    loadState: function(compressed) {
      return coreInstance.importState(compressed);
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,

    isMuted: function() {
      return isMute;
    },

    setMute: function(mute) {
      isMute = !!mute;
      if (!gba || !gba.audio) return;
      if (isMute) {
        gba.audio.enabled = false;
      } else {
        gba.audio.enabled = true;
        activateAudio();
      }
    },

    connectRecordingAudio: function(destNode) {
      if (destNode) {
        recAudioDest = destNode;
      }
      activateAudio();
      if (gba && gba.audio && gba.audio.connectRecordingAudio) {
        try {
          var track = gba.audio.connectRecordingAudio(destNode);
          if (track) return track;
        } catch (_) {}
      }
      if (gba && gba.audio && gba.audio.context) {
        var ctx = gba.audio.context;
        if (!recAudioDest) {
          recAudioDest = ctx.createMediaStreamDestination();
        }
        if (gba.audio.jsAudio) {
          try {
            gba.audio.jsAudio.connect(recAudioDest);
          } catch (_) {}
        }
        if (recAudioDest.stream && recAudioDest.stream.getAudioTracks().length > 0) {
          return recAudioDest.stream.getAudioTracks()[0];
        }
      }
      return null;
    }
  };

  window.GGEMU_CORE = coreInstance;
})();
