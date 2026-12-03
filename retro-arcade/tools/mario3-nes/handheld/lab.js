/* 样机页：开关改配置，画面来自内核 source()，按键走 setButton。 */
(function () {
  "use strict";

  /* 包里已经有内核时就在本页启动。容器会丢掉内联脚本，不能只靠 index.html 里的赋值。 */
  if (!window.HANDHELD_INLINE && window.GGEMU_CORE) {
    window.HANDHELD_INLINE = 1;
  }
  if (window.HANDHELD_INLINE && !window.HANDHELD_ASSET) {
    window.HANDHELD_ASSET = "handheld/skins/";
  }

  var M = window.HANDHELD_MODEL;
  var P = window.HANDHELD_PAINT;
  var GAMES = {
    "mario-nes": { profile: "two", left: "dpad", theme: "famicom" },
    "contra-nes": { profile: "diamond", left: "stick", theme: "famicom" },
    "sf2ce-cps1": { profile: "six", left: "stick", theme: "black" }
  };
  var TOOLS = [
    ["save", "存档"],
    ["fast", "3× 加速"],
    ["settings", "设置"],
    ["record", "59s 录屏"]
  ];

  var state = {
    game: window.HANDHELD_LOCK || "mario-nes",
    view: "portrait",
    profile: "two",
    left: (window.HANDHELD_DEFAULT_LEFT === "stick" || window.HANDHELD_DEFAULT_LEFT === "dpad") ? window.HANDHELD_DEFAULT_LEFT : "dpad",
    leftChosen: false,
    theme: "black",
    skin: ({ gba: 1, snes: 1, gbc: 1 }[window.HANDHELD_DEFAULT_SKIN]) ? window.HANDHELD_DEFAULT_SKIN : "gba",
    deck: (window.HANDHELD_FACE === "ra") ? "ra" : "delta",
    face: "letter",
    muted: false,
    held: {},
    holdPick: false,
    fast: false,
    look: 0,
    filter: "raw",
    recMode: "game",
    vibrate: true,
    gyroOn: false,
    gyroInvY: false,
    fullscreen: false,
    fsPadVisible: true,
    cheats: {}
  };
  var lastPhysLand = null;
  var LOOKS = ["look-clear", "look-pearl", "look-famicom", "look-mint", "look-grape", "look-night"];
  var LOOK_NAME = ["经典原色", "珍珠白", "红白机", "薄荷绿", "冰川蓝", "曜石黑"];
  var pressed = {};
  var pointers = {};

  function prefKey() {
    return "ggemu_handheld_prefs_v2_" + romId();
  }

  function cheatsKey() {
    return "ggemu_cheats_cfg_" + romId();
  }

  function loadPrefs() {
    try {
      var raw = localStorage.getItem(prefKey());
      if (raw) {
        var p = JSON.parse(raw);
        if (p) {
          if (p.leftChosen && (p.left === "stick" || p.left === "dpad")) {
            state.left = p.left;
            state.leftChosen = true;
          } else if (!window.HANDHELD_DEFAULT_LEFT && (p.left === "stick" || p.left === "dpad")) {
            state.left = p.left;
          }
          if (p.filter === "raw" || p.filter === "lcd" || p.filter === "retro" || p.filter === "sharp") state.filter = p.filter;
          if (p.recMode === "game" || p.recMode === "full") state.recMode = p.recMode;
          if (typeof p.vibrate === "boolean") state.vibrate = p.vibrate;
          if (typeof p.gyroInvY === "boolean") state.gyroInvY = p.gyroInvY;
          if (typeof p.gyroOn === "boolean") state.gyroOn = p.gyroOn;
          if (typeof p.look === "number" && p.look >= 0 && p.look < LOOKS.length) state.look = p.look;
          if (p.skin && { gba: 1, snes: 1, gbc: 1 }[p.skin]) state.skin = p.skin;
        }
      }
    } catch (err) {}
    try {
      var ch = localStorage.getItem(cheatsKey());
      if (ch) state.cheats = JSON.parse(ch) || {};
    } catch (_) {}
  }

  function savePrefs() {
    try {
      localStorage.setItem(prefKey(), JSON.stringify({
        left: state.left,
        leftChosen: !!state.leftChosen,
        filter: state.filter,
        recMode: state.recMode,
        vibrate: state.vibrate,
        gyroOn: state.gyroOn,
        gyroInvY: state.gyroInvY,
        look: state.look,
        skin: state.skin
      }));
    } catch (err) {}
  }

  // 通关攻略二级弹窗与逻辑
  function hasCoreCheats() {
    return getCoreCheats().length > 0;
  }

  function syncCheatEntryVisibility() {
    var btn = document.querySelector('[data-tool="open-cheats"]');
    if (!btn) return;
    btn.hidden = !hasCoreCheats();
  }

  function hasSavedCheatsConfig() {
    if (Object.keys(state.cheats).length > 0) return true;
    try {
      return localStorage.getItem(cheatsKey()) !== null;
    } catch (_) {
      return false;
    }
  }

  function enableAllCheats() {
    var items = getCoreCheats();
    if (!items.length) return false;
    items.forEach(function (item) {
      state.cheats[item.id] = true;
      if (core && typeof core.setCheat === "function") {
        try { core.setCheat(item.id, true); } catch (_) {}
      }
    });
    try {
      localStorage.setItem(cheatsKey(), JSON.stringify(state.cheats));
    } catch (_) {}
    return true;
  }

  function openCheatsSheet() {
    if (!hasCoreCheats()) {
      toast("该游戏保持原汁原味原版体验");
      return;
    }
    if ($("set-sheet")) $("set-sheet").hidden = true;
    var sheet = $("cheats-sheet");
    if (!sheet) return;
    sheet.hidden = false;
    renderCheatsList();
  }

  function closeCheatsSheet() {
    var sheet = $("cheats-sheet");
    if (sheet) sheet.hidden = true;
  }

  function getCoreCheats() {
    if (core && typeof core.getCheats === "function") {
      try {
        var list = core.getCheats();
        if (Array.isArray(list) && list.length) return list;
      } catch (e) {}
    }
    return [];
  }

  function renderCheatsList() {
    var listEl = $("cheats-list");
    var sheet = $("cheats-sheet");
    if (sheet) {
      var fTitle = sheet.querySelector(".cheats-follow-card .f-title");
      var fTip = sheet.querySelector(".cheats-follow-card .f-tip");
      if (fTitle) fTitle.textContent = "通关攻略已免费开放";
      if (fTip) fTip.textContent = "下方选项可直接开关，随时恢复原版难度。";
    }
    var btnFollow = $("btn-follow-author");
    if (btnFollow) {
      btnFollow.textContent = "怎么去主页玩 200+ 款经典";
      btnFollow.classList.remove("is-followed");
    }
    if (!listEl) return;
    var items = getCoreCheats();
    listEl.innerHTML = "";
    items.forEach(function (item) {
      var active = state.cheats[item.id] !== undefined ? !!state.cheats[item.id] : !!item.active;
      var row = document.createElement("div");
      row.className = "cheats-item";
      row.setAttribute("data-cheat-id", item.id);
      row.innerHTML =
        '<div class="info">' +
          '<span class="name">' + item.name + '</span>' +
          '<span class="desc">' + item.desc + '</span>' +
        '</div>' +
        '<div class="cheats-box' + (active ? ' is-checked' : '') + '">' + (active ? "✓" : "") + '</div>';
      listEl.appendChild(row);
    });
  }

  function toggleCheat(id) {
    var cur = !state.cheats[id];
    state.cheats[id] = cur;
    try {
      localStorage.setItem(cheatsKey(), JSON.stringify(state.cheats));
    } catch (_) {}
    if (core && typeof core.setCheat === "function") {
      try { core.setCheat(id, cur); } catch (_) {}
    }
    renderCheatsList();
    toast(cur ? "已开启该项攻略" : "已恢复原版难度");
    if (cur) {
      showMenuGuideBubble(
        "攻略已免费开启，欢迎常来主页",
        "1. 点击右上角「···」\n2. 点作者旁「关注」看 200+ 款掌机",
        false
      );
    }
  }

  // 合规品牌指引：右上角「···」精准指向气泡 + 面板底部合集名片（零外部关注接口调用）
  var menuGuideTimer = null;
  var menuGuideAutoShown = false;
  var MENU_GUIDE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

  function isMenuGuideCoolingDown() {
    try {
      var last = Number(localStorage.getItem("ggemu_menu_guide_ts")) || 0;
      if (last && Date.now() - last < MENU_GUIDE_COOLDOWN_MS) return true;
    } catch (_) {}
    return false;
  }

  function markMenuGuideAutoShown() {
    menuGuideAutoShown = true;
    try { localStorage.setItem("ggemu_menu_guide_ts", String(Date.now())); } catch (_) {}
  }

  function injectBrandGuideStyles() {
    if ($("fn-nudge-style")) return;
    var style = document.createElement("style");
    style.id = "fn-nudge-style";
    style.textContent =
      "@keyframes mgFloat{0%,100%{transform:translateY(0);}50%{transform:translateY(-3px);}}" +
      "#xhs-menu-guide{position:fixed;right:12px;top:calc(env(safe-area-inset-top,0px) + 54px);z-index:62;width:248px;pointer-events:auto;opacity:0;transform:translateY(-8px);transition:opacity .22s ease,transform .22s ease;}" +
      "body.is-land #xhs-menu-guide,body.is-fullscreen #xhs-menu-guide{top:14px;}" +
      "#xhs-menu-guide.is-show{opacity:1;transform:translateY(0);}" +
      "#xhs-menu-guide .mg-arrow{position:absolute;top:-7px;right:60px;width:12px;height:12px;transform:rotate(45deg);background:var(--modal-bg,rgba(24,25,31,0.96));border-left:1px solid var(--modal-accent,#e8473b);border-top:1px solid var(--modal-accent,#e8473b);animation:mgFloat 1.5s ease-in-out infinite;}" +
      "#xhs-menu-guide .mg-box{position:relative;padding:10px 12px;border-radius:14px;background:var(--modal-bg,rgba(24,25,31,0.96));border:1px solid var(--modal-accent,#e8473b);box-shadow:0 10px 26px rgba(0,0,0,0.42);color:var(--modal-text,#f4f4f6);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);}" +
      "#xhs-menu-guide .mg-head{display:flex;align-items:center;justify-content:space-between;}" +
      "#xhs-menu-guide .mg-title{font:700 12.5px/1.3 PingFang SC,sans-serif;color:var(--modal-text,#fff);padding-right:8px;}" +
      "#xhs-menu-guide .mg-close{flex-shrink:0;width:20px;height:20px;border:0;border-radius:50%;background:var(--modal-btn,rgba(255,255,255,0.12));color:var(--modal-sub,rgba(255,255,255,0.75));font:600 12px/1 PingFang SC,sans-serif;padding:0;touch-action:manipulation;}" +
      "#xhs-menu-guide .mg-step{margin-top:6px;font:11.5px/1.55 PingFang SC,sans-serif;color:var(--modal-sub,rgba(255,255,255,0.84));white-space:pre-line;}" +
      ".fn-card{margin-top:12px;padding:11px 12px;border-radius:12px;background:var(--modal-surface,rgba(255,255,255,0.06));border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.12));display:flex;align-items:center;justify-content:space-between;transition:border-color .2s,background .2s;}" +
      ".fn-card.is-highlight{border-color:var(--modal-accent,#e8473b);background:rgba(232,71,59,0.12);}" +
      ".fn-card .fn-card-info{flex:1;min-width:0;padding-right:10px;text-align:left;}" +
      ".fn-card .fn-card-title{font:600 12.5px/1.3 PingFang SC,sans-serif;color:var(--modal-text,#fff);}" +
      ".fn-card .fn-card-desc{margin-top:3px;font:11px/1.4 PingFang SC,sans-serif;color:var(--modal-sub,rgba(255,255,255,0.72));}" +
      ".fn-card .fn-card-btn,#quick .fn-card .fn-card-btn{flex-shrink:0;height:30px;margin:0;padding:0 11px;border:0;border-radius:10px;background:var(--modal-accent,#e8473b) !important;color:var(--modal-accenttext,#fff) !important;font:700 11.5px/1 PingFang SC,sans-serif;touch-action:manipulation;}" +
      "#cheats-sheet .cheats-box{border:2px solid var(--modal-sub,#64748b);background:var(--modal-surface,rgba(148,163,184,0.16));box-shadow:inset 0 0 0 1px var(--modal-border,rgba(148,163,184,0.22));color:transparent;}" +
      "#cheats-sheet .cheats-box.is-checked{background:var(--modal-accent,#e8473b);border-color:var(--modal-accent,#e8473b);box-shadow:none;color:var(--modal-accenttext,#ffffff);}";
    document.head.appendChild(style);
  }

  function hideMenuGuideBubble() {
    if (menuGuideTimer) {
      clearTimeout(menuGuideTimer);
      menuGuideTimer = null;
    }
    var el = $("xhs-menu-guide");
    if (el) {
      el.classList.remove("is-show");
      setTimeout(function () {
        if (el && !el.classList.contains("is-show")) el.hidden = true;
      }, 240);
    }
  }

  function showMenuGuideBubble(titleText, stepText, manual) {
    if (!manual) {
      if (menuGuideAutoShown || isMenuGuideCoolingDown() || recorder) return;
      markMenuGuideAutoShown();
    }
    injectBrandGuideStyles();
    var el = $("xhs-menu-guide");
    if (!el) {
      el = document.createElement("div");
      el.id = "xhs-menu-guide";
      el.hidden = true;
      el.innerHTML =
        '<div class="mg-arrow"></div>' +
        '<div class="mg-box">' +
          '<div class="mg-head">' +
            '<div class="mg-title"></div>' +
            '<button type="button" class="mg-close" aria-label="关闭">×</button>' +
          '</div>' +
          '<div class="mg-step"></div>' +
        '</div>';
      document.body.appendChild(el);
      el.addEventListener("click", function (ev) {
        ev.stopPropagation();
        hideMenuGuideBubble();
      });
    }
    var tEl = el.querySelector(".mg-title");
    var sEl = el.querySelector(".mg-step");
    if (tEl) tEl.textContent = titleText || "关注 Alex 游戏百宝箱";
    if (sEl) sEl.textContent = stepText || "1. 点击右上角「···」\n2. 点作者旁「关注」进主页";
    el.hidden = false;
    setTimeout(function () {
      if (el) el.classList.add("is-show");
    }, 24);
    if (menuGuideTimer) clearTimeout(menuGuideTimer);
    menuGuideTimer = setTimeout(hideMenuGuideBubble, manual ? 6500 : 5500);
  }

  function createPanelBrandCard(id, titleText, descText) {
    var card = document.createElement("div");
    card.id = id;
    card.className = "fn-card";
    card.innerHTML =
      '<div class="fn-card-info">' +
        '<div class="fn-card-title">' + titleText + '</div>' +
        '<div class="fn-card-desc">' + descText + '</div>' +
      '</div>' +
      '<button type="button" class="fn-card-btn" data-brand-guide="1">怎么进主页</button>';
    var btn = card.querySelector("[data-brand-guide]");
    if (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        var mt = window.xhs && window.xhs.miniTool;
        var followed = false;
        try { followed = localStorage.getItem("ggemu_author_followed") === "1"; } catch (_) {}
        if (!followed && mt && typeof mt.followAuthor === "function") {
          try {
            var settled = false;
            var onOk = function (res) {
              if (settled) return;
              settled = true;
              if (!res || res.follow_status !== 0) {
                try { localStorage.setItem("ggemu_author_followed", "1"); } catch (_) {}
                toast("关注成功，欢迎常来「Alex 游戏百宝箱」");
              }
            };
            var onFail = function () {
              if (settled) return;
              settled = true;
              showMenuGuideBubble(
                "Alex 游戏百宝箱 · 200+ 经典",
                "1. 点击右上角「···」\n2. 点作者旁「关注」进主页畅玩",
                true
              );
            };
            var ret = mt.followAuthor({ success: onOk, fail: onFail });
            if (ret && typeof ret.then === "function") ret.then(onOk, onFail);
            return;
          } catch (_) {}
        }
        showMenuGuideBubble(
          "Alex 游戏百宝箱 · 200+ 经典",
          "1. 点击右上角「···」\n2. 点作者旁「关注」进主页畅玩",
          true
        );
      });
    }
    return card;
  }

  function mountBrandGuideCards() {
    injectBrandGuideStyles();
    var savePanel = document.querySelector("#save-sheet .panel");
    if (savePanel && !$("fn-card-save")) {
      savePanel.appendChild(createPanelBrandCard(
        "fn-card-save",
        "Alex 游戏百宝箱",
        "存档防走丢，主页 200+ 款经典免费玩"
      ));
    }
    var setPanel = document.querySelector("#set-sheet .panel");
    if (setPanel && !$("fn-card-set")) {
      setPanel.appendChild(createPanelBrandCard(
        "fn-card-set",
        "Alex 游戏百宝箱",
        "主页收录 200+ 款经典掌机，全免费"
      ));
    }
    var quickPanel = document.querySelector("#quick .quick-panel");
    if (quickPanel && !$("fn-card-quick")) {
      quickPanel.appendChild(createPanelBrandCard(
        "fn-card-quick",
        "Alex 游戏百宝箱",
        "主页 200+ 款经典掌机，随时回来玩"
      ));
    }
  }

  function highlightSaveBrandCard() {
    var card = $("fn-card-save");
    if (card) {
      var t = card.querySelector(".fn-card-title");
      var d = card.querySelector(".fn-card-desc");
      if (t) t.textContent = "进度已存本机，关注主页防走丢";
      if (d) d.textContent = "点右上角「···」关注作者，下次一键回来";
      card.classList.add("is-highlight");
    }
    showMenuGuideBubble(
      "进度已存本机，关注防走丢",
      "1. 点击右上角「···」\n2. 点作者旁「关注」下次更好找",
      false
    );
  }

  function syncCoreCheats() {
    syncCheatEntryVisibility();
    if (!core || typeof core.setCheat !== "function") return;
    Object.keys(state.cheats).forEach(function (id) {
      try { core.setCheat(id, !!state.cheats[id]); } catch (_) {}
    });
  }

  // 全屏模式与右上角常驻双胶囊（显隐按键 + 退出全屏）
  function syncFsPadBtn() {
    var btn = $("btn-toggle-fspad");
    if (btn) {
      btn.textContent = state.fsPadVisible ? "隐藏按键" : "显示按键";
      btn.classList.toggle("is-off", !state.fsPadVisible);
    }
    var wrap = $("skin-wrap");
    if (wrap && state.fullscreen) {
      wrap.style.pointerEvents = state.fsPadVisible ? "auto" : "none";
    }
  }

  function setFsPadVisible(visible, silent) {
    var next = !!visible;
    if (state.fsPadVisible === next) {
      syncFsPadBtn();
      return;
    }
    state.fsPadVisible = next;
    if (!next) releaseAll();
    syncFsPadBtn();
    paintLandDeck();
    if (!silent) toast(next ? "已显示透明按键" : "已隐藏透明按键");
  }

  function enterFullscreen() {
    releaseAll();
    state.fullscreen = true;
    state.fsPadVisible = true;
    if ($("set-sheet")) $("set-sheet").hidden = true;
    if ($("quick")) $("quick").hidden = true;
    var overlay = $("fullscreen-overlay");
    if (overlay) {
      overlay.hidden = false;
      overlay.classList.remove("is-hidden");
      overlay.classList.add("is-visible");
    }
    resize();
    syncFsPadBtn();
    if (state.gyroOn) gyroNeedCalib = true;
    syncGyroUI();
    toast("已进入全屏，可触控或连接手柄/键盘");
  }

  function exitFullscreen() {
    releaseAll();
    state.fullscreen = false;
    var overlay = $("fullscreen-overlay");
    if (overlay) {
      overlay.hidden = true;
      overlay.classList.remove("is-visible");
      overlay.classList.add("is-hidden");
    }
    var wrap = $("skin-wrap");
    if (wrap) wrap.style.pointerEvents = "";
    document.body.classList.remove("is-fullscreen");
    var vw = document.documentElement.clientWidth || window.innerWidth || 390;
    var vh = document.documentElement.clientHeight || window.innerHeight || 700;
    var isTablet = Math.min(vw, vh) >= 600;
    setOrient((isTablet && vw > vh) ? "landscape" : "portrait");
    if (state.gyroOn) gyroNeedCalib = true;
    syncGyroUI();
    toast("已退出全屏");
  }

  // 复位二次确认弹框（防误触，确认后复位并自动关闭设置弹窗）
  function openResetConfirm() {
    var existing = $("reset-confirm-sheet");
    if (existing) {
      existing.hidden = false;
      return;
    }
    var modal = document.createElement("div");
    modal.id = "reset-confirm-sheet";
    modal.className = "modal";
    modal.style.zIndex = "60";

    var panel = document.createElement("div");
    panel.className = "panel";
    panel.style.maxWidth = "290px";
    panel.style.textAlign = "center";

    var head = document.createElement("div");
    head.className = "panel-h";
    head.style.justifyContent = "center";
    head.textContent = "确定要复位游戏？";

    var desc = document.createElement("div");
    desc.style.fontSize = "12.5px";
    desc.style.lineHeight = "1.55";
    desc.style.color = "var(--modal-sub, rgba(255,255,255,0.72))";
    desc.style.margin = "4px 0 16px";
    desc.textContent = "复位后未存档的当前进度将会丢失，将重新从游戏开头开始。";

    var btnRow = document.createElement("div");
    btnRow.style.display = "grid";
    btnRow.style.gridTemplateColumns = "1fr 1fr";
    btnRow.style.gap = "10px";

    var cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "取消";
    cancelBtn.style.height = "38px";
    cancelBtn.style.borderRadius = "12px";
    cancelBtn.style.border = "1px solid var(--modal-btnborder, rgba(255,255,255,0.16))";
    cancelBtn.style.background = "var(--modal-btn, rgba(255,255,255,0.10))";
    cancelBtn.style.color = "var(--modal-btntext, #f3f4f6)";
    cancelBtn.style.font = "600 13px/1 PingFang SC, sans-serif";

    var okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.textContent = "确定复位";
    okBtn.style.height = "38px";
    okBtn.style.borderRadius = "12px";
    okBtn.style.border = "0";
    okBtn.style.background = "#ef4444";
    okBtn.style.color = "#fff";
    okBtn.style.font = "700 13px/1 PingFang SC, sans-serif";

    function closeConfirm() {
      modal.hidden = true;
    }

    cancelBtn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      closeConfirm();
    });
    modal.addEventListener("click", function (ev) {
      if (ev.target === modal) closeConfirm();
    });
    okBtn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      closeConfirm();
      if ($("set-sheet")) $("set-sheet").hidden = true;
      if ($("quick")) $("quick").hidden = true;
      releaseAll();
      ["up", "down", "left", "right", "a", "b", "x", "y", "l", "r", "start", "select"].forEach(function (d) {
        setDown(d, false);
        coreCall("setButton", d, false);
      });
      try {
        core.reset();
        if (core.activateAudio) { try { core.activateAudio(); } catch (e1) {} }
        toast("已复位");
      } catch (err) {
        toast("复位没成功");
      }
    });

    btnRow.appendChild(cancelBtn);
    btnRow.appendChild(okBtn);
    panel.appendChild(head);
    panel.appendChild(desc);
    panel.appendChild(btnRow);
    modal.appendChild(panel);
    ($("app") || document.body).appendChild(modal);
  }

  // 键盘映射与蓝牙手柄
  var KEY_MAP = {
    KeyW: "up", ArrowUp: "up", w: "up",
    KeyS: "down", ArrowDown: "down", s: "down",
    KeyA: "left", ArrowLeft: "left", a: "left",
    KeyD: "right", ArrowRight: "right", d: "right",
    KeyJ: "b", j: "b",
    KeyK: "a", k: "a", " ": "a", Space: "a",
    KeyU: "x", u: "x",
    KeyI: "y", i: "y",
    KeyQ: "l", q: "l",
    KeyE: "r", e: "r",
    Enter: "start",
    ShiftLeft: "select", ShiftRight: "select"
  };

  window.addEventListener("keydown", function (ev) {
    var k = ev.code || ev.key;
    var act = KEY_MAP[k] || KEY_MAP[ev.key ? ev.key.toLowerCase() : ""];
    if (act) {
      if (state.fullscreen && state.fsPadVisible) setFsPadVisible(false, true);
      setDown(act, true);
      if (ev.cancelable && (act === "up" || act === "down" || act === "left" || act === "right" || act === "a" || act === "b" || act === "x" || act === "y" || act === "l" || act === "r" || act === "start" || act === "select")) {
        ev.preventDefault();
      }
    }
  });

  window.addEventListener("keyup", function (ev) {
    var k = ev.code || ev.key;
    var act = KEY_MAP[k] || KEY_MAP[ev.key ? ev.key.toLowerCase() : ""];
    if (act) {
      setDown(act, false);
      if (ev.cancelable) ev.preventDefault();
    }
  });

  var PAD_KEYS = ["up", "down", "left", "right", "a", "b", "x", "y", "l", "r", "select", "start"];
  var prevPadStates = [{}, {}];

  function isValidPhysicalGamepad(pad) {
    if (!pad || pad.connected === false) return false;
    var btnLen = pad.buttons ? pad.buttons.length : 0;
    var axisLen = pad.axes ? pad.axes.length : 0;
    return btnLen >= 4 || axisLen >= 2;
  }

  function applyPadHat(hatVal, cur) {
    if (typeof hatVal !== "number" || !isFinite(hatVal) || Math.abs(hatVal) > 1.05) return;
    var sector = Math.round(((hatVal + 1) / 2) * 7);
    if (sector < 0 || sector > 7) return;
    if (sector === 7 || sector === 0 || sector === 1) cur.up = true;
    if (sector === 1 || sector === 2 || sector === 3) cur.right = true;
    if (sector === 3 || sector === 4 || sector === 5) cur.down = true;
    if (sector === 5 || sector === 6 || sector === 7) cur.left = true;
  }

  function readPadSnapshot(pad, prev, isP1) {
    var cur = {};
    var btns = pad.buttons || [];
    var btnDown = function (idx) {
      var b = btns[idx];
      return !!(b && (b.pressed || (typeof b.value === "number" && b.value > 0.5)));
    };
    if (btnDown(12)) cur.up = true;
    if (btnDown(13)) cur.down = true;
    if (btnDown(14)) cur.left = true;
    if (btnDown(15)) cur.right = true;
    var axes = pad.axes || [];
    if (axes.length >= 2) {
      if (isP1 && core && typeof core.setAimStick === "function") {
        var gpMag = Math.hypot(axes[0], axes[1]);
        var hasTouchStick = Object.keys(pointers).some(function (pid) { return pointers[pid] && pointers[pid].type === "stick"; });
        if (!hasTouchStick) {
          if (gpMag > 0.18) {
            core.setAimStick(axes[0], axes[1]);
          } else if (prev._gpStick) {
            core.setAimStick(0, 0);
          }
        }
        cur._gpStick = gpMag > 0.18;
      } else {
        if (axes[0] < -0.3) cur.left = true;
        if (axes[0] > 0.3) cur.right = true;
        if (axes[1] < -0.3) cur.up = true;
        if (axes[1] > 0.3) cur.down = true;
      }
    }
    if (axes.length >= 8) {
      if (axes[6] < -0.5) cur.left = true;
      if (axes[6] > 0.5) cur.right = true;
      if (axes[7] < -0.5) cur.up = true;
      if (axes[7] > 0.5) cur.down = true;
    }
    if (axes.length >= 10) {
      applyPadHat(axes[9], cur);
    }
    if (btnDown(0)) cur.a = true;
    if (btnDown(1)) cur.b = true;
    if (btnDown(2)) cur.y = true;
    if (btnDown(3)) cur.x = true;
    if (btnDown(4)) cur.l = true;
    if (btnDown(5)) cur.r = true;
    if (btnDown(8)) cur.select = true;
    if (btnDown(9)) cur.start = true;
    return cur;
  }

  function releaseSlotPad(pIdx) {
    var prev = prevPadStates[pIdx] || {};
    var p = pIdx + 1;
    if (Object.keys(prev).length) {
      PAD_KEYS.forEach(function (k) {
        if (prev[k]) {
          if (p === 1) setDown(k, false);
          else if (core && typeof core.setButton === "function") core.setButton(k, false, 2);
        }
      });
      prevPadStates[pIdx] = {};
    }
  }

  function pollGamepad() {
    // 若外层网页播放器正在接管双手柄轮询，则交由外层统一调度，防止双份触发与 1P/2P 冲突
    try {
      if (window.parent && window.parent !== window && window.parent.WEB_PLAYER && window.parent.WEB_PLAYER.managesGamepad) {
        releaseSlotPad(0);
        releaseSlotPad(1);
        return;
      }
    } catch (_) {}
    if (typeof navigator === "undefined" || !navigator.getGamepads) return;
    var rawPads = [];
    try { rawPads = navigator.getGamepads() || []; } catch (err) { rawPads = []; }
    var activePads = [];
    for (var i = 0; i < rawPads.length; i++) {
      if (isValidPhysicalGamepad(rawPads[i])) activePads.push(rawPads[i]);
    }
    for (var pIdx = 0; pIdx < 2; pIdx++) {
      var pad = activePads[pIdx];
      var prev = prevPadStates[pIdx] || {};
      if (!pad) {
        releaseSlotPad(pIdx);
        continue;
      }
      var p = pIdx + 1;
      var cur = readPadSnapshot(pad, prev, p === 1);
      PAD_KEYS.forEach(function (k) {
        var isDown = !!cur[k];
        if (isDown !== !!prev[k]) {
          if (isDown && state.fullscreen && state.fsPadVisible) setFsPadVisible(false, true);
          if (p === 1) setDown(k, isDown);
          else if (core && typeof core.setButton === "function") core.setButton(k, isDown, 2);
        }
      });
      prevPadStates[pIdx] = cur;
    }
  }

  window.addEventListener("gamepadconnected", function (ev) {
    var nm = (ev.gamepad && ev.gamepad.id) ? ev.gamepad.id.split("(")[0].trim() : "手柄";
    toast("手柄已连接：" + nm);
  });
  window.addEventListener("gamepaddisconnected", function () {
    toast("手柄已断开");
  });

  var muteGain = null;
  var origAudioConnect = null;

  function ensureMuteNode(ctx) {
    if (!ctx) return null;
    if (ctx.__ggMute) return ctx.__ggMute;
    try {
      var g = ctx.createGain();
      g.gain.value = state.muted ? 0 : 1;
      if (origAudioConnect) origAudioConnect.call(g, ctx.destination);
      else g.connect(ctx.destination);
      ctx.__ggMute = g;
    } catch (err) { return null; }
    muteGain = ctx.__ggMute;
    try {
      var arr = installedContexts();
      if (arr.indexOf(ctx) < 0) arr.push(ctx);
    } catch (e0) {}
    return ctx.__ggMute;
  }

  function installMutePatch() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || AC.__ggPatched) return;
    AC.__ggPatched = true;
    var origConnect = AudioNode.prototype.connect;
    origAudioConnect = origConnect;
    AudioNode.prototype.connect = function (dest) {
      try {
        if (dest && dest === this.context.destination) {
          var node = ensureMuteNode(this.context);
          if (node) return origConnect.apply(this, [node]);
        }
      } catch (err) {}
      return origConnect.apply(this, arguments);
    };
  }
  installMutePatch();

  function applyMute() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctxs = [].slice.call(installedContexts());
      ctxs.forEach(function (c) {
        var g = ensureMuteNode(c);
        if (g) g.gain.value = state.muted ? 0 : 1;
      });
    } catch (err) {}
  }

  function installedContexts() {
    return window.__ggAudioContexts || (window.__ggAudioContexts = []);
  }
  var floatStick = null;
  var core = null;
  var picture = null;
  var box = null;
  var canvas, ctx, landCanvas, landCtx, press, pressCtx, frame, toastTimer, deckSkin;

  function $(id) { return document.getElementById(id); }

  function currentCfg() {
    return M.build(state);
  }

  function toast(text) {
    var el = $("lab-toast");
    if (!el) return;
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 1400);
  }

  function coreCall(name, a, b) {
    if (!core || typeof core[name] !== "function") return;
    try { core[name](a, b); } catch (err) { /* 样机不把内核错误甩到页面上 */ }
  }

  function setDown(id, down) {
    if (!id || id === "stick" || id === "dpad" || id === "float" || id === "pill" || id === "menu") return;
    if (!!pressed[id] === !!down) return;
    pressed[id] = !!down;
    coreCall("setButton", id, !!down);
  }

  function syncDirs(list) {
    var want = {};
    list.forEach(function (d) { want[d] = true; });
    ["up", "down", "left", "right"].forEach(function (d) { setDown(d, !!want[d]); });
  }

  function dirsFromPointers() {
    var list = [];
    Object.keys(pointers).forEach(function (pid) {
      var item = pointers[pid];
      if (item.dirs) list = list.concat(item.dirs);
    });
    if (floatStick) list = list.concat(floatStick.dirs);
    return list;
  }

  function localPoint(ev) {
    var el = $("land-deck") || $("skin") || canvas;
    var w = (box && box.dest && box.dest.w) || 1;
    var h = (box && box.dest && box.dest.h) || 1;
    var rect = el.getBoundingClientRect();
    if (document.body.classList.contains("is-turn")) {
      return {
        x: (ev.clientY - rect.top) * (w / (rect.height || 1)),
        y: (rect.right - ev.clientX) * (h / (rect.width || 1))
      };
    }
    return {
      x: (ev.clientX - rect.left) * (w / (rect.width || 1)),
      y: (ev.clientY - rect.top) * (h / (rect.height || 1))
    };
  }

  function stickVector(hit, x, y) {
    var dx = x - hit.x, dy = y - hit.y;
    var mag = Math.sqrt(dx * dx + dy * dy) || 1;
    var reach = hit.r * 0.42;
    var scale = Math.min(reach, mag) / mag;
    return {
      x: dx * scale,
      y: dy * scale,
      down: true,
      dirs: M.stickDirs(dx, dy, hit.r)
    };
  }

  var PAD_IDS = ["up", "down", "left", "right", "a", "b", "x", "y", "l", "r", "start", "select"];
  var keySig = "";

  function onDown(ev) {
    if (!box) return;
    if (state.fullscreen && !state.fsPadVisible) return;
    if (ev.cancelable) ev.preventDefault();
    var capEl = $("skin-wrap") || $("skin");
    if (capEl && capEl.setPointerCapture) {
      try { capEl.setPointerCapture(ev.pointerId); } catch (err) { /* 这颗指针不能锁 */ }
    }
    coreCall("activateAudio");
    pointers[ev.pointerId] = { inputs: [], hot: false, menu: false };
    adoptPointer(ev, true);
  }

  function onMove(ev) {
    if (!pointers[ev.pointerId]) return;
    if (ev.cancelable) ev.preventDefault();
    adoptPointer(ev, false);
  }

  function asPointer(ev, touch) {
    return {
      clientX: touch.clientX,
      clientY: touch.clientY,
      pointerId: touch.identifier,
      target: ev.target,
      pointerType: "touch"
    };
  }

  function touchDown(ev) {
    var i;
    for (i = 0; i < ev.changedTouches.length; i++) onDown(asPointer(ev, ev.changedTouches[i]));
    if (ev.cancelable) ev.preventDefault();
  }

  function touchMove(ev) {
    var i;
    for (i = 0; i < ev.changedTouches.length; i++) onMove(asPointer(ev, ev.changedTouches[i]));
    if (ev.cancelable) ev.preventDefault();
  }

  function touchUp(ev) {
    var i;
    for (i = 0; i < ev.changedTouches.length; i++) onUp(asPointer(ev, ev.changedTouches[i]));
  }

  var globalInputBound = false;
  function bindGlobalFallback() {
    if (globalInputBound) return;
    globalInputBound = true;
    if (window.PointerEvent) {
      window.addEventListener("pointerup", onUp, { capture: true, passive: true });
      window.addEventListener("pointercancel", onUp, { capture: true, passive: true });
    }
    window.addEventListener("touchend", touchUp, { capture: true, passive: true });
    window.addEventListener("touchcancel", touchUp, { capture: true, passive: true });
    window.addEventListener("blur", releaseAll);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) releaseAll();
      else scheduleAudioRevive();
    });
    window.addEventListener("pageshow", scheduleAudioRevive);
    window.addEventListener("focus", scheduleAudioRevive);
    try {
      var xhsApi = window.xhs;
      if (xhsApi && typeof xhsApi.onShow === "function") xhsApi.onShow(scheduleAudioRevive);
      if (xhsApi && xhsApi.miniTool && typeof xhsApi.miniTool.onShow === "function") xhsApi.miniTool.onShow(scheduleAudioRevive);
    } catch (_) {}
    ["touchstart", "pointerdown"].forEach(function (evName) {
      document.addEventListener(evName, function () {
        if (state.muted) return;
        if (needAudioReviveAfterNote) {
          needAudioReviveAfterNote = false;
          scheduleAudioRevive();
          return;
        }
        var ctxs = installedContexts();
        for (var i = 0; i < ctxs.length; i++) {
          if (ctxs[i] && ctxs[i].state && ctxs[i].state !== "running" && ctxs[i].state !== "closed") {
            reviveHandheldAudio();
            return;
          }
        }
      }, { capture: true, passive: true });
    });
  }

  function bindSkinInput(skin) {
    bindGlobalFallback();
    skin.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
    skin.addEventListener("selectstart", function (ev) { ev.preventDefault(); });
    skin.addEventListener("dragstart", function (ev) { ev.preventDefault(); });
    skin.addEventListener("touchstart", function (ev) {
      if (ev.cancelable) ev.preventDefault();
    }, { passive: false });
    skin.addEventListener("touchmove", function (ev) {
      if (ev.cancelable) ev.preventDefault();
    }, { passive: false });
    if (window.PointerEvent) {
      skin.addEventListener("pointerdown", onDown);
      skin.addEventListener("pointermove", onMove);
      skin.addEventListener("pointerup", onUp);
      skin.addEventListener("pointercancel", onUp);
      skin.addEventListener("lostpointercapture", onUp);
      return;
    }
    skin.addEventListener("touchstart", touchDown, { passive: false });
    skin.addEventListener("touchmove", touchMove, { passive: false });
    skin.addEventListener("touchend", touchUp);
    skin.addEventListener("touchcancel", touchUp);
  }

  function raAt(px, py) {
    var hits = state.raHits || [];
    var w = (box && box.dest && box.dest.w) || 1;
    var h = (box && box.dest && box.dest.h) || 1;
    var nx = px / w;
    var ny = py / h;
    var inputs = [];
    var i;
    for (i = 0; i < hits.length; i++) {
      var hit = hits[i];
      if (!hit.inputs || !hit.inputs.length) continue;
      if (Math.abs(nx - hit.x) <= hit.w / 2 && Math.abs(ny - hit.y) <= hit.h / 2) {
        var k;
        for (k = 0; k < hit.inputs.length; k++) inputs.push(hit.inputs[k]);
      }
    }
    return { inputs: inputs, hot: false };
  }

  function adoptPointer(ev, isDown) {
    var point = localPoint(ev);
    var cur = pointers[ev.pointerId] || {};
    if (cur.type === "zapper") {
      var zptMove = screenToNorm(ev);
      if (zptMove && core && typeof core.zapperAim === "function") {
        try { core.zapperAim(zptMove.nx, zptMove.ny); } catch (_) {}
      }
      return;
    }
    if (!isDown && cur.type === "stick" && cur.hit) {
      var vec = stickVector(cur.hit, point.x, point.y);
      var prevS = (cur.inputs || []).join(",");
      pointers[ev.pointerId] = { type: "stick", hit: cur.hit, vec: vec, inputs: vec.dirs, hot: true, menu: false };
      if (vec.dirs.join(",") !== prevS && vec.dirs.length) buzz();
      flushInputs();
      return;
    }
    if (state.deck !== "ra" && state.left === "stick" && box && box.hits) {
      for (var s = 0; s < box.hits.length; s++) {
        var sh = box.hits[s];
        if (sh.kind === "stick") {
          var sdx = point.x - sh.x, sdy = point.y - sh.y;
          if (sdx * sdx + sdy * sdy <= (sh.r + 18) * (sh.r + 18)) {
            var svec = stickVector(sh, point.x, point.y);
            pointers[ev.pointerId] = { type: "stick", hit: sh, vec: svec, inputs: svec.dirs, hot: true, menu: false };
            buzz();
            flushInputs();
            return;
          }
        }
      }
    }
    var found = state.deck === "ra" ? raAt(point.x, point.y) : M.touchAt(box.hits, point.x, point.y);
    var menu = found.inputs.indexOf("menu") >= 0;
    if (menu && isDown && $("quick")) $("quick").hidden = false;
    if (isDown && state.fullscreen && !menu && !found.inputs.length && !found.hot && core && typeof core.zapper === "function") {
      var zpt = screenToNorm(ev);
      if (zpt) {
        pointers[ev.pointerId] = { type: "zapper", inputs: [], hot: false, menu: false };
        buzz();
        try { core.zapper(zpt.nx, zpt.ny, true); } catch (_) {}
        syncGyroAnchorToAim();
        return;
      }
    }
    var prev = (cur.inputs || []).join(",");
    var inputs = menu ? [] : found.inputs.slice();
    pointers[ev.pointerId] = { inputs: inputs, hot: !menu && found.hot, menu: menu };
    var next = inputs.join(",");
    if ((isDown || next !== prev) && (inputs.length || (!menu && found.hot))) buzz();
    flushInputs();
  }

  function onUp(ev) {
    var pid = ev && ev.pointerId;
    var item = pid !== undefined ? pointers[pid] : null;
    if (item) {
      if (item.type === "zapper") {
        delete pointers[pid];
        if (core && typeof core.zapper === "function") {
          var curAim = (typeof core.getAim === "function") ? core.getAim() : { x: 0.5, y: 0.42 };
          var zptUp = screenToNorm(ev);
          try { core.zapper(zptUp ? zptUp.nx : curAim.x, zptUp ? zptUp.ny : curAim.y, false); } catch (_) {}
        }
        return;
      }
      if (state.holdPick) {
        item.inputs.forEach(function (id) {
          if (id === "up" || id === "down" || id === "left" || id === "right") return;
          state.held[id] = !state.held[id];
          toast(state.held[id] ? "这个键会保持按住" : "已松开");
        });
      }
      delete pointers[pid];
    }
    if (ev && ev.touches && ev.touches.length === 0) {
      pointers = {};
    }
    flushInputs();
  }

  function releaseAll() {
    pointers = {};
    floatStick = null;
    if (core && typeof core.setAimStick === "function") {
      try { core.setAimStick(0, 0); } catch (_) {}
    }
    PAD_IDS.forEach(function (id) { setDown(id, false); });
    clearKeyMotion();
  }

  function flushInputs() {
    var want = {};
    var hot = false;
    var menuDown = false;
    var stickAx = 0, stickAy = 0, hasStick = false;
    Object.keys(state.held).forEach(function (id) { if (state.held[id]) want[id] = true; });
    Object.keys(pointers).forEach(function (pid) {
      var item = pointers[pid];
      if (item.hot) hot = true;
      if (item.menu) menuDown = true;
      if (item.type === "stick" && item.hit && item.vec) {
        var reach = (item.hit.r || 54) * 0.42;
        if (reach > 0) {
          stickAx = item.vec.x / reach;
          stickAy = item.vec.y / reach;
          hasStick = true;
        }
      }
      (item.inputs || []).forEach(function (id) { want[id] = true; });
    });
    if (core && typeof core.setAimStick === "function") {
      try { core.setAimStick(hasStick ? stickAx : 0, hasStick ? stickAy : 0); } catch (_) {}
    }
    PAD_IDS.forEach(function (id) { setDown(id, !!want[id]); });
    pressed.menu = !!menuDown;
    var host = $("keys");
    var wrap = $("skin-wrap");
    if (wrap) wrap.setAttribute("data-down", PAD_IDS.filter(function (id) { return pressed[id]; }).join(","));
    markRa(want);
    if (box) paintLandDeck();
    if (!host) return;
    var nodes = host.children;
    var i;
    for (i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var id = el.getAttribute("data-key");
      el._hot = id === "dpad" ? hot : false;
      el._menu = id === "menu" ? menuDown : false;
      keyTransform(el, want);
    }
  }

  function markRa(want) {
    var host = $("ra");
    if (!host) return;
    var dir = !!(want.up || want.down || want.left || want.right);
    var i;
    for (i = 0; i < host.children.length; i++) {
      var el = host.children[i];
      var id = el.getAttribute("data-key");
      var on = id === "dpad" ? dir : !!want[id];
      el.classList.toggle("is-down", on);
    }
  }

  function clearKeyMotion() {
    pressed.menu = false;
    var host = $("keys");
    var wrap = $("skin-wrap");
    if (wrap) wrap.setAttribute("data-down", "");
    markRa({});
    if (box) paintLandDeck();
    if (!host) return;
    var i;
    for (i = 0; i < host.children.length; i++) {
      host.children[i]._hot = false;
      host.children[i]._menu = false;
      keyTransform(host.children[i], {});
    }
  }

  function keyTransform(el, want) {
    var id = el.getAttribute("data-key");
    var w = el.offsetWidth || 0;
    var h = el.offsetHeight || 0;
    if (w < 8) w = 56;
    if (h < 8) h = 56;
    var down = id === "dpad" ? !!el._hot : !!(want[id] || el._menu);
    if (!down) {
      el.style.opacity = "";
      el.style.webkitFilter = "";
      el.style.filter = "";
      el.style.webkitTransform = "";
      el.style.transform = "";
      el.style.zIndex = "";
      el.classList.remove("is-down");
      return;
    }
    if (el.getAttribute("data-press") === "fade") {
      el.style.opacity = "0";
      el.style.webkitTransform = "";
      el.style.transform = "";
      el.classList.add("is-down");
      return;
    }
    var transform;
    if (id === "dpad") {
      var depth = 500;
      var press = 3;
      function theta(radius) {
        return Math.sqrt(Math.pow(radius / depth, 2) + (2 * press) / radius) - radius / depth;
      }
      var th = theta(w / 2);
      var tv = theta(h / 2);
      var td = th > tv ? th : tv;
      var ax = 0;
      var ay = 0;
      var ang = 0;
      if (want.up && want.left) { ang = td; ax = 0.707; ay = -0.707; }
      else if (want.up && want.right) { ang = td; ax = 0.707; ay = 0.707; }
      else if (want.up) { ang = tv; ax = 1; }
      else if (want.down && want.left) { ang = td; ax = -0.707; ay = -0.707; }
      else if (want.down && want.right) { ang = td; ax = -0.707; ay = 0.707; }
      else if (want.down) { ang = tv; ax = -1; }
      else if (want.left) { ang = th; ay = -1; }
      else if (want.right) { ang = th; ay = 1; }
      var sx = 1 - 2 / w;
      var sy = 1 - 2 / h;
      var deg = ang * 180 / Math.PI;
      transform = "perspective(500px) rotate3d(" + ax + "," + ay + ",0," + deg.toFixed(3) + "deg) scale(" + sx.toFixed(4) + "," + sy.toFixed(4) + ")";
    } else {
      var bx = 1 - 4 / w;
      var by = 1 - 4 / h;
      transform = "perspective(500px) scale(" + bx.toFixed(4) + "," + by.toFixed(4) + ")";
    }
    el.style.webkitTransform = transform;
    el.style.transform = transform;
    el.style.zIndex = "4";
    el.classList.add("is-down");
  }

  function mountKeys() {
    var host = $("keys");
    if (!host || !box || !box.spec) return;
    var spec = box.spec;
    var sig = spec.file + ":" + spec.w + "x" + spec.h;
    var i;
    for (i = 0; i < spec.items.length; i++) {
      var it = spec.items[i];
      sig += "|" + (it.asset || "") + ":" + (it.press || "") + ":" + it.x + "," + it.y + ":" + (it.cover || 1);
    }
    if (sig === keySig) return;
    keySig = sig;
    host.innerHTML = "";
    var base = window.HANDHELD_ASSET || "../../shared/handheld/skins/";
    for (i = 0; i < spec.items.length; i++) {
      var item = spec.items[i];
      if (!item.asset) continue;
      if (item.kind === "dpad" && item.press === "fade") {
        var dirs = ["up", "down", "left", "right"];
        var stem = item.asset.replace(/\.png$/, "");
        var d;
        for (d = 0; d < dirs.length; d++) {
          var arm = document.createElement("img");
          arm.className = "key";
          arm.alt = "";
          arm.draggable = false;
          arm.setAttribute("data-key", dirs[d]);
          arm.setAttribute("data-press", "fade");
          arm.src = base + stem + "-" + dirs[d] + ".png";
          arm.style.left = (item.x / spec.w * 100) + "%";
          arm.style.top = (item.y / spec.h * 100) + "%";
          arm.style.width = (item.w / spec.w * 100) + "%";
          arm.style.height = (item.h / spec.h * 100) + "%";
          host.appendChild(arm);
        }
        continue;
      }
      var cover = item.cover || 1;
      var dw = item.w * cover;
      var dh = item.h * cover;
      var dx = item.x - (dw - item.w) / 2;
      var dy = item.y - (dh - item.h) / 2;
      var img = document.createElement("img");
      img.className = "key";
      img.alt = "";
      img.draggable = false;
      img.setAttribute("data-key", item.kind === "dpad" ? "dpad" : item.id);
      if (item.press) img.setAttribute("data-press", item.press);
      img.src = base + item.asset;
      img.style.left = (dx / spec.w * 100) + "%";
      img.style.top = (dy / spec.h * 100) + "%";
      img.style.width = (dw / spec.w * 100) + "%";
      img.style.height = (dh / spec.h * 100) + "%";
      host.appendChild(img);
    }
  }

  function mountRa() {
    var host = $("ra");
    document.body.classList.toggle("is-ra", state.deck === "ra");
    var btn = $("pad-ra");
    if (btn) btn.classList.toggle("is-on", state.deck === "ra");
    if (!host) return;
    if (state.deck !== "ra" || !M.RA) {
      host.innerHTML = "";
      host.removeAttribute("data-sig");
      state.raHits = [];
      return;
    }
    var pack = M.RA[state.skin] || M.RA.nes;
    var items = state.view === "landscape" ? pack.landscape : pack.portrait;
    var sig = state.skin + ":" + state.view;
    if (host.getAttribute("data-sig") === sig) {
      state.raHits = items;
      return;
    }
    host.setAttribute("data-sig", sig);
    host.innerHTML = "";
    state.raHits = items;
    var base = window.HANDHELD_ASSET || "../../shared/handheld/skins/";
    var i;
    for (i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it.file) continue;
      var img = document.createElement("img");
      img.className = "ra-key";
      img.alt = "";
      img.draggable = false;
      img.setAttribute("data-key", it.id);
      img.src = base + it.file;
      img.style.left = ((it.x - it.w / 2) * 100) + "%";
      img.style.top = ((it.y - it.h / 2) * 100) + "%";
      img.style.width = (it.w * 100) + "%";
      img.style.height = (it.h * 100) + "%";
      host.appendChild(img);
    }
  }

  function mountSink() {
    var sink = $("sink");
    if (!sink) return;
    if (state.deck === "ra") {
      sink.style.display = "none";
      return;
    }
    var name = box && box.spec && box.spec.sink;
    if (!name) {
      sink.style.display = "none";
      return;
    }
    var src = (window.HANDHELD_ASSET || "../../shared/handheld/skins/") + name;
    sink.style.display = "block";
    if (sink.getAttribute("src") !== src) sink.src = src;
  }

  function viewWidth() {
    var w = window.innerWidth || document.documentElement.clientWidth || 0;
    if (w < 200) w = 390;
    return w;
  }

  function barHeight(isLand) {
    var setSheet = $("set-sheet");
    if (setSheet && !setSheet.dataset.bound) setSheet.dataset.bound = "1", setSheet.addEventListener("click", function (ev) {
      var padBtn = ev.target.closest("[data-pad]");
      if (padBtn) {
        releaseAll();
        state.left = padBtn.getAttribute("data-pad") === "stick" ? "stick" : "dpad";
        state.leftChosen = true;
        savePrefs();
        syncSetSheet();
        resize();
        toast(state.left === "stick" ? "已切换为摇杆操控" : "已切换为十字键操控");
        return;
      }
      var recBtnMode = ev.target.closest("[data-recmode]");
      if (recBtnMode) {
        state.recMode = recBtnMode.getAttribute("data-recmode") === "full" ? "full" : "game";
        savePrefs();
        syncSetSheet();
        toast(state.recMode === "full" ? "录屏范围：整机全屏" : "录屏范围：仅游戏屏幕");
        return;
      }
      var f = ev.target.closest("[data-filter]");
      if (f) {
        state.filter = f.getAttribute("data-filter");
        savePrefs();
        applyFilter();
        return;
      }
      if (ev.target === setSheet || ev.target.classList.contains("modal")) {
        setSheet.hidden = true;
        return;
      }
      onTool(ev);
    });
    var cardSheet = $("card-sheet");
    if (cardSheet && !cardSheet.dataset.bound) cardSheet.dataset.bound = "1", cardSheet.addEventListener("click", function (ev) {
      if (ev.target === cardSheet || ev.target.classList.contains("modal")) { cardSheet.hidden = true; return; }
      onTool(ev);
    });
    var saveSheet = $("save-sheet");
    if (saveSheet && !saveSheet.dataset.bound) saveSheet.dataset.bound = "1", saveSheet.addEventListener("click", function (ev) {
      if (ev.target === saveSheet || ev.target.classList.contains("modal")) {
        saveSheet.hidden = true;
        return;
      }
      onTool(ev);
    });
    var cheatsSheet = $("cheats-sheet");
    if (cheatsSheet && !cheatsSheet.dataset.bound) {
      cheatsSheet.dataset.bound = "1";
      cheatsSheet.addEventListener("click", function (ev) {
        if (ev.target === cheatsSheet || ev.target.classList.contains("modal")) {
          cheatsSheet.hidden = true;
          return;
        }
        var itemEl = ev.target.closest(".cheats-item");
        if (itemEl) {
          var cid = itemEl.getAttribute("data-cheat-id");
          if (cid) toggleCheat(cid);
          return;
        }
        onTool(ev);
      });
    }
    var exitFsBtn = $("btn-exit-fullscreen");
    if (exitFsBtn && !exitFsBtn.dataset.bound) {
      exitFsBtn.dataset.bound = "1";
      var lastExitAt = 0;
      var doExit = function (ev) {
        ev.stopPropagation();
        if (ev.cancelable) ev.preventDefault();
        var now = Date.now();
        if (now - lastExitAt < 250) return;
        lastExitAt = now;
        exitFullscreen();
      };
      exitFsBtn.addEventListener("click", doExit);
      exitFsBtn.addEventListener("touchend", doExit);
    }
    var toggleFsPadBtn = $("btn-toggle-fspad");
    if (toggleFsPadBtn && !toggleFsPadBtn.dataset.bound) {
      toggleFsPadBtn.dataset.bound = "1";
      var lastToggleAt = 0;
      var doTogglePad = function (ev) {
        ev.stopPropagation();
        if (ev.cancelable) ev.preventDefault();
        var now = Date.now();
        if (now - lastToggleAt < 250) return;
        lastToggleAt = now;
        setFsPadVisible(!state.fsPadVisible, false);
      };
      toggleFsPadBtn.addEventListener("click", doTogglePad);
      toggleFsPadBtn.addEventListener("touchend", doTogglePad);
    }
    if (isLand || (typeof isLand === "undefined" && document.body.classList.contains("is-land"))) {
      // 横屏底栏高度固定为 30px 按钮 + 10px 底边距 + 18px 净空 = 58px，避免旋转后误带入竖屏 safe-area-inset-bottom
      return 58;
    }
    var deck = $("deck-controls");
    var dh = deck ? Math.round(deck.offsetHeight) : 0;
    // resetDeckControlsStyle() 已在调用前清空横屏内联样式，这里直接实时读取干净的竖屏底栏真实高度，
    // 兼容 iOS/小红书首帧延迟就绪的 safe-area-inset-bottom，同时留出 16px 净空防止 HOME 键外环贴近底栏按钮
    return Math.max(64, dh ? dh + 16 : 74);
  }

  function resetDeckControlsStyle() {
    var deckCtrlEl = $("deck-controls");
    var tbEl = $("toolbar");
    if (deckCtrlEl) {
      deckCtrlEl.style.display = "";
      deckCtrlEl.style.left = "";
      deckCtrlEl.style.right = "";
      deckCtrlEl.style.width = "";
      deckCtrlEl.style.bottom = "";
      deckCtrlEl.style.padding = "";
    }
    if (tbEl) {
      tbEl.style.maxWidth = "";
      tbEl.style.width = "";
      tbEl.style.margin = "";
      tbEl.style.gap = "";
      tbEl.style.gridColumnGap = "";
    }
  }

  function paintLandDeck() {
    if (!landCanvas || !landCtx || !box) return;
    if (state.fullscreen && typeof P.paintFullscreenOverlay === "function") {
      P.paintFullscreenOverlay(landCtx, {
        cfg: currentCfg(),
        box: box,
        hidden: !state.fsPadVisible
      }, pressed, stickDraw());
      return;
    }
    if (typeof P.paintLandscapeDeck !== "function") return;
    P.paintLandscapeDeck(landCtx, {
      cfg: currentCfg(),
      box: box,
      look: LOOKS[state.look] || LOOKS[0]
    }, pressed, stickDraw());
  }

  function applyBodyFill() {
    var lk = LOOKS[state.look] || LOOKS[0];
    var pal = P.getDeckPalette ? P.getDeckPalette(state.skin, lk) : (P.DECK_THEMES && P.DECK_THEMES[lk]);
    document.body.style.background = (pal && pal.bodyBot) || "#4c0ec4";
    document.body.classList.toggle("is-light-shell", !!(pal && pal.light));
    // 写入 modal CSS 变量，让弹窗面板跟随配色主题
    var root = document.documentElement;
    var m = (pal && pal.modal) || null;
    if (m) {
      root.style.setProperty("--modal-bg", m.bg);
      root.style.setProperty("--modal-border", m.border);
      root.style.setProperty("--modal-text", m.text);
      root.style.setProperty("--modal-sub", m.sub);
      root.style.setProperty("--modal-muted", m.muted);
      root.style.setProperty("--modal-surface", m.surface);
      root.style.setProperty("--modal-surfaceborder", m.surfaceBorder);
      root.style.setProperty("--modal-btn", m.btn);
      root.style.setProperty("--modal-btnborder", m.btnBorder);
      root.style.setProperty("--modal-btntext", m.btnText);
      root.style.setProperty("--modal-accent", m.accent);
      root.style.setProperty("--modal-accenttext", m.accentText);
      root.style.setProperty("--modal-closebg", m.closeBg);
      root.style.setProperty("--modal-closetext", m.closeText);
    } else {
      var vars = ["bg","border","text","sub","muted","surface","surfaceborder","btn","btnborder","btntext","accent","accenttext","closebg","closetext"];
      for (var vi = 0; vi < vars.length; vi++) root.style.removeProperty("--modal-" + vars[vi]);
    }
  }

  function resize() {
    var stage = $("stage");
    var play = $("play");

    if (state.fullscreen) {
      document.body.classList.add("is-fullscreen");
      var vw = document.documentElement.clientWidth || window.innerWidth || 390;
      var vh = document.documentElement.clientHeight || window.innerHeight || 700;
      var turn = vh > vw;
      document.body.classList.toggle("is-turn", turn);
      var app = $("app");
      var availW = turn ? vh : vw;
      var availH = turn ? vw : vh;
      if (turn && app) {
        app.style.width = Math.round(vh) + "px";
        app.style.height = Math.round(vw) + "px";
        app.style.left = Math.round(vw) + "px";
      } else if (app) {
        app.style.width = "";
        app.style.height = "";
        app.style.left = "";
      }
      stage.className = "is-fullscreen";
      stage.style.width = Math.round(availW) + "px";
      stage.style.height = Math.round(availH) + "px";
      stage.style.marginTop = "0px";

      var fsCfg = currentCfg();
      fsCfg.turnSafe = !!turn;
      box = (typeof M.fullscreenLayout === "function")
        ? M.fullscreenLayout(fsCfg, availW, availH, aspectOf())
        : {
          w: availW, h: availH, hits: [],
          screen: { x: 0, y: 0, w: availW, h: availH },
          dest: { x: 0, y: 0, w: availW, h: availH },
          view: "fullscreen"
        };
      var ox = box.screen.x, oy = box.screen.y, sw = box.screen.w, sh = box.screen.h;

      if (play) {
        play.style.width = Math.round(availW) + "px";
        play.style.height = Math.round(availH) + "px";
        play.style.marginLeft = "0px";
        play.style.marginTop = "0px";
      }
      if ($("band")) $("band").style.display = "none";
      if ($("deck-controls")) $("deck-controls").style.display = "none";

      var wrapFs = $("skin-wrap");
      if (wrapFs) {
        wrapFs.style.display = "";
        wrapFs.style.width = Math.round(availW) + "px";
        wrapFs.style.height = Math.round(availH) + "px";
        wrapFs.style.pointerEvents = state.fsPadVisible ? "auto" : "none";
      }

      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(2, Math.round(sw * dpr) & ~1);
      canvas.height = Math.max(2, Math.round(sh * dpr) & ~1);
      canvas.style.width = sw + "px";
      canvas.style.height = sh + "px";
      canvas.style.position = "absolute";
      canvas.style.left = ox + "px";
      canvas.style.top = oy + "px";
      canvas.style.borderRadius = "0px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (landCanvas && landCtx) {
        landCanvas.width = Math.round(availW * dpr);
        landCanvas.height = Math.round(availH * dpr);
        landCanvas.style.width = Math.round(availW) + "px";
        landCanvas.style.height = Math.round(availH) + "px";
        landCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        paintLandDeck();
      }
      syncFsPadBtn();
      paintFrame();
      return;
    }

    document.body.classList.remove("is-fullscreen");
    if ($("skin-wrap")) {
      $("skin-wrap").style.display = "";
      $("skin-wrap").style.pointerEvents = "";
    }
    canvas.style.borderRadius = "";

    var cfg = currentCfg();
    var land = cfg.view === "landscape";
    var vw = document.documentElement.clientWidth || window.innerWidth || 390;
    var vh = document.documentElement.clientHeight || window.innerHeight || 700;
    var turn = land && vh > vw;
    document.body.classList.toggle("is-land", land);
    document.body.classList.toggle("is-turn", turn);
    if ($("land-menu")) $("land-menu").hidden = true;
    var app = $("app");
    if (turn && app) {
      app.style.width = Math.round(vh) + "px";
      app.style.height = Math.round(vw) + "px";
      app.style.left = Math.round(vw) + "px";
    } else if (app) {
      app.style.width = "";
      app.style.height = "";
      app.style.left = "";
    }
    // 必须在测量 barHeight(land) 之前先清掉横屏/全屏残留在 #deck-controls 上的内联样式（如 padding:0），
    // 否则从横屏切回竖屏时会读到错误的纯按钮高度，导致 HOME 键被压进底栏四按钮里
    resetDeckControlsStyle();
    var barH = barHeight(land);
    stage.className = land ? "is-land" : "";
    var width = land ? (turn ? vh : vw) : vw;
    var height = land ? (turn ? vw : vh) : Math.max(480, vh);
    cfg.turnSafe = !!turn;
    cfg.botReserve = land ? Math.max(58, barH) : Math.max(54, barH);
    box = M.deltaLayout(cfg, width, height, aspectOf());
    // 横屏底部四按钮（存档/加速/设置/录制）精准对齐游戏屏幕黑框正下方；平板竖屏则居中收拢为舒适宽度
    var deckCtrlEl = $("deck-controls");
    var tbEl = $("toolbar");
    if (deckCtrlEl && tbEl) {
      if (land && box && box.bezel) {
        var barW = Math.max(228, Math.min(Math.round(box.bezel.w), Math.round(box.w - 32)));
        var barLeft = Math.round(box.bezel.x + (box.bezel.w - barW) / 2);
        var btnGap = barW >= 360 ? 12 : (barW >= 300 ? 9 : (barW >= 260 ? 7 : 5));
        deckCtrlEl.style.left = barLeft + "px";
        deckCtrlEl.style.right = "auto";
        deckCtrlEl.style.width = barW + "px";
        deckCtrlEl.style.bottom = (turn ? 10 : 12) + "px";
        deckCtrlEl.style.padding = "0";
        tbEl.style.maxWidth = "none";
        tbEl.style.width = "100%";
        tbEl.style.margin = "0";
        tbEl.style.gap = btnGap + "px";
        tbEl.style.gridColumnGap = btnGap + "px";
      } else if (!land && width >= 540) {
        tbEl.style.maxWidth = "440px";
        tbEl.style.margin = "0 auto";
      }
    }
    stage.style.width = Math.round(box.w) + "px";
    stage.style.height = Math.round(box.h) + "px";
    stage.style.marginTop = "0px";
    if (play && box.dest) {
      play.style.width = Math.round(box.dest.w) + "px";
      play.style.height = Math.round(box.dest.h) + "px";
      play.style.marginLeft = Math.round(box.dest.x) + "px";
      play.style.marginTop = Math.round(box.dest.y) + "px";
    }
    var bandEl = $("band");
    if (bandEl && box.band) {
      bandEl.style.display = "flex";
      bandEl.style.left = Math.round(box.band.x - box.dest.x) + "px";
      bandEl.style.top = Math.round(box.band.y - box.dest.y) + "px";
      bandEl.style.width = Math.round(box.band.w) + "px";
      bandEl.style.height = Math.round(box.band.h) + "px";
    }
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var sw = Math.max(2, box.screen.w);
    var sh = Math.max(2, box.screen.h);
    canvas.width = Math.max(2, Math.round(sw * dpr) & ~1);
    canvas.height = Math.max(2, Math.round(sh * dpr) & ~1);
    canvas.style.width = sw + "px";
    canvas.style.height = sh + "px";
    canvas.style.position = "absolute";
    canvas.style.left = Math.round(box.screen.x - box.dest.x) + "px";
    canvas.style.top = Math.round(box.screen.y - box.dest.y) + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    applyBodyFill();
    var wrap = $("skin-wrap");
    if (wrap && box.dest) {
      wrap.style.width = Math.round(box.dest.w) + "px";
      wrap.style.height = Math.round(box.dest.h) + "px";
    }
    if (landCanvas && landCtx && box.dest) {
      landCanvas.width = Math.round(box.dest.w * dpr);
      landCanvas.height = Math.round(box.dest.h * dpr);
      landCanvas.style.width = Math.round(box.dest.w) + "px";
      landCanvas.style.height = Math.round(box.dest.h) + "px";
      landCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintLandDeck();
    }
  }

  function aspectOf() {
    try {
      var v = core && core.video && core.video();
      if (v && v.w && v.h) return v.w / v.h;
    } catch (err) { /* 用 FC 比例 */ }
    return state.game === "sf2ce-cps1" ? 384 / 224 : 256 / 240;
  }

  function stickDraw() {
    var pid, item;
    for (pid in pointers) {
      item = pointers[pid];
      if (item.type === "stick" && item.vec) return { forStick: true, vec: item.vec };
    }
    if (floatStick) {
      return { floating: true, x: floatStick.x, y: floatStick.y, vec: floatStick.vec, forStick: true };
    }
    return null;
  }

  var recCompCanvas = null;

  function composeFullCanvas(scale, outCv) {
    var sc = scale || 1;
    var w = (box && box.dest && box.dest.w) || 390;
    var h = (box && box.dest && box.dest.h) || 844;
    var cv = outCv || document.createElement("canvas");
    var pw = Math.max(2, Math.round(w * sc) & ~1);
    var ph = Math.max(2, Math.round(h * sc) & ~1);
    if (cv.width !== pw || cv.height !== ph) {
      cv.width = pw;
      cv.height = ph;
    }
    var g = cv.getContext("2d");
    g.setTransform(sc, 0, 0, sc, 0, 0);
    var lk = LOOKS[state.look] || LOOKS[0];
    var pal = P.getDeckPalette ? P.getDeckPalette(state.skin, lk) : null;
    g.fillStyle = (pal && pal.bodyBot) || "#4c0ec4";
    g.fillRect(0, 0, w, h);

    if (landCanvas && landCanvas.width) {
      g.drawImage(landCanvas, 0, 0, w, h);
    }
    if (canvas && canvas.width && box && box.screen) {
      g.drawImage(canvas, box.screen.x, box.screen.y, box.screen.w, box.screen.h);
    }
    if (box && box.band) {
      var bx = box.band.x, by = box.band.y, bw = box.band.w, bh = box.band.h;
      var chipH = 26, chipY = by + (bh - chipH) / 2;
      // 左胶囊：横屏/竖屏
      g.save();
      g.beginPath();
      M.roundRectPath(g, bx, chipY, 64, chipH, 13);
      g.fillStyle = "rgba(255,255,255,0.08)";
      g.fill();
      g.strokeStyle = "rgba(255,255,255,0.22)";
      g.lineWidth = 1;
      g.stroke();
      g.fillStyle = "rgba(255,255,255,0.88)";
      g.font = "600 11px PingFang SC, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(state.view === "landscape" ? "竖屏" : "横屏", bx + 32, chipY + chipH / 2 + 0.5);
      // 右胶囊：配色 + 四色圆点
      var rx = bx + bw - 68;
      g.beginPath();
      M.roundRectPath(g, rx, chipY, 68, chipH, 13);
      g.fillStyle = "rgba(255,255,255,0.08)";
      g.fill();
      g.stroke();
      var dotColors = ["#ef4444", "#38bdf8", "#22c55e", "#facc15"];
      for (var di = 0; di < 4; di++) {
        g.beginPath();
        g.arc(rx + 14 + (di % 2) * 7, chipY + 9.5 + Math.floor(di / 2) * 7, 2.5, 0, Math.PI * 2);
        g.fillStyle = dotColors[di];
        g.fill();
      }
      g.fillStyle = "rgba(255,255,255,0.88)";
      g.fillText("配色", rx + 44, chipY + chipH / 2 + 0.5);
      g.restore();
    }
    return cv;
  }

  var silentAudioEl = null;
  var needAudioReviveAfterNote = false;

  function keepSilentAudioAlive() {
    if (state.muted || typeof document === "undefined" || !document.createElement) return;
    try {
      if (!silentAudioEl) {
        silentAudioEl = document.createElement("audio");
        silentAudioEl.setAttribute("playsinline", "");
        silentAudioEl.setAttribute("webkit-playsinline", "");
        silentAudioEl.loop = true;
        silentAudioEl.volume = 0.01;
        silentAudioEl.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
      }
      if (silentAudioEl.paused) {
        var p = silentAudioEl.play();
        if (p && typeof p.catch === "function") p.catch(function () {});
      }
    } catch (_) {}
  }

  function reviveHandheldAudio() {
    if (state.muted) return;
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}
    keepSilentAudioAlive();
    try {
      var mt = window.xhs && window.xhs.miniTool;
      if (mt && typeof mt.enableAudio === "function") mt.enableAudio();
    } catch (_) {}
    try {
      var ctxs = installedContexts();
      for (var i = 0; i < ctxs.length; i++) {
        var actx = ctxs[i];
        if (!actx || actx.state === "closed") continue;
        if (actx.state !== "running") {
          try { actx.resume().catch(function () {}); } catch (_) {}
        }
        try {
          var b = actx.createBuffer(1, 1, actx.sampleRate || 44100);
          var bs = actx.createBufferSource();
          bs.buffer = b;
          var g = ensureMuteNode(actx);
          if (g) {
            if (origAudioConnect) origAudioConnect.call(bs, g);
            else bs.connect(g);
          } else {
            bs.connect(actx.destination);
          }
          bs.start(0);
        } catch (_) {}
      }
    } catch (_) {}
    try {
      if (core && typeof core.activateAudio === "function") core.activateAudio();
      if (core && typeof core.resumeAudio === "function") core.resumeAudio();
    } catch (_) {}
  }

  function scheduleAudioRevive() {
    if (state.muted) return;
    reviveHandheldAudio();
    setTimeout(reviveHandheldAudio, 120);
    setTimeout(reviveHandheldAudio, 450);
    setTimeout(reviveHandheldAudio, 1100);
    setTimeout(reviveHandheldAudio, 2200);
  }

  function attachInternalAudioTrack(stream) {
    // 严格只抓 Web Audio 内部游戏原声，绝不调用麦克风，彻底杜绝外部环境音
    reviveHandheldAudio();
    try {
      var ctxs = installedContexts();
      for (var i = 0; i < ctxs.length; i++) {
        var actx = ctxs[i];
        if (!actx || typeof actx.createMediaStreamDestination !== "function") continue;
        if (!state.muted && actx.state && actx.state !== "running" && typeof actx.resume === "function") {
          try { actx.resume().catch(function () {}); } catch (_) {}
        }
        var gNode = ensureMuteNode(actx);
        if (gNode) {
          var existingTrks = (actx.__ggRecDest && actx.__ggRecDest.stream) ? actx.__ggRecDest.stream.getAudioTracks() : null;
          var hasLiveTrack = existingTrks && existingTrks.length && existingTrks[0].readyState === "live";
          if (!hasLiveTrack) {
            if (actx.__ggRecDest) {
              try { gNode.disconnect(actx.__ggRecDest); } catch (_) {}
            }
            actx.__ggRecDest = actx.createMediaStreamDestination();
            if (origAudioConnect) origAudioConnect.call(gNode, actx.__ggRecDest);
            else gNode.connect(actx.__ggRecDest);
            // 挂载极微弱保活信号，防止游戏静音帧期间音频轨断流导致 MediaRecorder 锁死首帧
            if (!actx.__ggSilenceOsc) {
              try {
                var osc = actx.createOscillator();
                var sg = actx.createGain();
                sg.gain.value = 0.0001;
                if (origAudioConnect) {
                  origAudioConnect.call(osc, sg);
                  origAudioConnect.call(sg, actx.__ggRecDest);
                } else {
                  osc.connect(sg);
                  sg.connect(actx.__ggRecDest);
                }
                osc.start(0);
                actx.__ggSilenceOsc = osc;
              } catch (_) {}
            }
            existingTrks = actx.__ggRecDest.stream.getAudioTracks();
          }
          if (existingTrks && existingTrks.length && existingTrks[0].readyState === "live") {
            stream.addTrack(existingTrks[0]);
            return true;
          }
        }
      }
    } catch (e1) {}
    try {
      if (!state.muted && core && typeof core.connectRecordingAudio === "function") {
        var cTrack = core.connectRecordingAudio();
        if (cTrack && cTrack.readyState !== "ended") {
          stream.addTrack(cTrack);
          return true;
        }
      }
    } catch (e2) {}
    return false;
  }

  var zapperFx = null;
  var zapperPtr = null;
  var lastShotSeq = 0;

  var gyroListening = false;
  var gyroMode = ""; // "xhs" | "web"
  var xhsGyroCbBound = false;
  var gyroLastTs = 0;
  var gyroHasEvent = false;
  var gyroNeedCalib = true;
  var gyroBaseRoll = 0;
  var gyroBasePitch = 0;
  var gyroSmoothRoll = 0;
  var gyroSmoothPitch = 0;
  var gyroAnchorX = 0.5;
  var gyroAnchorY = 0.42;
  var gyroProbeTimer = null;

  function getUiAngle() {
    var scrAngle = (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === "number")
      ? window.screen.orientation.angle
      : (typeof window.orientation === "number" ? window.orientation : 0);
    var turnOffset = document.body.classList.contains("is-turn") ? 90 : 0;
    return (((scrAngle + turnOffset) % 360) + 360) % 360;
  }

  function angleDiffDeg(a, b) {
    var d = a - b;
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    return d;
  }

  function syncGyroAnchorToAim() {
    if (!state.gyroOn || !core || typeof core.getAim !== "function") return;
    var aim = core.getAim();
    if (!aim) return;
    gyroAnchorX = aim.x;
    gyroAnchorY = aim.y;
    gyroBaseRoll = gyroSmoothRoll;
    gyroBasePitch = gyroSmoothPitch;
  }

  function calibrateGyro(silent) {
    gyroNeedCalib = true;
    gyroLastTs = 0;
    gyroAnchorX = 0.5;
    gyroAnchorY = 0.42;
    if (core && typeof core.setAim === "function") {
      try { core.setAim(0.5, 0.42); } catch (_) {}
    }
    if (!silent) toast("狙击准星已校准归中");
  }

  function syncGyroUI() {
    var hasZapper = !!(core && typeof core.zapper === "function");
    var mid = $("band-mid");
    if (mid) mid.hidden = !hasZapper;
    var chipGyro = $("chip-gyro");
    if (chipGyro) {
      chipGyro.classList.toggle("is-on", !!state.gyroOn);
      var ico = chipGyro.querySelector(".chip-ico");
      var icoHtml = ico ? ico.outerHTML : "";
      chipGyro.innerHTML = icoHtml + (state.gyroOn ? "重力:开" : "重力瞄准");
    }
    var chipCalib = $("chip-calib");
    if (chipCalib) chipCalib.hidden = !(hasZapper && state.gyroOn);

    var fsGyro = $("btn-fs-gyro");
    if (fsGyro) {
      fsGyro.hidden = !hasZapper;
      fsGyro.classList.toggle("is-on", !!state.gyroOn);
      fsGyro.textContent = state.gyroOn ? "重力:开" : "重力瞄准";
    }
    var fsCalib = $("btn-fs-calib");
    if (fsCalib) fsCalib.hidden = !(hasZapper && state.gyroOn);

    var rowGyro = $("row-gyro");
    if (rowGyro) rowGyro.hidden = !hasZapper;
    var rowGyroInv = $("row-gyro-inv");
    if (rowGyroInv) rowGyroInv.hidden = !hasZapper;
    var btnSetCalib = $("btn-set-calib");
    if (btnSetCalib) btnSetCalib.hidden = !(hasZapper && state.gyroOn);
    if ($("sw-gyro")) $("sw-gyro").classList.toggle("is-on", !!state.gyroOn);
    if ($("sw-gyro-inv")) $("sw-gyro-inv").classList.toggle("is-on", !!state.gyroInvY);
  }

  // 小红书 9.50+ 容器原生陀螺仪回调（单位：rad/s）
  function onXhsGyroChange(res) {
    if (!state.gyroOn || gyroMode !== "xhs" || !core || typeof core.setAim !== "function") return;
    if (!res) return;
    var rx = Number(res.x);
    var ry = Number(res.y);
    var rz = Number(res.z);
    if (!isFinite(rx) && !isFinite(ry) && !isFinite(rz)) return;
    rx = isFinite(rx) ? rx : 0;
    ry = isFinite(ry) ? ry : 0;
    rz = isFinite(rz) ? rz : 0;
    gyroHasEvent = true;

    var now = Date.now();
    var dt = gyroLastTs ? Math.min(0.08, Math.max(0.005, (now - gyroLastTs) / 1000)) : 0.02;
    gyroLastTs = now;

    if (zapperPtr !== null || (typeof core.isAimMoving === "function" && core.isAimMoving())) {
      return;
    }

    var uiAngle = getUiAngle();
    var pitchRate, yawRate;
    if (uiAngle === 90) {
      pitchRate = -ry;
      yawRate = -(rx * 0.72 + rz * 0.65);
    } else if (uiAngle === 180) {
      pitchRate = -rx;
      yawRate = -(-ry * 0.72 + rz * 0.65);
    } else if (uiAngle === 270) {
      pitchRate = ry;
      yawRate = -(-rx * 0.72 + rz * 0.65);
    } else {
      pitchRate = rx;
      yawRate = -(ry * 0.72 + rz * 0.65);
    }

    if (Math.abs(yawRate) < 0.025) yawRate = 0;
    if (Math.abs(pitchRate) < 0.025) pitchRate = 0;
    if (yawRate === 0 && pitchRate === 0) return;

    var SENS_X = 2.4;
    var SENS_Y = 2.2;
    var cur = (typeof core.getAim === "function") ? core.getAim() : { x: 0.5, y: 0.42 };
    var nx = Math.max(0, Math.min(1, cur.x + yawRate * dt * SENS_X));
    var ny = Math.max(0, Math.min(1, cur.y + (state.gyroInvY ? pitchRate : -pitchRate) * dt * SENS_Y));
    try { core.setAim(nx, ny); } catch (_) {}
  }

  function onDeviceOrientation(ev) {
    if (!state.gyroOn || gyroMode !== "web" || !core || typeof core.setAim !== "function") return;
    if (ev.beta === null || ev.beta === undefined || ev.gamma === null || ev.gamma === undefined) return;
    gyroHasEvent = true;

    // 转成设备本地系下的地球向上单位向量 (ux, uy, uz)，彻底规避 90 度万向锁跳变
    var b = ev.beta * Math.PI / 180;
    var g = ev.gamma * Math.PI / 180;
    var ux = -Math.sin(g) * Math.cos(b);
    var uy = Math.sin(b);
    var uz = Math.cos(g) * Math.cos(b);

    var uiAngle = getUiAngle();
    var uiUx, uiUy;
    if (uiAngle === 90) {
      uiUx = -uy; uiUy = ux;
    } else if (uiAngle === 180) {
      uiUx = -ux; uiUy = -uy;
    } else if (uiAngle === 270) {
      uiUx = uy; uiUy = -ux;
    } else {
      uiUx = ux; uiUy = uy;
    }

    var rollDeg = Math.atan2(-uiUx, Math.hypot(uiUy, uz)) * 180 / Math.PI;
    var pitchDeg = Math.atan2(uiUy, uz) * 180 / Math.PI;

    if (gyroNeedCalib) {
      gyroNeedCalib = false;
      gyroSmoothRoll = rollDeg;
      gyroSmoothPitch = pitchDeg;
      gyroBaseRoll = rollDeg;
      gyroBasePitch = pitchDeg;
      return;
    }

    // 若玩家正在用点屏或方向键/摇杆主动移动准星，不抢占并实时重锚
    if (zapperPtr !== null || (typeof core.isAimMoving === "function" && core.isAimMoving())) {
      gyroSmoothRoll = rollDeg;
      gyroSmoothPitch = pitchDeg;
      syncGyroAnchorToAim();
      return;
    }

    gyroSmoothRoll += angleDiffDeg(rollDeg, gyroSmoothRoll) * 0.34;
    gyroSmoothPitch += angleDiffDeg(pitchDeg, gyroSmoothPitch) * 0.34;

    var dRoll = angleDiffDeg(gyroSmoothRoll, gyroBaseRoll);
    var dPitch = angleDiffDeg(gyroSmoothPitch, gyroBasePitch);

    var RANGE_X = 16;
    var RANGE_Y = 14;
    var rawX = gyroAnchorX + dRoll / RANGE_X;
    if (rawX > 1) { gyroAnchorX -= (rawX - 1); rawX = 1; }
    else if (rawX < 0) { gyroAnchorX -= rawX; rawX = 0; }

    var rawY = gyroAnchorY + (state.gyroInvY ? dPitch : -dPitch) / RANGE_Y;
    if (rawY > 1) { gyroAnchorY -= (rawY - 1); rawY = 1; }
    else if (rawY < 0) { gyroAnchorY -= rawY; rawY = 0; }

    try { core.setAim(rawX, rawY); } catch (_) {}
  }

  function enableGyro(silent) {
    if (!core || typeof core.zapper !== "function") return;
    var mt = window.xhs && window.xhs.miniTool;

    // 1. 优先使用小红书容器原生陀螺仪 API (9.50+)
    if (mt && typeof mt.startGyroscope === "function" && typeof mt.onGyroscopeChange === "function") {
      state.gyroOn = true;
      gyroMode = "xhs";
      gyroHasEvent = false;
      gyroLastTs = 0;
      gyroListening = true;
      if (!xhsGyroCbBound) {
        xhsGyroCbBound = true;
        try { mt.onGyroscopeChange(onXhsGyroChange); } catch (_) {}
      }
      syncGyroUI();
      savePrefs();

      var settled = false;
      var onStartOk = function () {
        if (settled) return;
        settled = true;
        if (!silent) toast("重力瞄准已开，晃动瞄准，按A/B开枪");
      };
      var onStartFail = function () {
        if (settled) return;
        settled = true;
        disableGyro(true);
        if (!silent) toast("陀螺仪启动失败，请用摇杆或点屏瞄准");
      };

      try {
        var ret = mt.startGyroscope({
          interval: "game",
          success: onStartOk,
          fail: onStartFail
        });
        if (ret && typeof ret.then === "function") {
          ret.then(onStartOk, onStartFail);
        }
      } catch (e0) {
        onStartFail();
        return;
      }

      if (gyroProbeTimer) clearTimeout(gyroProbeTimer);
      gyroProbeTimer = setTimeout(function () {
        if (state.gyroOn && gyroMode === "xhs" && !gyroHasEvent && !silent) {
          toast("未收到陀螺仪数据，可用摇杆或点屏瞄准");
        }
      }, 1500);
      return;
    }

    // 2. 普通浏览器环境降级走 W3C DeviceOrientationEvent
    var startWebListen = function () {
      state.gyroOn = true;
      gyroMode = "web";
      gyroHasEvent = false;
      gyroNeedCalib = true;
      var curAim = (typeof core.getAim === "function") ? core.getAim() : { x: 0.5, y: 0.42 };
      gyroAnchorX = curAim.x;
      gyroAnchorY = curAim.y;
      if (!gyroListening) {
        gyroListening = true;
        window.addEventListener("deviceorientation", onDeviceOrientation, true);
      }
      syncGyroUI();
      savePrefs();
      if (gyroProbeTimer) clearTimeout(gyroProbeTimer);
      gyroProbeTimer = setTimeout(function () {
        if (state.gyroOn && !gyroHasEvent && !silent) {
          toast(mt ? "当前客户端暂不支持陀螺仪，请用摇杆或点屏" : "未检测到重力传感器数据，可用摇杆或点屏瞄准");
        }
      }, 1200);
      if (!silent) toast("重力瞄准已开，按A/B开枪");
    };

    if (typeof DeviceOrientationEvent === "undefined") {
      if (!silent) toast("当前环境不支持重力感应");
      return;
    }
    if (typeof DeviceOrientationEvent.requestPermission === "function") {
      if (silent) {
        state.gyroOn = false;
        syncGyroUI();
        return;
      }
      DeviceOrientationEvent.requestPermission().then(function (res) {
        if (res === "granted") {
          startWebListen();
        } else {
          state.gyroOn = false;
          syncGyroUI();
          savePrefs();
          toast("需要允许动作与方向权限才能用重力瞄准");
        }
      }, function () {
        state.gyroOn = false;
        syncGyroUI();
        savePrefs();
        toast("重力感应权限受限，请用摇杆或点屏");
      });
    } else {
      startWebListen();
    }
  }

  function disableGyro(silent) {
    state.gyroOn = false;
    if (gyroProbeTimer) { clearTimeout(gyroProbeTimer); gyroProbeTimer = null; }
    if (gyroListening) {
      gyroListening = false;
      if (gyroMode === "xhs") {
        var mt = window.xhs && window.xhs.miniTool;
        if (mt) {
          try { if (typeof mt.stopGyroscope === "function") mt.stopGyroscope(); } catch (_) {}
          if (typeof mt.offGyroscopeChange === "function") {
            try { mt.offGyroscopeChange(onXhsGyroChange); xhsGyroCbBound = false; } catch (_) {}
          }
        }
      } else {
        window.removeEventListener("deviceorientation", onDeviceOrientation, true);
      }
    }
    gyroMode = "";
    syncGyroUI();
    savePrefs();
    if (!silent) toast("重力瞄准已关闭");
  }

  function toggleGyro() {
    if (state.gyroOn) disableGyro(false);
    else enableGyro(false);
  }

  function gameViewportRect() {
    if (!box || !box.screen) return null;
    var w = Math.max(1, Math.round(box.screen.w));
    var h = Math.max(1, Math.round(box.screen.h));
    var ga = aspectOf() || (256 / 240);
    var sa = w / h;
    var dx = 0, dy = 0, dw = w, dh = h;
    if (Math.abs(sa - ga) / ga > 0.035) {
      if (sa > ga) {
        dh = h; dw = Math.round(h * ga); dx = Math.round((w - dw) / 2);
      } else {
        dw = w; dh = Math.round(w / ga); dy = Math.round((h - dh) / 2);
      }
    }
    return { w: w, h: h, dx: dx, dy: dy, dw: dw, dh: dh };
  }

  function screenToNorm(ev) {
    if (!canvas) return null;
    var vp = gameViewportRect();
    if (!vp) return null;
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    var px, py;
    if (document.body.classList.contains("is-turn")) {
      px = ((ev.clientY - rect.top) / rect.height) * vp.w;
      py = ((rect.right - ev.clientX) / rect.width) * vp.h;
    } else {
      px = ((ev.clientX - rect.left) / rect.width) * vp.w;
      py = ((ev.clientY - rect.top) / rect.height) * vp.h;
    }
    var nx = Math.max(0, Math.min(1, (px - vp.dx) / (vp.dw || 1)));
    var ny = Math.max(0, Math.min(1, (py - vp.dy) / (vp.dh || 1)));
    return { nx: nx, ny: ny, px: vp.dx + nx * vp.dw, py: vp.dy + ny * vp.dh };
  }

  function syncZapperScreen() {
    if (!canvas) return;
    var hasZapper = !!(core && typeof core.zapper === "function");
    canvas.style.pointerEvents = hasZapper ? "auto" : "none";
    syncGyroUI();
    if (hasZapper && core && typeof core.getAim === "function") {
      try { lastShotSeq = core.getAim().shotSeq || 0; } catch (_) {}
    }
    if (hasZapper && state.gyroOn && !gyroListening) {
      enableGyro(true);
    }
    if (!hasZapper || canvas.dataset.zapperBound) return;
    canvas.dataset.zapperBound = "1";

    var onScrDown = function (ev) {
      if (!core || typeof core.zapper !== "function") return;
      if (ev.cancelable) ev.preventDefault();
      coreCall("activateAudio");
      var pt = screenToNorm(ev);
      if (!pt) return;
      zapperPtr = ev.pointerId != null ? ev.pointerId : "touch";
      zapperFx = { px: pt.px, py: pt.py, at: Date.now(), until: Date.now() + 240 };
      buzz();
      try { core.zapper(pt.nx, pt.ny, true); } catch (_) {}
      syncGyroAnchorToAim();
    };
    var onScrMove = function (ev) {
      if (zapperPtr === null) return;
      if (ev.pointerId != null && ev.pointerId !== zapperPtr) return;
      if (ev.cancelable) ev.preventDefault();
      var pt = screenToNorm(ev);
      if (!pt) return;
      try {
        if (typeof core.zapperAim === "function") core.zapperAim(pt.nx, pt.ny);
      } catch (_) {}
      syncGyroAnchorToAim();
    };
    var onScrUp = function (ev) {
      if (ev.pointerId != null && zapperPtr !== null && ev.pointerId !== zapperPtr) return;
      zapperPtr = null;
      var pt = screenToNorm(ev);
      var curAim = (core && typeof core.getAim === "function") ? core.getAim() : { x: 0.5, y: 0.42 };
      try {
        core.zapper(pt ? pt.nx : curAim.x, pt ? pt.ny : curAim.y, false);
      } catch (_) {}
      syncGyroAnchorToAim();
    };

    if (window.PointerEvent) {
      canvas.addEventListener("pointerdown", onScrDown);
      canvas.addEventListener("pointermove", onScrMove);
      canvas.addEventListener("pointerup", onScrUp);
      canvas.addEventListener("pointercancel", onScrUp);
    } else {
      canvas.addEventListener("touchstart", function (ev) {
        if (ev.changedTouches && ev.changedTouches[0]) onScrDown(asPointer(ev, ev.changedTouches[0]));
      }, { passive: false });
      canvas.addEventListener("touchmove", function (ev) {
        if (ev.changedTouches && ev.changedTouches[0]) onScrMove(asPointer(ev, ev.changedTouches[0]));
      }, { passive: false });
      canvas.addEventListener("touchend", function (ev) {
        if (ev.changedTouches && ev.changedTouches[0]) onScrUp(asPointer(ev, ev.changedTouches[0]));
      });
      canvas.addEventListener("touchcancel", function (ev) {
        if (ev.changedTouches && ev.changedTouches[0]) onScrUp(asPointer(ev, ev.changedTouches[0]));
      });
    }
  }

  function drawZapperCrosshair() {
    if (!core || typeof core.zapper !== "function" || !ctx) return;
    var vp = gameViewportRect();
    if (!vp) return;
    var aim = (typeof core.getAim === "function") ? core.getAim() : { x: 0.5, y: 0.42, firing: false, shotSeq: 0 };
    var cx = vp.dx + aim.x * vp.dw;
    var cy = vp.dy + aim.y * vp.dh;

    if (aim.shotSeq && aim.shotSeq !== lastShotSeq) {
      lastShotSeq = aim.shotSeq;
      zapperFx = { px: cx, py: cy, at: Date.now(), until: Date.now() + 240 };
    }

    var scrRadius = state.fullscreen ? 0 : 14;
    ctx.save();
    ctx.beginPath();
    if (scrRadius > 0 && typeof ctx.roundRect === "function") {
      ctx.roundRect(0, 0, vp.w, vp.h, scrRadius);
    } else {
      M.roundRectPath(ctx, 0, 0, vp.w, vp.h, scrRadius);
    }
    ctx.clip();

    // 1. 常驻狙击十字准星（黑描边 + 高亮内线 + 红心点，蓝天/草地/黑屏全高对比可见）
    var r = Math.max(9, Math.round(Math.min(vp.dw, vp.dh) * 0.044));
    var gap = 4;
    var arm = r + 6;
    var strokeCross = function (color, lw) {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.moveTo(cx - arm, cy);
      ctx.lineTo(cx - gap, cy);
      ctx.moveTo(cx + gap, cy);
      ctx.lineTo(cx + arm, cy);
      ctx.moveTo(cx, cy - arm);
      ctx.lineTo(cx, cy - gap);
      ctx.moveTo(cx, cy + gap);
      ctx.lineTo(cx, cy + arm);
      ctx.stroke();
    };
    ctx.lineCap = "round";
    strokeCross("rgba(0, 0, 0, 0.78)", 3.2);
    strokeCross(aim.firing ? "#ff4d4f" : "#ffffff", 1.6);

    ctx.beginPath();
    ctx.arc(cx, cy, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = "#ff2d20";
    ctx.fill();
    ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // 2. 开枪瞬间后坐力扩散脉冲环
    if (zapperFx) {
      var now = Date.now();
      if (now < zapperFx.until) {
        var prog = (now - zapperFx.at) / 240;
        var alpha = Math.max(0, 1 - prog);
        var fxR = r + 2 + prog * 14;
        ctx.strokeStyle = "rgba(255, 59, 48, " + alpha.toFixed(2) + ")";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(zapperFx.px, zapperFx.py, fxR, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        zapperFx = null;
      }
    }
    ctx.restore();
  }

  var inlineCoreReady = false;

  function frameDraw() {
    try { pollGamepad(); } catch (_) {}
    if (inlineCoreReady && window.HANDHELD_INLINE && core && typeof core.tick === "function") {
      try { core.tick(); } catch (err0) {}
    }
    var src = null;
    try { src = core && core.source && core.source(); } catch (err) { src = null; }
    if (src && src.width) picture = src;
    if (!box) resize();
    try { paintFrame(); } catch (err) { /* 一帧失败不能把循环停掉 */ }
    try { drawZapperCrosshair(); } catch (_) {}
    if (recorder && state.recMode === "full" && recCompCanvas) {
      try { composeFullCanvas(1, recCompCanvas); } catch (err2) {}
    }
    requestAnimationFrame(frameDraw);
  }

  function paintFrame() {
    P.paint(ctx, {
      cfg: currentCfg(),
      box: box,
      game: picture,
      filter: state.filter || "raw",
      skinImage: skinImage(box.file),
      held: state.held,
      status: core ? "等待画面" : "正在打开游戏"
    }, pressed, stickDraw());
  }

  function applyLook() {
    applyBodyFill();
    var i;
    for (i = 0; i < LOOKS.length; i++) document.body.classList.remove(LOOKS[i]);
    document.body.classList.add(LOOKS[state.look] || LOOKS[0]);
    if (box && box.customLand) paintLandDeck();
  }


  var recorder = null, recChunks = [], recStartAt = 0, recTimer = null, recBytes = 0, recBtn = null;
  var recBusy = false, recCurrentStream = null;

  function cleanupMediaStream() {
    if (recCurrentStream) {
      try {
        recCurrentStream.getTracks().forEach(function (t) {
          // 仅停止每次 captureStream 新建的视频轨，严禁 stop() 共享的 WebAudio 音轨（否则第二次录屏静音）
          if (t && t.kind === "video") {
            try { t.stop(); } catch (_) {}
          }
        });
      } catch (_) {}
      recCurrentStream = null;
    }
  }

  function recMime() {
    var list = [
      "video/mp4;codecs=avc1.42E01E",
      "video/mp4;codecs=avc1,mp4a.40.2",
      "video/mp4",
      "video/webm;codecs=vp8,opus",
      "video/webm;codecs=vp8",
      "video/webm"
    ];
    var i;
    if (!window.MediaRecorder || typeof window.MediaRecorder.isTypeSupported !== "function") return "";
    for (i = 0; i < list.length; i++) if (window.MediaRecorder.isTypeSupported(list[i])) return list[i];
    return "";
  }

  function downloadBlob(blob, name) {
    var objUrl = "";
    try {
      objUrl = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = objUrl;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast("已保存 " + name);
    } catch (err) {
      toast("存不下来");
    } finally {
      if (objUrl) {
        setTimeout(function () {
          try { URL.revokeObjectURL(objUrl); } catch (_) {}
        }, 10000);
      }
    }
  }

  var lastTempVideoPath = "";

  function cleanupTempFile(mt, filePath) {
    if (!filePath) return;
    try {
      if (mt && typeof mt.removeTempFile === "function") {
        Promise.resolve(mt.removeTempFile({ filePath: filePath })).catch(function () {});
        return;
      }
      if (mt && typeof mt.removeSavedFile === "function") {
        Promise.resolve(mt.removeSavedFile({ filePath: filePath })).catch(function () {});
        return;
      }
      var xhsApi = window.xhs;
      if (xhsApi && typeof xhsApi.getFileSystemManager === "function") {
        var fs = xhsApi.getFileSystemManager();
        if (fs && typeof fs.unlink === "function") {
          fs.unlink({ filePath: filePath, fail: function () {} });
        }
      }
    } catch (_) {}
  }

  function writeTempFile(mt, dataUrl, suffix) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var ok = function (r) { if (!done) { done = true; resolve(r); } };
      var fail = function (e) { if (!done) { done = true; reject(e); } };
      try {
        var sfx = suffix || ".mp4";
        var req = { data: dataUrl, fileType: sfx, suffix: sfx, success: ok, fail: fail };
        var ret = mt.writeTempFile(req);
        if (ret && typeof ret.then === "function") ret.then(ok, fail);
      } catch (err) { fail(err); }
    });
  }

  function publishVideo(blob, secs) {
    recBusy = true;
    recLabel("处理中…", false);
    var mt = window.xhs && window.xhs.miniTool;
    var cfg = window.GGEMU_CONFIG || {};
    var gameLabel = cfg.gameName || cfg.title || "掌机游戏";
    var finish = function (msg) {
      recBusy = false;
      recLabel("录制", false);
      if (msg) toast(msg);
    };
    if (!mt || typeof mt.writeTempFile !== "function" || typeof mt.postNote !== "function") {
      finish("录好了 " + secs + " 秒");
      downloadBlob(blob, gameLabel + "-" + secs + "s.webm");
      return;
    }
    if (lastTempVideoPath) {
      cleanupTempFile(mt, lastTempVideoPath);
      lastTempVideoPath = "";
    }
    var title = String(cfg.shareTitle || (gameLabel + "还是当年的味，玩过吗")).slice(0, 20);
    var content = String(cfg.shareContent || (
      "翻出当年玩《" + gameLabel + "》的手感，点开瞬间就回到放学抢手柄的时候了。\n\n" +
      "原版关卡和配乐都在手机上跑起来了，实录这段 " + secs + " 秒操作给你看看节奏感！\n\n" +
      "你们当年卡在《" + gameLabel + "》第几关？评论区聊聊！\n\n" +
      "#小红书小工具 #怀旧游戏 #经典游戏 #童年回忆 #复古掌机 #Alex游戏百宝箱"
    )).slice(0, 1000);
    toast("正在生成视频…");
    var fr = new FileReader();
    fr.onerror = function () {
      finish("视频读取失败");
    };
    fr.onloadend = function () {
      if (!fr.result) {
        finish("视频转码失败");
        return;
      }
      var writtenPath = "";
      var videoSuffix = (blob && blob.type && blob.type.indexOf("webm") >= 0 && blob.type.indexOf("mp4") < 0) ? ".webm" : ".mp4";
      writeTempFile(mt, fr.result, videoSuffix).then(function (r) {
        writtenPath = (r && (r.filePath || r.tempFilePath)) || "";
        if (!writtenPath) throw new Error("没有拿到视频文件");
        lastTempVideoPath = writtenPath;
        return new Promise(function (resolve, reject) {
          var done = false;
          var ok = function (res) { if (!done) { done = true; resolve(res); } };
          var fail = function (err) { if (!done) { done = true; reject(err); } };
          try {
            var ret = mt.postNote({
              title: title,
              content: content,
              pageType: "video_publish",
              mediaInfo: { video_resources: { video_url: writtenPath } },
              success: ok,
              fail: fail
            });
            if (ret && typeof ret.then === "function") ret.then(ok, fail);
            else if (!ret) ok();
          } catch (err) {
            fail(err);
          }
        });
      }).then(function () {
        finish("即将打开发布页");
        needAudioReviveAfterNote = true;
        scheduleAudioRevive();
        var p = writtenPath;
        setTimeout(function () {
          cleanupTempFile(mt, p);
          if (lastTempVideoPath === p) lastTempVideoPath = "";
        }, 15000);
      }, function (err) {
        console.error(err);
        if (writtenPath) {
          cleanupTempFile(mt, writtenPath);
          if (lastTempVideoPath === writtenPath) lastTempVideoPath = "";
        }
        finish("发布失败：" + ((err && (err.errMsg || err.message)) || "写入超时"));
        needAudioReviveAfterNote = true;
        scheduleAudioRevive();
      });
    };
    fr.readAsDataURL(blob);
  }

  var recFallbackTimer = null;

  function stopRecord() {
    if (recTimer) { clearTimeout(recTimer); recTimer = null; }
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch (_) {}
      if (!recFallbackTimer) {
        recFallbackTimer = setTimeout(function () {
          recFallbackTimer = null;
          if (recorder && typeof recorder._finalizeFallback === "function") {
            recorder._finalizeFallback();
          }
        }, 1200);
      }
    }
  }

  function recLabel(text, on) {
    if (!recBtn) return;
    recBtn.textContent = text;
    recBtn.classList.toggle("is-on", !!on);
  }

  function toggleRecord(btn) {
    if (btn) recBtn = btn;
    if (recBusy) {
      toast("视频处理中，请稍候");
      return;
    }
    if (recorder) { stopRecord(); return; }
    if (!canvas || !canvas.captureStream || !window.MediaRecorder) {
      toast("这个容器不支持录屏");
      return;
    }
    try {
      cleanupMediaStream();
      var mime = recMime();
      var isFull = state.recMode === "full";
      var opts = { videoBitsPerSecond: isFull ? 1600000 : 1100000, audioBitsPerSecond: 96000 };
      if (mime) opts.mimeType = mime;
      recChunks = [];
      recBytes = 0;
      var targetCv = canvas;
      if (isFull) {
        recCompCanvas = composeFullCanvas(1, recCompCanvas);
        targetCv = recCompCanvas;
      }
      var stream = targetCv.captureStream(30);
      var videoTrack = stream.getVideoTracks ? stream.getVideoTracks()[0] : null;
      if (!videoTrack) {
        toast("无法获取画面流");
        return;
      }
      var audioHostStream = (typeof MediaStream === "function") ? new MediaStream() : stream;
      attachInternalAudioTrack(audioHostStream);
      var audioTrack = audioHostStream !== stream && audioHostStream.getAudioTracks ? audioHostStream.getAudioTracks()[0] : null;
      if (audioTrack && typeof stream.addTrack === "function") {
        try { stream.addTrack(audioTrack); } catch (_) {}
      }
      recCurrentStream = stream;
      try {
        recorder = new MediaRecorder(stream, opts);
      } catch (_) {
        recorder = new MediaRecorder(stream);
      }
      recorder.ondataavailable = function (ev) {
        if (ev.data && ev.data.size) { recChunks.push(ev.data); recBytes += ev.data.size; }
        if (recBytes > 33554432) { toast("画面太复杂，提前收尾"); stopRecord(); }
      };
      var finalizeRecord = function () {
        if (!recorder) return;
        var curRec = recorder;
        recorder = null;
        if (recTimer) { clearTimeout(recTimer); recTimer = null; }
        if (recFallbackTimer) { clearTimeout(recFallbackTimer); recFallbackTimer = null; }
        cleanupMediaStream();
        var secs = Math.max(1, Math.round((Date.now() - recStartAt) / 1000));
        var blob = new Blob(recChunks, { type: (curRec && curRec.mimeType || mime || "video/webm").split(";")[0] });
        if (!blob.size) {
          recBusy = false;
          recLabel("录制", false);
          toast("没录到画面");
          return;
        }
        publishVideo(blob, secs);
      };
      recorder._finalizeFallback = finalizeRecord;
      recorder.onstop = finalizeRecord;
      var actualMime = (recorder && recorder.mimeType) || mime || "";
      if (actualMime.indexOf("mp4") >= 0) {
        recorder.start();
      } else {
        recorder.start(500);
      }
      recStartAt = Date.now();
      recTimer = setTimeout(stopRecord, 59000);
      recLabel("录制中", true);
      toast((isFull ? "开始整机录屏" : "开始游戏录屏") + "，最长 59 秒");
      var tick = function () {
        if (!recorder) return;
        var left = Math.max(0, 59 - Math.floor((Date.now() - recStartAt) / 1000));
        recLabel("录制 " + left + "s", true);
        setTimeout(tick, 1000);
      };
      setTimeout(tick, 1000);
    } catch (err) {
      recorder = null;
      recBusy = false;
      cleanupMediaStream();
      recLabel("录制", false);
      toast("录屏没起来");
    }
  }

  var SLOT_N = 3;

  function romId() {
    var c = window.GGEMU_CONFIG;
    return (c && (c.romId || c.title || c.gameId)) || "handheld-preview";
  }

  function compressState(raw) {
    try {
      if (window.LZString && typeof window.LZString.compressToBase64 === "function") {
        return { z: 1, data: window.LZString.compressToBase64(raw) };
      }
    } catch (err) {}
    return { z: 0, data: raw };
  }

  function decompressState(obj) {
    if (!obj) return "";
    if (obj.z) {
      try { return window.LZString.decompressFromBase64(obj.data) || ""; } catch (err) { return ""; }
    }
    return obj.data || "";
  }

  function readSlot(n) {
    var raw;
    try { raw = localStorage.getItem(slotKey(n)); } catch (err) { raw = ""; }
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (err) { return { v: 2, z: 0, data: raw, t: 0 }; }
  }

  function slotKey(n) { return "ggemu_slot_" + romId() + "_" + n; }
  function slotMetaKey() { return "ggemu_slots_" + romId(); }

  function slotMeta() {
    var raw;
    try { raw = localStorage.getItem(slotMetaKey()); } catch (err) { raw = ""; }
    if (!raw) return {};
    try { return JSON.parse(raw) || {}; } catch (err) { return {}; }
  }

  function stamp(ts) {
    var d = new Date(ts);
    var p = function (v) { return (v < 10 ? "0" : "") + v; };
    return p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function renderSlots() {
    var meta = slotMeta();
    var rows = document.querySelectorAll("#save-sheet .slot");
    var i;
    for (i = 0; i < rows.length; i++) {
      var n = rows[i].getAttribute("data-slot");
      var info = meta[n];
      var m = rows[i].querySelector(".slot-meta");
      if (m) m.textContent = info && info.t ? "保存于 " + stamp(info.t) : "空";
      var has = !!(info && info.t);
      var load = rows[i].querySelector('[data-tool="load' + n + '"]');
      var exp = rows[i].querySelector('[data-tool="exp' + n + '"]');
      if (load) load.hidden = !has;
      if (exp) exp.hidden = !has;
      var sv = rows[i].querySelector('[data-tool="save' + n + '"]');
      if (sv) sv.textContent = has ? "覆盖" : "存档";
    }
  }

  function saveSlot(n) {
    if (!core || typeof core.exportState !== "function") { toast("游戏还没准备好"); return; }
    var data;
    try { data = core.exportState(); } catch (err) { toast("存档失败"); return; }
    if (!data) { toast("这台机器暂时存不了档"); return; }
    var meta = slotMeta();
    var packed = compressState(typeof data === "string" ? data : JSON.stringify(data));
    var now = Date.now();
    try {
      localStorage.setItem(slotKey(n), JSON.stringify({ v: 2, z: packed.z, core: romId(), romId: romId(), t: now, data: packed.data }));
      meta[n] = { t: now };
      localStorage.setItem(slotMetaKey(), JSON.stringify(meta));
    } catch (err2) { toast("存储空间不足"); return; }
    renderSlots();
    highlightSaveBrandCard();
    toast("已存入存档 " + n);
  }

  function loadSlot(n) {
    var obj = readSlot(n);
    if (!obj) { toast("存档 " + n + " 是空的"); return; }
    var raw = decompressState(obj);
    if (!raw) { toast("这份存档读不了"); return; }
    if (!core || typeof core.importState !== "function") { toast("游戏还没准备好"); return; }
    try { core.importState(raw); } catch (err2) { toast("这份存档读不了"); return; }
    if (core.activateAudio) { try { core.activateAudio(); } catch (e0) {} }
    if ($("save-sheet")) $("save-sheet").hidden = true;
    toast("已读取存档 " + n);
  }

  function syncSetSheet() {
    var seg = document.querySelectorAll("#filter-seg button");
    var i;
    for (i = 0; i < seg.length; i++) {
      seg[i].classList.toggle("is-on", seg[i].getAttribute("data-filter") === state.filter);
    }
    var pseg = document.querySelectorAll("#pad-seg button");
    for (i = 0; i < pseg.length; i++) {
      pseg[i].classList.toggle("is-on", pseg[i].getAttribute("data-pad") === state.left);
    }
    var rseg = document.querySelectorAll("#rec-seg button");
    for (i = 0; i < rseg.length; i++) {
      rseg[i].classList.toggle("is-on", rseg[i].getAttribute("data-recmode") === state.recMode);
    }
    if ($("sw-vibrate")) $("sw-vibrate").classList.toggle("is-on", state.vibrate !== false);
    if ($("sw-sound")) $("sw-sound").classList.toggle("is-on", !state.muted);
    syncGyroUI();
    syncCheatEntryVisibility();
  }

  function applyFilter() {
    if (canvas) {
      canvas.style.filter = "";
      canvas.style.webkitFilter = "";
    }
    syncSetSheet();
    if (!picture && core && typeof core.source === "function") {
      try {
        var s = core.source();
        if (s && s.width) picture = s;
      } catch (e0) {}
    }
    if (box && ctx) {
      try { paintFrame(); } catch (err) {}
    }
  }

  var CRC_TABLE = (function () {
    var t = [], c, n, k;
    for (n = 0; n < 256; n++) {
      c = n;
      for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF, i;
    for (i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function fingerprint(str) {
    var h = 0x811C9DC5, i;
    for (i = 0; i < str.length; i += 13) {
      h ^= str.charCodeAt(i);
      h = (h * 0x01000193) >>> 0;
    }
    return ("00000000" + h.toString(16)).slice(-8);
  }

  var CARD_W = 480;
  var CARD_H = 440;

  function utf8(str) {
    return new TextEncoder().encode(str);
  }

  function buildCard(obj, n) {
    var cfg = window.GGEMU_CONFIG || {};
    var payload = JSON.stringify({
      g: "ggemu",
      v: 2,
      z: obj.z ? 1 : 0,
      romId: romId(),
      core: romId(),
      t: obj.t || Date.now(),
      data: obj.data
    });
    var bytes = utf8(payload);
    var total = 12 + bytes.length;
    var rows = Math.ceil(total / (CARD_W * 3));

    var c = document.createElement("canvas");
    c.width = CARD_W;
    c.height = CARD_H + rows;
    var g = c.getContext("2d");

    g.fillStyle = "#f4f1ea";
    g.fillRect(0, 0, CARD_W, CARD_H);
    g.textAlign = "left";
    g.textBaseline = "middle";
    g.fillStyle = "#26272b";
    g.font = "800 26px PingFang SC, sans-serif";
    g.fillText("GGEMU 存档卡", 24, 42);
    g.fillStyle = "#8a8a90";
    g.font = "600 13px PingFang SC, sans-serif";
    g.fillText("存档 " + n + " · " + stamp(obj.t || Date.now()), 24, 72);

    g.fillStyle = "#26272b";
    g.font = "700 20px PingFang SC, sans-serif";
    var name = (cfg.gameName || cfg.title || "掌机样机");
    g.fillText(name.length > 20 ? name.slice(0, 20) + "…" : name, 24, 112);

    g.fillStyle = "#6f7078";
    g.font = "14px PingFang SC, sans-serif";
    g.fillText("整份进度已写进这张图的底部像素里", 24, 146);
    g.fillText("导入时选这张原图即可继续玩，勿裁剪或压缩", 24, 170);

    g.fillStyle = "#e4573d";
    g.fillRect(24, 200, CARD_W - 48, 104);
    g.fillStyle = "#ffffff";
    g.font = "700 18px PingFang SC, sans-serif";
    g.fillText("更多经典怀旧游戏", 44, 232);
    g.font = "12px PingFang SC, sans-serif";
    g.fillText("红白机 · GameBoy · GBA · 超任", 44, 262);
    g.font = "800 22px PingFang SC, sans-serif";
    g.fillText("Alex 游戏百宝箱", 44, 294);

    g.fillStyle = "#8a8a90";
    g.font = "12px PingFang SC, sans-serif";
    g.fillText("↓ 存档数据藏在下方像素条，请保存原图", 24, 336);
    g.fillText("数据 " + Math.round(bytes.length / 1024) + "KB · 指纹 " + fingerprint(payload), 24, 360);

    var imgData = g.createImageData(CARD_W, rows);
    var d = imgData.data;
    var header = new Uint8Array(12);
    header[0] = 71; header[1] = 71; header[2] = 83; header[3] = 86;
    header[4] = (bytes.length >>> 24) & 255;
    header[5] = (bytes.length >>> 16) & 255;
    header[6] = (bytes.length >>> 8) & 255;
    header[7] = bytes.length & 255;
    var crc = crc32(bytes);
    header[8] = (crc >>> 24) & 255;
    header[9] = (crc >>> 16) & 255;
    header[10] = (crc >>> 8) & 255;
    header[11] = crc & 255;

    var pos = 0;
    var totalPixels = CARD_W * rows;
    var i;
    for (i = 0; i < totalPixels; i++) {
      var b0 = pos < 12 ? header[pos] : (pos - 12 < bytes.length ? bytes[pos - 12] : 0);
      pos++;
      var b1 = pos < 12 ? header[pos] : (pos - 12 < bytes.length ? bytes[pos - 12] : 0);
      pos++;
      var b2 = pos < 12 ? header[pos] : (pos - 12 < bytes.length ? bytes[pos - 12] : 0);
      pos++;
      d[4 * i] = b0;
      d[4 * i + 1] = b1;
      d[4 * i + 2] = b2;
      d[4 * i + 3] = 255;
    }
    g.putImageData(imgData, 0, CARD_H);
    return c;
  }

  function exportCard(n) {
    var obj = readSlot(n);
    if (!obj) { toast("存档 " + n + " 是空的"); return; }
    var card;
    try { card = buildCard(obj, n); } catch (err) { toast("导出失败"); return; }
    var url = card.toDataURL("image/png");
    state.cardUrl = url;
    state.cardName = "存档卡-" + n + "-" + Date.now() + ".png";
    var img = $("card-img");
    if (img) img.src = url;
    if ($("card-sheet")) $("card-sheet").hidden = false;
    if ($("save-sheet")) $("save-sheet").hidden = true;
    toast("已生成存档卡");
  }

  function saveCardToAlbum(url, name) {
    var mt = window.xhs && window.xhs.miniTool;
    if (mt && typeof mt.saveImageToPhotosAlbum === "function" && typeof mt.writeTempFile === "function") {
      var tempImgPath = "";
      Promise.resolve(mt.writeTempFile({ data: url, suffix: ".png" })).then(function (r) {
        tempImgPath = (r && (r.filePath || r.tempFilePath)) || "";
        if (!tempImgPath) throw new Error("no-temp-file");
        return mt.saveImageToPhotosAlbum({ filePath: tempImgPath });
      }).then(function () {
        cleanupTempFile(mt, tempImgPath);
        toast("存档卡已保存到相册");
      }, function () {
        cleanupTempFile(mt, tempImgPath);
        toast("保存失败，请长按图片保存");
      });
      return;
    }
    downloadDataUrl(url, name);
  }

  function downloadDataUrl(url, name) {
    try {
      var a = document.createElement("a");
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      toast("存档卡已生成");
    } catch (err) { toast("生成失败"); }
  }

  function importCard() {
    var input = document.getElementById("card-input");
    if (!input) {
      input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.id = "card-input";
      input.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0";
      document.body.appendChild(input);
      input.addEventListener("change", function () {
        var file = input.files && input.files[0];
        input.value = "";
        if (!file) return;
        var url = URL.createObjectURL(file);
        var im = new Image();
        im.onload = function () {
          URL.revokeObjectURL(url);
          try {
            if (im.naturalWidth !== CARD_W || im.naturalHeight <= CARD_H) throw new Error("invalid");
            var cv = document.createElement("canvas");
            cv.width = im.naturalWidth;
            cv.height = im.naturalHeight;
            var g = cv.getContext("2d");
            g.drawImage(im, 0, 0);
            var px = g.getImageData(0, CARD_H, CARD_W, im.naturalHeight - CARD_H).data;
            var buf = new Uint8Array(px.length / 4 * 3);
            var i;
            for (i = 0; i < buf.length; i++) buf[i] = px[4 * Math.floor(i / 3) + i % 3];
            if (buf[0] !== 71 || buf[1] !== 71 || buf[2] !== 83 || buf[3] !== 86) throw new Error("invalid");
            var dv = new DataView(buf.buffer);
            var len = dv.getUint32(4);
            if (!len || len + 12 > buf.length) throw new Error("invalid");
            var body = buf.slice(12, 12 + len);
            if (crc32(body) !== dv.getUint32(8)) throw new Error("invalid");
            var obj = JSON.parse(new TextDecoder().decode(body));
            if (obj.g !== "ggemu" || typeof obj.data !== "string" || !obj.data) throw new Error("invalid");
            if (obj.romId && obj.romId !== romId()) { toast("这张存档卡不是这台游戏的"); return; }
            var meta = slotMeta();
            var target = 0, k;
            for (k = 1; k <= SLOT_N; k++) if (!meta[k]) { target = k; break; }
            if (!target) target = 1;
            localStorage.setItem(slotKey(target), JSON.stringify({ v: 2, z: obj.z ? 1 : 0, core: romId(), romId: romId(), t: obj.t || Date.now(), data: obj.data }));
            meta[target] = { t: obj.t || Date.now() };
            localStorage.setItem(slotMetaKey(), JSON.stringify(meta));
            renderSlots();
            toast("已导入到存档 " + target);
          } catch (err) {
            toast("这张图片不是有效的存档卡");
          }
        };
        im.onerror = function () {
          URL.revokeObjectURL(url);
          toast("这张图片读不出来");
        };
        im.src = url;
      });
    }
    input.click();
  }

  function screenshot() {
    try {
      if ($("set-sheet")) $("set-sheet").hidden = true;
      if (box && ctx) {
        try { applyFilter(); } catch (e0) {}
      }
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var fullCv = composeFullCanvas(dpr);
      var dataUrl = fullCv.toDataURL("image/png");
      var mt = window.xhs && window.xhs.miniTool;
      if (mt && typeof mt.saveImageToPhotosAlbum === "function" && typeof mt.writeTempFile === "function") {
        var tempShotPath = "";
        Promise.resolve(mt.writeTempFile({ data: dataUrl })).then(function (r) {
          tempShotPath = (r && (r.filePath || r.tempFilePath)) || "";
          if (!tempShotPath) throw new Error("no-temp-file");
          return mt.saveImageToPhotosAlbum({ filePath: tempShotPath });
        }).then(function () {
          cleanupTempFile(mt, tempShotPath);
          toast("整机截图已保存到相册");
          showMenuGuideBubble(
            "截图已保存，主页有 200+ 经典",
            "1. 点击右上角「···」\n2. 点作者旁「关注」进主页",
            false
          );
        }, function () {
          cleanupTempFile(mt, tempShotPath);
          toast("保存失败，请检查相册权限");
        });
        return;
      }
      var a = document.createElement("a");
      a.href = dataUrl;
      a.download = "掌机截图-" + Date.now() + ".png";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast("整机截图已保存");
    } catch (err) { toast("截图失败"); }
  }

  function bindGame() {
    installMutePatch();
    if (window.HANDHELD_INLINE) return;
    core = null;
    picture = null;
    releaseAll();
    if (!frame) return;
    frame.src = window.HANDHELD_ROOT
      ? window.HANDHELD_ROOT + "index.html"
      : "tools/" + state.game + "/index.html";
  }

  function pollCore() {
    if (window.HANDHELD_INLINE) {
      if (window.GGEMU_CORE && window.GGEMU_CORE !== core) {
        core = window.GGEMU_CORE;
        syncCoreCheats();
        syncZapperScreen();
        resize();
      }
      return;
    }
    try {
      var next = frame.contentWindow && frame.contentWindow.GGEMU_CORE;
      if (next && next !== core) {
        core = next;
        syncCoreCheats();
        syncZapperScreen();
        resize();
      }
    } catch (err) { core = null; }
  }

  function renderTools() {}

  var skinImages = {};
  function skinImage(file) {
    if (!file) return null;
    if (!skinImages[file]) {
      var im = new Image();
      im.src = (window.HANDHELD_ASSET || "../../shared/handheld/skins/") + file;
      skinImages[file] = im;
    }
    return skinImages[file];
  }

  function buzz() {
    if (state.muted || state.vibrate === false) return;
    try {
      if (window.xhsBridge && xhsBridge.vibrate) xhsBridge.vibrate("light");
    } catch (err) { /* 容器没有震动时走下面 */ }
    try { if (navigator.vibrate) navigator.vibrate(15); } catch (err2) {}
  }

  function onTool(ev) {
    var btn = ev && ev.target ? (ev.target.closest("button") || ev.target.closest("[data-tool]")) : ev;
    if (!btn || !btn.getAttribute || !btn.getAttribute("data-tool")) return;
    var id = btn.getAttribute("data-tool");
    if (id === "close") {
      $("quick").hidden = true;
      return;
    }
    if (id === "close-set") {
      if ($("set-sheet")) $("set-sheet").hidden = true;
      return;
    }
    if (id === "fullscreen-mode") {
      enterFullscreen();
      return;
    }
    if (id === "open-cheats") {
      openCheatsSheet();
      return;
    }
    if (id === "close-cheats") {
      closeCheatsSheet();
      return;
    }
    if (id === "follow-author") {
      showMenuGuideBubble(
        "Alex 游戏百宝箱 · 200+ 经典",
        "1. 点击右上角「···」\n2. 点作者旁「关注」进主页畅玩",
        true
      );
      return;
    }
    if (id === "close-save") {
      if ($("save-sheet")) $("save-sheet").hidden = true;
      return;
    }
    if (/^(save|load)[1-3]$/.test(id)) {
      var slot = id.slice(-1);
      if (id.indexOf("save") === 0) saveSlot(slot); else loadSlot(slot);
      return;
    }
    if (id === "shot") { screenshot(); return; }
    if (id === "imp") { importCard(); return; }
    if (id === "save-card") { saveCardToAlbum(state.cardUrl, state.cardName); return; }
    if (id === "close-card") { $("card-sheet").hidden = true; return; }
    if (/^exp[1-3]$/.test(id)) { exportCard(id.slice(-1)); return; }
    if (id === "save") {
      renderSlots();
      if ($("save-sheet")) $("save-sheet").hidden = false;
      return;
    }
    if (id === "hold") {
      state.holdPick = !state.holdPick;
      btn.classList.toggle("is-on", state.holdPick);
      toast(state.holdPick ? "再点一个键，它会保持按住" : "按住已取消");
      $("quick").hidden = true;
      return;
    }
    if (id === "fast") {
      state.fast = !state.fast;
      coreCall("setSpeed", state.fast ? 3 : 1);
      btn.classList.toggle("is-on", state.fast);
      toast(state.fast ? "3 倍速" : "原速");
      return;
    }
    if (id === "sound") {
      state.muted = !state.muted;
      if (core && typeof core.setMute === "function") { try { core.setMute(state.muted); } catch (e2) {} }
      applyMute();
      var sw = $("sw-sound");
      if (sw) sw.classList.toggle("is-on", !state.muted);
      toast(state.muted ? "已静音" : "声音开");
      return;
    }
    if (id === "record") {
      toggleRecord(btn);
      return;
    }
    if (id === "reset") {
      if (!core || typeof core.reset !== "function") {
        toast("这个游戏不支持复位");
        return;
      }
      openResetConfirm();
      return;
    }
    if (id === "fullscreen") {
      try {
        if (document.fullscreenElement) document.exitFullscreen();
        else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
        else toast("这个容器不支持全屏");
      } catch (err2) { toast("全屏没打开"); }
      if ($("quick")) $("quick").hidden = true;
      return;
    }
    if (id === "vibrate") {
      state.vibrate = state.vibrate === false;
      savePrefs();
      var swv = $("sw-vibrate");
      if (swv) swv.classList.toggle("is-on", state.vibrate !== false);
      toast(state.vibrate !== false ? "按键震动已开" : "按键震动已关");
      return;
    }
    if (id === "gyro") {
      toggleGyro();
      return;
    }
    if (id === "gyro-inv") {
      state.gyroInvY = !state.gyroInvY;
      savePrefs();
      syncGyroUI();
      toast(state.gyroInvY ? "已切换为重力上下反转" : "已恢复默认重力上下方向");
      return;
    }
    if (id === "gyro-calib") {
      calibrateGyro(false);
      return;
    }
    if (id === "settings") {
      syncSetSheet();
      if ($("set-sheet")) $("set-sheet").hidden = false;
      return;
    }
    if (id === "orient") {
      setOrient(state.view === "landscape" ? "portrait" : "landscape");
      $("quick").hidden = true;
      return;
    }
    if (id === "color") {
      state.look = (state.look + 1) % LOOKS.length;
      applyLook();
      toast("配色：" + LOOK_NAME[state.look]);
    }
  }

  function setOrient(view) {
    releaseAll();
    state.view = view === "landscape" ? "landscape" : "portrait";
    document.body.classList.toggle("is-land", state.view === "landscape");
    if ($("view")) $("view").value = state.view;
    if ($("orient")) $("orient").textContent = state.view === "landscape" ? "竖屏" : "横屏";
    var chip = $("chip-orient");
    var chipSvg = '<span class="chip-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg></span>';
    if (chip) chip.innerHTML = chipSvg + (state.view === "landscape" ? "竖屏" : "横屏");
    if ($("land-menu")) $("land-menu").hidden = true;
    if (state.gyroOn) gyroNeedCalib = true;
    resize();
  }

  var SKIN_OK = { gba: 1, snes: 1, gbc: 1 };

  function selectSkin(id) {
    if (!M.DELTA_SKINS[id] || !SKIN_OK[id]) return;
    state.skin = id;
    state.profile = id === "snes" ? "diamond" : "two";
    savePrefs();
    var nodes = document.querySelectorAll("[data-skin]");
    for (var i = 0; i < nodes.length; i++) nodes[i].classList.toggle("is-on", nodes[i].getAttribute("data-skin") === id);
    resize();
  }

  function readControls() {
    if ($("view")) state.view = $("view").value;
    if ($("profile")) state.profile = $("profile").value;
    if ($("left")) state.left = $("left").value;
    if ($("theme") && $("theme").tagName === "SELECT") state.theme = $("theme").value;
    if ($("face")) state.face = $("face").value;
    releaseAll();
    state.held = {};
    resize();
  }

  function applyGame(id) {
    var preset = GAMES[id];
    state.game = id;
    state.profile = preset.profile;
    state.left = preset.left;
    state.theme = preset.theme;
    if ($("profile")) $("profile").value = state.profile;
    if ($("left")) $("left").value = state.left;
    if ($("theme") && $("theme").tagName === "SELECT") $("theme").value = state.theme;
    $("game").value = id;
    readControls();
    bindGame();
  }

  function applyQuery() {
    var q = new URLSearchParams(location.search);
    ["view", "profile", "left", "theme", "face", "game", "skin", "filter"].forEach(function (key) {
      if (!q.get(key)) return;
      state[key] = q.get(key);
      if ($(key)) $(key).value = q.get(key);
    });
    if (q.get("recmode")) state.recMode = q.get("recmode") === "full" ? "full" : "game";
    var lk = q.get("look");
    if (lk !== null && lk !== "") {
      var idx = LOOKS.indexOf(lk);
      if (idx >= 0) state.look = idx;
      else if (/^\d+$/.test(lk)) state.look = parseInt(lk, 10) % LOOKS.length;
    }
  }

  function mount() {
    canvas = $("screen");
    try {
      ctx = canvas.getContext("2d", { colorSpace: "srgb" }) || canvas.getContext("2d");
    } catch (_) {
      ctx = canvas.getContext("2d");
    }
    landCanvas = $("land-deck");
    try {
      landCtx = landCanvas ? (landCanvas.getContext("2d", { colorSpace: "srgb" }) || landCanvas.getContext("2d")) : null;
    } catch (_) {
      landCtx = landCanvas ? landCanvas.getContext("2d") : null;
    }
    frame = $("game-frame");
    loadPrefs();
    applyQuery();
    // 平板物理横屏打开时（未通过 URL 显式指定 view）默认启用横屏，避免把竖屏掌机硬塞进扁屏
    var initVw = document.documentElement.clientWidth || window.innerWidth || 390;
    var initVh = document.documentElement.clientHeight || window.innerHeight || 700;
    lastPhysLand = initVw > initVh;
    if (!new URLSearchParams(location.search).get("view") && Math.min(initVw, initVh) >= 600 && initVw > initVh) {
      state.view = "landscape";
    }
    applyLook();
    syncSetSheet();
    renderTools();
    selectSkin(state.skin);
    setOrient(state.view);
    var deck = $("deck-controls");
    if (deck) deck.addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-tool]");
      if (!btn) return;
      onTool(btn);
    });
    if ($("quick")) $("quick").addEventListener("click", function (ev) {
      var skinBtn = ev.target.closest("[data-skin]");
      if (skinBtn) {
        selectSkin(skinBtn.getAttribute("data-skin"));
        $("quick").hidden = true;
        return;
      }
      if (ev.target === $("quick")) {
        $("quick").hidden = true;
        return;
      }
      onTool(ev);
    });
    if ($("menu-btn")) $("menu-btn").addEventListener("click", function () { $("quick").hidden = !$("quick").hidden; });
    if ($("land-menu")) $("land-menu").addEventListener("click", function () {
      var q = $("quick");
      if (q) q.hidden = false;
    });
    if (new URLSearchParams(window.location.search).get("quick") && $("quick")) {
      $("quick").hidden = false;
    }
    if ($("chip-orient")) $("chip-orient").addEventListener("click", function () {
      if (this.blur) this.blur();
      setOrient(state.view === "landscape" ? "portrait" : "landscape");
    });
    if ($("chip-gyro")) $("chip-gyro").addEventListener("click", function () {
      if (this.blur) this.blur();
      toggleGyro();
    });
    if ($("chip-calib")) $("chip-calib").addEventListener("click", function () {
      if (this.blur) this.blur();
      calibrateGyro(false);
    });
    if ($("btn-fs-gyro")) $("btn-fs-gyro").addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (this.blur) this.blur();
      toggleGyro();
    });
    if ($("btn-fs-calib")) $("btn-fs-calib").addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (this.blur) this.blur();
      calibrateGyro(false);
    });
    if ($("chip-color")) $("chip-color").addEventListener("click", function () {
      if (this.blur) this.blur();
      state.look = (state.look + 1) % LOOKS.length;
      savePrefs();
      applyLook();
      toast("配色：" + LOOK_NAME[state.look]);
    });
    var styleRow = $("styles");
    if (styleRow) styleRow.addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-skin]");
      if (!btn) return;
      selectSkin(btn.getAttribute("data-skin"));
    });
    if ($("color-btn")) $("color-btn").addEventListener("click", function () {
      state.look = (state.look + 1) % LOOKS.length;
      applyLook();
      toast("配色：" + LOOK_NAME[state.look]);
    });
    if ($("orient")) $("orient").addEventListener("click", function () {
      setOrient(state.view === "landscape" ? "portrait" : "landscape");
    });
    ["view", "profile", "left", "theme", "face"].forEach(function (id) {
      if ($(id)) $(id).addEventListener("change", readControls);
    });
    $("game").addEventListener("change", function () {
      if (window.HANDHELD_LOCK) {
        $("game").value = window.HANDHELD_LOCK;
        return;
      }
      applyGame($("game").value);
    });
    var skin = $("skin");
    var wrap = $("skin-wrap") || skin;
    if (skin) skin.draggable = false;
    bindSkinInput(wrap);
    skin.addEventListener("load", function () { resize(); applyBodyFill(); });
    skin.addEventListener("error", function () { toast("按键图没有加载出来"); });
    if (window.HANDHELD_INLINE && window.GGEMU_CORE) {
      var startInlineCore = function () {
        var initRom = window.ROM_DATA || window.ROM_B64 || window.ROM_BASE64 || window.ROM_BUFFER || null;
        core = GGEMU_CORE;
        GGEMU_CORE.boot(initRom, {
          onReady: function () { resize(); },
          toast: function (msg) { toast(msg); }
        });
        syncCoreCheats();
        syncZapperScreen();
        inlineCoreReady = true;
      };
      var hasSyncRom = !!(window.ROM_DATA || window.ROM_B64 || window.ROM_BASE64 || window.ROM_BUFFER);
      if (!hasSyncRom && window.ROM_READY && typeof window.ROM_READY.then === "function") {
        toast("正在加载游戏…");
        window.ROM_READY.then(startInlineCore, function () { toast("游戏数据加载失败"); });
      } else {
        startInlineCore();
      }
    } else if (window.HANDHELD_INLINE || window.HANDHELD_LOCK) {
      toast("游戏内核没有加载出来");
    }
    setTimeout(resize, 300);
    window.addEventListener("blur", releaseAll);
    window.addEventListener("resize", function () {
      var rvw = document.documentElement.clientWidth || window.innerWidth || 390;
      var rvh = document.documentElement.clientHeight || window.innerHeight || 700;
      var physLand = rvw > rvh;
      if (!state.fullscreen && Math.min(rvw, rvh) >= 600 && lastPhysLand !== null && physLand !== lastPhysLand) {
        lastPhysLand = physLand;
        setOrient(physLand ? "landscape" : "portrait");
        return;
      }
      lastPhysLand = physLand;
      resize();
    });
    setInterval(pollCore, 300);
    syncCoreCheats();
    mountBrandGuideCards();
    resize();
    bindGame();
    requestAnimationFrame(frameDraw);
    if (/selftest=1/.test(location.search)) runSelftest();
  }

  function runSelftest() {
    var errors = [];
    function cfg(extra) {
      return M.build(Object.assign({
        view: "deck", profile: "two", left: "dpad", theme: "snes", face: "letter"
      }, extra));
    }
    var two = M.layout(cfg({}), 390, 800, 256 / 240);
    var a = two.hits.filter(function (h) { return h.id === "a"; })[0];
    var b = two.hits.filter(function (h) { return h.id === "b"; })[0];
    if (Math.hypot(a.x - b.x, a.y - b.y) < 76.8) errors.push("gap");
    if (a.text !== "A" || b.text !== "B") errors.push("letter");
    var role = M.layout(cfg({ face: "role" }), 390, 800, 256 / 240);
    if (role.hits.filter(function (h) { return h.id === "a"; })[0].text !== "跳跃") errors.push("role");
    var dia = M.layout(cfg({ profile: "diamond", left: "stick" }), 390, 800, 1.5);
    if (dia.hits.filter(function (h) { return h.kind === "circle"; }).length !== 4) errors.push("diamond");
    if (!dia.hits.some(function (h) { return h.kind === "stick"; })) errors.push("stick");
    var six = M.layout(cfg({ profile: "six", left: "stick" }), 390, 800, 384 / 224);
    if (six.hits.filter(function (h) { return h.kind === "circle"; }).length !== 6) errors.push("six");
    var caps = six.hits.filter(function (h) { return h.capsule; }).map(function (h) { return h.text; });
    if (caps.join("/") !== "投币/开始") errors.push("coin");
    var one = M.layout(cfg({ profile: "single" }), 390, 800, 256 / 240);
    if (one.hits.filter(function (h) { return h.kind === "circle"; }).length !== 1) errors.push("single");
    var over = M.layout(cfg({ view: "overlay", left: "float" }), 800, 560, 256 / 240);
    if (!over.hits.some(function (h) { return h.kind === "float"; })) errors.push("float");
    if (over.hits.some(function (h) { return h.kind === "dpad" || h.kind === "stick"; })) errors.push("float-static");
    var hit = M.hitAt(two.hits, a.x, a.y);
    if (!hit || hit.id !== "a") errors.push("hit");
    var tools = document.querySelectorAll("#lab-toolbar button, #lab-toolbar-sub button").length;
    if (tools !== 6) errors.push("tools" + tools);
    document.documentElement.setAttribute("data-selftest", errors.length ? errors.join(" ") : "pass");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
