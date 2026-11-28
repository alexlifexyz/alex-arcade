// 超级玛丽世界巡游3D - 8 大国家主题色板、国旗配色与深渊风格配置
(function (global) {
  "use strict";

  var COUNTRIES = [
    {
      id: "cn", code: "CHN", zh: "中国", en: "CHINA", musicLabel: "古筝五声 · 堂鼓",
      flagColors: ["#de2910", "#ffde00", "#b81808"], abyssStyle: "lava",
      skyTop: "#1f4ea8", skyBot: "#94d8ff", hillFar: "#387868", hillNear: "#225848",
      groundTop: "#d84030", groundBody: "#8e261c", groundLine: "#f8c048",
      brickFill: "#b83424", brickLine: "#54140c", qFill: "#f4b828", qGlow: "#fff090",
      pipeMain: "#2ca058", pipeHi: "#7ee898", pipeDark: "#145c30",
      hatMain: "#d82020", hatTrim: "#ffd040", suitMain: "#2050c0",
      enemyColor: "#282832", enemyAccent: "#f4f4f4", enemyKind: "panda",
      particle: "lantern", bannerBg: "#a81818", bannerFg: "#ffe060"
    },
    {
      id: "jp", code: "JPN", zh: "日本", en: "JAPAN", musicLabel: "三味线 · 太鼓",
      flagColors: ["#ffffff", "#d8202c", "#f4a4b8"], abyssStyle: "sea",
      skyTop: "#3662c4", skyBot: "#fbd0de", hillFar: "#5870a8", hillNear: "#3c5478",
      groundTop: "#449858", groundBody: "#705038", groundLine: "#98e080",
      brickFill: "#c87848", brickLine: "#643418", qFill: "#f8a830", qGlow: "#fff4b0",
      pipeMain: "#d83830", pipeHi: "#ff8870", pipeDark: "#7a1614",
      hatMain: "#f8f8f8", hatTrim: "#e02028", suitMain: "#284898",
      enemyColor: "#785038", enemyAccent: "#f0d090", enemyKind: "ronin",
      particle: "sakura", bannerBg: "#c42430", bannerFg: "#ffffff"
    },
    {
      id: "eg", code: "EGY", zh: "埃及", en: "EGYPT", musicLabel: "乌德琴 · 阿拉伯鼓",
      flagColors: ["#ce1126", "#f8f4e8", "#c89420"], abyssStyle: "lava",
      skyTop: "#c4501c", skyBot: "#fde084", hillFar: "#d89c44", hillNear: "#b47424",
      groundTop: "#e8b44c", groundBody: "#a86c28", groundLine: "#ffec9c",
      brickFill: "#d4983c", brickLine: "#704814", qFill: "#40c8d8", qGlow: "#b8f8ff",
      pipeMain: "#c89430", pipeHi: "#fae088", pipeDark: "#6c4810",
      hatMain: "#2068c8", hatTrim: "#f8d030", suitMain: "#f0d8a0",
      enemyColor: "#e8e0c8", enemyAccent: "#504838", enemyKind: "mummy",
      particle: "sand", bannerBg: "#b06814", bannerFg: "#fff098"
    },
    {
      id: "fr", code: "FRA", zh: "法国", en: "FRANCE", musicLabel: "法式手风琴 · 巴黎",
      flagColors: ["#0055a4", "#ffffff", "#ef4135"], abyssStyle: "sea",
      skyTop: "#3858a8", skyBot: "#e0b4dc", hillFar: "#646c98", hillNear: "#465078",
      groundTop: "#647898", groundBody: "#3c4458", groundLine: "#bcd0ea",
      brickFill: "#a88874", brickLine: "#503c32", qFill: "#f0c850", qGlow: "#fff4b8",
      pipeMain: "#386898", pipeHi: "#80b8e8", pipeDark: "#1c3450",
      hatMain: "#c82438", hatTrim: "#284090", suitMain: "#283868",
      enemyColor: "#d8a050", enemyAccent: "#fff0c8", enemyKind: "baguette",
      particle: "sparkle", bannerBg: "#24448c", bannerFg: "#ffffff"
    },
    {
      id: "ru", code: "RUS", zh: "俄罗斯", en: "RUSSIA", musicLabel: "巴拉莱卡 · 巴扬",
      flagColors: ["#ffffff", "#0039a6", "#d52b1e"], abyssStyle: "ice",
      skyTop: "#182c5c", skyBot: "#84b4e0", hillFar: "#607ca0", hillNear: "#425c84",
      groundTop: "#eef6ff", groundBody: "#587098", groundLine: "#a4d0f8",
      brickFill: "#984448", brickLine: "#4c1c20", qFill: "#f4c038", qGlow: "#fff0a0",
      pipeMain: "#3080a0", pipeHi: "#84d8f0", pipeDark: "#144058",
      hatMain: "#786860", hatTrim: "#d83030", suitMain: "#284070",
      enemyColor: "#d83434", enemyAccent: "#f8d460", enemyKind: "matryoshka",
      particle: "snow", bannerBg: "#203c80", bannerFg: "#ffe870"
    },
    {
      id: "mx", code: "MEX", zh: "墨西哥", en: "MEXICO", musicLabel: "玛利亚奇小号",
      flagColors: ["#006847", "#ffffff", "#ce1126"], abyssStyle: "lava",
      skyTop: "#2074a8", skyBot: "#f8cc64", hillFar: "#c06840", hillNear: "#924424",
      groundTop: "#d87038", groundBody: "#8c3c18", groundLine: "#f8c850",
      brickFill: "#c85828", brickLine: "#64240c", qFill: "#44d868", qGlow: "#b8ffd0",
      pipeMain: "#309840", pipeHi: "#84e870", pipeDark: "#145020",
      hatMain: "#e0b048", hatTrim: "#e03038", suitMain: "#207840",
      enemyColor: "#d82828", enemyAccent: "#40b040", enemyKind: "chili",
      particle: "confetti", bannerBg: "#187438", bannerFg: "#ffe868"
    },
    {
      id: "in", code: "IND", zh: "印度", en: "INDIA", musicLabel: "西塔琴 · 塔布拉",
      flagColors: ["#ff9933", "#ffffff", "#138808"], abyssStyle: "sea",
      skyTop: "#6c3ca4", skyBot: "#f8ac6c", hillFar: "#905888", hillNear: "#683864",
      groundTop: "#e08434", groundBody: "#90441c", groundLine: "#ffd874",
      brickFill: "#c87858", brickLine: "#683020", qFill: "#f8c828", qGlow: "#fff4a8",
      pipeMain: "#189494", pipeHi: "#64e8d8", pipeDark: "#0c484c",
      hatMain: "#f49020", hatTrim: "#30d0c0", suitMain: "#8c2898",
      enemyColor: "#48a048", enemyAccent: "#f4d040", enemyKind: "cobra",
      particle: "lotus", bannerBg: "#c85c14", bannerFg: "#fff4b0"
    },
    {
      id: "us", code: "USA", zh: "美国", en: "USA", musicLabel: "爵士铜管 · 摇摆",
      flagColors: ["#3c3b6e", "#ffffff", "#b22234"], abyssStyle: "sea",
      skyTop: "#182052", skyBot: "#dc567c", hillFar: "#384478", hillNear: "#222a54",
      groundTop: "#449c48", groundBody: "#8c4424", groundLine: "#80e870",
      brickFill: "#b84438", brickLine: "#501814", qFill: "#f8c028", qGlow: "#fff4a0",
      pipeMain: "#3088c8", pipeHi: "#7cd0ff", pipeDark: "#144470",
      hatMain: "#2448b8", hatTrim: "#f03040", suitMain: "#284098",
      enemyColor: "#5c4880", enemyAccent: "#f8d830", enemyKind: "cool",
      particle: "neon", bannerBg: "#1c3c88", bannerFg: "#ffffff"
    }
  ];

  global.MWT_COUNTRIES = {
    list: COUNTRIES,
    get: function (idx) {
      var n = COUNTRIES.length;
      return COUNTRIES[((idx % n) + n) % n];
    }
  };
})(typeof window !== "undefined" ? window : global);
