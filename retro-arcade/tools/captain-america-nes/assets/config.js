// 上尉密令：美国队长 红白机中文汉化版配置
(function() {
  "use strict";
  var GAME_CONFIG = {
    gameId: "captain-america-nes",
    romId: "captain-america-nes",
    platform: "nes",
    title: "上尉密令：美国队长",
    gameName: "上尉密令：美国队长",
    version: "1.0.0",
    slogan: "抛振金盾牌闯城市救复仇者",
    shareTitle: "FC上尉密令中文版！美队飞盾打过第几关",
    shareContent: "红白机经典动作神作《上尉密令：美国队长》中文汉化版！操控美队和鹰眼挥拳飞盾穿梭城市与海底基地，还能救出钢铁侠与幻视，对抗红骷髅与满大人！原生两键丝滑手感，支持随时存档！\n\n#小红书小工具 #上尉密令 #美国队长 #复仇者联盟 #红白机 #怀旧游戏 #FC游戏 #Alex游戏百宝箱",
    brand: "Alex 游戏百宝箱",
    layout: "two-button",
    recordFsMaxMs: 59000,
    recordFsMaxBytes: 33554432
  };
  if (typeof window !== "undefined") {
    window.GGEMU_CONFIG = GAME_CONFIG;
    window.CONFIG = GAME_CONFIG;
    window.GAME_CONFIG = GAME_CONFIG;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = GAME_CONFIG;
  }
})();
