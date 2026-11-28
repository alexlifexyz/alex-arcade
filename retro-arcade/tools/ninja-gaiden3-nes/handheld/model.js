/* 通用掌机样机的配置和命中。游戏以后也用这一份。 */
(function () {
  "use strict";

  var THEMES = {
    snes: {
      id: "snes", name: "超任灰紫", light: true,
      body: "#cfcfd6", bezel: "#28282c", plate: "#b4b1c6",
      btn: { X: "#bdb3f2", Y: "#bdb3f2", A: "#5b2aa8", B: "#5b2aa8" },
      text: "rgba(58,58,70,0.82)",
      dpad: { top: "#525160", bottom: "#343340", line: "rgba(255,255,255,0.45)", stroke: "rgba(30,30,40,0.65)" },
      knob: "#d0222b",
      shell: { body: "#c8c8d2", well: "#b4b1c4", disc: "#3e4150", cross: "#2a2c36", cap: "#2a2a32", face: "#f4f4f6", ink: "#1c1c22" }
    },
    famicom: {
      id: "famicom", name: "红白机", light: true,
      body: "#ebe5d8", bezel: "#2e2526", plate: "#d6ccb6",
      btn: { X: "#b8232c", Y: "#b8232c", A: "#b8232c", B: "#b8232c" },
      text: "rgba(130,32,38,0.88)",
      dpad: { top: "#78242b", bottom: "#4a1418", line: "rgba(255,230,230,0.55)", stroke: "rgba(40,10,12,0.7)" },
      knob: "#d0222b",
      shell: { body: "#ebe4d6", well: "#d9d0c0", disc: "#c8bba6", cross: "#6d242c", cap: "#2a221c", face: "#d23b3b", ink: "#fff" }
    },
    black: {
      id: "black", name: "曜石黑", light: false,
      body: "#3a3d44", bezel: "#101114", plate: "#4a4e56",
      btn: { X: "#3a3c44", Y: "#3a3c44", A: "#2a2c32", B: "#2a2c32" },
      text: "rgba(232,234,238,0.82)",
      dpad: { top: "#32343a", bottom: "#18191c", line: "rgba(255,255,255,0.38)", stroke: "rgba(0,0,0,0.75)" },
      knob: "#d0222b",
      shell: { body: "#07080b", well: "#14161c", disc: "#1c1e24", cross: "#3a3e48", cap: "#1a1c22", face: "#f2f2f4", ink: "#141418" }
    },
    sfc: {
      id: "sfc", name: "超任彩色", light: true,
      body: "#d3d3d8", bezel: "#28282c", plate: "#bcbcc4",
      btn: { X: "#2d64cc", Y: "#2b9b48", A: "#d6302b", B: "#f1bf2d" },
      text: "rgba(58,58,70,0.82)",
      dpad: { top: "#4e5159", bottom: "#303238", line: "rgba(255,255,255,0.45)", stroke: "rgba(20,22,26,0.65)" },
      knob: "#d0222b",
      shell: { body: "#171a22", well: "#101218", disc: "#242833", cross: "#3c4454", cap: "#161820", face: "#f2f2f4", ink: "#141418" }
    },
    mint: {
      id: "mint", name: "薄荷绿", light: true,
      body: "#bfe2d5", bezel: "#22302b", plate: "#a2cfbf",
      btn: { X: "#f4f8f6", Y: "#f4f8f6", A: "#2e8e73", B: "#2e8e73" },
      text: "rgba(28,72,60,0.82)",
      dpad: { top: "#356152", bottom: "#1c382e", line: "rgba(230,255,245,0.5)", stroke: "rgba(15,35,28,0.7)" },
      knob: "#d0222b",
      shell: { body: "#d7eee4", well: "#c3e0d4", disc: "#2c5b4b", cross: "#1b382e", cap: "#1c3c32", face: "#f7fbf8", ink: "#16362c" }
    },
    gba: {
      id: "gba", name: "GBA 灰", light: false,
      body: "#5c6378", bezel: "#2a3142", plate: "#4a5164",
      btn: { X: "#3c7dff", Y: "#3cba4c", A: "#e23d32", B: "#f0c43a" },
      text: "rgba(255,255,255,0.86)",
      dpad: { top: "#2a2d36", bottom: "#15171c", line: "rgba(255,255,255,0.28)", stroke: "rgba(0,0,0,0.7)" },
      knob: "#d0222b",
      shell: { body: "#5c6378", well: "#4a5164", disc: "#2a2e38", cross: "#1a1c22", cap: "#2c3344", face: "#f2f2f4", ink: "#141418" }
    }
  };

  var THEME_ORDER = ["black", "famicom", "snes", "sfc", "mint", "gba"];

  var PRESETS = {
    two: {
      profile: "two",
      actions: [
        { id: "a", key: "A", role: "跳跃" },
        { id: "b", key: "B", role: "加速" }
      ],
      capsules: [
        { id: "select", label: "选择" },
        { id: "start", label: "开始" }
      ],
      shoulders: [
        { id: "l", key: "L" },
        { id: "r", key: "R" }
      ]
    },
    diamond: {
      profile: "diamond",
      actions: [
        { id: "b", key: "B", role: "跳跃" },
        { id: "a", key: "A", role: "攻击" },
        { id: "x", key: "X", role: "手雷" },
        { id: "y", key: "Y", role: "辅助" }
      ],
      capsules: [
        { id: "select", label: "选择" },
        { id: "start", label: "开始" }
      ],
      shoulders: [
        { id: "l", key: "L" },
        { id: "r", key: "R" }
      ]
    },
    six: {
      profile: "six",
      actions: [
        { id: "lp", key: "LP", role: "轻拳" },
        { id: "mp", key: "MP", role: "中拳" },
        { id: "hp", key: "HP", role: "重拳" },
        { id: "lk", key: "LK", role: "轻脚" },
        { id: "mk", key: "MK", role: "中脚" },
        { id: "hk", key: "HK", role: "重脚" }
      ],
      capsules: [
        { id: "coin", label: "投币" },
        { id: "start", label: "开始" }
      ],
      shoulders: []
    },
    single: {
      profile: "single",
      actions: [
        { id: "a", key: "A", role: "落下" }
      ],
      capsules: [
        { id: "select", label: "选择" },
        { id: "start", label: "开始" }
      ],
      shoulders: []
    }
  };

  function faceText(action, face) {
    if (face === "role") return action.role || action.key;
    return action.key || String(action.id || "").toUpperCase();
  }

  function build(state) {
    var preset = PRESETS[state.profile] || PRESETS.two;
    var left = state.left || "dpad";
    if (state.view !== "overlay" && left === "float") left = "stick";
    return {
      profile: preset.profile,
      theme: THEMES[state.theme] || THEMES.snes,
      view: state.view === "landscape" || state.view === "overlay" ? state.view : "portrait",
      skin: state.skin || (state.profile === "diamond" ? "snes" : "gba"),
      face: state.face === "role" ? "role" : "letter",
      left: left,
      stick: left !== "dpad",
      float: left === "float",
      actions: preset.actions,
      capsules: preset.capsules,
      shoulders: preset.shoulders
    };
  }

  function circle(id, x, y, r, text, key) {
    return { id: id, kind: "circle", x: x, y: y, r: r, text: text, key: key };
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function layout(cfg, width, height, aspect) {
    aspect = aspect || (256 / 240);
    if (cfg.view === "overlay") return layoutOverlay(cfg, width, height, aspect);
    return layoutDeck(cfg, width, aspect);
  }

  function layoutDeck(cfg, width, aspect) {
    var W = width;
    var y = 16;
    var hits = [];
    if (cfg.shoulders.length) {
      var shW = 78, shH = 26;
      hits.push({ id: cfg.shoulders[0].id, kind: "rect", x: 22, y: y, w: shW, h: shH, text: cfg.shoulders[0].key });
      hits.push({ id: cfg.shoulders[1].id, kind: "rect", x: W - 22 - shW, y: y, w: shW, h: shH, text: cfg.shoulders[1].key });
      y += shH + 10;
    }
    var bezelX = 18;
    var bezelW = W - 36;
    var screenW = bezelW - 28;
    var screenH = Math.round(screenW / aspect);
    var bezelH = screenH + 52;
    var bezel = { x: bezelX, y: y, w: bezelW, h: bezelH };
    var screen = { x: bezelX + 14, y: y + 14, w: screenW, h: screenH };
    y += bezelH + 8;
    var slogan = { x: W / 2, y: y + 10 };
    y += 22;
    var capW = 74, capH = 30, capGap = 18;
    var capTotal = capW * 2 + capGap;
    var capX = (W - capTotal) / 2;
    cfg.capsules.forEach(function (cap, i) {
      hits.push({ id: cap.id, kind: "rect", x: capX + i * (capW + capGap), y: y, w: capW, h: capH, text: cap.label, capsule: true });
    });
    y += capH + 22;
    var clusterY = y + 78;
    placeCluster(cfg, hits, W * 0.30, clusterY, W * 0.74, clusterY);
    y = clusterY + 96;
    return { w: W, h: y + 16, hits: hits, bezel: bezel, screen: screen, slogan: slogan, view: "deck" };
  }

  function layoutOverlay(cfg, width, height, aspect) {
    var pad = 12;
    var usableH = height - 8;
    var fit = Math.min((width - pad * 2) / (aspect * 1), usableH / 1);
    var screenH = Math.min(usableH, (width - pad * 2) / aspect);
    var screenW = screenH * aspect;
    if (screenW > width - pad * 2) {
      screenW = width - pad * 2;
      screenH = screenW / aspect;
    }
    void fit;
    var screen = {
      x: (width - screenW) / 2,
      y: Math.max(8, (height - screenH) / 2 - 10),
      w: screenW,
      h: screenH
    };
    var hits = [];
    var capW = 64, capH = 28;
    cfg.capsules.forEach(function (cap, i) {
      hits.push({
        id: cap.id, kind: "rect", capsule: true,
        x: screen.x + screen.w - (cfg.capsules.length - i) * (capW + 8) - 8,
        y: screen.y + 10,
        w: capW, h: capH, text: cap.label
      });
    });
    var baseY = screen.y + screen.h - 92;
    placeCluster(cfg, hits, screen.x + 86, baseY, screen.x + screen.w - 96, baseY);
    if (cfg.float) {
      hits.push({ id: "float", kind: "float", x: screen.x, y: screen.y, w: screen.w * 0.46, h: screen.h });
    }
    return { w: width, h: height, hits: hits, bezel: null, screen: screen, slogan: null, view: "overlay" };
  }

  function placeCluster(cfg, hits, lx, ly, rx, ry) {
    if (!cfg.float) {
      if (cfg.stick) hits.push({ id: "stick", kind: "stick", x: lx, y: ly, r: 54 });
      else hits.push({ id: "dpad", kind: "dpad", x: lx, y: ly, arm: 40, thick: 16 });
    }
    var face = cfg.face;
    if (cfg.profile === "two") {
      var r = 24;
      var ax = rx + 24, ay = ry - 36;
      var bx = rx - 24, by = ry + 36;
      hits.push(circle("a", ax, ay, r, faceText(cfg.actions[0], face), cfg.actions[0].key));
      hits.push(circle("b", bx, by, r, faceText(cfg.actions[1], face), cfg.actions[1].key));
      hits.push({
        id: "pill", kind: "pill",
        x: (ax + bx) / 2, y: (ay + by) / 2,
        x1: ax, y1: ay, x2: bx, y2: by, cap: 34
      });
    } else if (cfg.profile === "diamond") {
      var orbit = 52, br = 22;
      var map = { b: [0, 1], a: [1, 0], x: [0, -1], y: [-1, 0] };
      cfg.actions.forEach(function (act) {
        var d = map[act.id] || [0, 1];
        hits.push(circle(act.id, rx + d[0] * orbit, ry + d[1] * orbit, br, faceText(act, face), act.key));
      });
    } else if (cfg.profile === "six") {
      var sr = 18, sx = 46, sy = 48;
      cfg.actions.forEach(function (act, i) {
        var col = i % 3, row = Math.floor(i / 3);
        hits.push(circle(act.id, rx + (col - 1) * sx, ry + (row - 0.5) * sy, sr, faceText(act, face), act.key));
      });
    } else {
      hits.push(circle(cfg.actions[0].id, rx, ry, 52, faceText(cfg.actions[0], face), cfg.actions[0].key));
    }
  }

  function pointIn(hit, x, y) {
    if (hit.kind === "circle" || hit.kind === "stick") {
      var dx = x - hit.x, dy = y - hit.y;
      return dx * dx + dy * dy <= hit.r * hit.r;
    }
    if (hit.kind === "rect" || hit.kind === "float") {
      return x >= hit.x && y >= hit.y && x <= hit.x + hit.w && y <= hit.y + hit.h;
    }
    if (hit.kind === "dpad") {
      var adx = Math.abs(x - hit.x), ady = Math.abs(y - hit.y);
      return (adx <= hit.arm && ady <= hit.thick) || (ady <= hit.arm && adx <= hit.thick);
    }
    return false;
  }

  function hitAt(hits, x, y) {
    var i, best = null;
    for (i = hits.length - 1; i >= 0; i--) {
      var hit = hits[i];
      if (hit.kind === "pill" || hit.kind === "float") continue;
      if (pointIn(hit, x, y)) return hit;
    }
    for (i = 0; i < hits.length; i++) {
      if (hits[i].kind === "float" && pointIn(hits[i], x, y)) return hits[i];
    }
    return best;
  }

  function edgeOf(hit, side) {
    return (hit.edges && hit.edges[side]) || 0;
  }

  function inRound(hit, x, y) {
    var rx = hit.w / 2, ry = hit.h / 2;
    if (rx < 1 || ry < 1) return false;
    var dx = (x - (hit.x + rx)) / rx;
    var dy = (y - (hit.y + ry)) / ry;
    return dx * dx + dy * dy <= 1;
  }

  function inFrame(hit, x, y) {
    return x >= hit.x && y >= hit.y && x < hit.x + hit.w && y < hit.y + hit.h;
  }

  function inStrip(hit, x, y) {
    var l = edgeOf(hit, "l"), t = edgeOf(hit, "t"), r = edgeOf(hit, "r"), b = edgeOf(hit, "b");
    if (hit.round) {
      var pad = Math.max(l, r, t, b);
      if (pad <= 0) return false;
      var rx = hit.w / 2 + pad, ry = hit.h / 2 + pad;
      var dx = (x - (hit.x + hit.w / 2)) / rx;
      var dy = (y - (hit.y + hit.h / 2)) / ry;
      return dx * dx + dy * dy <= 1;
    }
    if (r && x >= hit.x + hit.w && x < hit.x + hit.w + r && y >= hit.y - t && y < hit.y + hit.h + b) return true;
    if (l && x >= hit.x - l && x < hit.x && y >= hit.y - t && y < hit.y + hit.h + b) return true;
    if (t && y >= hit.y - t && y < hit.y && x >= hit.x - l && x < hit.x + hit.w + r) return true;
    if (b && y >= hit.y + hit.h && y < hit.y + hit.h + b && x >= hit.x - l && x < hit.x + hit.w + r) return true;
    return false;
  }

  function dpadState(hit, x, y) {
    var cx = hit.x + hit.w / 2;
    var cy = hit.y + hit.h / 2;
    var pad = Math.max(edgeOf(hit, "l"), edgeOf(hit, "r"), edgeOf(hit, "t"), edgeOf(hit, "b"), 12);
    var maxR = Math.max(hit.w, hit.h) * 0.50 + pad;
    var dx = x - cx, dy = y - cy;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > maxR) return { dirs: [], hot: false };
    var dead = Math.min(hit.w, hit.h) * 0.11;
    if (dist < dead) return { dirs: [], hot: true };
    var nx = dx / dist, ny = dy / dist;
    var dirs = [];
    if (ny < -0.3827) dirs.push("up");
    if (ny > 0.3827) dirs.push("down");
    if (nx < -0.3827) dirs.push("left");
    if (nx > 0.3827) dirs.push("right");
    return { dirs: dirs, hot: true };
  }

  function touchAt(hits, x, y) {
    var matched = [];
    var i;
    for (i = 0; i < hits.length; i++) {
      var hit = hits[i];
      if (hit.kind === "dpad") {
        var state = dpadState(hit, x, y);
        if (state.hot) matched.push({ hit: hit, inside: true, dirs: state.dirs });
      } else if (hit.kind === "stick") {
        var sdx = x - hit.x, sdy = y - hit.y;
        var sr = hit.r + 18;
        if (sdx * sdx + sdy * sdy <= sr * sr) {
          matched.push({ hit: hit, inside: true, dirs: stickDirs(sdx, sdy, hit.r) });
        }
      } else {
        var inside = hit.round ? inRound(hit, x, y) : inFrame(hit, x, y);
        if (inside || inStrip(hit, x, y)) matched.push({ hit: hit, inside: inside, dirs: null });
      }
    }
    var buttons = [];
    var pad = null;
    for (i = 0; i < matched.length; i++) {
      if (matched[i].hit.kind === "dpad" || matched[i].hit.kind === "stick") pad = matched[i];
      else buttons.push(matched[i]);
    }
    var insideBtns = [];
    for (i = 0; i < buttons.length; i++) if (buttons[i].inside) insideBtns.push(buttons[i]);
    var use = insideBtns.length ? insideBtns : buttons;
    var combo = false;
    for (i = 0; i < use.length; i++) {
      var many = use[i].hit.inputs || [use[i].hit.id];
      if (many.length > 1) combo = true;
    }
    if (!combo && use.length > 1) {
      var best = use[0];
      var bestD = 1e15;
      for (i = 0; i < use.length; i++) {
        var h = use[i].hit;
        var dx = x - (h.x + h.w / 2);
        var dy = y - (h.y + h.h / 2);
        var dist = dx * dx + dy * dy;
        if (dist < bestD) { bestD = dist; best = use[i]; }
      }
      use = [best];
    }
    var out = [];
    var seen = {};
    var hot = false;
    function add(id) {
      if (!id || seen[id]) return;
      seen[id] = 1;
      out.push(id);
    }
    if (pad) {
      hot = true;
      for (i = 0; i < pad.dirs.length; i++) add(pad.dirs[i]);
    }
    for (i = 0; i < use.length; i++) {
      var list = use[i].hit.inputs || [use[i].hit.id];
      var j;
      for (j = 0; j < list.length; j++) add(list[j]);
    }
    for (i = 0; i < out.length; i++) {
      if (out[i] === "menu") return { inputs: ["menu"], hot: false };
    }
    return { inputs: out, hot: hot };
  }

  function dpadDir(hit, x, y) {
    var dx = x - hit.x, dy = y - hit.y;
    if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? "left" : "right";
    return dy < 0 ? "up" : "down";
  }

  function stickDirs(dx, dy, limit) {
    var mag = Math.sqrt(dx * dx + dy * dy);
    if (mag < limit * 0.22) return [];
    var ang = Math.atan2(dy, dx);
    var sector = Math.round(ang / (Math.PI / 4));
    var names = ["right", "down", "left", "up"];
    var out = [];
    var a = ((sector % 8) + 8) % 8;
    if (a % 2 === 0) out.push(names[a / 2]);
    else {
      out.push(names[(a - 1) / 2]);
      out.push(names[((a + 1) / 2) % 4]);
    }
    return out;
  }

  function skinLayout(cfg, width, aspect) {
    aspect = aspect || (256 / 240);
    var W = width;
    var top = cfg.shoulders.length ? 46 : 14;
    var screenW = W - 72;
    var screenH = Math.round(screenW / aspect);
    var bezel = { x: 16, y: top, w: W - 32, h: screenH + 86 };
    var game = { x: bezel.x + 16, y: bezel.y + 36, w: bezel.w - 32, h: screenH };
    var chipY = game.y + game.h + 12;
    var chipW = 58, chipH = 22;
    var hits = {
      game: game,
      orientBtn: { x: bezel.x + 18, y: chipY, w: chipW, h: chipH },
      fsBtn: { x: bezel.x + 18 + chipW + 8, y: chipY, w: chipW, h: chipH },
      skinBtn: { x: bezel.x + bezel.w - 18 - chipW, y: chipY, w: chipW, h: chipH }
    };
    var capW = 74, capH = 32, capGap = 18;
    var capY = bezel.y + bezel.h + 34;
    var capTotal = cfg.capsules.length * capW + Math.max(0, cfg.capsules.length - 1) * capGap;
    var capX = (W - capTotal) / 2;
    hits.capsuleRowY = capY;
    var list = [];
    cfg.capsules.forEach(function (cap, i) {
      var box = { id: cap.id, kind: "rect", capsule: true, x: capX + i * (capW + capGap), y: capY, w: capW, h: capH, text: cap.label };
      hits[cap.id] = box;
      list.push(box);
    });
    cfg.shoulders.forEach(function (sh, i) {
      var box = { id: sh.id, kind: "rect", x: i ? W - 28 - 84 : 28, y: 12, w: 84, h: 26, text: sh.key };
      hits[sh.id] = box;
      list.push(box);
    });
    var size = 36;
    var clusterY = capY + capH + 118;
    var lx = Math.round(W * 0.29);
    var rx = Math.round(W * 0.73);
    hits.dpadCenter = { x: lx, y: clusterY, size: size };
    if (!cfg.stick) {
      var span = size * 2.9, thick = size * 1.05;
      hits.up = { x: lx - thick / 2, y: clusterY - span / 2, w: thick, h: span / 2 };
      hits.down = { x: lx - thick / 2, y: clusterY, w: thick, h: span / 2 };
      hits.left = { x: lx - span / 2, y: clusterY - thick / 2, w: span / 2, h: thick };
      hits.right = { x: lx, y: clusterY - thick / 2, w: span / 2, h: thick };
      list.push({ id: "dpad", kind: "dpad", x: lx, y: clusterY, arm: size * 1.45, thick: size * 0.55 });
    } else if (!cfg.float) {
      list.push({ id: "stick", kind: "stick", x: lx, y: clusterY, r: Math.round(1.5 * size) });
    }
    var plateR = Math.round(1.5 * size + 10);
    if (cfg.profile === "two") {
      var ax = rx + 24, ay = clusterY - 36, bx = rx - 24, by = clusterY + 36;
      hits.twoButton = { x: rx, y: clusterY, xA: ax, yA: ay, xB: bx, yB: by, pillR: 36, plateR: plateR };
      pushCircle(hits, list, cfg.actions[0], ax, ay, 26);
      pushCircle(hits, list, cfg.actions[1], bx, by, 26);
    } else if (cfg.profile === "diamond") {
      hits.diamond = { x: rx, y: clusterY, plateR: plateR };
      var orbit = 50, map = { b: [0, 1], a: [1, 0], x: [0, -1], y: [-1, 0] };
      cfg.actions.forEach(function (act) {
        var d = map[act.id] || [0, 1];
        pushCircle(hits, list, act, rx + d[0] * orbit, clusterY + d[1] * orbit, 23);
      });
    } else if (cfg.profile === "six") {
      cfg.actions.forEach(function (act, i) {
        var col = i % 3, row = Math.floor(i / 3);
        pushCircle(hits, list, act, rx + (col - 1) * 46, clusterY + (row - 0.5) * 50, 18);
      });
    } else {
      pushCircle(hits, list, cfg.actions[0], rx, clusterY, 48);
    }
    var info = {
      slogan: "Alex 游戏百宝箱",
      pad: { stick: !!cfg.stick && !cfg.float },
      actions: cfg.actions.map(function (act) {
        return { id: act.id, key: act.key, label: faceText(act, cfg.face) };
      }),
      capsules: cfg.capsules.map(function (cap) { return { id: cap.id, label: cap.label }; }),
      shoulders: cfg.shoulders.map(function (sh) { return { id: sh.id, key: sh.key, label: sh.key }; })
    };
    return {
      w: W,
      h: clusterY + plateR + 36,
      hits: list,
      hitboxes: hits,
      bezel: bezel,
      screen: game,
      info: info,
      view: "deck"
    };
  }

  function pushCircle(hits, list, act, x, y, r) {
    var box = { id: act.id, kind: "circle", x: x, y: y, r: r, key: act.key, text: faceText(act, "letter") };
    hits[act.id] = box;
    list.push(box);
  }

  window.HANDHELD_MODEL = {
    THEMES: THEMES,
    PRESETS: PRESETS,
    build: build,
    THEME_ORDER: THEME_ORDER,
    layout: layout,
    hitAt: hitAt,
    dpadDir: dpadDir,
    stickDirs: stickDirs,
    roundRectPath: roundRectPath,
    faceText: faceText,
    skinLayout: skinLayout,
    deltaLayout: deltaLayout,
    fullscreenLayout: fullscreenLayout,
    touchAt: touchAt,
    DELTA_SKINS: DELTA_SKINS
  };

  var DELTA_SKINS = {
    gba: {
      name: "GBA",
      portrait: { file: "gba-portrait.png", w: 320, h: 274, items: [
        { kind: "dpad", x: 15, y: 61, w: 128, h: 128, edges: { t: 15, r: 15, b: 15, l: 15 }, asset: "gba-key-dpad.png" },
        { id: "a", x: 249, y: 74, w: 56, h: 56, edges: { r: 15 }, asset: "gba-key-a.png", round: true, cover: 1.12 },
        { id: "b", x: 180, y: 120, w: 56, h: 56, asset: "gba-key-b.png", round: true, cover: 1.12 },
        { id: "l", x: 0, y: 2, w: 108, h: 30, asset: "gba-key-l.png" },
        { id: "r", x: 212, y: 2, w: 108, h: 30, asset: "gba-key-r.png" },
        { id: "menu", x: 86, y: 215, w: 17, h: 17, edges: { b: 13, l: 12, r: 12 }, asset: "gba-key-menu.png", round: true },
        { id: "select", x: 152, y: 215, w: 17, h: 17, edges: { b: 13, l: 12, r: 12 }, asset: "gba-key-start.png", round: true },
        { id: "start", x: 218, y: 215, w: 17, h: 17, edges: { b: 13, l: 12, r: 12 }, asset: "gba-key-start.png", round: true },
      ] },
      landscape: { file: "gba-landscape.png", w: 812, h: 375, sink: "gba-landscape-sink.png", items: [
        { kind: "dpad", x: 30, y: 199, w: 161, h: 161, edges: { t: 20, r: 20, b: 20, l: 30 }, press: "fade", asset: "gba-land-key-dpad.png" },
        { id: "a", x: 707, y: 228, w: 75, h: 75, edges: { r: 30 }, round: true, press: "fade", asset: "gba-land-key-a.png" },
        { id: "b", x: 632, y: 285, w: 75, h: 75, round: true, press: "fade", asset: "gba-land-key-b.png" },
        { id: "l", x: 15, y: 15, w: 100, h: 40, press: "fade", asset: "gba-land-key-l.png" },
        { id: "r", x: 697, y: 15, w: 100, h: 40, press: "fade", asset: "gba-land-key-r.png" },
        { id: "start", x: 416, y: 335, w: 73, h: 26, edges: { l: 10 }, press: "fade", asset: "gba-land-key-start.png" },
        { id: "select", x: 323, y: 335, w: 73, h: 26, edges: { r: 10 }, press: "fade", asset: "gba-land-key-select.png" },
        { id: "menu", x: 371, y: 15, w: 73, h: 26, press: "fade", asset: "gba-land-key-menu.png" },
      ] },
    },
    snes: {
      name: "超任",
      portrait: { file: "snes-portrait.png", w: 320, h: 274, sink: "snes-portrait-sink.png", items: [
        { kind: "dpad", x: 6, y: 56, w: 132, h: 132, edges: { t: 15, r: 15, b: 15, l: 15 }, press: "fade", asset: "snes-key-dpad.png" },
        { id: "a", x: 250, y: 96, w: 51, h: 51, edges: { r: 19 }, round: true, press: "fade", asset: "snes-key-a.png" },
        { id: "b", x: 205, y: 141, w: 51, h: 51, round: true, press: "fade", asset: "snes-key-b.png" },
        { id: "l", x: 0, y: 0, w: 97, h: 29, press: "fade", asset: "snes-key-l.png" },
        { id: "r", x: 224, y: 0, w: 97, h: 29, press: "fade", asset: "snes-key-r.png" },
        { id: "menu", x: 84, y: 205, w: 21, h: 21, edges: { b: 14, l: 12, r: 12 }, press: "fade", asset: "snes-key-menu.png" },
        { id: "select", x: 150, y: 205, w: 21, h: 21, edges: { b: 14, l: 12, r: 12 }, press: "fade", asset: "snes-key-select.png" },
        { id: "start", x: 216, y: 205, w: 21, h: 21, edges: { b: 14, l: 12, r: 12 }, press: "fade", asset: "snes-key-start.png" },
        { id: "y", x: 159, y: 96, w: 51, h: 51, round: true, press: "fade", asset: "snes-key-y.png" },
        { id: "x", x: 203, y: 50, w: 51, h: 51, round: true, press: "fade", asset: "snes-key-x.png" },
      ] },
      landscape: { file: "snes-landscape.png", w: 812, h: 375, sink: "snes-landscape-sink.png", items: [
        { kind: "dpad", x: 30, y: 199, w: 161, h: 161, edges: { t: 20, r: 20, b: 20, l: 30 }, press: "fade", asset: "snes-land-key-dpad.png" },
        { id: "a", x: 708, y: 238, w: 53, h: 53, edges: { r: 51 }, round: true, press: "fade", asset: "snes-land-key-a.png" },
        { id: "b", x: 660, y: 287, w: 53, h: 53, edges: { b: 35 }, round: true, press: "fade", asset: "snes-land-key-b.png" },
        { id: "l", x: 15, y: 15, w: 100, h: 40, press: "fade", asset: "snes-land-key-l.png" },
        { id: "r", x: 697, y: 15, w: 100, h: 40, press: "fade", asset: "snes-land-key-r.png" },
        { id: "start", x: 416, y: 335, w: 73, h: 26, edges: { l: 10 }, press: "fade", asset: "snes-land-key-start.png" },
        { id: "select", x: 323, y: 335, w: 73, h: 26, edges: { r: 10 }, press: "fade", asset: "snes-land-key-select.png" },
        { id: "menu", x: 371, y: 15, w: 73, h: 26, press: "fade", asset: "snes-land-key-menu.png" },
        { id: "x", x: 658, y: 188, w: 53, h: 53, round: true, press: "fade", asset: "snes-land-key-x.png" },
        { id: "y", x: 610, y: 238, w: 53, h: 53, round: true, press: "fade", asset: "snes-land-key-y.png" },
      ] },
    },
    nes: {
      name: "红白机",
      portrait: { file: "nes-portrait.png", w: 302, h: 261, items: [
        { kind: "dpad", x: 13, y: 53, w: 121, h: 121, edges: { t: 15, r: 15, b: 15, l: 22 }, press: "fade", asset: "nes-key-dpad.png" },
        { id: "a", x: 233, y: 82, w: 56, h: 56, edges: { r: 23 }, round: true, press: "fade", asset: "nes-key-a.png" },
        { id: "b", x: 162, y: 82, w: 56, h: 56, round: true, press: "fade", asset: "nes-key-b.png" },
        { id: "menu", x: 73, y: 202, w: 37, h: 13, edges: { t: 15, r: 15, b: 15, l: 15 }, press: "fade", asset: "nes-key-menu.png" },
        { id: "select", x: 133, y: 202, w: 37, h: 13, edges: { t: 15, r: 15, b: 15, l: 15 }, press: "fade", asset: "nes-key-select.png" },
        { id: "start", x: 193, y: 202, w: 37, h: 13, edges: { t: 15, r: 15, b: 15, l: 15 }, press: "fade", asset: "nes-key-start.png" },
      ] },
      landscape: { file: "nes-landscape.png", w: 812, h: 375, sink: "nes-landscape-sink.png", items: [
        { kind: "dpad", x: 30, y: 207, w: 153, h: 153, edges: { l: 30 }, press: "fade", asset: "nes-land-key-dpad.png" },
        { id: "a", x: 708, y: 221, w: 74, h: 74, edges: { r: 30 }, round: true, press: "fade", asset: "nes-land-key-a.png" },
        { id: "b", x: 643, y: 286, w: 74, h: 74, round: true, press: "fade", asset: "nes-land-key-b.png" },
        { id: "start", x: 416, y: 334, w: 73, h: 26, press: "fade", asset: "nes-land-key-start.png" },
        { id: "select", x: 323, y: 334, w: 73, h: 26, press: "fade", asset: "nes-land-key-select.png" },
        { id: "menu", x: 370, y: 15, w: 73, h: 26, press: "fade", asset: "nes-land-key-menu.png" },
      ] },
    },
    gbc: {
      name: "GBC",
      portrait: { file: "gbc-portrait.png", w: 320, h: 274, sink: "gbc-portrait-sink.png", items: [
        { kind: "dpad", x: 6, y: 56, w: 132, h: 132, edges: { t: 15, r: 15, b: 15, l: 15 }, press: "fade", asset: "gbc-key-dpad.png" },
        { id: "a", x: 241, y: 62, w: 64, h: 64, edges: { r: 15 }, round: true, press: "fade", asset: "gbc-key-a.png" },
        { id: "b", x: 176, y: 121, w: 64, h: 64, round: true, press: "fade", asset: "gbc-key-b.png" },
        { id: "menu", x: 78, y: 211, w: 33, h: 16, edges: { b: 13, l: 12, r: 12 }, press: "fade", asset: "gbc-key-menu.png" },
        { id: "select", x: 144, y: 211, w: 33, h: 16, edges: { b: 13, l: 12, r: 12 }, press: "fade", asset: "gbc-key-select.png" },
        { id: "start", x: 210, y: 211, w: 33, h: 16, edges: { b: 13, l: 12, r: 12 }, press: "fade", asset: "gbc-key-start.png" },
      ] },
      landscape: { file: "gbc-landscape.png", w: 812, h: 375, sink: "gbc-landscape-sink.png", items: [
        { kind: "dpad", x: 60, y: 231, w: 131, h: 131, edges: { t: 15, r: 15, b: 15, l: 15 }, press: "fade", asset: "gbc-land-key-dpad.png" },
        { id: "a", x: 670, y: 242, w: 64, h: 64, edges: { r: 16 }, round: true, press: "fade", asset: "gbc-land-key-a.png" },
        { id: "b", x: 604, y: 295, w: 64, h: 64, edges: { b: 16 }, round: true, press: "fade", asset: "gbc-land-key-b.png" },
        { id: "start", x: 428, y: 334, w: 49, h: 23, edges: { b: 18 }, press: "fade", asset: "gbc-land-key-start.png" },
        { id: "select", x: 332, y: 334, w: 49, h: 23, edges: { b: 18 }, press: "fade", asset: "gbc-land-key-select.png" },
        { id: "menu", x: 60, y: 18, w: 49, h: 23, edges: { t: 18, l: 13 }, press: "fade", asset: "gbc-land-key-menu.png" },
      ] },
    },
  };

  window.HANDHELD_MODEL.DELTA_SKINS = DELTA_SKINS;
  window.HANDHELD_MODEL.RA = {"nes": {"portrait": [{"id": "left", "inputs": ["left"], "x": 0.1254, "y": 0.6116, "w": 0.1708, "h": 0.2207, "img": ""}, {"id": "right", "inputs": ["right"], "x": 0.3694, "y": 0.6116, "w": 0.1708, "h": 0.2207, "img": ""}, {"id": "up", "inputs": ["up"], "x": 0.2474, "y": 0.454, "w": 0.1708, "h": 0.2207, "img": ""}, {"id": "down", "inputs": ["down"], "x": 0.2474, "y": 0.7693, "w": 0.1708, "h": 0.2207, "img": ""}, {"id": "start", "inputs": ["start"], "x": 0.522, "y": 0.2701, "w": 0.0529, "h": 0.0525, "img": "start.png", "file": "ra-nes-start.png"}, {"id": "select", "inputs": ["select"], "x": 0.522, "y": 0.0863, "w": 0.0529, "h": 0.0525, "img": "select.png", "file": "ra-nes-select.png"}, {"id": "b", "inputs": ["b"], "x": 0.716, "y": 0.6904, "w": 0.1627, "h": 0.2101, "img": "b.png", "file": "ra-nes-b.png"}, {"id": "a", "inputs": ["a"], "x": 0.8787, "y": 0.6904, "w": 0.1627, "h": 0.2101, "img": "a.png", "file": "ra-nes-a.png"}, {"id": "left+down", "inputs": ["left", "down"], "x": 0.1254, "y": 0.7693, "w": 0.1602, "h": 0.3415, "img": ""}, {"id": "right+up", "inputs": ["right", "up"], "x": 0.3694, "y": 0.454, "w": 0.1602, "h": 0.3415, "img": ""}, {"id": "up+left", "inputs": ["up", "left"], "x": 0.1254, "y": 0.454, "w": 0.1602, "h": 0.3415, "img": ""}, {"id": "down+right", "inputs": ["down", "right"], "x": 0.3694, "y": 0.7693, "w": 0.1602, "h": 0.3415, "img": ""}, {"id": "dpad", "inputs": [], "x": 0.2474, "y": 0.62, "w": 0.205, "h": 0.2732, "img": "dpad.png", "file": "ra-nes-dpad.png"}], "landscape": [{"id": "left", "inputs": ["left"], "x": 0.0887, "y": 0.5, "w": 0.0973, "h": 0.3624, "img": ""}, {"id": "right", "inputs": ["right"], "x": 0.2277, "y": 0.5, "w": 0.0973, "h": 0.3624, "img": ""}, {"id": "up", "inputs": ["up"], "x": 0.1579, "y": 0.2412, "w": 0.0973, "h": 0.3624, "img": ""}, {"id": "down", "inputs": ["down"], "x": 0.1579, "y": 0.7588, "w": 0.0973, "h": 0.3624, "img": ""}, {"id": "start", "inputs": ["start"], "x": 0.6043, "y": 0.7804, "w": 0.0301, "h": 0.0949, "img": "start.png", "file": "ra-nes-start.png"}, {"id": "select", "inputs": ["select"], "x": 0.4189, "y": 0.7804, "w": 0.0301, "h": 0.0949, "img": "select.png", "file": "ra-nes-select.png"}, {"id": "b", "inputs": ["b"], "x": 0.8117, "y": 0.7157, "w": 0.0927, "h": 0.3451, "img": "b.png", "file": "ra-nes-b.png"}, {"id": "a", "inputs": ["a"], "x": 0.9137, "y": 0.7157, "w": 0.0927, "h": 0.3451, "img": "a.png", "file": "ra-nes-a.png"}, {"id": "left+down", "inputs": ["left", "down"], "x": 0.0887, "y": 0.7588, "w": 0.0579, "h": 0.2157, "img": ""}, {"id": "right+up", "inputs": ["right", "up"], "x": 0.2277, "y": 0.2412, "w": 0.0579, "h": 0.2157, "img": ""}, {"id": "up+left", "inputs": ["up", "left"], "x": 0.0887, "y": 0.2412, "w": 0.0579, "h": 0.2157, "img": ""}, {"id": "down+right", "inputs": ["down", "right"], "x": 0.2277, "y": 0.7588, "w": 0.0579, "h": 0.2157, "img": ""}, {"id": "dpad", "inputs": [], "x": 0.1579, "y": 0.5, "w": 0.1183, "h": 0.4403, "img": "dpad.png", "file": "ra-nes-dpad.png"}]}, "snes": {"portrait": [{"id": "left", "inputs": ["left"], "x": 0.1855, "y": 0.6745, "w": 0.1797, "h": 0.2186, "img": ""}, {"id": "right", "inputs": ["right"], "x": 0.4422, "y": 0.6745, "w": 0.1797, "h": 0.2186, "img": ""}, {"id": "up", "inputs": ["up"], "x": 0.3139, "y": 0.5183, "w": 0.1797, "h": 0.2186, "img": ""}, {"id": "down", "inputs": ["down"], "x": 0.3139, "y": 0.8307, "w": 0.1797, "h": 0.2186, "img": ""}, {"id": "start", "inputs": ["start"], "x": 0.4487, "y": 0.2919, "w": 0.0642, "h": 0.0781, "img": "start.png", "file": "ra-snes-start.png"}, {"id": "select", "inputs": ["select"], "x": 0.2689, "y": 0.2919, "w": 0.0642, "h": 0.0781, "img": "select.png", "file": "ra-snes-select.png"}, {"id": "a", "inputs": ["a"], "x": 0.8359, "y": 0.4923, "w": 0.1498, "h": 0.1822, "img": "a.png", "file": "ra-snes-a.png"}, {"id": "b", "inputs": ["b"], "x": 0.7075, "y": 0.6485, "w": 0.1498, "h": 0.1822, "img": "b.png", "file": "ra-snes-b.png"}, {"id": "x", "inputs": ["x"], "x": 0.7075, "y": 0.3362, "w": 0.1498, "h": 0.1822, "img": "x.png", "file": "ra-snes-x.png"}, {"id": "y", "inputs": ["y"], "x": 0.5792, "y": 0.4923, "w": 0.1498, "h": 0.1822, "img": "y.png", "file": "ra-snes-y.png"}, {"id": "l", "inputs": ["l"], "x": 0.0935, "y": 0.0925, "w": 0.107, "h": 0.0651, "img": "l1.png", "file": "ra-snes-l.png"}, {"id": "r", "inputs": ["r"], "x": 0.9065, "y": 0.0925, "w": 0.107, "h": 0.0651, "img": "r1.png", "file": "ra-snes-r.png"}, {"id": "left+down", "inputs": ["left", "down"], "x": 0.1855, "y": 0.8307, "w": 0.107, "h": 0.1301, "img": ""}, {"id": "right+up", "inputs": ["right", "up"], "x": 0.4422, "y": 0.5183, "w": 0.107, "h": 0.1301, "img": ""}, {"id": "up+left", "inputs": ["up", "left"], "x": 0.1855, "y": 0.5183, "w": 0.107, "h": 0.1301, "img": ""}, {"id": "down+right", "inputs": ["down", "right"], "x": 0.4422, "y": 0.8307, "w": 0.107, "h": 0.1301, "img": ""}, {"id": "dpad", "inputs": [], "x": 0.3139, "y": 0.6808, "w": 0.2157, "h": 0.2707, "img": "dpad.png", "file": "ra-snes-dpad.png"}], "landscape": [{"id": "left", "inputs": ["left"], "x": 0.0879, "y": 0.7508, "w": 0.0958, "h": 0.1558, "img": ""}, {"id": "right", "inputs": ["right"], "x": 0.2247, "y": 0.7508, "w": 0.0958, "h": 0.1558, "img": ""}, {"id": "up", "inputs": ["up"], "x": 0.156, "y": 0.6396, "w": 0.0958, "h": 0.1558, "img": ""}, {"id": "down", "inputs": ["down"], "x": 0.156, "y": 0.8621, "w": 0.0958, "h": 0.1558, "img": ""}, {"id": "start", "inputs": ["start"], "x": 0.6351, "y": 0.8807, "w": 0.0399, "h": 0.0464, "img": "start.png", "file": "ra-snes-start.png"}, {"id": "select", "inputs": ["select"], "x": 0.3729, "y": 0.8807, "w": 0.0399, "h": 0.0464, "img": "select.png", "file": "ra-snes-select.png"}, {"id": "a", "inputs": ["a"], "x": 0.9201, "y": 0.7508, "w": 0.0798, "h": 0.1298, "img": "a.png", "file": "ra-snes-a.png"}, {"id": "b", "inputs": ["b"], "x": 0.8517, "y": 0.8621, "w": 0.0798, "h": 0.1298, "img": "b.png", "file": "ra-snes-b.png"}, {"id": "x", "inputs": ["x"], "x": 0.8517, "y": 0.6396, "w": 0.0798, "h": 0.1298, "img": "x.png", "file": "ra-snes-x.png"}, {"id": "y", "inputs": ["y"], "x": 0.7833, "y": 0.7508, "w": 0.0798, "h": 0.1298, "img": "y.png", "file": "ra-snes-y.png"}, {"id": "l", "inputs": ["l"], "x": 0.105, "y": 0.0832, "w": 0.057, "h": 0.0464, "img": "l1.png", "file": "ra-snes-l.png"}, {"id": "r", "inputs": ["r"], "x": 0.903, "y": 0.0832, "w": 0.057, "h": 0.0464, "img": "r1.png", "file": "ra-snes-r.png"}, {"id": "left+down", "inputs": ["left", "down"], "x": 0.0879, "y": 0.8621, "w": 0.057, "h": 0.0927, "img": ""}, {"id": "right+up", "inputs": ["right", "up"], "x": 0.2247, "y": 0.6396, "w": 0.057, "h": 0.0927, "img": ""}, {"id": "up+left", "inputs": ["up", "left"], "x": 0.0879, "y": 0.6396, "w": 0.057, "h": 0.0927, "img": ""}, {"id": "down+right", "inputs": ["down", "right"], "x": 0.2247, "y": 0.8621, "w": 0.057, "h": 0.0927, "img": ""}, {"id": "dpad", "inputs": [], "x": 0.156, "y": 0.7508, "w": 0.1164, "h": 0.1893, "img": "dpad.png", "file": "ra-snes-dpad.png"}]}, "gba": {"portrait": [{"id": "left", "inputs": ["left"], "x": 0.1236, "y": 0.6546, "w": 0.1673, "h": 0.235, "img": ""}, {"id": "right", "inputs": ["right"], "x": 0.3626, "y": 0.6546, "w": 0.1673, "h": 0.235, "img": ""}, {"id": "up", "inputs": ["up"], "x": 0.2431, "y": 0.4867, "w": 0.1673, "h": 0.235, "img": ""}, {"id": "down", "inputs": ["down"], "x": 0.2431, "y": 0.8225, "w": 0.1673, "h": 0.235, "img": ""}, {"id": "start", "inputs": ["start"], "x": 0.5119, "y": 0.2908, "w": 0.0996, "h": 0.056, "img": "start.png", "file": "ra-gba-start.png"}, {"id": "select", "inputs": ["select"], "x": 0.5119, "y": 0.095, "w": 0.0996, "h": 0.056, "img": "select.png", "file": "ra-gba-select.png"}, {"id": "b", "inputs": ["b"], "x": 0.721, "y": 0.7385, "w": 0.1593, "h": 0.2238, "img": "b.png", "file": "ra-gba-b.png"}, {"id": "a", "inputs": ["a"], "x": 0.8803, "y": 0.5986, "w": 0.1593, "h": 0.2238, "img": "a.png", "file": "ra-gba-a.png"}, {"id": "l", "inputs": ["l"], "x": 0.1336, "y": 0.095, "w": 0.0996, "h": 0.07, "img": "l.png", "file": "ra-gba-l.png"}, {"id": "r", "inputs": ["r"], "x": 0.8903, "y": 0.095, "w": 0.0996, "h": 0.07, "img": "r.png", "file": "ra-gba-r.png"}, {"id": "left+down", "inputs": ["left", "down"], "x": 0.1236, "y": 0.8225, "w": 0.0996, "h": 0.1399, "img": ""}, {"id": "right+up", "inputs": ["right", "up"], "x": 0.3626, "y": 0.4867, "w": 0.0996, "h": 0.1399, "img": ""}, {"id": "up+left", "inputs": ["up", "left"], "x": 0.1236, "y": 0.4867, "w": 0.0996, "h": 0.1399, "img": ""}, {"id": "down+right", "inputs": ["down", "right"], "x": 0.3626, "y": 0.8225, "w": 0.0996, "h": 0.1399, "img": ""}, {"id": "dpad", "inputs": [], "x": 0.2431, "y": 0.6635, "w": 0.2007, "h": 0.291, "img": "dpad.png", "file": "ra-gba-dpad.png"}], "landscape": [{"id": "left", "inputs": ["left"], "x": 0.0882, "y": 0.7468, "w": 0.0964, "h": 0.1591, "img": ""}, {"id": "right", "inputs": ["right"], "x": 0.2258, "y": 0.7468, "w": 0.0964, "h": 0.1591, "img": ""}, {"id": "up", "inputs": ["up"], "x": 0.1567, "y": 0.6331, "w": 0.0964, "h": 0.1591, "img": ""}, {"id": "down", "inputs": ["down"], "x": 0.1567, "y": 0.8604, "w": 0.0964, "h": 0.1591, "img": ""}, {"id": "start", "inputs": ["start"], "x": 0.6445, "y": 0.8699, "w": 0.0574, "h": 0.0417, "img": "start.png", "file": "ra-gba-start.png"}, {"id": "select", "inputs": ["select"], "x": 0.3692, "y": 0.8699, "w": 0.0574, "h": 0.0417, "img": "select.png", "file": "ra-gba-select.png"}, {"id": "b", "inputs": ["b"], "x": 0.8223, "y": 0.8415, "w": 0.0918, "h": 0.1516, "img": "b.png", "file": "ra-gba-b.png"}, {"id": "a", "inputs": ["a"], "x": 0.9141, "y": 0.7468, "w": 0.0918, "h": 0.1516, "img": "a.png", "file": "ra-gba-a.png"}, {"id": "l", "inputs": ["l"], "x": 0.1054, "y": 0.0837, "w": 0.0574, "h": 0.0474, "img": "l.png", "file": "ra-gba-l.png"}, {"id": "r", "inputs": ["r"], "x": 0.9084, "y": 0.0837, "w": 0.0574, "h": 0.0474, "img": "r.png", "file": "ra-gba-r.png"}, {"id": "left+down", "inputs": ["left", "down"], "x": 0.0882, "y": 0.8604, "w": 0.0574, "h": 0.0947, "img": ""}, {"id": "right+up", "inputs": ["right", "up"], "x": 0.2258, "y": 0.6331, "w": 0.0574, "h": 0.0947, "img": ""}, {"id": "up+left", "inputs": ["up", "left"], "x": 0.0882, "y": 0.6331, "w": 0.0574, "h": 0.0947, "img": ""}, {"id": "down+right", "inputs": ["down", "right"], "x": 0.2258, "y": 0.8604, "w": 0.0574, "h": 0.0947, "img": ""}, {"id": "dpad", "inputs": [], "x": 0.1567, "y": 0.7468, "w": 0.1171, "h": 0.1934, "img": "dpad.png", "file": "ra-gba-dpad.png"}]}, "gbc": {"portrait": [{"id": "left", "inputs": ["left"], "x": 0.1254, "y": 0.6116, "w": 0.1708, "h": 0.2207, "img": ""}, {"id": "right", "inputs": ["right"], "x": 0.3694, "y": 0.6116, "w": 0.1708, "h": 0.2207, "img": ""}, {"id": "up", "inputs": ["up"], "x": 0.2474, "y": 0.454, "w": 0.1708, "h": 0.2207, "img": ""}, {"id": "down", "inputs": ["down"], "x": 0.2474, "y": 0.7693, "w": 0.1708, "h": 0.2207, "img": ""}, {"id": "start", "inputs": ["start"], "x": 0.522, "y": 0.2701, "w": 0.0529, "h": 0.0525, "img": "start.png", "file": "ra-nes-start.png"}, {"id": "select", "inputs": ["select"], "x": 0.522, "y": 0.0863, "w": 0.0529, "h": 0.0525, "img": "select.png", "file": "ra-nes-select.png"}, {"id": "b", "inputs": ["b"], "x": 0.716, "y": 0.6904, "w": 0.1627, "h": 0.2101, "img": "b.png", "file": "ra-nes-b.png"}, {"id": "a", "inputs": ["a"], "x": 0.8787, "y": 0.6904, "w": 0.1627, "h": 0.2101, "img": "a.png", "file": "ra-nes-a.png"}, {"id": "left+down", "inputs": ["left", "down"], "x": 0.1254, "y": 0.7693, "w": 0.1602, "h": 0.3415, "img": ""}, {"id": "right+up", "inputs": ["right", "up"], "x": 0.3694, "y": 0.454, "w": 0.1602, "h": 0.3415, "img": ""}, {"id": "up+left", "inputs": ["up", "left"], "x": 0.1254, "y": 0.454, "w": 0.1602, "h": 0.3415, "img": ""}, {"id": "down+right", "inputs": ["down", "right"], "x": 0.3694, "y": 0.7693, "w": 0.1602, "h": 0.3415, "img": ""}, {"id": "dpad", "inputs": [], "x": 0.2474, "y": 0.62, "w": 0.205, "h": 0.2732, "img": "dpad.png", "file": "ra-nes-dpad.png"}], "landscape": [{"id": "left", "inputs": ["left"], "x": 0.0887, "y": 0.5, "w": 0.0973, "h": 0.3624, "img": ""}, {"id": "right", "inputs": ["right"], "x": 0.2277, "y": 0.5, "w": 0.0973, "h": 0.3624, "img": ""}, {"id": "up", "inputs": ["up"], "x": 0.1579, "y": 0.2412, "w": 0.0973, "h": 0.3624, "img": ""}, {"id": "down", "inputs": ["down"], "x": 0.1579, "y": 0.7588, "w": 0.0973, "h": 0.3624, "img": ""}, {"id": "start", "inputs": ["start"], "x": 0.6043, "y": 0.7804, "w": 0.0301, "h": 0.0949, "img": "start.png", "file": "ra-nes-start.png"}, {"id": "select", "inputs": ["select"], "x": 0.4189, "y": 0.7804, "w": 0.0301, "h": 0.0949, "img": "select.png", "file": "ra-nes-select.png"}, {"id": "b", "inputs": ["b"], "x": 0.8117, "y": 0.7157, "w": 0.0927, "h": 0.3451, "img": "b.png", "file": "ra-nes-b.png"}, {"id": "a", "inputs": ["a"], "x": 0.9137, "y": 0.7157, "w": 0.0927, "h": 0.3451, "img": "a.png", "file": "ra-nes-a.png"}, {"id": "left+down", "inputs": ["left", "down"], "x": 0.0887, "y": 0.7588, "w": 0.0579, "h": 0.2157, "img": ""}, {"id": "right+up", "inputs": ["right", "up"], "x": 0.2277, "y": 0.2412, "w": 0.0579, "h": 0.2157, "img": ""}, {"id": "up+left", "inputs": ["up", "left"], "x": 0.0887, "y": 0.2412, "w": 0.0579, "h": 0.2157, "img": ""}, {"id": "down+right", "inputs": ["down", "right"], "x": 0.2277, "y": 0.7588, "w": 0.0579, "h": 0.2157, "img": ""}, {"id": "dpad", "inputs": [], "x": 0.1579, "y": 0.5, "w": 0.1183, "h": 0.4403, "img": "dpad.png", "file": "ra-nes-dpad.png"}]}};

  function projectSkin(spec, dest) {
    var sx = dest.w / spec.w;
    var sy = dest.h / spec.h;
    var hits = [];
    spec.items.forEach(function (it) {
      var edges = it.edges || {};
      var id = it.kind === "dpad" ? "dpad" : it.id;
      var inputs = it.inputs || (it.kind === "dpad" ? [] : [id]);
      hits.push({
        id: id,
        kind: it.kind === "dpad" ? "dpad" : "btn",
        x: dest.x + it.x * sx,
        y: dest.y + it.y * sy,
        w: it.w * sx,
        h: it.h * sy,
        edges: {
          l: (edges.l || 0) * sx,
          t: (edges.t || 0) * sy,
          r: (edges.r || 0) * sx,
          b: (edges.b || 0) * sy
        },
        round: !!it.round,
        inputs: inputs,
        asset: it.asset || ""
      });
    });
    return hits;
  }

  function skinScreen(spec, dest, view) {
    var sx = dest.w / spec.w;
    var sy = dest.h / spec.h;
    if (view === "portrait") return null;
    var dpad = null, leftEdge = dest.x + dest.w, top = dest.y + 70 * sy, bottom = dest.y + dest.h - 40 * sy;
    spec.items.forEach(function (it) {
      var x = dest.x + it.x * sx;
      var w = it.w * sx;
      if (it.kind === "dpad") dpad = x + w;
      else if (it.id === "a" || it.id === "b" || it.id === "x" || it.id === "y") leftEdge = Math.min(leftEdge, x);
      if (it.id === "select" || it.id === "start") bottom = Math.min(bottom, dest.y + it.y * sy);
    });
    var x = (dpad || dest.x) + 16;
    var r = leftEdge - 16;
    return { x: x, y: dest.y + 62 * sy, w: Math.max(40, r - x), h: Math.max(40, bottom - (dest.y + 62 * sy) - 8) };
  }

  function landLayout(cfg, width, height, aspect) {
    aspect = aspect || (256 / 240);
    var w = Math.max(480, width);
    var h = Math.max(260, height);
    var dest = { x: 0, y: 0, w: w, h: h };
    var isGbc = cfg.skin === "gbc";
    var isSnes = cfg.skin === "snes";

    // 竖握旋转横屏时避开左侧小红书原生返回与分享胶囊，同时整体居中偏左平衡机身留白
    var safeLeft = cfg.turnSafe ? 46 : 16;
    var safeRight = cfg.turnSafe ? 34 : 16;
    var usableW = Math.max(440, w - safeLeft - safeRight);

    var isTabletLand = h >= 500;
    var botReserve = typeof cfg.botReserve === "number" && cfg.botReserve > 0 ? Math.max(58, cfg.botReserve) : 58;
    var bzY = 10;
    var bzCurve = 12;
    // 预留弧底黑框正中向下弧凸 (bzCurve/2)，确保与底部 4 按钮保持 16~18px 净空绝不重叠
    var availBzH = h - bzY - botReserve - Math.round(bzCurve / 2);
    var chinH = 36;
    var scrPadTop = 8;
    var scrPadX = 4;
    var maxScrH = Math.max(112, availBzH - scrPadTop - chinH);
    var minWing = isTabletLand
      ? Math.max(196, Math.min(248, Math.round(usableW * 0.23)))
      : Math.max(176, Math.round(usableW * 0.255));
    var maxBzW = usableW - minWing * 2;
    var maxScrW = Math.max(160, maxBzW - scrPadX * 2);
    var scrH = maxScrH;
    var scrW = Math.round(scrH * aspect);
    if (scrW > maxScrW) {
      // 平板 4:3 等宽扁横屏下宽度受限时，必须按 aspect 同步反算 scrH，杜绝画面拉长变形
      scrW = maxScrW;
      scrH = Math.max(112, Math.round(scrW / aspect));
    }
    var bzH = scrPadTop + scrH + chinH;
    if (bzH < availBzH) {
      bzY = 10 + Math.round((availBzH - bzH) * 0.45);
    }
    var bzW = Math.max(228, scrW + scrPadX * 2);
    var bzX = Math.round(safeLeft + (usableW - bzW) / 2);
    var scrX = Math.round(bzX + (bzW - scrW) / 2);
    var scrY = bzY + scrPadTop;
    var band = { x: bzX + 12, y: scrY + scrH + 5, w: bzW - 24, h: 26 };

    var leftWingW = bzX - safeLeft;
    var rightWingW = (w - safeRight) - (bzX + bzW);
    var dpadSpan = Math.round(Math.min(144, Math.max(116, Math.min(leftWingW * 0.74, h * 0.37))));
    var plateR = Math.round(Math.min(74, Math.min(rightWingW * 0.38, h * 0.22)));
    var snesPadR = isSnes
      ? Math.round(Math.max(58, Math.min(96, (rightWingW - 26) / 2, rightWingW * 0.44, h * 0.255)))
      : Math.round(plateR * 1.15);

    // 平板横屏：向左右边缘手握区收拢，握持中心略下移，照顾手小玩家拇指可达范围
    var lx = isTabletLand
      ? Math.round(safeLeft + Math.min(leftWingW * 0.46, Math.max(dpadSpan / 2 + 16, 94)))
      : Math.round(safeLeft + leftWingW * 0.48);
    var rx = isTabletLand
      ? Math.round(w - safeRight - Math.min(rightWingW * 0.46, Math.max(snesPadR + 14, 96)))
      : Math.round(bzX + bzW + rightWingW * 0.52);
    var cy = isTabletLand
      ? Math.round(h * (isGbc ? 0.54 : 0.57))
      : Math.round(h * (isGbc ? 0.43 : 0.49));

    if (isSnes) {
      if (!isTabletLand) {
        rx = Math.round(w - safeRight - 10 - snesPadR);
      }
      if (rx - snesPadR < bzX + bzW + 16) {
        rx = bzX + bzW + 16 + snesPadR;
      }
    }

    var hits = [];
    if (!isGbc) {
      var shW = Math.round(Math.min(96, Math.max(74, leftWingW * 0.52)));
      var shH = 28;
      var shY = isTabletLand
        ? Math.max(16, Math.round(cy - Math.max(dpadSpan / 2, snesPadR) - 56))
        : 14;
      hits.push({
        id: "l", kind: "btn", shoulder: true,
        x: Math.round(lx - shW / 2), y: shY, w: shW, h: shH,
        edges: { t: 10, l: 14, r: 14, b: 12 }, inputs: ["l"], label: "L"
      });
      var rCenterX = isTabletLand ? rx : (w - safeRight - rightWingW * 0.45);
      hits.push({
        id: "r", kind: "btn", shoulder: true,
        x: Math.round(rCenterX - shW / 2), y: shY, w: shW, h: shH,
        edges: { t: 10, l: 14, r: 14, b: 12 }, inputs: ["r"], label: "R"
      });
    }

    if (cfg.stick) {
      var stickR = Math.round(Math.min(84, dpadSpan * 0.57));
      var slx = Math.max(safeLeft + stickR + 4, lx);
      hits.push({
        id: "stick",
        kind: "stick",
        x: slx,
        y: cy,
        r: stickR,
        w: stickR * 2,
        h: stickR * 2,
        plateR: stickR,
        inputs: []
      });
    } else {
      var dlx = Math.max(safeLeft + Math.round(dpadSpan / 2) + 4, lx);
      hits.push({
        id: "dpad",
        kind: "dpad",
        x: dlx - dpadSpan / 2,
        y: cy - dpadSpan / 2,
        w: dpadSpan,
        h: dpadSpan,
        plateR: plateR,
        edges: { t: 18, r: 18, b: 18, l: 18 },
        inputs: []
      });
    }

    var smY = isTabletLand
      ? Math.min(h - 46, Math.round(cy + Math.max(dpadSpan / 2, snesPadR) + 28))
      : (h - 46);
    if (isSnes) {
      var sr = Math.round(Math.min(28, Math.max(22, snesPadR * 0.28)));
      var pillR = sr * 2 * 0.615;
      var orbit = Math.round(snesPadR * 0.575);
      var maxOrbit = Math.floor(snesPadR - pillR - 6.5);
      if (orbit > maxOrbit) orbit = maxOrbit;
      var d = sr * 2;
      [
        { id: "x", dx: 0, dy: -1, label: "X", edges: { t: 12, r: 8, b: 8, l: 8 } },
        { id: "y", dx: -1, dy: 0, label: "Y", edges: { t: 8, r: 8, b: 8, l: 12 } },
        { id: "a", dx: 1, dy: 0, label: "A", edges: { t: 8, r: 12, b: 8, l: 8 } },
        { id: "b", dx: 0, dy: 1, label: "B", edges: { t: 8, r: 8, b: 12, l: 8 } }
      ].forEach(function (it) {
        hits.push({
          id: it.id, kind: "btn", round: true,
          x: rx + it.dx * orbit - sr, y: cy + it.dy * orbit - sr, w: d, h: d,
          edges: it.edges, inputs: [it.id], label: it.label
        });
      });
    } else {
      var br = Math.round(Math.min(36, Math.max(30, Math.min(rightWingW * 0.185, h * 0.092))));
      var bd = br * 2;
      var minAy = isGbc ? (22 + br) : (50 + br);
      var lay = Math.round(Math.max(minAy, cy - br * 1.12));
      var lax = Math.round(w - safeRight - 14 - br);
      var lbx = Math.max(bzX + bzW + 20 + br, lax - Math.round(br * 2.34));
      var lby = Math.round(Math.min(smY - 10 - br, lay + br * 1.82));
      hits.push({
        id: "a", kind: "btn", round: true,
        x: lax - br, y: lay - br, w: bd, h: bd,
        edges: { t: 14, r: 16, b: 12, l: 12 }, inputs: ["a"], label: "A"
      });
      hits.push({
        id: "b", kind: "btn", round: true,
        x: lbx - br, y: lby - br, w: bd, h: bd,
        edges: { t: 12, r: 12, b: 16, l: 14 }, inputs: ["b"], label: "B"
      });
    }
    if (isGbc) {
      var pw = 46, ph = 19;
      hits.push({
        id: "menu", kind: "btn", smallPill: true,
        x: lx - 34 - pw / 2, y: smY, w: pw, h: ph,
        edges: { t: 14, b: 16, l: 10, r: 10 }, inputs: ["menu"], label: "MENU"
      });
      hits.push({
        id: "select", kind: "btn", smallPill: true,
        x: lx + 30 - pw / 2, y: smY, w: pw, h: ph,
        edges: { t: 14, b: 16, l: 10, r: 10 }, inputs: ["select"], label: "SELECT"
      });
      hits.push({
        id: "start", kind: "btn", smallPill: true,
        x: rx - pw / 2, y: smY, w: pw, h: ph,
        edges: { t: 14, b: 16, l: 14, r: 14 }, inputs: ["start"], label: "START"
      });
    } else {
      var smR = 13, smD = 26;
      hits.push({
        id: "menu", kind: "btn", round: true, smallRound: true,
        x: lx - 32 - smR, y: smY, w: smD, h: smD,
        edges: { t: 14, b: 16, l: 12, r: 10 }, inputs: ["menu"], label: "MENU"
      });
      hits.push({
        id: "select", kind: "btn", round: true, smallRound: true,
        x: lx + 30 - smR, y: smY, w: smD, h: smD,
        edges: { t: 14, b: 16, l: 10, r: 12 }, inputs: ["select"], label: "SELECT"
      });
      hits.push({
        id: "start", kind: "btn", round: true, smallRound: true,
        x: rx - smR, y: smY, w: smD, h: smD,
        edges: { t: 14, b: 16, l: 14, r: 14 }, inputs: ["start"], label: "START"
      });
    }

    return {
      w: w,
      h: h,
      hits: hits,
      bezel: { x: bzX, y: bzY, w: bzW, h: bzH, curve: 12 },
      screen: { x: scrX, y: scrY, w: scrW, h: scrH },
      band: band,
      dest: dest,
      top: 0,
      spec: null,
      file: "",
      customDeck: true,
      customLand: true,
      lx: lx,
      rx: rx,
      cy: cy,
      plateR: plateR,
      snesPadR: isSnes ? snesPadR : 0,
      view: "landscape"
    };
  }

  function deltaLayout(cfg, width, height, aspect) {
    aspect = aspect || (256 / 240);
    if (cfg.view === "landscape") return landLayout(cfg, width, height, aspect);
    var w = Math.max(320, width);
    var h = Math.max(560, height);
    var dest = { x: 0, y: 0, w: w, h: h };
    var isGbc = cfg.skin === "gbc";
    var isSnes = cfg.skin === "snes";
    var isTabletPort = w >= 540;

    // 1. 顶部严格避让小红书原生返回键与右上角分享胶囊，游戏屏幕永远贴边满宽不缩窄
    var bzYBase = isTabletPort
      ? Math.max(76, Math.min(96, Math.round(h * 0.08)))
      : Math.max(92, Math.min(106, Math.round(h * 0.105) + 6));
    var botReserve = cfg.botReserve || Math.max(54, Math.round(h * 0.068));
    var scrPadX = 4;
    var scrPadTop = Math.max(8, Math.round(h * 0.01));
    var chinH = 38;
    var hardMinDeck = isGbc ? 236 : 258;
    var maxScrH = Math.max(176, h - bzYBase - botReserve - hardMinDeck - scrPadTop - chinH);
    var maxScrW = (isTabletPort ? Math.min(w - 40, Math.round(w * 0.90)) : (w - 16)) - scrPadX * 2;
    var idealScrH = Math.round(maxScrW / aspect);
    var scrH = Math.min(idealScrH, maxScrH);
    var actGameW = Math.round(scrH * aspect);
    var scrW = Math.min(maxScrW, actGameW);
    var bzW = isTabletPort
      ? Math.min(w - 32, Math.max(scrW + scrPadX * 2, 320))
      : Math.min(w - 16, Math.max(scrW, Math.round(w * 0.86)) + scrPadX * 2);
    var bzX = Math.round((w - bzW) / 2);
    var bzH = scrPadTop + scrH + chinH;

    // 2. 下半屏固定紧凑掌机块（约占手机屏幕一半）：宽屏锁死紧凑不拉散，高屏整体等比轻度压缩
    var ctrlBot = h - botReserve;
    var availH = ctrlBot - (bzYBase + bzH);
    var stdDeckH = isGbc ? 290 : 326;
    var s = Math.min(1, Math.max(0.75, availH / stdDeckH));
    var deckH = Math.round(stdDeckH * s);
    var extraGap = Math.max(0, availH - deckH);

    // 多余高度温和分配：屏幕适度下沉贴近视觉重心，掌机块稳坐下半屏黄金握持区
    var bzShift = Math.round(Math.min(22, extraGap * 0.28));
    var bzY = bzYBase + bzShift;
    var bzBot = bzY + bzH;
    var scrX = Math.round(bzX + (bzW - scrW) / 2);
    var scrY = bzY + scrPadTop;
    var band = { x: bzX + 12, y: scrY + scrH + 6, w: bzW - 24, h: 24 };

    var remGap = Math.max(0, ctrlBot - bzBot - deckH);
    var deckBotPad = Math.round(Math.min(14, remGap * 0.22));
    var deckTop = ctrlBot - deckBotPad - deckH;

    // 3. 第 1 层：双肩键 L / R（平板竖屏向左右侧手握区收拢，照顾手小玩家）
    var shW = isTabletPort
      ? Math.round(Math.min(110, Math.max(88, w * 0.14)))
      : Math.round(Math.min(104, Math.max(84, bzW * 0.255)));
    var shH = Math.round(25 * Math.min(1, 0.86 + 0.14 * s));
    var shGap = Math.max(20, Math.round(22 * s));
    var shY = isGbc ? deckTop : (deckTop + shGap);
    var topLine = isGbc ? deckTop : (shY + shH);
    var cx = Math.round(w * 0.5);
    var sideGripPad = isTabletPort ? Math.min(34, Math.max(22, Math.round(w * 0.04))) : 16;

    var hits = [];
    if (!isGbc) {
      var lShX = isTabletPort ? sideGripPad : (bzX + 4);
      var rShX = isTabletPort ? (w - sideGripPad - shW) : (bzX + bzW - 4 - shW);
      hits.push({
        id: "l", kind: "btn", shoulder: true, side: "l",
        x: lShX, y: shY, w: shW, h: shH,
        edges: { t: 10, l: 12, r: 12, b: 10 }, inputs: ["l"], label: "L"
      });
      hits.push({
        id: "r", kind: "btn", shoulder: true, side: "r",
        x: rShX, y: shY, w: shW, h: shH,
        edges: { t: 10, l: 12, r: 12, b: 10 }, inputs: ["r"], label: "R"
      });
    }

    // 4. 第 3 层（底部正中）：独立专属圆形微凹 HOME 键（样式 A）
    var homeD = Math.round(34 * Math.min(1, 0.88 + 0.12 * s));
    var homeBotPad = Math.round(10 * s);
    var homeY = Math.round(deckTop + deckH - homeD - homeBotPad);
    hits.push({
      id: "menu", kind: "btn", round: true, homeKey: true,
      x: Math.round(cx - homeD / 2), y: homeY,
      w: homeD, h: homeD,
      edges: { t: 10, b: 12, l: 14, r: 14 }, inputs: ["menu"], label: ""
    });

    // 5. 上中位（L/R 下方略沉）：SELECT / START 对称双键，远离屏幕弧底与左右大键
    var smH = isGbc ? 18 : 24;
    var smY = isGbc
      ? Math.round(Math.max(bzBot + 24, deckTop + Math.round(14 * s)))
      : Math.round(shY + Math.round(shH * 0.72));
    var selTextBot = smY + smH + 16;

    // 6. 第 2 层：主操控区整体下移，与 SELECT/START 文字区拉开清晰净距，左右严格水平共线 cy
    var midTop = Math.max(topLine + Math.round((isGbc ? 46 : 36) * s), selTextBot + Math.round(12 * s));
    var midBot = homeY - Math.round(4 * s);
    var midH = Math.max(112, midBot - midTop);
    var maxHalfH = Math.floor(midH / 2);
    var cy = Math.round(midTop + midH * 0.52);

    if (isGbc) {
      var pw = 44, ph = smH, halfGap = 38;
      var selX = cx - halfGap;
      var staX = cx + halfGap;
      hits.push({
        id: "select", kind: "btn", smallPill: true,
        x: Math.round(selX - pw / 2), y: smY, w: pw, h: ph,
        edges: { t: 10, b: 10, l: 10, r: 10 }, inputs: ["select"], label: "SELECT"
      });
      hits.push({
        id: "start", kind: "btn", smallPill: true,
        x: Math.round(staX - pw / 2), y: smY, w: pw, h: ph,
        edges: { t: 10, b: 10, l: 10, r: 10 }, inputs: ["start"], label: "START"
      });
    } else {
      var smD = smH, smR = smD / 2, halfGap = 34;
      var selX = cx - halfGap;
      var staX = cx + halfGap;
      hits.push({
        id: "select", kind: "btn", round: true, smallRound: true,
        x: Math.round(selX - smR), y: smY, w: smD, h: smD,
        edges: { t: 10, b: 10, l: 10, r: 10 }, inputs: ["select"], label: "SELECT"
      });
      hits.push({
        id: "start", kind: "btn", round: true, smallRound: true,
        x: Math.round(staX - smR), y: smY, w: smD, h: smD,
        edges: { t: 10, b: 10, l: 10, r: 10 }, inputs: ["start"], label: "START"
      });
    }

    // 按可用净高弹性约束控件尺寸，平板竖屏将左右操控岛向两侧边缘手握区收拢，方便手小玩家大拇指直接触达
    var maxDpadW = isSnes ? w * 0.355 : w * 0.365;
    var dpadSpan = Math.round(Math.min(
      isSnes ? 144 : 148,
      maxDpadW,
      isSnes ? (maxHalfH * 2.08) : (maxHalfH * 2)
    ));
    var plateR = Math.round(Math.min(88, w * 0.212, maxHalfH / 1.15));
    var lx = isTabletPort
      ? Math.round(sideGripPad + dpadSpan / 2 + 8)
      : Math.round(Math.max((isSnes ? 12 : 16) + dpadSpan / 2, w * (isSnes ? 0.21 : 0.235)));
    var pSnesPadR = Math.round(plateR * 1.15);
    if (isSnes) {
      var snesMaxRByV = Math.min(cy - (topLine + Math.round(14 * s)), (ctrlBot - 8) - cy);
      var maxDiscByW = isTabletPort ? 102 : Math.round(w * 0.244);
      var dpadRight = lx + dpadSpan / 2;
      var maxDiscByDpad = Math.floor((w - 8 - dpadRight - 18) / 2);
      var maxDiscBySta = 999;
      if (!isTabletPort) {
        var staA = (w - 8) - (cx + 50);
        var staB = Math.max(0, cy - selTextBot);
        maxDiscBySta = Math.floor((staA * staA + staB * staB - 36) / (2 * staA + 12));
      }
      pSnesPadR = Math.round(Math.max(56, Math.min(102, maxDiscByW, snesMaxRByV, maxDiscByDpad, maxDiscBySta)));
    }
    var rx = isTabletPort
      ? Math.round(w - sideGripPad - pSnesPadR - (isSnes ? 4 : 6))
      : (isSnes ? Math.round(w - 8 - pSnesPadR) : Math.round(w * 0.75));

    if (cfg.stick) {
      var pStickR = Math.round(Math.min(88, dpadSpan * (isSnes ? 0.56 : 0.58), maxHalfH));
      var pSlx = isTabletPort
        ? Math.round(sideGripPad + pStickR + 6)
        : Math.round(Math.max(12 + pStickR, lx));
      hits.push({
        id: "stick",
        kind: "stick",
        x: pSlx,
        y: cy,
        r: pStickR,
        w: pStickR * 2,
        h: pStickR * 2,
        plateR: pStickR,
        inputs: []
      });
    } else {
      hits.push({
        id: "dpad",
        kind: "dpad",
        x: Math.round(lx - dpadSpan / 2),
        y: Math.round(cy - dpadSpan / 2),
        w: dpadSpan,
        h: dpadSpan,
        plateR: plateR,
        edges: { t: 14, r: 14, b: 12, l: 16 },
        inputs: []
      });
    }

    if (isSnes) {
      var sr = Math.round(Math.min(29, Math.max(22, pSnesPadR * 0.28)));
      var pillR = sr * 2 * 0.615;
      var orbit = Math.round(pSnesPadR * 0.575);
      var maxOrbit = Math.floor(pSnesPadR - pillR - 6.5);
      if (orbit > maxOrbit) orbit = maxOrbit;
      var d = sr * 2;
      [
        { id: "x", dx: 0, dy: -1, label: "X", edges: { t: 12, r: 8, b: 8, l: 8 } },
        { id: "y", dx: -1, dy: 0, label: "Y", edges: { t: 8, r: 8, b: 8, l: 12 } },
        { id: "a", dx: 1, dy: 0, label: "A", edges: { t: 8, r: 12, b: 8, l: 8 } },
        { id: "b", dx: 0, dy: 1, label: "B", edges: { t: 8, r: 8, b: 12, l: 8 } }
      ].forEach(function (it) {
        hits.push({
          id: it.id, kind: "btn", round: true,
          x: rx + it.dx * orbit - sr, y: cy + it.dy * orbit - sr, w: d, h: d,
          edges: it.edges, inputs: [it.id], label: it.label
        });
      });
    } else {
      // 双键药丸：以 cy 为绝对中轴对称斜排，保证右侧 AB 中点 === 左侧十字键中心 cy
      var br = Math.round(Math.min(39, Math.max(30, w * 0.094), maxHalfH / 2.04));
      var bd = br * 2;
      var dy = Math.round(br * 0.86);
      var ax = isTabletPort
        ? Math.round(w - sideGripPad - br - 6)
        : Math.round(Math.min(w - 14 - br, w * 0.865));
      var bx = ax - Math.round(br * 2.38);
      var ay = cy - dy;
      var by = cy + dy;
      hits.push({
        id: "a", kind: "btn", round: true,
        x: ax - br, y: ay - br, w: bd, h: bd,
        edges: { t: 12, r: 14, b: 12, l: 12 }, inputs: ["a"], label: "A"
      });
      hits.push({
        id: "b", kind: "btn", round: true,
        x: bx - br, y: by - br, w: bd, h: bd,
        edges: { t: 12, r: 12, b: 12, l: 14 }, inputs: ["b"], label: "B"
      });
    }

    return {
      w: w,
      h: h,
      hits: hits,
      bezel: { x: bzX, y: bzY, w: bzW, h: bzH, shY: shY, shW: shW, shH: shH, curve: 28 },
      screen: { x: scrX, y: scrY, w: scrW, h: scrH },
      band: band,
      botReserve: botReserve,
      dest: dest,
      top: 0,
      spec: null,
      file: "",
      customDeck: true,
      customLand: true,
      lx: lx,
      rx: rx,
      cy: cy,
      plateR: plateR,
      snesPadR: isSnes ? pSnesPadR : 0,
      smY: homeY,
      view: "portrait"
    };
  }

  function fullscreenLayout(cfg, width, height, aspect) {
    aspect = aspect || (256 / 240);
    var w = Math.max(320, Math.round(width || 800));
    var h = Math.max(240, Math.round(height || 390));
    var isGbc = cfg.skin === "gbc";
    var isSnes = cfg.skin === "snes";
    var isTablet = h >= 500;

    // 游戏画面最大化等比居中
    var sw = w;
    var sh = Math.round(sw / aspect);
    if (sh > h) {
      sh = h;
      sw = Math.round(sh * aspect);
    }
    var ox = Math.round((w - sw) / 2);
    var oy = Math.round((h - sh) / 2);

    var safeLeft = cfg.turnSafe ? 44 : (isTablet ? 28 : 20);
    var safeRight = cfg.turnSafe ? 30 : (isTablet ? 28 : 20);
    var hits = [];

    // 三层（L/R 双肩键、主操控区、SELECT/START）垂直均衡居中分布，上下间距对称、不挤不远
    var dpadSpan = Math.round(Math.min(138, Math.max(108, h * (isTablet ? 0.21 : 0.34))));
    var shW = Math.round(Math.min(86, Math.max(66, dpadSpan * 0.62)));
    var shH = 28;
    var pw = 58, ph = 22;

    var plateR = Math.round(Math.min(72, Math.max(54, h * (isTablet ? 0.11 : 0.19))));
    var snesFsR = Math.round(Math.min(90, Math.max(66, h * (isTablet ? 0.128 : 0.235))));
    var sr = Math.round(Math.min(28, Math.max(22, snesFsR * 0.31)));
    var orbit = Math.round(snesFsR * 0.58);
    var br = Math.round(Math.min(34, Math.max(26, h * (isTablet ? 0.052 : 0.086))));

    var mainHalf = Math.round(Math.max(
      dpadSpan / 2,
      isSnes ? (orbit + sr) : (br * 1.78)
    ));
    var topSafe = isTablet ? 72 : 54;
    var botSafe = isTablet ? 28 : 16;
    var availH = Math.max(200, h - topSafe - botSafe);
    var bodyH = (isGbc ? 0 : shH) + mainHalf * 2 + ph;
    var gap = Math.round(Math.max(26, Math.min(isTablet ? 56 : 48, (availH - bodyH) / (isGbc ? 1.8 : 2.2))));
    var blockH = bodyH + (isGbc ? gap : gap * 2);
    var blockTop = Math.max(topSafe, Math.round(topSafe + (availH - blockH) * (isTablet ? 0.56 : 0.50)));
    var shY = blockTop;
    var cy = Math.round(blockTop + (isGbc ? 0 : (shH + gap)) + mainHalf);
    var smY = Math.min(h - ph - 12, Math.round(cy + mainHalf + gap));

    var lx = Math.round(safeLeft + dpadSpan / 2 + 12);

    if (cfg.stick) {
      var stickR = Math.round(Math.min(72, dpadSpan * 0.56));
      var slx = Math.max(safeLeft + stickR + 10, lx);
      hits.push({
        id: "stick", kind: "stick",
        x: slx, y: cy, r: stickR,
        w: stickR * 2, h: stickR * 2, plateR: stickR,
        inputs: []
      });
    } else {
      hits.push({
        id: "dpad", kind: "dpad",
        x: Math.round(lx - dpadSpan / 2), y: Math.round(cy - dpadSpan / 2),
        w: dpadSpan, h: dpadSpan,
        edges: { t: 18, r: 18, b: 18, l: 18 },
        inputs: []
      });
    }

    var rx;
    if (isSnes) {
      var d = sr * 2;
      rx = Math.round(w - safeRight - (orbit + sr) - 14);
      [
        { id: "x", dx: 0, dy: -1, label: "X", edges: { t: 12, r: 8, b: 8, l: 8 } },
        { id: "y", dx: -1, dy: 0, label: "Y", edges: { t: 8, r: 8, b: 8, l: 12 } },
        { id: "a", dx: 1, dy: 0, label: "A", edges: { t: 8, r: 12, b: 8, l: 8 } },
        { id: "b", dx: 0, dy: 1, label: "B", edges: { t: 8, r: 8, b: 12, l: 8 } }
      ].forEach(function (it) {
        hits.push({
          id: it.id, kind: "btn", round: true,
          x: rx + it.dx * orbit - sr, y: cy + it.dy * orbit - sr, w: d, h: d,
          edges: it.edges, inputs: [it.id], label: it.label
        });
      });
    } else {
      var bd = br * 2;
      var ax = Math.round(w - safeRight - br - 12);
      var bx = ax - Math.round(br * 2.36);
      var ay = Math.round(cy - br * 0.75);
      var by = Math.round(cy + br * 0.78);
      rx = Math.round((ax + bx) / 2);
      hits.push({
        id: "a", kind: "btn", round: true,
        x: ax - br, y: ay - br, w: bd, h: bd,
        edges: { t: 14, r: 16, b: 12, l: 12 }, inputs: ["a"], label: "A"
      });
      hits.push({
        id: "b", kind: "btn", round: true,
        x: bx - br, y: by - br, w: bd, h: bd,
        edges: { t: 12, r: 12, b: 16, l: 14 }, inputs: ["b"], label: "B"
      });
    }

    // L / R 肩键：上层与中层保持均衡间距，同时严格避开右上角常驻胶囊
    if (!isGbc) {
      hits.push({
        id: "l", kind: "btn", shoulder: true,
        x: Math.max(safeLeft, Math.round(lx - shW / 2)), y: shY, w: shW, h: shH,
        edges: { t: 10, l: 12, r: 12, b: 8 }, inputs: ["l"], label: "L"
      });
      hits.push({
        id: "r", kind: "btn", shoulder: true,
        x: Math.min(w - safeRight - shW, Math.round(rx - shW / 2)), y: shY, w: shW, h: shH,
        edges: { t: 10, l: 12, r: 12, b: 8 }, inputs: ["r"], label: "R"
      });
    }

    // SELECT / START 胶囊：下层与中层保持对称均衡间距，彻底防误触
    var selX = Math.max(safeLeft, Math.round(lx - pw / 2));
    var staX = Math.min(w - safeRight - pw, Math.round(rx - pw / 2));
    hits.push({
      id: "select", kind: "btn", smallPill: true,
      x: selX, y: smY, w: pw, h: ph,
      edges: { t: 4, b: 12, l: 10, r: 10 }, inputs: ["select"], label: "SELECT"
    });
    hits.push({
      id: "start", kind: "btn", smallPill: true,
      x: staX, y: smY, w: pw, h: ph,
      edges: { t: 4, b: 12, l: 10, r: 10 }, inputs: ["start"], label: "START"
    });

    return {
      w: w,
      h: h,
      hits: hits,
      screen: { x: ox, y: oy, w: sw, h: sh },
      dest: { x: 0, y: 0, w: w, h: h },
      view: "fullscreen"
    };
  }

  function placeLeft(cfg, hits, x, y, size, disc) {
    if (cfg.stick) hits.push({ id: "stick", kind: "stick", x: x, y: y, r: size });
    else hits.push({ id: "dpad", kind: "dpad", x: x, y: y, arm: size * 0.78, thick: size * 0.34, disc: disc });
  }

  function placeShoulders(cfg, hits, W, y, w, h) {
    if (cfg.shoulders.length < 2) return;
    hits.push({ id: cfg.shoulders[0].id, kind: "shoulder", x: 14, y: y, w: w, h: h, text: "L" });
    hits.push({ id: cfg.shoulders[1].id, kind: "shoulder", x: W - 14 - w, y: y, w: w, h: h, text: "R" });
  }

  function placeMenu(hits, x, y) {
    hits.push({ id: "menu", kind: "rect", menu: true, x: x, y: y, w: 54, h: 28, text: "菜单" });
  }

  function layoutStack(cfg, W, H, aspect) {
    var screenW = W - 16;
    var screenH = Math.min(Math.round(H * 0.42), Math.round(screenW / aspect));
    var screen = { x: (W - screenW) / 2, y: 12, w: screenW, h: screenH };
    var top = screen.y + screen.h + 48;
    var room = H - top - 46;
    var mid = top + room * 0.48;
    var disc = Math.max(62, Math.min(88, room * 0.34));
    var lx = Math.round(W * 0.28);
    var rx = Math.round(W * 0.74);
    var hits = [];
    placeShoulders(cfg, hits, W, screen.y + screen.h + 8, 92, 30);
    placeLeft(cfg, hits, lx, mid, disc, disc);
    placeFace(cfg, hits, rx, mid, Math.max(22, disc * 0.3));
    placeCaps(cfg, hits, W / 2, H - 26);
    placeMenu(hits, 16, H - 40);
    return { w: W, h: H, hits: hits, screen: screen, view: "portrait" };
  }

  function layoutSide(cfg, W, H, aspect) {
    var gutter = Math.max(124, Math.min(176, Math.round(W * 0.27)));
    var screenW = W - gutter * 2 - 40;
    var screenH = Math.min(H - 108, screenW / aspect);
    var screen = { x: (W - screenW) / 2, y: Math.max(52, (H - screenH) / 2 - 6), w: screenW, h: screenH };
    var mid = screen.y + screen.h / 2;
    var hits = [];
    placeShoulders(cfg, hits, W, 8, 118, 34);
    placeLeft(cfg, hits, Math.round(gutter * 0.46), mid, 72, 0);
    placeFace(cfg, hits, W - Math.round(gutter * 0.46), mid, 24);
    placeCaps(cfg, hits, W / 2 + 16, screen.y + screen.h + 28);
    placeMenu(hits, screen.x, screen.y + screen.h + 16);
    return { w: W, h: H, hits: hits, screen: screen, view: "landscape" };
  }

  function placeFace(cfg, hits, rx, ry, r) {
    var face = cfg.face;
    if (cfg.profile === "diamond") {
      var orbit = 46;
      var map = { b: [0, 1], a: [1, 0], x: [0, -1], y: [-1, 0] };
      cfg.actions.forEach(function (act) {
        var d = map[act.id] || [0, 1];
        hits.push(circle(act.id, rx + d[0] * orbit, ry + d[1] * orbit, r, faceText(act, face), act.key));
      });
      return;
    }
    if (cfg.profile === "six") {
      cfg.actions.forEach(function (act, i) {
        var col = i % 3, row = Math.floor(i / 3);
        hits.push(circle(act.id, rx + (col - 1) * 40, ry + (row - 0.5) * 42, 16, faceText(act, face), act.key));
      });
      return;
    }
    if (cfg.profile === "single") {
      hits.push(circle(cfg.actions[0].id, rx, ry, r + 10, faceText(cfg.actions[0], face), cfg.actions[0].key));
      return;
    }
    var ax = rx + 22, ay = ry - 36, bx = rx - 22, by = ry + 36;
    hits.push(circle(cfg.actions[0].id, ax, ay, r, faceText(cfg.actions[0], face), cfg.actions[0].key));
    hits.push(circle(cfg.actions[1].id, bx, by, r, faceText(cfg.actions[1], face), cfg.actions[1].key));
    hits.push({ id: "pill", kind: "pill", x1: bx, y1: by, x2: ax, y2: ay, cap: r + 16 });
  }

  function placeCaps(cfg, hits, cx, y) {
    var w = 64, h = 26, gap = 14;
    var total = cfg.capsules.length * w + (cfg.capsules.length - 1) * gap;
    var x = cx - total / 2;
    cfg.capsules.forEach(function (cap, i) {
      hits.push({ id: cap.id, kind: "rect", capsule: true, x: x + i * (w + gap), y: y - h / 2, w: w, h: h, text: cap.label });
    });
  }
})();
