/* 样机绘制。机身、凹槽、十字键和圆键沿用现有掌机的做法。 */
(function () {
  "use strict";

  var M = window.HANDHELD_MODEL;
  var FONT = '-apple-system, "Helvetica Neue", "PingFang SC", sans-serif';

  function hexToRgb(hex) {
    var v = parseInt(String(hex).slice(1), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }

  function adjust(hex, amount) {
    var rgb = hexToRgb(hex);
    var target = amount < 0 ? 0 : 255;
    var factor = Math.abs(amount);
    return "rgb(" + rgb.map(function (c) {
      return Math.round(c + (target - c) * factor);
    }).join(",") + ")";
  }

  function lum(hex) {
    var rgb = hexToRgb(hex);
    return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  }

  function paint(ctx, model, pressed, stickDraw) {
    if (model.cfg && (model.cfg.view === "portrait" || model.cfg.view === "landscape")) {
      paintDelta(ctx, model, pressed, stickDraw);
      return;
    }
    var theme = model.cfg.theme;
    var w = model.box.w, h = model.box.h;
    ctx.clearRect(0, 0, w, h);
    if (model.cfg.view === "deck") paintBody(ctx, model, theme);
    paintScreen(ctx, model, theme);
    if (model.cfg.view === "deck" && model.box.slogan) paintSlogan(ctx, model, theme);
    var hits = model.box.hits;
    var i;
    for (i = 0; i < hits.length; i++) if (hits[i].kind === "pill") paintPill(ctx, hits[i], theme, model.cfg.view);
    for (i = 0; i < hits.length; i++) paintHit(ctx, hits[i], theme, pressed, model.cfg.view, stickDraw);
    if (stickDraw && stickDraw.floating) {
      paintStick(ctx, { x: stickDraw.x, y: stickDraw.y, r: 54 }, theme, {
        forStick: true,
        vec: stickDraw.vec
      }, model.cfg.view);
    }
  }

  function paintBody(ctx, model, theme) {
    var w = model.box.w, h = model.box.h;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    ctx.beginPath();
    M.roundRectPath(ctx, 0, 0, w, h, 42);
    ctx.fillStyle = theme.body;
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    M.roundRectPath(ctx, 0, 0, w, h, 42);
    ctx.clip();
    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(255,255,255," + (theme.light ? 0.28 : 0.06) + ")");
    g.addColorStop(0.18, "rgba(255,255,255,0)");
    g.addColorStop(1, "rgba(0,0,0," + (theme.light ? 0.08 : 0.22) + ")");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    ctx.beginPath();
    M.roundRectPath(ctx, 1.5, 1.5, w - 3, h - 3, 40);
    ctx.strokeStyle = theme.light ? "rgba(255,255,255,0.72)" : "rgba(255,255,255,0.08)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function paintScreen(ctx, model, theme) {
    var bezel = model.box.bezel;
    var screen = model.box.screen;
    if (model.cfg.view === "deck" && bezel) {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      ctx.beginPath();
      M.roundRectPath(ctx, bezel.x, bezel.y, bezel.w, bezel.h, 18);
      var g = ctx.createLinearGradient(bezel.x, bezel.y, bezel.x, bezel.y + bezel.h);
      g.addColorStop(0, "#4a4a50");
      g.addColorStop(0.12, theme.bezel);
      g.addColorStop(1, "#070708");
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
      ctx.beginPath();
      M.roundRectPath(ctx, bezel.x + 1, bezel.y + 1, bezel.w - 2, 16, 8);
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.stroke();
      paintChips(ctx, bezel, screen);
    }
    ctx.fillStyle = "#000";
    ctx.fillRect(screen.x, screen.y, screen.w, screen.h);
    if (model.game && model.game.width) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(model.game, screen.x, screen.y, screen.w, screen.h);
    } else {
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.font = "13px " + FONT;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(model.status || "正在打开游戏", screen.x + screen.w / 2, screen.y + screen.h / 2);
    }
  }

  function paintChips(ctx, bezel, screen) {
    var y = screen.y + screen.h + 8;
    drawChip(ctx, bezel.x + 16, y, 54, "横屏");
    drawChip(ctx, bezel.x + bezel.w - 70, y, 54, "配色");
  }

  function drawChip(ctx, x, y, w, text) {
    ctx.beginPath();
    M.roundRectPath(ctx, x, y, w, 22, 11);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.78)";
    ctx.font = "11px " + FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x + w / 2, y + 11.5);
  }

  function paintSlogan(ctx, model, theme) {
    ctx.save();
    ctx.font = "600 12px " + FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = theme.light ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.45)";
    ctx.fillText("Alex 游戏百宝箱", model.box.slogan.x, model.box.slogan.y + 1);
    ctx.fillStyle = theme.text;
    ctx.fillText("Alex 游戏百宝箱", model.box.slogan.x, model.box.slogan.y);
    ctx.restore();
  }

  function paintPill(ctx, hit, theme, view) {
    if (view === "overlay") return;
    var plate = theme.plate || adjust(theme.body, -0.06);
    recessed(ctx, function (c) { pathPill(c, hit.x1, hit.y1, hit.x2, hit.y2, hit.cap); }, plate, theme);
  }

  function pathPill(ctx, x1, y1, x2, y2, r) {
    var angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.moveTo(x1 + Math.cos(angle + Math.PI / 2) * r, y1 + Math.sin(angle + Math.PI / 2) * r);
    ctx.arc(x1, y1, r, angle + Math.PI / 2, angle + 1.5 * Math.PI);
    ctx.arc(x2, y2, r, angle - Math.PI / 2, angle + Math.PI / 2);
    ctx.closePath();
  }

  function recessed(ctx, pathFn, fill, theme) {
    ctx.save();
    ctx.beginPath();
    pathFn(ctx);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.clip();
    ctx.beginPath();
    ctx.rect(-4000, -4000, 8000, 8000);
    pathFn(ctx);
    ctx.shadowColor = "rgba(0,0,0,0.4)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fill("evenodd");
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    pathFn(ctx);
    ctx.strokeStyle = theme.light ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.1)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  function paintHit(ctx, hit, theme, pressed, view, stickDraw) {
    if (hit.kind === "pill" || hit.kind === "float") {
      if (hit.kind === "float" && view === "overlay" && !(stickDraw && stickDraw.on)) {
        ctx.fillStyle = "rgba(255,255,255,0.4)";
        ctx.font = "12px " + FONT;
        ctx.textAlign = "center";
        ctx.fillText("按住出现摇杆", hit.x + hit.w / 2, hit.y + hit.h - 28);
      }
      return;
    }
    if (hit.kind === "dpad") return paintDpad(ctx, hit, theme, view);
    if (hit.kind === "stick") return paintStick(ctx, hit, theme, stickDraw, view);
    if (hit.kind === "rect") return paintRect(ctx, hit, theme, !!pressed[hit.id], view);
    if (hit.kind === "circle") return paintButton(ctx, hit, theme, !!pressed[hit.id], view);
  }

  function pathPlus(ctx, cx, cy, span, thick) {
    var hs = span / 2, ht = thick / 2, r = Math.min(8, ht * 0.8);
    var L = cx - hs, R = cx + hs, T = cy - hs, B = cy + hs;
    var l = cx - ht, ri = cx + ht, t = cy - ht, b = cy + ht;
    ctx.beginPath();
    ctx.moveTo(l + r, T);
    ctx.lineTo(ri - r, T);
    ctx.arcTo(ri, T, ri, T + r, r);
    ctx.lineTo(ri, t);
    ctx.lineTo(R - r, t);
    ctx.arcTo(R, t, R, t + r, r);
    ctx.lineTo(R, b - r);
    ctx.arcTo(R, b, R - r, b, r);
    ctx.lineTo(ri, b);
    ctx.lineTo(ri, B - r);
    ctx.arcTo(ri, B, ri - r, B, r);
    ctx.lineTo(l + r, B);
    ctx.arcTo(l, B, l, B - r, r);
    ctx.lineTo(l, b);
    ctx.lineTo(L + r, b);
    ctx.arcTo(L, b, L, b - r, r);
    ctx.lineTo(L, t + r);
    ctx.arcTo(L, t, L + r, t, r);
    ctx.lineTo(l, t);
    ctx.lineTo(l, T + r);
    ctx.arcTo(l, T, l + r, T, r);
    ctx.closePath();
  }

  function paintDpad(ctx, hit, theme, view) {
    var span = hit.arm * 2, thick = hit.thick * 2.1;
    var dpad = theme.dpad || {};
    var top = dpad.top || "#525160";
    var bottom = dpad.bottom || "#343340";
    if (view !== "overlay") {
      recessed(ctx, function (c) {
        c.moveTo(hit.x + hit.arm + 16, hit.y);
        c.arc(hit.x, hit.y, hit.arm + 16, 0, Math.PI * 2);
      }, theme.plate || adjust(theme.body, -0.06), theme);
    }
    ctx.save();
    if (view === "overlay") ctx.globalAlpha = 0.86;
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 4;
    pathPlus(ctx, hit.x, hit.y, span, thick);
    var grad = ctx.createLinearGradient(0, hit.y - span / 2, 0, hit.y + span / 2);
    grad.addColorStop(0, top);
    grad.addColorStop(1, bottom);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
    pathPlus(ctx, hit.x, hit.y, span, thick);
    ctx.strokeStyle = dpad.stroke || "rgba(0,0,0,0.55)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    var groove = thick * 0.28, inset = 16;
    ctx.strokeStyle = dpad.line || "rgba(255,255,255,0.45)";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(hit.x - span / 2 + inset, hit.y);
    ctx.lineTo(hit.x - groove, hit.y);
    ctx.moveTo(hit.x + groove, hit.y);
    ctx.lineTo(hit.x + span / 2 - inset, hit.y);
    ctx.moveTo(hit.x, hit.y - span / 2 + inset);
    ctx.lineTo(hit.x, hit.y - groove);
    ctx.moveTo(hit.x, hit.y + groove);
    ctx.lineTo(hit.x, hit.y + span / 2 - inset);
    ctx.stroke();
  }

  function paintStick(ctx, hit, theme, stickDraw, view) {
    var vec = { x: 0, y: 0, down: false };
    if (stickDraw && stickDraw.forStick && stickDraw.vec) vec = stickDraw.vec;
    if (view !== "overlay") {
      recessed(ctx, function (c) {
        c.moveTo(hit.x + hit.r, hit.y);
        c.arc(hit.x, hit.y, hit.r, 0, Math.PI * 2);
      }, theme.plate || adjust(theme.body, -0.06), theme);
    }
    ctx.save();
    if (view === "overlay") ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.arc(hit.x, hit.y, hit.r - 8, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fill();
    var kx = hit.x + (vec.x || 0), ky = hit.y + (vec.y || 0);
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = vec.down ? 1 : 3;
    ctx.beginPath();
    ctx.arc(kx, ky, 22, 0, Math.PI * 2);
    var knob = ctx.createRadialGradient(kx - 7, ky - 8, 2, kx, ky, 22);
    knob.addColorStop(0, "#ff6a55");
    knob.addColorStop(0.45, theme.knob || "#d0222b");
    knob.addColorStop(1, "#8c1016");
    ctx.fillStyle = knob;
    ctx.fill();
    ctx.restore();
  }

  function paintRect(ctx, hit, theme, down, view) {
    ctx.save();
    if (view === "overlay") ctx.globalAlpha = 0.9;
    var y = hit.y + (down ? 1 : 0);
    ctx.beginPath();
    M.roundRectPath(ctx, hit.x, y, hit.w, hit.h, hit.h / 2);
    ctx.fillStyle = hit.capsule ? "#16161c" : (theme.plate || "#222");
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = down ? 1 : 4;
    ctx.shadowOffsetY = down ? 0 : 2;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#f4f4f6";
    ctx.font = "600 12px " + FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(hit.text, hit.x + hit.w / 2, y + hit.h / 2 + 0.5);
    ctx.restore();
  }

  function paintButton(ctx, hit, theme, down, view) {
    var color = buttonColor(hit, theme);
    var r = hit.r;
    ctx.save();
    if (view === "overlay") ctx.globalAlpha = 0.92;
    ctx.shadowColor = "rgba(0,0,0," + (down ? 0.28 : 0.48) + ")";
    ctx.shadowBlur = down ? 2 : 6;
    ctx.shadowOffsetY = down ? 1 : 3;
    var y = hit.y + (down ? 2 : 0);
    var grad = ctx.createLinearGradient(hit.x, y - r, hit.x, y + r);
    if (down) {
      grad.addColorStop(0, adjust(color, -0.22));
      grad.addColorStop(1, adjust(color, -0.05));
    } else {
      grad.addColorStop(0, adjust(color, lum(color) > 0.62 ? 0.28 : 0.2));
      grad.addColorStop(0.55, color);
      grad.addColorStop(1, adjust(color, -0.28));
    }
    ctx.beginPath();
    ctx.arc(hit.x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(hit.x, y, r, 0, Math.PI * 2);
    ctx.strokeStyle = adjust(color, -0.45);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    if (!down) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(hit.x, y, r, 0, Math.PI * 2);
      ctx.clip();
      var h = ctx.createRadialGradient(hit.x - r * 0.25, y - r * 0.42, 0, hit.x - r * 0.25, y - r * 0.42, r * 0.9);
      h.addColorStop(0, "rgba(255,255,255," + (lum(color) > 0.62 ? 0.55 : 0.32) + ")");
      h.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = h;
      ctx.fillRect(hit.x - r, y - r, r * 2, r * 2);
      ctx.restore();
    }
    ctx.fillStyle = lum(color) > 0.6 ? "rgba(40,30,70,0.88)" : "rgba(255,255,255,0.96)";
    ctx.font = "800 " + Math.max(13, Math.round(r * 0.7)) + "px " + FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(hit.text, hit.x, y + 1);
  }

  function buttonColor(hit, theme) {
    if (hit.key && theme.btn[hit.key]) return theme.btn[hit.key];
    var text = hit.text || "";
    if (theme.btn[text]) return theme.btn[text];
    if (text === "LP" || text === "MP" || text === "HP" || hit.key === "LP" || hit.key === "MP" || hit.key === "HP") return theme.btn.X;
    if (text === "LK" || text === "MK" || text === "HK" || hit.key === "LK" || hit.key === "MK" || hit.key === "HK") return theme.btn.A;
    return theme.btn.B;
  }

  var FACE = { A: "#e23d32", B: "#f0c43a", X: "#3c7dff", Y: "#3cba4c", LP: "#d7d7dc", MP: "#b9b9c0", HP: "#8d8d96", LK: "#d7d7dc", MK: "#b9b9c0", HK: "#8d8d96" };

  function shellColors(theme) {
    return (theme && theme.shell) || { body: "#07080b", well: "#14161c", disc: "#1c1e24", cross: "#3a3e48", cap: "#1a1c22", face: "#f2f2f4", ink: "#141418" };
  }

  var epCanvas = null, epCtx = null, epImgData = null;
  var lcdCache = { key: "", cv: null };
  var retroCache = { key: "", cv: null, glow: null, glowCtx: null };

  function scale2xCanvas(src) {
    var sw = src.width, sh = src.height;
    if (!sw || !sh) return src;
    var sctx = null;
    try { sctx = src.getContext("2d"); } catch (e) { sctx = null; }
    if (!sctx) return src;
    var sdata;
    try { sdata = sctx.getImageData(0, 0, sw, sh); } catch (e2) { return src; }
    if (!epCanvas) {
      epCanvas = document.createElement("canvas");
      epCtx = epCanvas.getContext("2d");
    }
    if (epCanvas.width !== sw * 2 || epCanvas.height !== sh * 2) {
      epCanvas.width = sw * 2;
      epCanvas.height = sh * 2;
      epImgData = epCtx.createImageData(sw * 2, sh * 2);
    }
    var sp = new Uint32Array(sdata.data.buffer);
    var dp = new Uint32Array(epImgData.data.buffer);
    var dw = sw * 2;
    for (var y = 0; y < sh; y++) {
      var row = y * sw;
      var up = (y > 0 ? y - 1 : y) * sw;
      var dn = (y < sh - 1 ? y + 1 : y) * sw;
      var d0 = (y * 2) * dw;
      var d1 = d0 + dw;
      for (var x = 0; x < sw; x++) {
        var P = sp[row + x];
        var A = sp[up + x];
        var D = sp[dn + x];
        var C = sp[row + (x > 0 ? x - 1 : x)];
        var B = sp[row + (x < sw - 1 ? x + 1 : x)];
        var dx = x * 2;
        if (C !== B && A !== D) {
          dp[d0 + dx] = C === A ? C : P;
          dp[d0 + dx + 1] = A === B ? B : P;
          dp[d1 + dx] = D === C ? C : P;
          dp[d1 + dx + 1] = B === D ? D : P;
        } else {
          dp[d0 + dx] = P;
          dp[d0 + dx + 1] = P;
          dp[d1 + dx] = P;
          dp[d1 + dx + 1] = P;
        }
      }
    }
    epCtx.putImageData(epImgData, 0, 0);
    return epCanvas;
  }

  function getLcdOverlay(w, h) {
    var key = w + "x" + h;
    if (lcdCache.key === key && lcdCache.cv) return lcdCache.cv;
    var cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    var g = cv.getContext("2d");
    g.fillStyle = "rgba(0,0,0,0.22)";
    for (var y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
    g.fillStyle = "rgba(0,0,0,0.16)";
    for (var x = 0; x < w; x += 3) g.fillRect(x, 0, 1, h);
    lcdCache.key = key;
    lcdCache.cv = cv;
    return cv;
  }

  function getRetroOverlay(w, h) {
    var key = w + "x" + h;
    if (retroCache.key === key && retroCache.cv) return retroCache;
    var cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    var g = cv.getContext("2d");
    g.fillStyle = "rgba(0,0,0,0.32)";
    for (var y = 0; y < h; y += 2) g.fillRect(0, y, w, 1);
    var rad = Math.sqrt(w * w + h * h) / 2;
    var vg = g.createRadialGradient(w / 2, h / 2, rad * 0.56, w / 2, h / 2, rad);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.46)");
    g.fillStyle = vg;
    g.fillRect(0, 0, w, h);

    var gw = Math.max(16, Math.round(w / 4));
    var gh = Math.max(16, Math.round(h / 4));
    var glow = document.createElement("canvas");
    glow.width = gw;
    glow.height = gh;
    retroCache = { key: key, cv: cv, glow: glow, glowCtx: glow.getContext("2d") };
    return retroCache;
  }

  function paintDelta(ctx, model, pressed, stickDraw) {
    var box = model.box;
    var w = Math.max(1, Math.round(box.screen.w));
    var h = Math.max(1, Math.round(box.screen.h));
    var flt = model.filter || "raw";
    ctx.clearRect(0, 0, w, h);
    var skin = (model.cfg && model.cfg.skin) || "gba";
    var pal = getDeckPalette(skin, model.look || "look-clear");

    // 真正游戏屏幕内框改用优美大圆角，与外层大灰框圆角内外呼应，告别生硬直角
    var scrRadius = 14;
    ctx.save();
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(0, 0, w, h, scrRadius);
    } else {
      M.roundRectPath(ctx, 0, 0, w, h, scrRadius);
    }
    ctx.clip();

    ctx.fillStyle = "#0c0d12";
    ctx.fillRect(0, 0, w, h);
    if (model.game && model.game.width && model.game.height) {
      var gw = model.game.width, gh = model.game.height;
      var ga = (model.gameAspect && model.gameAspect > 0.2) ? model.gameAspect : (gw / gh);
      var sa = w / h;
      var dx = 0, dy = 0, dw = w, dh = h;
      if (Math.abs(sa - ga) / ga > 0.035) {
        if (sa > ga) {
          dh = h;
          dw = Math.round(h * ga);
          dx = Math.round((w - dw) / 2);
        } else {
          dw = w;
          dh = Math.round(w / ga);
          dy = Math.round((h - dh) / 2);
        }
      }
      ctx.save();
      if (flt === "sharp") {
        var sm = scale2xCanvas(model.game);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(sm, dx, dy, dw, dh);
      } else if (flt === "lcd") {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(model.game, dx, dy, dw, dh);
        ctx.fillStyle = "rgba(180,255,210,0.06)";
        ctx.fillRect(dx, dy, dw, dh);
        ctx.drawImage(getLcdOverlay(dw, dh), dx, dy);
      } else if (flt === "retro") {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(model.game, dx, dy, dw, dh);
        var rc = getRetroOverlay(dw, dh);
        rc.glowCtx.imageSmoothingEnabled = true;
        rc.glowCtx.clearRect(0, 0, rc.glow.width, rc.glow.height);
        rc.glowCtx.drawImage(model.game, 0, 0, rc.glow.width, rc.glow.height);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.24;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(rc.glow, dx, dy, dw, dh);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = "rgba(255,196,115,0.12)";
        ctx.fillRect(dx, dy, dw, dh);
        ctx.drawImage(rc.cv, dx, dy);
      } else {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(model.game, dx, dy, dw, dh);
      }
      ctx.restore();
    } else {
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.font = "14px " + FONT;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(model.status || "正在打开游戏", w / 2, h / 2);
    }

    // 液晶内屏圆角保护层边缘暗描边，强化立体嵌入感
    ctx.strokeStyle = "rgba(0,0,0,0.65)";
    ctx.lineWidth = 2;
    if (typeof ctx.roundRect === "function") {
      ctx.beginPath();
      ctx.roundRect(0.5, 0.5, w - 1, h - 1, scrRadius);
      ctx.stroke();
    }
    ctx.restore();
  }

  function pressShade(ctx, hit, pressed) {
    if (hit.kind === "dpad") {
      ["up", "down", "left", "right"].forEach(function (dir) {
        if (!pressed[dir] || !hit.box) return;
        var b = hit.box;
        ctx.save();
        ctx.beginPath();
        if (dir === "up") ctx.rect(b.x, b.y, b.w, b.h / 2);
        else if (dir === "down") ctx.rect(b.x, b.y + b.h / 2, b.w, b.h / 2);
        else if (dir === "left") ctx.rect(b.x, b.y, b.w / 2, b.h);
        else ctx.rect(b.x + b.w / 2, b.y, b.w / 2, b.h);
        ctx.clip();
        ctx.fillStyle = "rgba(255,255,255,0.28)";
        ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.restore();
      });
      return;
    }
    if (!pressed[hit.id]) return;
    var b = hit.box || hit;
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fillRect(b.x, b.y, b.w, b.h);
  }

  function roundBox(ctx, x, y, w, h, r, color) {
    ctx.beginPath();
    M.roundRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function paintDeltaPill(ctx, hit, skin) {
    ctx.save();
    ctx.beginPath();
    pathPill(ctx, hit.x1, hit.y1, hit.x2, hit.y2, hit.cap);
    ctx.fillStyle = skin.well;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  function paintDeltaHit(ctx, hit, pressed, held, land, cfg, skin, stickDraw) {
    if (hit.kind === "pill") return;
    if (hit.kind === "dpad") return paintDisc(ctx, hit, pressed, skin);
    if (hit.kind === "stick") return paintKnob(ctx, hit, pressed, stickDraw, skin);
    if (hit.kind === "circle") return paintFace(ctx, hit, !!pressed[hit.id], !!held[hit.id], cfg, skin);
    if (hit.kind === "shoulder") return paintShoulder(ctx, hit, !!pressed[hit.id], skin);
    if (hit.kind === "rect") return paintDeltaCap(ctx, hit, !!pressed[hit.id], skin);
  }

  function paintDisc(ctx, hit, pressed, skin) {
    var disc = hit.disc || 0;
    if (disc) {
      ctx.beginPath();
      ctx.arc(hit.x, hit.y, disc, 0, Math.PI * 2);
      var ring = ctx.createRadialGradient(hit.x - disc * 0.2, hit.y - disc * 0.25, disc * 0.2, hit.x, hit.y, disc);
      ring.addColorStop(0, adjust(skin.disc, 0.16));
      ring.addColorStop(0.7, skin.disc);
      ring.addColorStop(1, "#05060a");
      ctx.fillStyle = ring;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(hit.x, hit.y, disc * 0.86, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(0,0,0,0.35)";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    var dirs = [
      { id: "right", ang: 0 },
      { id: "down", ang: Math.PI / 2 },
      { id: "left", ang: Math.PI },
      { id: "up", ang: -Math.PI / 2 }
    ];
    var len = hit.arm;
    var thick = Math.max(26, hit.thick * 2.2);
    dirs.forEach(function (dir) {
      var down = !!pressed[dir.id];
      ctx.save();
      ctx.translate(hit.x, hit.y);
      ctx.rotate(dir.ang);
      ctx.translate(down ? 4 : 0, 0);
      ctx.shadowColor = "rgba(0,0,0," + (down ? 0.15 : 0.4) + ")";
      ctx.shadowBlur = down ? 1 : 6;
      ctx.shadowOffsetY = down ? 0 : 3;
      ctx.beginPath();
      M.roundRectPath(ctx, thick * 0.15, -thick / 2, len - thick * 0.1, thick, thick * 0.42);
      ctx.fillStyle = down ? adjust(skin.cross, -0.22) : adjust(skin.cross, 0.08);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.translate(hit.x, hit.y);
      ctx.rotate(dir.ang);
      ctx.translate(down ? 5 : 0, 0);
      ctx.beginPath();
      ctx.moveTo(len - 8, 0);
      ctx.lineTo(len - 18, -7);
      ctx.lineTo(len - 18, 7);
      ctx.closePath();
      ctx.fillStyle = down ? "#fff" : "rgba(255,255,255,0.55)";
      ctx.fill();
      ctx.restore();
    });
    ctx.beginPath();
    ctx.arc(hit.x, hit.y, thick * 0.38, 0, Math.PI * 2);
    ctx.fillStyle = adjust(skin.cross, -0.08);
    ctx.fill();
  }

  function paintKnob(ctx, hit, pressed, stickDraw, skin) {
    var vec = (stickDraw && stickDraw.vec) || { x: 0, y: 0 };
    var down = !!(pressed.up || pressed.down || pressed.left || pressed.right);
    ctx.beginPath();
    ctx.arc(hit.x, hit.y, hit.r, 0, Math.PI * 2);
    var bowl = ctx.createRadialGradient(hit.x, hit.y, hit.r * 0.2, hit.x, hit.y, hit.r);
    bowl.addColorStop(0, "#0c0d10");
    bowl.addColorStop(0.72, skin.disc || skin.well);
    bowl.addColorStop(1, adjust(skin.disc || skin.well, 0.2));
    ctx.fillStyle = bowl;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(hit.x, hit.y, hit.r * 0.78, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 2;
    ctx.stroke();
    var kx = hit.x + (vec.x || 0);
    var ky = hit.y + (vec.y || 0) + (down ? 3 : 0);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = down ? 2 : 10;
    ctx.shadowOffsetY = down ? 1 : 5;
    ctx.beginPath();
    ctx.arc(kx, ky, 24, 0, Math.PI * 2);
    var ball = ctx.createRadialGradient(kx - 8, ky - 10, 2, kx, ky + 4, 26);
    ball.addColorStop(0, "#f4f4f6");
    ball.addColorStop(0.45, "#b7b8be");
    ball.addColorStop(1, "#5c5e66");
    ctx.fillStyle = ball;
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.ellipse(kx - 2, ky - 6, 8, 5, -0.4, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.fill();
  }

  function paintShoulder(ctx, hit, down, skin) {
    var y = hit.y + (down ? 3 : 0);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0," + (down ? 0.2 : 0.4) + ")";
    ctx.shadowBlur = down ? 1 : 6;
    ctx.shadowOffsetY = down ? 0 : 3;
    ctx.beginPath();
    M.roundRectPath(ctx, hit.x, y, hit.w, hit.h, hit.h / 2);
    var g = ctx.createLinearGradient(hit.x, y, hit.x, y + hit.h);
    g.addColorStop(0, down ? adjust(skin.cross, -0.1) : adjust(skin.cross, 0.16));
    g.addColorStop(1, adjust(skin.cross, -0.3));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#fff";
    ctx.font = "800 14px " + FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(hit.text, hit.x + hit.w / 2, y + hit.h / 2);
  }

  function paintFace(ctx, hit, down, held, cfg, skin) {
    var theme = cfg.theme || {};
    var color = (cfg.profile === "two" ? skin.face : ((theme.btn && theme.btn[hit.key]) || FACE[hit.key] || skin.face));
    var y = hit.y + (down ? 4 : 0);
    var r = hit.r - (down ? 1 : 0);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0," + (down ? 0.18 : 0.48) + ")";
    ctx.shadowBlur = down ? 1 : 8;
    ctx.shadowOffsetY = down ? 0 : 4;
    ctx.beginPath();
    ctx.arc(hit.x, y, r, 0, Math.PI * 2);
    var g = ctx.createLinearGradient(hit.x, y - r, hit.x, y + r);
    if (down) {
      g.addColorStop(0, adjust(color, -0.2));
      g.addColorStop(1, adjust(color, -0.05));
    } else {
      g.addColorStop(0, adjust(color, 0.2));
      g.addColorStop(0.55, color);
      g.addColorStop(1, adjust(color, -0.28));
    }
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    if (!down) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(hit.x, y, r, 0, Math.PI * 2);
      ctx.clip();
      var h = ctx.createRadialGradient(hit.x - r * 0.25, y - r * 0.4, 1, hit.x, y, r);
      h.addColorStop(0, "rgba(255,255,255,0.45)");
      h.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = h;
      ctx.fillRect(hit.x - r, y - r, r * 2, r * 2);
      ctx.restore();
    }
    if (held) {
      ctx.beginPath();
      ctx.arc(hit.x, y, r + 4, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.92)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.fillStyle = lum(color) > 0.62 ? (skin.ink || "#141418") : "#fff";
    ctx.font = "800 " + Math.max(13, Math.round(r * 0.62)) + "px " + FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(hit.text, hit.x, y + 1);
  }

  function paintDeltaCap(ctx, hit, down, skin) {
    var y = hit.y + (down ? 3 : 0);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0," + (down ? 0.15 : 0.35) + ")";
    ctx.shadowBlur = down ? 1 : 4;
    ctx.shadowOffsetY = down ? 0 : 2;
    ctx.beginPath();
    M.roundRectPath(ctx, hit.x, y, hit.w, hit.h, hit.h / 2);
    ctx.fillStyle = down ? adjust(skin.cap, -0.15) : skin.cap;
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.font = "600 11px " + FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(hit.text, hit.x + hit.w / 2, y + hit.h / 2);
  }

  var DECK_THEMES = {
    "look-clear": {
      name: "经典原色",
      bodyBot: "#4c0ec4",
      common: {
        bezelTop: "#342c48", bezelMid: "#231e32", bezelBot: "#171422", bezelStroke: "rgba(160,130,255,0.22)"
      },
      gba: {
        bodyTop: "#8334ff", bodyBot: "#4c0ec4", well: "#3b0a9e",
        bezelTop: "#342c48", bezelMid: "#231e32", bezelBot: "#171422", bezelStroke: "rgba(160,130,255,0.22)",
        dpadTop: "#ffffff", dpadMid: "#f0ecfa", dpadBot: "#d8d0ec", dpadTri: "rgba(120,110,150,0.42)",
        abTop: "#ffffff", abMid: "#eeeaf8", abBot: "#d4cce8", abInk: "rgba(110,100,140,0.55)",
        shTop: "#f5f2fc", shBot: "#d6ceed", shInk: "rgba(110,100,145,0.88)",
        smTop: "#ffffff", smBot: "#dcd6ec", menuGreen: true, labelInk: "rgba(220,215,240,0.82)", light: false,
        modal: { bg: "#2a1660", border: "rgba(160,130,255,0.28)", text: "#ede8fa", sub: "#c4b8e8", muted: "#8a7cb8", surface: "rgba(255,255,255,0.08)", surfaceBorder: "rgba(160,130,255,0.18)", btn: "rgba(140,100,255,0.22)", btnBorder: "rgba(160,130,255,0.32)", btnText: "#e8e0ff", accent: "#8b5cf6", accentText: "#fff", closeBg: "rgba(255,255,255,0.12)", closeText: "#c4b8e8" }
      },
      snes: {
        bodyTop: "#e2e2e8", bodyBot: "#cacad2", well: "#b4b4be", snesPad: "#8c8d96",
        bezelTop: "#3a3d46", bezelMid: "#282a32", bezelBot: "#1b1c22", bezelStroke: "rgba(0,0,0,0.18)",
        dpadTop: "#3d3f47", dpadMid: "#2a2c32", dpadBot: "#18191e", dpadTri: "rgba(0,0,0,0.45)",
        abTop: "#3d3f47", abMid: "#2a2c32", abBot: "#18191e", abInk: "#ffffff",
        shTop: "#3c3e46", shBot: "#202126", shInk: "rgba(255,255,255,0.88)",
        smTop: "#f2f2f6", smBot: "#c8c8d0", menuGreen: false, labelInk: "#1c1c22", light: true, fourColor: true,
        modal: { bg: "#f4f4f8", border: "rgba(0,0,0,0.14)", text: "#1c1c22", sub: "#4a4a56", muted: "#666674", surface: "#eaeaf0", surfaceBorder: "rgba(0,0,0,0.12)", btn: "#e0e0e8", btnBorder: "rgba(0,0,0,0.16)", btnText: "#1c1c22", accent: "#e8473b", accentText: "#fff", closeBg: "rgba(0,0,0,0.06)", closeText: "#4a4a56" }
      },
      gbc: {
        bodyTop: "#862eff", bodyBot: "#5610c8", well: "#420b9e",
        bezelTop: "#342c48", bezelMid: "#231e32", bezelBot: "#171422", bezelStroke: "rgba(160,130,255,0.22)",
        dpadTop: "#32343c", dpadMid: "#22232a", dpadBot: "#14151a", dpadTri: "rgba(0,0,0,0.48)",
        abTop: "#32343c", abMid: "#22232a", abBot: "#14151a", abInk: "rgba(0,0,0,0.55)",
        shTop: "#32343c", shBot: "#181920", shInk: "rgba(255,255,255,0.88)",
        smTop: "#34363e", smBot: "#15161b", menuGreen: false, labelInk: "rgba(220,215,240,0.82)", light: false,
        modal: { bg: "#2a1660", border: "rgba(160,130,255,0.28)", text: "#ede8fa", sub: "#c4b8e8", muted: "#8a7cb8", surface: "rgba(255,255,255,0.08)", surfaceBorder: "rgba(160,130,255,0.18)", btn: "rgba(140,100,255,0.22)", btnBorder: "rgba(160,130,255,0.32)", btnText: "#e8e0ff", accent: "#8b5cf6", accentText: "#fff", closeBg: "rgba(255,255,255,0.12)", closeText: "#c4b8e8" }
      }
    },
    "look-pearl": {
      name: "珍珠白",
      bodyBot: "#e6e8ef",
      common: {
        bodyTop: "#fcfcfe", bodyBot: "#e6e8ef", well: "#d2d6e2", snesPad: "#bfc3cf",
        bezelTop: "#3e424d", bezelMid: "#2a2d35", bezelBot: "#1c1e24", bezelStroke: "rgba(0,0,0,0.20)",
        dpadTop: "#ffffff", dpadMid: "#eff1f7", dpadBot: "#d5d9e4", dpadTri: "rgba(85,95,120,0.46)",
        abTop: "#ffffff", abMid: "#eef0f6", abBot: "#d3d7e3", abInk: "rgba(75,85,110,0.68)",
        shTop: "#fafbfe", shBot: "#dadfe9", shInk: "rgba(75,85,110,0.90)",
        smTop: "#ffffff", smBot: "#d6dae5", menuGreen: true, labelInk: "#424858", light: true,
        modal: { bg: "#ffffff", border: "rgba(0,0,0,0.12)", text: "#15171e", sub: "#3a3e4c", muted: "#5c6274", surface: "#eef1f6", surfaceBorder: "rgba(0,0,0,0.14)", btn: "#e4e8f2", btnBorder: "rgba(0,0,0,0.16)", btnText: "#15171e", accent: "#e8473b", accentText: "#ffffff", closeBg: "rgba(0,0,0,0.06)", closeText: "#3a3e4c" }
      }
    },
    "look-famicom": {
      name: "红白机",
      bodyBot: "#d5c7ae",
      common: {
        bodyTop: "#f0e7d6", bodyBot: "#d5c7ae", well: "#bfb097", snesPad: "#a89880",
        bezelTop: "#3e2f2a", bezelMid: "#281e1a", bezelBot: "#181210", bezelStroke: "rgba(180,60,50,0.22)",
        dpadTop: "#851e26", dpadMid: "#66141b", dpadBot: "#420b10", dpadTri: "rgba(255,220,200,0.35)",
        abTop: "#a6242e", abMid: "#821820", abBot: "#540e14", abInk: "rgba(255,235,220,0.82)",
        shTop: "#7d1c24", shBot: "#4f1016", shInk: "rgba(255,235,220,0.90)",
        smTop: "#7d1c24", smBot: "#4a0e13", menuGreen: false, labelInk: "#541418", light: true,
        modal: { bg: "#f8f2e8", border: "rgba(120,40,30,0.20)", text: "#2a150e", sub: "#543224", muted: "#724e3e", surface: "#eae0d0", surfaceBorder: "rgba(120,40,30,0.18)", btn: "#e2d6c4", btnBorder: "rgba(120,40,30,0.22)", btnText: "#2a150e", accent: "#b8232c", accentText: "#ffffff", closeBg: "rgba(120,40,30,0.08)", closeText: "#543224" }
      }
    },
    "look-mint": {
      name: "薄荷绿",
      bodyBot: "#86c2ac",
      common: {
        bodyTop: "#bcead8", bodyBot: "#86c2ac", well: "#6da893", snesPad: "#6fa693",
        bezelTop: "#2b3b35", bezelMid: "#1b2622", bezelBot: "#111815", bezelStroke: "rgba(40,140,110,0.22)",
        dpadTop: "#2b594b", dpadMid: "#1e4237", dpadBot: "#122b23", dpadTri: "rgba(210,255,235,0.32)",
        abTop: "#2f6656", abMid: "#204a3e", abBot: "#133028", abInk: "rgba(225,255,245,0.82)",
        shTop: "#2b594b", shBot: "#18382e", shInk: "rgba(225,255,245,0.90)",
        smTop: "#2b594b", smBot: "#16332a", menuGreen: false, labelInk: "#16382e", light: true,
        modal: { bg: "#f2faf6", border: "rgba(20,70,50,0.18)", text: "#0f261e", sub: "#244c3c", muted: "#386854", surface: "#d8ede3", surfaceBorder: "rgba(20,70,50,0.18)", btn: "#cde6da", btnBorder: "rgba(20,70,50,0.22)", btnText: "#0f261e", accent: "#228a6f", accentText: "#ffffff", closeBg: "rgba(20,70,50,0.08)", closeText: "#244c3c" }
      }
    },
    "look-grape": {
      name: "冰川蓝",
      bodyBot: "#52738e",
      common: {
        bodyTop: "#789bb8", bodyBot: "#52738e", well: "#415e76", snesPad: "#4a6780",
        bezelTop: "#2d3a46", bezelMid: "#1d2730", bezelBot: "#121a20", bezelStroke: "rgba(100,160,220,0.22)",
        dpadTop: "#f4f7fa", dpadMid: "#dce4ec", dpadBot: "#c2cedb", dpadTri: "rgba(70,95,120,0.42)",
        abTop: "#f4f7fa", abMid: "#dce4ec", abBot: "#c2cedb", abInk: "rgba(65,90,115,0.62)",
        shTop: "#eef3f8", shBot: "#c8d4e0", shInk: "rgba(65,90,115,0.90)",
        smTop: "#eef3f8", smBot: "#c4d0dc", menuGreen: true, labelInk: "#162636", light: false,
        modal: { bg: "#283848", border: "rgba(120,170,210,0.22)", text: "#e8f0f8", sub: "#a8c4d8", muted: "#6a8ca4", surface: "rgba(255,255,255,0.07)", surfaceBorder: "rgba(120,170,210,0.16)", btn: "rgba(120,170,210,0.15)", btnBorder: "rgba(120,170,210,0.25)", btnText: "#d8e8f4", accent: "#4a9ed6", accentText: "#fff", closeBg: "rgba(255,255,255,0.10)", closeText: "#8ab4cc" }
      }
    },
    "look-night": {
      name: "曜石黑",
      bodyBot: "#181a20",
      common: {
        bodyTop: "#2c2f38", bodyBot: "#181a20", well: "#121318", snesPad: "#22252d",
        bezelTop: "#2d303a", bezelMid: "#1c1e24", bezelBot: "#111216", bezelStroke: "rgba(255,255,255,0.16)",
        dpadTop: "#3c404c", dpadMid: "#282b34", dpadBot: "#17191f", dpadTri: "rgba(255,255,255,0.28)",
        abTop: "#3c404c", abMid: "#282b34", abBot: "#17191f", abInk: "rgba(255,255,255,0.72)",
        shTop: "#3a3e4a", shBot: "#20232b", shInk: "rgba(255,255,255,0.90)",
        smTop: "#3c404c", smBot: "#1e2028", menuGreen: true, labelInk: "rgba(220,225,235,0.78)", light: false,
        modal: { bg: "#1a1c22", border: "rgba(255,255,255,0.10)", text: "#e8eaf0", sub: "#a0a4b0", muted: "#686c78", surface: "rgba(255,255,255,0.05)", surfaceBorder: "rgba(255,255,255,0.08)", btn: "rgba(255,255,255,0.08)", btnBorder: "rgba(255,255,255,0.12)", btnText: "#d0d4de", accent: "#e8473b", accentText: "#fff", closeBg: "rgba(255,255,255,0.08)", closeText: "#8a8e98" }
      }
    }
  };

  function getDeckPalette(skin, look) {
    var entry = DECK_THEMES[look] || DECK_THEMES["look-clear"];
    var p = entry[skin] || entry.common || DECK_THEMES["look-clear"][skin] || DECK_THEMES["look-clear"].gba;
    return {
      bodyTop: p.bodyTop,
      bodyBot: p.bodyBot,
      bezelTop: p.bezelTop || (entry.common && entry.common.bezelTop) || "#343742",
      bezelMid: p.bezelMid || (entry.common && entry.common.bezelMid) || "#22252e",
      bezelBot: p.bezelBot || (entry.common && entry.common.bezelBot) || "#161820",
      bezelStroke: p.bezelStroke || (entry.common && entry.common.bezelStroke) || "rgba(255,255,255,0.16)",
      well: p.well,
      snesPad: p.snesPad || "#8c8d96",
      dpadTop: p.dpadTop,
      dpadMid: p.dpadMid,
      dpadBot: p.dpadBot,
      dpadTri: p.dpadTri,
      abTop: p.abTop,
      abMid: p.abMid,
      abBot: p.abBot,
      abInk: p.abInk,
      shTop: p.shTop,
      shBot: p.shBot,
      shInk: p.shInk,
      smTop: p.smTop,
      smBot: p.smBot,
      menuGreen: !!p.menuGreen,
      labelInk: p.labelInk,
      light: !!p.light,
      fourColor: skin === "snes",
      modal: p.modal || null
    };
  }

  function paintLandscapeDeck(ctx, model, pressed, stickDraw) {
    var box = model.box;
    if (!box || !box.dest) return;
    var w = box.dest.w, h = box.dest.h;
    var skin = (model.cfg && model.cfg.skin) || "gba";
    var pal = getDeckPalette(skin, model.look || "look-clear");
    var isLand = box.view === "landscape";
    var isGbc = skin === "gbc";
    var isSnes = skin === "snes";
    var bz = box.bezel;

    ctx.clearRect(0, 0, w, h);

    if (isLand) {
      paintDeltaLandscapeBase(ctx, w, h, bz, pal, skin);
    } else {
      paintDeltaPortraitBase(ctx, w, h, bz, pal, skin);
    }

    if (isGbc) {
      drawDeltaGbcSpeaker(ctx, w, h, isLand, box.botReserve || 66, pal, box.smY);
    }

    var hits = box.hits || [];
    if (isSnes && box.rx && box.cy) {
      drawDeltaSnesClusterBase(ctx, box, hits, pal);
    } else if (!isSnes) {
      var ah0 = findHit(hits, "a"), bh0 = findHit(hits, "b");
      if (ah0 && bh0) drawDeltaAbPill(ctx, bh0, ah0, pal);
    }

    for (var i = 0; i < hits.length; i++) {
      var hit = hits[i];
      if (hit.kind === "dpad") {
        paintDeltaDpad(ctx, hit, pressed, pal, skin);
      } else if (hit.kind === "stick") {
        paintDeltaStick(ctx, hit, pressed, pal, skin, stickDraw);
      } else if (hit.shoulder) {
        paintDeltaShoulder(ctx, hit, !!pressed[hit.id], pal, skin, isLand);
      } else if (hit.homeKey) {
        paintDeltaHomeBtn(ctx, hit, !!pressed[hit.id], pal, skin);
      } else if (hit.smallPill) {
        paintDeltaGbcPill(ctx, hit, !!pressed[hit.id], pal);
      } else if (hit.smallRound) {
        paintDeltaSmallRound(ctx, hit, !!pressed[hit.id], pal);
      } else if (hit.round) {
        paintDeltaActionBtn(ctx, hit, !!pressed[hit.id], pal, skin);
      }
    }
  }

  function paintDeltaPortraitBase(ctx, w, h, bz, pal, skin) {
    var bodyG = ctx.createLinearGradient(0, 0, 0, h);
    bodyG.addColorStop(0, pal.bodyTop);
    bodyG.addColorStop(0.48, pal.bodyTop);
    bodyG.addColorStop(1, pal.bodyBot);
    ctx.fillStyle = bodyG;
    ctx.fillRect(0, 0, w, h);

    // 柔和顶部受光与底部纵深渐变（无外圈硬边线，100% 贴合手机物理大圆角不露裁切痕）
    var topSheen = ctx.createLinearGradient(0, 0, 0, Math.min(72, h * 0.10));
    topSheen.addColorStop(0, "rgba(255,255,255," + (pal.light ? 0.30 : 0.12) + ")");
    topSheen.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = topSheen;
    ctx.fillRect(0, 0, w, Math.min(72, h * 0.10));

    if (!bz) return;

    var bx = bz.x, by = bz.y, bw = bz.w, bh = bz.h;
    var tr = 22;

    // 三款掌机屏幕镜面统一采用优美的大弧底微笑曲线，加深拉伸将横屏与配色完整包入内部
    var c = bz.curve || 28;
    var botY = by + bh;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.42)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.beginPath();
    ctx.moveTo(bx + tr, by);
    ctx.lineTo(bx + bw - tr, by);
    ctx.arcTo(bx + bw, by, bx + bw, by + tr, tr);
    ctx.lineTo(bx + bw, botY - 14);
    ctx.quadraticCurveTo(bx + bw, botY + 4, bx + bw - 36, botY + 6);
    ctx.quadraticCurveTo(bx + bw / 2, botY + c, bx + 36, botY + 6);
    ctx.quadraticCurveTo(bx, botY + 4, bx, botY - 14);
    ctx.lineTo(bx, by + tr);
    ctx.arcTo(bx, by, bx + tr, by, tr);
    ctx.closePath();
    var cTop = pal.bezelTop || "#363a45";
    var cMid = pal.bezelMid || "#232630";
    var cBot = pal.bezelBot || "#161820";
    var lensG = ctx.createLinearGradient(0, by, 0, botY + c);
    lensG.addColorStop(0, cTop);
    lensG.addColorStop(0.5, cMid);
    lensG.addColorStop(1, cBot);
    ctx.fillStyle = lensG;
    ctx.fill();
    ctx.strokeStyle = pal.bezelStroke || "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  function paintDeltaLandscapeBase(ctx, w, h, bz, pal, skin) {
    var bodyG = ctx.createLinearGradient(0, 0, 0, h);
    bodyG.addColorStop(0, pal.bodyTop);
    bodyG.addColorStop(1, pal.bodyBot);
    ctx.fillStyle = bodyG;
    ctx.fillRect(0, 0, w, h);

    var topGlow = ctx.createLinearGradient(0, 0, 0, h * 0.22);
    topGlow.addColorStop(0, "rgba(255,255,255," + (pal.light ? 0.34 : 0.14) + ")");
    topGlow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = topGlow;
    ctx.fillRect(0, 0, w, h * 0.22);

    var botShade = ctx.createLinearGradient(0, h * 0.78, 0, h);
    botShade.addColorStop(0, "rgba(0,0,0,0)");
    botShade.addColorStop(1, "rgba(0,0,0,0.20)");
    ctx.fillStyle = botShade;
    ctx.fillRect(0, h * 0.78, w, h * 0.22);

    if (!bz) return;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    var tr = 20, br = 18, c = bz.curve || 8;
    ctx.beginPath();
    ctx.moveTo(bz.x + tr, bz.y);
    ctx.lineTo(bz.x + bz.w - tr, bz.y);
    ctx.arcTo(bz.x + bz.w, bz.y, bz.x + bz.w, bz.y + tr, tr);
    ctx.lineTo(bz.x + bz.w, bz.y + bz.h - br);
    ctx.quadraticCurveTo(bz.x + bz.w, bz.y + bz.h, bz.x + bz.w - br, bz.y + bz.h + c * 0.25);
    ctx.quadraticCurveTo(bz.x + bz.w / 2, bz.y + bz.h + c, bz.x + br, bz.y + bz.h + c * 0.25);
    ctx.quadraticCurveTo(bz.x, bz.y + bz.h, bz.x, bz.y + bz.h - br);
    ctx.lineTo(bz.x, bz.y + tr);
    ctx.arcTo(bz.x, bz.y, bz.x + tr, bz.y, tr);
    ctx.closePath();
    var lcTop = pal.bezelTop || "#363a45";
    var lcMid = pal.bezelMid || "#232630";
    var lcBot = pal.bezelBot || "#161820";
    var lensG = ctx.createLinearGradient(0, bz.y, 0, bz.y + bz.h + c);
    lensG.addColorStop(0, lcTop);
    lensG.addColorStop(0.5, lcMid);
    lensG.addColorStop(1, lcBot);
    ctx.fillStyle = lensG;
    ctx.fill();
    ctx.strokeStyle = pal.bezelStroke || "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
    ctx.stroke();
    ctx.restore();
  }

  function drawDeltaGbcSpeaker(ctx, w, h, isLand, botReserve, pal, smY) {
    var cols = 6, rows = 5;
    var baseX = isLand ? (w - 68) : (w - 66);
    var baseY = isLand ? (h - 46) : ((typeof smY === "number" ? smY + 4 : (h - botReserve - 54)));
    ctx.save();
    ctx.fillStyle = pal.light ? "rgba(0,0,0,0.38)" : "rgba(0,0,0,0.52)";
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        if ((r === 0 && c === 0) || (r === rows - 1 && c === cols - 1)) continue;
        var dx = baseX + c * 7.5;
        var dy = baseY + r * 6.2 - c * 1.3;
        ctx.beginPath();
        ctx.arc(dx, dy, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawDeltaSnesClusterBase(ctx, box, hits, pal) {
    var padR = box.snesPadR || Math.round((box.plateR || 72) * 1.15);
    ctx.save();
    ctx.beginPath();
    ctx.arc(box.rx, box.cy, padR, 0, Math.PI * 2);
    var pg = ctx.createRadialGradient(
      box.rx - padR * 0.12, box.cy - padR * 0.16, padR * 0.15,
      box.rx, box.cy, padR
    );
    pg.addColorStop(0, adjust(pal.snesPad, pal.light ? 0.08 : 0.10));
    pg.addColorStop(0.82, pal.snesPad);
    pg.addColorStop(0.95, adjust(pal.snesPad, -0.10));
    pg.addColorStop(1, adjust(pal.snesPad, -0.22));
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.strokeStyle = pal.light ? "rgba(0,0,0,0.22)" : "rgba(0,0,0,0.48)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();

    var ah = findHit(hits, "a"), bh = findHit(hits, "b");
    var xh = findHit(hits, "x"), yh = findHit(hits, "y");
    if (xh && yh) drawDeltaSnesIsland(ctx, xh, yh, pal);
    if (ah && bh) drawDeltaSnesIsland(ctx, ah, bh, pal);
  }

  function findHit(hits, id) {
    for (var i = 0; i < hits.length; i++) if (hits[i].id === id) return hits[i];
    return null;
  }

  function drawDeltaAbPill(ctx, h1, h2, pal) {
    var x1 = h1.x + h1.w / 2, y1 = h1.y + h1.h / 2;
    var x2 = h2.x + h2.w / 2, y2 = h2.y + h2.h / 2;
    var r = h1.w * 0.59;
    ctx.save();
    ctx.beginPath();
    pathPill(ctx, x1, y1, x2, y2, r);
    var pg = ctx.createLinearGradient(0, Math.min(y1, y2) - r, 0, Math.max(y1, y2) + r);
    if (pal.light) {
      pg.addColorStop(0, "rgba(0,0,0,0.12)");
      pg.addColorStop(1, "rgba(0,0,0,0.05)");
    } else {
      pg.addColorStop(0, "rgba(0,0,0,0.22)");
      pg.addColorStop(1, "rgba(0,0,0,0.10)");
    }
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.strokeStyle = pal.light ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.15)";
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
  }

  function drawDeltaSnesIsland(ctx, h1, h2, pal) {
    var x1 = h1.x + h1.w / 2, y1 = h1.y + h1.h / 2;
    var x2 = h2.x + h2.w / 2, y2 = h2.y + h2.h / 2;
    var r = h1.w * 0.615;
    ctx.save();
    ctx.shadowColor = pal.light ? "rgba(0,0,0,0.16)" : "rgba(0,0,0,0.34)";
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
    ctx.beginPath();
    pathPill(ctx, x1, y1, x2, y2, r);
    var ig = ctx.createLinearGradient(0, Math.min(y1, y2) - r, 0, Math.max(y1, y2) + r);
    if (pal.light) {
      ig.addColorStop(0, "rgba(248,249,252,0.96)");
      ig.addColorStop(1, "rgba(226,228,234,0.92)");
    } else {
      ig.addColorStop(0, "rgba(255,255,255,0.26)");
      ig.addColorStop(1, "rgba(255,255,255,0.14)");
    }
    ctx.fillStyle = ig;
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    pathPill(ctx, x1, y1, x2, y2, r);
    ctx.strokeStyle = pal.light ? "rgba(0,0,0,0.28)" : "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1.15;
    ctx.stroke();
    ctx.restore();
  }

  function paintDeltaDpad(ctx, hit, pressed, pal, skin) {
    var cx = hit.x + hit.w / 2;
    var cy = hit.y + hit.h / 2;
    var span = hit.w;
    var thick = Math.round(span * 0.335);

    // 紧贴十字轮廓的深色凹槽底座
    ctx.save();
    pathPlus(ctx, cx, cy + 1, span + 5, thick + 5);
    ctx.fillStyle = "rgba(0,0,0,0.52)";
    ctx.fill();
    ctx.strokeStyle = pal.light ? "rgba(255,255,255,0.48)" : "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    var ox = (pressed.right ? 1.8 : 0) - (pressed.left ? 1.8 : 0);
    var oy = (pressed.down ? 1.8 : 0) - (pressed.up ? 1.8 : 0);
    var any = !!(pressed.up || pressed.down || pressed.left || pressed.right);
    var kx = cx + ox, ky = cy + oy;

    // 3D 立体注塑十字键主体
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0," + (any ? 0.34 : 0.56) + ")";
    ctx.shadowBlur = any ? 4 : 9;
    ctx.shadowOffsetY = any ? 1.5 : 4;
    pathPlus(ctx, kx, ky, span, thick);
    var dg = ctx.createLinearGradient(kx - ox * 8, ky - span / 2 - oy * 8, kx + ox * 8, ky + span / 2 + oy * 8);
    dg.addColorStop(0, pal.dpadTop);
    dg.addColorStop(0.48, pal.dpadMid);
    dg.addColorStop(1, pal.dpadBot);
    ctx.fillStyle = dg;
    ctx.fill();
    ctx.clip();

    // 顶部边缘受光高光
    ctx.beginPath();
    pathPlus(ctx, kx, ky + 1.2, span, thick);
    ctx.strokeStyle = lum(pal.dpadTop) > 0.6 ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // 按下臂局部微压暗反馈
    ["up", "down", "left", "right"].forEach(function (dir) {
      if (!pressed[dir]) return;
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      if (dir === "up") ctx.fillRect(kx - thick / 2, ky - span / 2, thick, span * 0.36);
      else if (dir === "down") ctx.fillRect(kx - thick / 2, ky + span * 0.14, thick, span * 0.36);
      else if (dir === "left") ctx.fillRect(kx - span / 2, ky - thick / 2, span * 0.36, thick);
      else ctx.fillRect(kx + span * 0.14, ky - thick / 2, span * 0.36, thick);
    });
    ctx.restore();

    pathPlus(ctx, kx, ky, span, thick);
    ctx.strokeStyle = lum(pal.dpadTop) > 0.6 ? "rgba(20,16,38,0.38)" : "rgba(0,0,0,0.72)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 中央圆形拇指凹窝（Delta 经典圆坑）
    var dimR = Math.round(thick * 0.31);
    ctx.save();
    ctx.beginPath();
    ctx.arc(kx, ky, dimR, 0, Math.PI * 2);
    var cg = ctx.createLinearGradient(kx - dimR, ky - dimR, kx + dimR, ky + dimR);
    if (lum(pal.dpadTop) > 0.6) {
      cg.addColorStop(0, "rgba(110,100,145,0.28)");
      cg.addColorStop(0.6, "rgba(160,150,190,0.10)");
      cg.addColorStop(1, "rgba(255,255,255,0.75)");
    } else {
      cg.addColorStop(0, "rgba(0,0,0,0.48)");
      cg.addColorStop(0.65, "rgba(0,0,0,0.18)");
      cg.addColorStop(1, "rgba(255,255,255,0.10)");
    }
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.restore();

    // 四向内凹三角导向标
    var triDist = span * 0.335;
    var ts = Math.max(7, Math.round(thick * 0.24));
    var dirs = [
      { id: "up", dx: 0, dy: -1, ang: -Math.PI / 2 },
      { id: "down", dx: 0, dy: 1, ang: Math.PI / 2 },
      { id: "left", dx: -1, dy: 0, ang: Math.PI },
      { id: "right", dx: 1, dy: 0, ang: 0 }
    ];
    for (var i = 0; i < dirs.length; i++) {
      var d = dirs[i];
      ctx.save();
      ctx.translate(kx + d.dx * triDist, ky + d.dy * triDist);
      ctx.rotate(d.ang);
      ctx.beginPath();
      ctx.moveTo(ts * 0.68, 0);
      ctx.lineTo(-ts * 0.56, -ts * 0.68);
      ctx.lineTo(-ts * 0.56, ts * 0.68);
      ctx.closePath();
      if (pressed[d.id]) {
        ctx.fillStyle = lum(pal.dpadTop) > 0.6 ? "rgba(75,60,125,0.78)" : "rgba(255,255,255,0.52)";
      } else {
        ctx.fillStyle = pal.dpadTri;
      }
      ctx.fill();
      ctx.restore();
    }
  }

  function pathPortraitShoulder(ctx, x, yTop, w, yBot, side, skin) {
    var rOut = 11;
    ctx.beginPath();
    if (skin === "gba") {
      if (side === "l") {
        var lx1 = x + w;
        ctx.moveTo(x + 5, yTop);
        ctx.lineTo(lx1 - 2, yTop);
        ctx.bezierCurveTo(lx1 - 2, yTop + (yBot - yTop) * 0.46, lx1 - 10, yBot, lx1 - 22, yBot);
        ctx.lineTo(x + 1.5 + rOut, yBot);
        ctx.arcTo(x + 1.5, yBot, x + 1.5, yBot - rOut, rOut);
        ctx.lineTo(x + 1.5, yTop + 4);
        ctx.arcTo(x + 1.5, yTop, x + 5.5, yTop, 4);
      } else {
        var rx1 = x + w - 1.5;
        ctx.moveTo(x + 2, yTop);
        ctx.lineTo(rx1 - 4, yTop);
        ctx.arcTo(rx1, yTop, rx1, yTop + 4, 4);
        ctx.lineTo(rx1, yBot - rOut);
        ctx.arcTo(rx1, yBot, rx1 - rOut, yBot, rOut);
        ctx.lineTo(x + 22, yBot);
        ctx.bezierCurveTo(x + 10, yBot, x + 2, yTop + (yBot - yTop) * 0.46, x + 2, yTop);
      }
    } else {
      var rIn = 11;
      if (side === "l") {
        var sx1 = x + w - 1;
        ctx.moveTo(x + 5.5, yTop);
        ctx.lineTo(sx1 - 3, yTop);
        ctx.arcTo(sx1, yTop, sx1, yTop + 3, 3);
        ctx.lineTo(sx1, yBot - rIn);
        ctx.arcTo(sx1, yBot, sx1 - rIn, yBot, rIn);
        ctx.lineTo(x + 1.5 + rOut, yBot);
        ctx.arcTo(x + 1.5, yBot, x + 1.5, yBot - rOut, rOut);
        ctx.lineTo(x + 1.5, yTop + 4);
        ctx.arcTo(x + 1.5, yTop, x + 5.5, yTop, 4);
      } else {
        var srx1 = x + w - 1.5;
        var srx0 = x + 1;
        ctx.moveTo(srx0 + 3, yTop);
        ctx.lineTo(srx1 - 4, yTop);
        ctx.arcTo(srx1, yTop, srx1, yTop + 4, 4);
        ctx.lineTo(srx1, yBot - rOut);
        ctx.arcTo(srx1, yBot, srx1 - rOut, yBot, rOut);
        ctx.lineTo(srx0 + rIn, yBot);
        ctx.arcTo(srx0, yBot, srx0, yBot - rIn, rIn);
        ctx.lineTo(srx0, yTop + 3);
        ctx.arcTo(srx0, yTop, srx0 + 3, yTop, 3);
      }
    }
    ctx.closePath();
  }

  function paintDeltaShoulder(ctx, hit, down, pal, skin, isLand) {
    var y = hit.y + (down ? 1.8 : 0);
    var r = hit.h / 2;
    ctx.beginPath();
    M.roundRectPath(ctx, hit.x - 2.2, hit.y - 2.2, hit.w + 4.4, hit.h + 4.4, r + 2.2);
    ctx.fillStyle = pal.light ? "rgba(0,0,0,0.26)" : "rgba(0,0,0,0.38)";
    ctx.fill();
    ctx.strokeStyle = pal.light ? "rgba(255,255,255,0.58)" : "rgba(255,255,255,0.15)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.save();
    ctx.shadowColor = "rgba(0,0,0," + (down ? 0.2 : 0.45) + ")";
    ctx.shadowBlur = down ? 2 : 6;
    ctx.shadowOffsetY = down ? 1 : 2.5;
    ctx.beginPath();
    M.roundRectPath(ctx, hit.x, y, hit.w, hit.h, r);
    var sg = ctx.createLinearGradient(0, y, 0, y + hit.h);
    sg.addColorStop(0, down ? pal.shBot : pal.shTop);
    sg.addColorStop(1, pal.shBot);
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    M.roundRectPath(ctx, hit.x, y, hit.w, hit.h, r);
    ctx.strokeStyle = lum(pal.shTop) > 0.6 ? "rgba(20,16,38,0.36)" : "rgba(0,0,0,0.68)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    var shFont = Math.max(16, Math.round(hit.h * 0.60));
    ctx.font = "800 " + shFont + "px " + FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (lum(pal.shTop) > 0.6) {
      ctx.fillStyle = "rgba(255,255,255,0.72)";
      ctx.fillText(hit.label, hit.x + hit.w / 2, y + hit.h / 2 + 1.4);
    } else {
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fillText(hit.label, hit.x + hit.w / 2, y + hit.h / 2 + 1.4);
    }
    ctx.fillStyle = pal.shInk;
    ctx.fillText(hit.label, hit.x + hit.w / 2, y + hit.h / 2 + 0.5);
  }

  function paintDeltaHomeBtn(ctx, hit, down, pal, skin) {
    var r = hit.w / 2;
    var cx = hit.x + r;
    var baseCy = hit.y + r;
    var cy = baseCy + (down ? 1.4 : 0);
    var isLight = !!pal.light;

    // 1. 外层 CNC 微凹底座槽
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, baseCy, r + 3.6, 0, Math.PI * 2);
    var wellG = ctx.createLinearGradient(cx, baseCy - r - 3.6, cx, baseCy + r + 3.6);
    if (isLight) {
      wellG.addColorStop(0, "rgba(0,0,0,0.26)");
      wellG.addColorStop(1, "rgba(255,255,255,0.68)");
    } else {
      wellG.addColorStop(0, "rgba(0,0,0,0.62)");
      wellG.addColorStop(1, "rgba(255,255,255,0.16)");
    }
    ctx.fillStyle = wellG;
    ctx.fill();

    // 2. 精致金属细环（与底部 SELECT/START 彻底拉开旗舰质感层级）
    ctx.beginPath();
    ctx.arc(cx, baseCy, r + 1.4, 0, Math.PI * 2);
    var ringG = ctx.createLinearGradient(cx, baseCy - r, cx, baseCy + r);
    if (isLight) {
      ringG.addColorStop(0, "#ffffff");
      ringG.addColorStop(0.5, "#cfd3dc");
      ringG.addColorStop(1, "#8d93a1");
    } else {
      ringG.addColorStop(0, "rgba(255,255,255,0.52)");
      ringG.addColorStop(0.45, "rgba(180,190,210,0.24)");
      ringG.addColorStop(1, "rgba(0,0,0,0.72)");
    }
    ctx.fillStyle = ringG;
    ctx.fill();
    ctx.restore();

    // 3. 哑光微凸圆键芯
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0," + (down ? 0.18 : 0.42) + ")";
    ctx.shadowBlur = down ? 2 : 5;
    ctx.shadowOffsetY = down ? 0.6 : 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.6, 0, Math.PI * 2);
    var capG = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.35, 1, cx, cy, r);
    if (isLight) {
      capG.addColorStop(0, down ? "#d5d8e0" : "#ffffff");
      capG.addColorStop(0.55, down ? "#c4c8d2" : "#eceef3");
      capG.addColorStop(1, "#b8bdc9");
    } else {
      capG.addColorStop(0, down ? "#2e313d" : "#494d5e");
      capG.addColorStop(0.55, down ? "#22242e" : "#2f323f");
      capG.addColorStop(1, "#181a22");
    }
    ctx.fillStyle = capG;
    ctx.fill();
    ctx.strokeStyle = isLight ? "rgba(0,0,0,0.22)" : "rgba(0,0,0,0.68)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // 4. 居中极简 Home 房屋矢量线条图标
    var s = r * 0.48;
    var ix = cx;
    var iy = cy + 0.5;
    ctx.save();
    ctx.strokeStyle = isLight ? "rgba(38,42,54,0.88)" : "rgba(244,247,255,0.92)";
    ctx.fillStyle = isLight ? "rgba(38,42,54,0.88)" : "rgba(244,247,255,0.92)";
    ctx.lineWidth = Math.max(1.6, r * 0.125);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // 屋顶折线
    ctx.beginPath();
    ctx.moveTo(ix - s, iy - s * 0.08);
    ctx.lineTo(ix, iy - s * 0.96);
    ctx.lineTo(ix + s, iy - s * 0.08);
    ctx.stroke();
    // 房身轮廓（底部居中留门洞）
    var bw = s * 0.68;
    var topY = iy - s * 0.18;
    var botY = iy + s * 0.84;
    var dw = s * 0.26;
    var dh = s * 0.46;
    ctx.beginPath();
    ctx.moveTo(ix - bw, topY);
    ctx.lineTo(ix - bw, botY);
    ctx.lineTo(ix - dw, botY);
    ctx.lineTo(ix - dw, botY - dh);
    ctx.lineTo(ix + dw, botY - dh);
    ctx.lineTo(ix + dw, botY);
    ctx.lineTo(ix + bw, botY);
    ctx.lineTo(ix + bw, topY);
    ctx.stroke();
    ctx.restore();
  }

  function paintDeltaSmallRound(ctx, hit, down, pal) {
    var r = hit.w / 2;
    var cx = hit.x + r;
    var cy = hit.y + r + (down ? 1.5 : 0);
    var isGreenMenu = hit.id === "menu" && pal.menuGreen;

    // 深色圆槽
    ctx.beginPath();
    ctx.arc(cx, hit.y + r, r + 2.4, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.58)";
    ctx.fill();
    ctx.strokeStyle = pal.light ? "rgba(255,255,255,0.45)" : "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();

    // 凸面小圆键（GBA 的 MENU 为经典翠绿宝石圆键）
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0," + (down ? 0.2 : 0.42) + ")";
    ctx.shadowBlur = down ? 1.5 : 4;
    ctx.shadowOffsetY = down ? 0.5 : 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    var bg = ctx.createRadialGradient(cx - r * 0.28, cy - r * 0.32, 1, cx, cy, r);
    if (isGreenMenu) {
      bg.addColorStop(0, down ? "#30d658" : "#7bff92");
      bg.addColorStop(0.45, "#24cf4e");
      bg.addColorStop(1, "#0d8a2d");
    } else {
      bg.addColorStop(0, down ? pal.smBot : "#ffffff");
      bg.addColorStop(0.42, pal.smTop);
      bg.addColorStop(1, pal.smBot);
    }
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.65)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = pal.labelInk;
    ctx.font = "800 11px " + FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(hit.label, cx, hit.y + hit.h + 13);
  }

  function paintDeltaGbcPill(ctx, hit, down, pal) {
    var y = hit.y + (down ? 1.5 : 0);
    var r = hit.h / 2;
    var cx = hit.x + hit.w / 2;

    ctx.beginPath();
    M.roundRectPath(ctx, hit.x - 2.4, hit.y - 2.4, hit.w + 4.8, hit.h + 4.8, r + 2.4);
    ctx.fillStyle = "rgba(0,0,0,0.56)";
    ctx.fill();
    ctx.strokeStyle = pal.light ? "rgba(255,255,255,0.45)" : "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.save();
    ctx.shadowColor = "rgba(0,0,0," + (down ? 0.2 : 0.42) + ")";
    ctx.shadowBlur = down ? 1.5 : 4;
    ctx.shadowOffsetY = down ? 0.5 : 2;
    ctx.beginPath();
    M.roundRectPath(ctx, hit.x, y, hit.w, hit.h, r);
    var pg = ctx.createLinearGradient(0, y, 0, y + hit.h);
    pg.addColorStop(0, down ? pal.smBot : adjust(pal.smTop, 0.16));
    pg.addColorStop(0.38, pal.smTop);
    pg.addColorStop(1, pal.smBot);
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.75)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = pal.labelInk;
    ctx.font = "800 11px " + FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(hit.label, cx, hit.y + hit.h + 13);
  }

  function paintDeltaStick(ctx, hit, pressed, pal, skin, stickDraw) {
    var cx = hit.x;
    var cy = hit.y;
    var outerR = Math.round(hit.r);
    var vec = (stickDraw && stickDraw.vec) || { x: 0, y: 0, down: false };
    var ox = vec.x || 0;
    var oy = vec.y || 0;
    if (!ox && !oy) {
      ox = ((pressed.right ? 1 : 0) - (pressed.left ? 1 : 0)) * outerR * 0.34;
      oy = ((pressed.down ? 1 : 0) - (pressed.up ? 1 : 0)) * outerR * 0.34;
    }

    // 1. 加大尺寸的深凹圆形摇杆大外盘底座
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    var wg = ctx.createLinearGradient(cx, cy - outerR, cx, cy + outerR);
    wg.addColorStop(0, pal.light ? "rgba(0,0,0,0.28)" : "rgba(0,0,0,0.52)");
    wg.addColorStop(0.55, pal.well);
    wg.addColorStop(1, pal.light ? "rgba(0,0,0,0.16)" : "rgba(0,0,0,0.28)");
    ctx.fillStyle = wg;
    ctx.fill();
    ctx.strokeStyle = pal.light ? "rgba(255,255,255,0.72)" : "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // 2. 碗内暗色球铰防尘罩底座
    var baseR = Math.round(outerR * 0.56);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
    var dg = ctx.createRadialGradient(cx, cy - baseR * 0.25, 2, cx, cy, baseR);
    dg.addColorStop(0, "rgba(42,44,52,0.92)");
    dg.addColorStop(1, "rgba(10,11,15,0.96)");
    ctx.fillStyle = dg;
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.65)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    // 3. 四向内圈三角指示（推向对应方向时高亮）
    var triDist = outerR * 0.80;
    var ts = 5.8;
    var dirs = [
      { id: "up", dx: 0, dy: -1, ang: -Math.PI / 2 },
      { id: "down", dx: 0, dy: 1, ang: Math.PI / 2 },
      { id: "left", dx: -1, dy: 0, ang: Math.PI },
      { id: "right", dx: 1, dy: 0, ang: 0 }
    ];
    for (var i = 0; i < dirs.length; i++) {
      var d = dirs[i];
      ctx.save();
      ctx.translate(cx + d.dx * triDist, cy + d.dy * triDist);
      ctx.rotate(d.ang);
      ctx.beginPath();
      ctx.moveTo(ts * 0.72, 0);
      ctx.lineTo(-ts * 0.60, -ts * 0.72);
      ctx.lineTo(-ts * 0.60, ts * 0.72);
      ctx.closePath();
      if (pressed[d.id]) {
        ctx.fillStyle = pal.light ? "rgba(35,40,55,0.88)" : "#ffffff";
      } else {
        ctx.fillStyle = pal.light ? "rgba(50,55,70,0.42)" : "rgba(255,255,255,0.38)";
      }
      ctx.fill();
      ctx.restore();
    }

    // 4. 3D 防滑内凹拇指摇杆帽（随手指 360 度顺滑偏移）
    var capR = Math.round(outerR * 0.50);
    var kx = cx + ox;
    var ky = cy + oy;
    var isLightCap = lum(pal.dpadTop) > 0.6;

    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.56)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = ox * 0.18;
    ctx.shadowOffsetY = 4 + oy * 0.18;
    ctx.beginPath();
    ctx.arc(kx, ky, capR, 0, Math.PI * 2);
    var cg = ctx.createLinearGradient(kx, ky - capR, kx, ky + capR);
    cg.addColorStop(0, isLightCap ? "#ffffff" : adjust(pal.dpadTop, 0.22));
    cg.addColorStop(0.48, pal.dpadTop);
    cg.addColorStop(1, pal.dpadBot);
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(kx, ky, capR, 0, Math.PI * 2);
    ctx.strokeStyle = isLightCap ? "rgba(20,16,38,0.38)" : "rgba(0,0,0,0.78)";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // 摇杆帽中央内凹防滑拇指碟（反向渐变营造真实内凹触感）
    var dishR = Math.round(capR * 0.68);
    ctx.save();
    ctx.beginPath();
    ctx.arc(kx, ky, dishR, 0, Math.PI * 2);
    var dishG = ctx.createLinearGradient(kx, ky - dishR, kx, ky + dishR);
    if (isLightCap) {
      dishG.addColorStop(0, pal.dpadBot);
      dishG.addColorStop(0.55, pal.dpadMid);
      dishG.addColorStop(1, "#ffffff");
    } else {
      dishG.addColorStop(0, "rgba(0,0,0,0.48)");
      dishG.addColorStop(0.55, pal.dpadMid);
      dishG.addColorStop(1, adjust(pal.dpadTop, 0.16));
    }
    ctx.fillStyle = dishG;
    ctx.fill();
    ctx.strokeStyle = isLightCap ? "rgba(110,100,150,0.28)" : "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
  }

  var SNES_FACE = {
    X: "#2b6ef2",
    Y: "#20b24a",
    A: "#e6352b",
    B: "#f2c318"
  };

  function paintDeltaActionBtn(ctx, hit, down, pal, skin) {
    var r = hit.w / 2;
    var cx = hit.x + r;
    var cy = hit.y + r + (down ? 2.5 : 0);
    var isFour = pal.fourColor;
    var baseColor = isFour ? (SNES_FACE[hit.label] || "#e6352b") : pal.abMid;

    // 独立圆形深槽底座（超任四键收紧至 1.6px 精致黑圈，让双斜白药丸两端清晰露头）
    ctx.beginPath();
    ctx.arc(cx, hit.y + r, r + (isFour ? 1.6 : 2.6), 0, Math.PI * 2);
    ctx.fillStyle = isFour ? "rgba(0,0,0,0.78)" : "rgba(0,0,0,0.44)";
    ctx.fill();
    if (!isFour) {
      ctx.strokeStyle = pal.light ? "rgba(255,255,255,0.42)" : "rgba(255,255,255,0.14)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 3D 凸面主按键
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0," + (down ? 0.22 : 0.50) + ")";
    ctx.shadowBlur = down ? 2 : 8;
    ctx.shadowOffsetY = down ? 1 : 3.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    var bg = ctx.createRadialGradient(cx - r * 0.28, cy - r * 0.34, 2, cx, cy, r);
    if (isFour) {
      bg.addColorStop(0, adjust(baseColor, down ? 0.08 : 0.36));
      bg.addColorStop(0.55, baseColor);
      bg.addColorStop(1, adjust(baseColor, -0.32));
    } else {
      bg.addColorStop(0, down ? pal.abMid : (lum(pal.abTop) > 0.6 ? "#ffffff" : adjust(pal.abTop, 0.22)));
      bg.addColorStop(0.46, pal.abTop);
      bg.addColorStop(0.82, pal.abMid);
      bg.addColorStop(1, pal.abBot);
    }
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = (!isFour && lum(pal.abTop) > 0.6) ? "rgba(20,16,38,0.36)" : "rgba(0,0,0,0.72)";
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // 蚀刻立体字母铭文
    var fontSize = Math.max(16, Math.round(r * (isFour ? 0.80 : 0.90)));
    ctx.font = "700 " + fontSize + "px " + FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (isFour) {
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fillText(hit.label, cx, cy + 1.8);
      ctx.fillStyle = "rgba(0,0,0,0.42)";
      ctx.fillText(hit.label, cx, cy + 0.8);
    } else {
      if (lum(pal.abTop) < 0.35) {
        ctx.fillStyle = "rgba(255,255,255,0.13)";
        ctx.fillText(hit.label, cx, cy + 1.8);
      }
      ctx.fillStyle = pal.abInk;
      ctx.fillText(hit.label, cx, cy + 0.8);
    }
  }

  function paintFullscreenOverlay(ctx, model, pressed, stickDraw) {
    var box = model.box;
    if (!box || !box.dest) return;
    var w = box.dest.w, h = box.dest.h;
    ctx.clearRect(0, 0, w, h);
    if (model.hidden) return;
    var hits = box.hits || [];
    var M = window.HANDHELD_MODEL;

    for (var i = 0; i < hits.length; i++) {
      var hit = hits[i];
      if (hit.kind === "dpad") {
        var cx = hit.x + hit.w / 2;
        var cy = hit.y + hit.h / 2;
        var arm = hit.w * 0.46;
        var thick = hit.w * 0.30;
        var r = 7;
        var anyDir = !!(pressed.up || pressed.down || pressed.left || pressed.right);
        ctx.save();
        // 轻薄透明十字轮廓
        ctx.beginPath();
        ctx.moveTo(cx - thick / 2 + r, cy - arm);
        ctx.lineTo(cx + thick / 2 - r, cy - arm);
        ctx.quadraticCurveTo(cx + thick / 2, cy - arm, cx + thick / 2, cy - arm + r);
        ctx.lineTo(cx + thick / 2, cy - thick / 2);
        ctx.lineTo(cx + arm - r, cy - thick / 2);
        ctx.quadraticCurveTo(cx + arm, cy - thick / 2, cx + arm, cy - thick / 2 + r);
        ctx.lineTo(cx + arm, cy + thick / 2 - r);
        ctx.quadraticCurveTo(cx + arm, cy + thick / 2, cx + arm - r, cy + thick / 2);
        ctx.lineTo(cx + thick / 2, cy + thick / 2);
        ctx.lineTo(cx + thick / 2, cy + arm - r);
        ctx.quadraticCurveTo(cx + thick / 2, cy + arm, cx + thick / 2 - r, cy + arm);
        ctx.lineTo(cx - thick / 2 + r, cy + arm);
        ctx.quadraticCurveTo(cx - thick / 2, cy + arm, cx - thick / 2, cy + arm - r);
        ctx.lineTo(cx - thick / 2, cy + thick / 2);
        ctx.lineTo(cx - arm + r, cy + thick / 2);
        ctx.quadraticCurveTo(cx - arm, cy + thick / 2, cx - arm, cy + thick / 2 - r);
        ctx.lineTo(cx - arm, cy - thick / 2 + r);
        ctx.quadraticCurveTo(cx - arm, cy - thick / 2, cx - arm + r, cy - thick / 2);
        ctx.lineTo(cx - thick / 2, cy - thick / 2);
        ctx.lineTo(cx - thick / 2, cy - arm + r);
        ctx.quadraticCurveTo(cx - thick / 2, cy - arm, cx - thick / 2 + r, cy - arm);
        ctx.closePath();
        ctx.fillStyle = anyDir ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.12)";
        ctx.fill();
        ctx.strokeStyle = anyDir ? "rgba(255,255,255,0.58)" : "rgba(255,255,255,0.34)";
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // 四个方向三角图标（未按柔和半透明，按下对应方向高亮，清晰辨识方向键）
        var arrowDist = arm * 0.68;
        var aLen = Math.max(6, Math.round(thick * 0.25));
        var aHalf = Math.max(5, Math.round(thick * 0.21));
        var dirs = [
          { k: "up", tx: cx, ty: cy - arrowDist - aLen * 0.55, b1x: cx - aHalf, b1y: cy - arrowDist + aLen * 0.45, b2x: cx + aHalf, b2y: cy - arrowDist + aLen * 0.45 },
          { k: "down", tx: cx, ty: cy + arrowDist + aLen * 0.55, b1x: cx - aHalf, b1y: cy + arrowDist - aLen * 0.45, b2x: cx + aHalf, b2y: cy + arrowDist - aLen * 0.45 },
          { k: "left", tx: cx - arrowDist - aLen * 0.55, ty: cy, b1x: cx - arrowDist + aLen * 0.45, b1y: cy - aHalf, b2x: cx - arrowDist + aLen * 0.45, b2y: cy + aHalf },
          { k: "right", tx: cx + arrowDist + aLen * 0.55, ty: cy, b1x: cx + arrowDist - aLen * 0.45, b1y: cy - aHalf, b2x: cx + arrowDist - aLen * 0.45, b2y: cy + aHalf }
        ];
        for (var di = 0; di < dirs.length; di++) {
          var d = dirs[di];
          var isDirDown = !!pressed[d.k];
          ctx.beginPath();
          ctx.moveTo(d.tx, d.ty);
          ctx.lineTo(d.b1x, d.b1y);
          ctx.lineTo(d.b2x, d.b2y);
          ctx.closePath();
          ctx.fillStyle = isDirDown ? "rgba(255,255,255,0.96)" : "rgba(255,255,255,0.42)";
          ctx.fill();
        }
        // 中心极淡定位小圆点
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(4, thick * 0.14), 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,0.16)";
        ctx.fill();
        ctx.restore();
      } else if (hit.kind === "stick") {
        var sv = (stickDraw && stickDraw.vec) ? stickDraw.vec : null;
        var active = !!(sv && sv.down);
        ctx.save();
        // 透明底盘
        ctx.beginPath();
        ctx.arc(hit.x, hit.y, hit.r, 0, Math.PI * 2);
        ctx.fillStyle = active ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.08)";
        ctx.fill();
        ctx.strokeStyle = active ? "rgba(255,255,255,0.52)" : "rgba(255,255,255,0.30)";
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // 底盘外缘四向小方向三角（推动对应方向时亮白指示）
        var sDist = hit.r * 0.78;
        var sLen = Math.max(5, Math.round(hit.r * 0.11));
        var sHalf = Math.max(4, Math.round(hit.r * 0.095));
        var sDirs = [
          { k: "up", tx: hit.x, ty: hit.y - sDist - sLen * 0.5, b1x: hit.x - sHalf, b1y: hit.y - sDist + sLen * 0.45, b2x: hit.x + sHalf, b2y: hit.y - sDist + sLen * 0.45 },
          { k: "down", tx: hit.x, ty: hit.y + sDist + sLen * 0.5, b1x: hit.x - sHalf, b1y: hit.y + sDist - sLen * 0.45, b2x: hit.x + sHalf, b2y: hit.y + sDist - sLen * 0.45 },
          { k: "left", tx: hit.x - sDist - sLen * 0.5, ty: hit.y, b1x: hit.x - sDist + sLen * 0.45, b1y: hit.y - sHalf, b2x: hit.x - sDist + sLen * 0.45, b2y: hit.y + sHalf },
          { k: "right", tx: hit.x + sDist + sLen * 0.5, ty: hit.y, b1x: hit.x + sDist - sLen * 0.45, b1y: hit.y - sHalf, b2x: hit.x + sDist - sLen * 0.45, b2y: hit.y + sHalf }
        ];
        for (var si = 0; si < sDirs.length; si++) {
          var sd = sDirs[si];
          ctx.beginPath();
          ctx.moveTo(sd.tx, sd.ty);
          ctx.lineTo(sd.b1x, sd.b1y);
          ctx.lineTo(sd.b2x, sd.b2y);
          ctx.closePath();
          ctx.fillStyle = pressed[sd.k] ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.34)";
          ctx.fill();
        }

        // 中央摇杆圆球：严格读取 stickDraw.vec.x/y，按下拖动时实时位移并高亮，绝不消失
        var ox = (sv && typeof sv.x === "number" && !isNaN(sv.x)) ? sv.x : 0;
        var oy = (sv && typeof sv.y === "number" && !isNaN(sv.y)) ? sv.y : 0;
        var kx = hit.x + ox;
        var ky = hit.y + oy;
        ctx.beginPath();
        ctx.arc(kx, ky, hit.r * 0.40, 0, Math.PI * 2);
        ctx.fillStyle = active ? "rgba(255,255,255,0.48)" : "rgba(255,255,255,0.24)";
        ctx.fill();
        ctx.strokeStyle = active ? "rgba(255,255,255,0.88)" : "rgba(255,255,255,0.48)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      } else if (hit.shoulder) {
        var downS = !!pressed[hit.id];
        ctx.save();
        M.roundRectPath(ctx, hit.x, hit.y, hit.w, hit.h, 12);
        ctx.fillStyle = downS ? "rgba(255,255,255,0.38)" : "rgba(255,255,255,0.12)";
        ctx.fill();
        ctx.strokeStyle = downS ? "rgba(255,255,255,0.78)" : "rgba(255,255,255,0.34)";
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.font = "700 12px " + FONT;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = downS ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.58)";
        ctx.fillText(hit.label || "", hit.x + hit.w / 2, hit.y + hit.h / 2 + 0.5);
        ctx.restore();
      } else if (hit.smallPill) {
        var downP = !!pressed[hit.id];
        ctx.save();
        M.roundRectPath(ctx, hit.x, hit.y, hit.w, hit.h, hit.h / 2);
        ctx.fillStyle = downP ? "rgba(255,255,255,0.38)" : "rgba(255,255,255,0.12)";
        ctx.fill();
        ctx.strokeStyle = downP ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.32)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.font = "700 9.5px " + FONT;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = downP ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.56)";
        ctx.fillText(hit.label || "", hit.x + hit.w / 2, hit.y + hit.h / 2 + 0.5);
        ctx.restore();
      } else if (hit.round) {
        var downR = !!pressed[hit.id];
        var rcx = hit.x + hit.w / 2;
        var rcy = hit.y + hit.h / 2;
        var rr = hit.w / 2;
        ctx.save();
        ctx.beginPath();
        ctx.arc(rcx, rcy, rr, 0, Math.PI * 2);
        ctx.fillStyle = downR ? "rgba(255,255,255,0.40)" : "rgba(255,255,255,0.14)";
        ctx.fill();
        ctx.strokeStyle = downR ? "rgba(255,255,255,0.84)" : "rgba(255,255,255,0.38)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.font = "700 " + Math.max(14, Math.round(rr * 0.78)) + "px " + FONT;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = downR ? "rgba(255,255,255,0.98)" : "rgba(255,255,255,0.62)";
        ctx.fillText(hit.label || "", rcx, rcy + 0.5);
        ctx.restore();
      }
    }
  }

  window.HANDHELD_PAINT = {
    paint: paint,
    paintLandscapeDeck: paintLandscapeDeck,
    paintFullscreenOverlay: paintFullscreenOverlay,
    DECK_THEMES: DECK_THEMES,
    getDeckPalette: getDeckPalette
  };
})();
