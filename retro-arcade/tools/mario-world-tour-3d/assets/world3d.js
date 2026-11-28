// 超级玛丽世界巡游3D - 2.5D 物理、4 关差异化地形与状态核心 (1 世界单位 = 1 方块格)
(function (global) {
  "use strict";

  var ROWS = 15;
  var GROUND_ROW = 2; // 地面顶面位于 y = 2.0
  var Countries = global.MWT_COUNTRIES;
  var Audio = global.MWT_AUDIO;

  var state = {
    mode: "title", // "title" | "playing" | "paused" | "clear" | "gameover"
    levelIdx: 0,
    countryIdx: 0,
    frame: 0,
    camX: 0,
    score: 0,
    coins: 0,
    lives: 3,
    clearTimer: 0,
    flagY: 8.5,
    bannerText: "",
    bannerSub: "",
    bannerTimer: 0,
    flashTimer: 0,
    wipeTimer: 0,
    wipeColor: "#ffe060",
    fovPulse: 0,
    shakeTimer: 0,
    stompCombo: 0,
    visitedCountries: 1,
    passportDone: false,
    cheats: {
      bounceBoots: false,
      guardianCharm: false,
      flameCape: false
    },
    cheatFlameGranted: false,
    charmCooldown: 0,
    player: null,
    mapCols: 204,
    grid: [],
    tileMods: {},
    multiCoinHits: {},
    pits: [],
    blockBumps: {},
    portals: [],
    enemies: [],
    piranhas: [],
    items: [],
    fireballs: [],
    coinsList: [],
    particles: [],
    popups: []
  };

  var input = {
    left: false, right: false, up: false, down: false,
    a: false, b: false, x: false, y: false, l: false, r: false,
    start: false, select: false
  };
  var prevInput = {
    left: false, right: false, b: false, y: false, a: false,
    l: false, r: false, x: false, start: false, select: false
  };

  function makePlayer() {
    return {
      x: 3.0,
      y: GROUND_ROW,
      vx: 0,
      vy: 0,
      w: 0.78,
      h: 1.0,
      dir: 1,
      big: false,
      fire: !!state.cheats.flameCape,
      crouching: false,
      onGround: true,
      wasOnGround: true,
      squash: 0, // >0 拉伸, <0 落地挤压
      coyote: 0,
      jumpBuf: 0,
      invuln: 0,
      walkAnim: 0,
      dead: false,
      deadTimer: 0,
      safeX: 3.0,
      safeY: GROUND_ROW
    };
  }

  function spawnParticles(x, y, count, color, spread) {
    var sp = spread || 0.08;
    for (var i = 0; i < count; i++) {
      state.particles.push({
        x: x + (Math.random() - 0.5) * 0.4,
        y: y,
        z: (Math.random() - 0.5) * 0.5,
        vx: (Math.random() - 0.5) * sp * 2,
        vy: 0.04 + Math.random() * 0.1,
        vz: (Math.random() - 0.5) * sp,
        life: 16 + Math.floor(Math.random() * 12),
        color: color || "#fff4d8"
      });
    }
  }

  function spawnFirework3D(x, y) {
    var cols = ["#ff4444", "#ffe048", "#48e880", "#48c8ff", "#ff80d8"];
    var col = cols[Math.floor(Math.random() * cols.length)];
    for (var i = 0; i < 16; i++) {
      var ang = (i / 16) * Math.PI * 2;
      state.particles.push({
        x: x,
        y: y,
        z: (Math.random() - 0.5) * 1.2,
        vx: Math.cos(ang) * 0.14,
        vy: Math.sin(ang) * 0.14 + 0.05,
        vz: (Math.random() - 0.5) * 0.12,
        life: 32,
        color: col
      });
    }
  }

  // grid 枚举: 0 空, 1 地面砖, 2 普通砖, 3 问号金币砖, 4 问号道具砖, 5 空砖, 6 石阶砖, 7/8/9/10 水管, 11 隐藏1UP砖
  function buildLevel(lvl) {
    var cols = 204;
    state.mapCols = cols;
    state.grid = [];
    state.tileMods = {};
    state.blockBumps = {};
    state.multiCoinHits = {};
    state.piranhas = [];
    for (var y = 0; y < ROWS; y++) {
      state.grid.push(new Uint8Array(cols));
    }

    var pitsDef = [
      [[64, 66], [106, 108], [148, 150]],
      [[52, 54], [86, 89], [126, 128], [158, 160]],
      [[42, 44], [76, 79], [114, 117], [146, 149]],
      [[38, 40], [72, 75], [102, 105], [136, 139], [162, 164]]
    ][lvl % 4];

    state.pits = [];
    for (var pi = 0; pi < pitsDef.length; pi++) {
      state.pits.push({ startCol: pitsDef[pi][0], endCol: pitsDef[pi][1] });
    }

    for (var c = 0; c < cols; c++) {
      var isPit = false;
      for (var p = 0; p < pitsDef.length; p++) {
        if (c >= pitsDef[p][0] && c <= pitsDef[p][1]) { isPit = true; break; }
      }
      if (!isPit) {
        state.grid[0][c] = 1;
        state.grid[1][c] = 1;
      }
    }

    function setTile(y, c, val) {
      if (y >= 0 && y < ROWS && c >= 0 && c < cols) state.grid[y][c] = val;
    }
    function addPipe(c, h, withPiranha) {
      var topY = GROUND_ROW + h - 1;
      for (var yy = GROUND_ROW; yy < topY; yy++) {
        setTile(yy, c, 9);
        setTile(yy, c + 1, 10);
      }
      setTile(topY, c, 7);
      setTile(topY, c + 1, 8);
      if (withPiranha) {
        state.piranhas.push({
          x: c + 1.0,
          baseY: topY + 1.0,
          y: topY + 0.1,
          phase: (c * 19) % 180,
          alive: true
        });
      }
    }

    var variant = lvl % 4;
    // 起始经典砖块段
    setTile(5, 16, 3);
    setTile(5, 20, 2); setTile(5, 21, 4); setTile(5, 22, 2); setTile(5, 23, 3); setTile(5, 24, 2);
    setTile(9, 22, 3);
    state.multiCoinHits["5,23"] = 4;

    if (variant === 0) {
      addPipe(29, 2, false);
      addPipe(38, 3, false);
      addPipe(47, 4, true);
      setTile(5, 56, 2); setTile(5, 57, 4); setTile(5, 58, 2);
      setTile(9, 60, 2); setTile(9, 61, 3); setTile(9, 62, 2);
      setTile(6, 65, 11);
      for (var s = 0; s < 3; s++) {
        for (var sy = 0; sy <= s; sy++) setTile(GROUND_ROW + sy, 70 + s, 6);
      }
      addPipe(80, 3, true);
      setTile(5, 90, 2); setTile(5, 91, 3); setTile(5, 92, 3); setTile(5, 93, 2);
      setTile(9, 96, 4);
      addPipe(112, 2, false);
      setTile(5, 119, 2); setTile(5, 120, 2); setTile(5, 121, 3); setTile(5, 122, 2);
      for (var s2 = 0; s2 < 4; s2++) {
        for (var sy2 = 0; sy2 <= s2; sy2++) setTile(GROUND_ROW + sy2, 130 + s2, 6);
      }
      addPipe(141, 3, true);
      setTile(5, 153, 2); setTile(5, 154, 4); setTile(5, 155, 3); setTile(5, 156, 2);
    } else if (variant === 1) {
      addPipe(29, 2, false);
      for (var b1 = 36; b1 <= 46; b1++) setTile(5, b1, b1 % 3 === 0 ? 3 : 2);
      for (var b2 = 42; b2 <= 49; b2++) setTile(9, b2, b2 === 45 ? 4 : 2);
      addPipe(58, 3, true);
      addPipe(70, 4, true);
      for (var b3 = 80; b3 <= 94; b3++) setTile(6, b3, b3 === 87 ? 4 : 2);
      setTile(9, 87, 11);
      addPipe(100, 3, true);
      for (var b4 = 110; b4 <= 120; b4++) setTile(5, b4, b4 % 4 === 0 ? 3 : 2);
      for (var b5 = 132; b5 <= 142; b5++) setTile(8, b5, b5 === 137 ? 4 : 2);
      addPipe(150, 3, true);
    } else if (variant === 2) {
      addPipe(29, 2, false);
      addPipe(36, 3, true);
      addPipe(47, 4, true);
      addPipe(57, 2, false);
      setTile(5, 64, 2); setTile(5, 65, 4); setTile(5, 66, 2);
      for (var s3a = 0; s3a < 3; s3a++) {
        for (var sy3a = 0; sy3a <= s3a; sy3a++) setTile(GROUND_ROW + sy3a, 71 + s3a, 6);
      }
      addPipe(84, 3, true);
      addPipe(94, 4, true);
      setTile(8, 89, 3); setTile(8, 90, 4);
      setTile(5, 106, 2); setTile(5, 107, 3); setTile(5, 108, 2);
      addPipe(122, 3, true);
      addPipe(132, 2, false);
      setTile(6, 139, 11);
      setTile(5, 153, 2); setTile(5, 154, 3); setTile(5, 155, 4); setTile(5, 156, 2);
    } else {
      addPipe(29, 3, true);
      for (var k1 = 44; k1 <= 52; k1++) setTile(5, k1, k1 === 48 ? 4 : 2);
      addPipe(58, 4, true);
      for (var k2 = 64; k2 <= 70; k2++) setTile(8, k2, k2 % 2 === 0 ? 3 : 2);
      addPipe(80, 3, true);
      for (var s4 = 0; s4 < 4; s4++) {
        for (var sy4 = 0; sy4 <= s4; sy4++) setTile(GROUND_ROW + sy4, 90 + s4, 6);
      }
      addPipe(110, 4, true);
      for (var k3 = 118; k3 <= 130; k3++) setTile(6, k3, k3 === 124 ? 4 : 2);
      setTile(9, 124, 11);
      addPipe(144, 3, true);
      setTile(5, 152, 3); setTile(5, 153, 2); setTile(5, 154, 4);
    }

    // 终点助跑阶梯
    for (var s3 = 0; s3 < 6; s3++) {
      for (var sy3 = 0; sy3 <= s3; sy3++) setTile(GROUND_ROW + sy3, 174 + s3, 6);
    }
    setTile(GROUND_ROW, 188, 6);

    // 空中金币
    state.coinsList = [];
    var coinXs = [18, 19, 34, 35, 65, 72, 91, 92, 107, 127, 138, 149, 163];
    for (var ci = 0; ci < coinXs.length; ci++) {
      state.coinsList.push({
        x: coinXs[ci] + 0.5,
        y: (ci % 2 === 0) ? 4.8 : 6.2,
        taken: false
      });
    }

    // 4 座 3D 国旗传送门
    var baseC = (lvl * 2) % 8;
    var pCols = [33, 68, 103, 145];
    if (variant === 1) pCols = [33, 65, 105, 145];
    if (variant === 2) pCols = [33, 68, 101, 142];
    if (variant === 3) pCols = [33, 67, 98, 141];
    state.portals = [
      { col: pCols[0], targetCountry: (baseC + 1) % 8, triggered: false },
      { col: pCols[1], targetCountry: (baseC + 2) % 8, triggered: false },
      { col: pCols[2], targetCountry: (baseC + 3) % 8, triggered: false },
      { col: pCols[3], targetCountry: (baseC + 4) % 8, triggered: false }
    ];

    // 3D 敌人
    state.enemies = [];
    var enemyCols = [23, 35, 43, 50, 59, 75, 84, 97, 101, 117, 124, 134, 154, 166];
    for (var ei = 0; ei < enemyCols.length; ei++) {
      var ec = enemyCols[ei];
      if (state.grid[1][ec] === 0) continue;
      state.enemies.push({
        x: ec + 0.1,
        y: GROUND_ROW,
        vx: -0.036 - (lvl % 2) * 0.006,
        vy: 0,
        kind: (ei % 3 === 1) ? "koopa" : "goomba",
        shell: false,
        shellMoving: false,
        alive: true,
        squishTimer: 0
      });
    }

    state.items = [];
    state.fireballs = [];
    state.particles = [];
    state.popups = [];
    state.camX = 0;
    state.clearTimer = 0;
    state.flagY = 8.5;
  }

  function showCountryBanner(c) {
    state.bannerText = c.zh + "  " + c.en;
    state.bannerSub = c.musicLabel;
    state.bannerTimer = 140;
    state.flashTimer = 10;
    state.wipeTimer = 18;
    state.wipeColor = (c.flagColors && c.flagColors[0]) || c.bannerBg;
    state.fovPulse = 16;
  }

  function markCountryVisited(idx) {
    state.visitedCountries |= (1 << (idx % 8));
    if (!state.passportDone && state.visitedCountries === 255 && state.mode === "playing") {
      state.passportDone = true;
      state.score += 5000;
      Audio.playSfx("clear");
      if (state.player) {
        state.popups.push({ x: state.player.x + 0.4, y: state.player.y + 1.8, text: "8国集齐 +5000!", life: 60, color: "#ffe048" });
        spawnFirework3D(state.player.x + 0.4, state.player.y + 2.5);
      }
    }
  }

  function switchCountry(idx, playSound, grantGrace) {
    var n = Countries.list.length;
    var next = ((idx % n) + n) % n;
    if (next === state.countryIdx && state.bannerTimer > 0) return;
    state.countryIdx = next;
    Audio.setCountryIndex(next);
    var c = Countries.get(next);
    showCountryBanner(c);
    markCountryVisited(next);
    if (playSound !== false) Audio.playSfx("portal");
    if (state.player) {
      if (grantGrace && state.player.invuln < 24) state.player.invuln = 24;
      var fc = c.flagColors || [c.hatTrim, "#ffffff", c.hatMain];
      for (var i = 0; i < 16; i++) {
        var ang = (i / 16) * Math.PI * 2;
        state.particles.push({
          x: state.player.x + 0.4,
          y: state.player.y + 0.7,
          z: (Math.random() - 0.5) * 0.6,
          vx: Math.cos(ang) * 0.13,
          vy: Math.sin(ang) * 0.13 + 0.06,
          vz: (Math.random() - 0.5) * 0.09,
          life: 28,
          color: fc[i % fc.length]
        });
      }
    }
  }

  function startNewGame() {
    var initCountry = state.countryIdx;
    state.mode = "playing";
    state.levelIdx = 0;
    state.score = 0;
    state.coins = 0;
    state.lives = 3;
    state.stompCombo = 0;
    state.visitedCountries = (1 << (initCountry % 8));
    state.passportDone = false;
    state.charmCooldown = 0;
    state.cheatFlameGranted = !!state.cheats.flameCape;
    buildLevel(0);
    state.player = makePlayer();
    Audio.setCountryIndex(initCountry);
    Audio.resetSeq();
    Audio.setBgmActive(true);
    Audio.setPaused(false);
    showCountryBanner(Countries.get(initCountry));
  }

  function isSolid(t) {
    return t >= 1 && t <= 10;
  }

  function tileAt(y, c) {
    if (c < 0 || c >= state.mapCols) return c < 0 ? 1 : 0;
    if (y < 0 || y >= ROWS) return 0;
    return state.grid[y][c];
  }

  function groundBelow(x, y) {
    var c = Math.floor(x);
    if (c < 0 || c >= state.mapCols) return -10;
    var maxY = Math.min(ROWS - 1, Math.floor(y));
    for (var yy = maxY; yy >= 0; yy--) {
      if (isSolid(state.grid[yy][c])) return yy + 1;
    }
    return -10;
  }

  function bumpEnemiesAbove(y, c) {
    for (var i = 0; i < state.enemies.length; i++) {
      var en = state.enemies[i];
      if (en.alive && Math.abs(en.x - c) < 1.1 && Math.abs(en.y - (y + 1)) < 0.8) {
        en.alive = false;
        en.squishTimer = 14;
        state.score += 200;
        Audio.playSfx("stomp");
        state.popups.push({ x: en.x + 0.4, y: en.y + 1.0, text: "+200", life: 24, color: "#ffe040" });
      }
    }
  }

  function hitBlock(y, c) {
    var t = tileAt(y, c);
    var p = state.player;
    var key = y + "," + c;
    state.blockBumps[key] = 10;
    bumpEnemiesAbove(y, c);

    if (t === 3 || t === 4 || t === 11) {
      if (t === 3 && state.multiCoinHits[key] && state.multiCoinHits[key] > 1) {
        state.multiCoinHits[key]--;
        state.coins++;
        state.score += 200;
        Audio.playSfx("coin");
        state.popups.push({ x: c + 0.5, y: y + 1.3, text: "+200", life: 28, color: "#ffe040" });
        spawnParticles(c + 0.5, y + 1.1, 4, "#ffe860", 0.07);
        return;
      }
      state.grid[y][c] = 5;
      state.tileMods[key] = 5;
      if (t === 3) {
        state.coins++;
        state.score += 200;
        Audio.playSfx("coin");
        state.popups.push({ x: c + 0.5, y: y + 1.3, text: "+200", life: 30, color: "#ffe040" });
        spawnParticles(c + 0.5, y + 1.1, 5, "#ffe860", 0.08);
      } else if (t === 11) {
        Audio.playSfx("powerup");
        state.items.push({ x: c + 0.1, y: y + 1.0, vx: 0.055, vy: 0.12, kind: "1up", alive: true });
      } else {
        Audio.playSfx("powerup");
        state.items.push({
          x: c + 0.1,
          y: y + 1.0,
          vx: 0.055,
          vy: 0.12,
          kind: p.big ? "flower" : "mushroom",
          alive: true
        });
      }
    } else if (t === 2) {
      if (p.big) {
        state.grid[y][c] = 0;
        state.tileMods[key] = 0;
        state.score += 50;
        state.shakeTimer = 4;
        Audio.playSfx("bump");
        for (var k = 0; k < 8; k++) {
          state.particles.push({
            x: c + 0.5, y: y + 0.5, z: (k % 2 ? 0.2 : -0.2),
            vx: (k % 2 ? 1 : -1) * (0.05 + k * 0.015),
            vy: 0.14 + (k % 3) * 0.04,
            vz: (Math.random() - 0.5) * 0.08,
            life: 26,
            color: Countries.get(state.countryIdx).brickFill
          });
        }
      } else {
        Audio.playSfx("bump");
      }
    } else if (t !== 0) {
      Audio.playSfx("bump");
    }
  }

  function resolvePlayerCollisions() {
    var p = state.player;
    p.wasOnGround = p.onGround;

    p.x += p.vx;
    if (p.x < state.camX) p.x = state.camX;
    if (p.x > state.mapCols - p.w) p.x = state.mapCols - p.w;

    var effH = (p.big && p.crouching) ? 1.05 : p.h;
    var leftC = Math.floor(p.x);
    var rightC = Math.floor(p.x + p.w - 0.01);
    var botR = Math.floor(p.y + 0.12);
    var topR = Math.floor(p.y + effH - 0.12);

    if (p.vx > 0) {
      for (var y = botR; y <= topR; y++) {
        if (isSolid(tileAt(y, rightC))) {
          p.x = rightC - p.w;
          p.vx = 0;
          break;
        }
      }
    } else if (p.vx < 0) {
      for (var y2 = botR; y2 <= topR; y2++) {
        if (isSolid(tileAt(y2, leftC))) {
          p.x = leftC + 1;
          p.vx = 0;
          break;
        }
      }
    }

    p.y += p.vy;
    p.onGround = false;
    leftC = Math.floor(p.x + 0.1);
    rightC = Math.floor(p.x + p.w - 0.1);
    botR = Math.floor(p.y);
    topR = Math.floor(p.y + effH - 0.01);

    if (p.vy <= 0) {
      for (var c = leftC; c <= rightC; c++) {
        if (isSolid(tileAt(botR, c))) {
          if (!p.wasOnGround && p.vy < -0.14) {
            p.squash = -6;
            spawnParticles(p.x + p.w * 0.5, botR + 1.05, 4, "#fff6e0", 0.06);
          }
          p.y = botR + 1;
          p.vy = 0;
          p.onGround = true;
          p.coyote = 7;
          state.stompCombo = 0;
          if (botR >= 1) {
            p.safeX = Math.max(1.5, c);
            p.safeY = botR + 1;
          }
          break;
        }
      }
    } else {
      for (var c2 = leftC; c2 <= rightC; c2++) {
        var ht = tileAt(topR, c2);
        if (isSolid(ht) || ht === 11) {
          p.y = topR - effH;
          p.vy = -0.04;
          hitBlock(topR, c2);
          break;
        }
      }
    }
  }

  function hurtPlayer() {
    var p = state.player;
    if (p.invuln > 0 || p.dead) return;
    if (state.cheats.guardianCharm && state.charmCooldown <= 0) {
      state.charmCooldown = 160;
      p.invuln = 90;
      p.vy = 0.2;
      Audio.playSfx("portal");
      state.popups.push({ x: p.x + 0.4, y: p.y + 1.4, text: "GUARD!", life: 36, color: "#80f0ff" });
      return;
    }
    state.shakeTimer = 8;
    if (p.big) {
      p.big = false;
      p.fire = false;
      p.crouching = false;
      p.h = 1.0;
      p.invuln = 90;
      Audio.playSfx("hurt");
    } else {
      p.dead = true;
      p.deadTimer = 70;
      p.vy = 0.28;
      Audio.playSfx("hurt");
    }
  }

  function stepPlaying() {
    var p = state.player;
    if (!p) return;

    if (input.l && !prevInput.l) switchCountry(state.countryIdx - 1, true, true);
    if ((input.r && !prevInput.r) || (input.x && !prevInput.x) || (input.select && !prevInput.select)) {
      switchCountry(state.countryIdx + 1, true, true);
    }

    if (p.dead) {
      p.deadTimer--;
      p.y += p.vy;
      p.vy -= 0.016;
      if (p.deadTimer <= 0) {
        state.lives--;
        if (state.lives <= 0) {
          state.mode = "gameover";
          Audio.setBgmActive(false);
        } else {
          buildLevel(state.levelIdx);
          state.player = makePlayer();
          if (state.cheats.flameCape) {
            state.player.big = true;
            state.player.h = 1.65;
            state.player.fire = true;
          }
        }
      }
      return;
    }

    if (state.charmCooldown > 0) state.charmCooldown--;
    if (p.invuln > 0) p.invuln--;
    if (p.coyote > 0 && !p.onGround) p.coyote--;
    if (p.squash > 0) p.squash--;
    else if (p.squash < 0) p.squash++;

    if (state.cheats.flameCape && !p.fire) {
      p.big = true;
      p.h = 1.65;
      p.fire = true;
      state.cheatFlameGranted = true;
    }

    p.crouching = !!(p.big && p.onGround && input.down);

    var sprint = input.a || input.y;
    var maxV = sprint ? 0.168 : 0.112;
    var accel = p.onGround ? 0.0105 : 0.0068;
    if (!p.crouching) {
      if (input.right) {
        if (p.onGround && p.vx < -0.07 && state.frame % 4 === 0) spawnParticles(p.x + 0.4, p.y + 0.08, 2, "#fff4d8", 0.04);
        p.vx = Math.min(maxV, p.vx + accel);
        p.dir = 1;
      } else if (input.left) {
        if (p.onGround && p.vx > 0.07 && state.frame % 4 === 0) spawnParticles(p.x + 0.4, p.y + 0.08, 2, "#fff4d8", 0.04);
        p.vx = Math.max(-maxV, p.vx - accel);
        p.dir = -1;
      } else {
        p.vx *= p.onGround ? 0.78 : 0.94;
        if (Math.abs(p.vx) < 0.003) p.vx = 0;
      }
    } else {
      p.vx *= 0.8;
      if (Math.abs(p.vx) < 0.003) p.vx = 0;
    }

    if (Math.abs(p.vx) > 0.015 && p.onGround) p.walkAnim++;
    else if (p.onGround) p.walkAnim = 0;

    if ((input.b && !prevInput.b) || (input.y && !prevInput.y)) p.jumpBuf = 7;
    else if (p.jumpBuf > 0) p.jumpBuf--;

    var jumpHeld = input.b || input.y;
    if (p.jumpBuf > 0 && (p.onGround || p.coyote > 0)) {
      var bootsBoost = state.cheats.bounceBoots ? 0.075 : 0;
      p.vy = 0.312 + bootsBoost + Math.min(0.03, Math.abs(p.vx) * 0.14);
      p.onGround = false;
      p.coyote = 0;
      p.jumpBuf = 0;
      p.squash = 7;
      spawnParticles(p.x + p.w * 0.5, p.y + 0.08, 4, "#fff6e0", 0.05);
      Audio.playSfx("jump");
    }

    var grav = (p.vy > 0 && jumpHeld) ? 0.0115 : 0.022;
    if (state.cheats.bounceBoots && p.vy > 0 && jumpHeld) grav = 0.0092;
    p.vy = Math.max(-0.34, p.vy - grav);

    if (p.fire && input.a && !prevInput.a && state.fireballs.length < 2) {
      state.fireballs.push({
        x: p.x + (p.dir > 0 ? 0.85 : -0.25),
        y: p.y + 0.65,
        vx: p.dir * 0.22,
        vy: -0.05,
        life: 140
      });
      Audio.playSfx("fire");
    }

    resolvePlayerCollisions();

    if (p.y < -1.5) {
      if (state.cheats.guardianCharm && state.charmCooldown <= 0) {
        state.charmCooldown = 160;
        p.x = p.safeX;
        p.y = p.safeY + 1.5;
        p.vx = 0;
        p.vy = 0.08;
        p.invuln = 90;
        Audio.playSfx("portal");
        state.popups.push({ x: p.x + 0.4, y: p.y + 1.2, text: "SAVE!", life: 36, color: "#80f0ff" });
      } else {
        p.big = false;
        p.dead = true;
        p.deadTimer = 50;
        p.vy = 0.26;
        Audio.playSfx("hurt");
      }
      return;
    }

    var targetCam = p.x - 5.8;
    if (targetCam > state.camX) {
      state.camX = Math.min(state.mapCols - 16, targetCam);
    }

    for (var pi = 0; pi < state.portals.length; pi++) {
      var pt = state.portals[pi];
      if (!pt.triggered && Math.abs(p.x - pt.col) < 0.85) {
        pt.triggered = true;
        state.score += 500;
        switchCountry(pt.targetCountry, true, false);
      }
    }

    for (var ci = 0; ci < state.coinsList.length; ci++) {
      var cp = state.coinsList[ci];
      if (!cp.taken && Math.abs(p.x + p.w * 0.5 - cp.x) < 0.85 && Math.abs(p.y + p.h * 0.5 - cp.y) < 1.0) {
        cp.taken = true;
        state.coins++;
        state.score += 100;
        spawnParticles(cp.x, cp.y, 4, "#ffe860", 0.06);
        Audio.playSfx("coin");
      }
    }

    for (var ii = state.items.length - 1; ii >= 0; ii--) {
      var it = state.items[ii];
      if (!it.alive) { state.items.splice(ii, 1); continue; }
      if (it.kind === "mushroom" || it.kind === "1up") {
        it.x += it.vx;
        it.vy = Math.max(-0.25, it.vy - 0.015);
        it.y += it.vy;
        var ic = Math.floor(it.x + 0.45);
        var ir = Math.floor(it.y);
        if (isSolid(tileAt(ir, ic))) {
          it.y = ir + 1;
          it.vy = 0;
        }
        var wallC = Math.floor(it.vx > 0 ? it.x + 0.9 : it.x);
        if (isSolid(tileAt(Math.floor(it.y + 0.4), wallC))) it.vx = -it.vx;
      }
      if (Math.abs(p.x + p.w * 0.5 - (it.x + 0.45)) < 0.9 && Math.abs(p.y + p.h * 0.5 - (it.y + 0.45)) < 1.1) {
        it.alive = false;
        Audio.playSfx("powerup");
        if (it.kind === "1up") {
          state.lives++;
          state.score += 1000;
          state.popups.push({ x: it.x + 0.4, y: it.y + 1.1, text: "1UP!", life: 42, color: "#70ff80" });
        } else {
          state.score += 1000;
          if (!p.big) { p.big = true; p.h = 1.65; }
          if (it.kind === "flower") p.fire = true;
          state.popups.push({ x: it.x + 0.4, y: it.y + 1.1, text: "POWER UP!", life: 36, color: "#90ff90" });
        }
      }
    }

    for (var fi = state.fireballs.length - 1; fi >= 0; fi--) {
      var fb = state.fireballs[fi];
      fb.life--;
      fb.x += fb.vx;
      fb.vy = Math.max(-0.26, fb.vy - 0.019);
      fb.y += fb.vy;
      var fc = Math.floor(fb.x);
      var fr = Math.floor(fb.y);
      if (isSolid(tileAt(fr, fc))) {
        fb.y = fr + 1;
        fb.vy = 0.2;
      }
      if (fb.life <= 0 || fb.y < -1 || isSolid(tileAt(Math.floor(fb.y + 0.25), fc))) {
        state.fireballs.splice(fi, 1);
      }
    }

    // 更新 3D 水管食人花
    for (var pr = 0; pr < state.piranhas.length; pr++) {
      var ph = state.piranhas[pr];
      if (!ph.alive) continue;
      ph.phase = (ph.phase + 1) % 180;
      var nearPipe = Math.abs((p.x + p.w * 0.5) - ph.x) < 1.5;
      var rise = 0;
      if (ph.phase >= 50 && ph.phase < 130) {
        if (ph.phase < 70) rise = (ph.phase - 50) / 20;
        else if (ph.phase < 110) rise = 1;
        else rise = (130 - ph.phase) / 20;
      }
      if (nearPipe && rise < 0.25) { ph.phase = 40; rise = 0; }
      ph.y = ph.baseY - 0.95 + rise * 1.15;
      if (rise > 0.35) {
        for (var fp = state.fireballs.length - 1; fp >= 0; fp--) {
          var fbp = state.fireballs[fp];
          if (Math.abs(fbp.x - ph.x) < 0.75 && Math.abs(fbp.y - (ph.y + 0.6)) < 0.75) {
            ph.alive = false;
            state.fireballs.splice(fp, 1);
            state.score += 300;
            Audio.playSfx("stomp");
            state.popups.push({ x: ph.x, y: ph.y + 1.1, text: "+300", life: 24, color: "#ffe040" });
            break;
          }
        }
        if (ph.alive && Math.abs((p.x + p.w * 0.5) - ph.x) < 0.75 && p.y < ph.y + 1.0 && p.y + p.h > ph.y + 0.1) {
          hurtPlayer();
        }
      }
    }

    for (var ei = state.enemies.length - 1; ei >= 0; ei--) {
      var en = state.enemies[ei];
      if (!en.alive) {
        if (en.squishTimer > 0) en.squishTimer--;
        else state.enemies.splice(ei, 1);
        continue;
      }
      if (Math.abs(en.x - p.x) > 19) continue;
      en.x += en.vx;
      en.vy = Math.max(-0.28, en.vy - 0.017);
      en.y += en.vy;

      var ec = Math.floor(en.x + 0.45);
      var er = Math.floor(en.y);
      if (isSolid(tileAt(er, ec))) {
        en.y = er + 1;
        en.vy = 0;
      }
      var sideC = Math.floor(en.vx > 0 ? en.x + 0.9 : en.x);
      if (isSolid(tileAt(Math.floor(en.y + 0.4), sideC))) en.vx = -en.vx;
      if (en.y < -2) { en.alive = false; continue; }

      var hitFire = false;
      for (var fj = state.fireballs.length - 1; fj >= 0; fj--) {
        var fbj = state.fireballs[fj];
        if (Math.abs(fbj.x - (en.x + 0.45)) < 0.75 && Math.abs(fbj.y - (en.y + 0.45)) < 0.75) {
          en.alive = false;
          en.squishTimer = 10;
          state.fireballs.splice(fj, 1);
          state.score += 200;
          Audio.playSfx("stomp");
          state.popups.push({ x: en.x + 0.4, y: en.y + 1.0, text: "+200", life: 24, color: "#ffffff" });
          hitFire = true;
          break;
        }
      }
      if (hitFire) continue;

      if (en.shell && en.shellMoving) {
        for (var ej = 0; ej < state.enemies.length; ej++) {
          var other = state.enemies[ej];
          if (other !== en && other.alive && Math.abs(other.x - en.x) < 0.85 && Math.abs(other.y - en.y) < 0.85) {
            other.alive = false;
            other.squishTimer = 12;
            state.score += 300;
            Audio.playSfx("stomp");
            state.popups.push({ x: other.x + 0.4, y: other.y + 1.0, text: "+300", life: 24, color: "#ffe040" });
          }
        }
      }

      if (Math.abs(p.x + p.w * 0.5 - (en.x + 0.45)) < 0.82 && p.y < en.y + 0.9 && p.y + p.h > en.y + 0.1) {
        var stomped = p.vy < 0 && (p.y - p.vy) >= en.y + 0.45;
        if (stomped) {
          p.vy = 0.245;
          state.shakeTimer = 3;
          state.stompCombo = Math.min(4, state.stompCombo + 1);
          var comboPts = [100, 200, 400, 800, 1000][state.stompCombo - 1];
          Audio.playSfx("stomp");
          spawnParticles(en.x + 0.45, en.y + 0.6, 5, "#fff4d0", 0.08);
          if (en.kind === "koopa" && !en.shell) {
            en.shell = true;
            en.shellMoving = false;
            en.vx = 0;
            state.score += comboPts;
            state.popups.push({ x: en.x + 0.4, y: en.y + 1.0, text: "+" + comboPts, life: 22, color: "#ffe040" });
          } else if (en.shell && !en.shellMoving) {
            en.shellMoving = true;
            en.vx = p.x < en.x ? 0.2 : -0.2;
            state.score += 200;
            state.popups.push({ x: en.x + 0.4, y: en.y + 1.0, text: "+200", life: 22, color: "#ffe040" });
          } else {
            en.alive = false;
            en.squishTimer = 18;
            state.score += comboPts;
            if (state.stompCombo >= 4) {
              state.lives++;
              state.popups.push({ x: en.x + 0.4, y: en.y + 1.0, text: "1UP!", life: 32, color: "#70ff80" });
            } else {
              state.popups.push({ x: en.x + 0.4, y: en.y + 1.0, text: "+" + comboPts, life: 22, color: "#ffe040" });
            }
          }
        } else if (en.shell && !en.shellMoving) {
          en.shellMoving = true;
          en.vx = p.x < en.x ? 0.2 : -0.2;
          p.invuln = 12;
          Audio.playSfx("stomp");
        } else {
          hurtPlayer();
        }
      }
    }

    if (p.x >= 187.5) {
      state.mode = "clear";
      state.clearTimer = 150;
      state.score += 2000;
      Audio.playSfx("clear");
      state.popups.push({ x: p.x, y: p.y + 1.8, text: "WORLD CLEAR!", life: 90, color: "#ffe040" });
      spawnFirework3D(195.5, 7.6);
    }
  }

  function stepClear() {
    state.clearTimer--;
    if (state.flagY > 3.2) state.flagY -= 0.12;
    if (state.clearTimer === 115 || state.clearTimer === 85 || state.clearTimer === 55) {
      spawnFirework3D(193 + (state.clearTimer % 3) * 2.2, 7.0 + (state.clearTimer % 2) * 1.4);
    }
    var p = state.player;
    if (p) {
      if (p.y > GROUND_ROW) p.y = Math.max(GROUND_ROW, p.y - 0.12);
      else if (p.x < 194.5) { p.x += 0.075; p.walkAnim++; }
    }
    if (state.clearTimer <= 0) {
      state.levelIdx = (state.levelIdx + 1) % 4;
      var nextCountry = (state.countryIdx + 1) % 8;
      buildLevel(state.levelIdx);
      var keepBig = state.player && state.player.big;
      var keepFire = state.player && state.player.fire;
      state.player = makePlayer();
      if (keepBig) { state.player.big = true; state.player.h = 1.65; }
      if (keepFire) state.player.fire = true;
      state.mode = "playing";
      switchCountry(nextCountry, true, false);
    }
  }

  function updateEffects() {
    if (state.bannerTimer > 0) state.bannerTimer--;
    if (state.flashTimer > 0) state.flashTimer--;
    if (state.wipeTimer > 0) state.wipeTimer--;
    if (state.fovPulse > 0) state.fovPulse--;
    if (state.shakeTimer > 0) state.shakeTimer--;
    Object.keys(state.blockBumps).forEach(function (k) {
      state.blockBumps[k]--;
      if (state.blockBumps[k] <= 0) delete state.blockBumps[k];
    });
    for (var i = state.particles.length - 1; i >= 0; i--) {
      var pt = state.particles[i];
      pt.x += pt.vx; pt.y += pt.vy; pt.z += pt.vz;
      pt.vy -= 0.008;
      pt.life--;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
    for (var j = state.popups.length - 1; j >= 0; j--) {
      var pp = state.popups[j];
      pp.y += 0.032;
      pp.life--;
      if (pp.life <= 0) state.popups.splice(j, 1);
    }
  }

  function stepFrame() {
    state.frame++;
    if (state.mode === "title") {
      if ((input.start && !prevInput.start) || (input.a && !prevInput.a) || (input.b && !prevInput.b)) {
        startNewGame();
      } else if ((input.l && !prevInput.l) || (input.left && !prevInput.left)) {
        state.countryIdx = (state.countryIdx + 7) % 8;
        Audio.setCountryIndex(state.countryIdx);
        Audio.setBgmActive(true);
        Audio.setPaused(false);
        Audio.playSfx("portal");
      } else if ((input.r && !prevInput.r) || (input.right && !prevInput.right) || (input.x && !prevInput.x) || (input.select && !prevInput.select)) {
        state.countryIdx = (state.countryIdx + 1) % 8;
        Audio.setCountryIndex(state.countryIdx);
        Audio.setBgmActive(true);
        Audio.setPaused(false);
        Audio.playSfx("portal");
      }
    } else if (state.mode === "playing") {
      if (input.start && !prevInput.start) {
        state.mode = "paused";
        Audio.setPaused(true);
      } else {
        stepPlaying();
      }
    } else if (state.mode === "paused") {
      if (input.start && !prevInput.start) {
        state.mode = "playing";
        Audio.setPaused(false);
      }
    } else if (state.mode === "clear") {
      stepClear();
    } else if (state.mode === "gameover") {
      if ((input.start && !prevInput.start) || (input.a && !prevInput.a) || (input.b && !prevInput.b)) {
        startNewGame();
      }
    }

    updateEffects();

    prevInput.left = input.left;
    prevInput.right = input.right;
    prevInput.b = input.b;
    prevInput.y = input.y;
    prevInput.a = input.a;
    prevInput.l = input.l;
    prevInput.r = input.r;
    prevInput.x = input.x;
    prevInput.start = input.start;
    prevInput.select = input.select;
  }

  function exportSnapshot() {
    return JSON.stringify({
      v: 2,
      sys: "mario-world-tour-3d",
      mode: state.mode,
      levelIdx: state.levelIdx,
      countryIdx: state.countryIdx,
      camX: state.camX,
      score: state.score,
      coins: state.coins,
      lives: state.lives,
      visitedCountries: state.visitedCountries,
      passportDone: state.passportDone,
      tileMods: state.tileMods,
      portals: state.portals,
      player: state.player,
      enemies: state.enemies,
      coinsList: state.coinsList,
      cheats: state.cheats
    });
  }

  function importSnapshot(raw) {
    var obj = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!obj || obj.sys !== "mario-world-tour-3d") return false;
    state.mode = obj.mode || "playing";
    state.levelIdx = obj.levelIdx || 0;
    buildLevel(state.levelIdx);
    state.countryIdx = obj.countryIdx || 0;
    state.camX = obj.camX || 0;
    state.score = obj.score || 0;
    state.coins = obj.coins || 0;
    state.lives = obj.lives || 3;
    state.visitedCountries = obj.visitedCountries || (1 << (state.countryIdx % 8));
    state.passportDone = !!obj.passportDone;
    if (obj.tileMods) {
      state.tileMods = obj.tileMods;
      Object.keys(obj.tileMods).forEach(function (k) {
        var parts = k.split(",");
        var y = parseInt(parts[0], 10);
        var c = parseInt(parts[1], 10);
        if (state.grid[y]) state.grid[y][c] = obj.tileMods[k];
      });
    }
    if (Array.isArray(obj.portals)) state.portals = obj.portals;
    if (obj.player) state.player = obj.player;
    if (Array.isArray(obj.enemies)) state.enemies = obj.enemies;
    if (Array.isArray(obj.coinsList)) state.coinsList = obj.coinsList;
    if (obj.cheats) state.cheats = Object.assign({}, state.cheats, obj.cheats);
    Audio.setCountryIndex(state.countryIdx);
    Audio.setBgmActive(state.mode === "title" || state.mode === "playing" || state.mode === "clear");
    Audio.setPaused(state.mode === "paused");
    return true;
  }

  global.MWT3D_WORLD = {
    ROWS: ROWS,
    GROUND_ROW: GROUND_ROW,
    boot: function () {
      state.mode = "title";
      state.levelIdx = 0;
      state.countryIdx = 0;
      state.frame = 0;
      buildLevel(0);
      state.player = makePlayer();
      Audio.resetSeq();
      Audio.setCountryIndex(0);
      Audio.setBgmActive(true);
      Audio.setPaused(false);
    },
    reset: function () {
      state.mode = "title";
      state.levelIdx = 0;
      state.countryIdx = 0;
      state.frame = 0;
      state.bannerTimer = 0;
      state.flashTimer = 0;
      state.wipeTimer = 0;
      state.fovPulse = 0;
      state.shakeTimer = 0;
      buildLevel(0);
      state.player = makePlayer();
      Audio.resetSeq();
      Audio.setCountryIndex(0);
      Audio.setBgmActive(true);
      Audio.setPaused(false);
    },
    stepFrame: stepFrame,
    setButton: function (id, down) {
      if (id in input) input[id] = !!down;
    },
    clearButtons: function () {
      Object.keys(input).forEach(function (k) { input[k] = false; });
      Object.keys(prevInput).forEach(function (k) { prevInput[k] = false; });
    },
    switchCountry: function (delta) {
      switchCountry(state.countryIdx + (delta || 1), true, true);
      return Countries.get(state.countryIdx);
    },
    groundBelow: groundBelow,
    getCheats: function () {
      return [
        { id: "bounceBoots", name: "弹簧跳鞋", desc: "提升起跳高度与滞空，轻松飞越大深坑", active: !!state.cheats.bounceBoots },
        { id: "guardianCharm", name: "旅途护身符", desc: "受击或失足触发保护气泡拉回安全平台", active: !!state.cheats.guardianCharm },
        { id: "flameCape", name: "火焰旅者装", desc: "直接换装火焰披风形态，按 A 键发射弹跳火球", active: !!state.cheats.flameCape }
      ];
    },
    setCheat: function (id, on) {
      if (!(id in state.cheats)) return;
      state.cheats[id] = !!on;
      if (id === "flameCape" && state.player) {
        if (on) {
          state.player.big = true;
          state.player.h = 1.65;
          state.player.fire = true;
          state.cheatFlameGranted = true;
        } else if (state.cheatFlameGranted) {
          state.player.fire = false;
          state.cheatFlameGranted = false;
        }
      }
    },
    exportState: exportSnapshot,
    importState: importSnapshot,
    continueGame: function () {
      if (state.mode !== "gameover") return false;
      var keepCountry = state.countryIdx;
      var keepLevel = state.levelIdx;
      var keepCol = state.player ? Math.floor(state.player.x) : 3;
      state.lives = 3;
      state.mode = "playing";
      buildLevel(keepLevel);
      var safeCol = Math.max(2, Math.min(state.mapCols - 10, keepCol));
      while (safeCol > 2 && (!state.grid[1] || state.grid[1][safeCol] !== 1 || state.grid[1][safeCol - 1] !== 1)) {
        safeCol--;
      }
      state.player = makePlayer();
      state.player.x = safeCol + 0.2;
      state.player.invuln = 120;
      if (state.cheats.flameCape) {
        state.player.big = true;
        state.player.h = 1.65;
        state.player.fire = true;
      }
      state.camX = Math.max(0, Math.min(state.mapCols - 15, state.player.x - 4.5));
      Audio.setCountryIndex(keepCountry);
      Audio.setBgmActive(true);
      Audio.setPaused(false);
      Audio.playSfx("1up");
      state.popups.push({ x: state.player.x + 0.4, y: state.player.y + 1.8, text: "原地续关 +3命!", life: 56, color: "#78f098" });
      return true;
    },
    state: function () { return state; }
  };
})(typeof window !== "undefined" ? window : global);
