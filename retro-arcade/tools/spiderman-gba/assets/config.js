// 经典漫威动作正统神作《蜘蛛侠：电影版》(Spider-Man: The Movie) GBA 配置文件
// 严格遵循 AGENTS.md 规范：59秒录屏上限、32MB字节闸门、标题 <=20字无emoji、必带 #小红书小工具 #Alex游戏百宝箱
(function() {
  'use strict';

  var GAME_CONFIG = {
    gameId: 'spiderman-gba',
    romId: 'spiderman-gba',
    platform: 'gba',
    title: '蜘蛛侠GBA动作巅峰',
    gameName: '蜘蛛侠电影版',
    version: '1.0.3',
    shareTitle: '蜘蛛侠高空飞荡横扫罪恶',
    shareContent: '官方正统32位掌机动作巅峰大作《蜘蛛侠：电影版》！飞檐走壁在高楼间蛛丝摆荡，华丽连击拳打恶徒，挑战绿魔！满血高画质，沉浸式超级英雄体验！\n\n#小红书小工具 #蜘蛛侠 #漫威 #GBA #经典掌机 #童年回忆 #动作游戏 #Alex游戏百宝箱',
    slogan: 'Alex 游戏百宝箱',
    brand: 'Alex 游戏百宝箱',
    skin: 'snes',
    layout: 'diamond',
    recordFsMaxMs: 59000,
    recordFsMaxBytes: 33554432
  };

  if (typeof window !== 'undefined') {
    window.GGEMU_CONFIG = GAME_CONFIG;
    window.CONFIG = GAME_CONFIG;
    window.GAME_CONFIG = GAME_CONFIG;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = GAME_CONFIG;
  }
})();
