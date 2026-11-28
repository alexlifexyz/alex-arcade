// 《新约 圣剑传说》小红书平台配置
// 59 秒录屏、32MB 字节闸门、标题不超过 20 字、无 emoji、正文带 #小红书小工具
(function() {
  'use strict';

  var GAME_CONFIG = {
    "gameId": "sword-of-mana-gba",
    "title": "新约 圣剑传说",
    "gameName": "新约 圣剑传说",
    "version": "1.0.0",
    "shareTitle": "这画风放在今天看依然惊艳到说不出话",
    "shareContent": "传世日式童话奇幻 ARPG 巅峰《新约 圣剑传说》(中文版)！唯美水彩手绘风、八大自然元素精灵魔法、男女主角双线史诗叙事与多重武器连段！点开即玩。\n\n#小红书小工具 #新约圣剑传说 #圣剑传说 #GBA #ARPG #经典游戏 #童年回忆 #掌机情怀 #Alex游戏百宝箱",
    "slogan": "Alex 游戏百宝箱",
    "skin": "classic",
    "recordFsMaxMs": 59000,
    "recordFsMaxBytes": 33554432
  };

  if (typeof window !== 'undefined') {
    window.GGEMU_CONFIG = GAME_CONFIG;
    window.GAME_CONFIG = GAME_CONFIG;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = GAME_CONFIG;
  }
})();
