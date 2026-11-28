// 超级玛丽世界巡游 - 像素点阵精灵烘焙与绘制库 (16x16 / 16x28 预缓存)
(function (global) {
  "use strict";

  var spriteCache = {};

  function canOffscreen() {
    return typeof document !== "undefined" && document.createElement;
  }

  function bakeMatrix(rows, palette, flipX) {
    var h = rows.length;
    var w = rows[0].length;
    if (!canOffscreen()) return { rows: rows, palette: palette, flipX: !!flipX, w: w, h: h };
    var cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    var g = cv.getContext("2d");
    if (!g || !g.fillRect) return { rows: rows, palette: palette, flipX: !!flipX, w: w, h: h };
    for (var y = 0; y < h; y++) {
      var line = rows[y];
      for (var x = 0; x < w; x++) {
        var ch = line.charAt(x);
        if (ch === "." || ch === " ") continue;
        var col = palette[ch];
        if (!col) continue;
        g.fillStyle = col;
        g.fillRect(flipX ? (w - 1 - x) : x, y, 1, 1);
      }
    }
    cv._rows = rows;
    cv._palette = palette;
    cv._flipX = !!flipX;
    return cv;
  }

  function blit(ctx, sp, x, y) {
    if (!sp) return;
    if (ctx.drawImage && sp.getContext) {
      ctx.drawImage(sp, x, y);
      return;
    }
    var rows = sp._rows || sp.rows;
    var pal = sp._palette || sp.palette;
    var flipX = sp._flipX || sp.flipX;
    if (!rows || !pal) return;
    var h = rows.length;
    var w = rows[0].length;
    for (var r = 0; r < h; r++) {
      var line = rows[r];
      for (var c = 0; c < w; c++) {
        var col = pal[line.charAt(c)];
        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect(x + (flipX ? (w - 1 - c) : c), y + r, 1, 1);
        }
      }
    }
  }

  // ============== 马里奥点阵模板 ==============
  // 调色板键: K=黑描边, S=皮肤, H=深棕发/胡, R=上衣, B=背带裤, G=金扣, W=白手套, O=鞋
  var MARIO_SMALL = {
    idle: [
      "................",
      "................",
      "....KKKKKKKK....",
      "...KHHHSSKSSK...",
      "...KHHSSSKSSSK..",
      "...KHSSSSSHHHK..",
      "....KSSSSSSSSK..",
      "...KKRRRRRRRRK..",
      "..KRKBBBBBBBBKK.",
      "..KWKBBGBBGBBWK.",
      "..KWKBBBBBBBBWK.",
      "...KKBBBBBBBBKK.",
      "....KBBBKKBBBK..",
      "...KOOOK..KOOOK.",
      "..KOOOOK..KOOOOK",
      "..KKKKK....KKKKK"
    ],
    walk1: [
      "................",
      "................",
      "....KKKKKKKK....",
      "...KHHHSSKSSK...",
      "...KHHSSSKSSSK..",
      "...KHSSSSSHHHK..",
      "....KSSSSSSSSK..",
      "...KKRRRRRRKK...",
      "..KRKBBBBBBBRK..",
      "..KWKBBGBBGBWK..",
      "...KKBBBBBBBBK..",
      "....KBBBBBBBBK..",
      "...KBBBK..KBBBK.",
      "..KOOOOK...KOOOK",
      "..KKKKK....KOOOK",
      "............KKKK"
    ],
    walk2: [
      "................",
      "................",
      "....KKKKKKKK....",
      "...KHHHSSKSSK...",
      "...KHHSSSKSSSK..",
      "...KHSSSSSHHHK..",
      "....KSSSSSSSSK..",
      "...KKRRRRRRRRK..",
      "..KRKBBBBBBBBKK.",
      "..KWKBBGBBGBBWK.",
      "...KKBBBBBBBBKK.",
      "....KBBBBBBBBK..",
      "....KBBBK.KBBBK.",
      "...KOOOK..KOOOK.",
      "...KKKK....KKKK.",
      "................"
    ],
    jump: [
      "............KKK.",
      "...........KWWWK",
      "....KKKKKK.KRRRK",
      "...KHHHSSKKRRRK.",
      "...KHHSSSKSSSK..",
      "...KHSSSSSHHHK..",
      "....KSSSSSSSSK..",
      "..KKRRRRRRRRKK..",
      ".KWWKBBBBBBBBK..",
      ".KKKBBGBBGBBBK..",
      "...KBBBBBBBBBK..",
      "..KBBBBK.KBBBBK.",
      ".KOOOOK...KOOOK.",
      ".KKKKK.....KKKK.",
      "................",
      "................"
    ]
  };

  var MARIO_BIG = {
    idle: [
      "................",
      "................",
      "................",
      "....KKKKKKKK....",
      "...KHHHHSSSSK...",
      "...KHHSSSKSSSK..",
      "...KHHSSSKSSSK..",
      "...KHSSSSSSHHHK.",
      "...KHSSSSHKKKK..",
      "....KSSSSSSSSK..",
      ".....KKKKKKKK...",
      "...KKRRRRRRRRKK.",
      "..KRRKBBKKBBKRRK",
      "..KRRKBBKKBBKRRK",
      "..KWWKBBBBBBKWWK",
      "..KWWKBGBBGBKWWK",
      "...KKBBBBBBBBKK.",
      "....KBBBBBBBBK..",
      "....KBBBBBBBBK..",
      "....KBBBBBBBBK..",
      "....KBBBK.KBBBK.",
      "....KBBBK.KBBBK.",
      "...KBBBBK.KBBBBK",
      "...KOOOOK.KOOOOK",
      "..KOOOOOK.KOOOOOK".slice(0, 16),
      "..KOOOOOK.KOOOOO".slice(0, 16),
      "..KKKKKK...KKKKK",
      "................"
    ],
    walk1: [
      "................",
      "................",
      "................",
      "....KKKKKKKK....",
      "...KHHHHSSSSK...",
      "...KHHSSSKSSSK..",
      "...KHHSSSKSSSK..",
      "...KHSSSSSSHHHK.",
      "...KHSSSSHKKKK..",
      "....KSSSSSSSSK..",
      ".....KKKKKKKK...",
      "...KKRRRRRRRKK..",
      "..KRRKBBKKBBRRK.",
      ".KWWKKBBKKBBKWWK",
      ".KKKKBBBBBBBBKKK",
      "....KBGBBGBBBK..",
      "....KBBBBBBBBK..",
      "....KBBBBBBBBK..",
      "...KBBBBKBBBBK..",
      "...KBBBK.KBBBK..",
      "..KBBBK...KBBBK.",
      "..KOOOK...KOOOK.",
      ".KOOOOK....KOOOK",
      ".KOOOOK....KOOOK",
      ".KKKKK......KKKK",
      "................",
      "................",
      "................"
    ],
    walk2: [
      "................",
      "................",
      "................",
      "....KKKKKKKK....",
      "...KHHHHSSSSK...",
      "...KHHSSSKSSSK..",
      "...KHHSSSKSSSK..",
      "...KHSSSSSSHHHK.",
      "...KHSSSSHKKKK..",
      "....KSSSSSSSSK..",
      ".....KKKKKKKK...",
      "...KKRRRRRRRRKK.",
      "..KRRKBBKKBBKRRK",
      "..KRRKBBBBBBKRRK",
      "..KWWKBGBBGBKWWK",
      "...KKBBBBBBBBKK.",
      "....KBBBBBBBBK..",
      "....KBBBBBBBBK..",
      "....KBBBBBBBBK..",
      "....KBBBK.KBBBK.",
      "...KBBBK...KBBBK",
      "...KOOOK...KOOOK",
      "...KOOOK...KOOOK",
      "...KKKK.....KKKK",
      "................",
      "................",
      "................",
      "................"
    ],
    jump: [
      "............KKK.",
      "...........KWWWK",
      "...........KWWWK",
      "....KKKKKK.KRRRK",
      "...KHHHHSSKKRRRK",
      "...KHHSSSKSSSK..",
      "...KHHSSSKSSSK..",
      "...KHSSSSSSHHHK.",
      "...KHSSSSHKKKK..",
      "....KSSSSSSSSK..",
      "..KKKRRRRRRRRKK.",
      ".KWWKBBKKBBBBK..",
      ".KWWKBBKKBBBBK..",
      "..KKKBBBBBBBBK..",
      "....KBGBBGBBBK..",
      "....KBBBBBBBBK..",
      "...KBBBBBBBBBK..",
      "..KBBBBK.KBBBBK.",
      ".KBBBBK...KBBBBK",
      ".KOOOOK...KOOOOK",
      ".KOOOOK....KOOOK",
      ".KKKKK......KKKK",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................"
    ],
    crouch: [
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
      "................",
      "....KKKKKKKK....",
      "...KHHHHSSSSK...",
      "...KHHSSSKSSSK..",
      "...KHSSSSSSHHHK.",
      "....KSSSSSSSSK..",
      "...KKRRRRRRRRKK.",
      "..KWWKBBKKBBKWWK",
      "..KWWKBGBBGBKWWK",
      "...KKBBBBBBBBKK.",
      "...KBBBBBBBBBBK.",
      "...KBBBK..KBBBK.",
      "..KOOOOK..KOOOOK",
      "..KOOOOK..KOOOOK",
      "..KKKKK....KKKKK",
      "................",
      "................",
      "................",
      "................"
    ]
  };

  function getMarioSprite(c, isBig, isFire, pose, dir) {
    var key = "m_" + c.id + "_" + (isBig ? "b" : "s") + "_" + (isFire ? "f" : "n") + "_" + pose + "_" + (dir > 0 ? "r" : "l");
    if (spriteCache[key]) return spriteCache[key];
    var dict = isBig ? MARIO_BIG : MARIO_SMALL;
    var rows = dict[pose] || dict.idle;
    var pal = {
      K: "#1c120c",
      S: "#ffd2a0",
      H: "#4a2410",
      R: isFire ? "#f43824" : c.hatMain,
      B: isFire ? "#f8f8f8" : c.suitMain,
      G: "#ffe048",
      W: "#ffffff",
      O: "#6a3418"
    };
    var sp = bakeMatrix(rows, pal, dir < 0);
    spriteCache[key] = sp;
    return sp;
  }

  // ============== 8 国专属怪物点阵 (16x16) ==============
  var ENEMY_TEMPLATES = {
    panda: {
      pal: { K: "#14141c", W: "#f8f8f8", R: "#e02828", G: "#ffd040", P: "#ff98a8" },
      f0: [
        "..KKK......KKK..",
        ".KKKKK....KKKKK.",
        ".KKKWWWWWWWWKKK.",
        "..KWWWWWWWWWWK..",
        "..KRRRRRRRRRRK..",
        "..KWWKKWWKKWWK..",
        "..KWKWWKKWWKWK..",
        "..KWWKKWWKKWWK..",
        "...KWWWKWWWWK...",
        "...KWWWWWWWWK...",
        "..KKKWWGGWWKKK..",
        ".KKKKWWWWWWKKKK.",
        "..KKKWWWWWWKKK..",
        "...KKK....KKK...",
        "..KKKK....KKKK..",
        "................"
      ],
      f1: [
        "..KKK......KKK..",
        ".KKKKK....KKKKK.",
        ".KKKWWWWWWWWKKK.",
        "..KWWWWWWWWWWK..",
        "..KRRRRRRRRRRK..",
        "..KWWKKWWKKWWK..",
        "..KWKWWKKWWKWK..",
        "..KWWKKWWKKWWK..",
        "...KWWWKWWWWK...",
        "...KWWWWWWWWK...",
        "..KKKWWGGWWKKK..",
        "..KKKWWWWWWKKK..",
        "...KKWWWWWWKK...",
        "....KKK..KKK....",
        "...KKKK..KKKK...",
        "................"
      ]
    },
    ronin: {
      pal: { K: "#181210", H: "#e8c474", D: "#b08438", S: "#ffd4a8", R: "#c8242c", B: "#283c68" },
      f0: [
        "......KKKK......",
        "....KKHHHHKK....",
        "..KKHHDDDDHHKK..",
        ".KHHHHHHHHHHHHK.",
        "KKKKKKKKKKKKKKKK",
        "...KSSSSSSSSK...",
        "...KSKKSSKKSK...",
        "...KSSSSSSSSK...",
        "..KKBBBBBBBBKK..",
        ".KBBBRRRRRRBBBK.",
        ".KBBBBBBBBBBBBK.",
        "..KBBBBBBBBBBK..",
        "...KBBK..KBBK...",
        "..KDDDK..KDDDK..",
        "..KKKK....KKKK..",
        "................"
      ],
      f1: [
        "......KKKK......",
        "....KKHHHHKK....",
        "..KKHHDDDDHHKK..",
        ".KHHHHHHHHHHHHK.",
        "KKKKKKKKKKKKKKKK",
        "...KSSSSSSSSK...",
        "...KSKKSSKKSK...",
        "...KSSSSSSSSK...",
        "..KKBBBBBBBBKK..",
        "..KBBRRRRRRBBK..",
        "..KBBBBBBBBBBK..",
        "...KBBBBBBBBK...",
        "....KBBKKBBK....",
        "...KDDDK.KDDDK..",
        "...KKKK...KKKK..",
        "................"
      ]
    },
    mummy: {
      pal: { K: "#241c14", W: "#f4ecd4", D: "#cbbd98", Y: "#ffe040", C: "#403424" },
      f0: [
        "....KKKKKKKK....",
        "...KWWWWWWWWK...",
        "..KWWDDDDDDWWK..",
        "..KWWWWWWWWWWK..",
        "..KCCYCCCCYCCK..",
        "..KWWDDDDDDWWK..",
        "..KWWWWWWWWWWK..",
        "...KDDDDDDDDK...",
        "..KWWWWWWWWWWK..",
        "..KDDWWWWWWDDK..",
        "..KWWWWDDWWWWK..",
        "...KWWWWWWWWK...",
        "...KWWK..KWWK...",
        "..KDDDK..KDDDK..",
        "..KKKK....KKKK..",
        "................"
      ],
      f1: [
        "....KKKKKKKK....",
        "...KWWWWWWWWK...",
        "..KWWDDDDDDWWK..",
        "..KWWWWWWWWWWK..",
        "..KCCYCCCCYCCK..",
        "..KWWDDDDDDWWK..",
        "..KWWWWWWWWWWK..",
        "...KDDDDDDDDK...",
        "..KWWWWWWWWWWK..",
        "..KDDWWWWWWDDK..",
        "..KWWWWDDWWWWK..",
        "...KWWWWWWWWK...",
        "....KWWKKWWK....",
        "...KDDDK.KDDDK..",
        "...KKKK...KKKK..",
        "................"
      ]
    },
    baguette: {
      pal: { K: "#26160c", R: "#c82438", B: "#e0a048", L: "#f8d480", W: "#ffffff" },
      f0: [
        ".....KKKKKK.....",
        "...KKRRRRRRKK...",
        "..KRRRRRRRRRRK..",
        "...KKKKKKKKKK...",
        "...KBBLLLLBBK...",
        "..KBBBBBBBBBBK..",
        "..KBWKWBBWKWBBK.".slice(0, 16),
        "..KBBBBBBBBBBK..",
        "..KBBKKKKKKBBK..",
        "..KBBLLLLLLBBK..",
        "..KBBBBBBBBBBK..",
        "...KBBBBBBBBK...",
        "...KBBK..KBBK...",
        "..KLLLK..KLLLK..",
        "..KKKK....KKKK..",
        "................"
      ],
      f1: [
        ".....KKKKKK.....",
        "...KKRRRRRRKK...",
        "..KRRRRRRRRRRK..",
        "...KKKKKKKKKK...",
        "...KBBLLLLBBK...",
        "..KBBBBBBBBBBK..",
        "..KBWKWBBWKWBBK.".slice(0, 16),
        "..KBBBBBBBBBBK..",
        "..KBBKKKKKKBBK..",
        "..KBBLLLLLLBBK..",
        "..KBBBBBBBBBBK..",
        "...KBBBBBBBBK...",
        "....KBBKKBBK....",
        "...KLLLK.KLLLK..",
        "...KKKK...KKKK..",
        "................"
      ]
    },
    matryoshka: {
      pal: { K: "#241010", R: "#dc2c34", Y: "#ffd448", S: "#ffe0c0", P: "#ff8090", B: "#2858b0" },
      f0: [
        ".....KKKKKK.....",
        "...KKRRRRRRKK...",
        "..KRRRRYYRRRRK..",
        "..KRRSSSSSSRRK..",
        "..KRSSKSSKSSRK..",
        "..KRSPSSSSPSRK..",
        "..KRRSSSSSSRRK..",
        "..KRRRRYYRRRRK..",
        ".KRRRRBYYBRRRRK.",
        ".KRRRYBBBBYRRRK.",
        ".KRRRRBYYBRRRRK.",
        "..KRRRRYYRRRRK..",
        "...KRRRRRRRRK...",
        "...KYYK..KYYK...",
        "..KKKK....KKKK..",
        "................"
      ],
      f1: [
        ".....KKKKKK.....",
        "...KKRRRRRRKK...",
        "..KRRRRYYRRRRK..",
        "..KRRSSSSSSRRK..",
        "..KRSSKSSKSSRK..",
        "..KRSPSSSSPSRK..",
        "..KRRSSSSSSRRK..",
        "..KRRRRYYRRRRK..",
        ".KRRRRBYYBRRRRK.",
        ".KRRRYBBBBYRRRK.",
        ".KRRRRBYYBRRRRK.",
        "..KRRRRYYRRRRK..",
        "...KRRRRRRRRK...",
        "....KYYKKYYK....",
        "...KKKK..KKKK...",
        "................"
      ]
    },
    chili: {
      pal: { K: "#240c0c", G: "#34b848", R: "#e82820", L: "#ff7850", W: "#ffffff", Y: "#ffe040" },
      f0: [
        "......KKKK......",
        ".....KGGGGK.....",
        "....KKGKKGKK....",
        "...KRRRRRRRRK...",
        "..KRRLLRRRRRRK..",
        "..KRWKWRRWKWRK..",
        "..KRRLLRRRRRRK..",
        "..KRRRRYYRRRRK..",
        "..KRRRRRRRRRRK..",
        "...KRRRRRRRRK...",
        "...KRRLLRRRRK...",
        "....KRRRRRRK....",
        "...KRRK..KRRK...",
        "..KGGGK..KGGGK..",
        "..KKKK....KKKK..",
        "................"
      ],
      f1: [
        "......KKKK......",
        ".....KGGGGK.....",
        "....KKGKKGKK....",
        "...KRRRRRRRRK...",
        "..KRRLLRRRRRRK..",
        "..KRWKWRRWKWRK..",
        "..KRRLLRRRRRRK..",
        "..KRRRRYYRRRRK..",
        "..KRRRRRRRRRRK..",
        "...KRRRRRRRRK...",
        "...KRRLLRRRRK...",
        "....KRRRRRRK....",
        "....KRRKKRRK....",
        "...KGGGK.KGGGK..",
        "...KKKK...KKKK..",
        "................"
      ]
    },
    cobra: {
      pal: { K: "#102014", G: "#38a848", L: "#80e070", Y: "#f8d840", R: "#f03030" },
      f0: [
        "....KKKKKKKK....",
        "..KKGGGGGGGGKK..",
        ".KGGYGGGGGGYGGK.",
        ".KGGLKGGGGLKGGK.",
        ".KGGYGGGGGGYGGK.",
        "..KGGGYYYYGGGK..",
        "...KGGGRRGGGK...",
        "....KGGYYGGK....",
        "...KGGGYYGGGK...",
        "..KGGGGYYGGGGK..",
        ".KGGGGGGGGGGGGK.",
        ".KGGLLLLLLLLGGK.",
        "..KGGGGGGGGGGK..",
        "...KKKKKKKKKK...",
        "................",
        "................"
      ],
      f1: [
        "....KKKKKKKK....",
        "..KKGGGGGGGGKK..",
        ".KGGYGGGGGGYGGK.",
        ".KGGLKGGGGLKGGK.",
        ".KGGYGGGGGGYGGK.",
        "..KGGGYYYYGGGK..",
        "...KGGGRRGGGK...",
        "....KGGYYGGK....",
        "..KGGGGYYGGGGK..",
        ".KGGGGGGGGGGGGK.",
        ".KGGLLLLLLLLGGK.",
        "..KGGGGGGGGGGK..",
        "...KGGK..KGGK...",
        "...KKKK..KKKK...",
        "................",
        "................"
      ]
    },
    cool: {
      pal: { K: "#141024", P: "#6448a0", B: "#2860d0", Y: "#ffe040", C: "#40e8ff", W: "#ffffff" },
      f0: [
        "....KKKKKKKK....",
        "...KBBBBBBBBKK..",
        "..KBBBBBBBBBBBK.",
        "..KPPPPPPPPPPK..",
        "..KYYYYYYYYYYK..",
        "..KYCCYPPYCCYK..",
        "..KYYYYYYYYYYK..",
        "..KPPPPWWPPPPK..",
        "...KPPPPPPPPK...",
        "..KPPBBBBBBPPK..",
        "..KPPBYYYYBPPK..",
        "...KPPPPPPPPK...",
        "...KPPK..KPPK...",
        "..KWWWK..KWWWK..",
        "..KKKK....KKKK..",
        "................"
      ],
      f1: [
        "....KKKKKKKK....",
        "...KBBBBBBBBKK..",
        "..KBBBBBBBBBBBK.",
        "..KPPPPPPPPPPK..",
        "..KYYYYYYYYYYK..",
        "..KYCCYPPYCCYK..",
        "..KYYYYYYYYYYK..",
        "..KPPPPWWPPPPK..",
        "...KPPPPPPPPK...",
        "..KPPBBBBBBPPK..",
        "..KPPBYYYYBPPK..",
        "...KPPPPPPPPK...",
        "....KPPKKPPK....",
        "...KWWWK.KWWWK..",
        "...KKKK...KKKK..",
        "................"
      ]
    }
  };

  var KOOPA_WALK = [
    [
      ".........KKKK...",
      "........KYYYYK..",
      ".......KYYKYWK..",
      ".......KYYYYYK..",
      "...KKKKKYYKKK...",
      "..KGGGGGKYYK....",
      ".KGGLLGGGKK.....",
      ".KGGGGGGGK......",
      ".KGGLLGGGK......",
      "..KGGGGGGK......",
      "..KYYYYYYK......",
      "...KYYYYK.......",
      "..KYYK.KYYK.....",
      "..KWWK..KWWK....",
      "..KKKK..KKKK....",
      "................"
    ],
    [
      ".........KKKK...",
      "........KYYYYK..",
      ".......KYYKYWK..",
      ".......KYYYYYK..",
      "...KKKKKYYKKK...",
      "..KGGGGGKYYK....",
      ".KGGLLGGGKK.....",
      ".KGGGGGGGK......",
      ".KGGLLGGGK......",
      "..KGGGGGGK......",
      "..KYYYYYYK......",
      "...KYYYYK.......",
      "...KYYKKYYK.....",
      "...KWWK.KWWK....",
      "...KKKK..KKKK...",
      "................"
    ]
  ];

  var KOOPA_SHELL = [
    "................",
    "................",
    "................",
    "....KKKKKKKK....",
    "..KKGGGGGGGGKK..",
    ".KGGLLGGGGLLGGK.",
    ".KGGGGGGGGGGGGK.",
    ".KGGLLGGGGLLGGK.",
    ".KGGGGGGGGGGGGK.",
    "..KYYYYYYYYYYK..",
    "..KWWWWWWWWWWK..",
    "...KKKKKKKKKK...",
    "................",
    "................",
    "................",
    "................"
  ];

  var PIRANHA_FRAMES = [
    [
      "..KKK......KKK..",
      ".KWWWK....KWWWK.",
      ".KRRRWKKKKWRRRK.",
      ".KRRRWWWWWWWRRK.",
      ".KRRRRWWWWWRRRK.",
      ".KRWWRRRRRRWWRK.",
      "..KRRRRRRRRRRK..",
      "...KKRRRRRRKK...",
      ".....KGGGGK.....",
      "...KKGGLGGKK....",
      "..KGGGKGGKGGGK..",
      "..KGGGKGGKGGGK..",
      "...KKKGGGGKKK...",
      ".....KGGGGK.....",
      ".....KGGGGK.....",
      ".....KKKKKK....."
    ],
    [
      "....KKKKKKKK....",
      "..KKRRRRRRRRKK..",
      ".KRRWWRRRRWWRRK.",
      ".KRRRRRRRRRRRRK.",
      ".KRWWWRRRRWWRRK.",
      ".KRRRRWWWWWRRRK.",
      "..KRRRRRRRRRRK..",
      "...KKRRRRRRKK...",
      ".....KGGGGK.....",
      "...KKGGLGGKK....",
      "..KGGGKGGKGGGK..",
      "..KGGGKGGKGGGK..",
      "...KKKGGGGKKK...",
      ".....KGGGGK.....",
      ".....KGGGGK.....",
      ".....KKKKKK....."
    ]
  ];

  var MUSHROOM_SPRITE = [
    "....KKKKKKKK....",
    "..KKRRRRRRRRKK..",
    ".KRRWWRRRRWWRRK.",
    ".KRWWWRRRRWWWRK.",
    ".KRRWWRRRRWWRRK.",
    ".KRRRRRRRRRRRRK.",
    ".KRRRRWWWRRRRRK.",
    "..KKKKKKKKKKKK..",
    "...KSSSSSSSSK...",
    "...KSSKSSKSSK...",
    "...KSSSSSSSSK...",
    "...KSSSSSSSSK...",
    "....KSSSSSSK....",
    "....KKKKKKKK....",
    "................",
    "................"
  ];

  var FLOWER_SPRITE = [
    "....KKKKKKKK....",
    "..KKRRRRRRRRKK..",
    ".KRROOOOOOOORRK.",
    ".KROOYYYYYYOORK.",
    ".KROYKYYYYKYORK.",
    ".KROOYYYYYYOORK.",
    ".KRROOOOOOOORRK.",
    "..KKKKKKKKKKKK..",
    "......KGGK......",
    "..KKKKKGGKKKKK..",
    ".KGGGGKGGKGGGGK.",
    "..KKKKKGGKKKKK..",
    "......KGGK......",
    "......KGGK......",
    "......KKKK......",
    "................"
  ];

  function getEnemySprite(kind, frameIdx, flipX) {
    var key = "e_" + kind + "_" + frameIdx + "_" + (flipX ? "f" : "n");
    if (spriteCache[key]) return spriteCache[key];
    var sp = null;
    if (kind === "koopa") {
      sp = bakeMatrix(KOOPA_WALK[frameIdx % 2], { K: "#142014", G: "#28a848", L: "#80e888", Y: "#f8d850", W: "#ffffff" }, flipX);
    } else if (kind === "shell") {
      sp = bakeMatrix(KOOPA_SHELL, { K: "#142014", G: "#28a848", L: "#80e888", Y: "#f8d850", W: "#ffffff" }, false);
    } else if (kind === "piranha") {
      sp = bakeMatrix(PIRANHA_FRAMES[frameIdx % 2], { K: "#181010", R: "#e82824", W: "#ffffff", G: "#28a848", L: "#80e888" }, false);
    } else {
      var tpl = ENEMY_TEMPLATES[kind] || ENEMY_TEMPLATES.panda;
      var rows = frameIdx % 2 === 0 ? tpl.f0 : tpl.f1;
      sp = bakeMatrix(rows, tpl.pal, flipX);
    }
    spriteCache[key] = sp;
    return sp;
  }

  function getItemSprite(kind) {
    var key = "item_" + kind;
    if (spriteCache[key]) return spriteCache[key];
    var sp;
    if (kind === "1up") {
      sp = bakeMatrix(MUSHROOM_SPRITE, { K: "#142010", R: "#28b848", W: "#ffffff", S: "#ffe0b4" }, false);
    } else if (kind === "flower") {
      sp = bakeMatrix(FLOWER_SPRITE, { K: "#241008", R: "#f03020", O: "#ff9020", Y: "#fff060", G: "#28b848" }, false);
    } else {
      sp = bakeMatrix(MUSHROOM_SPRITE, { K: "#241008", R: "#e82820", W: "#ffffff", S: "#ffe0b4" }, false);
    }
    spriteCache[key] = sp;
    return sp;
  }

  // 8 国精致像素帽饰（带黑描边与飘带动画）
  function drawHat(ctx, c, mx, my, dir, isBig, frame, isCrouch) {
    var topY = isBig ? (isCrouch ? my + 10 : my + 3) : my + 2;
    var flutter = Math.floor((frame || 0) / 8) % 2;
    ctx.fillStyle = "#1c120c";
    if (c.id === "cn") {
      // 红金瓜皮帽 + 金顶珠 + 细描边
      ctx.fillRect(mx + 2, topY - 4, 12, 6);
      ctx.fillStyle = c.hatMain;
      ctx.fillRect(mx + 3, topY - 3, 10, 4);
      ctx.fillStyle = c.hatTrim;
      ctx.fillRect(mx + 6, topY - 5, 4, 2);
      ctx.fillRect(mx + 3, topY, 10, 1);
    } else if (c.id === "jp") {
      // 白底红日武士头带 + 动态飘带
      ctx.fillRect(mx + 1, topY - 2, 14, 5);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(mx + 2, topY - 1, 12, 3);
      ctx.fillStyle = "#e02028";
      ctx.fillRect(mx + 6, topY - 1, 4, 3);
      ctx.fillStyle = "#ffffff";
      var tx = dir > 0 ? mx - 3 : mx + 15;
      ctx.fillRect(tx, topY - 1 + flutter, 4, 2);
    } else if (c.id === "eg") {
      // 法老蓝金条纹头巾
      ctx.fillRect(mx + 1, topY - 4, 14, 6);
      ctx.fillStyle = c.hatMain;
      ctx.fillRect(mx + 2, topY - 3, 12, 4);
      ctx.fillStyle = c.hatTrim;
      ctx.fillRect(mx + 2, topY - 2, 12, 1);
      ctx.fillRect(mx + 2, topY, 12, 1);
      ctx.fillStyle = c.hatMain;
      ctx.fillRect(dir > 0 ? mx + 1 : mx + 12, topY + 2, 3, 5);
      ctx.fillStyle = c.hatTrim;
      ctx.fillRect(dir > 0 ? mx + 1 : mx + 12, topY + 4, 3, 1);
    } else if (c.id === "fr") {
      // 倾斜酒红贝雷帽 + 顶蒂
      ctx.fillRect(mx + 1, topY - 5, 14, 5);
      ctx.fillStyle = c.hatMain;
      ctx.fillRect(mx + 2, topY - 4, 12, 3);
      ctx.fillRect(mx + 7, topY - 6, 2, 2);
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.fillRect(mx + 4, topY - 4, 5, 1);
    } else if (c.id === "ru") {
      // 护耳灰绒冬帽 + 红星
      ctx.fillRect(mx + 1, topY - 5, 14, 6);
      ctx.fillStyle = "#8a7a70";
      ctx.fillRect(mx + 2, topY - 4, 12, 4);
      ctx.fillRect(mx + 1, topY, 3, 5);
      ctx.fillRect(mx + 12, topY, 3, 5);
      ctx.fillStyle = "#e82828";
      ctx.fillRect(mx + 7, topY - 3, 2, 2);
    } else if (c.id === "mx") {
      // 墨西哥宽边草帽
      ctx.fillRect(mx - 3, topY - 1, 22, 4);
      ctx.fillRect(mx + 3, topY - 6, 10, 5);
      ctx.fillStyle = c.hatMain;
      ctx.fillRect(mx - 2, topY, 20, 2);
      ctx.fillRect(mx + 4, topY - 5, 8, 4);
      ctx.fillStyle = c.hatTrim;
      ctx.fillRect(mx + 4, topY - 2, 8, 2);
    } else if (c.id === "in") {
      // 橘金缠头巾 + 青绿宝石
      ctx.fillRect(mx + 1, topY - 6, 14, 7);
      ctx.fillStyle = c.hatMain;
      ctx.fillRect(mx + 2, topY - 5, 12, 5);
      ctx.fillStyle = "#ffd870";
      ctx.fillRect(mx + 3, topY - 4, 10, 1);
      ctx.fillStyle = c.hatTrim;
      ctx.fillRect(mx + 7, topY - 4, 3, 3);
    } else {
      // 美国蓝红棒球帽 + 白色星徽
      ctx.fillRect(mx + 1, topY - 4, 14, 5);
      ctx.fillStyle = c.hatMain;
      ctx.fillRect(mx + 2, topY - 3, 12, 3);
      ctx.fillStyle = c.hatTrim;
      ctx.fillRect(dir > 0 ? mx + 9 : mx - 1, topY - 1, 8, 2);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(mx + 6, topY - 3, 2, 2);
    }
  }

  function drawMario(ctx, c, p, sx, sy, frame) {
    var isBig = !!p.big;
    var isFire = !!p.fire;
    var pose = "idle";
    if (isBig && p.crouching) {
      pose = "crouch";
    } else if (!p.onGround) {
      pose = "jump";
    } else if (Math.abs(p.vx || 0) > 0.2) {
      var step = Math.floor((p.walkAnim || 0) / 5) % 3;
      pose = step === 0 ? "walk1" : (step === 1 ? "walk2" : "idle");
    }
    var sp = getMarioSprite(c, isBig, isFire, pose, p.dir || 1);
    blit(ctx, sp, sx - 1, sy);
    drawHat(ctx, c, sx - 1, sy, p.dir || 1, isBig, frame, isBig && p.crouching);
  }

  function drawEnemy(ctx, c, en, sx, sy, frame) {
    if (!en.alive) {
      // 踩扁压平态
      ctx.fillStyle = "#181010";
      ctx.fillRect(sx + 1, sy + 11, 14, 5);
      ctx.fillStyle = c.enemyColor;
      ctx.fillRect(sx + 2, sy + 12, 12, 3);
      ctx.fillStyle = c.enemyAccent;
      ctx.fillRect(sx + 4, sy + 13, 8, 1);
      return;
    }
    var fi = Math.floor((frame || 0) / 8) % 2;
    if (en.kind === "piranha") {
      blit(ctx, getEnemySprite("piranha", fi, false), sx, sy);
      return;
    }
    if (en.kind === "koopa") {
      if (en.shell) {
        blit(ctx, getEnemySprite("shell", 0, false), sx, sy);
      } else {
        blit(ctx, getEnemySprite("koopa", fi, en.vx > 0), sx, sy);
      }
      return;
    }
    blit(ctx, getEnemySprite(c.enemyKind || "panda", fi, en.vx > 0), sx, sy);
  }

  function drawItem(ctx, kind, sx, sy) {
    blit(ctx, getItemSprite(kind), sx, sy);
  }

  function drawCoin(ctx, sx, sy, frame) {
    var phase = Math.floor((frame || 0) / 7) % 4;
    var widths = [10, 7, 3, 7];
    var cw = widths[phase];
    var ox = Math.floor((10 - cw) / 2);
    ctx.fillStyle = "#482804";
    ctx.fillRect(sx + ox - 1, sy - 1, cw + 2, 13);
    ctx.fillStyle = "#ffd020";
    ctx.fillRect(sx + ox, sy, cw, 11);
    if (cw >= 7) {
      ctx.fillStyle = "#fff8b8";
      ctx.fillRect(sx + ox + 1, sy + 1, 2, 8);
      ctx.fillStyle = "#d08810";
      ctx.fillRect(sx + ox + cw - 2, sy + 2, 1, 7);
    }
  }

  global.MWT_SPRITES = {
    drawMario: drawMario,
    drawEnemy: drawEnemy,
    drawItem: drawItem,
    drawCoin: drawCoin,
    drawHat: drawHat
  };
})(typeof window !== "undefined" ? window : global);
