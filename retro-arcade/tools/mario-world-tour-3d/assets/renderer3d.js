// 超级玛丽世界巡游3D - Three.js 高颜值 3D 渲染管线 (360x338) 与真投影 2D HUD
(function (global) {
  "use strict";

  var W = 360;
  var H = 338;
  var World = global.MWT3D_WORLD;
  var Countries = global.MWT_COUNTRIES;
  var TexFactory = global.MWT3D_TEXTURES;
  var ModelFactory = global.MWT3D_MODELS;

  var compCanvas = null;
  var compCtx = null;
  var glCanvas = null;
  var renderer = null;
  var scene = null;
  var camera = null;
  var hasWebGL = false;

  if (typeof document !== "undefined" && document.createElement) {
    compCanvas = document.createElement("canvas");
    compCanvas.width = W;
    compCanvas.height = H;
    compCtx = compCanvas.getContext("2d", { alpha: false });
    if (compCtx) compCtx.imageSmoothingEnabled = false;

    glCanvas = document.createElement("canvas");
    glCanvas.width = W;
    glCanvas.height = H;
  }

  var mats = {};
  var textures = null;
  var landmarkGroups = [];
  var marioRig = null;
  var shadowMesh = null;
  var portalMeshes = [];
  var flagGroup = null;
  var flagCloth = null;
  var castleGroup = null;

  var blockPool = [];
  var pipePool = [];
  var curbPool = [];
  var pitGlowPool = [];
  var pitSparks = [];
  var coinPool = [];
  var enemyPool = [];
  var piranhaPool = [];
  var itemPool = [];
  var firePool = [];
  var fxPool = [];
  var ambientParticles = [];
  var hemiLight = null;
  var dirLight = null;
  var sunMesh = null;
  var abyssFloor = null;
  var lookAheadX = 0;

  var lastCountryApplied = -1;

  function initMaterials() {
    var T = global.THREE;
    textures = TexFactory.createAll(T, Countries);

    mats.groundTop = new T.MeshLambertMaterial({ color: 0xffffff, map: textures.groundTops[0] });
    mats.groundBody = new T.MeshLambertMaterial({ color: 0x8e261c, map: textures.brick });
    mats.brick = new T.MeshLambertMaterial({ color: 0xb83424, map: textures.brick });
    mats.qBlock = new T.MeshLambertMaterial({ map: textures.qBlock, emissive: 0x3a2000 });
    mats.emptyBlock = new T.MeshLambertMaterial({ color: 0x6e5c52 });
    mats.stone = new T.MeshLambertMaterial({ color: 0xd0c6b8, map: textures.stone });
    mats.pipe = new T.MeshPhongMaterial({ color: 0x2ca058, shininess: 70 });
    mats.curb = new T.MeshLambertMaterial({ map: textures.curb, emissive: 0x2a1c00 });
    mats.pitSurface = new T.MeshBasicMaterial({ map: textures.abyssLava, transparent: true, opacity: 0.92 });
    mats.coin = new T.MeshPhongMaterial({ color: 0xffd82c, emissive: 0x553800, shininess: 95 });
    mats.enemyBody = new T.MeshLambertMaterial({ color: 0x704830 });
    mats.enemyAccent = new T.MeshLambertMaterial({ color: 0xf4e4c0 });
    mats.koopaShell = new T.MeshPhongMaterial({ color: 0x24a048, shininess: 65 });
    mats.suit = new T.MeshLambertMaterial({ color: 0x2050c0 });
    mats.shirt = new T.MeshLambertMaterial({ color: 0xd82020 });
    mats.skin = new T.MeshLambertMaterial({ color: 0xffcfa0 });
    mats.hatMain = new T.MeshLambertMaterial({ color: 0xd82020 });
    mats.hatTrim = new T.MeshLambertMaterial({ color: 0xffd040 });
    mats.fireball = new T.MeshBasicMaterial({ color: 0xff6010 });
  }

  function buildWorldPools() {
    var T = global.THREE;

    // 地面与浮空方块池（地基向下延伸至 y=-0.54，底部稳贴屏幕边缘不露缝）
    var boxGeo = new T.BoxGeometry(1, 2.4, 2.4);
    var topGeo = new T.BoxGeometry(1.01, 0.28, 2.48);
    for (var i = 0; i < 160; i++) {
      var mesh = new T.Mesh(boxGeo, mats.groundBody);
      mesh.receiveShadow = true;
      var cap = new T.Mesh(topGeo, mats.groundTop);
      cap.position.y = 1.2;
      cap.receiveShadow = true;
      mesh.add(cap);
      mesh.visible = false;
      mesh._cap = cap;
      scene.add(mesh);
      blockPool.push(mesh);
    }

    // 深渊底盘
    var abGeo = new T.PlaneGeometry(90, 34);
    abGeo.rotateX(-Math.PI / 2);
    abyssFloor = new T.Mesh(abGeo, new T.MeshBasicMaterial({ color: 0x0c1426 }));
    abyssFloor.position.set(0, -1.75, -4);
    scene.add(abyssFloor);

    // 浮空砖块池
    var fGeo = new T.BoxGeometry(0.98, 0.98, 1.12);
    for (var f = 0; f < 72; f++) {
      var fm = new T.Mesh(fGeo, mats.brick);
      fm.castShadow = true;
      fm.receiveShadow = true;
      fm.visible = false;
      scene.add(fm);
      blockPool.push(fm);
      fm._isFloat = true;
    }

    // 3D 水管池（含顶部深黑管口洞口）
    var pBodyGeo = new T.CylinderGeometry(0.86, 0.86, 1.0, 14);
    var pRimGeo = new T.CylinderGeometry(1.02, 1.02, 0.44, 14);
    var pHoleGeo = new T.CircleGeometry(0.76, 14);
    pHoleGeo.rotateX(-Math.PI / 2);
    var pHoleMat = new T.MeshBasicMaterial({ color: 0x0a0d12 });
    for (var p = 0; p < 12; p++) {
      var pg = new T.Group();
      var pb = new T.Mesh(pBodyGeo, mats.pipe);
      pb.castShadow = true;
      pb.receiveShadow = true;
      var pr = new T.Mesh(pRimGeo, mats.pipe);
      pr.castShadow = true;
      var phole = new T.Mesh(pHoleGeo, pHoleMat);
      pg.add(pb, pr, phole);
      pg._body = pb;
      pg._rim = pr;
      pg._hole = phole;
      pg.visible = false;
      scene.add(pg);
      pipePool.push(pg);
    }

    // 坑口警示路缘 + 脉动红黄立柱警示灯
    var curbGeo = new T.BoxGeometry(0.46, 0.34, 2.52);
    var postGeo = new T.CylinderGeometry(0.07, 0.09, 0.72, 8);
    var lampGeo = new T.SphereGeometry(0.14, 8, 8);
    var postMat = new T.MeshLambertMaterial({ color: 0x262832 });
    for (var cb = 0; cb < 20; cb++) {
      var cg = new T.Group();
      var cm = new T.Mesh(curbGeo, mats.curb);
      var post = new T.Mesh(postGeo, postMat);
      post.position.set(0, 0.46, 0.92);
      var lamp = new T.Mesh(lampGeo, new T.MeshBasicMaterial({ color: 0xff3b20 }));
      lamp.position.set(0, 0.86, 0.92);
      cg.add(cm, post, lamp);
      cg._lamp = lamp;
      cg.visible = false;
      scene.add(cg);
      curbPool.push(cg);
    }

    // 坑底动态滚动纹理平面 + 上升警示火星
    var pitGeo = new T.PlaneGeometry(1, 2.6);
    pitGeo.rotateX(-Math.PI / 2);
    for (var pg2 = 0; pg2 < 10; pg2++) {
      var pm = new T.Mesh(pitGeo, mats.pitSurface);
      pm.visible = false;
      scene.add(pm);
      pitGlowPool.push(pm);
    }
    var spGeo = new T.BoxGeometry(0.14, 0.14, 0.14);
    for (var ps = 0; ps < 16; ps++) {
      var spm = new T.Mesh(spGeo, new T.MeshBasicMaterial({ color: 0xffe060 }));
      spm.visible = false;
      scene.add(spm);
      pitSparks.push(spm);
    }

    // 3D 金币池
    var coinGeo = new T.CylinderGeometry(0.32, 0.32, 0.12, 12);
    coinGeo.rotateX(Math.PI / 2);
    for (var ci = 0; ci < 20; ci++) {
      var cmesh = new T.Mesh(coinGeo, mats.coin);
      cmesh.visible = false;
      scene.add(cmesh);
      coinPool.push(cmesh);
    }

    // 8 国差异化 3D 敌人池 + 食人花池
    for (var ei = 0; ei < 20; ei++) {
      var eg = ModelFactory.buildEnemyUnit(T, mats);
      eg.visible = false;
      scene.add(eg);
      enemyPool.push(eg);
    }
    for (var pri = 0; pri < 8; pri++) {
      var prg = ModelFactory.buildPiranhaUnit(T);
      prg.visible = false;
      scene.add(prg);
      piranhaPool.push(prg);
    }

    // 道具池（区分红蘑菇 / 绿1UP / 火焰花）
    for (var ii = 0; ii < 6; ii++) {
      var ig = new T.Group();
      var capMat = new T.MeshLambertMaterial({ color: 0xe82820 });
      var icap = new T.Mesh(new T.SphereGeometry(0.42, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), capMat);
      icap.position.y = 0.45;
      var stem = new T.Mesh(new T.CylinderGeometry(0.22, 0.26, 0.45, 8), new T.MeshLambertMaterial({ color: 0xffe4b8 }));
      stem.position.y = 0.22;
      ig.add(icap, stem);
      ig._capMat = capMat;
      ig.visible = false;
      scene.add(ig);
      itemPool.push(ig);
    }

    var fbGeo = new T.SphereGeometry(0.22, 8, 8);
    for (var fi = 0; fi < 6; fi++) {
      var fb = new T.Mesh(fbGeo, mats.fireball);
      fb.visible = false;
      scene.add(fb);
      firePool.push(fb);
    }
    var fxGeo = new T.BoxGeometry(0.22, 0.22, 0.22);
    for (var fxi = 0; fxi < 40; fxi++) {
      var fxm = new T.Mesh(fxGeo, new T.MeshBasicMaterial({ color: 0xffe040 }));
      fxm.visible = false;
      scene.add(fxm);
      fxPool.push(fxm);
    }

    // 4 个 3D 国旗传送门（带清晰国旗+国名贴图招牌）
    for (var pt = 0; pt < 4; pt++) {
      var pGroup = new T.Group();
      var colMat = new T.MeshLambertMaterial({ color: 0xffe060 });
      var cL = new T.Mesh(new T.CylinderGeometry(0.14, 0.18, 3.6, 8), colMat);
      cL.position.set(0, 1.8, -0.82);
      var cR = cL.clone(); cR.position.z = 0.82;
      var ring = new T.Mesh(new T.TorusGeometry(0.95, 0.11, 8, 20), new T.MeshBasicMaterial({ color: 0xffe040 }));
      ring.position.set(0, 1.9, 0);
      ring.rotation.y = Math.PI / 2;
      var signMat = new T.MeshBasicMaterial({ map: textures.portalFlags[0] });
      var topSign = new T.Mesh(new T.BoxGeometry(2.3, 0.82, 0.32), signMat);
      topSign.position.set(0, 3.85, 0);
      pGroup.add(cL, cR, ring, topSign);
      pGroup._ring = ring;
      pGroup._signMat = signMat;
      scene.add(pGroup);
      portalMeshes.push(pGroup);
    }

    // 终点旗杆与精细城堡
    flagGroup = new T.Group();
    var pole = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 7.6, 8), new T.MeshLambertMaterial({ color: 0xf0f4ff }));
    pole.position.set(188.5, 5.8, 0);
    var finial = new T.Mesh(new T.SphereGeometry(0.26, 10, 10), new T.MeshBasicMaterial({ color: 0xffe040 }));
    finial.position.set(188.5, 9.7, 0);
    flagCloth = new T.Mesh(new T.BoxGeometry(1.2, 0.7, 0.12), mats.hatMain);
    flagCloth.position.set(187.9, 8.5, 0);
    flagGroup.add(pole, finial, flagCloth);
    scene.add(flagGroup);

    castleGroup = new T.Group();
    var cWall = new T.Mesh(new T.BoxGeometry(3.6, 3.6, 2.8), mats.brick);
    cWall.position.set(195.5, 3.8, 0);
    var cTop = new T.Mesh(new T.BoxGeometry(2.2, 1.7, 2.1), mats.brick);
    cTop.position.set(195.5, 6.4, 0);
    var cDoor = new T.Mesh(new T.BoxGeometry(1.1, 1.7, 2.9), new T.MeshBasicMaterial({ color: 0x14121c }));
    cDoor.position.set(195.5, 2.85, 0);
    castleGroup.add(cWall, cTop, cDoor);
    for (var mt = -1.3; mt <= 1.31; mt += 0.65) {
      var merlon = new T.Mesh(new T.BoxGeometry(0.4, 0.4, 2.8), mats.brick);
      merlon.position.set(195.5 + mt, 5.8, 0);
      castleGroup.add(merlon);
    }
    scene.add(castleGroup);

    // 氛围粒子
    var apGeo = new T.BoxGeometry(0.18, 0.18, 0.18);
    for (var a = 0; a < 28; a++) {
      var am = new T.Mesh(apGeo, new T.MeshBasicMaterial({ color: 0xffffff }));
      am._seed = a;
      scene.add(am);
      ambientParticles.push(am);
    }
  }

  function initThree() {
    if (!glCanvas || typeof global.THREE === "undefined") return;
    try {
      var T = global.THREE;
      renderer = new T.WebGLRenderer({
        canvas: glCanvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance"
      });
      renderer.setPixelRatio(1);
      renderer.setSize(W, H, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFSoftShadowMap;

      scene = new T.Scene();
      camera = new T.PerspectiveCamera(44, W / H, 0.5, 95);

      hemiLight = new T.HemisphereLight(0xffffff, 0x3b4264, 0.85);
      scene.add(hemiLight);

      dirLight = new T.DirectionalLight(0xfff6e4, 0.95);
      dirLight.position.set(8, 16, 10);
      dirLight.castShadow = true;
      dirLight.shadow.mapSize.width = 512;
      dirLight.shadow.mapSize.height = 512;
      dirLight.shadow.camera.near = 2;
      dirLight.shadow.camera.far = 36;
      dirLight.shadow.camera.left = -12;
      dirLight.shadow.camera.right = 12;
      dirLight.shadow.camera.top = 12;
      dirLight.shadow.camera.bottom = -8;
      scene.add(dirLight);
      scene.add(dirLight.target);

      sunMesh = new T.Mesh(new T.SphereGeometry(1.7, 12, 12), new T.MeshBasicMaterial({ color: 0xfff4b0 }));
      scene.add(sunMesh);

      initMaterials();

      marioRig = ModelFactory.buildMario(T, mats);
      scene.add(marioRig.group);

      var shGeo = new T.CircleGeometry(0.46, 16);
      shadowMesh = new T.Mesh(shGeo, new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42 }));
      shadowMesh.rotation.x = -Math.PI / 2;
      scene.add(shadowMesh);

      landmarkGroups = ModelFactory.buildAllLandmarks(T, textures);
      for (var lg = 0; lg < landmarkGroups.length; lg++) scene.add(landmarkGroups[lg]);

      buildWorldPools();
      hasWebGL = true;
    } catch (err) {
      console.warn("WebGL init fallback:", err);
      hasWebGL = false;
    }
  }

  function applyCountryTheme3D(idx) {
    if (!hasWebGL || idx === lastCountryApplied) return;
    lastCountryApplied = idx;
    var c = Countries.get(idx);
    scene.background = textures.skies[idx % textures.skies.length];
    scene.fog = new global.THREE.Fog(c.skyBot, 17, 45);

    mats.groundTop.map = textures.groundTops[idx % textures.groundTops.length];
    mats.groundTop.needsUpdate = true;
    mats.groundBody.color.set(c.groundBody);
    mats.brick.color.set(c.brickFill);
    mats.pipe.color.set(c.pipeMain);
    mats.hatMain.color.set(c.hatMain);
    mats.hatTrim.color.set(c.hatTrim);
    mats.suit.color.set(c.suitMain);
    mats.enemyBody.color.set(c.enemyColor);
    mats.enemyAccent.color.set(c.enemyAccent);

    var abStyle = c.abyssStyle || "lava";
    mats.pitSurface.map = abStyle === "ice" ? textures.abyssIce : (abStyle === "sea" ? textures.abyssSea : textures.abyssLava);
    mats.pitSurface.needsUpdate = true;

    for (var i = 0; i < landmarkGroups.length; i++) {
      landmarkGroups[i].visible = (i === idx);
    }
    for (var h = 0; h < marioRig.hats.length; h++) {
      marioRig.hats[h].visible = (h === idx);
    }
    for (var ei = 0; ei < enemyPool.length; ei++) {
      var accs = enemyPool[ei]._accs;
      for (var ai = 0; ai < accs.length; ai++) accs[ai].visible = (ai === idx);
    }

    var pCol = 0xffffff;
    if (c.particle === "sakura") pCol = 0xffa8d0;
    else if (c.particle === "lantern") pCol = 0xff3b28;
    else if (c.particle === "sand") pCol = 0xffe090;
    else if (c.particle === "confetti") pCol = 0x40e870;
    else if (c.particle === "lotus") pCol = 0xffb8d4;
    for (var a = 0; a < ambientParticles.length; a++) {
      ambientParticles[a].material.color.setHex(pCol);
    }
  }

  function syncSceneFromWorld(st) {
    applyCountryTheme3D(st.countryIdx);
    var p = st.player;
    var isTitle = (st.mode === "title");
    var camX = isTitle ? ((st.frame * 0.035) % 40) : st.camX;

    // 平滑前瞻偏移 + 切国 FOV 呼吸脉冲 + 微震屏
    var targetLook = (!isTitle && p) ? (p.dir * 0.65) : 0;
    lookAheadX += (targetLook - lookAheadX) * 0.08;
    var focusX = camX + 6.4 + lookAheadX;

    var pulse = st.fovPulse > 0 ? Math.sin((st.fovPulse / 16) * Math.PI) * 3.8 : 0;
    if (camera.fov !== 44 + pulse) {
      camera.fov = 44 + pulse;
      camera.updateProjectionMatrix();
    }

    var shX = st.shakeTimer > 0 ? ((st.shakeTimer % 2 === 0 ? 1 : -1) * 0.14) : 0;
    var shY = st.shakeTimer > 0 ? ((st.shakeTimer % 3 === 0 ? 1 : -1) * 0.1) : 0;

    if (isTitle) {
      // 标题构图：地面平台稳落屏幕底部，中上方完整露出主角与 3D 地标
      camera.position.set(focusX + 0.6, 6.8, 12.0);
      camera.lookAt(focusX + 1.2, 4.7, -1.6);
    } else {
      // 游玩构图：地面平台落于屏幕下方 ~78% 位置，视野开阔不偏上
      camera.position.set(focusX + 0.2 + shX, 7.6 + shY, 12.6 - pulse * 0.12);
      camera.lookAt(focusX + 0.5, 4.9, -0.6);
    }

    // 阴影相机跟随主角附近区域
    dirLight.position.set(focusX + 6, 15, 9);
    dirLight.target.position.set(focusX, 2, 0);
    dirLight.target.updateMatrixWorld();

    sunMesh.position.set(focusX + 9.0, 12.0, -19);
    if (abyssFloor) abyssFloor.position.x = focusX;

    // 动态深渊纹理 UV 滚动
    if (mats.pitSurface.map) {
      mats.pitSurface.map.offset.x = (st.frame * 0.012) % 1;
      mats.pitSurface.map.offset.y = (st.frame * 0.008) % 1;
    }

    // 远景地标视差循环
    var lg = landmarkGroups[st.countryIdx];
    if (lg) {
      var parX = camX * 0.45;
      var baseSnap = Math.floor(parX / 26) * 26;
      lg.position.x = baseSnap - camX * 0.45 + camX - (isTitle ? 1.5 : 6);
    }

    // 氛围粒子
    for (var ai = 0; ai < ambientParticles.length; ai++) {
      var am = ambientParticles[ai];
      var s = am._seed;
      var px = focusX - 10 + ((s * 1.9 + st.frame * (st.countryIdx === 2 ? 0.14 : 0.04)) % 22);
      var py = 1.5 + ((s * 1.3 + (st.countryIdx === 0 ? st.frame * 0.03 : -st.frame * 0.04)) % 8 + 8) % 8;
      am.position.set(px, py, -3 + (s % 5) * 1.2);
      am.rotation.y = st.frame * 0.05 + s;
    }

    // 同步马里奥 3D 姿态（含挤压拉伸、跑步前倾、火焰披风、下蹲）
    var pxPos = isTitle ? (focusX - 2.3) : (p ? p.x + p.w * 0.5 : 3.0);
    var pyPos = isTitle ? (2.0 + Math.abs(Math.sin(st.frame * 0.085)) * 1.25) : (p ? p.y : 2.0);
    marioRig.group.position.set(pxPos, pyPos, 0);

    var baseScale = (!isTitle && p && p.big) ? 1.34 : 0.98;
    var sxS = baseScale, syS = baseScale, szS = baseScale;
    if (!isTitle && p) {
      if (p.crouching) {
        syS *= 0.68; sxS *= 1.16; szS *= 1.16;
      } else if (p.squash > 0) {
        var f1 = p.squash / 7;
        syS *= (1 + 0.18 * f1); sxS *= (1 - 0.1 * f1); szS *= (1 - 0.1 * f1);
      } else if (p.squash < 0) {
        var f2 = -p.squash / 6;
        syS *= (1 - 0.2 * f2); sxS *= (1 + 0.14 * f2); szS *= (1 + 0.14 * f2);
      }
    }
    marioRig.group.scale.set(sxS, syS, szS);
    marioRig.group.rotation.y = isTitle ? -0.35 : ((!isTitle && p && p.dir < 0) ? Math.PI : 0);
    marioRig.group.rotation.z = (!isTitle && p && Math.abs(p.vx) > 0.05) ? -0.14 : 0;
    marioRig.group.visible = isTitle || !(p && p.invuln > 0 && Math.floor(p.invuln / 3) % 2 === 1);
    marioRig.cape.visible = !isTitle && !!(p && p.fire);

    if (p && p.fire) {
      mats.suit.color.setHex(0xffffff);
      mats.shirt.color.setHex(0xf03020);
    } else {
      var curC = Countries.get(st.countryIdx);
      mats.suit.color.set(curC.suitMain);
      mats.shirt.color.set(curC.hatMain);
    }

    var swing = isTitle ? Math.sin(st.frame * 0.28) * 0.72 : (p && Math.abs(p.vx) > 0.01 ? Math.sin(p.walkAnim * 0.35) * 0.75 : 0);
    marioRig.limbs.legL.rotation.z = swing;
    marioRig.limbs.legR.rotation.z = -swing;
    marioRig.limbs.armL.rotation.z = (!isTitle && p && !p.onGround) ? 2.5 : -swing;
    marioRig.limbs.armR.rotation.z = (!isTitle && p && !p.onGround) ? -0.4 : swing;

    // 脚下实时阴影光斑
    var gY = World.groundBelow(pxPos, pyPos + 0.1);
    if (gY >= 0) {
      shadowMesh.visible = true;
      shadowMesh.position.set(pxPos, gY + 0.02, 0);
      var dist = Math.max(0, pyPos - gY);
      var shScale = Math.max(0.35, 1 - dist * 0.12);
      shadowMesh.scale.set(shScale, shScale, 1);
      shadowMesh.material.opacity = Math.max(0.14, 0.45 - dist * 0.06);
    } else {
      shadowMesh.visible = false;
    }

    // 可视区地形
    var startCol = Math.max(0, Math.floor(camX) - 2);
    var endCol = Math.min(st.mapCols - 1, Math.ceil(camX) + 20);
    var groundIdx = 0;
    var floatIdx = 160;
    var pipeIdx = 0;
    var usedPipes = {};

    for (var b = 0; b < blockPool.length; b++) blockPool[b].visible = false;
    for (var pp = 0; pp < pipePool.length; pp++) pipePool[pp].visible = false;

    for (var c = startCol; c <= endCol; c++) {
      if (st.grid[1][c] === 1 && groundIdx < 160) {
        var gm = blockPool[groundIdx++];
        gm.visible = true;
        gm.scale.set(1, 1, 1);
        gm.position.set(c + 0.5, 0.66, 0);
        gm.material = mats.groundBody;
        gm._cap.visible = true;
      }

      for (var y = 2; y < World.ROWS; y++) {
        var t = st.grid[y][c];
        if (!t || t === 11) continue;
        if (t === 7 && !usedPipes[c]) {
          usedPipes[c] = true;
          if (pipeIdx < pipePool.length) {
            var pipeH = (y - 2) + 1;
            var pg = pipePool[pipeIdx++];
            pg.visible = true;
            pg.position.set(c + 1.0, 2.0, 0);
            pg._body.scale.set(1, pipeH, 1);
            pg._body.position.y = pipeH * 0.5;
            pg._rim.position.y = pipeH - 0.22;
            pg._hole.position.y = pipeH + 0.01;
          }
        } else if (t >= 2 && t <= 6 && floatIdx < blockPool.length) {
          var fm = blockPool[floatIdx++];
          fm.visible = true;
          var bump = st.blockBumps[y + "," + c] || 0;
          var bumpOff = bump > 0 ? Math.sin((bump / 10) * Math.PI) * 0.28 : 0;
          fm.position.set(c + 0.5, y + 0.5 + bumpOff, 0);
          fm.material = (t === 3 || t === 4) ? mats.qBlock : (t === 5 ? mats.emptyBlock : (t === 6 ? mats.stone : mats.brick));
        }
      }
    }

    // 坑位警示路缘 + 脉动警示灯 + 动态熔岩/深海平面 + 上升危险火星
    for (var cb = 0; cb < curbPool.length; cb++) curbPool[cb].visible = false;
    for (var pg3 = 0; pg3 < pitGlowPool.length; pg3++) pitGlowPool[pg3].visible = false;
    for (var ps2 = 0; ps2 < pitSparks.length; ps2++) pitSparks[ps2].visible = false;
    var cbUsed = 0, pgUsed = 0, spUsed = 0;
    var blinkLamp = (Math.floor(st.frame / 14) % 2 === 0) ? 0xff2c18 : 0xffe048;

    for (var k = 0; k < st.pits.length; k++) {
      var pit = st.pits[k];
      if (pit.endCol < startCol - 2 || pit.startCol > endCol + 2) continue;
      var pw = pit.endCol - pit.startCol + 1;
      if (pgUsed < pitGlowPool.length) {
        var pm = pitGlowPool[pgUsed++];
        pm.visible = true;
        pm.scale.set(pw, 1, 1);
        pm.position.set(pit.startCol + pw * 0.5, -0.45 + Math.sin(st.frame * 0.1 + k) * 0.08, 0);
      }
      if (cbUsed + 1 < curbPool.length) {
        var cL = curbPool[cbUsed++];
        cL.visible = true;
        cL.position.set(pit.startCol - 0.22, 2.08, 0);
        cL._lamp.material.color.setHex(blinkLamp);
        var cR = curbPool[cbUsed++];
        cR.visible = true;
        cR.position.set(pit.endCol + 1.22, 2.08, 0);
        cR._lamp.material.color.setHex(blinkLamp);
      }
      for (var sIdx = 0; sIdx < 3 && spUsed < pitSparks.length; sIdx++) {
        var spm = pitSparks[spUsed++];
        spm.visible = true;
        var lifeP = ((st.frame * 0.035 + sIdx * 0.33 + k * 0.2) % 1);
        spm.position.set(
          pit.startCol + 0.4 + ((sIdx * 0.9 + k) % Math.max(1, pw - 0.6)),
          -0.3 + lifeP * 2.2,
          (sIdx - 1) * 0.5
        );
        var sc = (1 - lifeP) * 1.1;
        spm.scale.set(sc, sc, sc);
      }
    }

    // 4 个 3D 国旗传送门
    for (var pt = 0; pt < portalMeshes.length; pt++) {
      var pmObj = portalMeshes[pt];
      var pData = st.portals[pt];
      if (!pData || isTitle) { pmObj.visible = false; continue; }
      pmObj.visible = true;
      pmObj.position.set(pData.col + 0.5, 2.0, 0);
      pmObj._signMat.map = textures.portalFlags[pData.targetCountry % textures.portalFlags.length];
      pmObj._signMat.needsUpdate = true;
      pmObj._ring.rotation.z = st.frame * 0.08;
      pmObj._ring.material.color.setHex(pData.triggered ? 0x607080 : 0xffe040);
    }

    flagGroup.visible = !isTitle;
    castleGroup.visible = !isTitle;
    if (!isTitle) flagCloth.position.y = st.flagY;

    // 3D 金币
    var cUsed = 0;
    for (var cn = 0; cn < coinPool.length; cn++) coinPool[cn].visible = false;
    if (!isTitle) {
      for (var ci = 0; ci < st.coinsList.length; ci++) {
        var cObj = st.coinsList[ci];
        if (cObj.taken || cObj.x < startCol || cObj.x > endCol || cUsed >= coinPool.length) continue;
        var cm = coinPool[cUsed++];
        cm.visible = true;
        cm.position.set(cObj.x, cObj.y + Math.sin(st.frame * 0.1 + ci) * 0.12, 0);
        cm.rotation.y = st.frame * 0.09 + ci;
      }
    }

    // 3D 食人花
    var prUsed = 0;
    for (var pri = 0; pri < piranhaPool.length; pri++) piranhaPool[pri].visible = false;
    if (!isTitle) {
      for (var prj = 0; prj < st.piranhas.length; prj++) {
        var ph = st.piranhas[prj];
        if (!ph.alive || ph.x < startCol - 1 || ph.x > endCol + 1 || prUsed >= piranhaPool.length) continue;
        var prm = piranhaPool[prUsed++];
        prm.visible = (ph.y > ph.baseY - 0.85);
        prm.position.set(ph.x, ph.y, 0);
        prm._mouth.scale.y = 0.6 + 0.6 * Math.abs(Math.sin(st.frame * 0.22));
      }
    }

    // 8 国差异化 3D 敌人
    var eUsed = 0;
    for (var eni = 0; eni < enemyPool.length; eni++) enemyPool[eni].visible = false;
    if (!isTitle) {
      for (var ei = 0; ei < st.enemies.length; ei++) {
        var eObj = st.enemies[ei];
        if (eObj.x < startCol - 2 || eObj.x > endCol + 2 || eUsed >= enemyPool.length) continue;
        var em = enemyPool[eUsed++];
        em.visible = true;
        em.position.set(eObj.x + 0.45, eObj.y, 0);
        em.scale.set(1, eObj.alive ? 1 : 0.25, 1);
        var isKoopa = (eObj.kind === "koopa");
        em._shell.visible = isKoopa;
        em._body.visible = !(isKoopa && eObj.shell);
        em._face.visible = !(isKoopa && eObj.shell);
        em._accRoot.visible = !isKoopa;
        var stepW = Math.sin(st.frame * 0.25 + ei) * 0.1;
        em._footL.position.z = 0.05 + stepW;
        em._footR.position.z = 0.05 - stepW;
        if (eObj.shell && eObj.shellMoving) em.rotation.y += 0.35;
        else em.rotation.y = eObj.vx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      }
    }

    // 道具、火球与粒子
    for (var ii = 0; ii < itemPool.length; ii++) {
      var im = itemPool[ii];
      var it = !isTitle ? st.items[ii] : null;
      im.visible = !!(it && it.alive);
      if (im.visible) {
        im.position.set(it.x + 0.45, it.y, 0);
        im._capMat.color.setHex(it.kind === "1up" ? 0x28b848 : (it.kind === "flower" ? 0xff9020 : 0xe82820));
      }
    }
    for (var fi = 0; fi < firePool.length; fi++) {
      var fm2 = firePool[fi];
      var fb = !isTitle ? st.fireballs[fi] : null;
      fm2.visible = !!fb;
      if (fm2.visible) fm2.position.set(fb.x, fb.y, 0);
    }
    for (var fxi = 0; fxi < fxPool.length; fxi++) {
      var fxm = fxPool[fxi];
      var ptData = st.particles[fxi];
      fxm.visible = !!ptData;
      if (fxm.visible) {
        fxm.position.set(ptData.x, ptData.y, ptData.z);
        fxm.material.color.set(ptData.color);
      }
    }
  }

  function projectToScreen(wx, wy, wz) {
    if (!hasWebGL || !camera || typeof global.THREE === "undefined") {
      return { x: W * 0.5, y: H * 0.4 };
    }
    var v = new global.THREE.Vector3(wx, wy, wz || 0);
    v.project(camera);
    return {
      x: (v.x * 0.5 + 0.5) * W,
      y: (-v.y * 0.5 + 0.5) * H
    };
  }

  function drawOverlayHUD(st) {
    if (!compCtx) return;
    var c = Countries.get(st.countryIdx);
    var fc = c.flagColors || [c.bannerBg, "#ffffff", "#ffe060"];

    if (st.mode === "title") {
      // 紧凑顶部暗金浮雕横幅（留出下方 70% 视野完整展示 3D 马里奥与地标！）
      compCtx.fillStyle = "rgba(148, 24, 18, 0.86)";
      compCtx.fillRect(28, 12, W - 56, 60);
      compCtx.strokeStyle = "#ffe070";
      compCtx.lineWidth = 2;
      compCtx.strokeRect(28, 12, W - 56, 60);

      compCtx.textAlign = "center";
      compCtx.fillStyle = "#240804";
      compCtx.font = "bold 22px PingFang SC, sans-serif";
      compCtx.fillText("超级玛丽 3D", W / 2 + 2, 38);
      compCtx.fillStyle = "#ffe868";
      compCtx.fillText("超级玛丽 3D", W / 2, 36);

      compCtx.fillStyle = "#ffffff";
      compCtx.font = "bold 11px PingFang SC, sans-serif";
      compCtx.fillText("世界巡游 · WORLD TOUR 3D", W / 2, 54);
      compCtx.fillStyle = "#ffdca0";
      compCtx.font = "9px PingFang SC, sans-serif";
      compCtx.fillText("首发站：" + c.zh + " (" + c.musicLabel + ")", W / 2, 66);

      // 紧凑 8 国徽章条
      var bw = 34, gap = 4, totalW = 8 * bw + 7 * gap;
      var bx0 = Math.floor((W - totalW) / 2);
      for (var i = 0; i < 8; i++) {
        var cc = Countries.get(i);
        var bx = bx0 + i * (bw + gap);
        compCtx.fillStyle = i === st.countryIdx ? "#ffe060" : cc.bannerBg;
        compCtx.fillRect(bx, 78, bw, 15);
        if (i === st.countryIdx) {
          compCtx.strokeStyle = "#ffffff";
          compCtx.lineWidth = 1;
          compCtx.strokeRect(bx - 0.5, 77.5, bw + 1, 16);
        }
        compCtx.fillStyle = i === st.countryIdx ? "#201408" : cc.bannerFg;
        compCtx.font = "bold 9px monospace";
        compCtx.fillText(cc.code, bx + bw / 2, 89);
      }

      // 底部利落半透明操作栏（不挡主角与路面）
      compCtx.fillStyle = "rgba(10, 14, 26, 0.78)";
      compCtx.fillRect(36, H - 52, W - 72, 42);
      compCtx.strokeStyle = "rgba(255, 224, 112, 0.7)";
      compCtx.lineWidth = 1;
      compCtx.strokeRect(36.5, H - 51.5, W - 73, 41);

      compCtx.fillStyle = (Math.floor(st.frame / 22) % 2 === 0) ? "#ffe860" : "#ffffff";
      compCtx.font = "bold 13px PingFang SC, sans-serif";
      compCtx.fillText("按 START / A 开始 3D 巡游", W / 2, H - 32);
      compCtx.fillStyle = "#c8dcff";
      compCtx.font = "10px PingFang SC, sans-serif";
      compCtx.fillText("左右 / L / R 随时切换 8 国画风与配乐", W / 2, H - 16);
      return;
    }

    // 切国斜向光波
    if (st.wipeTimer > 0) {
      var prog = 1 - st.wipeTimer / 18;
      var wx = Math.floor(prog * (W + 84)) - 42;
      compCtx.save();
      compCtx.globalAlpha = 0.25 * (st.wipeTimer / 18);
      compCtx.fillStyle = st.wipeColor;
      compCtx.fillRect(wx, 0, 34, H);
      compCtx.fillStyle = "#ffffff";
      compCtx.fillRect(wx + 12, 0, 8, H);
      compCtx.restore();
    }

    // 关卡内顶部 HUD + 进度条 + 8 国打卡护照点
    compCtx.fillStyle = "rgba(10, 12, 24, 0.66)";
    compCtx.fillRect(0, 0, W, 34);
    compCtx.fillStyle = "#ffffff";
    compCtx.font = "bold 11px monospace";
    compCtx.textAlign = "left";
    compCtx.fillText("MARIO " + String(st.score).padStart(6, "0"), 10, 15);
    compCtx.fillStyle = "#ffe040";
    compCtx.fillText("C:" + st.coins, 124, 15);
    compCtx.fillStyle = "#90f0a0";
    compCtx.fillText("1-" + (st.levelIdx + 1), 166, 15);
    compCtx.fillStyle = "#ffffff";
    compCtx.fillText("x" + st.lives, 200, 15);

    // 右上角国旗色国家徽章（切国时轻微高亮描边，不再在画面中间弹大横幅）
    var badgeHi = st.bannerTimer > 110;
    compCtx.fillStyle = c.bannerBg;
    compCtx.fillRect(256, 3, 94, 18);
    compCtx.fillStyle = fc[0]; compCtx.fillRect(257, 4, 4, 5);
    compCtx.fillStyle = fc[1]; compCtx.fillRect(257, 9, 4, 6);
    compCtx.fillStyle = fc[2]; compCtx.fillRect(257, 15, 4, 5);
    compCtx.strokeStyle = badgeHi ? "#ffffff" : "#ffe060";
    compCtx.lineWidth = badgeHi ? 1.8 : 1;
    compCtx.strokeRect(256.5, 3.5, 93, 17);
    compCtx.fillStyle = c.bannerFg;
    compCtx.textAlign = "center";
    compCtx.font = "bold 10px PingFang SC, sans-serif";
    compCtx.fillText(c.zh + " " + c.code, 305, 16);

    // 左侧巡游进度条 + 4 传送门节点
    compCtx.fillStyle = "rgba(255,255,255,0.22)";
    compCtx.fillRect(10, 25, 232, 3);
    for (var pi = 0; pi < st.portals.length; pi++) {
      var px = 10 + (st.portals[pi].col / 190) * 232;
      compCtx.fillStyle = st.portals[pi].triggered ? "#78f098" : "#ffe040";
      compCtx.fillRect(Math.floor(px) - 2, 23, 4, 7);
    }
    if (st.player) {
      var mx = 10 + Math.min(1, st.player.x / 190) * 232;
      compCtx.fillStyle = "#ff4433";
      compCtx.fillRect(Math.floor(mx) - 3, 22, 6, 8);
    }

    // 右侧 8 国护照打卡印章
    for (var vc = 0; vc < 8; vc++) {
      var visited = !!(st.visitedCountries & (1 << vc));
      var vcc = Countries.get(vc);
      compCtx.fillStyle = visited ? ((vcc.flagColors && vcc.flagColors[0]) || "#ffe040") : "rgba(255,255,255,0.22)";
      compCtx.fillRect(256 + vc * 12, 24, 9, 6);
      if (vc === st.countryIdx) {
        compCtx.strokeStyle = "#ffffff";
        compCtx.lineWidth = 1;
        compCtx.strokeRect(255.5 + vc * 12, 23.5, 10, 7);
      }
    }

    if (st.flashTimer > 0) {
      compCtx.fillStyle = "rgba(255,255,255," + (st.flashTimer / 46).toFixed(2) + ")";
      compCtx.fillRect(0, 0, W, H);
    }

    // 真 3D->2D 投影飘字
    for (var j = 0; j < st.popups.length; j++) {
      var pp = st.popups[j];
      var scr = projectToScreen(pp.x, pp.y, 0);
      var tx = Math.max(28, Math.min(W - 28, scr.x));
      var ty = Math.max(46, Math.min(H - 20, scr.y));
      compCtx.font = "bold 11px monospace";
      compCtx.textAlign = "center";
      compCtx.fillStyle = "#121018";
      compCtx.fillText(pp.text, tx + 1, ty + 1);
      compCtx.fillStyle = pp.color;
      compCtx.fillText(pp.text, tx, ty);
    }

    if (st.mode === "paused") {
      compCtx.fillStyle = "rgba(0,0,0,0.58)";
      compCtx.fillRect(0, 0, W, H);
      compCtx.fillStyle = "#ffe060";
      compCtx.font = "bold 16px PingFang SC, sans-serif";
      compCtx.textAlign = "center";
      compCtx.fillText("已暂停 · 按 START 继续", W / 2, H / 2);
    } else if (st.mode === "gameover") {
      compCtx.fillStyle = "rgba(6,8,16,0.78)";
      compCtx.fillRect(0, 0, W, H);
      compCtx.fillStyle = "#ff6858";
      compCtx.font = "bold 18px PingFang SC, sans-serif";
      compCtx.textAlign = "center";
      compCtx.fillText("旅途结束 GAME OVER", W / 2, H * 0.24);
      compCtx.fillStyle = "#ffe060";
      compCtx.font = "12px PingFang SC, sans-serif";
      compCtx.fillText("得分 " + st.score + "  ·  金币 " + st.coins, W / 2, H * 0.32);
      compCtx.fillStyle = "rgba(255,255,255,0.75)";
      compCtx.font = "11px PingFang SC, sans-serif";
      compCtx.fillText("按 START 或 A 重新 3D 环游", W / 2, H * 0.84);
    }
  }

  function renderFrame() {
    if (!compCtx) return;
    var st = World.state();
    if (hasWebGL) {
      syncSceneFromWorld(st);
      renderer.render(scene, camera);
      compCtx.drawImage(glCanvas, 0, 0, W, H);
    } else {
      var c = Countries.get(st.countryIdx);
      var grad = compCtx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, c.skyTop);
      grad.addColorStop(1, c.skyBot);
      compCtx.fillStyle = grad;
      compCtx.fillRect(0, 0, W, H);
    }
    drawOverlayHUD(st);
  }

  global.MWT3D_RENDERER = {
    W: W,
    H: H,
    init: initThree,
    render: renderFrame,
    canvas: function () { return compCanvas; },
    isWebGL: function () { return hasWebGL; }
  };
})(typeof window !== "undefined" ? window : global);
