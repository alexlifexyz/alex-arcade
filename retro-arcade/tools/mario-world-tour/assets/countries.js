// 超级玛丽世界巡游 - 8 大国家视觉主题、4 层视差像素地标与国旗配色
(function (global) {
  "use strict";

  var COUNTRIES = [
    {
      id: "cn",
      code: "CHN",
      zh: "中国",
      en: "CHINA",
      musicLabel: "古筝五声 · 堂鼓",
      flagColors: ["#de2910", "#ffde00", "#b81808"],
      abyssStyle: "lava",
      skyTop: "#1f4ea8",
      skyBot: "#94d8ff",
      hillFar: "#387868",
      hillNear: "#225848",
      groundTop: "#d84030",
      groundBody: "#8e261c",
      groundLine: "#f8c048",
      brickFill: "#b83424",
      brickLine: "#54140c",
      qFill: "#f4b828",
      qGlow: "#fff090",
      pipeMain: "#2ca058",
      pipeHi: "#7ee898",
      pipeDark: "#145c30",
      hatMain: "#d82020",
      hatTrim: "#ffd040",
      suitMain: "#2050c0",
      enemyColor: "#282832",
      enemyAccent: "#f4f4f4",
      enemyKind: "panda",
      particle: "lantern",
      bannerBg: "#a81818",
      bannerFg: "#ffe060"
    },
    {
      id: "jp",
      code: "JPN",
      zh: "日本",
      en: "JAPAN",
      musicLabel: "三味线 · 太鼓",
      flagColors: ["#ffffff", "#d8202c", "#f4a4b8"],
      abyssStyle: "sea",
      skyTop: "#3662c4",
      skyBot: "#fbd0de",
      hillFar: "#5870a8",
      hillNear: "#3c5478",
      groundTop: "#449858",
      groundBody: "#705038",
      groundLine: "#98e080",
      brickFill: "#c87848",
      brickLine: "#643418",
      qFill: "#f8a830",
      qGlow: "#fff4b0",
      pipeMain: "#d83830",
      pipeHi: "#ff8870",
      pipeDark: "#7a1614",
      hatMain: "#f8f8f8",
      hatTrim: "#e02028",
      suitMain: "#284898",
      enemyColor: "#785038",
      enemyAccent: "#f0d090",
      enemyKind: "ronin",
      particle: "sakura",
      bannerBg: "#c42430",
      bannerFg: "#ffffff"
    },
    {
      id: "eg",
      code: "EGY",
      zh: "埃及",
      en: "EGYPT",
      musicLabel: "乌德琴 · 阿拉伯鼓",
      flagColors: ["#ce1126", "#f8f4e8", "#c89420"],
      abyssStyle: "lava",
      skyTop: "#c4501c",
      skyBot: "#fde084",
      hillFar: "#d89c44",
      hillNear: "#b47424",
      groundTop: "#e8b44c",
      groundBody: "#a86c28",
      groundLine: "#ffec9c",
      brickFill: "#d4983c",
      brickLine: "#704814",
      qFill: "#40c8d8",
      qGlow: "#b8f8ff",
      pipeMain: "#c89430",
      pipeHi: "#fae088",
      pipeDark: "#6c4810",
      hatMain: "#2068c8",
      hatTrim: "#f8d030",
      suitMain: "#f0d8a0",
      enemyColor: "#e8e0c8",
      enemyAccent: "#504838",
      enemyKind: "mummy",
      particle: "sand",
      bannerBg: "#b06814",
      bannerFg: "#fff098"
    },
    {
      id: "fr",
      code: "FRA",
      zh: "法国",
      en: "FRANCE",
      musicLabel: "法式手风琴 · 巴黎",
      flagColors: ["#0055a4", "#ffffff", "#ef4135"],
      abyssStyle: "sea",
      skyTop: "#3858a8",
      skyBot: "#e0b4dc",
      hillFar: "#646c98",
      hillNear: "#465078",
      groundTop: "#647898",
      groundBody: "#3c4458",
      groundLine: "#bcd0ea",
      brickFill: "#a88874",
      brickLine: "#503c32",
      qFill: "#f0c850",
      qGlow: "#fff4b8",
      pipeMain: "#386898",
      pipeHi: "#80b8e8",
      pipeDark: "#1c3450",
      hatMain: "#c82438",
      hatTrim: "#284090",
      suitMain: "#283868",
      enemyColor: "#d8a050",
      enemyAccent: "#fff0c8",
      enemyKind: "baguette",
      particle: "sparkle",
      bannerBg: "#24448c",
      bannerFg: "#ffffff"
    },
    {
      id: "ru",
      code: "RUS",
      zh: "俄罗斯",
      en: "RUSSIA",
      musicLabel: "巴拉莱卡 · 巴扬",
      flagColors: ["#ffffff", "#0039a6", "#d52b1e"],
      abyssStyle: "ice",
      skyTop: "#182c5c",
      skyBot: "#84b4e0",
      hillFar: "#607ca0",
      hillNear: "#425c84",
      groundTop: "#eef6ff",
      groundBody: "#587098",
      groundLine: "#a4d0f8",
      brickFill: "#984448",
      brickLine: "#4c1c20",
      qFill: "#f4c038",
      qGlow: "#fff0a0",
      pipeMain: "#3080a0",
      pipeHi: "#84d8f0",
      pipeDark: "#144058",
      hatMain: "#786860",
      hatTrim: "#d83030",
      suitMain: "#284070",
      enemyColor: "#d83434",
      enemyAccent: "#f8d460",
      enemyKind: "matryoshka",
      particle: "snow",
      bannerBg: "#203c80",
      bannerFg: "#ffe870"
    },
    {
      id: "mx",
      code: "MEX",
      zh: "墨西哥",
      en: "MEXICO",
      musicLabel: "玛利亚奇小号",
      flagColors: ["#006847", "#ffffff", "#ce1126"],
      abyssStyle: "lava",
      skyTop: "#2074a8",
      skyBot: "#f8cc64",
      hillFar: "#c06840",
      hillNear: "#924424",
      groundTop: "#d87038",
      groundBody: "#8c3c18",
      groundLine: "#f8c850",
      brickFill: "#c85828",
      brickLine: "#64240c",
      qFill: "#44d868",
      qGlow: "#b8ffd0",
      pipeMain: "#309840",
      pipeHi: "#84e870",
      pipeDark: "#145020",
      hatMain: "#e0b048",
      hatTrim: "#e03038",
      suitMain: "#207840",
      enemyColor: "#d82828",
      enemyAccent: "#40b040",
      enemyKind: "chili",
      particle: "confetti",
      bannerBg: "#187438",
      bannerFg: "#ffe868"
    },
    {
      id: "in",
      code: "IND",
      zh: "印度",
      en: "INDIA",
      musicLabel: "西塔琴 · 塔布拉",
      flagColors: ["#ff9933", "#ffffff", "#138808"],
      abyssStyle: "sea",
      skyTop: "#6c3ca4",
      skyBot: "#f8ac6c",
      hillFar: "#905888",
      hillNear: "#683864",
      groundTop: "#e08434",
      groundBody: "#90441c",
      groundLine: "#ffd874",
      brickFill: "#c87858",
      brickLine: "#683020",
      qFill: "#f8c828",
      qGlow: "#fff4a8",
      pipeMain: "#189494",
      pipeHi: "#64e8d8",
      pipeDark: "#0c484c",
      hatMain: "#f49020",
      hatTrim: "#30d0c0",
      suitMain: "#8c2898",
      enemyColor: "#48a048",
      enemyAccent: "#f4d040",
      enemyKind: "cobra",
      particle: "lotus",
      bannerBg: "#c85c14",
      bannerFg: "#fff4b0"
    },
    {
      id: "us",
      code: "USA",
      zh: "美国",
      en: "USA",
      musicLabel: "爵士铜管 · 摇摆",
      flagColors: ["#3c3b6e", "#ffffff", "#b22234"],
      abyssStyle: "sea",
      skyTop: "#182052",
      skyBot: "#dc567c",
      hillFar: "#384478",
      hillNear: "#222a54",
      groundTop: "#449c48",
      groundBody: "#8c4424",
      groundLine: "#80e870",
      brickFill: "#b84438",
      brickLine: "#501814",
      qFill: "#f8c028",
      qGlow: "#fff4a0",
      pipeMain: "#3088c8",
      pipeHi: "#7cd0ff",
      pipeDark: "#144470",
      hatMain: "#2448b8",
      hatTrim: "#f03040",
      suitMain: "#284098",
      enemyColor: "#5c4880",
      enemyAccent: "#f8d830",
      enemyKind: "cool",
      particle: "neon",
      bannerBg: "#1c3c88",
      bannerFg: "#ffffff"
    }
  ];

  // 绘制立体像素云朵
  function drawPixelCloud(ctx, x, y, tint) {
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.fillRect(x + 8, y, 16, 4);
    ctx.fillRect(x + 4, y + 4, 24, 5);
    ctx.fillRect(x, y + 8, 32, 4);
    ctx.fillStyle = tint || "rgba(180,210,245,0.55)";
    ctx.fillRect(x + 2, y + 10, 28, 2);
  }

  // 绘制远景 4 层视差像素地标（输入 256x240 上下文）
  function drawCountryBackdrop(ctx, country, camX, frameCount, skyH) {
    var grad = ctx.createLinearGradient(0, 0, 0, skyH);
    grad.addColorStop(0, country.skyTop);
    grad.addColorStop(1, country.skyBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, skyH);

    // 1. 天空特色天体与极光/星点
    if (country.id === "ru") {
      // 俄罗斯北极光丝带
      for (var au = 0; au < 5; au++) {
        var ax = (au * 56 + Math.floor(Math.sin(frameCount * 0.02 + au) * 14)) % 256;
        ctx.fillStyle = au % 2 === 0 ? "rgba(80, 240, 180, 0.18)" : "rgba(120, 200, 255, 0.16)";
        ctx.fillRect(ax, 24 + (au % 2) * 8, 44, 10);
        ctx.fillRect(ax + 10, 34 + (au % 2) * 6, 30, 8);
      }
    } else if (country.id === "us") {
      // 美国黄昏霓虹夜空星点
      for (var st = 0; st < 12; st++) {
        var sx = (st * 23 + 11) % 248;
        var sy = 26 + ((st * 17) % 52);
        ctx.fillStyle = ((frameCount + st * 9) % 40 < 20) ? "#fff4b8" : "rgba(255,255,255,0.4)";
        ctx.fillRect(sx, sy, 2, 2);
      }
    }

    // 太阳 / 月亮（带三层晕圈）
    var sunX = country.id === "eg" ? 196 : 208;
    var sunY = country.id === "eg" ? 30 : 28;
    var sunR = country.id === "eg" ? 24 : 16;
    ctx.fillStyle = "rgba(255,255,220,0.14)";
    ctx.fillRect(sunX - 6, sunY - 6, sunR + 12, sunR + 12);
    ctx.fillStyle = "rgba(255,255,220,0.28)";
    ctx.fillRect(sunX - 3, sunY - 3, sunR + 6, sunR + 6);
    ctx.fillStyle = country.id === "eg" ? "#ffdc70" : (country.id === "us" ? "#ffd088" : "#fff8d0");
    ctx.fillRect(sunX, sunY, sunR, sunR);

    // 2. 远景像素云朵
    var cloudScroll = Math.floor(camX * 0.14 + frameCount * 0.06);
    for (var ci = 0; ci < 4; ci++) {
      var cx = ((ci * 92 - cloudScroll) % 344 + 344) % 344 - 44;
      var cy = 32 + (ci % 2) * 18 + (ci === 2 ? 6 : 0);
      drawPixelCloud(ctx, cx, cy, country.id === "eg" ? "rgba(240,180,100,0.45)" : "rgba(180,205,240,0.45)");
    }

    // 3. 远景地标建筑群
    var pFar = Math.floor(camX * 0.24);
    var baseY = skyH;
    var span = 160;
    var startIdx = Math.floor(pFar / span) - 1;
    for (var k = startIdx; k <= startIdx + 3; k++) {
      var lx = k * span - pFar;
      drawLandmark(ctx, country, lx, baseY, frameCount);
    }

    // 4. 近景马里奥经典圆丘与各国植被剪影
    var pNear = Math.floor(camX * 0.42);
    var hs = 128;
    var s2 = Math.floor(pNear / hs) - 1;
    for (var j = s2; j <= s2 + 4; j++) {
      var hx = j * hs - pNear;
      drawNearFoliage(ctx, country, hx, baseY);
    }

    // 5. 国风氛围粒子
    drawParticles(ctx, country, frameCount, skyH);
  }

  function drawNearFoliage(ctx, c, hx, baseY) {
    // 经典阶梯圆山丘（带高光边与装饰斑点）
    ctx.fillStyle = c.hillNear;
    ctx.fillRect(hx + 6, baseY - 12, 52, 12);
    ctx.fillRect(hx + 12, baseY - 20, 40, 8);
    ctx.fillRect(hx + 20, baseY - 26, 24, 6);
    ctx.fillRect(hx + 76, baseY - 10, 38, 10);
    ctx.fillRect(hx + 84, baseY - 16, 22, 6);

    // 高光斑点
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.fillRect(hx + 18, baseY - 18, 4, 6);
    ctx.fillRect(hx + 34, baseY - 12, 4, 6);
    ctx.fillRect(hx + 90, baseY - 11, 3, 5);

    // 特色近景点缀
    if (c.id === "jp") {
      // 樱花灌木点缀
      ctx.fillStyle = "#ff9ec4";
      ctx.fillRect(hx + 58, baseY - 10, 14, 6);
      ctx.fillStyle = "#ffd4e8";
      ctx.fillRect(hx + 61, baseY - 13, 8, 4);
    } else if (c.id === "ru") {
      // 雪松顶白雪
      ctx.fillStyle = "#eef8ff";
      ctx.fillRect(hx + 20, baseY - 26, 24, 3);
      ctx.fillRect(hx + 84, baseY - 16, 22, 3);
    } else if (c.id === "cn") {
      // 红灯笼挂柱
      ctx.fillStyle = "#5c2018";
      ctx.fillRect(hx + 66, baseY - 18, 2, 18);
      ctx.fillStyle = "#f03024";
      ctx.fillRect(hx + 64, baseY - 16, 6, 5);
      ctx.fillStyle = "#ffe048";
      ctx.fillRect(hx + 66, baseY - 11, 2, 2);
    }
  }

  function drawLandmark(ctx, c, x, y, frameCount) {
    if (c.id === "cn") {
      // 万里长城（带砖纹、垛口、烽火台窗洞与三层飞檐宝塔+红灯笼）
      ctx.fillStyle = "#326458";
      ctx.fillRect(x, y - 24, 160, 24);
      ctx.fillStyle = "#488676";
      ctx.fillRect(x, y - 24, 160, 3);
      for (var m = 0; m < 160; m += 10) {
        ctx.fillStyle = "#3c7464";
        ctx.fillRect(x + m, y - 29, 6, 5);
      }
      // 烽火台
      ctx.fillStyle = "#2b564a";
      ctx.fillRect(x + 22, y - 50, 30, 26);
      ctx.fillStyle = "#488676";
      ctx.fillRect(x + 18, y - 54, 38, 4);
      ctx.fillStyle = "#162822";
      ctx.fillRect(x + 29, y - 42, 5, 7);
      ctx.fillRect(x + 40, y - 42, 5, 7);
      // 飞檐宝塔
      ctx.fillStyle = "#962420";
      ctx.fillRect(x + 102, y - 66, 26, 42);
      ctx.fillStyle = "#f4c848";
      ctx.fillRect(x + 111, y - 38, 8, 10);
      ctx.fillRect(x + 111, y - 52, 8, 6);
      // 三层翘檐
      var tiers = [
        { dy: 44, w: 40 },
        { dy: 58, w: 34 },
        { dy: 70, w: 24 }
      ];
      for (var t = 0; t < tiers.length; t++) {
        var tw = tiers[t].w;
        var tx = x + 115 - Math.floor(tw / 2);
        var ty = y - tiers[t].dy;
        ctx.fillStyle = "#e8a42c";
        ctx.fillRect(tx, ty, tw, 4);
        ctx.fillStyle = "#ffe070";
        ctx.fillRect(tx - 2, ty - 2, 4, 2);
        ctx.fillRect(tx + tw - 2, ty - 2, 4, 2);
      }
      ctx.fillStyle = "#ffe060";
      ctx.fillRect(x + 114, y - 80, 2, 10);
    } else if (c.id === "jp") {
      // 富士山分层雪顶 + 朱红双梁鸟居 + 樱树
      ctx.fillStyle = "#465e9a";
      ctx.beginPath();
      ctx.moveTo(x + 6, y);
      ctx.lineTo(x + 48, y - 72);
      ctx.lineTo(x + 74, y - 72);
      ctx.lineTo(x + 116, y);
      ctx.closePath();
      ctx.fill();
      // 右侧阳面高光
      ctx.fillStyle = "#5c76b4";
      ctx.beginPath();
      ctx.moveTo(x + 62, y - 72);
      ctx.lineTo(x + 74, y - 72);
      ctx.lineTo(x + 116, y);
      ctx.lineTo(x + 76, y);
      ctx.closePath();
      ctx.fill();
      // 雪顶
      ctx.fillStyle = "#f6faff";
      ctx.beginPath();
      ctx.moveTo(x + 35, y - 50);
      ctx.lineTo(x + 48, y - 72);
      ctx.lineTo(x + 74, y - 72);
      ctx.lineTo(x + 87, y - 50);
      ctx.lineTo(x + 73, y - 43);
      ctx.lineTo(x + 61, y - 49);
      ctx.lineTo(x + 49, y - 43);
      ctx.closePath();
      ctx.fill();
      // 朱红鸟居
      ctx.fillStyle = "#c82424";
      ctx.fillRect(x + 118, y - 46, 5, 46);
      ctx.fillRect(x + 143, y - 46, 5, 46);
      ctx.fillRect(x + 110, y - 48, 46, 5);
      ctx.fillStyle = "#201824";
      ctx.fillRect(x + 108, y - 51, 50, 3);
      ctx.fillStyle = "#e03430";
      ctx.fillRect(x + 115, y - 37, 36, 4);
      ctx.fillStyle = "#f8d450";
      ctx.fillRect(x + 131, y - 43, 4, 6);
    } else if (c.id === "eg") {
      // 埃及金字塔双面光影 + 狮身人面像 + 棕榈树
      ctx.fillStyle = "#b87828";
      ctx.beginPath();
      ctx.moveTo(x + 4, y);
      ctx.lineTo(x + 48, y - 68);
      ctx.lineTo(x + 92, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#eab04c";
      ctx.beginPath();
      ctx.moveTo(x + 48, y - 68);
      ctx.lineTo(x + 92, y);
      ctx.lineTo(x + 56, y);
      ctx.closePath();
      ctx.fill();
      // 小金字塔
      ctx.fillStyle = "#a46822";
      ctx.beginPath();
      ctx.moveTo(x + 84, y);
      ctx.lineTo(x + 116, y - 46);
      ctx.lineTo(x + 148, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#d8983c";
      ctx.beginPath();
      ctx.moveTo(x + 116, y - 46);
      ctx.lineTo(x + 148, y);
      ctx.lineTo(x + 122, y);
      ctx.closePath();
      ctx.fill();
      // 狮身人面像
      ctx.fillStyle = "#94581c";
      ctx.fillRect(x + 114, y - 16, 32, 16);
      ctx.fillRect(x + 132, y - 30, 12, 16);
      ctx.fillStyle = "#e0a848";
      ctx.fillRect(x + 134, y - 28, 8, 4);
    } else if (c.id === "fr") {
      // 埃菲尔铁塔（拱门+三层平台+塔尖闪灯） + 凯旋门
      ctx.fillStyle = "#445074";
      ctx.fillRect(x + 30, y - 16, 12, 16);
      ctx.fillRect(x + 66, y - 16, 12, 16);
      ctx.fillRect(x + 36, y - 32, 36, 16);
      ctx.fillStyle = c.skyBot;
      ctx.fillRect(x + 44, y - 18, 20, 18);
      ctx.fillStyle = "#54628c";
      ctx.fillRect(x + 42, y - 56, 24, 24);
      ctx.fillRect(x + 49, y - 84, 10, 28);
      ctx.fillRect(x + 53, y - 96, 2, 12);
      // 平台线与塔顶灯光
      ctx.fillStyle = "#ffd870";
      ctx.fillRect(x + 34, y - 34, 40, 2);
      ctx.fillRect(x + 40, y - 57, 28, 2);
      if (Math.floor((frameCount || 0) / 18) % 2 === 0) {
        ctx.fillStyle = "#fff8a0";
        ctx.fillRect(x + 52, y - 98, 4, 4);
      }
      // 凯旋门
      ctx.fillStyle = "#767c9c";
      ctx.fillRect(x + 104, y - 40, 42, 40);
      ctx.fillStyle = "#98a0be";
      ctx.fillRect(x + 102, y - 42, 46, 4);
      ctx.fillStyle = c.skyBot;
      ctx.fillRect(x + 117, y - 24, 16, 24);
    } else if (c.id === "ru") {
      // 圣瓦西里大教堂（彩色条纹洋葱顶 + 金十字架）
      ctx.fillStyle = "#744c6c";
      ctx.fillRect(x + 22, y - 36, 82, 36);
      ctx.fillStyle = "#eef4ff";
      ctx.fillRect(x + 22, y - 38, 82, 3);
      var domes = [
        { dx: 34, h: 56, col: "#e03838", stripe: "#ffd048" },
        { dx: 63, h: 74, col: "#f0c030", stripe: "#e04030" },
        { dx: 92, h: 58, col: "#30a860", stripe: "#ffffff" }
      ];
      for (var d = 0; d < domes.length; d++) {
        var dm = domes[d];
        ctx.fillStyle = "#eef4ff";
        ctx.fillRect(x + dm.dx - 7, y - dm.h + 14, 14, dm.h - 36);
        ctx.fillStyle = dm.col;
        ctx.fillRect(x + dm.dx - 10, y - dm.h + 4, 20, 12);
        ctx.fillRect(x + dm.dx - 6, y - dm.h, 12, 6);
        ctx.fillStyle = dm.stripe;
        ctx.fillRect(x + dm.dx - 4, y - dm.h + 4, 3, 12);
        ctx.fillRect(x + dm.dx + 2, y - dm.h + 4, 3, 12);
        ctx.fillStyle = "#ffe060";
        ctx.fillRect(x + dm.dx - 1, y - dm.h - 8, 2, 8);
        ctx.fillRect(x + dm.dx - 3, y - dm.h - 6, 6, 2);
      }
    } else if (c.id === "mx") {
      // 玛雅阶梯金字塔 + 顶神庙 + 开花仙人掌
      ctx.fillStyle = "#98502c";
      ctx.fillRect(x + 12, y - 15, 76, 15);
      ctx.fillRect(x + 22, y - 30, 56, 15);
      ctx.fillRect(x + 32, y - 45, 36, 15);
      ctx.fillRect(x + 40, y - 58, 20, 13);
      ctx.fillStyle = "#c87844";
      ctx.fillRect(x + 44, y - 58, 12, 58);
      ctx.fillStyle = "#2a140c";
      ctx.fillRect(x + 46, y - 54, 8, 9);
      // 仙人掌
      ctx.fillStyle = "#28843c";
      ctx.fillRect(x + 116, y - 46, 9, 46);
      ctx.fillRect(x + 106, y - 34, 10, 6);
      ctx.fillRect(x + 106, y - 44, 6, 12);
      ctx.fillRect(x + 125, y - 28, 10, 6);
      ctx.fillRect(x + 129, y - 38, 6, 12);
      ctx.fillStyle = "#ff6888";
      ctx.fillRect(x + 118, y - 49, 5, 3);
    } else if (c.id === "in") {
      // 泰姬陵白玉大穹顶 + 拱门 + 四角宣礼塔
      ctx.fillStyle = "#dfd6ec";
      ctx.fillRect(x + 42, y - 36, 66, 36);
      ctx.fillRect(x + 54, y - 56, 42, 22);
      ctx.fillRect(x + 62, y - 66, 26, 10);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x + 64, y - 62, 6, 16);
      ctx.fillStyle = "#f4c848";
      ctx.fillRect(x + 74, y - 76, 2, 10);
      ctx.fillStyle = "#5c3464";
      ctx.fillRect(x + 68, y - 24, 14, 24);
      ctx.fillRect(x + 50, y - 20, 8, 12);
      ctx.fillRect(x + 92, y - 20, 8, 12);
      // 宣礼塔
      ctx.fillStyle = "#d0c4e0";
      ctx.fillRect(x + 26, y - 54, 8, 54);
      ctx.fillRect(x + 116, y - 54, 8, 54);
      ctx.fillStyle = "#f4c848";
      ctx.fillRect(x + 29, y - 58, 2, 4);
      ctx.fillRect(x + 119, y - 58, 2, 4);
    } else {
      // 美国：纽约摩天大楼灯光 + 自由女神火炬
      ctx.fillStyle = "#263060";
      ctx.fillRect(x + 8, y - 64, 24, 64);
      ctx.fillRect(x + 38, y - 84, 28, 84);
      ctx.fillRect(x + 50, y - 96, 4, 12);
      ctx.fillRect(x + 72, y - 54, 22, 54);
      ctx.fillStyle = "#ffd860";
      for (var wy = y - 76; wy < y - 10; wy += 9) {
        ctx.fillRect(x + 43, wy, 4, 4);
        ctx.fillRect(x + 51, wy, 4, 4);
        ctx.fillRect(x + 59, wy, 4, 4);
        if (wy > y - 58) {
          ctx.fillRect(x + 13, wy, 4, 4);
          ctx.fillRect(x + 22, wy, 4, 4);
        }
      }
      // 自由女神像
      ctx.fillStyle = "#6e7488";
      ctx.fillRect(x + 114, y - 22, 22, 22);
      ctx.fillStyle = "#48a898";
      ctx.fillRect(x + 119, y - 56, 12, 34);
      ctx.fillRect(x + 117, y - 58, 16, 4);
      ctx.fillRect(x + 131, y - 68, 4, 18);
      ctx.fillStyle = "#ffe040";
      ctx.fillRect(x + 130, y - 74, 6, 6);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x + 132, y - 72, 2, 2);
    }
  }

  function drawParticles(ctx, c, frameCount, skyH) {
    var kind = c.particle;
    for (var i = 0; i < 12; i++) {
      var sway = Math.floor(Math.sin(frameCount * 0.04 + i * 1.7) * 6);
      var px = ((i * 27 + Math.floor(frameCount * (kind === "sand" ? 1.8 : 0.4)) + sway) % 256 + 256) % 256;
      var py = ((i * 21 + Math.floor(frameCount * (kind === "lantern" ? -0.35 : 0.6))) % (skyH - 10) + (skyH - 10)) % (skyH - 10);
      if (kind === "sakura") {
        ctx.fillStyle = i % 2 ? "#ffd4ec" : "#ff94c4";
        ctx.fillRect(px, py, 3, 2);
      } else if (kind === "snow") {
        ctx.fillStyle = i % 3 === 0 ? "#ffffff" : "#d8eeff";
        ctx.fillRect(px, py, i % 3 === 0 ? 3 : 2, 2);
      } else if (kind === "lantern") {
        ctx.fillStyle = "#ff3c28";
        ctx.fillRect(px, py, 4, 5);
        ctx.fillStyle = "#ffe050";
        ctx.fillRect(px + 1, py + 1, 2, 2);
      } else if (kind === "sand") {
        ctx.fillStyle = "rgba(255, 228, 160, 0.58)";
        ctx.fillRect(px, Math.min(skyH - 8, py + 36), 7, 1);
      } else if (kind === "confetti") {
        var cols = ["#ff4040", "#40e060", "#ffe040", "#40c0ff"];
        ctx.fillStyle = cols[i % 4];
        ctx.fillRect(px, py, 2, 3);
      } else if (kind === "lotus") {
        ctx.fillStyle = i % 2 ? "#ffb0d0" : "#ffe888";
        ctx.fillRect(px, py, 3, 2);
      } else {
        ctx.fillStyle = i % 2 ? "rgba(255, 248, 200, 0.72)" : "rgba(120, 220, 255, 0.65)";
        ctx.fillRect(px, py, 2, 2);
      }
    }
  }

  function drawCountryHat(ctx, c, mx, my, dir, isBig) {
    if (global.MWT_SPRITES && global.MWT_SPRITES.drawHat) {
      global.MWT_SPRITES.drawHat(ctx, c, mx, my, dir, isBig, 0, false);
    }
  }

  global.MWT_COUNTRIES = {
    list: COUNTRIES,
    get: function (idx) {
      var n = COUNTRIES.length;
      return COUNTRIES[((idx % n) + n) % n];
    },
    drawBackdrop: drawCountryBackdrop,
    drawHat: drawCountryHat
  };
})(typeof window !== "undefined" ? window : global);
