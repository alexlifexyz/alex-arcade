// 超级玛丽世界巡游3D - 程序化高质感 CanvasTexture 贴图工厂
(function (global) {
  "use strict";

  function makeCanvasTex(THREE, w, h, drawFn, repeat) {
    var cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    var g = cv.getContext("2d");
    drawFn(g, w, h);
    var tex = new THREE.CanvasTexture(cv);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    if (repeat) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    }
    return tex;
  }

  function makeSkyTex(THREE, topCol, botCol, id) {
    return makeCanvasTex(THREE, 8, 128, function (g, w, h) {
      var grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, topCol);
      grad.addColorStop(0.72, botCol);
      grad.addColorStop(1, id === "us" ? "#f4889c" : botCol);
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    }, false);
  }

  function makeGroundTopTex(THREE, c) {
    return makeCanvasTex(THREE, 64, 64, function (g) {
      g.fillStyle = c.groundTop;
      g.fillRect(0, 0, 64, 64);

      if (c.id === "cn") {
        // 中国朱红宫殿琉璃地砖 + 金边
        g.strokeStyle = c.groundLine;
        g.lineWidth = 3;
        g.strokeRect(3, 3, 58, 58);
        g.strokeStyle = "rgba(80,16,8,0.4)";
        g.lineWidth = 2;
        g.strokeRect(12, 12, 40, 40);
      } else if (c.id === "jp") {
        // 日本翠绿草坪 + 樱花瓣点缀
        g.fillStyle = "rgba(255,255,255,0.12)";
        for (var j = 0; j < 64; j += 16) g.fillRect(0, j, 64, 3);
        g.fillStyle = "#ffc0dc";
        g.fillRect(10, 14, 6, 4);
        g.fillRect(42, 28, 7, 4);
        g.fillRect(22, 48, 6, 4);
        g.fillStyle = "#ff88b8";
        g.fillRect(48, 10, 5, 4);
      } else if (c.id === "eg") {
        // 埃及金沙波纹
        g.fillStyle = "rgba(255,240,180,0.35)";
        for (var e = 6; e < 64; e += 14) {
          g.fillRect(0, e, 64, 4);
          g.fillStyle = "rgba(150,90,20,0.22)";
          g.fillRect(0, e + 4, 64, 2);
          g.fillStyle = "rgba(255,240,180,0.35)";
        }
      } else if (c.id === "fr") {
        // 巴黎六角石板路
        g.strokeStyle = "rgba(220,234,250,0.45)";
        g.lineWidth = 2;
        g.strokeRect(2, 2, 28, 28);
        g.strokeRect(34, 2, 28, 28);
        g.strokeRect(18, 34, 28, 28);
      } else if (c.id === "ru") {
        // 俄罗斯厚雪冰纹
        g.fillStyle = "#ffffff";
        g.fillRect(0, 0, 64, 64);
        g.fillStyle = "#cde4fc";
        g.fillRect(6, 10, 22, 5);
        g.fillRect(36, 32, 22, 6);
        g.fillRect(14, 50, 28, 4);
      } else if (c.id === "mx") {
        // 墨西哥彩陶菱纹砖
        g.strokeStyle = c.groundLine;
        g.lineWidth = 3;
        g.strokeRect(4, 4, 56, 56);
        g.fillStyle = "#2ca848";
        g.fillRect(24, 24, 16, 16);
        g.fillStyle = "#ffe048";
        g.fillRect(28, 28, 8, 8);
      } else if (c.id === "in") {
        // 印度砂岩花纹
        g.strokeStyle = "#ffd874";
        g.lineWidth = 2;
        g.strokeRect(5, 5, 54, 54);
        g.strokeRect(16, 16, 32, 32);
        g.fillStyle = "rgba(255,236,160,0.4)";
        g.fillRect(28, 28, 8, 8);
      } else {
        // 美国翠绿街区草砖
        g.fillStyle = "rgba(255,255,255,0.16)";
        g.fillRect(0, 0, 32, 32);
        g.fillRect(32, 32, 32, 32);
        g.strokeStyle = "rgba(20,60,24,0.28)";
        g.lineWidth = 2;
        g.strokeRect(1, 1, 62, 62);
      }
      // 通用顶面高光边
      g.fillStyle = "rgba(255,255,255,0.2)";
      g.fillRect(0, 0, 64, 4);
    }, false);
  }

  function makePortalFlagTex(THREE, c) {
    return makeCanvasTex(THREE, 128, 48, function (g, w, h) {
      var fc = c.flagColors || [c.bannerBg, "#ffffff", "#ffe060"];
      g.fillStyle = fc[0]; g.fillRect(0, 0, w, 16);
      g.fillStyle = fc[1]; g.fillRect(0, 16, w, 16);
      g.fillStyle = fc[2]; g.fillRect(0, 32, w, 16);
      g.fillStyle = "rgba(12, 14, 26, 0.74)";
      g.fillRect(8, 7, w - 16, h - 14);
      g.strokeStyle = "#ffe060";
      g.lineWidth = 3;
      g.strokeRect(2, 2, w - 4, h - 4);
      g.fillStyle = "#ffffff";
      g.font = "bold 20px PingFang SC, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(c.zh + " " + c.code, w / 2, h / 2 + 1);
    }, false);
  }

  function makeAbyssTex(THREE, style) {
    return makeCanvasTex(THREE, 64, 64, function (g) {
      if (style === "lava") {
        g.fillStyle = "#7a1408";
        g.fillRect(0, 0, 64, 64);
        g.fillStyle = "#e83c10";
        g.fillRect(0, 8, 64, 12);
        g.fillRect(0, 38, 64, 14);
        g.fillStyle = "#ffbc30";
        g.fillRect(6, 12, 22, 4);
        g.fillRect(34, 42, 24, 5);
      } else if (style === "ice") {
        g.fillStyle = "#123864";
        g.fillRect(0, 0, 64, 64);
        g.fillStyle = "#3ca8e8";
        g.fillRect(0, 10, 64, 10);
        g.fillRect(0, 40, 64, 10);
        g.fillStyle = "#c8f4ff";
        g.fillRect(8, 13, 24, 3);
        g.fillRect(30, 43, 22, 3);
      } else {
        g.fillStyle = "#0e2c5c";
        g.fillRect(0, 0, 64, 64);
        g.fillStyle = "#1c68b8";
        g.fillRect(0, 8, 64, 12);
        g.fillRect(0, 38, 64, 12);
        g.fillStyle = "#88dcff";
        g.fillRect(10, 12, 20, 3);
        g.fillRect(36, 42, 22, 3);
      }
    }, true);
  }

  function createAll(THREE, Countries) {
    var qBlock = makeCanvasTex(THREE, 64, 64, function (g) {
      var grad = g.createLinearGradient(0, 0, 0, 64);
      grad.addColorStop(0, "#ffd448");
      grad.addColorStop(1, "#e09414");
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      g.strokeStyle = "#5c3008";
      g.lineWidth = 4;
      g.strokeRect(2, 2, 60, 60);
      g.fillStyle = "#fff8d0";
      g.fillRect(8, 8, 6, 6); g.fillRect(50, 8, 6, 6);
      g.fillRect(8, 50, 6, 6); g.fillRect(50, 50, 6, 6);
      g.fillStyle = "#482004";
      g.font = "bold 40px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("?", 34, 35);
      g.fillStyle = "#ffffff";
      g.fillText("?", 32, 33);
    }, false);

    var brick = makeCanvasTex(THREE, 64, 64, function (g) {
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = "rgba(0,0,0,0.36)";
      g.fillRect(0, 30, 64, 4);
      g.fillRect(0, 60, 64, 4);
      g.fillRect(30, 0, 4, 30);
      g.fillRect(14, 34, 4, 26);
      g.fillRect(46, 34, 4, 26);
      g.fillStyle = "rgba(255,255,255,0.3)";
      g.fillRect(2, 2, 26, 4);
      g.fillRect(36, 2, 26, 4);
      g.fillRect(18, 36, 26, 4);
    }, false);

    var stone = makeCanvasTex(THREE, 64, 64, function (g) {
      g.fillStyle = "#d8d0c4";
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = "rgba(255,255,255,0.45)";
      g.fillRect(0, 0, 64, 6);
      g.fillRect(0, 0, 6, 64);
      g.fillStyle = "rgba(0,0,0,0.35)";
      g.fillRect(0, 58, 64, 6);
      g.fillRect(58, 0, 6, 64);
      g.strokeStyle = "rgba(0,0,0,0.22)";
      g.lineWidth = 2;
      g.strokeRect(10, 10, 44, 44);
    }, false);

    var curb = makeCanvasTex(THREE, 64, 64, function (g) {
      g.fillStyle = "#ffd420";
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = "#1c1c20";
      for (var i = -64; i < 128; i += 24) {
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i + 12, 0);
        g.lineTo(i - 20, 64);
        g.lineTo(i - 32, 64);
        g.closePath();
        g.fill();
      }
    }, false);

    var skyscraper = makeCanvasTex(THREE, 64, 128, function (g) {
      g.fillStyle = "#222c56";
      g.fillRect(0, 0, 64, 128);
      for (var y = 10; y < 118; y += 14) {
        for (var x = 8; x < 56; x += 12) {
          g.fillStyle = ((x + y) % 7 === 0) ? "#68e0ff" : (((x + y) % 5 === 0) ? "#3b4878" : "#ffe070");
          g.fillRect(x, y, 7, 8);
        }
      }
    }, false);

    var skies = Countries.list.map(function (c) {
      return makeSkyTex(THREE, c.skyTop, c.skyBot, c.id);
    });
    var groundTops = Countries.list.map(function (c) {
      return makeGroundTopTex(THREE, c);
    });
    var portalFlags = Countries.list.map(function (c) {
      return makePortalFlagTex(THREE, c);
    });

    return {
      qBlock: qBlock,
      brick: brick,
      stone: stone,
      curb: curb,
      skyscraper: skyscraper,
      skies: skies,
      groundTops: groundTops,
      portalFlags: portalFlags,
      abyssLava: makeAbyssTex(THREE, "lava"),
      abyssSea: makeAbyssTex(THREE, "sea"),
      abyssIce: makeAbyssTex(THREE, "ice")
    };
  }

  global.MWT3D_TEXTURES = {
    createAll: createAll
  };
})(typeof window !== "undefined" ? window : global);
