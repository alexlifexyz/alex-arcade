// 激龟快打MD 世嘉 MD 离线掌机小工具配置
(function() {
  "use strict";
  var GAME_CONFIG = {
    gameId: "tmnt-tournament-md",
    romId: "tmnt-tournament-md",
    platform: "md",
    title: "激龟快打MD",
    gameName: "忍者神龟：锦标赛格斗 MD",
    version: "1.0.0",
    slogan: "世嘉硬派格斗爱普莉尔参战",
    shareTitle: "MD激龟快打！世嘉五代硬核手感大乱斗",
    shareContent: "世嘉五代MD巅峰硬派格斗《忍者神龟：锦标赛格斗》！美漫暗黑硬核画风，爱普莉尔与独角仙怪参战，场景可破坏，手感扎实硬朗！随时在手机掌机上重温童年！\n\n#小红书小工具 #激龟快打 #忍者神龟 #世嘉MD #Genesis #格斗游戏 #童年回忆 #怀旧游戏 #Alex游戏百宝箱",
    brand: "Alex 游戏百宝箱",
    layout: "diamond",
    warmupFrames: 400,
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
