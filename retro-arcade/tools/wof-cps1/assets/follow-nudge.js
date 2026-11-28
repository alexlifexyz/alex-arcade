(function () {
  "use strict";

  var guideShown = false;
  var guideTimer = null;

  function showMenuGuide() {
    var old = document.getElementById("wof-menu-guide");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    if (guideTimer) {
      clearTimeout(guideTimer);
      guideTimer = null;
    }
    var el = document.createElement("div");
    el.id = "wof-menu-guide";
    el.innerHTML =
      '<div class="wof-mg-arrow"></div>' +
      '<div class="wof-mg-box">' +
        '<div class="wof-mg-head">' +
          '<div class="wof-mg-title">关注 Alex 游戏百宝箱</div>' +
          '<button type="button" class="wof-mg-cls" aria-label="关闭">×</button>' +
        '</div>' +
        '<div class="wof-mg-step">1. 点击右上角「···」\n2. 点作者旁「关注」进主页</div>' +
      '</div>';
    document.body.appendChild(el);
    var close = function () {
      if (guideTimer) { clearTimeout(guideTimer); guideTimer = null; }
      if (el && el.parentNode) el.parentNode.removeChild(el);
    };
    el.addEventListener("click", function (ev) {
      ev.stopPropagation();
      close();
    });
    guideTimer = setTimeout(close, 7000);
    if (typeof window.GGEMU_TOAST === "function") {
      window.GGEMU_TOAST("点右上角「···」即可关注 Alex 游戏百宝箱");
    }
  }

  function injectSheetCard(sheet) {
    if (!sheet || sheet.querySelector(".wof-fn-card")) return;
    var box = sheet.querySelector(".sheet-body") || sheet.querySelector(".modal-body") || sheet.firstElementChild || sheet;
    if (!box) return;
    var card = document.createElement("div");
    card.className = "wof-fn-card";
    card.innerHTML =
      '<div class="wof-ci"><div class="wof-ct">Alex 游戏百宝箱</div><div class="wof-cd">右上角「···」点关注，主页还有 200+ 款经典小游戏</div></div>' +
      '<button type="button" class="wof-cb">去关注</button>';
    card.querySelector(".wof-cb").addEventListener("click", function (ev) {
      ev.stopPropagation();
      showMenuGuide();
    });
    box.appendChild(card);
  }

  function init() {
    if (!document.getElementById("wof-fn-style")) {
      var st = document.createElement("style");
      st.id = "wof-fn-style";
      st.textContent =
        "#wof-menu-guide{position:fixed;right:12px;top:calc(env(safe-area-inset-top,0px) + 54px);z-index:9999;width:244px;}" +
        "#wof-menu-guide .wof-mg-arrow{position:absolute;top:-6px;right:58px;width:12px;height:12px;transform:rotate(45deg);background:rgba(16,18,28,0.96);border-left:1px solid #ff2442;border-top:1px solid #ff2442;}" +
        "#wof-menu-guide .wof-mg-box{position:relative;padding:10px 12px;border-radius:14px;background:rgba(16,18,28,0.96);border:1px solid #ff2442;box-shadow:0 10px 24px rgba(0,0,0,0.45);color:#fff;}" +
        "#wof-menu-guide .wof-mg-head{display:flex;align-items:center;justify-content:space-between;}" +
        "#wof-menu-guide .wof-mg-title{font:700 12.5px/1.3 PingFang SC,sans-serif;color:#fff;}" +
        "#wof-menu-guide .wof-mg-cls{width:20px;height:20px;border:0;border-radius:50%;background:rgba(255,255,255,0.14);color:rgba(255,255,255,0.8);font:600 12px/1 PingFang SC,sans-serif;padding:0;}" +
        "#wof-menu-guide .wof-mg-step{margin-top:6px;font:11.5px/1.55 PingFang SC,sans-serif;color:rgba(255,255,255,0.85);white-space:pre-line;}" +
        ".wof-fn-card{margin-top:12px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);display:flex;align-items:center;justify-content:space-between;}" +
        ".wof-fn-card .wof-ci{flex:1;min-width:0;padding-right:10px;text-align:left;}" +
        ".wof-fn-card .wof-ct{font:600 12.5px/1.3 PingFang SC,sans-serif;color:#fff;}" +
        ".wof-fn-card .wof-cd{margin-top:2px;font:11px/1.35 PingFang SC,sans-serif;color:rgba(255,255,255,0.72);}" +
        ".wof-fn-card .wof-cb{flex-shrink:0;height:30px;padding:0 12px;border:0;border-radius:10px;background:#ff2442;color:#fff;font:700 12px/1 PingFang SC,sans-serif;}";
      document.head.appendChild(st);
    }

    if (typeof MutationObserver !== "undefined" && document.body) {
      var obs = new MutationObserver(function () {
        var sheets = ["save-sheet", "set-sheet", "quick"];
        for (var i = 0; i < sheets.length; i++) {
          var el = document.getElementById(sheets[i]);
          if (el) injectSheetCard(el);
        }
      });
      obs.observe(document.body, { childList: true, subtree: true });
    }

    var last = 0;
    try { last = Number(localStorage.getItem("wof_guide_last_ts")) || 0; } catch (_) {}
    if (!last || Date.now() - last >= 86400000) {
      setTimeout(function () {
        if (guideShown) return;
        guideShown = true;
        try { localStorage.setItem("wof_guide_last_ts", String(Date.now())); } catch (_) {}
        showMenuGuide();
      }, 90000);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
