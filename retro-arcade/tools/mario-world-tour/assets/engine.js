// 超级玛丽世界巡游 - 8-bit 像素横版闯关引擎 (256x240)
(function (global) {
  "use strict";

  var W = 256;
  var H = 240;
  var TILE = 16;
  var ROWS = 15;
  var GROUND_Y = 13 * TILE; // 208

  var Countries = global.MWT_COUNTRIES;
  var Audio = global.MWT_AUDIO;
  var Sprites = global.MWT_SPRITES;

  var canvas = null;
  var ctx = null;
  if (typeof document !== "undefined" && document.createElement) {
    canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    ctx = canvas.getContext("2d", { alpha: false });
    if (ctx) ctx.imageSmoothingEnabled = false;
  }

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
    flagSlideY: 48,
    bannerText: "",
    bannerSub: "",
    bannerTimer: 0,
    flashTimer: 0,
    wipeTimer: 0,
    wipeColor: "#ffe060",
    shakeTimer: 0,
    stompCombo: 0,
    visitedCountries: 1, // bitmask 0..255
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
    tiles: [], // 15 x mapCols
    tileMods: {},
    blockBumps: {}, // "r,c": timer
    multiCoinHits: {}, // "r,c": remaining
    pits: [],
    portals: [],
    enemies: [],
    piranhas: [],
    items: [],
    fireballs: [],
    popups: [],
    particles: [],
    coinPickups: []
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
      x: 40,
      y: GROUND_Y - 16,
      vx: 0,
      vy: 0,
      w: 14,
      h: 16,
      dir: 1,
      big: false,
      fire: !!state.cheats.flameCape,
      crouching: false,
      onGround: false,
      wasOnGround: false,
      coyote: 0,
      jumpBuf: 0,
      invuln: 0,
      walkAnim: 0,
      dead: false,
      deadTimer: 0
    };
  }

  function spawnDust(x, y, count, col) {
    for (var i = 0; i < count; i++) {
      state.particles.push({
        x: x + (Math.random() - 0.5) * 8,
        y: y,
        vx: (Math.random() - 0.5) * 1.4,
        vy: -0.4 - Math.random() * 0.9,
        life: 12 + Math.floor(Math.random() * 8),
        color: col || "rgba(255,248,230,0.85)",
        size: 2
      });
    }
  }

  function spawnFirework(x, y) {
    var cols = ["#ff4444", "#ffe048", "#48e880", "#48c8ff", "#ff80d8"];
    var col = cols[Math.floor(Math.random() * cols.length)];
    for (var i = 0; i < 14; i++) {
      var ang = (i / 14) * Math.PI * 2;
      var spd = 1.2 + (i % 2) * 0.9;
      state.particles.push({
        x: x,
        y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.4,
        life: 28 + (i % 3) * 6,
        color: col,
        size: 3
      });
    }
  }

  // 瓦片枚举：0 空, 1 地面砖, 2 普通砖, 3 问号金币砖, 4 问号道具砖, 5 已顶空砖, 6 阶梯石砖, 7 水管左上, 8 水管右上, 9 水管左身, 10 水管右身, 11 隐藏1UP/连顶金币砖
  function buildLevel(lvl) {
    var cols = 204;
    state.mapCols = cols;
    state.tiles = [];
    state.tileMods = {};
    state.blockBumps = {};
    state.multiCoinHits = {};
    state.piranhas = [];
    for (var r = 0; r < ROWS; r++) {
      state.tiles.push(new Uint8Array(cols));
    }

    var pitsDef = [
      [[66, 68], [108, 110], [150, 152]],
      [[54, 56], [88, 91], [128, 130], [160, 162]],
      [[42, 44], [78, 81], [116, 119], [148, 151]],
      [[38, 40], [72, 75], [104, 107], [138, 141], [164, 166]]
    ][lvl % 4];

    state.pits = pitsDef.map(function (pair) {
      return { startCol: pair[0], endCol: pair[1] };
    });

    for (var c = 0; c < cols; c++) {
      var isPit = false;
      for (var p = 0; p < pitsDef.length; p++) {
        if (c >= pitsDef[p][0] && c <= pitsDef[p][1]) { isPit = true; break; }
      }
      if (!isPit) {
        state.tiles[13][c] = 1;
        state.tiles[14][c] = 1;
      }
    }

    function setTile(r, c, val) {
      if (r >= 0 && r < ROWS && c >= 0 && c < cols) state.tiles[r][c] = val;
    }
    function addPipe(c, h, withPiranha) {
      var top = 13 - h;
      setTile(top, c, 7);
      setTile(top, c + 1, 8);
      for (var rr = top + 1; rr < 13; rr++) {
        setTile(rr, c, 9);
        setTile(rr, c + 1, 10);
      }
      if (withPiranha) {
        state.piranhas.push({
          x: c * TILE + 8,
          baseY: top * TILE,
          y: top * TILE,
          phase: (c * 17) % 180,
          alive: true
        });
      }
    }

    var variant = lvl % 4;

    // 4 大差异化关卡地形布局
    // 起始段统一提供道具问号砖，保证开局手感顺畅
    setTile(9, 16, 3);
    setTile(9, 20, 2);
    setTile(9, 21, 4);
    setTile(9, 22, 2);
    setTile(9, 23, 3);
    setTile(9, 24, 2);
    setTile(5, 22, 3);
    state.multiCoinHits["9,23"] = 4;

    if (variant === 0) {
      // 1-1 世界启程：经典起伏与入门节奏
      addPipe(28, 2, false);
      addPipe(38, 3, false);
      addPipe(49, 4, true);

      setTile(9, 58, 2); setTile(9, 59, 4); setTile(9, 60, 2);
      setTile(5, 62, 2); setTile(5, 63, 3); setTile(5, 64, 2);
      setTile(8, 67, 11); // 隐藏 1UP

      for (var s = 0; s < 4; s++) {
        for (var sr = 0; sr <= s; sr++) setTile(12 - sr, 72 + s, 6);
      }
      addPipe(82, 3, true);
      setTile(9, 92, 2); setTile(9, 93, 3); setTile(9, 94, 3); setTile(9, 95, 2);
      setTile(5, 98, 4);
      addPipe(114, 2, false);
      setTile(9, 121, 2); setTile(9, 122, 2); setTile(9, 123, 3); setTile(9, 124, 2);
      for (var s2 = 0; s2 < 4; s2++) {
        for (var sr2 = 0; sr2 <= s2; sr2++) setTile(12 - sr2, 132 + s2, 6);
      }
      addPipe(143, 3, true);
      setTile(9, 155, 2); setTile(9, 156, 4); setTile(9, 157, 3); setTile(9, 158, 2);
    } else if (variant === 1) {
      // 1-2 空中砖桥：高空长砖路与多段食人花
      addPipe(28, 2, false);
      for (var b1 = 36; b1 <= 46; b1++) setTile(9, b1, b1 % 3 === 0 ? 3 : 2);
      for (var b2 = 42; b2 <= 50; b2++) setTile(5, b2, b2 === 46 ? 4 : 2);
      addPipe(60, 3, true);
      addPipe(72, 4, true);
      for (var b3 = 82; b3 <= 96; b3++) setTile(8, b3, (b3 === 89) ? 4 : 2);
      setTile(5, 89, 11);
      addPipe(102, 3, true);
      for (var b4 = 112; b4 <= 122; b4++) setTile(9, b4, b4 % 4 === 0 ? 3 : 2);
      for (var b5 = 134; b5 <= 144; b5++) setTile(6, b5, b5 === 139 ? 4 : 2);
      addPipe(152, 3, true);
    } else if (variant === 2) {
      // 1-3 管道峡谷：错落管道与双层跳台
      addPipe(28, 2, false);
      addPipe(36, 3, true);
      addPipe(47, 4, true);
      addPipe(57, 2, false);
      setTile(9, 64, 2); setTile(9, 65, 4); setTile(9, 66, 2);
      for (var s3a = 0; s3a < 3; s3a++) {
        for (var sr3a = 0; sr3a <= s3a; sr3a++) setTile(12 - sr3a, 73 + s3a, 6);
      }
      addPipe(86, 3, true);
      addPipe(96, 4, true);
      setTile(6, 91, 3); setTile(6, 92, 4);
      setTile(9, 108, 2); setTile(9, 109, 3); setTile(9, 110, 2);
      addPipe(124, 3, true);
      addPipe(134, 2, false);
      setTile(8, 141, 11);
      setTile(9, 155, 2); setTile(9, 156, 3); setTile(9, 157, 4); setTile(9, 158, 2);
    } else {
      // 1-4 环球冲刺：阶梯与高空捷径组合
      addPipe(28, 3, true);
      for (var k1 = 44; k1 <= 52; k1++) setTile(9, k1, k1 === 48 ? 4 : 2);
      addPipe(58, 4, true);
      for (var k2 = 64; k2 <= 70; k2++) setTile(6, k2, k2 % 2 === 0 ? 3 : 2);
      addPipe(80, 3, true);
      for (var s4 = 0; s4 < 4; s4++) {
        for (var sr4 = 0; sr4 <= s4; sr4++) setTile(12 - sr4, 92 + s4, 6);
      }
      addPipe(112, 4, true);
      for (var k3 = 120; k3 <= 132; k3++) setTile(8, k3, k3 === 126 ? 4 : 2);
      setTile(5, 126, 11);
      addPipe(146, 3, true);
      setTile(9, 154, 3); setTile(9, 155, 2); setTile(9, 156, 4);
    }

    // 终点起跳台阶与旗杆底座
    for (var sf = 0; sf < 6; sf++) {
      for (var srf = 0; srf <= sf; srf++) setTile(12 - srf, 174 + sf, 6);
    }
    setTile(12, 188, 6);

    // 空中弧线金币（引导跳跃落点，帮玩家自然避坑）
    state.coinPickups = [];
    var coinXs = [18, 19, 34, 35, 67, 74, 93, 94, 109, 129, 140, 151, 165];
    for (var ci = 0; ci < coinXs.length; ci++) {
      state.coinPickups.push({
        x: coinXs[ci] * TILE + 3,
        y: (ci % 2 === 0 ? 7 : 6) * TILE + 2,
        taken: false
      });
    }

    // 4 个国旗传送门（避开坑洞与水管）
    var baseC = (lvl * 2) % 8;
    var portalCols = [33, 70, 105, 145];
    if (variant === 1) portalCols = [33, 66, 107, 147];
    if (variant === 2) portalCols = [33, 69, 104, 143];
    if (variant === 3) portalCols = [33, 67, 100, 143];
    state.portals = [
      { col: portalCols[0], targetCountry: (baseC + 1) % 8, triggered: false },
      { col: portalCols[1], targetCountry: (baseC + 2) % 8, triggered: false },
      { col: portalCols[2], targetCountry: (baseC + 3) % 8, triggered: false },
      { col: portalCols[3], targetCountry: (baseC + 4) % 8, triggered: false }
    ];

    // 敌人配置
    state.enemies = [];
    var enemyCols = [23, 34, 43, 52, 60, 77, 86, 99, 105, 119, 126, 136, 156, 168];
    for (var ei = 0; ei < enemyCols.length; ei++) {
      var ec = enemyCols[ei];
      // 避开坑洞上空直接生成
      if (state.tiles[13][ec] === 0) continue;
      var kind = (ei % 3 === 1) ? "koopa" : "goomba";
      state.enemies.push({
        x: ec * TILE,
        y: GROUND_Y - 16,
        vx: -0.55 - (lvl % 2) * 0.1,
        vy: 0,
        kind: kind,
        shell: false,
        shellMoving: false,
        alive: true,
        squishTimer: 0
      });
    }

    state.items = [];
    state.fireballs = [];
    state.popups = [];
    state.particles = [];
    state.camX = 0;
    state.clearTimer = 0;
    state.flagSlideY = 48;
  }

  function showCountryBanner(c) {
    state.bannerText = c.zh + "  " + c.en;
    state.bannerSub = c.musicLabel;
    state.bannerTimer = 140;
    state.flashTimer = 10;
    state.wipeTimer = 18;
    state.wipeColor = (c.flagColors && c.flagColors[0]) || c.bannerBg;
  }

  function markCountryVisited(idx) {
    state.visitedCountries |= (1 << (idx % 8));
    if (!state.passportDone && state.visitedCountries === 255 && state.mode === "playing") {
      state.passportDone = true;
      state.score += 5000;
      Audio.playSfx("clear");
      if (state.player) {
        state.popups.push({ x: state.player.x + 8, y: state.player.y - 16, text: "8国集齐 +5000!", life: 60, color: "#ffe048" });
        spawnFirework(state.player.x + 8, state.player.y - 24);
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
    if (playSound !== false) {
      Audio.playSfx("portal");
    }
    if (state.player) {
      if (grantGrace && state.player.invuln < 24) {
        state.player.invuln = 24;
      }
      var fc = c.flagColors || [c.hatTrim, "#ffffff", c.hatMain];
      for (var i = 0; i < 14; i++) {
        var ang = (i / 14) * Math.PI * 2;
        state.particles.push({
          x: state.player.x + 7,
          y: state.player.y + 8,
          vx: Math.cos(ang) * 2.3,
          vy: Math.sin(ang) * 2.3 - 0.8,
          life: 24,
          color: fc[i % fc.length],
          size: 3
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

  function isSolidTile(t) {
    return t === 1 || t === 2 || t === 3 || t === 4 || t === 5 || t === 6 || t === 7 || t === 8 || t === 9 || t === 10;
  }

  function tileAt(r, c) {
    if (c < 0 || c >= state.mapCols) return c < 0 ? 1 : 0;
    if (r < 0) return 0;
    if (r >= ROWS) return 0;
    return state.tiles[r][c];
  }

  function bumpEnemiesAbove(r, c) {
    var bx = c * TILE;
    var by = (r - 1) * TILE;
    for (var i = 0; i < state.enemies.length; i++) {
      var en = state.enemies[i];
      if (en.alive && Math.abs(en.x - bx) < 16 && Math.abs(en.y - by) < 14) {
        en.alive = false;
        en.squishTimer = 14;
        state.score += 200;
        Audio.playSfx("stomp");
        state.popups.push({ x: en.x + 6, y: en.y - 6, text: "+200", life: 24, color: "#ffe040" });
      }
    }
  }

  function hitBlock(r, c) {
    var t = tileAt(r, c);
    var p = state.player;
    var key = r + "," + c;
    state.blockBumps[key] = 10;
    bumpEnemiesAbove(r, c);

    if (t === 3 || t === 4 || t === 11) {
      if (t === 3 && state.multiCoinHits[key] && state.multiCoinHits[key] > 1) {
        state.multiCoinHits[key]--;
        state.coins++;
        state.score += 200;
        Audio.playSfx("coin");
        state.popups.push({ x: c * TILE + 8, y: r * TILE - 8, text: "+200", life: 26, color: "#ffe040" });
        spawnDust(c * TILE + 8, r * TILE - 2, 4, "#ffe860");
        return;
      }
      state.tiles[r][c] = 5;
      state.tileMods[key] = 5;
      if (t === 3) {
        state.coins++;
        state.score += 200;
        Audio.playSfx("coin");
        state.popups.push({ x: c * TILE + 8, y: r * TILE - 8, text: "+200", life: 28, color: "#ffe040" });
        spawnDust(c * TILE + 8, r * TILE - 2, 5, "#ffe860");
      } else if (t === 11) {
        Audio.playSfx("powerup");
        state.items.push({
          x: c * TILE,
          y: (r - 1) * TILE,
          vx: 0.9,
          vy: -2.2,
          kind: "1up",
          alive: true
        });
      } else {
        Audio.playSfx("powerup");
        state.items.push({
          x: c * TILE,
          y: (r - 1) * TILE,
          vx: 0.9,
          vy: -2.2,
          kind: p.big ? "flower" : "mushroom",
          alive: true
        });
      }
    } else if (t === 2) {
      if (p.big) {
        state.tiles[r][c] = 0;
        state.tileMods[key] = 0;
        state.score += 50;
        state.shakeTimer = 4;
        Audio.playSfx("bump");
        for (var k = 0; k < 8; k++) {
          state.particles.push({
            x: c * TILE + 8,
            y: r * TILE + 8,
            vx: (k % 2 ? 1.6 : -1.6) * (0.6 + k * 0.14),
            vy: -2.7 - (k % 3) * 0.65,
            life: 26,
            color: Countries.get(state.countryIdx).brickFill,
            size: 4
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

    // 水平
    p.x += p.vx;
    if (p.x < state.camX) p.x = state.camX;
    if (p.x > state.mapCols * TILE - p.w) p.x = state.mapCols * TILE - p.w;

    var leftC = Math.floor(p.x / TILE);
    var rightC = Math.floor((p.x + p.w - 0.1) / TILE);
    var topR = Math.floor((p.y + (p.crouching ? 10 : 2)) / TILE);
    var botR = Math.floor((p.y + p.h - 2) / TILE);

    if (p.vx > 0) {
      for (var r = topR; r <= botR; r++) {
        if (isSolidTile(tileAt(r, rightC))) {
          p.x = rightC * TILE - p.w;
          p.vx = 0;
          break;
        }
      }
    } else if (p.vx < 0) {
      for (var r2 = topR; r2 <= botR; r2++) {
        if (isSolidTile(tileAt(r2, leftC))) {
          p.x = (leftC + 1) * TILE;
          p.vx = 0;
          break;
        }
      }
    }

    // 垂直
    p.y += p.vy;
    p.onGround = false;
    leftC = Math.floor((p.x + 2) / TILE);
    rightC = Math.floor((p.x + p.w - 2) / TILE);
    topR = Math.floor((p.y + (p.crouching ? 8 : 0)) / TILE);
    botR = Math.floor((p.y + p.h - 0.05) / TILE);

    if (p.vy >= 0) {
      for (var c = leftC; c <= rightC; c++) {
        if (isSolidTile(tileAt(botR, c))) {
          if (!p.wasOnGround && p.vy > 2.2) {
            spawnDust(p.x + p.w * 0.5, botR * TILE - 2, 4);
          }
          p.y = botR * TILE - p.h;
          p.vy = 0;
          p.onGround = true;
          p.coyote = 7;
          state.stompCombo = 0;
          break;
        }
      }
    } else {
      for (var c2 = leftC; c2 <= rightC; c2++) {
        var ht = tileAt(topR, c2);
        if (isSolidTile(ht) || ht === 11) {
          p.y = (topR + 1) * TILE - (p.crouching ? 8 : 0);
          p.vy = 0.5;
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
      state.charmCooldown = 180;
      p.invuln = 95;
      p.vy = -3.2;
      Audio.playSfx("portal");
      state.popups.push({ x: p.x + 6, y: p.y - 12, text: "GUARD!", life: 36, color: "#80f0ff" });
      return;
    }
    state.shakeTimer = 8;
    if (p.big) {
      p.big = false;
      p.fire = false;
      p.crouching = false;
      p.y += 12;
      p.h = 16;
      p.invuln = 90;
      Audio.playSfx("hurt");
    } else {
      p.dead = true;
      p.deadTimer = 75;
      p.vy = -4.8;
      Audio.playSfx("hurt");
    }
  }

  function stepPlaying() {
    var p = state.player;
    if (!p) return;

    // 手动切国键：L (上一国), R / X / SELECT (下一国)
    if (input.l && !prevInput.l) switchCountry(state.countryIdx - 1, true, true);
    if ((input.r && !prevInput.r) || (input.x && !prevInput.x) || (input.select && !prevInput.select)) {
      switchCountry(state.countryIdx + 1, true, true);
    }

    if (p.dead) {
      p.deadTimer--;
      p.y += p.vy;
      p.vy += 0.22;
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
            state.player.h = 28;
            state.player.y = GROUND_Y - 28;
            state.player.fire = true;
          }
        }
      }
      return;
    }

    if (state.charmCooldown > 0) state.charmCooldown--;
    if (p.invuln > 0) p.invuln--;
    if (p.coyote > 0 && !p.onGround) p.coyote--;

    if (state.cheats.flameCape && !p.fire) {
      if (!p.big) { p.y -= 12; p.h = 28; }
      p.big = true;
      p.fire = true;
      state.cheatFlameGranted = true;
    }

    p.crouching = !!(p.big && p.onGround && input.down);

    var sprint = input.a || input.y;
    var maxV = sprint ? 2.7 : 1.8;
    var accel = p.onGround ? 0.15 : 0.095;
    if (!p.crouching) {
      if (input.right) {
        if (p.onGround && p.vx < -1.1 && state.frame % 4 === 0) spawnDust(p.x + 6, p.y + p.h - 2, 2);
        p.vx = Math.min(maxV, p.vx + accel);
        p.dir = 1;
      } else if (input.left) {
        if (p.onGround && p.vx > 1.1 && state.frame % 4 === 0) spawnDust(p.x + 8, p.y + p.h - 2, 2);
        p.vx = Math.max(-maxV, p.vx - accel);
        p.dir = -1;
      } else {
        p.vx *= p.onGround ? 0.78 : 0.94;
        if (Math.abs(p.vx) < 0.05) p.vx = 0;
      }
    } else {
      p.vx *= 0.8;
      if (Math.abs(p.vx) < 0.05) p.vx = 0;
    }

    if (Math.abs(p.vx) > 0.2 && p.onGround) p.walkAnim++;
    else if (p.onGround) p.walkAnim = 0;

    // 7 帧跳跃缓冲 + 7 帧土狼时间
    if ((input.b && !prevInput.b) || (input.y && !prevInput.y)) p.jumpBuf = 7;
    else if (p.jumpBuf > 0) p.jumpBuf--;

    var jumpHeld = input.b || input.y;
    if (p.jumpBuf > 0 && (p.onGround || p.coyote > 0)) {
      var bootsBoost = state.cheats.bounceBoots ? -1.1 : 0;
      p.vy = -5.0 + bootsBoost - Math.min(0.45, Math.abs(p.vx) * 0.14);
      p.onGround = false;
      p.coyote = 0;
      p.jumpBuf = 0;
      spawnDust(p.x + p.w * 0.5, p.y + p.h - 2, 5);
      Audio.playSfx("jump");
    }

    var grav = (p.vy < 0 && jumpHeld) ? 0.18 : 0.34;
    if (state.cheats.bounceBoots && p.vy < 0 && jumpHeld) grav = 0.145;
    p.vy = Math.min(5.2, p.vy + grav);

    // 发射火球
    if (p.fire && input.a && !prevInput.a && state.fireballs.length < 2) {
      state.fireballs.push({
        x: p.x + (p.dir > 0 ? 12 : -4),
        y: p.y + 10,
        vx: p.dir * 3.5,
        vy: 1.0,
        life: 140
      });
      Audio.playSfx("fire");
    }

    resolvePlayerCollisions();

    // 掉进深坑
    if (p.y > H + 12) {
      if (state.cheats.guardianCharm && state.charmCooldown <= 0) {
        state.charmCooldown = 180;
        p.y = GROUND_Y - p.h - 48;
        p.vy = -4.5;
        p.x = Math.max(24, p.x - 24);
        p.invuln = 90;
        Audio.playSfx("portal");
        state.popups.push({ x: p.x + 6, y: p.y, text: "SAVE!", life: 36, color: "#80f0ff" });
      } else {
        p.big = false;
        p.dead = true;
        p.deadTimer = 55;
        p.vy = -4.5;
        Audio.playSfx("hurt");
      }
      return;
    }

    // 镜头跟随
    var targetCam = p.x - 102;
    if (targetCam > state.camX) {
      state.camX = Math.min(state.mapCols * TILE - W, targetCam);
    }

    // 检查国旗传送门自动切国
    for (var pi = 0; pi < state.portals.length; pi++) {
      var pt = state.portals[pi];
      if (!pt.triggered && Math.abs(p.x - pt.col * TILE) < 14) {
        pt.triggered = true;
        state.score += 500;
        switchCountry(pt.targetCountry, true, false);
      }
    }

    // 吃悬浮金币
    for (var ci = 0; ci < state.coinPickups.length; ci++) {
      var cp = state.coinPickups[ci];
      if (!cp.taken && Math.abs(p.x + p.w * 0.5 - (cp.x + 5)) < 13 && Math.abs(p.y + p.h * 0.5 - (cp.y + 6)) < 16) {
        cp.taken = true;
        state.coins++;
        state.score += 100;
        spawnDust(cp.x + 5, cp.y + 5, 4, "#ffe860");
        Audio.playSfx("coin");
      }
    }

    // 更新道具
    for (var ii = state.items.length - 1; ii >= 0; ii--) {
      var it = state.items[ii];
      if (!it.alive) { state.items.splice(ii, 1); continue; }
      if (it.kind === "mushroom" || it.kind === "1up") {
        it.x += it.vx;
        it.vy = Math.min(4, it.vy + 0.25);
        it.y += it.vy;
        var ic = Math.floor((it.x + 8) / TILE);
        var ir = Math.floor((it.y + 16) / TILE);
        if (isSolidTile(tileAt(ir, ic))) {
          it.y = ir * TILE - 16;
          it.vy = 0;
        }
        var wallC = Math.floor((it.vx > 0 ? it.x + 15 : it.x) / TILE);
        if (isSolidTile(tileAt(Math.floor((it.y + 8) / TILE), wallC))) it.vx = -it.vx;
      }
      if (Math.abs(p.x + p.w * 0.5 - (it.x + 8)) < 14 && Math.abs(p.y + p.h * 0.5 - (it.y + 8)) < 18) {
        it.alive = false;
        Audio.playSfx("powerup");
        if (it.kind === "1up") {
          state.lives++;
          state.score += 1000;
          state.popups.push({ x: it.x + 8, y: it.y - 6, text: "1UP!", life: 42, color: "#70ff80" });
        } else {
          state.score += 1000;
          if (!p.big) {
            p.y -= 12;
            p.h = 28;
            p.big = true;
          }
          if (it.kind === "flower") p.fire = true;
          state.popups.push({ x: it.x + 8, y: it.y - 6, text: "POWER UP!", life: 36, color: "#90ff90" });
        }
      }
    }

    // 更新火球
    for (var fi = state.fireballs.length - 1; fi >= 0; fi--) {
      var fb = state.fireballs[fi];
      fb.life--;
      fb.x += fb.vx;
      fb.vy = Math.min(4, fb.vy + 0.3);
      fb.y += fb.vy;
      var fc = Math.floor((fb.x + 4) / TILE);
      var fr = Math.floor((fb.y + 8) / TILE);
      if (isSolidTile(tileAt(fr, fc))) {
        fb.y = fr * TILE - 8;
        fb.vy = -3.1;
      }
      if (fb.life <= 0 || fb.y > H || isSolidTile(tileAt(Math.floor((fb.y + 4) / TILE), fc))) {
        state.fireballs.splice(fi, 1);
      }
    }

    // 更新水管食人花
    for (var pr = 0; pr < state.piranhas.length; pr++) {
      var ph = state.piranhas[pr];
      if (!ph.alive) continue;
      ph.phase = (ph.phase + 1) % 180;
      var nearPipe = Math.abs((p.x + p.w * 0.5) - (ph.x + 8)) < 22;
      var rise = 0;
      if (ph.phase >= 50 && ph.phase < 130) {
        if (ph.phase < 70) rise = (ph.phase - 50) / 20;
        else if (ph.phase < 110) rise = 1;
        else rise = (130 - ph.phase) / 20;
      }
      if (nearPipe && rise < 0.25) {
        ph.phase = 40;
        rise = 0;
      }
      ph.y = ph.baseY - rise * 15;
      if (rise > 0.35) {
        // 火球击杀食人花
        for (var fp = state.fireballs.length - 1; fp >= 0; fp--) {
          var fbp = state.fireballs[fp];
          if (Math.abs(fbp.x - (ph.x + 8)) < 12 && Math.abs(fbp.y - (ph.y + 8)) < 12) {
            ph.alive = false;
            state.fireballs.splice(fp, 1);
            state.score += 300;
            Audio.playSfx("stomp");
            state.popups.push({ x: ph.x + 8, y: ph.y - 6, text: "+300", life: 24, color: "#ffe040" });
            break;
          }
        }
        if (ph.alive && Math.abs(p.x + p.w * 0.5 - (ph.x + 8)) < 11 && p.y + p.h > ph.y + 3 && p.y < ph.y + 15) {
          hurtPlayer();
        }
      }
    }

    // 更新敌人
    for (var ei = state.enemies.length - 1; ei >= 0; ei--) {
      var en = state.enemies[ei];
      if (!en.alive) {
        if (en.squishTimer > 0) en.squishTimer--;
        else state.enemies.splice(ei, 1);
        continue;
      }
      if (Math.abs(en.x - p.x) > 300) continue;
      en.x += en.vx;
      en.vy = Math.min(4.5, en.vy + 0.28);
      en.y += en.vy;

      var ec = Math.floor((en.x + 8) / TILE);
      var er = Math.floor((en.y + 16) / TILE);
      if (isSolidTile(tileAt(er, ec))) {
        en.y = er * TILE - 16;
        en.vy = 0;
      }
      var sideC = Math.floor((en.vx > 0 ? en.x + 15 : en.x) / TILE);
      if (isSolidTile(tileAt(Math.floor((en.y + 8) / TILE), sideC))) {
        en.vx = -en.vx;
      }
      if (en.y > H + 16) {
        en.alive = false;
        continue;
      }

      // 火球命中
      var hitByFire = false;
      for (var fj = state.fireballs.length - 1; fj >= 0; fj--) {
        var fbj = state.fireballs[fj];
        if (Math.abs(fbj.x - (en.x + 8)) < 12 && Math.abs(fbj.y - (en.y + 8)) < 12) {
          en.alive = false;
          en.squishTimer = 10;
          state.fireballs.splice(fj, 1);
          state.score += 200;
          Audio.playSfx("stomp");
          state.popups.push({ x: en.x + 8, y: en.y - 6, text: "+200", life: 24, color: "#ffffff" });
          hitByFire = true;
          break;
        }
      }
      if (hitByFire) continue;

      // 龟壳滚撞其他敌人
      if (en.shell && en.shellMoving) {
        for (var ej = 0; ej < state.enemies.length; ej++) {
          var other = state.enemies[ej];
          if (other !== en && other.alive && Math.abs(other.x - en.x) < 14 && Math.abs(other.y - en.y) < 14) {
            other.alive = false;
            other.squishTimer = 12;
            state.score += 300;
            Audio.playSfx("stomp");
            state.popups.push({ x: other.x + 8, y: other.y - 6, text: "+300", life: 24, color: "#ffe040" });
          }
        }
      }

      // 玩家与敌人碰撞
      if (Math.abs(p.x + p.w * 0.5 - (en.x + 8)) < 13 && p.y + p.h > en.y + 2 && p.y < en.y + 15) {
        var stomped = p.vy > 0 && (p.y + p.h - p.vy) <= en.y + 9;
        if (stomped) {
          p.vy = -3.95;
          state.shakeTimer = 3;
          state.stompCombo = Math.min(4, state.stompCombo + 1);
          var comboScores = [100, 200, 400, 800, 1000];
          var pts = comboScores[state.stompCombo - 1];
          Audio.playSfx("stomp");
          spawnDust(en.x + 8, en.y + 8, 5, "#fff4d0");
          if (en.kind === "koopa" && !en.shell) {
            en.shell = true;
            en.shellMoving = false;
            en.vx = 0;
            state.score += pts;
            state.popups.push({ x: en.x + 8, y: en.y - 6, text: "+" + pts, life: 22, color: "#ffe040" });
          } else if (en.shell && !en.shellMoving) {
            en.shellMoving = true;
            en.vx = p.x < en.x ? 3.3 : -3.3;
            state.score += 200;
            state.popups.push({ x: en.x + 8, y: en.y - 6, text: "+200", life: 22, color: "#ffe040" });
          } else {
            en.alive = false;
            en.squishTimer = 18;
            state.score += pts;
            if (state.stompCombo >= 4) {
              state.lives++;
              state.popups.push({ x: en.x + 8, y: en.y - 6, text: "1UP!", life: 32, color: "#70ff80" });
            } else {
              state.popups.push({ x: en.x + 8, y: en.y - 6, text: "+" + pts, life: 22, color: "#ffe040" });
            }
          }
        } else if (en.shell && !en.shellMoving) {
          en.shellMoving = true;
          en.vx = p.x < en.x ? 3.3 : -3.3;
          p.invuln = 12;
          Audio.playSfx("stomp");
        } else {
          hurtPlayer();
        }
      }
    }

    // 终点旗杆检测
    if (p.x >= 188 * TILE - 4) {
      state.mode = "clear";
      state.clearTimer = 150;
      state.score += 2000;
      Audio.playSfx("clear");
      state.popups.push({ x: p.x + 8, y: p.y - 16, text: "WORLD CLEAR!", life: 90, color: "#ffe040" });
      spawnFirework(194 * TILE + 12, 86);
    }
  }

  function stepClear() {
    state.clearTimer--;
    if (state.flagSlideY < 168) state.flagSlideY += 2.2;
    if (state.clearTimer === 115 || state.clearTimer === 85 || state.clearTimer === 55) {
      spawnFirework(194 * TILE + (state.clearTimer % 3) * 18, 68 + (state.clearTimer % 2) * 20);
    }
    var p = state.player;
    if (p) {
      if (p.y + p.h < GROUND_Y) {
        p.y = Math.min(GROUND_Y - p.h, p.y + 2);
      } else if (p.x < 195 * TILE) {
        p.x += 1.2;
        p.walkAnim++;
      }
    }
    if (state.clearTimer <= 0) {
      state.levelIdx = (state.levelIdx + 1) % 4;
      var nextCountry = (state.countryIdx + 1) % 8;
      buildLevel(state.levelIdx);
      var keepBig = state.player && state.player.big;
      var keepFire = state.player && state.player.fire;
      state.player = makePlayer();
      if (keepBig) { state.player.big = true; state.player.h = 28; state.player.y = GROUND_Y - 28; }
      if (keepFire) state.player.fire = true;
      state.mode = "playing";
      switchCountry(nextCountry, true, false);
    }
  }

  function updateParticlesAndPopups() {
    if (state.bannerTimer > 0) state.bannerTimer--;
    if (state.flashTimer > 0) state.flashTimer--;
    if (state.wipeTimer > 0) state.wipeTimer--;
    if (state.shakeTimer > 0) state.shakeTimer--;

    Object.keys(state.blockBumps).forEach(function (k) {
      state.blockBumps[k]--;
      if (state.blockBumps[k] <= 0) delete state.blockBumps[k];
    });

    for (var i = state.particles.length - 1; i >= 0; i--) {
      var pt = state.particles[i];
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.vy += 0.14;
      pt.life--;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
    for (var j = state.popups.length - 1; j >= 0; j--) {
      var pp = state.popups[j];
      pp.y -= 0.48;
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

    updateParticlesAndPopups();
    renderFrame();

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

  // 绘制深渊坑洞（高对比暗底 + 动态熔岩/深海/冰渊波纹 + 危险火星）
  function drawPitsAbyss(c, camX) {
    for (var i = 0; i < state.pits.length; i++) {
      var pit = state.pits[i];
      var sx = Math.floor(pit.startCol * TILE - camX);
      var pw = (pit.endCol - pit.startCol + 1) * TILE;
      if (sx + pw < -8 || sx > W + 8) continue;

      // 深渊暗背景
      var abGrad = ctx.createLinearGradient(0, GROUND_Y, 0, H);
      abGrad.addColorStop(0, "rgba(12, 14, 28, 0.72)");
      abGrad.addColorStop(1, "#080814");
      ctx.fillStyle = abGrad;
      ctx.fillRect(sx, GROUND_Y, pw, H - GROUND_Y);

      // 动态波纹（按国家风格：岩浆 / 深海 / 寒冰）
      var style = c.abyssStyle || "lava";
      var waveTop = style === "lava" ? "#ff5420" : (style === "ice" ? "#78e0ff" : "#2488e8");
      var waveHi = style === "lava" ? "#ffe060" : (style === "ice" ? "#ffffff" : "#90e4ff");
      for (var wx = 0; wx < pw; wx += 4) {
        var wy = 224 + Math.floor(Math.sin(state.frame * 0.14 + (sx + wx) * 0.18) * 2.5);
        ctx.fillStyle = waveTop;
        ctx.fillRect(sx + wx, wy, 4, H - wy);
        ctx.fillStyle = waveHi;
        ctx.fillRect(sx + wx, wy, 3, 2);
      }

      // 上升警示火星/气泡
      for (var sp = 0; sp < 2; sp++) {
        var spx = sx + 6 + ((sp * 19 + state.frame) % Math.max(8, pw - 12));
        var spy = 228 - ((state.frame + sp * 15) % 24);
        ctx.fillStyle = waveHi;
        ctx.fillRect(spx, spy, 2, 2);
      }
    }
  }

  function drawTiles(c, camX) {
    var startCol = Math.max(0, Math.floor(camX / TILE));
    var endCol = Math.min(state.mapCols - 1, Math.ceil((camX + W) / TILE));

    for (var r = 0; r < ROWS; r++) {
      for (var col = startCol; col <= endCol; col++) {
        var t = state.tiles[r][col];
        if (!t || t === 11) continue;
        var sx = Math.floor(col * TILE - camX);
        var bump = state.blockBumps[r + "," + col] || 0;
        var bumpY = bump > 0 ? -Math.round(Math.sin((bump / 10) * Math.PI) * 5) : 0;
        var sy = r * TILE + bumpY;

        if (t === 1) {
          var isLeftEdge = (r === 13 && col > 0 && state.tiles[13][col - 1] === 0);
          var isRightEdge = (r === 13 && col + 1 < state.mapCols && state.tiles[13][col + 1] === 0);

          ctx.fillStyle = r === 13 ? c.groundTop : c.groundBody;
          ctx.fillRect(sx, sy, TILE, TILE);
          if (r === 13) {
            // 顶部高光线 + 立体草/瓦边阴影
            ctx.fillStyle = c.groundLine;
            ctx.fillRect(sx, sy, TILE, 3);
            ctx.fillStyle = "rgba(0,0,0,0.28)";
            ctx.fillRect(sx, sy + 3, TILE, 1);
          }
          // 砖缝细节
          ctx.fillStyle = "rgba(0,0,0,0.28)";
          ctx.fillRect(sx, sy + 8, TILE, 1);
          ctx.fillRect(sx + 7, sy + 3, 1, 5);
          ctx.fillRect(sx + 15, sy + 9, 1, 7);

          // 坑洞边缘黄黑斜纹警示条 + 悬崖暗断口 + 小警示路桩
          if (isLeftEdge || isRightEdge) {
            var edgeX = isLeftEdge ? sx : sx + TILE - 4;
            ctx.fillStyle = "#1c1c20";
            ctx.fillRect(edgeX, sy, 4, TILE);
            ctx.fillStyle = "#ffd828";
            ctx.fillRect(edgeX, sy + 1, 4, 3);
            ctx.fillRect(edgeX, sy + 7, 4, 3);
            ctx.fillRect(edgeX, sy + 13, 4, 3);
            // 悬崖顶边警示柱
            var postX = isLeftEdge ? sx + 2 : sx + TILE - 5;
            ctx.fillStyle = "#222028";
            ctx.fillRect(postX, sy - 6, 3, 6);
            ctx.fillStyle = (Math.floor(state.frame / 14) % 2 === 0) ? "#ff3828" : "#ffe048";
            ctx.fillRect(postX, sy - 7, 3, 3);
          }
        } else if (t === 2) {
          ctx.fillStyle = c.brickFill;
          ctx.fillRect(sx, sy, TILE, TILE);
          ctx.fillStyle = "rgba(255,255,255,0.28)";
          ctx.fillRect(sx + 1, sy + 1, TILE - 2, 1);
          ctx.fillRect(sx + 1, sy + 10, TILE - 2, 1);
          ctx.fillStyle = c.brickLine;
          ctx.fillRect(sx, sy + 7, TILE, 2);
          ctx.fillRect(sx, sy + 15, TILE, 1);
          ctx.fillRect(sx + 7, sy, 2, 7);
          ctx.fillRect(sx + 14, sy + 9, 2, 7);
        } else if (t === 3 || t === 4) {
          var qPulse = Math.floor(state.frame / 12) % 4;
          ctx.fillStyle = qPulse === 1 ? "#ffd040" : c.qFill;
          ctx.fillRect(sx, sy, TILE, TILE);
          ctx.fillStyle = "#482208";
          ctx.fillRect(sx, sy, TILE, 1);
          ctx.fillRect(sx, sy + TILE - 1, TILE, 1);
          ctx.fillRect(sx, sy, 1, TILE);
          ctx.fillRect(sx + TILE - 1, sy, 1, TILE);
          // 四角铆钉
          ctx.fillStyle = "#68340c";
          ctx.fillRect(sx + 2, sy + 2, 1, 1);
          ctx.fillRect(sx + 13, sy + 2, 1, 1);
          ctx.fillRect(sx + 2, sy + 13, 1, 1);
          ctx.fillRect(sx + 13, sy + 13, 1, 1);
          // 问号阴影 + 亮面
          ctx.fillStyle = "#5c2a08";
          ctx.fillRect(sx + 6, sy + 4, 6, 2);
          ctx.fillRect(sx + 10, sy + 6, 2, 3);
          ctx.fillRect(sx + 8, sy + 9, 2, 2);
          ctx.fillRect(sx + 8, sy + 12, 2, 2);
          ctx.fillStyle = qPulse === 0 ? "#ffffff" : c.qGlow;
          ctx.fillRect(sx + 5, sy + 3, 6, 2);
          ctx.fillRect(sx + 9, sy + 5, 2, 3);
          ctx.fillRect(sx + 7, sy + 8, 2, 2);
          ctx.fillRect(sx + 7, sy + 11, 2, 2);
        } else if (t === 5) {
          ctx.fillStyle = "#6d5c52";
          ctx.fillRect(sx, sy, TILE, TILE);
          ctx.fillStyle = "#3c302c";
          ctx.fillRect(sx, sy + TILE - 1, TILE, 1);
          ctx.fillRect(sx + TILE - 1, sy, 1, TILE);
          ctx.fillRect(sx + 2, sy + 2, 2, 2);
          ctx.fillRect(sx + 12, sy + 2, 2, 2);
          ctx.fillRect(sx + 2, sy + 12, 2, 2);
          ctx.fillRect(sx + 12, sy + 12, 2, 2);
        } else if (t === 6) {
          ctx.fillStyle = c.brickFill;
          ctx.fillRect(sx, sy, TILE, TILE);
          ctx.fillStyle = "rgba(255,255,255,0.34)";
          ctx.fillRect(sx, sy, TILE, 2);
          ctx.fillRect(sx, sy, 2, TILE);
          ctx.fillStyle = "rgba(0,0,0,0.4)";
          ctx.fillRect(sx, sy + TILE - 2, TILE, 2);
          ctx.fillRect(sx + TILE - 2, sy, 2, TILE);
        } else if (t === 7 || t === 8 || t === 9 || t === 10) {
          var isLip = (t === 7 || t === 8);
          var px = isLip ? sx : (t === 9 ? sx + 1 : sx);
          var pw = isLip ? TILE : TILE - 1;
          ctx.fillStyle = c.pipeMain;
          ctx.fillRect(px, sy, pw, TILE);
          if (t === 7 || t === 9) {
            ctx.fillStyle = c.pipeHi;
            ctx.fillRect(px + 2, sy, 4, TILE);
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(px + 3, sy, 1, TILE);
          } else {
            ctx.fillStyle = c.pipeDark;
            ctx.fillRect(px + pw - 5, sy, 4, TILE);
          }
          ctx.fillStyle = "#102014";
          ctx.fillRect(t === 7 || t === 9 ? px : px + pw - 1, sy, 1, TILE);
          if (isLip) {
            ctx.fillRect(sx, sy, TILE, 1);
            ctx.fillRect(sx, sy + TILE - 2, TILE, 2);
          }
        }
      }
    }
  }

  function drawPortalsAndCastle(c, camX) {
    // 水管食人花（先于水管绘制或紧贴管口上方）
    for (var pr = 0; pr < state.piranhas.length; pr++) {
      var ph = state.piranhas[pr];
      if (!ph.alive) continue;
      var phx = Math.floor(ph.x - camX);
      if (phx < -20 || phx > W + 20) continue;
      if (ph.y < ph.baseY - 1) {
        Sprites.drawEnemy(ctx, c, { kind: "piranha", alive: true }, phx, Math.floor(ph.y), state.frame);
      }
    }

    // 国旗传送门
    for (var i = 0; i < state.portals.length; i++) {
      var pt = state.portals[i];
      var px = Math.floor(pt.col * TILE - camX);
      if (px < -32 || px > W + 32) continue;
      var tc = Countries.get(pt.targetCountry);
      var fc = tc.flagColors || [tc.bannerBg, "#ffffff", "#ffe060"];

      // 拱门柱与国旗色光束
      var beamAlpha = pt.triggered ? 0.18 : (0.45 + 0.25 * Math.sin(state.frame * 0.14));
      ctx.fillStyle = "rgba(255, 240, 140, " + beamAlpha.toFixed(2) + ")";
      ctx.fillRect(px + 2, GROUND_Y - 54, 12, 54);
      ctx.fillStyle = "#ffe060";
      ctx.fillRect(px, GROUND_Y - 56, 2, 56);
      ctx.fillRect(px + 14, GROUND_Y - 56, 2, 56);

      // 顶部三色国旗牌
      ctx.fillStyle = fc[0];
      ctx.fillRect(px - 10, GROUND_Y - 68, 36, 4);
      ctx.fillStyle = fc[1];
      ctx.fillRect(px - 10, GROUND_Y - 64, 36, 4);
      ctx.fillStyle = fc[2];
      ctx.fillRect(px - 10, GROUND_Y - 60, 36, 4);
      ctx.fillStyle = "rgba(12,14,24,0.68)";
      ctx.fillRect(px - 8, GROUND_Y - 66, 32, 9);
      ctx.strokeStyle = "#ffe060";
      ctx.lineWidth = 1;
      ctx.strokeRect(px - 10.5, GROUND_Y - 68.5, 37, 13);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 8px monospace";
      ctx.textAlign = "center";
      ctx.fillText(tc.code, px + 8, GROUND_Y - 59);
    }

    // 终点旗杆
    var fx = Math.floor(188 * TILE - camX);
    if (fx > -24 && fx < W + 24) {
      ctx.fillStyle = "#e8e8f4";
      ctx.fillRect(fx + 7, 48, 3, GROUND_Y - 48 - TILE);
      ctx.fillStyle = "#ffe040";
      ctx.fillRect(fx + 5, 43, 7, 7);
      var fy = state.mode === "clear" ? state.flagSlideY : 54;
      ctx.fillStyle = c.hatMain;
      ctx.fillRect(fx - 12, fy, 19, 11);
      ctx.fillStyle = c.hatTrim;
      ctx.fillRect(fx - 8, fy + 3, 7, 5);
    }

    // 终点城堡
    var cx = Math.floor(194 * TILE - camX);
    if (cx > -64 && cx < W + 64) {
      ctx.fillStyle = c.brickFill;
      ctx.fillRect(cx, GROUND_Y - 48, 52, 48);
      ctx.fillRect(cx + 10, GROUND_Y - 70, 32, 22);
      ctx.fillStyle = c.brickLine;
      for (var m = 0; m < 52; m += 8) ctx.fillRect(cx + m, GROUND_Y - 52, 5, 4);
      for (var m2 = 10; m2 < 42; m2 += 8) ctx.fillRect(cx + m2, GROUND_Y - 74, 5, 4);
      ctx.fillStyle = "#18141c";
      ctx.fillRect(cx + 20, GROUND_Y - 24, 12, 24);
      ctx.fillRect(cx + 22, GROUND_Y - 26, 8, 2);
      ctx.fillRect(cx + 16, GROUND_Y - 62, 6, 8);
      ctx.fillRect(cx + 30, GROUND_Y - 62, 6, 8);
    }
  }

  function drawPlayer(c, p, camX) {
    if (!p) return;
    if (p.invuln > 0 && Math.floor(p.invuln / 3) % 2 === 1) return;
    var x = Math.floor(p.x - camX);
    var y = Math.floor(p.y);
    Sprites.drawMario(ctx, c, p, x, y, state.frame);
  }

  function drawEnemiesAndItems(c, camX) {
    for (var ci = 0; ci < state.coinPickups.length; ci++) {
      var cp = state.coinPickups[ci];
      if (cp.taken) continue;
      var cx = Math.floor(cp.x - camX);
      if (cx < -16 || cx > W + 16) continue;
      Sprites.drawCoin(ctx, cx, Math.floor(cp.y + Math.sin(state.frame * 0.1 + ci) * 1.5), state.frame + ci * 5);
    }

    for (var ii = 0; ii < state.items.length; ii++) {
      var it = state.items[ii];
      var ix = Math.floor(it.x - camX);
      Sprites.drawItem(ctx, it.kind, ix, Math.floor(it.y));
    }

    for (var ei = 0; ei < state.enemies.length; ei++) {
      var en = state.enemies[ei];
      var ex = Math.floor(en.x - camX);
      if (ex < -20 || ex > W + 20) continue;
      Sprites.drawEnemy(ctx, c, en, ex, Math.floor(en.y), state.frame);
    }

    for (var fi = 0; fi < state.fireballs.length; fi++) {
      var fb = state.fireballs[fi];
      var fx = Math.floor(fb.x - camX);
      ctx.fillStyle = "#ff3808";
      ctx.fillRect(fx, Math.floor(fb.y), 7, 7);
      ctx.fillStyle = "#ffe850";
      ctx.fillRect(fx + 2, Math.floor(fb.y) + 2, 3, 3);
    }
  }

  function drawHud(c) {
    ctx.fillStyle = "rgba(10, 12, 24, 0.66)";
    ctx.fillRect(0, 0, W, 27);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "left";
    ctx.fillText("MARIO " + String(state.score).padStart(6, "0"), 6, 12);
    ctx.fillStyle = "#ffe040";
    ctx.fillText("C:" + state.coins, 88, 12);
    ctx.fillStyle = "#90f0a0";
    ctx.fillText("1-" + (state.levelIdx + 1), 120, 12);
    ctx.fillStyle = "#ffffff";
    ctx.fillText("x" + state.lives, 146, 12);

    // 右上角国家徽章（带国旗左侧竖条，切国时轻微高亮描边）
    var fc = c.flagColors || [c.bannerBg, "#ffffff", "#ffe060"];
    var badgeHi = state.bannerTimer > 110;
    ctx.fillStyle = c.bannerBg;
    ctx.fillRect(178, 2, 72, 14);
    ctx.fillStyle = fc[0]; ctx.fillRect(179, 3, 3, 4);
    ctx.fillStyle = fc[1]; ctx.fillRect(179, 7, 3, 4);
    ctx.fillStyle = fc[2]; ctx.fillRect(179, 11, 3, 4);
    ctx.strokeStyle = badgeHi ? "#ffffff" : "#ffe060";
    ctx.lineWidth = badgeHi ? 1.5 : 1;
    ctx.strokeRect(178.5, 2.5, 71, 13);
    ctx.fillStyle = c.bannerFg;
    ctx.textAlign = "center";
    ctx.fillText(c.zh + " " + c.code, 216, 12);

    // 底部一体化进度条 + 8 国打卡护照点
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.fillRect(6, 20, 166, 3);
    for (var pi = 0; pi < state.portals.length; pi++) {
      var px = 6 + (state.portals[pi].col / 190) * 166;
      ctx.fillStyle = state.portals[pi].triggered ? "#78f098" : "#ffe040";
      ctx.fillRect(Math.floor(px) - 1, 18, 3, 7);
    }
    if (state.player) {
      var mx = 6 + Math.min(1, state.player.x / (190 * TILE)) * 166;
      ctx.fillStyle = "#ff4433";
      ctx.fillRect(Math.floor(mx) - 2, 18, 5, 7);
    }

    // 右侧 8 国护照打卡印章点
    for (var vc = 0; vc < 8; vc++) {
      var visited = !!(state.visitedCountries & (1 << vc));
      var cc = Countries.get(vc);
      ctx.fillStyle = visited ? ((cc.flagColors && cc.flagColors[0]) || "#ffe040") : "rgba(255,255,255,0.2)";
      ctx.fillRect(180 + vc * 9, 19, 6, 5);
      if (vc === state.countryIdx) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1;
        ctx.strokeRect(179.5 + vc * 9, 18.5, 7, 6);
      }
    }
  }

  function renderTitleScreen() {
    var c = Countries.get(state.countryIdx);
    var demoCam = (state.frame * 0.7) % 1600;
    Countries.drawBackdrop(ctx, c, demoCam, state.frame, GROUND_Y);

    // 标题舞台悬浮装饰问号砖（让示范跑跳更有生机）
    var demoBlockX = 166;
    var demoBlockY = 148;
    ctx.fillStyle = c.qFill;
    ctx.fillRect(demoBlockX, demoBlockY, 16, 16);
    ctx.fillStyle = "#482208";
    ctx.fillRect(demoBlockX, demoBlockY, 16, 1);
    ctx.fillRect(demoBlockX, demoBlockY + 15, 16, 1);
    ctx.fillRect(demoBlockX, demoBlockY, 1, 16);
    ctx.fillRect(demoBlockX + 15, demoBlockY, 1, 16);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(demoBlockX + 5, demoBlockY + 3, 6, 2);
    ctx.fillRect(demoBlockX + 9, demoBlockY + 5, 2, 3);
    ctx.fillRect(demoBlockX + 7, demoBlockY + 8, 2, 2);
    ctx.fillRect(demoBlockX + 7, demoBlockY + 11, 2, 2);
    Sprites.drawCoin(ctx, 188, 150 + Math.floor(Math.sin(state.frame * 0.12) * 2), state.frame);

    // 标题地面砖（清晰两层，底部嵌入提示条绝不压人）
    for (var col = 0; col < 17; col++) {
      var sx = col * TILE - (Math.floor(demoCam) % TILE);
      ctx.fillStyle = c.groundTop;
      ctx.fillRect(sx, GROUND_Y, TILE, TILE);
      ctx.fillStyle = c.groundBody;
      ctx.fillRect(sx, GROUND_Y + TILE, TILE, TILE);
      ctx.fillStyle = c.groundLine;
      ctx.fillRect(sx, GROUND_Y, TILE, 3);
    }

    // 无遮挡黄金演示区：主角欢快跑跳 + 对应国家怪物陪同巡游
    var jumpArc = Math.abs(Math.sin(state.frame * 0.085)) * 16;
    var demoPlayer = {
      x: 56 + Math.sin(state.frame * 0.025) * 22,
      y: GROUND_Y - 28 - jumpArc,
      vx: 1.5,
      dir: 1,
      big: true,
      fire: false,
      crouching: false,
      onGround: jumpArc < 1.5,
      invuln: 0,
      walkAnim: state.frame
    };
    drawPlayer(c, demoPlayer, 0);
    Sprites.drawEnemy(ctx, c, { kind: "goomba", alive: true, vx: -1 }, 198, GROUND_Y - 16, state.frame);

    // 顶部经典铆钉金框大标题牌（收紧在 y=12..78，给中下舞台留足呼吸空间）
    ctx.fillStyle = "#481008";
    ctx.fillRect(22, 14, 214, 66);
    ctx.fillStyle = "#c82c1c";
    ctx.fillRect(20, 12, 214, 64);
    ctx.fillStyle = "#e84a28";
    ctx.fillRect(23, 15, 208, 58);
    ctx.strokeStyle = "#ffe070";
    ctx.lineWidth = 2;
    ctx.strokeRect(21, 13, 212, 62);
    // 四角铆钉
    ctx.fillStyle = "#ffe890";
    ctx.fillRect(25, 17, 3, 3); ctx.fillRect(226, 17, 3, 3);
    ctx.fillRect(25, 68, 3, 3); ctx.fillRect(226, 68, 3, 3);

    ctx.textAlign = "center";
    ctx.fillStyle = "#2c0a06";
    ctx.font = "bold 21px PingFang SC, sans-serif";
    ctx.fillText("超级玛丽", 129, 39);
    ctx.fillStyle = "#ffe870";
    ctx.fillText("超级玛丽", 127, 37);

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 11px PingFang SC, sans-serif";
    ctx.fillText("世界巡游 · WORLD TOUR", 127, 56);
    ctx.fillStyle = "#ffe098";
    ctx.font = "9px PingFang SC, sans-serif";
    ctx.fillText("首发站：" + c.zh + " (" + c.musicLabel + ")", 127, 69);

    // 8 国徽章阵列（y=82..96，不压舞台主角）
    for (var i = 0; i < 8; i++) {
      var cc = Countries.get(i);
      var bx = 20 + i * 27;
      var by = 82;
      ctx.fillStyle = i === state.countryIdx ? "#ffe060" : cc.bannerBg;
      ctx.fillRect(bx, by, 24, 14);
      if (i === state.countryIdx) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1;
        ctx.strokeRect(bx - 0.5, by - 0.5, 25, 15);
      }
      ctx.fillStyle = i === state.countryIdx ? "#201408" : cc.bannerFg;
      ctx.font = "bold 8px monospace";
      ctx.fillText(cc.code, bx + 12, by + 10);
    }

    // 底部操作条精准落在地面层内 (y=211..238)，零遮挡人物与地标
    ctx.fillStyle = "rgba(10, 12, 22, 0.78)";
    ctx.fillRect(14, 211, 228, 26);
    ctx.strokeStyle = "rgba(255, 224, 112, 0.65)";
    ctx.lineWidth = 1;
    ctx.strokeRect(14.5, 211.5, 227, 25);

    if (Math.floor(state.frame / 22) % 2 === 0) {
      ctx.fillStyle = "#ffe860";
      ctx.font = "bold 10px PingFang SC, sans-serif";
      ctx.fillText("按 START / A 开始环游世界", 128, 223);
    } else {
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 10px PingFang SC, sans-serif";
      ctx.fillText("按 START / A 立即出发", 128, 223);
    }
    ctx.fillStyle = "#c8dcff";
    ctx.font = "8px PingFang SC, sans-serif";
    ctx.fillText("左右 / L / R 切换 8 国画风与配乐", 128, 234);
  }

  function renderFrame() {
    if (!ctx) return;
    if (state.mode === "title") {
      renderTitleScreen();
      return;
    }

    var c = Countries.get(state.countryIdx);
    ctx.save();
    if (state.shakeTimer > 0) {
      var sx = (state.shakeTimer % 2 === 0 ? 1 : -1) * Math.min(2, state.shakeTimer * 0.4);
      var sy = (state.shakeTimer % 3 === 0 ? 1 : -1);
      ctx.translate(sx, sy);
    }

    Countries.drawBackdrop(ctx, c, state.camX, state.frame, GROUND_Y);
    drawPitsAbyss(c, state.camX);
    drawPortalsAndCastle(c, state.camX);
    drawTiles(c, state.camX);
    drawEnemiesAndItems(c, state.camX);
    drawPlayer(c, state.player, state.camX);

    // 粒子与得分飘字
    for (var i = 0; i < state.particles.length; i++) {
      var pt = state.particles[i];
      var sz = pt.size || 3;
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.floor(pt.x - state.camX), Math.floor(pt.y), sz, sz);
    }
    for (var j = 0; j < state.popups.length; j++) {
      var pp = state.popups[j];
      ctx.font = "bold 9px monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#141018";
      ctx.fillText(pp.text, Math.floor(pp.x - state.camX) + 1, Math.floor(pp.y) + 1);
      ctx.fillStyle = pp.color;
      ctx.fillText(pp.text, Math.floor(pp.x - state.camX), Math.floor(pp.y));
    }
    ctx.restore();

    // 切国斜向光波扫屏效果
    if (state.wipeTimer > 0) {
      var prog = 1 - state.wipeTimer / 18;
      var wx = Math.floor(prog * (W + 72)) - 36;
      ctx.save();
      ctx.globalAlpha = 0.28 * (state.wipeTimer / 18);
      ctx.fillStyle = state.wipeColor;
      ctx.fillRect(wx, 0, 28, H);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(wx + 10, 0, 6, H);
      ctx.restore();
    }

    if (state.flashTimer > 0) {
      ctx.fillStyle = "rgba(255,255,255," + (state.flashTimer / 44).toFixed(2) + ")";
      ctx.fillRect(0, 0, W, H);
    }

    drawHud(c);

    if (state.mode === "paused") {
      ctx.fillStyle = "rgba(0,0,0,0.58)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#ffe060";
      ctx.font = "bold 14px PingFang SC, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("已暂停 · 按 START 继续", 128, 118);
    } else if (state.mode === "gameover") {
      ctx.fillStyle = "rgba(6,8,16,0.78)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#ff6858";
      ctx.font = "bold 16px PingFang SC, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("旅途结束 GAME OVER", 128, 62);
      ctx.fillStyle = "#ffe060";
      ctx.font = "10px PingFang SC, sans-serif";
      ctx.fillText("得分 " + state.score + "  ·  金币 " + state.coins, 128, 82);
      ctx.fillStyle = "rgba(255,255,255,0.72)";
      ctx.font = "10px PingFang SC, sans-serif";
      ctx.fillText("按 START 或 A 重新环游世界", 128, 198);
    }
  }

  function exportSnapshot() {
    var payload = {
      v: 2,
      sys: "mario-world-tour",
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
      coinPickups: state.coinPickups,
      cheats: state.cheats
    };
    return JSON.stringify(payload);
  }

  function importSnapshot(raw) {
    var obj = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!obj || obj.sys !== "mario-world-tour") return false;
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
        var r = parseInt(parts[0], 10);
        var c = parseInt(parts[1], 10);
        if (state.tiles[r]) state.tiles[r][c] = obj.tileMods[k];
      });
    }
    if (Array.isArray(obj.portals)) state.portals = obj.portals;
    if (obj.player) state.player = obj.player;
    if (Array.isArray(obj.enemies)) state.enemies = obj.enemies;
    if (Array.isArray(obj.coinPickups)) state.coinPickups = obj.coinPickups;
    if (obj.cheats) state.cheats = Object.assign({}, state.cheats, obj.cheats);
    Audio.setCountryIndex(state.countryIdx);
    Audio.setBgmActive(state.mode === "title" || state.mode === "playing" || state.mode === "clear");
    Audio.setPaused(state.mode === "paused");
    renderFrame();
    return true;
  }

  global.MWT_ENGINE = {
    W: W,
    H: H,
    canvas: function () { return canvas; },
    boot: function () {
      state.mode = "title";
      state.countryIdx = 0;
      state.frame = 0;
      Audio.resetSeq();
      Audio.setCountryIndex(0);
      Audio.setBgmActive(true);
      Audio.setPaused(false);
      renderFrame();
    },
    reset: function () {
      state.mode = "title";
      state.levelIdx = 0;
      state.countryIdx = 0;
      state.frame = 0;
      state.bannerTimer = 0;
      state.flashTimer = 0;
      state.wipeTimer = 0;
      state.shakeTimer = 0;
      Audio.resetSeq();
      Audio.setCountryIndex(0);
      Audio.setBgmActive(true);
      Audio.setPaused(false);
      renderFrame();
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
      renderFrame();
      return Countries.get(state.countryIdx);
    },
    getCheats: function () {
      return [
        { id: "bounceBoots", name: "弹簧跳鞋", desc: "提升起跳高度与滞空，轻松飞越大深坑", active: !!state.cheats.bounceBoots },
        { id: "guardianCharm", name: "旅途护身符", desc: "受击或失足触发保护闪避一次，不损耗体型", active: !!state.cheats.guardianCharm },
        { id: "flameCape", name: "火焰旅者装", desc: "直接换装火焰披风形态，按 A 键发射弹跳火球", active: !!state.cheats.flameCape }
      ];
    },
    setCheat: function (id, on) {
      if (!(id in state.cheats)) return;
      state.cheats[id] = !!on;
      if (id === "flameCape" && state.player) {
        if (on) {
          if (!state.player.big) { state.player.y -= 12; state.player.h = 28; }
          state.player.big = true;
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
      var keepCol = state.player ? Math.floor(state.player.x / TILE) : 3;
      state.lives = 3;
      state.mode = "playing";
      buildLevel(keepLevel);
      var safeCol = Math.max(2, Math.min(state.mapCols - 10, keepCol));
      while (safeCol > 2 && (!state.tiles[13] || state.tiles[13][safeCol] !== 1 || state.tiles[13][safeCol - 1] !== 1)) {
        safeCol--;
      }
      state.player = makePlayer();
      state.player.x = safeCol * TILE;
      state.player.invuln = 120;
      if (state.cheats.flameCape) {
        state.player.big = true;
        state.player.h = 28;
        state.player.y = GROUND_Y - 28;
        state.player.fire = true;
      }
      state.camX = Math.max(0, Math.min(state.mapCols * TILE - W, state.player.x - 84));
      Audio.setCountryIndex(keepCountry);
      Audio.setBgmActive(true);
      Audio.setPaused(false);
      Audio.playSfx("1up");
      state.popups.push({ x: state.player.x + 8, y: state.player.y - 12, text: "原地续关 +3命!", life: 56, color: "#78f098" });
      renderFrame();
      return true;
    },
    state: function () { return state; }
  };
})(typeof window !== "undefined" ? window : global);
