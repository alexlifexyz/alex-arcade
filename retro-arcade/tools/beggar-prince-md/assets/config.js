// 新乞丐王子 世嘉 MD 离线掌机小工具配置
(function() {
  "use strict";
  var GAME_CONFIG = {
    gameId: "beggar-prince-md",
    romId: "beggar-prince-md",
    platform: "md",
    title: "新乞丐王子",
    gameName: "新乞丐王子",
    version: "1.0.0",
    slogan: "王子流浪扮乞丐斗恶魔夺王位",
    shareTitle: "还记得世嘉新乞丐王子吗？神级中文剧情",
    shareContent: "台湾全崴经典世嘉五代中文RPG《新乞丐王子》！嫌宫廷枯燥的王子与小乞丐互换身份溜出城堡，结果遭遇魔王篡位，一路历险识破阴谋夺回王国！剧情跌宕感人！\n\n#小红书小工具 #新乞丐王子 #世嘉MD #怀旧游戏 #经典RPG #童年回忆 #中文RPG #Alex游戏百宝箱",
    brand: "Alex 游戏百宝箱",
    layout: "diamond",
    warmupFrames: 300,
    warmupStartPulses: true,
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
