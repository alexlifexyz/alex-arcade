// 红白机经典多合一神作《可鲁冒险世界》(小金鱼 / Clu Clu Land) 小红书平台配置文件
// 遵循 AGENTS.md 规范：59s录屏、32MB字节闸门、标题 <=20字无emoji、必带 #小红书小工具 #Alex游戏百宝箱
(function() {
  'use strict';

  var GAME_CONFIG = {
    gameId: 'clu-clu-land-nes',
    romId: 'clu-clu-land-nes',
    platform: 'nes',
    title: '可鲁冒险世界',
    gameName: '可鲁冒险世界',
    version: '1.0.0',
    shareTitle: '童年多合一小金鱼！抓桩转弯你通关了吗',
    shareContent: '童年红白机多合一黄卡必玩的经典《可鲁冒险世界》（俗称小金鱼）！操控圆润呆萌的小金鱼在网格迷宫穿梭，抓桩离心回旋、翻出黄金条纹图案，声波击晕水母刺猬！原汁原味点阵手感，纯纯的童年回忆！\n\n#小红书小工具 #可鲁冒险世界 #小金鱼 #红白机 #经典怀旧 #FC游戏 #童年回忆 #Alex游戏百宝箱',
    slogan: '抓桩旋转翻转金块消灭水母',
    brand: 'Alex 游戏百宝箱',
    skin: 'famicom',
    layout: 'two-button',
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
