// 忍者神龟：锦标赛格斗 SFC 离线掌机小工具配置
(function() {
  "use strict";
  var GAME_CONFIG = {
    gameId: "tmnt-tournament-sfc",
    romId: "tmnt-tournament-sfc",
    platform: "sfc",
    title: "激龟快打SFC",
    gameName: "忍者神龟：锦标赛格斗 SFC",
    version: "1.0.0",
    desc: "超任超燃手感怒气大绝杀",
    slogan: "Alex 游戏百宝箱",
    shareTitle: "SFC激龟快打！超任手感搓出终极大招",
    shareContent: "科乐美超任巅峰格斗神作《忍者神龟：锦标赛格斗》！10大格斗家齐聚，连招立回与怒气终极大招，重温经典对决时光！点击即刻开战。\n\n#小红书小工具 #激龟快打 #忍者神龟 #SFC游戏 #超任游戏 #格斗游戏 #童年回忆 #怀旧游戏 #Alex游戏百宝箱",
    brand: "Alex 游戏百宝箱",
    layout: "diamond",
    warmupFrames: 240,
    warmupStartPulses: true,
    recordFsMaxMs: 59000,
    recordMaxMs: 59000,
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
