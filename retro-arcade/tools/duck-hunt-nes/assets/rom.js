// assets/rom.js - 打鸭子 离线自包含 ROM
// Deflate 9 高压缩 + Z85 紧凑编码，加载时在主线程极速纯 JS 解压，无网络请求
(function () {
/*! tiny-inflate 1.0.3 — Copyright (c) 2015-present Devon Govett — MIT License
 * https://github.com/foliojs/tiny-inflate
 * MIT License
 *
 * Copyright (c) 2015-present Devon Govett
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
var TINF_OK = 0;
var TINF_DATA_ERROR = -3;

function Tree() {
  this.table = new Uint16Array(16);   /* table of code length counts */
  this.trans = new Uint16Array(288);  /* code -> symbol translation table */
}

function Data(source, dest) {
  this.source = source;
  this.sourceIndex = 0;
  this.tag = 0;
  this.bitcount = 0;
  
  this.dest = dest;
  this.destLen = 0;
  
  this.ltree = new Tree();  /* dynamic length/symbol tree */
  this.dtree = new Tree();  /* dynamic distance tree */
}

/* --------------------------------------------------- *
 * -- uninitialized global data (static structures) -- *
 * --------------------------------------------------- */

var sltree = new Tree();
var sdtree = new Tree();

/* extra bits and base tables for length codes */
var length_bits = new Uint8Array(30);
var length_base = new Uint16Array(30);

/* extra bits and base tables for distance codes */
var dist_bits = new Uint8Array(30);
var dist_base = new Uint16Array(30);

/* special ordering of code length codes */
var clcidx = new Uint8Array([
  16, 17, 18, 0, 8, 7, 9, 6,
  10, 5, 11, 4, 12, 3, 13, 2,
  14, 1, 15
]);

/* used by tinf_decode_trees, avoids allocations every call */
var code_tree = new Tree();
var lengths = new Uint8Array(288 + 32);

/* ----------------------- *
 * -- utility functions -- *
 * ----------------------- */

/* build extra bits and base tables */
function tinf_build_bits_base(bits, base, delta, first) {
  var i, sum;

  /* build bits table */
  for (i = 0; i < delta; ++i) bits[i] = 0;
  for (i = 0; i < 30 - delta; ++i) bits[i + delta] = i / delta | 0;

  /* build base table */
  for (sum = first, i = 0; i < 30; ++i) {
    base[i] = sum;
    sum += 1 << bits[i];
  }
}

/* build the fixed huffman trees */
function tinf_build_fixed_trees(lt, dt) {
  var i;

  /* build fixed length tree */
  for (i = 0; i < 7; ++i) lt.table[i] = 0;

  lt.table[7] = 24;
  lt.table[8] = 152;
  lt.table[9] = 112;

  for (i = 0; i < 24; ++i) lt.trans[i] = 256 + i;
  for (i = 0; i < 144; ++i) lt.trans[24 + i] = i;
  for (i = 0; i < 8; ++i) lt.trans[24 + 144 + i] = 280 + i;
  for (i = 0; i < 112; ++i) lt.trans[24 + 144 + 8 + i] = 144 + i;

  /* build fixed distance tree */
  for (i = 0; i < 5; ++i) dt.table[i] = 0;

  dt.table[5] = 32;

  for (i = 0; i < 32; ++i) dt.trans[i] = i;
}

/* given an array of code lengths, build a tree */
var offs = new Uint16Array(16);

function tinf_build_tree(t, lengths, off, num) {
  var i, sum;

  /* clear code length count table */
  for (i = 0; i < 16; ++i) t.table[i] = 0;

  /* scan symbol lengths, and sum code length counts */
  for (i = 0; i < num; ++i) t.table[lengths[off + i]]++;

  t.table[0] = 0;

  /* compute offset table for distribution sort */
  for (sum = 0, i = 0; i < 16; ++i) {
    offs[i] = sum;
    sum += t.table[i];
  }

  /* create code->symbol translation table (symbols sorted by code) */
  for (i = 0; i < num; ++i) {
    if (lengths[off + i]) t.trans[offs[lengths[off + i]]++] = i;
  }
}

/* ---------------------- *
 * -- decode functions -- *
 * ---------------------- */

/* get one bit from source stream */
function tinf_getbit(d) {
  /* check if tag is empty */
  if (!d.bitcount--) {
    /* load next tag */
    d.tag = d.source[d.sourceIndex++];
    d.bitcount = 7;
  }

  /* shift bit out of tag */
  var bit = d.tag & 1;
  d.tag >>>= 1;

  return bit;
}

/* read a num bit value from a stream and add base */
function tinf_read_bits(d, num, base) {
  if (!num)
    return base;

  while (d.bitcount < 24) {
    d.tag |= d.source[d.sourceIndex++] << d.bitcount;
    d.bitcount += 8;
  }

  var val = d.tag & (0xffff >>> (16 - num));
  d.tag >>>= num;
  d.bitcount -= num;
  return val + base;
}

/* given a data stream and a tree, decode a symbol */
function tinf_decode_symbol(d, t) {
  while (d.bitcount < 24) {
    d.tag |= d.source[d.sourceIndex++] << d.bitcount;
    d.bitcount += 8;
  }
  
  var sum = 0, cur = 0, len = 0;
  var tag = d.tag;

  /* get more bits while code value is above sum */
  do {
    cur = 2 * cur + (tag & 1);
    tag >>>= 1;
    ++len;

    sum += t.table[len];
    cur -= t.table[len];
  } while (cur >= 0);
  
  d.tag = tag;
  d.bitcount -= len;

  return t.trans[sum + cur];
}

/* given a data stream, decode dynamic trees from it */
function tinf_decode_trees(d, lt, dt) {
  var hlit, hdist, hclen;
  var i, num, length;

  /* get 5 bits HLIT (257-286) */
  hlit = tinf_read_bits(d, 5, 257);

  /* get 5 bits HDIST (1-32) */
  hdist = tinf_read_bits(d, 5, 1);

  /* get 4 bits HCLEN (4-19) */
  hclen = tinf_read_bits(d, 4, 4);

  for (i = 0; i < 19; ++i) lengths[i] = 0;

  /* read code lengths for code length alphabet */
  for (i = 0; i < hclen; ++i) {
    /* get 3 bits code length (0-7) */
    var clen = tinf_read_bits(d, 3, 0);
    lengths[clcidx[i]] = clen;
  }

  /* build code length tree */
  tinf_build_tree(code_tree, lengths, 0, 19);

  /* decode code lengths for the dynamic trees */
  for (num = 0; num < hlit + hdist;) {
    var sym = tinf_decode_symbol(d, code_tree);

    switch (sym) {
      case 16:
        /* copy previous code length 3-6 times (read 2 bits) */
        var prev = lengths[num - 1];
        for (length = tinf_read_bits(d, 2, 3); length; --length) {
          lengths[num++] = prev;
        }
        break;
      case 17:
        /* repeat code length 0 for 3-10 times (read 3 bits) */
        for (length = tinf_read_bits(d, 3, 3); length; --length) {
          lengths[num++] = 0;
        }
        break;
      case 18:
        /* repeat code length 0 for 11-138 times (read 7 bits) */
        for (length = tinf_read_bits(d, 7, 11); length; --length) {
          lengths[num++] = 0;
        }
        break;
      default:
        /* values 0-15 represent the actual code lengths */
        lengths[num++] = sym;
        break;
    }
  }

  /* build dynamic trees */
  tinf_build_tree(lt, lengths, 0, hlit);
  tinf_build_tree(dt, lengths, hlit, hdist);
}

/* ----------------------------- *
 * -- block inflate functions -- *
 * ----------------------------- */

/* given a stream and two trees, inflate a block of data */
function tinf_inflate_block_data(d, lt, dt) {
  while (1) {
    var sym = tinf_decode_symbol(d, lt);

    /* check for end of block */
    if (sym === 256) {
      return TINF_OK;
    }

    if (sym < 256) {
      d.dest[d.destLen++] = sym;
    } else {
      var length, dist, offs;
      var i;

      sym -= 257;

      /* possibly get more bits from length code */
      length = tinf_read_bits(d, length_bits[sym], length_base[sym]);

      dist = tinf_decode_symbol(d, dt);

      /* possibly get more bits from distance code */
      offs = d.destLen - tinf_read_bits(d, dist_bits[dist], dist_base[dist]);

      /* copy match */
      for (i = offs; i < offs + length; ++i) {
        d.dest[d.destLen++] = d.dest[i];
      }
    }
  }
}

/* inflate an uncompressed block of data */
function tinf_inflate_uncompressed_block(d) {
  var length, invlength;
  var i;
  
  /* unread from bitbuffer */
  while (d.bitcount > 8) {
    d.sourceIndex--;
    d.bitcount -= 8;
  }

  /* get length */
  length = d.source[d.sourceIndex + 1];
  length = 256 * length + d.source[d.sourceIndex];

  /* get one's complement of length */
  invlength = d.source[d.sourceIndex + 3];
  invlength = 256 * invlength + d.source[d.sourceIndex + 2];

  /* check length */
  if (length !== (~invlength & 0x0000ffff))
    return TINF_DATA_ERROR;

  d.sourceIndex += 4;

  /* copy block */
  for (i = length; i; --i)
    d.dest[d.destLen++] = d.source[d.sourceIndex++];

  /* make sure we start next block on a byte boundary */
  d.bitcount = 0;

  return TINF_OK;
}

/* inflate stream from source to dest */
function tinf_uncompress(source, dest) {
  var d = new Data(source, dest);
  var bfinal, btype, res;

  do {
    /* read final block flag */
    bfinal = tinf_getbit(d);

    /* read block type (2 bits) */
    btype = tinf_read_bits(d, 2, 0);

    /* decompress block */
    switch (btype) {
      case 0:
        /* decompress uncompressed block */
        res = tinf_inflate_uncompressed_block(d);
        break;
      case 1:
        /* decompress block with fixed huffman trees */
        res = tinf_inflate_block_data(d, sltree, sdtree);
        break;
      case 2:
        /* decompress block with dynamic huffman trees */
        tinf_decode_trees(d, d.ltree, d.dtree);
        res = tinf_inflate_block_data(d, d.ltree, d.dtree);
        break;
      default:
        res = TINF_DATA_ERROR;
    }

    if (res !== TINF_OK)
      throw new Error('Data error');

  } while (!bfinal);

  if (d.destLen < d.dest.length) {
    if (typeof d.dest.slice === 'function')
      return d.dest.slice(0, d.destLen);
    else
      return d.dest.subarray(0, d.destLen);
  }
  
  return d.dest;
}

/* -------------------- *
 * -- initialization -- *
 * -------------------- */







/* build fixed huffman trees */
tinf_build_fixed_trees(sltree, sdtree);
tinf_build_bits_base(length_bits, length_base, 4, 3);
tinf_build_bits_base(dist_bits, dist_base, 2, 1);
length_bits[28] = 0;
length_base[28] = 258;


/* build fixed huffman trees */
tinf_build_fixed_trees(sltree, sdtree);
tinf_build_bits_base(length_bits, length_base, 4, 3);
tinf_build_bits_base(dist_bits, dist_base, 2, 1);
length_bits[28] = 0;
length_base[28] = 258;

var Z = ")yW<{6iiQyE=&30g!<fFx>-aCoW=*wS1qk0!.gcOsw49lqE<+-Qam=yT9{NLrRv}oqS]m?s$Bz2rf&{sBExwyTS1DLb#tG#l(o66c#R$RftaV!eI}sdNp2zddfYFwjIKa}Pyp%NgNSsgEl45SD^s>HOibg-k6#m41vkpfOl--yRn@V+/Ae062ZbHEK8A2U[]zUH:]I)UG3A837A[cj>tpvjeJmj&-ky9xHAi3OmPEIT2u2CEh5eX{S{yH9sPG}tu@n#88qxca(p$VeJo&AZvgo/s:)ZC[mY<i&6/F$KHPa6iT=].-fgf:pq>6mc(PvO](Xj73sX%VDelXfHx7RQJi^v3XDZKV%vD{W:11z&*q(+8BA&)Fvgx[]bjBS87NmlX&@T>xm+Bmq]+bSHcnz-NDC:eJ%2#rakDSjm3q%6WQ^$/7<158yOX=OO?7?K:JMl>^nTIQctH(3%iRbPvA9(/h-6C:J>O#c@@o}u79Q[7{WmnR0.QN0=$zo^08!CIUt[07PKK4lKq=o7TMNyyIji]-rLB>2pKUM3NA=Dy!Dqn%/4j?WGf&eMlJzZ:{gDQTtk&z&7aPu8#ngwTKV1pF(BjQ%ywEg}K!6x]s{h5NxCnJ#HoXtl!Y8jgggldUzsimE#=5m?8/5buhMS%D&x7-67R:YKXt=Yr3r/.DmE-U$xxpdfn:)b6tmLRa>7cN9Rzip$.MQCb0ku5=xmViBT3Rp*BvhAgchQn1xR9F<7mx0L]1bi9jnP-QvYbp!q*NCZSl-VwZV&$LFp8q2vYk}M>]htJ.zL:V]=mqdui^7>k<iSN{v1e9]-=coH%Wk%<O*pQ.4Ymf4}fq&8#FBW!2y^L8D8)dVJ}2HZGai$0o=rZ4sAb8qL.h8e!Fu}1%9+PQttsL6xz5E5+WJosg5qpMr+}{&iFUDcThGI8*g#>8}N2cqE6zGM$<eLNL(jrtu<1e?y6sP-hYOR692cr+M7:r-XLeihQ:]Rom6({s+4UQDSckRQ>Saf7JA#<g/wi>]Hr}iLQpp6vSSIctdIGQ(BmyW^+T=MEjTNi}DFpQYVBn:d?uiTX{.7nxoOn$1InqtVKCQFO[r.l8av^Y7n}T8jhwuQbOw{GX.CK)pBAtt3zM/@g!oqE+fcdVQcxrs-d.X(z?gdhKSI:)FzRl4QA^b}5Ds1L4@@8Rbp6[uGtsB[?P!w<R=9vLD.6/7V6T=MzXTsMYoiy1QNRj?Eyd4B&!%hVW1KEYg<SeI@fH^h?f567d8^49$QYMgfA:#DYCd:$YMOI[bu/tLJQ/7NZzpGe/dVDsCm!HERyhiK!kdQrFdK9rLN<f-+TJwg!9&e]H)YnsJAiGb(bKi!Z*Gv7]ACo.O&cSnfrR<NGVg5)xobKM=@&CNT]X0JDkqTRMnvPu[F3UW=KJNS<nKv&.aV$PZ6q=YS[w.E>EJwsPKZxgKQs1?[8}w=)zsL$U}bELXAn/zc+!TyDBOu3rPW+vBua>BHY4umEi&?W6yL)61EwX-4oI.uNl=44v0qT7i11PiVwq9Dk5?v1P?m!@a{h]g<(-/v&pgVZ&0yPIBSOrjL2jzc:xt1Mq^^V9Wb}Ir(@h[t0%uiT{LY.{A!w5(UNr}/F<PrHCQTVT2=HaA.e6)<(wVE4nieSX#9A6%uop1Y]BVkp8.DVd0b!B#X4[I27}dHZ$ZRu8xd4^EJ*t:2?Bt+Ns]ejcmc+aQYg^+b]gs3yq]=nvshs-5mO1WW{97+LFXXZH(I0AJ=FzUB@*X2!aPcVy2G04-.u0{bm1]f%Ix6S[&1{I&fRn@{q@n#p#^6x<Bp2IoH]BnYbPie{}hOG08ltB213iBD#s4W<{-TzM:LCA*u{nYu70&P-UMu:U?Q+byMp(Y6IgVvo@si]f[cPPnVPik??5qrMXtIlYo^tYQ{+ugxUKzF4)K0<[I7eiK2YghuP>z1foc}qT30{P&WS(PuOJVzRA4gP1vaZ*/HjDaP<<E{$]n)pHvl.?L}!?!8#*wZbVe[b)0uJ6kjP)7KG@Q&HyVbvF]4J=Wk/pt?jJlD.abIalR>uDIzUd34J/iC@$G)-8o4:h*ClR=r7p/eM5Vfrn&7zUJhDeTApn72I#)ArpvA4QG]CB+1HRC$8>=.sA0/6)Cx[/f]q7w%0A9r}duMd^g>*5}cz5SL2KmqQjs?j}qes*x?AhXxV/5yR[<GQa)Chqu@ofHU8-%EO]8iBRX)YwLQ2X+hNWFJ}#Hs/3knT^.L/D7oUok:1dr.sTukR+1Q)or}29t!:4bFt!EULXN6GjP4EqZBcQsYx+]5ST<^+j<z<f/(Fc83Vr9dniV?KZi/cO>PEq*ki@z?xp=+do(2zvMg$yn&nJGkfj55.EQtw7aEra#lWqds^?sKCT8X!!hHdG10Ot{z5zH5iW%dUJ#SR[iz+*U5wenK5HfH0+.+0hXFN<==Rdzg1=vm>L9OFm@)PiG0!boeIb@t+8[*fzvI}gpA<mkeS4?Uw1P+$NgNs/1F.!4>1B+7iPvH)s)QP3fjtN^2UWPZahQO[q.Z!luA]RCLCO@y%5mq*>B3(5E#G@e6F1J@OjJq}D0!ylYz0q6kuiyO[2ohU$nvdorsqa7e&[utsKWMzN<avComx^*8yDYbHj4jNO$7et[b@ktX{fvQ58G230fp8<SwGzz5bjFvZu{[<?}U4P6G:m&=n*uH9Su)f$P2joj/}MtF/SyNY5Gf/<gX8%Zp#rKkqED[AgO{@M.i/Z2X{Rem0[:bWbV<r[-1w3suhRfmL+YtASz:zmMq!F@4d@O}V1r{qM)Qhgnp5dvXZ]I2a3}uW}h>G$wai=nGMa[!.h{!3epJI0js/)II<0@wK>2BCR=.})4OhZ-k!ie)b+=fTBzd/fTXPnNt6>I/P%EW]J:iv}zE[!E}Wg0u=mv=)hMw#Y=<z8R<^C$%3$[x5[6e@3/h*Ff^wpi?!^tVuMbeQVfEKnGoQ:C!u>Am){9MwiOk)j]^NM$ttIw#Z](+>Cb*NW[$%<%8w:Op(%beWd6X!:#Vp68+R?14xQE>Lp&QH4yu]WwW3AoFgU85@$-aUI=][7jT<}!D6{IjjO)qG&%8LA}rA0gZzs+?F0EwLD4)96Ln/RdR72j1T:GBvi0B:*7=8vu9iR$pu+7t>]M8n<@T3JOydJm}-DoB&8j@QGE7{QEHIObq/P]2Z]GN6K8?IP<%BVw+=wf6{]musSiXs1xY:m:S#[C]x.EpMVAx<*O(eSP=:qbw.u9M$ym9QB=.VL4k&o)4}R<2?t}CE)[E$?S@aM9ouFP}xky>h)^lsoqzn1&aA<PybC*X3ZWe3{#.y8LaONSWSrp0g>+?kr{S/Kv4s6l(uwAJxWCtv?^}LNL!Ej!n}u1t$&M3gc@NT7B6<%b]QRb>-!z}gPOr9k(xU6d^>P!7t.?1L>wn(5VR^$8D<+vq]m9+HL9t]nHDD*b9T0@S$z(zeGO!gu&D:m@^9v{6.xqw6O+v<!j?LHN{RNq6@kuTY!F(f{YF5.At-k)3UF<FG^+R>40Y8*u?2(z}5aera1l{N=e<0^AGIhpBckXXeGi/ruX4P#c].jBrO@C+-EO]ZO5JKnRcd(=h+5ZjbB!G0fX5]{S6aj7nf=U[MOOTVXA6-a7gsc.d=57UUWY+vp9)7nnHs{D*gBJpOFT8b5yRTJR&y!^lZfK2@k&*vw%E3rR#r301{jtDH&9=mL5motPl713NCo*GIxb{]3/^B=8Dg(&YbDx/pg8Md3w-1<VH$.lu4B.UFyC8$#dD^%(Jt.{MGiD&Im^L#B[j@z$DZ4H$pSyK==HpevT9pDEU#*pnDLm2[b6=P}yGm)2hTl?<<F?Yh3NI-5{u^3oBXFDZb$I-M}r9FZ$S1jgz/qh&gya7HAuFk)ZeWyIb{U#{Vxd3H-wOqMg>0oDpE4j*gDrtF%5093^amG}3{b#[]Ehb%TDb}xLt0(Xqsf->#1DovVZpHKn!!5&W1dy&K@=[7a7<17Y.x4scaC6U6+=]EizJ#^RbH?pVZlLEI:<yNhoMn8UqTu9X>ZCr6pr.=f1g&Jvu-yU3O[5iD:!W60O]RpigNKOjM@YU/.pX-%{*-K&S/398M?z@/P*7^MJSG]mUj/t<ooV<US!wMp?m>IB*T{ui^xS:ey*%oEyi/P-ZtXx]QxFb]*8n(n8pr/JJgWAoSoPeuxwq^2Xou@iOh{nJ41NDN2St@W{tS@m!.RO8Y5Tv9rw:G+nNOM}u}*6.(ed&:r+xH#T+RqX*kfA>SO[-zM1rD94xXO9%)AKGET{o?2(xtqDiws//<RS=iorHp[0(8yhu[)dUccBx7Y8HY!(/CXI@NU:zg=/s*TZB3oGgvEsuz-q5V2Yc.!2XX6:JyhZm#}qXs73ob0<vB0d(s=^2][Fgi{BN6GXK^F@)]xp/}bjHSTXy49xZ{d2x:$u[E%65j8Q-y/ZQ=e<2lhVU+Je/T%Ot:Qe&TX*J?q9gGeuQ[tXlQt22r1WsMDIUi@BC:qRbCr+sz>dF57gh}{.FUR2H6X=!ErU1KqhtkvyE^rhk}AaEj>y%OvKD4/^^6(Wi1l#%y4oEFtL=2x0l(D5aR}/$gV[TD3U0)X^9<!A&?f2m<wFla*7ahOYp9lAHQ/FGFof2n}aFaA#pQife}7%rYu7VHQD(K{MP]5@(p9r3PxnEO4qv+FSGJa}=^xDr<NqaER2SRHS-kWcEPok6v7M}}F+>t+T&x+*khMu/SoRIX[LSTPoP:5DJPW=Hk^KEo&P@?+^BmR=3t>3lD^.A{DDS.eG<T-D}#yq^Xx/{>F?)C!@Nj@hIqtu:s}@[JcBY&=Qlxa:$@U7MLeHYl:P=e&<h0-NB!PAeOm?24eUPyqFy7QGPCj<z#di<^>Xz^<dM2Zvz{<}ZSW>#}b-Me1=dmYiOyU5%.T7+be5M>ei<sCi&16HP=K)b4LS3MzWJBT?^iK}dpjXlzUe<[hN0eAwId+2n^HVvr&+}fp87qC1$Rv2seL56yT#dt%rd1Ns%-KG6^7rPUZb?A5RLt*T9WaiGNJK)<I0wk0rQnJJtAu9aMhOt>Shtm/3HT5Al+w0fA-FgSW2R#$:X4<el4hzIR{nz5OW*@8k96!m:H^vZ06*/D5H@JdcW>^(6GQD+[.vZKp-=rC.b9>*ICiOVuvYvyenNbkZZ}t/[3VyBwW11Rn!+nObUB[9%a%mlbDcfZn*evoxVi!d({JZc&p7SE4N7J$UQ97WXG:-RBZLU/g[QS##4DL]]lP2}:Z((217GZh1ONiOU=53@!c*0-$sa(IPY.5oevrAQU]NtCg7rp&&Cop{%Bga]hZN)VqcvgCqGftoiI?8zSq?Tj4qma@OvUg2df!O$aveTGezibc=}MPOpcwIGS+9Rq+LIP>UTx+&XQUSH)7P^C4/fQOeWAg2:%/bnUI^*qVzsumMTie.<#TJU{bE^u>vkWBwQQQRvM@h+ioydGC.<:m@7hfrnOG7As?:?eeefxUKY@vBaki.$K4I1ZJ]H%c:K1<2$sg41mKf3e2qtFo{AuGO{L1VILY=!Sc*Gru=q=:xmaVN%F]JTDOTyZR.t1cXAVSnyh{nV?C:3=z(bdTzIwqmWV^zQsjHXI@Z$2u3)VyN?6de]-n2hmE]&*+0b%58&XslVv<aTu[B&LtA#aw&Ud<c/VQArGORr&WTNO.caL(.U[btHyFZK:Sc%a^Dd2Lv#[Grhp35-^90S*xCPY0Vn!h^5$CypivdsrA[nEdTx&&{Y.c+5[!p#J%5w5(}E^[{ti2wUDpjdcicIOZlTC]wf0uV=aD^}:>(5<wi{{Ov]Idr89+L}2>/4HpUB7xQm-&@@K2niuPM^.=:TAmJU{/N8<xHf-4g%kTCylHqgXS>hZWOxwE0-5vc8Aq5A1vtHve(QP}7Vjm.fy[KpwU6U&q]C&DqGc{HT(G!VR0$BsQlI0lB+^xtk^<xz{J*y&jy}.GpvwtCG}MOth3>-8aawV+g7x6PMJ6K8a<l}^*8ypi:emxp>)^AshR3FX$AFO2r/cDXEMiH&Rr$fx2y5E}Q75PCHhUO.[}r6AW{I^e2eB@Yl1v.[gJVN(H[@ivKdtKmmxyeccvZaMH?xNA{X+uU7(6GDkT8WSGks%/6WzqAIFwU(OEbOqJ]Czuc#tww-:=s8yxNM4@te9Bzf{T^K}al)C^x?u0MGadcNrCQgv)*v(OcCsr/dGY{z)6rjT6x&PB#rIA#P}2J{znkTjGo+V6ElvwV]&MIbF^-QREqLqQ**Nh!4qwOm#$=Cu6XY11e?Arp]MsWX?QU6Infnc^a#p:-$!O}IAXX^4tb5NxB$A&d)trN)Y%AuazPA^ki))(L+V*HdU#l3&:CTRb!C-Eg$&(2)(I*Y2HsVW&4!-06vspIj[04{A+mhgPE@)xpeh91C=Chz5cAwGG4V0k1Vtj4Hg+fM)whDe+Y%&C0c.eN^9lRCG)O*O5+{hTpiy)E]7a)0:w9X[=Vr!Koo3/rlK%IL3W3s]0ml!%:82hbYnC3a<LKf#uvd=ujVFhHl&eoqkqg5D*IA*uArLr*g#QB2!^9oD]$lfu{C:k{{I[Fr%>G+{nB@[$.Q:rN6m%qBas0(!F#2A=L8vubV>>8#V}6sxOSwR!9rsaN9:!Ydq[9CA<YouaGtt/h/O!>3q=#WOuj@FuA]xv41GFgW?F>RXgVum.+A&M9z}3?5H4YrHwa9ONVhmePM/HVBh@1uf&g02u)5KI)7ITth%X]=?XdvZHJ<KN:n+b1E[x?]W^*I(Q)I#:$8my]b8SEtUOFnu^q@RuG-0%6%d(f?[hBVD[G(d)/kOY@{R!z4Mzu:wj(K4Ti2Z?65rjZr?$T9UFuYI5ES0:Ms3g)7siBvZDfz)]G{.ifSMEZWE>Ir(>u]?w$-2Y6JA%YnK/9}VOlXlQN1}}tfA.cOecg?)3tW}O]0{Qj(9Av<XEDYWA{H<e:{838P{)MShLNgsEo>o4bTA-V@>KaDeZ+VJ8ZTq3Kc6tB$-KOnh^KM!1?P-7r-)&{e%<hrF6q!fPP}MYWPoY6Fper&Ivq.-*}#8e.VL)k1c^=j6EGDPVR31ZvX^=2pfjYTla/?}lx9s=qcS@Bahd8QvRfK?/Ks(}9gE2]zw<R*4g&bz-[6DH5QX33-TP{e]Z0SO$yk2{}>F@@}11c7DbTMDF#KBYdSD:U>M1E7y<YWSn-8w^zkt&ZWAwZ-Fm&%Lk(yn[{#YHDu:A0mlUW}exAE4UK^s6ak/n>/VrU2Zycj.vRW99U$Kdh{vF$lfar%2vN0J${>}qAIhQo:LI^80{GQtO.7N8FijLi&2qn*n(a5Ts>M8FqP1&]y]N//40RjXqEeA2{)BPj@jIH^+=WF6pjtPa.Ki%G(Hs-A!1d8h01d8be}aC4=XB=64Gg(m71dd-.Z[[i6@h0QWAJ9s6.dzabf30LzwS(k)<T*fX?q*ln-}W:G{}U#7gi04FjH/jFWCS*+}Z2+-).r1+yHFN1)dM7PuJCbRG(sZC[BLOz5A<dzp4jDkf]kS}]-+q[lj+Ho}v!HqE]H{APbJ>90@*aX0rhQ#UrLh5>G:LX5dea/.(ksU1PFpIleXvN4eM>a2C.T{knT?99$i[12>m0X0@@r5Ku:fNk[Crnc87Ylb.l7zl6w3A3:+OM!m]qEQ{MwL3kT6^F]NfqGAao:5q2Poe%v/w7]m^gvPsP+0!H$hGN!/o7zog.cwvLz:(cj35cwSEQZgEeBWuwc^N3hLF!e==f*pn3HrHjO:p$(<nh(jC>)0IlvpBx=XI4GFAk)qWfg#OsVTzu{<cg9ghdRCX--er.nEg.i.ks9=%3c<T9S=(m<C5+Klo]=P)?3cra]9Ew5+uz%M]RiP{maRXG+c1v1r<MDk5OmyczzU]M/yD@?YK/@WP36e!2F?8ZWC=y&*$S9F{JUiwwpfYM0G364IswaZ+<x/^2pc/7@M{2]G%Sy62CzntQkK+uI@)jR*!PlR>r!LVRcQ^KDMkub:pBa{@LzdF8Ow{%m<}utc^G9f.}M0I?EAkfmJFSWsw9sUDE=K}x:s3^B6WjZXyxE/[LHURQ)ZVdGu-gHr%oVuNY9b2v)uRK3iFgU)rXW/c:sFfFkiN(K$Dlr0-vqTO$}c!&a=*lvD)ZIpiT:.Oe6W>39T?CLmLa@jxoUWb(==J!T=lj@9wS.{<syPZU:32T5:oGXB+^/JU?*&IhC#%i-c62.@)G9+>ikT>O4lcjn24JZKytE/WLxuj7bc@x)XgP{VY:>&&U*8BuFKgCsD^a6Kx!E*^GqlthVHGJ@kDv$divlnHU?>bUhzR:GVpaVcm)Hy!=62*E2<=hc%SaVb$)n^L4a(9}GXKg>Jel3KScr+@x8TLAW6*Ww9UGq[r]^cR#)HW:f$9$jR+vD*.97m{0qW>IIW)c*$8KMA3.G}!fWCGxY*5ct27lGPsq8Rmy?gq:vXHl2My=<ZM[NC!l&.89h%EUc!dpb9+>I{<a<AK%?bOnL.IR}RC@HQyl5Rxi&rNhn9-=8DEt=v:K12S#W*giBH6]J4#b*Q(jb@a+E{qwXiCZbk$:Y8NuC4)&W5R@(hQOhj*KOwHY23sE%B1qZdzO*bz8HJOS>8y:h8mJQ9(Kv1vE[#hK$Q![/FdB-X)c{@6l>fnQ0sAFBqQw4N]IwE3A=O3]p&il(KK}9MS>{TbRlaNW)&]0faa4+%:Iy@7]!}W*Gp0!%rcEf-:>IV8eNLQuY.*?SOwY}4-w.9^xjO8!xKNgTnd$t3=}CBY$4>>S]tPa@oE:bEYZMs:lLA[?fs[doluwo%Q+]cW2IoV3?wY@MBv-*PBesd=X@y]N@DIj+>ZGV#OI2WqzZR2XL1*cBK:i=*@]->6kL5}9MgD)#2SuoQZ[/JtU[Y9dAQ!:H:@e^IhtUcONYF1Yg@oy?l>I08otz*c?uYqB0o<-TZR7Xks^Pn3SM&q%wyrMzXzcbg[Hb[NZW!8/bqDhv8(HZ6iB!&}v*s50O/v[Y..n/]ByV#(<ni.?J7EZ7Sr2CxrI{]Bh+<1IGoGC$Vt^189@R=Sx1bj[&lm+reeymtD=?7?Itw{{X](^xu[36y@O<zdIB/btxjb]N8wa8{y4YrqS@-OMghY=W9ThP18}GWIy&N>-5?7T8mhV7]$xPvJaCdRXXkK=St/k5b-A4{Wmu+aU->Qi11ub%YvA@tmgts.cnFum.gbH3F=&5tL49cQr!RYQ*ODouIOE8*Q5F3v@@Y<nwzUE+=o%eHp:kxM[b}A}gqbwg+UZCv+zn6x/E]/2uEsPi(DX<*4W)Q(drP@{MPc9(v[)+LIFUGg}1{pauW@u0@4D?u+Jf8ZksqQ@nmKFY-lHznh^T0=.t]}U/]O]?P{LKoovZ<m-ad88jOkRw)G5R2b?&VC2IFPF5vAFDv)l?rk[wKA/gleHFC^q=oK?bntQjMj=jUE7YyomKhzHPsIh!apEVBNF6rh5z5hROfj{?{hY6)81fI}ndLV]$(dbK+JXhd*#8GN(o6!P)/J6}$xBOIcwCuPQ$4Of.wfZCSes>EuPkd0SND5ka.3FR=oz1zD0@RpCqyko:o(e*7q]*xp#XI{>.^5ee.0FYkRch(im7k@>8SC8Oox:NS33RW0x3LF1KMs{e)I4)sW>NTR-%VWXg:7rZE=2Esl<ScZ$JUyMxsXuoI=Axkg00nvp-$fC>u*t=GnJZLXmNvHSIzdY5%8CAm#Kr0E$vM88[GqStarU)FJ.X/#s0C9Coh7Sl4u/^1JXf:8w+pdMCbpl9^wrnbS[V2K6$KOJKPR2JbsoUSFQoY(!IRuWC]}U9JLDiWsH+Vycou3B?sMa.Io(zEYTFyFa</jW0gQEE4FF<}LBYOOh<0283N6J@Nnw0O(ALCI157!pCvM6%KtH9>fjTvVtooj+Anm-w)*VpnFxVDc<wAB=HPQSCAOraD@ihqc}zr/EzMJnWq&w&7ASI6RL^wDH@a=4kHkASuU=>.yp))eNb10X!N?Kp>)lX=3dc+}A$aZs!0SBM-Q[MD&H38->DJE+@g?{h)sDcuO7}w:C(phn7JHe3EdChm47ws7fZ[Ue!fpCp&9aVi$5JVsiXf4&rI}Vv6]P(O.^AzgzO?abW&Wa%EN0D&:Qu0b}@AQ[rsI0q[lt}t]IvQ+yk5vkN[&NHoe0Ab?>>GOV>jl%KEba$+0}v!Zh.F!nrtA3tom6HtfOd7xAcb(<oZXj1&20U&EF0Mv>PMKeH6Q8.1mC=VCrq3xY2ClQbvo/3yOx?17k=6PV(2]fcT2]fA-6uJS]Nw-<fRx&4mxJ4/bqyBpPql9z.P^UKp6cH?k0*PSMKBH{GR@lGsGkXBpM8&$=A<Yc%076bo^vVjswv$CQL#$))<J+CE/J/nv?Gb2dblfG[y$Gy?&#{8+na7?Xz.#=I^V1uN+yjC?yjIUg-ljtz*OYDBzVs]RBr([6}Xg[!&!x&lbQPnPME3(&bQGhO7b:Rw=:FAhdH>RQK!CkiMu-5Ub()^{0ymBr@^>6.EU^-N20@A=u))#ml&RWqj8jAKf!3Qhq/$cUn>WU0{4&+Vk<wSbQ9$[c7(2{JYeG-FnLmk%FjD2x.#Jr8J(czMQ.@jeQE^fMZ&IPR7Y#[26R=p=DqYXK&or?DpyPBtLMF&y<h6]H!u/*XNnol3*NAK*)O?&ev]I*A/Uc9P8hTg}nFj2fcmj)90TyeTTRvEb.Q5ocdGW{Mp:[7wjjuDenFIn)8y>XZ/N[b@&01DeUsJr!A>bCGp:*jI2qsy$}+mToi)A={GFf>A:6-:P2mV>^b1>26ZniW}4=3.p0b(/RXfILdhnW@Cf.vCSniW%66i)[J1bPYbgjl/#u^7r/0$*/(b7W{ahlEG7wq3tae1}bKmf4os0j-w=quRH:0z2Q#XL/m[fQTaihCNg)@wSt3UM9>-RT5ebE[NwMU77SJCM2zKO$qJY4<76z27[[(G9MzK!QatQ!qGf)-e]=#W#.eMX+ZTH-6cPQ6?5ZO]-$tA5d<w)ZRsa!}usXI48OH%}2y}IbesA+0t3vN4<T@q&e4CQy*xikDo%+%[k.jS-pc#Q2/*hVDt!UHKwG<^3)w.acsR!%ChP!%9U1=sNw7JDHlvPvXeZ+.wcwqSK$))olQvy*H.{$[a%oBUMzcb<5J!HIw%yk&&xErEmk)?Sy}f248*a8yzZYI=?tD0@Q=nBg^pZHkq<lm&=Hcrd3ETLXGGviWbZZYk6#D7=juTV4mJ+P)!n12%DK7Q-WLRkYdMy3-mX:1zJtvzW2lkQv0w00MjV6m6cp$%FnH:tI3lkXD!duuHu[:#LGT1y%!d^5Vu1<)u42c]9pyQfXg96!diA0K^T5C6J8<SLms$]P1hJZx#L!)Y<k^V5v6lfm]H:b)bV3auIIuIN9cs*&%kQ3tmH/5z@:@1+<IV/#O60c8r/JIx?eJ7zDa>oLZhKmkR+qnWUAjRPlPYckmP}KdMcdH)kFE[gXh{pM)mZVkv65W*PK&dM.0%f3G/M}LsryK]}^nAvTk=DVT97K:m!qd3UgE*sqRBq@3q+FDHQftFvndzT^-G]IbNmI>8-0v0L&Z/3DnO*$6crt}^syEZu6a3vFn$:V]Xe3xgn(0EmXe3}Dw/}.pN#?q.ql=unc:(&.mVw[IhKM?Iqee#@0Wys%Q%7r-v:cwDT}SW^t3e$yo^5GuU@M!(etjoFn?&bpHp*J36dC:]J/6WeBpa^N6I+wFrVkR<I.LN0=YTIX14[8grGsT)vu.V1+S2%q.}J7e0U]v/J4cR}-b/DSy]i8CgH&(Gv2FRYv!VT/u.cjE9r4{)afk7nebZx)ag7<Hx1$}fULD@}nbozRkK#u(bMqSR?%!zt%mh&v0rx2-gIu+gGwx]K/AJ/94C3efwdOk?VjuWJVh=Q5{Ap#w3wpU({-s+{)l:Wzhk?L]htN>B8vmQOKT1l>{:]ONIzhOkyFlCu1wb2?mI+F=MF*&9IBgKp)QsxjTXDpFDMw^E{st?$)lm5LzkyF5>lb$W=K4%1(MlO.F+)j-?b=*1k>&>D1)yKlC(Y%dzWB^:}O@VAq2+=<7fMqOop}$-><{u#Yj)r8Hcw6aT0lzpwO&frXK6]+!kpXti(miekE2gHVFR/qEr^$YqtF!$z>eRfke5P4qjApuhJehsPD$g4kSl!.VKDHXEse^6eCCktU&#(eA=$s:dx?(qXW?^AWwqQipr39lX55CJ[HVxkl2)qFsL*L[?sgX6gz/nY+Mao%j&-L6bgUOTEPa&uT%3lkxk.!1GxgzAyJ5cy<%2kl3gQ/otEX@NLZQq#L^tpdb/)2ZWvTxan@YW-S-KCn6$EDlyc!&><Ye3>uiK=m*RQ}drGFG:^DXe02S3KUzEC{%*K2KnByG5lbZyb/@8-j0(v.m%odkIJvLlc)T?g0saiC$XGpSBnXGp1mp[c^#O^HFgY4XR6f<bM&HU5QJ<.^pE&-<g{Bqq<nzQg7r}m(QmXVja]669g5)tv%R(X&xQe)aVLCrKy0:l(vu]}jy3/OM2#[xUBh1Lp!xdW56a:>G!Gzr=v0WE>py{.ZDqvUzxrut=P+}x#bLeaW*VT/wrnV9GR2:d.FMeAKL6p/&Pfz+hT$l7g}ZmuVun+vQ{&y!>e@mmPrf4e/F=i^)jWwAv[HN[}{H=2*C5WuG>EaZuVd>*4=B+>m?=uGF<3fxL-T^RJHaW5-qgsm%&m[4g9mx8h.PshZLiz.:n1yvhSv&4PvV8d3DcoiF(3s^#j*rwJx5wO)BjCc6lE<(&OcBZ7A)J=ac)zL/HIQ9gQ:Bz59{g$3yX!8+T&/ibxXh-6n)M*5y*V!9P0T)xVw3ilomX/nx2)YEXR74C[EMa!E7rn=)CMd+Bx2P0ZqB/4lPPU4tR/xZh.u7<f]pwF>iI%nI1>X.[o5Y0)8WvXk+-UWgtuSt^#BqCXxqBK3ZuT67}<93*j4F<W9YQw2AlfSo/:!*j+z.Ka$c[1aR?(JD#3NK-}?u)ncer0*+oid#lQANk6S/B^M!jD!:J!I)cg.I6n[xLy[NwxsyuqsnvGayd9EFS]8fF9{m?v(BR9jI>T?oDa.tHW-I/7cpyE>l9DkJgGI0KHnl>.jrjJ:zbUHN++[ffn2YkurL#caG!}pERXAmywtqycdq/z:-R:I!V3zkpZJen[Cb6s]k.m{7Kr*l-.4$J@#P(M*RT>L/[1*exGh16Fdkxj5BGF(9VdKYsnX)w4f}E[nFZK*2Q^NnUZziL89LUikoG4+d71NN==qFo3[HJaWCWV>#gpzV?w?1CF3-w=&dCMsnD>dd{z^}}:Qi<{a4G:Obe=AXa.zY{p]kV{Ki8R4s#Ptw+nZXLoNd{u0%p?dR^}U4wrs:9)f(X>Z]k+@jB-ixEs(rk@&b6pmcMzQUj&RbDxTSMz1Cs+27f/irvV6*4EBE+i2uCSG=nhNoqAGhn.:I6T.N^M.^Pa<3}Klsd}9yI!V8%yltgMeYfoM9k*<8st)C</Wm0!mp^@G0&!N2p{>P{SZYHMq9ozeS%EHp*hT=:p]->%BY(NLz6sA?UfU5VHd{l4WJMQoW=tx]oQIIjKEl=/c!TH0VpS-qC7VFZPnIv}}z7A)rn9cwS<p3Eqa=]iQyPIvNRev&xo5Nv?AKf^aVaWoE+z}%iR?[5^p*/)51%I[zz4b.A^Fi}Hg832v+DzvNp(!tkXUUm0RPODPd?AA.ViLgw?-BC3qA$N@4.$uckYSI=NyLnV(C]jM.?HoQc#zLKMc)num82Vvb.xx99Gje6hRN}:JB&=MxwA}YnPNGbKC^zwTPvpilu$z!})7}jTlZMtC5OLGha0>?h)%[>A>p6ZNnT?&CR7#s.^k:gwIbO8rqZN&7>[58zT5}drbs]dWtgmd:atsP]qsq+!:bgFr)evjBoz(aVi?MS:R5l8{+3xwe-#FUMlu0=plhXx+qbR8Fk2Pe>v>znLND.4BGF??uG$HF&PP}+h/==A-0Jz{7&{-Av&P(je6OQvEwYf*3x7O3/65Qf!FsDrU60>=?51*Fa?yUK3xa?BCNotEI5K[P2xDG5X0Mg2S!+ZoA%([gu=g<-rfQZtSW-T4[]C/3g*zEL:I=FfKHqK&*}1!Jwe05{A:EzN%?>$.RA&o-trGGPHmYz4KNoPU)y7fhN3yVS>{$p>IYG}wdPqb=)ZB&^^r+s[fe5t5.J}U4!@E4xCRyG5d{5sFj4*Sh3xzk6a+:Tp!Gao.g{PhG?0?FVO&vaLr?Dz7yeA9x18dH)o4YJe6wHf]i!yy1hR!^hO+lbu=i$V.y/ILl<SMRNff)g0@TE4?+jjR+n*Wfk*PSroRrz(pYKt{X:!z=9*Uug8bY3{NUTiQ}!.#?+3kTlNmwk{/js(k2{ojLhI7TsluoYs6k9JK2a0Ps9ZyX?w!)!)5G.hdMXe754y^O7)43}(PzrIJ]%.7)c1!17{aFz%/}GWllDK/0N0kdRq=H5DvM:LnZjIV&nN88^bR<.8S>WtMiqrpeAO[z.z%Kd-T{39$3RK8:{6:#*9+Mm)a5eos&q2I*Nb@Gyij2oNwn/.AL9dS72{&PON)*KSkEXV<P-*9aU0{aVbsRvr65r/P6R9>BAXgW<j2rOawfNnsS]@fu3a3?GNL.{8EREslRSt%}61u6Cti6B3:$vd0CB4gN]}+86)GB[fozf#k*pEsWLdx{(1[-9d9q=vnAk>[@Y7SYZ-<o2EN.wN[XS$3L=#b2S%cUOv{J)WDpUsyoC!@?+790{Il1&Ve/ppVPTiOjWmiv2/Z<PO/rZyx#gu4xQ3?+v>E6&Vq*06&E}gGT:cEnG&uNArNYFCUNvJJekWzj{r5J8Y4Lya$T:wNi{tF*q!{kL[[?/qk)uL=mJpW0ejj(H{b0@AXWUm6m?G&4nr</w1oElcJAWX-Iy[Z6?{I5Qv^eX5v^9On.5UdpStD#gdry}<=ujfCE%XT}LOgb)rd=x=2j*}dVC!WpM:k5BDDE2neB3O7)7?CZ?jEpp{^?[6Yp5/+w3@oAF3I@#>E9/AnO)nt?A5TBkjF9761J>45@{m*:AL-#f:g#>Z:ZfK{9>SU9rWBndn.uh0)PRVjl:VDaonl*n)WnXRi%fF3OS]0Nzk/fm+UeIXLsyejt)}o%DZ2Kz*y5SmwS%4V]uqO2(tI0Uncz36{&fsqClu}fXu}pll=I{n6=N6fM7Yrs$.^}-zquN02uKzs?}E76rFudjnh2}4RL(D0)RqZ>{@c<YjP?]blF=FF<0(jzP?:3ULGyxd/kOMTbFi#LAt]3+O36h-E&Za=g9Q&:P0z6SnxqwJg^)NR$iuXC9.c*VP0SSl+tU/[]K[i}gt8-Rb1BgsF10TUc>Dbtt[D=+gG5UjGYME#(PT-Hs{s[Gj0rvkoo@0l=Q}!U:5Bs8Zw+X.0j1v]/]7-e8ZI1qKdM[&/2!L^#8IJnWJChi[N6c^B0LX+$vN6#203jrn6GZ7[5oZ8mZ[MM>M%yni7YlkU*5/8A<>>F:+sORD&uu6)aC8402w>T+N8f14H3TcLC8oH=?l6O)JH=}zu#/yzjF>AX[eitiZkvd$EM#fID>+CP9{wTZBblg?DYT1<Add0]t!qQ:JCrL9]75d2z1b$QS-(YBBS7Br>Yv.iCY163Kg[Q[xF:9[gb.50I5D?-kQ.udiVOtIJsDeL0S$Y=-Sqi+Q5(l%c)2:PG3X9FBUt-:6F%SoN(A@lF?T<oLJZXOKPP3jdjM-DM)a7/N4e$}lN7QvLjtZ4>Pz>>o@p##LZ21qy#TN1tq0VtKPN#i+VpGrklw.?)bohUcSNg(whrnAlqg@J].(2!gam[UkwTt$8([WiyZHEI.c*amgf8^t3vO5eS-D6anPPBJ9*A#6D3h#<VFB}4b()#M-Jm8hQ^Wky[IJs!..&+BGtvN=jplDeEFj(6BTZG1/qf3zHBA{TXgRX5n#GNHvH)JfE>:eR8ZQIL5=1:<Ff*X3F!e5!]1$?]:!r+Tu&f4hcagMOaon@J5D[^N6h<O[[pbPXgYSYjg-#=zyB0RI:@WS1c>kjM0pO4Qh!:DRLyQg1ej2:P^H[NI)-&Ts=^4pZGb[ROY=^{Y}9mgJ2g+%d[C79^OV.!fG*bG[?WY(C4#t!%:c]e6aCOHeAQzEltVAn!qv9H3Wwus)dGLS}3?cU8FZwo)5&/sx/xf4E/ZH&Y2POZcYteek6#EevHQ37kn8k2PFKb#amdGF2GEJPy[csMb0fDncxoF{4fDZ1H^UEYo5q0pwBB%TetELwlAG9L/^*hSF?zrWHV?D&vhQ!5CUUcEjm]]KMET.ox7]3A3+x)^rwq%vo(]tWs}5/Kmr6=5rbVHMg[&)a^c$m.$0cdyfi7!S%eP[@B(1uPPdU1O5Xa.lZpo*iV6h+:-ENawHhJ@3BXpe>u9fppD*dT?f5cLM(<CyYuP5RgHkNY#N07ragKtn7bPPWGrjsViM!v-h=R9*-ihf-^i0d)Sj2vQdZZ$2K40ijg>7%lc.}&F>A]i)+w5/Er%QVl$RbG4[Fr^d8BO!877TGjA@8<F%ZyUdB7zv/+cd2F7=H!eLomPq#:2Jf$8Fj9!UaMPC/cR{68+IK(Zp**2qG%UCD3@}$#O+FrvVA=klagy>d/r9jPO9.RI{$tJP9<*R/K3@!rnc(MR!DHTMrr.sm.3H8#5.dJrpT%eo3x{&3(5OA1&I{+X7r7}nLlP$e&JxHduGcfSET7s!NETomy-8dF.XwpcGS+W])rUlAGN%ltjTamVoBU5v8YdTb8qg{mE#.PK(rS@&FgrbHM}0#J:n}M@Jh0*54Q2/pye2a^&^(%Q^{4vncIEa8*R6o97]+/woZS7mQ8I<z[FNJiW}G({HAz#:[/E<5hjr40eSA8P<)+{N<xfwy@{YHJ5.Yikdtv-6)C#wFoy>)zF}pUIU.}$7MX%Ps!*JIrowv0zv*YK>.@9A?5}(}v^8*]VKgct&jEYgX)TI>-N+KKu*tR3Tq4as6kBdRs>7%8}@O@@6B@#s1<GWFbh#[yk.$)@ioVetVU/(4[9?A(BF*T>j)>oEs.v>*&!{Th9M)[gzQIv:U/oiIP.PJaipxhTz645ufuc<UzqF8#Wyl5HkbTtkR>YB3Iy$G&]Hk=.AxyFN!+lFa8UPk[sif/{JqqSINwkS>Vn[eKffHwJ$J%uALH]sPs[ydb0*wG0EOCTG{j1pHvi3s8Ailzoz*Z95ya]AJ*eF<9k(!{D0aN<>6L<hfT<^NJe+Y%GVlB=5za&1^EbVZXR06]T90i8@%}fue=XrK%c^GmNahK=dMbdfA>ivMzR[G-WX2MOR0a#R5NR?l7uv/R[Nz-F4%V4B<7:=>DR[}gwmxK5e43FhbM!VZ516:?Fc6(XG<6BEB9=+^K(2N=xxcwTtJym@r-rsF*7E!WgLKJG0@*F1aCGj.$/t4?Qg*={kF>VCk$Uf-#Ak+7K06a$AG0E=RXQdA^026H0/6.JrVcw(7[@]yLTdtL*PD2@lkxo$eLtuUik(5ZOmi[S)!}W?yyqN1{2CpTb1ol&!!*o{shTFU7kQ<+>shZHWgzE.JS6EwgdF)5RC-U.(CD5R/OtTrg9(2X%qYHME{WZI4eSMbB}vw]oqnN={=FUxWqfmR<R+7odW@I?YO?YlWn3%G$0UObKJBwXA$PpVwQT%/k*3)VP>CQb&(1DAH%V=eN-C6^b4yhf+I6MZfmfL#ZfMgd44Tu(1JEcTF8-DAmN!-vJ/9}oF6q4pnVx)oQIcPE^g:a3gHe6GZ1y#H1Jqs9#%}Je8E(1#51P^T9L<R{aza&{*{sn@$tf9(:8apdquaps><JKnG:0ZNuJ<0[I+x+oYW^4Hac}iJF9RufL]xV($qkX+53.!A5^97<#to@&f$+!be<b-Ky-5b[WE?!6h-)fs5N+1F7&M.$4^t3^o}o4QgHYdO(KYz{uO@Knii!z>hfBJZo[pD):x/*pmuC*LJd>M+^bZ.2!%%m)2(6deQlt@(#D@^-[Su(COgkYKWo]R5NIpZJvfL1uun3aH$w{hB2Dyat:IY.b-7W@3K6k[>j[FNOH0zHV@@lnflhm1Q0.P<Wxf*4k7xFPVk#Rn.xesalSJeg[P@t>iuQ:1jhBnQ-a-^A2k^dbVx6b4tdU.2Nr}oEs4&Pqw[c-g@+cZSTiI@(+E{]}Apf^X6D?iQtl+VlI5$wDmJK-H#DMy*T})Pm-H.*}8sgQkm%mK2j7&SmGXs=d8f^0?^tG1Tj[>3XgL<lUjg8[-a0]E*m[H-&4TB56]:4b<x<{VTjP!uN!S[[Ay?<Avi$1(7$hKsb8#}vf/9]nP5Cl}:XQBI}voyhv3Pfzei{5d?/rJtcg&q9=f70SQR?^bcHKq]vA:wp$BEN/Q6iEt^8Pr:?v2QKbX6Nl+o[GL!n(]1^GB5cAE:u2r+vk+X#oF.G6YRIG@k#^cB%xKLGojLp6d-F(!!5?)ddz=4STp=G*fy-ln1*uXwc1XOrYQ}Gu:eLa9#:TNQPuUnmPWGsr*h4bNT%HSK8X^j1dV]MSFG]mgpNzF[(0G+#/q])hV70aEY(ckdNg9-7ey5Ha.lF{Uqbu8x6Yi$vbyr)I9v+6Yp3hj2?tRrkB-TsVKQ(:tZwH!mTIfRgvyYHF2EmF4S=+lGU&0k246cwD:0]=Mgml9.SDpc[Wa(JK?]vVW@CXUuOaWS7F:7XP^D^TJ}pkq[sackk:rhYazRjKMlG:7=>>eh}+Wy+L2BO}cjwhQePvJ}.n/O]]1+.#c@i{%<#K2Z{SAER%4v@kLHq5BUqGa#.B*le(s5Zzhz%fyREk83@xFLR>^Nd{5[1Gy>)+6@+gZZ}Qhn4j^+%tImw<h/)2{amtI:cTF$yCv.v.mRF$9APoJkI^Uv45m6K<!*M@*A?b^CHM.E/[jS/7PhO{Z6ay%Thq8^)XwpP8jKu[j[bU}JqkJLmiZ?Wzg=<?7sDyJZ*?0avrUf{1rzTl2i/RBXgUFIbiL+v#kqN<z6$nt%l>2Mq2wkahKEN$Y2zBq#sOgJ.N9>-D+sm$mD?0wH2qj]FEDwP-VL::&n:oE[-Q&M!{+I]1}Qq66^aV3L^nBm!W$tS<Y&3FJM}fHvBqGBW+5wd+]V@hYbeY>9b2^q3)D8xzlO?e2g-*ip59r-+&E8x}5u#.AYjYx8Jk?.?NiF5&7Cx7V(vKgkV$jj%KmB9dK3sNvqLQ+PzR@9{81^<Du*76g>>bk*2{-8iArp4n.@#)sm&ce?@9/QLc6F7lC*g!#2.1y+O6y@N)c2UkWK1&fLzCFqwV4E@*#.2*ajZvmR>UzjjB6.2z!G#d[%rv52u<Nz6a8ON9Qq$U2iFlsPyHM([z8pSCztn}+SL<wgKoy6m:#F7E!D[{]INseiW&}(?RU2(>hQ6ug-%<gU-xjcnGN18QJ-mxn#Gmgo$B=[kKc4*[G20T(#)d!A9B2hriwF.G=C0>2QQMblf&96V@mPa1L/y!Yt%jh/GEU(]W(sO7U}}<:>boNro0%1&Z0<)WJsU$ta2#@uGRp%EF@lcmIrGYr0Ylz6[$abRMee+=c:c/!<ZiU{p0zs:7tXQ^l&w-Y>*6@a==<HJad13yjhsN6V5qejK>Ngb3:L0&CTUy1umtw3IES9gHk.../v+1bgKW@xw]Mre2412f3SA56<J!@5K#NTqW+(NmK6RhMMl6x+PKr4<f7Q1Q!/iGpM[%)bJwK#DObpaq=*]oET8G<?sfP2W<g5l+tt>svDw<SM$bS}9*9bBu:#y+Ob-m)XvR7D[oz}nm/e/Bym10TYHa:O]7d(y%m<SouWZEpI*>Y]4%[ALS6X>L)Uj6W!M=!K3.o^i]8#:vC&*0>HIvqu07+*QA9M2!>h:vNH?KKd]q6oAkV4K7WiM?juh&WJf:ybdbL0>@@jv2aVL&+:f0{1I4uoWSj$5-/}+D%>9zlDFsRmwJns1DRkvS^e.R3iR}#7-v/oKjf6k:@J/mf{?t!G<ZFRF]Wm#}#fn6o1p=yZDO*Ou&9jN{uB3?s1?/s{Or62/=UDu54Va6hG(@RGV(1XwZV89Fc*<=fL4)%70r5m&=?>IKhyNCbu+t.@Jj9qWxp^TQxur/e9ydwGu&GX8X!5VZoF&B{0[C0B4sFG8ID0H7N?-TT7bYt%w%&>0mum>TL&MpHEMPA<[a15RfYh}^?5MK)dQQmR?.FU3mZ6Hgj@*mB=h[x/^/lt7!LcVypw-H3tMoFnO{Pfev}69%5khO.+3eB{S(d1)jq(%s}h<l?%/9mo3QreHB]@/>g}pjHuPu:5^57r4w-V{6$n()GGWY$JBIfw2qN{M8FWUhI(3AlxsUTkOzU.tWOU!exuZ0dNlB)(){z28?bIl.AR#VTlppIAl@r7$J&#C}V%b&{+y@zOH*NCng15b>o-jv5K(v3wy%8F-}C5(7/mpn!C+11a&Ix03@FY-%q6/^e5O:^uX>1Y7a@%6BCoN@deqz28q6H0JDoE8z.^*pE{pdu6[]pCp/q4/-6/:UFu>zlOL5n*/9797=<)t{g[{MjBxyh4^$rC6xF6Yj?Er%Ht/vRWr}?Ga>xslC!Mxl9Wpxq@SiPL6Z[kTPfBTSv8q#!t*Mn]kDE@Hukgx42JnnViQruQPcCAkH-<^UQEfo<papaesQqeB?{!g]gLip#GO#2[ceOr^k+(Z{)qjo2u1fe0=cBRW2h8l)%dGqjMgv1SrRYXjtw)J#.dSYRHf@2cg:pg@0knh(zqxRa&OF4(j1)6K2k=0^pvo2E[52Iq}Y+(72&n0PJo5.!2CX4S5dc-GB?0^{.aoyEGtcnHfmnK*n1hi=EMp:EvBj%ZjT7kT3ActWK*?*S)V>}%sWL:AYln[].p8lQ8B?k-?nghIkCQ*cDZx9SEoVuRaSwIC8I!kjC:G3vYvhvYMM^DA4cYvm&&.V!Xw9q+*ecT5qG$zpz?U1md^Z}iCi?ghpmAPkt!dcu96VTNY!00UV)tFE0rr91";
var map = new Uint8Array(128);
var C = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?&<>()[]{}@%$#";
for (var c = 0; c < 85; c++) map[C.charCodeAt(c)] = c;
var src = new Uint8Array(Z.length / 5 * 4);
for (var i = 0, o = 0; i < Z.length; i += 5, o += 4) {
  var v = (((map[Z.charCodeAt(i)] * 85 + map[Z.charCodeAt(i + 1)]) * 85 + map[Z.charCodeAt(i + 2)]) * 85 + map[Z.charCodeAt(i + 3)]) * 85 + map[Z.charCodeAt(i + 4)];
  src[o] = (v / 16777216) & 255; src[o + 1] = (v >>> 16) & 255; src[o + 2] = (v >>> 8) & 255; src[o + 3] = v & 255;
}
Z = null;
var out = new Uint8Array(24592);
tinf_uncompress(src.subarray(0, 16577), out);
src = null;

window.ROM_BUFFER = out.buffer;
window.ROM_DATA = out.buffer;
window.ROM_READY = Promise.resolve(out.buffer);
console.log('打鸭子 ROM 载入完毕，字节大小: ' + out.byteLength);
})();
