// 超级玛丽世界巡游3D - 精修 3D 角色、8 国差异化敌人与远景地标建模工厂
(function (global) {
  "use strict";

  function buildMario(T, mats) {
    var g = new T.Group();

    // 圆润背带裤躯干 + 上衣 + 双肩背带 + 金色纽扣
    var belly = new T.Mesh(new T.CylinderGeometry(0.24, 0.27, 0.42, 12), mats.suit);
    belly.position.y = 0.44;
    belly.castShadow = true;
    g.add(belly);

    var chest = new T.Mesh(new T.CylinderGeometry(0.26, 0.25, 0.22, 12), mats.shirt);
    chest.position.y = 0.58;
    chest.castShadow = true;
    g.add(chest);

    var strapL = new T.Mesh(new T.BoxGeometry(0.08, 0.24, 0.08), mats.suit);
    strapL.position.set(0.18, 0.58, 0.11);
    var strapR = strapL.clone();
    strapR.position.z = -0.11;
    var btnMat = new T.MeshPhongMaterial({ color: 0xffe048, shininess: 90 });
    var btnL = new T.Mesh(new T.SphereGeometry(0.045, 8, 8), btnMat);
    btnL.position.set(0.23, 0.48, 0.11);
    var btnR = btnL.clone();
    btnR.position.z = -0.11;
    g.add(strapL, strapR, btnL, btnR);

    // 火焰形态肩披风
    var cape = new T.Mesh(new T.BoxGeometry(0.06, 0.46, 0.48), new T.MeshLambertMaterial({ color: 0xf03020 }));
    cape.position.set(-0.27, 0.44, 0);
    cape.rotation.z = 0.22;
    cape.visible = false;
    g.add(cape);

    // 头部 + 大圆鼻 + 带高光双眼 + 立体胡子
    var head = new T.Mesh(new T.SphereGeometry(0.28, 16, 12), mats.skin);
    head.position.y = 0.9;
    head.castShadow = true;
    g.add(head);

    var nose = new T.Mesh(new T.SphereGeometry(0.115, 10, 8), mats.skin);
    nose.position.set(0.26, 0.87, 0);
    g.add(nose);

    var eyeMat = new T.MeshBasicMaterial({ color: 0x161620 });
    var glintMat = new T.MeshBasicMaterial({ color: 0xffffff });
    var eyeL = new T.Mesh(new T.BoxGeometry(0.06, 0.1, 0.06), eyeMat);
    eyeL.position.set(0.22, 0.94, 0.1);
    var eyeR = eyeL.clone();
    eyeR.position.z = -0.1;
    var gL = new T.Mesh(new T.BoxGeometry(0.02, 0.03, 0.03), glintMat);
    gL.position.set(0.25, 0.96, 0.11);
    var gR = gL.clone();
    gR.position.z = -0.09;
    g.add(eyeL, eyeR, gL, gR);

    var stache = new T.Mesh(new T.BoxGeometry(0.14, 0.07, 0.3), new T.MeshLambertMaterial({ color: 0x2a1408 }));
    stache.position.set(0.23, 0.79, 0);
    g.add(stache);

    // 腿部 + 圆头棕靴
    var bootMat = new T.MeshLambertMaterial({ color: 0x623014 });
    var legL = new T.Group();
    legL.position.set(0, 0.24, 0.13);
    var lUpper = new T.Mesh(new T.CylinderGeometry(0.09, 0.09, 0.18, 8), mats.suit);
    lUpper.position.y = -0.06;
    var lBoot = new T.Mesh(new T.SphereGeometry(0.12, 10, 8), bootMat);
    lBoot.scale.set(1.25, 0.8, 0.95);
    lBoot.position.set(0.04, -0.16, 0);
    legL.add(lUpper, lBoot);

    var legR = legL.clone();
    legR.position.z = -0.13;
    g.add(legL, legR);

    // 手臂 + 白色圆球手套
    var gloveMat = new T.MeshPhongMaterial({ color: 0xffffff, shininess: 40 });
    var armL = new T.Group();
    armL.position.set(0, 0.62, 0.3);
    var aSleeve = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 0.22, 8), mats.shirt);
    aSleeve.position.y = -0.1;
    var aGlove = new T.Mesh(new T.SphereGeometry(0.11, 10, 8), gloveMat);
    aGlove.position.y = -0.22;
    armL.add(aSleeve, aGlove);

    var armR = armL.clone();
    armR.position.z = -0.3;
    g.add(armL, armR);

    // 8 国 3D 专属帽子
    var hatRoot = new T.Group();
    hatRoot.position.y = 1.1;
    g.add(hatRoot);
    var hats = [];

    for (var i = 0; i < 8; i++) {
      var hg = new T.Group();
      hg.visible = (i === 0);
      if (i === 0) {
        var cap0 = new T.Mesh(new T.SphereGeometry(0.3, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), mats.hatMain);
        cap0.position.y = -0.02;
        var rim0 = new T.Mesh(new T.TorusGeometry(0.29, 0.035, 6, 16), mats.hatTrim);
        rim0.rotation.x = Math.PI / 2;
        var bead = new T.Mesh(new T.SphereGeometry(0.08, 8, 8), mats.hatTrim);
        bead.position.y = 0.29;
        hg.add(cap0, rim0, bead);
      } else if (i === 1) {
        var band = new T.Mesh(new T.CylinderGeometry(0.3, 0.3, 0.13, 14), new T.MeshLambertMaterial({ color: 0xffffff }));
        var sunD = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 0.04, 10), new T.MeshBasicMaterial({ color: 0xe02020 }));
        sunD.rotation.z = Math.PI / 2;
        sunD.position.set(0.29, 0, 0);
        var tail = new T.Mesh(new T.BoxGeometry(0.3, 0.07, 0.08), new T.MeshLambertMaterial({ color: 0xffffff }));
        tail.position.set(-0.36, -0.02, 0);
        hg.add(band, sunD, tail);
      } else if (i === 2) {
        var crown = new T.Mesh(new T.BoxGeometry(0.46, 0.34, 0.66), mats.hatMain);
        crown.position.y = -0.02;
        var stripe = new T.Mesh(new T.BoxGeometry(0.48, 0.08, 0.68), mats.hatTrim);
        stripe.position.y = 0.06;
        hg.add(crown, stripe);
      } else if (i === 3) {
        var beret = new T.Mesh(new T.CylinderGeometry(0.37, 0.26, 0.14, 14), mats.hatMain);
        beret.rotation.z = -0.22;
        beret.position.y = 0.06;
        var stem = new T.Mesh(new T.BoxGeometry(0.06, 0.08, 0.06), mats.hatMain);
        stem.position.y = 0.16;
        hg.add(beret, stem);
      } else if (i === 4) {
        var furMat = new T.MeshLambertMaterial({ color: 0x827066 });
        var fur = new T.Mesh(new T.BoxGeometry(0.56, 0.26, 0.62), furMat);
        fur.position.y = 0.04;
        var earL = new T.Mesh(new T.BoxGeometry(0.22, 0.28, 0.1), furMat);
        earL.position.set(0, -0.14, 0.32);
        var earR = earL.clone(); earR.position.z = -0.32;
        var star = new T.Mesh(new T.BoxGeometry(0.06, 0.11, 0.11), new T.MeshBasicMaterial({ color: 0xe82828 }));
        star.position.set(0.28, 0.05, 0);
        hg.add(fur, earL, earR, star);
      } else if (i === 5) {
        var brim = new T.Mesh(new T.CylinderGeometry(0.62, 0.64, 0.07, 16), mats.hatMain);
        brim.position.y = 0.02;
        var topC = new T.Mesh(new T.ConeGeometry(0.28, 0.34, 12), mats.hatMain);
        topC.position.y = 0.2;
        var trim = new T.Mesh(new T.CylinderGeometry(0.26, 0.28, 0.07, 12), mats.hatTrim);
        trim.position.y = 0.09;
        hg.add(brim, topC, trim);
      } else if (i === 6) {
        var turb = new T.Mesh(new T.TorusGeometry(0.24, 0.12, 8, 14), mats.hatMain);
        turb.rotation.x = Math.PI / 2;
        turb.position.y = 0.04;
        var dome = new T.Mesh(new T.SphereGeometry(0.24, 10, 8), mats.hatMain);
        dome.position.y = 0.08;
        var gem = new T.Mesh(new T.OctahedronGeometry(0.09), mats.hatTrim);
        gem.position.set(0.32, 0.08, 0);
        hg.add(turb, dome, gem);
      } else {
        var capU = new T.Mesh(new T.SphereGeometry(0.3, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mats.hatMain);
        var visor = new T.Mesh(new T.BoxGeometry(0.28, 0.05, 0.44), mats.hatTrim);
        visor.position.set(0.28, 0, 0);
        hg.add(capU, visor);
      }
      hatRoot.add(hg);
      hats.push(hg);
    }

    return {
      group: g,
      limbs: { legL: legL, legR: legR, armL: armL, armR: armR },
      hats: hats,
      cape: cape
    };
  }

  // 8 国差异化 3D 敌人单元（含专属头饰/造型配件 + 乌龟壳）
  function buildEnemyUnit(T, mats) {
    var eg = new T.Group();
    var eb = new T.Mesh(new T.SphereGeometry(0.42, 12, 10), mats.enemyBody);
    eb.position.y = 0.44;
    eb.castShadow = true;
    var eFace = new T.Mesh(new T.BoxGeometry(0.44, 0.24, 0.44), mats.enemyAccent);
    eFace.position.set(0, 0.46, 0.24);
    var eye1 = new T.Mesh(new T.BoxGeometry(0.1, 0.12, 0.08), new T.MeshBasicMaterial({ color: 0x000000 }));
    eye1.position.set(-0.12, 0.52, 0.45);
    var eye2 = eye1.clone(); eye2.position.x = 0.12;

    var footMat = new T.MeshLambertMaterial({ color: 0x3a2010 });
    var footL = new T.Mesh(new T.SphereGeometry(0.14, 8, 6), footMat);
    footL.position.set(-0.18, 0.1, 0.05);
    var footR = footL.clone(); footR.position.x = 0.18;

    var shell = new T.Mesh(new T.SphereGeometry(0.46, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.65), mats.koopaShell);
    shell.position.y = 0.32;
    shell.castShadow = true;

    // 8 国专属 3D 配件组
    var accRoot = new T.Group();
    var accs = [];
    for (var i = 0; i < 8; i++) {
      var ag = new T.Group();
      ag.visible = (i === 0);
      if (i === 0) {
        // 中国熊猫圆耳 + 红头带
        var earMat = new T.MeshLambertMaterial({ color: 0x16161e });
        var pe1 = new T.Mesh(new T.SphereGeometry(0.15, 8, 8), earMat);
        pe1.position.set(-0.26, 0.82, 0);
        var pe2 = pe1.clone(); pe2.position.x = 0.26;
        var hb = new T.Mesh(new T.CylinderGeometry(0.42, 0.42, 0.1, 12), new T.MeshBasicMaterial({ color: 0xe02828 }));
        hb.position.y = 0.68;
        ag.add(pe1, pe2, hb);
      } else if (i === 1) {
        // 日本浪人宽斗笠
        var kasa = new T.Mesh(new T.ConeGeometry(0.62, 0.28, 12), new T.MeshLambertMaterial({ color: 0xe4c068 }));
        kasa.position.y = 0.88;
        ag.add(kasa);
      } else if (i === 2) {
        // 埃及木乃伊绷带环 + 黄眼
        var bnd = new T.Mesh(new T.TorusGeometry(0.42, 0.06, 6, 12), new T.MeshLambertMaterial({ color: 0xf4ecd4 }));
        bnd.rotation.x = Math.PI / 2;
        bnd.position.y = 0.6;
        var bnd2 = bnd.clone(); bnd2.position.y = 0.34;
        ag.add(bnd, bnd2);
      } else if (i === 3) {
        // 法国小贝雷帽
        var fb = new T.Mesh(new T.CylinderGeometry(0.34, 0.24, 0.12, 12), new T.MeshLambertMaterial({ color: 0xc82438 }));
        fb.position.y = 0.86;
        fb.rotation.z = -0.2;
        ag.add(fb);
      } else if (i === 4) {
        // 俄罗斯套娃金冠
        var mc = new T.Mesh(new T.ConeGeometry(0.32, 0.32, 10), new T.MeshLambertMaterial({ color: 0xffd448 }));
        mc.position.y = 0.9;
        ag.add(mc);
      } else if (i === 5) {
        // 墨西哥红辣椒绿蒂
        var st = new T.Mesh(new T.CylinderGeometry(0.06, 0.12, 0.28, 8), new T.MeshLambertMaterial({ color: 0x34b848 }));
        st.position.y = 0.92;
        st.rotation.z = 0.25;
        ag.add(st);
      } else if (i === 6) {
        // 印度眼镜蛇宽颈冠
        var hood = new T.Mesh(new T.BoxGeometry(0.95, 0.44, 0.12), new T.MeshLambertMaterial({ color: 0x38a848 }));
        hood.position.set(0, 0.56, -0.1);
        var mark = new T.Mesh(new T.BoxGeometry(0.4, 0.16, 0.15), new T.MeshBasicMaterial({ color: 0xf8d840 }));
        mark.position.set(0, 0.62, -0.1);
        ag.add(hood, mark);
      } else {
        // 美国街舞墨镜
        var shades = new T.Mesh(new T.BoxGeometry(0.58, 0.16, 0.12), new T.MeshPhongMaterial({ color: 0xffe040, shininess: 90 }));
        shades.position.set(0, 0.54, 0.44);
        ag.add(shades);
      }
      accRoot.add(ag);
      accs.push(ag);
    }

    eg.add(eb, eFace, eye1, eye2, footL, footR, shell, accRoot);
    eg._shell = shell;
    eg._body = eb;
    eg._face = eFace;
    eg._accRoot = accRoot;
    eg._accs = accs;
    eg._footL = footL;
    eg._footR = footR;
    return eg;
  }

  function buildPiranhaUnit(T) {
    var g = new T.Group();
    var stem = new T.Mesh(new T.CylinderGeometry(0.14, 0.14, 0.7, 8), new T.MeshLambertMaterial({ color: 0x28a848 }));
    stem.position.y = 0.35;
    var head = new T.Mesh(new T.SphereGeometry(0.34, 10, 8), new T.MeshLambertMaterial({ color: 0xe82824 }));
    head.position.y = 0.85;
    var spot1 = new T.Mesh(new T.SphereGeometry(0.09, 6, 6), new T.MeshBasicMaterial({ color: 0xffffff }));
    spot1.position.set(0.2, 0.9, 0.22);
    var spot2 = spot1.clone(); spot2.position.set(-0.22, 0.85, 0.2);
    var mouth = new T.Mesh(new T.BoxGeometry(0.46, 0.16, 0.38), new T.MeshBasicMaterial({ color: 0xffffff }));
    mouth.position.set(0, 1.04, 0.08);
    g.add(stem, head, spot1, spot2, mouth);
    g._head = head;
    g._mouth = mouth;
    return g;
  }

  function buildAllLandmarks(T, textures) {
    var landmarkGroups = [];
    for (var i = 0; i < 8; i++) {
      var group = new T.Group();
      group.visible = (i === 0);

      for (var rep = 0; rep < 2; rep++) {
        var unit = new T.Group();
        unit.position.set(rep * 26, 0, -10.5);

        if (i === 0) {
          var wallMat = new T.MeshLambertMaterial({ color: 0x3b6e5c });
          var wall = new T.Mesh(new T.BoxGeometry(24, 3.2, 1.4), wallMat);
          wall.position.set(6, 1.6, 0);
          unit.add(wall);
          for (var c = -5; c < 18; c += 1.6) {
            var tooth = new T.Mesh(new T.BoxGeometry(0.8, 0.6, 1.4), wallMat);
            tooth.position.set(c, 3.5, 0);
            unit.add(tooth);
          }
          var tower = new T.Mesh(new T.BoxGeometry(3.2, 5.2, 2.2), new T.MeshLambertMaterial({ color: 0x2d5848 }));
          tower.position.set(-2, 2.6, 0);
          unit.add(tower);
          // 宝塔 + 三层金檐 + 塔尖（位于长城后方避免穿模）
          var pagBody = new T.Mesh(new T.CylinderGeometry(1.35, 1.75, 6.2, 8), new T.MeshLambertMaterial({ color: 0xa42820 }));
          pagBody.position.set(10, 4.8, -2.4);
          unit.add(pagBody);
          for (var tier = 0; tier < 3; tier++) {
            var roof = new T.Mesh(new T.ConeGeometry(2.65 - tier * 0.4, 0.92, 8), new T.MeshLambertMaterial({ color: 0xf0ae30 }));
            roof.position.set(10, 3.9 + tier * 1.9, -2.4);
            unit.add(roof);
          }
          var spire0 = new T.Mesh(new T.CylinderGeometry(0.08, 0.14, 1.3, 6), new T.MeshBasicMaterial({ color: 0xffe060 }));
          spire0.position.set(10, 8.6, -2.4);
          unit.add(spire0);
        } else if (i === 1) {
          var mt = new T.Mesh(new T.ConeGeometry(6.8, 7.8, 12), new T.MeshLambertMaterial({ color: 0x48629c }));
          mt.position.set(5, 3.8, -2);
          var snow = new T.Mesh(new T.ConeGeometry(2.5, 2.9, 12), new T.MeshLambertMaterial({ color: 0xf6faff }));
          snow.position.set(5, 6.3, -2);
          unit.add(mt, snow);
          var toriiMat = new T.MeshLambertMaterial({ color: 0xd82824 });
          var p1 = new T.Mesh(new T.CylinderGeometry(0.28, 0.32, 4.8, 10), toriiMat);
          p1.position.set(14, 2.4, 1);
          var p2 = p1.clone(); p2.position.x = 17.6;
          var topB = new T.Mesh(new T.BoxGeometry(5.6, 0.55, 0.72), toriiMat);
          topB.position.set(15.8, 4.7, 1);
          var capB = new T.Mesh(new T.BoxGeometry(6.0, 0.22, 0.8), new T.MeshLambertMaterial({ color: 0x1c1824 }));
          capB.position.set(15.8, 5.05, 1);
          var subB = new T.Mesh(new T.BoxGeometry(4.3, 0.35, 0.5), toriiMat);
          subB.position.set(15.8, 3.7, 1);
          // 樱花树冠球
          var sak = new T.Mesh(new T.SphereGeometry(1.5, 10, 8), new T.MeshLambertMaterial({ color: 0xffa4cc }));
          sak.position.set(11.6, 2.6, 0.5);
          unit.add(p1, p2, topB, capB, subB, sak);
        } else if (i === 2) {
          var pyrMat = new T.MeshLambertMaterial({ color: 0xe2a642 });
          var py1 = new T.Mesh(new T.ConeGeometry(6.0, 6.8, 4), pyrMat);
          py1.rotation.y = Math.PI / 4; py1.position.set(3, 3.4, -2);
          var py2 = new T.Mesh(new T.ConeGeometry(4.2, 4.8, 4), new T.MeshLambertMaterial({ color: 0xc88a30 }));
          py2.rotation.y = Math.PI / 4; py2.position.set(11, 2.4, -3);
          var sphinx = new T.Mesh(new T.BoxGeometry(3.8, 1.8, 1.6), new T.MeshLambertMaterial({ color: 0xb47628 }));
          sphinx.position.set(16, 0.9, 0.5);
          var spHead = new T.Mesh(new T.BoxGeometry(1.3, 1.6, 1.3), new T.MeshLambertMaterial({ color: 0xd09238 }));
          spHead.position.set(14.8, 2.3, 0.5);
          unit.add(py1, py2, sphinx, spHead);
        } else if (i === 3) {
          var iron = new T.MeshLambertMaterial({ color: 0x4e587c });
          var eBase = new T.Mesh(new T.ConeGeometry(3.5, 4.6, 4), iron);
          eBase.rotation.y = Math.PI / 4; eBase.position.set(4, 2.3, -1);
          var deck1 = new T.Mesh(new T.BoxGeometry(3.4, 0.3, 3.4), new T.MeshLambertMaterial({ color: 0xffe070 }));
          deck1.position.set(4, 3.6, -1);
          var eMid = new T.Mesh(new T.ConeGeometry(1.8, 5.2, 4), iron);
          eMid.rotation.y = Math.PI / 4; eMid.position.set(4, 5.8, -1);
          var eSpire = new T.Mesh(new T.CylinderGeometry(0.1, 0.4, 3.2, 8), iron);
          eSpire.position.set(4, 9.2, -1);
          var beacon = new T.Mesh(new T.SphereGeometry(0.32, 8, 8), new T.MeshBasicMaterial({ color: 0xfff080 }));
          beacon.position.set(4, 10.9, -1);
          var arcL = new T.Mesh(new T.BoxGeometry(1.2, 3.8, 1.6), new T.MeshLambertMaterial({ color: 0x868ea8 }));
          arcL.position.set(13, 1.9, 0);
          var arcR = arcL.clone(); arcR.position.x = 16;
          var arcT = new T.Mesh(new T.BoxGeometry(4.6, 1.5, 1.7), new T.MeshLambertMaterial({ color: 0x98a0bc }));
          arcT.position.set(14.5, 4.4, 0);
          unit.add(eBase, deck1, eMid, eSpire, beacon, arcL, arcR, arcT);
        } else if (i === 4) {
          var chBase = new T.Mesh(new T.BoxGeometry(8.8, 3.6, 2.6), new T.MeshLambertMaterial({ color: 0xdce0ec }));
          chBase.position.set(8, 1.8, -1);
          unit.add(chBase);
          var dCols = [0xe04040, 0xf4c030, 0x30a860];
          for (var d = 0; d < 3; d++) {
            var tx = 5 + d * 3;
            var th = d === 1 ? 3.4 : 2.1;
            var tw = new T.Mesh(new T.CylinderGeometry(0.8, 0.92, th, 10), new T.MeshLambertMaterial({ color: 0xf4f8ff }));
            tw.position.set(tx, 3.6 + th / 2, -1);
            var bulb = new T.Mesh(new T.SphereGeometry(1.2, 12, 10), new T.MeshLambertMaterial({ color: dCols[d] }));
            bulb.position.set(tx, 3.6 + th + 0.75, -1);
            var tip = new T.Mesh(new T.ConeGeometry(0.55, 1.3, 8), new T.MeshLambertMaterial({ color: 0xffe060 }));
            tip.position.set(tx, 3.6 + th + 1.85, -1);
            unit.add(tw, bulb, tip);
          }
        } else if (i === 5) {
          var mMat = new T.MeshLambertMaterial({ color: 0xa85c34 });
          for (var st = 0; st < 4; st++) {
            var stepBox = new T.Mesh(new T.BoxGeometry(8.2 - st * 1.6, 1.25, 5 - st * 0.9), mMat);
            stepBox.position.set(5, 0.62 + st * 1.25, -1);
            unit.add(stepBox);
          }
          var temple = new T.Mesh(new T.BoxGeometry(2.2, 1.2, 2.0), new T.MeshLambertMaterial({ color: 0xc87a48 }));
          temple.position.set(5, 5.5, -1);
          unit.add(temple);
          var cacMat = new T.MeshLambertMaterial({ color: 0x2c9040 });
          var trunk = new T.Mesh(new T.CylinderGeometry(0.42, 0.46, 4.4, 10), cacMat);
          trunk.position.set(15, 2.2, 0.5);
          var arm1 = new T.Mesh(new T.CylinderGeometry(0.28, 0.28, 1.8, 8), cacMat);
          arm1.position.set(14.1, 2.9, 0.5);
          var arm2 = arm1.clone(); arm2.position.set(15.9, 2.4, 0.5);
          var bloom = new T.Mesh(new T.SphereGeometry(0.32, 8, 8), new T.MeshBasicMaterial({ color: 0xff6888 }));
          bloom.position.set(15, 4.5, 0.5);
          unit.add(trunk, arm1, arm2, bloom);
        } else if (i === 6) {
          var marble = new T.MeshLambertMaterial({ color: 0xf0eaf8 });
          var taj = new T.Mesh(new T.BoxGeometry(7.0, 3.8, 3.2), marble);
          taj.position.set(8, 1.9, -1);
          var arch = new T.Mesh(new T.BoxGeometry(1.8, 2.4, 3.3), new T.MeshBasicMaterial({ color: 0x4e2c58 }));
          arch.position.set(8, 1.2, -1);
          var dome = new T.Mesh(new T.SphereGeometry(2.3, 14, 10), marble);
          dome.position.set(8, 4.6, -1);
          var spire = new T.Mesh(new T.ConeGeometry(0.25, 1.5, 8), new T.MeshLambertMaterial({ color: 0xf4c848 }));
          spire.position.set(8, 7.2, -1);
          var minL = new T.Mesh(new T.CylinderGeometry(0.35, 0.45, 5.4, 8), marble);
          minL.position.set(3.0, 2.7, -1);
          var minR = minL.clone(); minR.position.x = 13.0;
          unit.add(taj, arch, dome, spire, minL, minR);
        } else {
          var skyMat = new T.MeshLambertMaterial({ map: textures.skyscraper });
          var b1 = new T.Mesh(new T.BoxGeometry(2.6, 7.4, 2.4), skyMat);
          b1.position.set(2, 3.7, -1.5);
          var b2 = new T.Mesh(new T.BoxGeometry(3.1, 9.8, 2.6), skyMat);
          b2.position.set(5.5, 4.9, -2);
          var b3 = new T.Mesh(new T.BoxGeometry(2.4, 6.0, 2.2), skyMat);
          b3.position.set(9, 3.0, -1.5);
          var libMat = new T.MeshLambertMaterial({ color: 0x4cb0a0 });
          var ped = new T.Mesh(new T.BoxGeometry(2.2, 2.2, 2.2), new T.MeshLambertMaterial({ color: 0x7a7c88 }));
          ped.position.set(15, 1.1, 0);
          var lady = new T.Mesh(new T.CylinderGeometry(0.6, 0.9, 3.8, 10), libMat);
          lady.position.set(15, 4.1, 0);
          var torch = new T.Mesh(new T.SphereGeometry(0.38, 8, 8), new T.MeshBasicMaterial({ color: 0xffe040 }));
          torch.position.set(15.8, 6.6, 0);
          unit.add(b1, b2, b3, ped, lady, torch);
        }
        group.add(unit);
      }
      landmarkGroups.push(group);
    }
    return landmarkGroups;
  }

  global.MWT3D_MODELS = {
    buildMario: buildMario,
    buildEnemyUnit: buildEnemyUnit,
    buildPiranhaUnit: buildPiranhaUnit,
    buildAllLandmarks: buildAllLandmarks
  };
})(typeof window !== "undefined" ? window : global);
