// assets/rom.js - 吃豆人 离线自包含 ROM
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

var Z = ")r<ndq]+f)+?PlHaQ0$MobIeC*KQFJZ^awG4me0wA6O@8bYiyn5%[aZtf7iaX1RDFoL^%4y>#3Bz8K-Nb{6G&z4WJit}Vm*vyVH/&y%@VbP{{A<mj(v&-Kx.By<c!)!tF([3^=$wbz<Ax3M]bgJRZ5NkkVw<T%eS5x92?}s$MA3?6ZM{KCx@O#?z56ySFAVoi6V?0aAw-@!cq+HmC>nBW)HvEx(BG+9p<[pg%ke&}>=HJzU7C[u9yp{9gL/yy^1e$IvS:/R}fFza-rt6%m.R]NZFTPQlF(KVe/x:p&nqq#pH-%2#&LXW%v??^5q(rwTFDpZ?*gn9mPZ-h#Ef9A&vGfYtxh=%&yDyNSo]dh@nC{TM>t)SjOe=<GMFDz<rFej=hO*QIua>:/%8Kq$U%5asiohZIxYmrO(il#eaT#TNyC6z*w3*k<Du.fgQ&C2T^?$yC:DevWCK}J)MKA4Z((L=oBUrBmVk9.4Ie7m-:s&>9ks!/P.PI--ElF6O20:Fa0j+*Lw/!%#Nad(:@eB>N1M7D>]sd86-MwSb@DVsHFJ/()oNsqYNCiMDi/(+*[v5uIrng5ID-9eBph$f&)MTjo{>+]-t2}MU&^Ng/fS0l1{lmo[8/Hgj&K=7tfFJc(QRD}c#0Y3v)/z#!MX4Jdvzs/(XdDw+n@^i+eD/Td-?n0/QR[9!O{*&8A-]gI7M?TTbisis:2<h!Ixw]mr2t-kEt-cYsi#7sEmwL(-!/7M[DZB9n7vPWmianiU@cDYiCm{yi[9#[im*9njby++f/jE}T6a9BnKfNwTC6tu&SlEuLlibqtA${jF?:p].:qCzyGPNk6aZ5kpr3pI)fF4Ds)}6z}7IFN9T+wJ+1s%-]{Z]US}EdguC<Canb!o-R1J4gSS)KD>EN3brVo=Pu99TQ%@kZ%EJifF8DaJxz(ce$eK@8ZEB$FfFW5!7H}r#[DhOr0^}kr@TwG9Owt>Mndh={4rPz[SJkFMvq&}VHZ=SmG*uq4:9+B!aS{%SQlD*?105yiK/<MJ(ecR/a!r}+HSK4$9y@n=tM@)Vz<*]TEBur)J)C3gc)W&fF6Z0((gF0BPQ&MZ=GBKJSr?.BJS*>BZe:e4}+QhY%w56Qsk+rGG{jg0n)@Z/9f=iPN(E@sVRXPuSvF8o*&GFKV[*=)@C?Le^yA)zO[Y.*>PKumy2@bzIf0%=:dF6LMl!Ax0m/V5v/eo.KWHT0bcglm:&wkxJSK2C(AoxDw5VrrHx+(cQhc2PpOC(kw.aaiM5u[?cOLU$^89QTbrErk63!dJ5o4Rq!q-qdLXN/LgD61CB=MNVN20g9<2)n0Zmc8dm}vSPmA0P$bD+lV4.o1{+R0IJVsee#Klrm]=jzG:n[o{Pzy0Z$F&o6s.k+)QGd:LRQ^d3kqEAgW0UMYqqO^#uM}(9GHvpVXi?Z0}9Hj?Ft6!h$wZtF7SrXF&!gE=^J1B<g)1]&UQGzq^nCC^zkQ+uHD6Rj(u3}F+J:36=@JFLs{#Vs]}$tCr)Ti61==oHsLFiuz>odFo26g4pI8f)53L5fn8c4m2RxR8kj[8i83BI*b9kynX!xM0OCyW!LXjVoOyY-/Md2(1ch/cHxYD]Qq982BpBwY!]:<})+!Ck%9(q}+IWPusGNu*4qWQoz(BvVL@L]r(&zQl]4K@pD49A9+FgkT0^@dF7aC^@^+3M%ciLN%c0y3ZKz^{NW#DP&K4?W<sVX=Mf0q=pOfBY*t7F5thx=9<Xqj0%a+3AW=&?[:nLR(jP4-fT[A0T[]F>+jraMtz:6sa:XjUW/Ud4DXaWGgp8G=qyh4IT}cg-2omJ3/E[]BHvuyGjbHWUz==yIWOl^O:6eO+F2nR).fqemw:zn/&4JCP?B9&0)ffax3?IyK*}kJ5x]g9zNCp398)hN&$@l<8eQNd1hhOHO1xlqKSOBE]8iIPkp>8uGmO<6.{-pSO?q(tYkjAypyzp:g&NZLT-igvo)*M(eA>h0rNtFcLQt&/qHCx8HJtIN2vjFn!<62)GC&1phOe*(#>=MVoMDjyLJt91Ha*kazbNf3MtGk1$nBRiQ^[}Ap3VjG}-}ni$[xq1V}6Bp.oZ<A78UTYAgz=e)7zdg0dtNf8nFA^?lEati?Rkn(.hd3#LLsN>Ul7&0bA>NAprMK?ua][?bI&t-WXHuf/qM!rd-%qL7qd:bJVivkOlAZ}%)lQ}Pz:G}M---CzI+%8IqfrkAp6FoL+drbAyEJwM@&?9.spq=gnhV7gip)&]tWr1Nzs$7A2@s>I@tIugTknI=SOi4)(ZWLnBmP9RD{5QAz/G2wSu+StV*H$beI%W-vj=3/-az&[klN-!@k8Qyf0{TH<8TQPFF$EUn}pXuAY]hFn^U+{dQdLZBt=nr44@PvIghPcjxv4dj9r%$GsVL27$OT7vn#$-.H-.Ks0o:BcFCc[/ij$n7E!:LY[^xsrF{6DH!lZ:Ft#[N-v2S83rjF-LkNeo?w1dZ1V.&dhOxD*9]EmB9gGk.zQA!=[AI1y!!eXYwOltBXm+%duUDU4At6WEfmxDjptVq]9?T=&b9hm.5pdMa*ORCj2drsOr[zTi<SiqMPMI$qg{weRHZQgy1-LtFDCI4/Qe075xC$nj82A[Yk:W.*<79a&5x-T=xw#luN%t[nJ2.*<:X%F![E^)w>{(qRwzfPTYACAW0M+G>62)N:KT?kZpfVk-dTyrfuiTOMSg@fnkD.nrKf@CP{JOh}hj1!7}cejiIt+(mSr..CjSr3%W:3C6G5=J8Z7o25x5SSL}{!oi/}9rF+C&MsCeCp/)SHQLm@!YyWHGk$4@^@kRL0^*Dm&@F[K-vdTiTxPbIA3!YY%1q&/H?iG-5.j]8or[=RIRDkpa{]fk3]0YXY8w)zhl4&Me!+Rk&Dk@wS-OFAOZ!]5{.&vBkLn(EFNy]&[mt?*QJMCjiF*r^*fYkq<]Rcd]kk}S4Nvo3)hmDN:?oNeiLyKJ}^qab3CK6W!H=r8/eYT6X*{+uHwIwTm7ew#:PLi}+{7n[(7h1&)UwP&dZzp]1CU(IWH]cLE>5.ymEn@0nw6gfGHPK}):4jo*q4+$sa&)eSYt^ieY5LQfG1=@/QZz[?L$skJYCw2GyV9hZ*/m8(!1bg!@=r]$RgXBHkQ-N>U.=B1j]79Krlj+hf))lwz>ScS}lKoN$b4Ph/X00maFe.^{=zRAiR}QX%IDW2Hj?[N-3y>4Tej8:JU)UB$v6QJA@=2z*GKr?VKD^yL)N!MUmHgH!t7)jva=}c0&}6l$M5i!kh5RE0[T)Kh8DyWPbjj#.9!*bKOrvK:Z@TXj=p:[cU4{TYOZ{ZncW+$LtJzTC3@TQL(mXACX7d7bjKFqCU-sS(hBC+LO))[(WbU3R)0<FjXt=t>Amp^+=TT{gu&ZdjNN=2[Vf2si2wZ}y%rio#AtP:3)wAn=SYkGeb+#wreaF6Ekg@fo*Vv$)S-fox^WQwttpL8FVGa@Q(4Gzxy/&s1#RnQ!!n*+m4Lw&ofrH9&ZygV*4kVxrP8Do8tQ(2fX!SUNp)IHn23dmiLRNLp&Xb=[q1au9NnJO^Icpfx:j:Ng7RNuOiF4[2Q!8aBoNeOc/[osLHMtfx1qB}D5nr4rM8.&}EIe8M5l-1(E!61XIidy>f<mQ#M*URONJ^(LV[N:9iTTmgZpoD1tc<^w6!&YR9V[kxJUshkPzS1llflNK^/SC}p6-p2]w2yE(ENmfQ7]<sSqHdnG[#5b5&M{OmQ4j{l]6Op?i<S@T0Ok*}U#4gDfXB%-<nuu0-.Z#-!=SOrPi5.S!!e@{jgo:r9P@zK<2e?#opK/k93o0y<mzM[GshL/FNe/!uxiScuYr:d4T:pxzs1!R1E8mC4V!ZvNM*UZ}x:IpmTOuKP1[fN/55(pN4mokmJp3TqmnjREvk[ocXo{JYO8%-{[qBDSoQL?rq*Pp8=WgIn#!PIUn>fQrnZcjfQ]Cor$>/%dQhAM<UcxH)8HY/rJj3-CPNBNZy=p[[D7VsFxd=z?oN4qUrE!D*jGp!wJf9+QsCCc?Xa+XY9[/N!E+]%3]3wGti^zwYIw6/uVg7+n4BN:3=>WL5*G(VKaE#WbhPDG<k0fnGBfb^90>CAIy9GF0rsqAQ$)t7wE2jQWJh/w4r3baVX9R83fBs]lQ%/i&LMprO[.DEq&NsXNq.F3O}cz})!gnwJ-D[=q@&efAVj1Rup9f4(KaJ&>soGZU2*6SqR2zO36*Y6=e*^I09[@0xbMVKjFqi=tnEI9i-6@{ttRb}VmZW)6fMT]XY}]:Z-gG25tUMr3cH7HsHA>tq@d)QP>KU/{XUmF.:vy%hMk{54maE2no(qzzL-uc-%m>%yn#BD69fh.+h@7xHDKIoovRtt{.2^KXA!N]*e<#y-mYK54K7({4inrag}#xI1MgIB}tjwb2A.6G^BFc$o:z:^5wIN&*$8lNXv7>M{&0-NY5S5!%8BH298(Lfv}k{g).[d9cJoN+0#?hiBXI+7zezN}ut%T%XafVQplHhf0t(D9KQ0-h42x1*8Z[qDFQh.D:u2I:K1L%kV3)@l*^>2/VxI6p^QBw)Tfw$sdzPanvJ.wqK:rM:Gpn<lqdY4/]4vcziPjm!S79.S+VZDmBhCMO5Do:PBo[GCOGJV!OI4Q]F!B8uKqLi)b&Ry>1B[irZeK&#3z3@edz:6{){82PV=MB*dWIf)R[sI&&KZb7aOisYj3E-B<Np#Gh}Hpwaveq>/9&A.F><A^1=4g/NqV3O)%z]*-!{]CBoH=h3Z1d%uo>R+K$LB+R#px3Z28alMfKSZYUFKV^anawHo45O0oXX%RhMQVV2h91k?cGjS&rx-aGehhPnD/R8^*HxJC=x@sZXu74M]X4uH}Q[hvR*tBOL-*cM.$7:{9bV!%TKT5D{Q8fk}fM[0FaE161tEJu+J.C[Fl)[3+Lf>K&u8(N9oJE(HXMC?I5@4TV0HFcV#&:+9[5ft+ZOyAY=KVwAXyrV3${?MrC9:<%ESl))1&H-[SfybU4gnM>CJulcb{{H<cHlxLnBK]<hwv$r64n%X(83x-Aves-KZ1]u?zwew1nHjDD]b(IZXBMua/E!9Rv.v5Zcl--SRm4&XH%1&v[BujJP>cN8u2(-3#af=cjT+M[Lu<[3cdUGt}3S=EVNB3MRPCq398cIIwwtpX?ml@8X!5!KR:oHtA1ipPN2/qX0v0j}EYn!qa9/l)s*xH99b^BE6xRo1ez%^hhAS/QVZDYPQ)-ox}E9mT7n8cR8A[Z4MUD=Wk:CLgfIvQZ/Cbjxz)JVR2a#:s6!{(sJI3S)iY)drLD[mjSGxI*Ev)$^li4]H<tFfeF>HG4+:Fm)).&x)l!>}L{TAbR3vVVD#=Ky!OB*n7ZV6Q06n[q0HQkn))L$p{El>6fjG+$}G&3)#<U6+z{{A0-tsF@jl2E3*rLZ)N@rBzKQ9.[=sJt+S31SZfh!LlgExt^UUXu773e.mhbua^hzAC4Lh@Fqi5op1PuJ?Q3vii4@pnd!vS^QzmB?Hd]:Yww<GYR%y?hpLIOeWa&svX9xQ^Z:Z=<SsrrVcVt]dEkjgDoG*>KAB2eKN5!{:YSn<8>O]-Ns/SIHB6Y6ms]h[nt>V/ltV?eB</(sJXwf)unY/ATgTF:n0Cp%U9a.O^8/L!E%PtIi0)v=@N&{>&::UQxLNZ=y6yZi6KF<:M3Exf=A8h]/89s7z1K><J@d0eRXJbM+:QHs0%h]hq+Qg$c?BNbCE5]{DnvDksQ+%)d5s+zA>)Vpn=MpkTxhifElz5/8)LzCey&%%pAsUi6dfx^.8x<{a!q#m)tY#7C4.Kk1Y-jd^q7s)wV:]]D>$jC^fQ=ec:osK3$N@-q@jRfQR6Qm/u9h!nic7nWbKl>?%:%I[%uvtn<aXtSm[1.UIep/PLt06rEpnrlv]h/01&Ym5d<xX8vipPf+CZlv+NJMr7IDUFFnY&+fesZU[Q51RIp4[/dw?LTOd/H-n>UrL{(bD7w&?^ulSCqBttZ:)b4qVkr>eW?y<[gzbup2jNQ?aX!f@J.za>?=QIgETF=WFBly1-?wEYPEEO{JFI2Z-pvI>AC7PWeiR6G&pg?+X8Jck2<Mby4qL]tOEV&d?LQuJz]?[B9RYJnTsz:p&5W-w#45fSwqNp()C#.5Xz4^]zpEE$y0JwyhKM{R{@UaSDhP:604*SD[H9L7CWVm)oMcV7:aAa-wIfUUG}e]9HW3f&?*@TQ+8OGk}m.+5bL:(5>ek=lfs{m]422ktZdPnMv13]qAp(V8NDkij0<dqjHQ/TfST^h./hACBOed.?bmhP2]PlC}0xvh70?P#ndZiyB-?fshyfr<UfB<F2lP3[5eeewtN}RnU{5F<V6lS*A]KfC^8bF>7KD+b!q(%eHs4s*)8-7ElGhmToRs)fgmP@7M9WgK>oTdbjh@7d65WtL)C6-ovTAqYHbEdv@>G{gPJSf^MfQq)rosy?olJwj#>KbzJCjAOZPdP8h?u5%}O:jZWD7c}eG6/c.BV[x}Wv-+bsKSetfJI]q+@)i8MSZI(RkzQY.[}hgI]P9(U[)KhmtxdhNlU[CkvsJKAeMwEyqIGpfWPgdL@2&2waYe*NeCt!m.0b!$9l=>yml@QA]M*SLLYS6-5jxy0hY9V?ngiTET9ahRT2htumdOBG5Y(Fxt3uk#t3sx+[}+!T:S]<X-?M)9QP]q#LGz=2fU(S:imcRrN&I#%-O<uUA5XEz9GABr1}IOjJj0@K9IV9WAMvp<CI.O6fPUUl?YjV3hS^8hd>kESq{].U[%w>Wgab?=fNqWLcvys5t[=T$M]i&]I9EwD[5cT*)WDh^O&[WCk7hdz*)LItA{]RTj9O#KX+1$D=ZQy*E$4yLDhm6{=7c}m@^]z67D<E4.q6r]9*<Calb#uMHA3*=96XMy:NMH{:bV=KE^g(iERb$$%gd:G&xFADjO2-?:TEzdsP4@SuO2I!{@5wU[Ddw&kj5P9K}N+X9R)?5{w9vkHr3C$w95&>C/n2cY$W[Dv(Wy)&qVg7^Y(1iD{e8RQj:[33bZXC?j&ub]aJ.:uhVCJ)]5r2/RNVq-:]g:y79wwY=^DTMA:{/YovPNlQ4VVQD?{4.!$Qel[R6ltzssX3IIK#R:JQqcCc&%scdJet}Nuz=b=Kt<J*loB8JnG<?TRKP3^L2!bCj/j<lP6!D5y/s=G>.kS.{&kruaApgYB{S=#ENtmG@#Am@n:n+SdDjSx-)HfvXb=Es2<9D7z)vknqPCo?la6St(1U=q^ewQqfI2ry[PwkA6X]GuZv8SIYZC<DEZve+Bo]@+:iFs{GUPSewx6/$DdPPT$<L8GNP&8pd.1E&Z^zexS=Nffe<*LANUNtj}EbLU{(R6VAl*]Kb3uLj^?E<jP5NJu0&GSBnUQizO=o/4y@l&N?Hl}(mUz}KS+lWo>{W<?O*Q:7Wc]8&gvcHT-Z{??ql}?L]DcNy-JDbo=339j)*m<@53Dz]D]O-wEJdV>AI=mYKGXxDh4.!RFsBX/6mGcW$3cSHlqIcGtV>h[B0rnKJ%[/}GWB5w3UHN{uGK@w76)XL+$sMO}-naS<^NDUPhX=E{EUZfx3Fbx<SUk!PkH171wuidtqSqWvjow[bUPV>1H:oK)nwkUjCu:VVqgwTA+IZaJX+9gsDvdMhD-@$xHt$tqOvuBz$-nBVfZ.IUxsA{W:{LB2EwvVNPL[yl>Lb3MGKrq([eP0=#j)HQz9%B2)09b#AiM&@&OGuc*n3z50hNjtA^72?nqtbs^Nk5K2EivOrSRk&F/%ttC+Mhj!p)*F#YVRg<7(EkM)5y7gC3&Q-GI=lPFxh%?0EfALAh1MmlgS#gL%J}adtYUydEX.cykqfqcsW1M+aL5&Si7=zNQ82:{@pVM)U@UZr>A5hg(*c8n9^mg/>!#uTIW9st+0%7WSO<h5P+l?eu*p)^5vp4qyI2+JYFBA0K/2Zba}YSEYHI{*M5MhW9#32e/]@+L%Hs-&6CTtcgIz:=m>i#7)eR=[iBAM-:z+&hh>#1L}SAl5S%m67/9OdqjBl>z>Eb0l#q]Zi$0D[EX2On3Q(kqI1zw{Jr$EH0y<h#:=e?f2img!^md{?C>wWUq@fy7X+6{y<:a9v6V}#EO-vUdem{eyh(ndwk{k]}0p-IDzp%uta6pP40Yu6Qr:xOpbwHTA:7NsJUyav/ZfRy30=1G%VyMCf}?z1j&u8a!XwtuKIYPWgW#@D.={Rjhtms7/+!h529UQiSM0jS)za8gJuFPyy)kdpb):Cp1Pfq2YRA^5k*e/aLmAn7^4$:chkbRSpFnw?j&S=(Jur3!XaO&/29o>*RXDNgv3rzV&[f/W=e5hG4?qL=sWfa$&tX!j>0l[0-vcZ!h>kFuntY5Fu.$H3=S3Qzq6n]0BClt2P1J4KXCk#2N&PZC]u8s$a}{S(YjCC/RoB$31Son[Z+9:V[FfTArOozpm5#XMlN=$+X545tqR#i5d{7+OEQ5Js7x!a)(h[7qgd0eS2vl!hojwndherynG:s[4kiNxM3w-g%b>>2lZ=VFdK7}MS^E(Lv55R/@bP21ZoMS@5bWB5PMdIy6nE@6llCPX]da>Pr#[bPi2@JO{%ICWA^Zg6vyrdP<t8<t]dBvXEPVd0315fhL+vNMea44Ekc.AaD%=@?[0&y]l?EiTy>){wy-u.^k(D=Szp6PHa&=kHAb5MxYnrnJYF659o8]0P[<Dy%]44u*SkazpE)+k%}*mZ*8da?XHP!wMY3Zf>dtSJ[u*Sx!yb(?c3rj0JBg6f{.swy(:5Q(M<Cy>RcT2$k$69s}VFF/>Exi^OdU4iE=I/SX!vIhv8cZ&6Vbh&#xzkYNr#C:@c^i^Q%Ma+2btUdxG4s(<9]:t!>NOxwNSA0bMo=q>Q%ZPF=^yDlBqk^40@V0.]OfXN:wYudZK4CGl8J=5gB7.IA8Zi3?J!.>8jY#/]-r?{ViH{&H!]O^dIPzeBInwEdKCvYe$RiHDGjY^!z?U->CPr[h#ZdT=35:u{*1A}=.[&uJ.n+{e8:lS7NK=N^%I$+.7E-hcI)7P]nWBZT*fs5!{K<9c7gUR00@K5=g2Na(BBG#<jvV2N}AfU&EU.)<8^2BkW5ryj2>4Zbi8-{N$btz*D@BhMR[<d>a8/bc/k$MHi5[DiBCR*EmD]I<N&5*EMTr=0Jlwr^]FJWsGJ%Xq6Dvn&v=SbT6c5q$NTWog#H+9SC8O5[P2g{7LB7X+<6n}.d7<@G-+ZlYatFe2gCPPd^!3W@+sR6trUzpJ]d4BKEN.-$=9ZK*K8}Wso+zqy)rX-sU+OJ<>8o$FVyM&54JBl1ZB)CewO0}C)-YYU*+F@>r@=NMKu{a>vQjM[AiwMITVvXJ2)@c{+-K&ZLI&3iCxG%)ZjJvN/T{Ky*}*@MYf:o.Xy^%(-PhiC}}wscLwsb{&q#K9$]<HnY<hNqs06iXHg#wjFm3*50MzWF@x-M.Zp:EPb01o0T6?fyd*>Yp)H]q+:u2=0OD({yNShM+aaov+a611(Im8:WU[ULxx.9SVX!kod$lv:=#PPi]k!%7HXBpIJ/hrT-.K-Qn/%k<6BgvE#7(5xlI=k/7x-x0EobQcdLj-FZdlB0ZaXyk}@G*I.eoCAP&UjWO(IU<SeIx))1LiMkiOeI{)}c9m9]dy<Ipcd<$Fv}8(YiW?X[11V5aO(Njh3nFt+6^jQq)Jq@+EV<w{TUNO9P%YDjnjb4RIjhY>J5A3/QhX[n[tIG19aQqxtV=.Z1eA[s26Nex.l8^ZJPQ:]ir&.&x4?<erp#}ZIt#&<ITRLN<6RynETmxFE0LcP:j801D*G(5QQC&/B[MZ!sGG8iZIc.cLzK!2V8s=(raq:GI{bf?1hVZ6YU=0{<:sk12[#6k%qdD}8r=ZBl&S-+t*?t{=]x!p.edy1^A@<0j1MJx[p3WV(bhX.+s-{elt5rkuG<D7V)yWFr1b5AiI7ojza8U&zSUB:nxxVo8ggMcikl{[r=y99*YG#wE$Y7K(E8F)IkJOXc9#9glRWRY]tWn337Tk%aGOPwv9!KwD4]fDRm+V{u})Y-+y9/yoZeI>m<Q5qy)D{fJ7zi{?^(^85OYrf&w&$U]n=l..3H{!qAsb.2${$scsWK1O<Ms9ROr.blt<le0tPiKwI8uzIRbKcq3DBje0]ytKZ)%Rb@P&mU3.Xwn[slINn(ar79dIAWC3n=zHtX47zffHfH+TLkkS%sCo.jM5&#TGUmC%k@oPeJ2PS7I-5xF:[!eB*Z(U0j]F[og}lQKz/z<IV@&2cvyNR*.wUvNdu).l.r%lZbh&[$-UTF+fv+QY{&my/FicpWZs@fsh#tInqF2:%h8>2b2=LzC/&&6/zkAO!zsku][oaT^@SXcHc*[ekRS1oCGmHb0E]:g:MCyTXnbup&)xB3)N}su@]r{#<>9%IK<WHGe&ShD>yIyrN.J&GkRcihEur1TEpsq7LL8qZ/sLHmSO0{F:L)SL%Uny]-k<p5PhEaKaZa4NZf0h^+BqUD{g^+Z&[)mP3M?NJm7+nY)?H?FCl$za>]a=S7/eu)Tykn5<>%L2Fhk5L2bh/I]NRbMi=Z}?LSzgv/p3<zufsviF.)U#?Kb3%7WfR?FI)=w^CJzmttVMcjnF]/O>^5]h?CdyghXO0}e2xoT&&W*dut@Qq+4STJW(70o>bx*ufy5*v!J4w}}N<yh@GE8Pi}YwxNL3GiTB2#MUqDlu:Zzr+Xhrd*)[Zd+GwR&}?KGT]On(6>2zVfDZ3xzLf5(q+HkO4T0B9ebL<Qqxa.muA2WeYhe{dJM1FnHy@7%)pt$kdE(/XJAgJUn*FIc(/^+@sk7P7Dyu^uAl{L46jmQwc2&JS=[3?Utd7K{(6^AtumhH4{eE]FY+hCw&yp>fQ%5K3Tu.BVB4bdE!Slz6}:zH&7<.+1!<rn/vDw7FCP=&Z:A0s<Y0A59{[7Eq8I5es5C=sdlgiZSYq:VdzK6r7bQ-BymiR@etT2Q^D^P:86VdGWN8s&.yKKq>3&1)yU1[J9+$k+ytNOQquTIt=LeH2Kv$JKlZf9siIsX0l0EH2l7@le8?I8E%?vge4-/-pkYO587]G8M*pt3[uN%ij)b!Ls!j+(i<rHG9!m.RINF@qs}Z8x$tat6qDz/T.fHWa6Y#=PWR*^d?1Qvv!98u*fu:f8^T5Ea#W=7A0}42pj$avdBc73LHjGV2U^*Mq3E}(b6-fOH#KM>)nl1p)+@yW]Ngi-Kg.WPXdB862RHVre1t2)kbE2)wCuP9P$SJpE4-JDQg6i[I@ub5b(FISqZOa[=5=BGfUy/m^kQn@f.}JU<=wX#^.hr2l075uQt8zT=(}i<LzW{9xj>A7HrLi^Ltxuf!/g[1!%?4+pOcqH=1Vr%ckBl}jo&Vpt&MyZU<@jv2wt4xUTlz!7q=5cFrKz%B=>39Hn?lOh]l6<lsz8U1GfdIv25(*V1808{ZAV52F*]omNmHvppFZtBuwqNX6%.^jkAVv!9V=(L0n[[&o(fdc&l%kZuKaaTx19j?k^?<[Aan?{j+XzOhG7wo=yf7!bNtad7wpquRPcd^:Nk@*3a/Hq?T$IMHoNa9^?[fA/PHCfmMFa??/xfwi3y&2F+dM=ggEbGivP38*ZEPI]BEQO<8gx)jEiSQm&ajZvCyIZ4}z*UwYrtv(x?HDoM/<C#N=M231UjHD<-?GqFD)}WKVbXkd:Fuccyssa/G3s!mEGuB$#?edEuKka*fwg:-u6)u%xgNF6O?ETpLGR>md^1#QV3<<L>s}7@}VK^/msk7n$x[+?E}1Qb6[L4f]SwrUbCVD8El1]sDjd#E&Dt@5kZ1YF}aZ)8CLfp5yJZs{b3H+zMCBGNlL.&1)FLqMafduuRPw=zt3AQsH[1.*PwOu40dJynyBuw4{ICdQ]vFJ*GFV-ybS1{Iu?O#J2l)cr)3(@nx//F+blrzVH%p%^Wok({(I(cA[r^(xAmHoC{oPRglkrxZq4i-!zl-EhYr3@tb&e?9fT8P8@cB3n{zo$!Pt?r@pzxtJSKIDh)%l*%9nR[EXE-L>S)[HF>D}qQHe3GxanaBVHP7zEN+J*2J?fmS]l}0]-iEZL$:Z8?F[JH81pUpmgIZ4-xT6S^*[y(303eg$lDc/r7C:Y4l?:=!9I-pCIg4[$oa^)6AVgH)QLWjy2Eh&*)TS<=/z=wtExI]xe&FP]}nC>jKTdFJJURyy1s:g*@gi{#>&<nMUcp}%uyxMC?NQzBcg3(Z6Koi8gR%j:>4-]:[FsTRcx>VVXya1T$:Dw5ILVotvOmi#XYs8sz]{s95&9g$LwkI^ps!KArw*WcZ$0-<oNK3V)(ev23-:F#kQ9TCdmk!TZvZ^kgItIX6LLyDAeXU3Ql1e&5!=BRMqvjtRYyha.(]3lH5NeA]=b[%efWx[-CxbEo:nJ&x[DBU?ErzO3:yg=3/{tJU+ZIzwO7YNOu0aWfwkP{tWNx0o0xkn4W:CjbP@1EIw9Vhq$}YXvgHdb@>ibhNa4k22^9/PZ%fIu&!(zD{j-%)=%TBeRLT(4*!L6q9OblF8wcwH&qj&kJTK6lb(k$#!8}vbyUUn^V%5D+5NP}s-hI@R%-P4Q!nggcvo@w4oZDuA3VUd6e)8eiuAYXkP9.^u^p)cK8*@Y$iSt:e!SU=&q5f-wozc=ou#a(I:iB&wJ-&*p!PI(6}g-7EjsI+(cM{3n/@(fqDWdQ)l@T>JJ$or1[lD?1rD6cqBf/reO?XWlF8O)Y}fTGK<q@pwl:}&Wwj*B2^0@(Ac(Ci@+RB)T1i8IKJXE/n{}Y9kJD)D!8.kHWT#dK=/(>{s4F<oVHp&JR1pZJ$DDdP1WRLVjl6{vy!0X)YwDC7jV)t^y$H:bfy?.]U?TB*pNo^@h%ey1okTQnKOjd1z<LOVWFxR=CH/YsTX-)!UL)Eac]1w2$MBVA*Ofu^k-RVNr*Q!/u}#<[:97}>?>R^.o+&42l]&3wQZTZjc3bseMz0U^.19}JR9kGH6!#u+m9w)H1.bSh=ySu6?:1ZJeD4>Fcn>A]22sS-^8LM!/ywWs=IKO-9j2:IT{JKM>5!}&ooH^(ly-J*ED!VBmRZgVjhK.uyiNi2]UWs(:u*LKBSEvQ<AN]5X5heik*Mi<!&(Gw7^Tl2za#PL09waM6{<So)@i}}gieEo+I>g]P/t8R1Ed4qL^32dsy!W:g*79YrlEi4KMw)=2yJ-O<D9k9?xCHDwemwK0XskH(Bn?!M6yZCR$=2o8a=uKZ=ETP(iioOm=P/y*A#{u^v![->D@:&%SVx6Yq>}/)o1X:Oz68(:8K=yetb3VW7>UY+x*&k8R2O^*DjxF(3twm@KgiGFD]fz$vGkqJ:VX$^8&s5(zM)aTwpKZ1n[idgV=(sP/:u?@hVl{HtR}>MlI5GwtvITML:.v3tH&C!Ol->anR]S51248P5Lu}f>qY)s:mAx7R$CQzrqq:o$gR-ZGr8SwDte5z*D13acQ&S@<}3)ay8mZP>ixNudZ1PNr[6Z^g/X4eb0[Lt[KD[<EfgUs{sI0M2MQlS]*fxX]bj1>Y0Rf)NI:}X/^r8{RL<&S]su7H]>.19^Au+S?!P32v}qg/rm}{jh=xWUg:K=!}5sSQp==ZjWZ]Nx1p00CajU8qlV+e?b![a&XVmI2E.!VkMT-uhse@z=2WR^pFl@ZDdRJVw%]rYC3/fh6/Z%j7yWy-^)Tmki<eG)Pfzp)*mbuDp>=8g]yUYGe7f(OtvNUBVwZ(?fz&F:&>{PHXJ&dOEE]5M9EK=wM#929oc1Idc>#cswMs:jR?aFn5-zfGs<$y&KE+Uv+7.*xj7u/Ao/O?6&SUbLbJs==k<ycEUi:YsK>kudbUIL0nNsXX2GJXYjZlJZwF)s%7M#<A@tMjSro$fmJLY2+L+7KL}YCa#>h[9Q!>h-O7Hkm[p&TN+Q=M>A}y0M$2t1DZW49{BM4UBH5RP0EuLY=2^A?>{DdLqETbk&B&baG:OZp><N+gYM0*z++3vzcDoH^iOec#Pe+N+:/3w?c/fkkN6Z?)]&MLEh$LwqC@/0-{%^NI-(aFx!6&gTu?@gj8D839@MQj]c#(=Ox0ZeEma{v+/YG@F@VwQ=x&qW89SUXi!SrUsAD<Lw%0]]eu*HI+vev1<fcl&hrGC%n@WC<1v=Y%v@z]9(1??Ff9a*?>B?V!Rt3Ltgze)-E*8UW6]96H2MF(!bML$6#{4pF>SYeZ@UfJBkqIdnx:<60O+]RX6z}&%[InkHDH@a%$4$B>(x5!{KtZu<1Gj:L5+?}*ONGtL2PVQ2vQaa=aOIzIF9U7!L{j]<iD.7EaWpO:VWfE]H<N!=(Pf8-cSMf7&EDVbx2xoQR}uRK+Ep90Ym4H<}29%yQCqjfcN+zm&*0MF8Yt}OHX+BTXX&S[H/X4dK*eA{%*/8Mx?^z4Q[B(<hjn?boPA1(+/mbKy6@@ynE}!pu<6P7/K*{:zvSwPschN8JZY4r]uA@kiXl3)fm=N&g.VUtZPiy3Jz#rW?EB2lF=+6kgDa9f!Z3*lP[a*7za8sYh4@ny/D{6FI/>HYwO8SVJ!z/vu7(Z=OJyeh1jIC+iZI=lFz*W61E?Ikr8:A^g?#qIdW>lL9]Nw[12lj-7";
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
tinf_uncompress(src.subarray(0, 11577), out);
src = null;

window.ROM_BUFFER = out.buffer;
window.ROM_DATA = out.buffer;
window.ROM_READY = Promise.resolve(out.buffer);
console.log('吃豆人 ROM 载入完毕，字节大小: ' + out.byteLength);
})();
