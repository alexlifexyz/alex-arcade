// 超级玛丽世界巡游 - WebAudio 多国乐器实时 PCM 音序与音效合成引擎
// 支持：节拍锁定 8 国乐器无缝秒切 / 59s 录屏音轨直连 / 四重硬件静音锁 / iOS 静音键穿透
(function (global) {
  "use strict";

  var SAMPLE_RATE = 44100;
  var BUF_SAMPLES = 2048;

  var audioCtx = null;
  var scriptNode = null;
  var masterGain = null;
  var recDest = null;
  var iosSilentEl = null;

  var isMuted = false;
  var isPaused = false;
  var isPlayingBgm = false;
  var speedMult = 1;
  var countryIndex = 0;

  // 124 BPM -> 每个 16 分音符约 0.121s
  var STEP_SEC = 0.121;
  var stepTimer = 0;
  var stepIdx = 0;

  // 64 步经典欢快冒险主旋律 (MIDI 音高，0 表示休止)
  // 配合动态调式映射，切国家时保持节奏连续不卡拍
  var MELODY_64 = [
    76, 76,  0, 76,   0, 72, 76,  0,
    79,  0,  0,  0,  67,  0,  0,  0,
    72,  0,  0, 67,   0,  0, 64,  0,
     0, 69,  0, 71,   0, 70, 69,  0,
    67, 76, 79, 81,   0, 77, 79,  0,
    76,  0, 72, 74,  71,  0,  0,  0,
    72,  0, 76, 79,  81,  0, 79, 76,
    74, 72, 74, 76,  72,  0,  0,  0
  ];

  // 低音贝斯与律动线 (MIDI)
  var BASS_64 = [
    48,  0, 55,  0,  48,  0, 55,  0,
    43,  0, 55,  0,  43,  0, 47,  0,
    48,  0, 52,  0,  43,  0, 47,  0,
    45,  0, 52,  0,  43,  0, 50,  0,
    41,  0, 48,  0,  43,  0, 55,  0,
    48,  0, 52,  0,  43,  0, 47,  0,
    41,  0, 48,  0,  45,  0, 52,  0,
    43,  0, 55,  0,  48,  0,  0,  0
  ];

  // 8 个国家的代码顺序，需与 MWT_COUNTRIES.list 对齐
  var COUNTRY_IDS = ["cn", "jp", "eg", "fr", "ru", "mx", "in", "us"];

  // 当前发音器状态
  var melVoice = { freq: 0, targetFreq: 0, phase: 0, phase2: 0, env: 0, age: 0, active: false };
  var bassVoice = { freq: 0, phase: 0, env: 0, age: 0, active: false };
  var drumVoice = { kind: 0, env: 0, pitch: 120, phase: 0, noiseSeed: 13579 };

  // 并发音效池（最多 6 声部）
  var sfxVoices = [];

  function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  // 按国家做音阶调式修饰（保持原旋律骨架一眼听出，同时瞬间切出异国味道）
  function mapNoteForCountry(midi, cid) {
    if (!midi) return 0;
    var oct = Math.floor(midi / 12);
    var pc = midi % 12; // C=0, D=2, E=4, F=5, G=7, A=9, B=11
    if (cid === "cn") {
      // 中国五声音阶吸附：F->E, Bb/B->A
      if (pc === 5) pc = 4;
      else if (pc === 10 || pc === 11) pc = 9;
    } else if (cid === "jp") {
      // 日本都节/阴音阶风味：E->Eb, A->Ab, D->Db
      if (pc === 4) pc = 3;
      else if (pc === 9) pc = 8;
      else if (pc === 11) pc = 10;
    } else if (cid === "eg") {
      // 阿拉伯 Hijaz：D->Db, G->G, A->Ab, B->Bb（保留 E 天然大三度，产生经典增二度）
      if (pc === 2) pc = 1;
      else if (pc === 9) pc = 8;
      else if (pc === 11) pc = 10;
    } else if (cid === "ru") {
      // 俄罗斯和声小调：E->Eb, A->Ab
      if (pc === 4) pc = 3;
      else if (pc === 9) pc = 8;
    } else if (cid === "in") {
      // 印度 Bhairav 色彩：D->Db, A->Ab
      if (pc === 2) pc = 1;
      else if (pc === 9) pc = 8;
    }
    return oct * 12 + pc;
  }

  function triggerStep(step) {
    var cid = COUNTRY_IDS[countryIndex % COUNTRY_IDS.length];
    var rawMel = MELODY_64[step];
    var rawBass = BASS_64[step];

    if (rawMel > 0) {
      var mapped = mapNoteForCountry(rawMel, cid);
      var f = midiToFreq(mapped);
      melVoice.targetFreq = f;
      if (cid === "in") {
        // 西塔琴经典上滑音
        melVoice.freq = f * 0.89;
      } else if (cid === "cn" && (step % 4 === 2)) {
        // 古筝小倚音
        melVoice.freq = f * 0.94;
      } else {
        melVoice.freq = f;
      }
      melVoice.env = 1.0;
      melVoice.age = 0;
      melVoice.active = true;
    }

    if (rawBass > 0) {
      var bMapped = mapNoteForCountry(rawBass, cid);
      bassVoice.freq = midiToFreq(bMapped);
      bassVoice.env = 1.0;
      bassVoice.age = 0;
      bassVoice.active = true;
    }

    // 各国特色打击乐节奏型
    var mod4 = step % 4;
    var mod8 = step % 8;
    if (cid === "cn") {
      if (mod8 === 0) { drumVoice.kind = 1; drumVoice.env = 0.95; drumVoice.pitch = 95; }
      else if (mod8 === 4) { drumVoice.kind = 2; drumVoice.env = 0.7; drumVoice.pitch = 320; }
    } else if (cid === "jp") {
      if (mod8 === 0 || mod8 === 6) { drumVoice.kind = 1; drumVoice.env = 1.0; drumVoice.pitch = 78; }
      else if (mod4 === 2) { drumVoice.kind = 3; drumVoice.env = 0.55; drumVoice.pitch = 520; }
    } else if (cid === "eg") {
      // 达布卡手鼓 咚-哒-咚-哒-哒
      if (mod8 === 0 || mod8 === 3) { drumVoice.kind = 1; drumVoice.env = 0.9; drumVoice.pitch = 115; }
      else if (mod8 === 2 || mod8 === 5 || mod8 === 7) { drumVoice.kind = 2; drumVoice.env = 0.65; drumVoice.pitch = 420; }
    } else if (cid === "fr") {
      if (mod4 === 0) { drumVoice.kind = 1; drumVoice.env = 0.55; drumVoice.pitch = 100; }
      else if (mod4 === 2) { drumVoice.kind = 2; drumVoice.env = 0.38; drumVoice.pitch = 480; }
    } else if (cid === "ru") {
      if (mod4 === 0) { drumVoice.kind = 1; drumVoice.env = 0.9; drumVoice.pitch = 88; }
      else if (mod4 === 2) { drumVoice.kind = 2; drumVoice.env = 0.72; drumVoice.pitch = 380; }
    } else if (cid === "mx") {
      if (mod8 === 0 || mod8 === 3 || mod8 === 6) { drumVoice.kind = 1; drumVoice.env = 0.8; drumVoice.pitch = 108; }
      else if (mod4 === 2) { drumVoice.kind = 2; drumVoice.env = 0.6; drumVoice.pitch = 460; }
    } else if (cid === "in") {
      // 塔布拉弹性滑音鼓
      if (mod8 === 0 || mod8 === 4) { drumVoice.kind = 4; drumVoice.env = 0.95; drumVoice.pitch = 155; }
      else if (mod4 === 2) { drumVoice.kind = 2; drumVoice.env = 0.6; drumVoice.pitch = 500; }
    } else {
      // 美国摇摆爵士踩镲 + 底鼓
      if (mod8 === 0 || mod8 === 4) { drumVoice.kind = 1; drumVoice.env = 0.8; drumVoice.pitch = 92; }
      else if (mod8 === 2 || mod8 === 5 || mod8 === 7) { drumVoice.kind = 2; drumVoice.env = 0.48; drumVoice.pitch = 700; }
    }
  }

  function fastNoise(voice) {
    voice.noiseSeed = (voice.noiseSeed * 1664525 + 1013904223) >>> 0;
    return ((voice.noiseSeed >>> 16) / 32768) - 1;
  }

  function sampleMelody(cid, sr, dt) {
    if (!melVoice.active || melVoice.env < 0.002) return 0;
    melVoice.age += dt;

    // 滑音回位
    if (melVoice.freq < melVoice.targetFreq) {
      melVoice.freq += (melVoice.targetFreq - melVoice.freq) * (cid === "in" ? 0.0022 : 0.005);
    }

    var f = melVoice.freq;
    if (cid === "ru") {
      // 巴拉莱卡高速轮指包络调制
      var trem = 0.58 + 0.42 * Math.sin(melVoice.age * 78);
      melVoice.phase = (melVoice.phase + f * dt) % 1;
      var tri = 1 - 4 * Math.abs(Math.round(melVoice.phase - 0.25) - (melVoice.phase - 0.25));
      var saw = 2 * melVoice.phase - 1;
      melVoice.env *= Math.exp(-dt * 4.5);
      return (tri * 0.55 + saw * 0.45) * melVoice.env * trem * 0.24;
    }

    if (cid === "fr") {
      // 法式手风琴双音微失谐 (Musette)
      melVoice.phase = (melVoice.phase + f * dt) % 1;
      melVoice.phase2 = (melVoice.phase2 + f * 1.0075 * dt) % 1;
      var w1 = Math.sin(melVoice.phase * Math.PI * 2) * 0.5 + (melVoice.phase < 0.5 ? 0.35 : -0.35);
      var w2 = Math.sin(melVoice.phase2 * Math.PI * 2) * 0.5 + (melVoice.phase2 < 0.5 ? 0.35 : -0.35);
      melVoice.env *= Math.exp(-dt * 3.2);
      return (w1 + w2) * 0.5 * melVoice.env * 0.22;
    }

    if (cid === "mx") {
      // 玛利亚奇小号双声部 (主音 + 大三度上和声)
      melVoice.phase = (melVoice.phase + f * dt) % 1;
      melVoice.phase2 = (melVoice.phase2 + f * 1.2599 * dt) % 1;
      var br1 = Math.sin(melVoice.phase * Math.PI * 2) + 0.45 * Math.sin(melVoice.phase * Math.PI * 4) + 0.25 * Math.sin(melVoice.phase * Math.PI * 6);
      var br2 = Math.sin(melVoice.phase2 * Math.PI * 2) + 0.35 * Math.sin(melVoice.phase2 * Math.PI * 4);
      melVoice.env *= Math.exp(-dt * 4.2);
      return (br1 * 0.65 + br2 * 0.45) * melVoice.env * 0.16;
    }

    if (cid === "in") {
      // 西塔琴金属共鸣泛音
      melVoice.phase = (melVoice.phase + f * dt) % 1;
      melVoice.phase2 = (melVoice.phase2 + f * 2.005 * dt) % 1;
      var sitar = Math.sin(melVoice.phase * Math.PI * 2) * 0.55 + (2 * melVoice.phase2 - 1) * 0.35;
      melVoice.env *= Math.exp(-dt * 5.2);
      return sitar * melVoice.env * 0.24;
    }

    if (cid === "us") {
      // 爵士萨克斯/铜管温暖波形
      var vib = 1 + 0.005 * Math.sin(melVoice.age * 36);
      melVoice.phase = (melVoice.phase + f * vib * dt) % 1;
      var sax = Math.sin(melVoice.phase * Math.PI * 2) * 0.6 + Math.sin(melVoice.phase * Math.PI * 6) * 0.25 + (melVoice.phase < 0.35 ? 0.22 : -0.22);
      melVoice.env *= Math.exp(-dt * 4.0);
      return sax * melVoice.env * 0.24;
    }

    if (cid === "eg") {
      // 乌德琴双弦轻揉拨弹
      melVoice.phase = (melVoice.phase + f * dt) % 1;
      var oud = (1 - Math.abs(2 * melVoice.phase - 1)) * 0.7 + Math.sin(melVoice.phase * Math.PI * 4) * 0.35;
      melVoice.env *= Math.exp(-dt * 6.5);
      return oud * melVoice.env * 0.26;
    }

    if (cid === "jp") {
      // 三味线锐利拨片瞬态
      melVoice.phase = (melVoice.phase + f * dt) % 1;
      var snap = melVoice.age < 0.015 ? (2 * melVoice.phase - 1) : 0;
      var sham = (melVoice.phase < 0.25 ? 0.8 : -0.4) * 0.7 + snap * 0.4;
      melVoice.env *= Math.exp(-dt * 8.5);
      return sham * melVoice.env * 0.24;
    }

    // 默认中国古筝清亮泛音弹拨
    var gzVib = 1 + 0.004 * Math.sin(melVoice.age * 28);
    melVoice.phase = (melVoice.phase + f * gzVib * dt) % 1;
    var gz = Math.sin(melVoice.phase * Math.PI * 2) * 0.65 + Math.sin(melVoice.phase * Math.PI * 4) * 0.32 + (1 - 2 * Math.abs(melVoice.phase - 0.5)) * 0.25;
    melVoice.env *= Math.exp(-dt * 6.2);
    return gz * melVoice.env * 0.25;
  }

  function sampleBass(cid, dt) {
    if (!bassVoice.active || bassVoice.env < 0.002) return 0;
    bassVoice.age += dt;
    bassVoice.phase = (bassVoice.phase + bassVoice.freq * dt) % 1;
    var tri = 1 - 4 * Math.abs(Math.round(bassVoice.phase - 0.25) - (bassVoice.phase - 0.25));
    var wave = cid === "us" ? (tri * 0.7 + Math.sin(bassVoice.phase * Math.PI * 2) * 0.3) : tri;
    bassVoice.env *= Math.exp(-dt * 7.5);
    return wave * bassVoice.env * 0.2;
  }

  function sampleDrum(dt) {
    if (drumVoice.env < 0.002) return 0;
    var out = 0;
    if (drumVoice.kind === 1 || drumVoice.kind === 4) {
      drumVoice.phase = (drumVoice.phase + drumVoice.pitch * dt) % 1;
      drumVoice.pitch = Math.max(48, drumVoice.pitch * (1 - dt * (drumVoice.kind === 4 ? 4 : 9)));
      out = Math.sin(drumVoice.phase * Math.PI * 2) * drumVoice.env * 0.24;
      drumVoice.env *= Math.exp(-dt * 14);
    } else if (drumVoice.kind === 2 || drumVoice.kind === 3) {
      var n = fastNoise(drumVoice);
      out = n * drumVoice.env * (drumVoice.kind === 3 ? 0.14 : 0.1);
      drumVoice.env *= Math.exp(-dt * 28);
    }
    return out;
  }

  function playSfx(name) {
    if (isMuted) return;
    if (sfxVoices.length >= 6) sfxVoices.shift();
    if (name === "jump") {
      sfxVoices.push({ type: "slide", f0: 260, f1: 680, dur: 0.14, t: 0, phase: 0, gain: 0.22 });
    } else if (name === "coin") {
      sfxVoices.push({ type: "dual", f0: 988, f1: 1319, split: 0.06, dur: 0.22, t: 0, phase: 0, gain: 0.2 });
    } else if (name === "bump") {
      sfxVoices.push({ type: "slide", f0: 180, f1: 85, dur: 0.09, t: 0, phase: 0, gain: 0.24 });
    } else if (name === "stomp") {
      sfxVoices.push({ type: "slide", f0: 420, f1: 110, dur: 0.11, t: 0, phase: 0, gain: 0.25 });
    } else if (name === "powerup") {
      sfxVoices.push({ type: "arp", notes: [523, 659, 784, 1046, 1319], dur: 0.35, t: 0, phase: 0, gain: 0.22 });
    } else if (name === "fire") {
      sfxVoices.push({ type: "slide", f0: 760, f1: 220, dur: 0.08, t: 0, phase: 0, gain: 0.18 });
    } else if (name === "hurt") {
      sfxVoices.push({ type: "slide", f0: 460, f1: 140, dur: 0.28, t: 0, phase: 0, gain: 0.24 });
    } else if (name === "portal") {
      sfxVoices.push({ type: "arp", notes: [587, 740, 880, 1175], dur: 0.26, t: 0, phase: 0, gain: 0.22 });
    } else if (name === "clear") {
      sfxVoices.push({ type: "arp", notes: [523, 659, 784, 1046, 784, 1046, 1319], dur: 0.65, t: 0, phase: 0, gain: 0.24 });
    }
  }

  function sampleSfx(dt) {
    if (!sfxVoices.length) return 0;
    var sum = 0;
    for (var i = sfxVoices.length - 1; i >= 0; i--) {
      var v = sfxVoices[i];
      v.t += dt;
      if (v.t >= v.dur) {
        sfxVoices.splice(i, 1);
        continue;
      }
      var p = v.t / v.dur;
      var freq = 440;
      if (v.type === "slide") {
        freq = v.f0 + (v.f1 - v.f0) * p;
      } else if (v.type === "dual") {
        freq = v.t < v.split ? v.f0 : v.f1;
      } else if (v.type === "arp") {
        var idx = Math.min(v.notes.length - 1, Math.floor(p * v.notes.length));
        freq = v.notes[idx];
      }
      v.phase = (v.phase + freq * dt) % 1;
      var sq = v.phase < 0.5 ? 1 : -1;
      var env = 1 - p;
      sum += sq * env * v.gain;
    }
    return sum;
  }

  // 核心 PCM 生成函数（真机 AudioProcess 与 Node 无头单测共用）
  function renderSamples(outL, outR, count, sr) {
    if (isMuted) {
      if (outL && outL.fill) outL.fill(0);
      if (outR && outR.fill) outR.fill(0);
      return;
    }
    var cid = COUNTRY_IDS[countryIndex % COUNTRY_IDS.length];
    var dt = 1 / (sr || SAMPLE_RATE);
    var tempoScale = isPlayingBgm && !isPaused ? speedMult : 0;

    for (var i = 0; i < count; i++) {
      if (tempoScale > 0) {
        // 美国爵士摇摆感：偶数步略长，奇数步略短
        var curDur = STEP_SEC;
        if (cid === "us") {
          curDur = (stepIdx % 2 === 0) ? STEP_SEC * 1.24 : STEP_SEC * 0.76;
        }
        stepTimer += dt * tempoScale;
        if (stepTimer >= curDur) {
          stepTimer -= curDur;
          triggerStep(stepIdx);
          stepIdx = (stepIdx + 1) % 64;
        }
      }

      var s = 0;
      if (isPlayingBgm && !isPaused) {
        s += sampleMelody(cid, sr, dt);
        s += sampleBass(cid, dt);
        s += sampleDrum(dt);
      }
      s += sampleSfx(dt);

      // 软限幅防爆音
      if (s > 0.85) s = 0.85;
      else if (s < -0.85) s = -0.85;
      outL[i] = s;
      outR[i] = s;
    }
  }

  function unlockIosPlayback() {
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}
    if (typeof document !== "undefined" && !iosSilentEl) {
      try {
        var el = document.createElement("audio");
        el.setAttribute("playsinline", "");
        el.setAttribute("webkit-playsinline", "");
        el.loop = true;
        el.volume = 0.01;
        // 极短合法静音 WAV Base64
        el.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
        iosSilentEl = el;
      } catch (_) {}
    }
    if (iosSilentEl && !isMuted) {
      try {
        var pr = iosSilentEl.play();
        if (pr && typeof pr.catch === "function") pr.catch(function () {});
      } catch (_) {}
    }
  }

  function activateAudio() {
    if (isMuted) return;
    unlockIosPlayback();
    if (typeof window === "undefined") return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;

    if (audioCtx && audioCtx.state === "closed") {
      audioCtx = null;
      scriptNode = null;
      masterGain = null;
      recDest = null;
    }

    if (!audioCtx) {
      try {
        audioCtx = new AC({ sampleRate: SAMPLE_RATE });
      } catch (_) {
        try { audioCtx = new AC(); } catch (__) { return; }
      }
      try {
        masterGain = audioCtx.createGain();
        masterGain.gain.value = isMuted ? 0 : 1;
        masterGain.connect(audioCtx.destination);

        scriptNode = audioCtx.createScriptProcessor(BUF_SAMPLES, 0, 2);
        scriptNode.onaudioprocess = function (ev) {
          var oL = ev.outputBuffer.getChannelData(0);
          var oR = ev.outputBuffer.getChannelData(1);
          renderSamples(oL, oR, oL.length, audioCtx.sampleRate || SAMPLE_RATE);
        };
        scriptNode.connect(masterGain);

        // 1 采样静音破冰
        var b = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || SAMPLE_RATE);
        var bs = audioCtx.createBufferSource();
        bs.buffer = b;
        bs.connect(masterGain);
        bs.start(0);
      } catch (_) {}
    }

    if (audioCtx && audioCtx.state !== "running") {
      try { audioCtx.resume().catch(function () {}); } catch (_) {}
      // iOS 从原生视频发布页中断返回后补做一次 1 采样硬件破冰，防止 WebAudio 静音挂起
      try {
        var b2 = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || SAMPLE_RATE);
        var bs2 = audioCtx.createBufferSource();
        bs2.buffer = b2;
        if (masterGain) bs2.connect(masterGain);
        else bs2.connect(audioCtx.destination);
        bs2.start(0);
      } catch (_) {}
    }
    try {
      var mt = window.xhs && window.xhs.miniTool;
      if (mt && typeof mt.enableAudio === "function") mt.enableAudio();
    } catch (_) {}
  }

  function connectRecordingAudio() {
    activateAudio();
    if (!audioCtx || !masterGain || typeof audioCtx.createMediaStreamDestination !== "function") {
      return null;
    }
    try {
      var tracks = (recDest && recDest.stream) ? recDest.stream.getAudioTracks() : null;
      if (!tracks || !tracks.length || tracks[0].readyState !== "live") {
        if (recDest) {
          try { masterGain.disconnect(recDest); } catch (_) {}
        }
        recDest = audioCtx.createMediaStreamDestination();
        masterGain.connect(recDest);
        tracks = recDest.stream.getAudioTracks();
      }
      return tracks && tracks.length ? tracks[0] : null;
    } catch (_) {
      return null;
    }
  }

  function setMute(m) {
    isMuted = !!m;
    if (masterGain) masterGain.gain.value = isMuted ? 0 : 1;
    if (isMuted) {
      sfxVoices.length = 0;
      melVoice.active = false;
      bassVoice.active = false;
      drumVoice.env = 0;
      if (iosSilentEl) {
        try { iosSilentEl.pause(); } catch (_) {}
      }
    } else {
      activateAudio();
    }
  }

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    ["touchstart", "touchend", "click", "keydown", "mousedown"].forEach(function (evName) {
      document.addEventListener(evName, function () {
        if (!isMuted) activateAudio();
      }, { capture: true, passive: true });
    });
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && !isMuted) {
        activateAudio();
        setTimeout(function () { if (!isMuted) activateAudio(); }, 350);
      }
    });
  }

  global.MWT_AUDIO = {
    activate: activateAudio,
    resume: activateAudio,
    connectRecordingAudio: connectRecordingAudio,
    setMute: setMute,
    isMuted: function () { return isMuted; },
    setPaused: function (p) { isPaused = !!p; },
    setSpeed: function (s) { speedMult = Math.max(1, Math.min(Number(s) || 1, 3)); },
    setBgmActive: function (on) { isPlayingBgm = !!on; },
    setCountryIndex: function (idx) { countryIndex = ((idx % 8) + 8) % 8; },
    playSfx: playSfx,
    resetSeq: function () {
      stepIdx = 0;
      stepTimer = 0;
      melVoice.active = false;
      bassVoice.active = false;
      drumVoice.env = 0;
      sfxVoices.length = 0;
    },
    renderTestSamples: function (n) {
      var l = new Float32Array(n);
      var r = new Float32Array(n);
      renderSamples(l, r, n, SAMPLE_RATE);
      return { left: l, right: r };
    },
    diag: function () {
      return {
        muted: isMuted,
        bgm: isPlayingBgm,
        countryIndex: countryIndex,
        stepIdx: stepIdx,
        ctxState: audioCtx ? audioCtx.state : "none"
      };
    }
  };
})(typeof window !== "undefined" ? window : global);
