// 吞食天地三 世嘉 MD 离线掌机小工具配置
(function() {
  "use strict";
  var GAME_CONFIG = {
    gameId: "tunshi3-md",
    romId: "tunshi3-md",
    platform: "md",
    title: "吞食天地三",
    gameName: "吞食天地三",
    version: "1.0.0",
    slogan: "刘关张招武将召神兽闯三国",
    shareTitle: "世嘉吞食天地3中文版，当年卡带通宵了吗",
    shareContent: "童年世嘉五代神级中文RPG《吞食天地三》！刘关张携手孔明出征，不再只是拼兵力，独创五行法术和召唤神兽助阵！随时打开掌机直接畅玩，还能即时存档！\n\n#小红书小工具 #吞食天地 #吞食天地3 #世嘉MD #怀旧游戏 #经典RPG #童年回忆 #Alex游戏百宝箱",
    brand: "Alex 游戏百宝箱",
    layout: "diamond",
    warmupFrames: 60,
    warmupStartPulses: false,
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
