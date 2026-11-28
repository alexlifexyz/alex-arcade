// assets/rom.js - 可鲁冒险世界 离线自包含 ROM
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

var Z = "Rf)=u6gHTI)2JBDg:H&7Mh[s-WGh&lvg*dBWup/(MkQbXIL)0jaYLy:sObMPK/1%V}YZOVmzXZT!)bY8r&}iaUL8ogdm^2q.xK/Jk/h#:9bGt.dgL8^VQ@>>?O5W7CrOP&D1Mh:>9Y>NNr^@FbXsq69d}WI0SSiu0bQJM2K!mlCIeIzOo%COIf4YsMV+og9}8=:kL]<b}7H4xkHf8{TSL)/C?V1E%k:dy*!O!79>{0Ha(:V9%kR1DoT%q$>!n)N(Z1Ze*ON-lC3xBf}8kN8+cU((wT^Zl<P6]#w4]2GXTg!*))w%.]9w+69#{UX6wgka0!Zlv@Z&UcN<K<EB0]b]Ff]ST8SW<EazmF*7!$gd&s9^+Ow)$m87W5RVj3-Giem}%4Nj5{i4qLtAm#OT*<E?w4@01hnEM)+:arp1z*CrU=9Mv=atCY-kMQ}>FL8h{nul>!r!$2:aC>?L5(q18A1iB!IirN6K%r-l5!J:biiH<nFt]Z+!ldr>lwOt5H)0O{wnJSzJSI3$.Cwaq1PTXK2r2/(nrsue0IDN#azh20Wgi?lG8v3fFn9qWK=@IGRwO)s5R7Lg6^0e>5b(Ot(hzeE+:FksK(QdFia&@vciabbhbrge.]xyblO6/mi@@(eG4=5E{hm.8oTM>Y22BZEz3ZZ6<]=kRUH[tte8-=2z.>DzmF#07Bl}ZT48PG90=O=GZ)#]jN0oHejI:JbbP9o=*iNi071^Wrf4])#4HnyOvzJM}y$Pit4TyNXshaqNBhgq5i^tx)@o=Vw[!T1uaPe[U*YcZT(Qst^Go47c4$1)f@S-x28-W0^Eec$-5AgkaPIHl%xqbh:XAwi-t.CPS.U7$crt2l2Bc#Cy1mDW8FxM:e0qk$wW.x2N):YQAo2J(=U9sAoT5WYR%0q6OOPRjFWWHFD&oUj/%bagsfet)^=^9ih@jPA>{fLOPZqwect-FHe/^f[YOb:wJi5aUrp8>6^p6fQp+^oiXfb5&KJOObi@L!U5lA10RQG{&CUSxk[/Ln]%Fu-[xSCAD&ZB]IK{LG93[E032S]/<IgvCMVQmcohg3HSAKVu^sUDQ*.+FW](O8[j{a$oFz/9fm?3M99/ZB[xWD=szgNJKjSFu%B&pdV/kWX5L-/vZg9w}Dy(yX]6Tr)Xc<[ukGf}%aWC?P^$mc-Nue)E#X.B[.N}3k+<WeFAVFyIiLg@f!-PE:kbd@t}zmfkrS:krjLiA1ua6z#TR&%b-Q0KNbsohTvNkuNmnYP<WET-!ebH1-:1#9DVkWoX%y3b)e6wuUsjXIBN]v4%)rZ=D:^F39P&uwEpO&lu>UwJE*ediq#0e^6tesXC)X^lI:ha*DdA.c<!+tF%W%[UmLU@Jr4PEsDL+/Yf#N#GlJmG/>PFCJ##9:yCdW{whO/:SrFYrnePsG5tVAfWN?V3tf+Pa55MaePX.r2l>}gMzm2**k$QzS9h]-$m7y>]/W$V9Y*(fl:8<bWm9]P>m6h0A9%$3{3ul-yEc29?Qh:d4Y2/Qc06S8jYK!E0Tu<54-y7&sW#8%AJ5p(^O@m-w-tPiutTq4s3CP$*vk*&{CE@b/F}I3}D>[$MK6}VPzA2{$&IwWs=jmTyZ$FC=QY5j@@jy@]@a7@Jz<tiw7$6%>f&MRhp$KflPNPpcgZ:CR-urZG?!FFftzi$PRRvWNU+fPUZJhuGuHeti{o.UqDwf9}?Z6leQrna<<48cRavaD5HTIVzI[PeS}Wv%xb(aTuoB>fp/MGWh962jwv1a=@={q2(M?AWykRQ[95O7/cSsZDW1LFlHX6*)B5:+f>?C1uAB2CGxO+Fo*080?Y*ncm5]SOO&B$5BJdQM?5igJ!jj$I?!f08yZ*1%n{Ps/JKX5W4zE<+{5!4s$WY9lz)bGms$xJym8gcXMd5OMuVk^z13Gv@fR11cI#ogVM@GUicmGcHQs}?r(1TAKE]*wgS+j=O]6s30b++1H@WMut-Rjex*%xNEj])P3R8*!^niKxKF!U!0{i}M]&XlE:L/T/AfptF)QQ(/isW<63]BGM-t$xYVXO^N:I=/77W:JIFNs.}gcUS%aB=0(pP>vEhtdV45#FZ)>[.:=O[A3J@nz31Bh/ZTjUW3tHsZ6iL:T*DvI7HEEyan{TVr@B4b#F7fQ#0V1-lG{.Bh{qB+%.(gh)=D:Y@h0aC.{b1W2Lr8)+g7dnk)Q!f%w3Afgx1*oRvLE)kRz.%]F]7Eb4[)upp)(Idv*vVJ7c(?cfU/zlmWl/f7j!-R{y0u!mlk7zI#YU7OjiHFRLgW$c$#9D&vJGWbQ%s/4c&e8UT1<XHnWAw6]N5Rh<$$XPR!sG6^ccR8DK&aw}zm<nh<WE{J#x<Q9fX3UHFGZ{-}Vi&Vc]4+[gXtKD!5w^%RWUN}%Fo)#myVM$e+?elo3QC1=ZXCVJOGo8hR}hnNRs7(&Gs?fNC]8uZoM1D{.b+NDVm9[&bJvC)uwA%yFN&*=[cub9Yv]FkWW)2f.F%mr2jgiXN+QC<resIjYpW8Yiwg{:6U]}}!F[Un{-jhp]xjr%}4q3-gAP$)r)n!dej:(40sWVMr&d&)RbSA))a5co1IlcTd7++%qbm2Ajp(Fm<1OKTb1)wncIM&F5RI=sg:Sl*E]Z!KU@n.osHVu:$ueNSEVby4BbDpSo]z[zRmf-kYg-<AGc?6[Z[ayD-8>u?oRzVji1OWRl]PQ7pE{x>y[dgH5rj].K4x>?QCQ?YXd)ngZaB-)yV{RKs+}mrJE08:Wsz-#yL.lD(/o.@![M3sgz@S138=z-@Ly#0j)9.+^GtLAeV1*zXGS28TSXTKTdKHDK]Twcjy=G9QjsFNMXkus<RU]@}ADMhlNIU%LQXe8hc69T.[ZAPj4m!WnMqQUvNdsyf*Ln3]+{MycI}7%JuB?QJRIp3gp^M7eJTz)3%5//h{ryjy<hi)9uZnzP4i}]SS=IrU@:CNBkinU%m66AO0C/oy>dA>QXjT%jkAwHB{f!OeO]<S#jiN8s4y{&(E8UKz?n1#^W>L6SLi!5ubuQUtR<q6ON7GyJFiKtfBy=Lp}tlR?0+1-P2m4s9ni?2NF(.K.)rtrMew4B/6pcdfzHM-i{Lf==A&Dl^mp@?[S[jiL/1o=(TFFs6*zkroV@e8gt=mtYvV&fy1ua:aOG!h@<b$)QNCey9RHXTH3vV*[L&Bzw$+k(>NAyG@o7ZB/b8}o/A)o2c*L[s0?2{+#.09mnGWITR3te?#a>FmuBFAKfDsI6dyxDLi[C@m:Vq7Eeaf1x$0ei7JI]s:f(mtPNjRzzJ=r?jgwAk@o{BSXo@LUhz:Dj1J9Ao/W(U0ijylIwSK0n$xD=)(ia4fh)n4&^Hx<3)]C)NE&:+oPWcvla*}A2vL*k0{zw3X$IK55[jYfF2[)gmyWPFi>@><y]J$0/x@O2{aX1N*x&UO@0{^dwb+x}L-sS[3]4no9U13iCPLu1&S-0H4A3S!4<**0]P-vF/d}hsZJ>xk!$rhx2q5S/cD}AA-?SL}<7e=MyxTImc+FI=V8[sXyIz(*.uafyt4^E7$tS5rzwrdDLtIsX*^7v!>8*dRl{B-<5w)uIC!Z+KAxC5&XV+^1E+JE1fP-sHj9nLYT9*zgmsq1RSAs5&!{p[WNS=#K&4s{A/72&J.?FFjrAH&-?:%Udcgsg2rX2OZCFa=YE4juDQd6[UqN!P^/Nw:?LtDd8sl@w1BE&Ek>6TEv}[J->]m2iWC:%[-&*ieYQ)baXPF/ICFyRu:61uGsKn:@<&5(PYYC$yL+QP+UYp#VDJpkWL2z27.?6@mv{3Yr?L?Hz:rPY((r6!Qoy5ybbHGM69^==yec6uk832M5iNAJ6cjhk6-P>?3:K9gHn(fW?Y4+9>XrEl}lA#$Edud0]b$Z1H}4vfRxx0/5}R4c?*8]v90nI8+)u&Dr4VxCU6KHkP+)1X(7:k(qosk/QR/E#>WZx!-O8!WZ3jMYz[D}!T6BTWs7k8vfN)sOSgBsyPPAb<e4i]60{h=E/<Ds+EO8!MXfn%NHcSk%25gMQ9li8d-YgBlhb{2+pE&$^JOp6AFEJuhGA16=}k8GH-&FQCHR$9YRt<:&*ngyc!*<#b0^S)fX2ze:tDzUS^&}/<@yMWEJ]pOYDAz{g2ERHs@m=Qz(6k&YR3DWfTg$SfDdc>cScD5>Mn+YDtozhlh)0$e5Ox6AHC!lkJSRNCU)D5)p6lctixGhn%iH8?S1a(:].JLWcKtF1}fJ(nY/0)dtG()lwji[s#76O=(LP<g^{JvQBIkFQ9j}PGSs}i9Y*/eZ/gZg(qQ<apeM#J-jb>FU^LD-s&zPWB}k!SVDFpF9qYtgotShp/%*2[gjj3=v]-i7qRigZqasW(!NIyTE/WQy::yzz:JEl^e0A]LLbISn1yADr<HT]rPYF7fI)Ahsz2BGBp-uUagyQC<Dj6bbHWbLhfxjTdEW>iFn5HiwXBO9H&sO>6g{)7x1lmrt{C/.{X1Qla[}25RKdFfR/HANmv4/3?rC*x#}Qt.E9@Y2?DY=8GF$yW%=eOsu*Oc+n0/6F*[H.K7U&c/^#shepS2M1<M}r?2CfvoCO[KUYp#NsJC=L9h0l40xu}T&05iX3<^cwg[el>oY7m78IIbLO%E2T-ps^e5K1O-%uB6aX9-yMp6m}59(JFhXGAMVkrD3[H7Q:}sQIzwZt.!&RzeF)%<mYE.H5/Fv1>yZCE!xwII2wupA[aF=gHD>[RZ:^T%7KN/Wjw=nLe3}ma!(hGlEwOzk43bZ)zLn3X/Am>g8.Ga(UCOLA[CzVv$F@f9o!nj&8iaC+<Sy^8Jv1E::p4d=0/O<@99qmXchos85wN*)*BbvTQqYE#q0o{EL-{rnxkN:$$$wp4XV?p95[cj$jLdk1%czC5)z[&S36kMAX:6I8m.gdK-OIuj)gWnz&iKx*#Kq$Z?h)iLZON.@O{aUr*xtO[h{qYI]s}7]@MJ=F5lH8b$yRLGkcJVH016GOsn48kcwSVjk^w<WlA@GMRmQXoHp08!*$jku^<>90B?vP3J]Mu4QH^WTZJBs]KJ3js(]t.l.dMJBN60sa[KK)/dIOrUXIWR55c2g(>wFh[[S9TL@o54WOP7)<II)^8b2dr:)&U3dif3=Auw9jg0z&@+d1^S}-I-WIIpc1!4wNT90co:zN^3N)3^j(S+38<E*ZzXg)6.-Pp)3Xmu>tlQgXTLz>V@</)=<I$Sowf10>85%@1r$#P8+N)]#84hE=9PxIs7jUzrfJg<0QB-v.GMy25*Vz[&QE<S?H4uDgO-YFClhXM^u=5)-zs@w({QgfcbsQ09mVnyv5:b1z<Iz8x@].f+:VzDBg8<u6{X@Qr=&d[om%ND{Ic#UTm@#G=zMB-dBCuN7Nl^2[hyIjeU*+:jZ$sFjRKMNy1(8/U^7Yu(a7V=iy&h(iloyi{vpeX)L1w9q&mkTDUo5XJXyuIt+L]KbJwW?7ZCt4!i)+?xd3^<aBcM#.J#ZQhZuK{BxWX)tC[(V(KA8j!L=byim5Ui:>8&64G)-^.UtH1wnskr6q(BeaHu}HE/:9@5QS=QqP?7&$MN7S5[<m@w{&SUE8w<{]TEp9&QR[.ksq&dFqq$b$J8yHVvNlil3S52r0a6JZmxyO7:DB>05bSrKO&#BWsH])@ncT1(5{58Imf3%23P@yI>{d6e8:*7-v0>XgAabqMi3V<seOr$D(-CQK<h7z9EIJ707DlxIA:x^QuFAL$-UT-+R#nnQ/@CUrsaaU{]k1j<u.M<*A73l]<*k}%9%#G9J39lv5x]ts4ba%wF]+j8/^zf${{-<Bl^^DtpRYiqB^U[%qiBL/QSp<-hA&:R9-.4RJh0t=VbH25!fjkq8+1ML*T$wY?rDj/9iBk.{jUEvLcgzA>mS><A2q^H:{0Z.xG!pmvo/?98YzjiV2!]Vj&ZqfJ}O2DcHe9u9%+g^dzTP(Vk]&s/%=tz5hrR:gR{9K>impBxP?HdX5hbjOfl&rGla:21H0fmGjU<Yw#Q]&XILxO)H>Ga:TY7Vo(OV1ouZpFx>.oW:f)u-rCPOj4nN#v@BasoKRj#kSx@s>mzdub1-Uvf5UF0lLVUk6hR6Zr]j*8zOH^FJkOHu-Ao5-{Q.%?qBAM+N6LR5)I:8JX}XiZ[[OvwZFE>n}>+EH+ZddT7Q+SD:hmP1lfI^<)3E/bf&N/xgc3q.>/EF04q?CT-^wPtV2fA[VQlVUdt1oa*S7C{:JP&-PM8nHIam.%A.32P4cqd(*Q<9nq}&ERMg-qJ.2ajok^Xm{%mDkBe/$#4#4cV{^7>uafR{&WbGw?l]+5tmaax<F0p7RRXb6EEX9}E1V6MMaw6VMpP>tzEk=veNA4@6UAa2lDDE5fn?8YaLtzlsmj:?5ky{IFyTXeyRsakTxAoE8QMi5^ePYkY}dTQ&!y.d(Pnt!1h2-U$g@YU3u.^Bw1S?@Emd8}g+y<}vi3b12PK[eB#S862?)4mQvJ253!rJiJG#NsJ1&QQ23YHYffaM)RD=]wJ10!.MoGfFeTV1l8<@[((r&@8Rh=jO=8V*YiI{dfM$ih@H]FVj2?3gUg7L^ZNlTh(:AglferH1Wi(D<nW)oCJhp6Oz^/?8gEZTaqQ/z>H5^x3hpy:7ax<2CUz3kb%LK84=VFU0B(@o(=5w}-RbjKuOu1082C@e2%10F5AZ@msee#JzO:f.e2J#OGK5{*Z@VlRVqD&Skb/ZUXRTO*4^A[St(bL{xQvi<*!CHELwAufK]ipP6Lv/:{v1/-K6E3>wonBABlB/k0U+!-^5t=3z1ZJdWTw$gc942Gp3Ez&[-{5b+%UH{y(xyJvxyNc8j8<aEcVkcHy5HIsV%tGJCc*F@F<JR<0B{G3AWwu+{<E0rwQH>:UHqN}5OFyDGmdunbOQ3o8H<v5%@fbAwob7ZVt#-ZLOCCv2JYKDATvLUk9K[EKOq!]oqD?np2hyEVD[$ufF<w1-38c)nIeB4fOoWfO+0*/Ne=9jsOvx*V[.]7koQeWx^)yctt=^8Ak}xad&GXRXk}8X(o>0GI[P-0V5UGuXT8Q2z-a]+xV#C[%28<og2ASi@fFqXqfoc{waExh34I8ilWu&4I8?)B0eha?En/p)c$Sc}iOI@vJQ@?}Ux(6t!&l60*0]HV{6n4HT$SVmx!r$5H*5a1Et]MD7C>Y3wh3/HFc*}1(NyeDHzpN=F==GuKFbHYk^uvm*(>BOkQO[VPB${1CfqlKvPAnS9l$.XPcEPcH=r}7dEgNXC]$e/-!NKJCPB3h:4Y77Q%Cbot#f!8UEeLAmefHE?s*ExNZSZknXnnD>l@8*mNLUQh{kp1:$%t6Xh^=2qE@)E{QRk!@b#09Ae<KYIWq9l+[+y<.5UI2C->-ugGm@XDe[[2SHX?L(I8K!49rM-L^yIiV<CMPRA6Oyq*?*[s%GncU0>O-xT.vvjZ0C[j)X$2ISod8N[aao-&55A:b<5UVgW?YM#qwhF&e2tAH{g]{VyVae!(.fp}aOp#1tUu#*r%4-!+)KB-wjfA-LNwN[4ivmD0bxDuQBoswd>-!8^Qv>vsR^HODFAun%<!JThWbR<3CLs*8pSFiL6r6@@{ytY-^@la&i1ZwTY--yR2I/xIJ-Ep].UTDgSzFS5xvmY%jqwqgQW&a/(AGFAI8UvIfz>x{N:8[}o(B>T${U1#C}=yn:s:n0NL3=ICR}r+m>3pz!/rgw<Te*N]5@x3s].3DT(*DGpr<8vq95*Ipk%Goz{Q/[$qH6?U17<[4BGcGS1BHhnD}w5p!%l+fi5Jx31+bWi^h[l931bF2x}mp>6:2DjJkHT{P*ts?4A^WR2h({cK)SrLJhgs*45TE6gO32p2:)j!:sIiyfR/8{MNdkzQmfbPE^4ct@^+f/ghhd9NV[&VMOFRdLxniP>1l99qC}FaMKHQ>o:y>t[aLWA/wy(eOl/yw0V]$:GQG{gyph72Z{>9ioB^0JXoS*0)MtWsAQ^k#OA25vqcDgh5X2$A=xnT?s#CvwEc(Z3)MEY%/q-lYsGvfK4yzDzKa#Rj9482zaw2FcqMneXWoxuMxEG8Tp%{*xf}JFO:PEb87Ks(@.gBMYDG4!A25FcNG&(XBygn!y.-]ZKQewL&D2XBRO6C8M^{[JXdY12[6D+qRn{1HqKkZCfv#I?Y.qO12L8[PRRl&?7zD]!Q^as.{WTFv5<d:m3k%!J}xK(vn^)>K@6pRe!7dK%0OcN^rXoo#L4Zud$M6N-o2:O>ylAwTa12q#Bs}jfFFE&(T1PnsQ9)<-}VxAGIH$Z$MK3EtalP^IFF@}d}wUB]Q5r>QGp7S=0kfx@kyp)Z{QVsb$rssCscDq1:-T{nldjE?Wbs^+nj.taS5RL@0)HF}Z^(YtVHl&sK]Yyc(F*Mr:MBZF[B1XzE[FW4=L!]CjJ8{*=(.q-vgDnnTJzb)Vvk=KU&kgY8E6MQ1Jniu2w#StC)I^I(tZhzpl0DJMoQq:U}hDvZK:$$fiu$.Fq$Z4$>m9>Q]6g)2<Fs4!7yw$V+qr(oDEB9?2)n[qlr8+7xO.J+<e9:BPs]S?1alu^5tSMkR[%ep({J=G<16d+hNQhxv^s{>-wBOVD/+ExqQ}L%6%ma$hRoWn+TovH1Ao9anD}QRNS#ky3rA2$&Q9LQQV6)&}34]38<5O)[MmV^GzWtahL0kpS])c)AI]gN^s)oQB!I1gda.OZ/CV#3>7EhoQFPFdVU94.e9s^$yUPR4NI?q*tQ>Q-R243MFrfM[Ng<FrEU<L60{zEg4S-srPfmtlm$7a6Ig.5o[y-ZF%mh30zgZ-tJ$J*Vs)f(}VvHbPx5VV[97t1Hv40/2=xi5<1fA@-Ehkp(u3ZPQj?qWP:#+aQ/.^TSWzL>3?F?BBmutQw-.C$w+xZy)B&#kfKK^GeP]0F?E>6xNthI/wxTeMba!n9op<0Xoixze<T@85?AJYP!X/NL9fDib+Kv1J>iUGYfIEVZzLF=ooO6yzvh#<rV?&M4)2N<!>i7xM+i84:So}<4+80e>gi6#[zO:}!]bt8iy<SS12btQ$KRsJX/Ix$v53+OK:I0+{4oy-QKyp3YabQhi!8Hk)#Fu}O$xDH!C1gRjF<RiF/B7l!NTXkShQTVHF+}<93Xg9F[r%L=L*-{(I1>{FRVyDYv?Fomk^[f-}{CxEyBgAYP[1%nuR+]X?rO)evt1.RiM[YJLz**X6m&n0#E)$qal10/TIbA53Gv)k(R5V.fW%teeWkB%K4^xM)Y7ZDx<RIM]j0dT!ya=[y7p#]M7Di@/!vRZazAD)N+P#qBAWwPjLR!fQRw7>$}N@Htf.u{mFr.J#QT:APK=oKDJB@%E6W{j!kmfc]oEt@fOR)+6nAD]B+lKex%7/(2Ry=3!}nl#-PmtF:MJ^Rs.mx0MxFWxIV%{-mb)Bbgr?X=s):>/n:v)mSgoBIZZCTm)eI@(4f{#7goI.9?NIIq+!O**&?zu/x+}$Y7fTkL:/TBNJzjCrzvLQ@KoB^n2SCele.Na3+(781w(1OR<%nFONpPOm^yX)U>o<!9>Ck0*Ev:6GWblir3fs#O1RYT.@j3$EBExw=/CV&ygT%zv68u?4U>-e}L4N*jCp(Vw51t1ho{U57J}%JlAnP:Jr]L9ov]h#ATP9H&o2$y1Vo]O)Jo^&Dw/Q#}Y0(Q20M4TnUHF1qGL3*N*yBcl1I2@n**8z(2pc57*kUGwPtOLFi+^.+!5/A<I5$KUyelkomHYrRq}Dlt7VdB0xAKZs1{2LyBrIcnUTTQlqsmY:Tz)!Bz[Bc8[]NCWPUi?lcW^xS]=BhP2{WjMXVW5EL(:r(OwKG-2td7$Or)yKXZgIf9DO%59Zm79#kb<%+NP=n(te9ajB=7WL.SC*(-j0^8q}!boOvbXl>LQ)i)+CzB6w<WmUK6[GOM!mZDueXy(s[^+B:-}L!O=$3g{oUVORh*NA[=5[-<TBbZ1h)?*UlPlWeFI9QE:}%L4A*%Zi8#j@F(JXXE5Zj?Dx!Q]#lj0(yNp$N}aJ0v?{6{L4r[7pCgKKD7I8>N4^dvtd5YNIHfdbJ$9Y/=0+f2y$?47Z5NfVK@TOz&BfT5Uyr*PejLvdXZ#t-%8)8mWRoQKzeP}mAB1]nJ!@Zvme^6-?bSonq)](!MA8&jQonoM:hV]E!90iF}mT@[bC!boO$WU0v:hOzwR#O->R%rx-RKtY/W^F4jW?!(<2Qa!Vas28e)((z@[WOxvL.n)]Z]O^NU#2*IH9A*?OjcCfv@cST@ZWye2tE0UzMJgOhWkszx2G!6!@0M]IjcUG#7f/VV+iaU:z]>^xpO%q!i{^:jAn{{s?CJhd.V:hp}T3YzR^g/d?Mj[kk9x7<%nK]OJ2]PiFEET:n!/=V4dwN>j5)W-Jx&-FeAgT-@%fO+4@ZnDF8w{^v&SukI8dTEuC-}88w(k3*%=p8PMKQ>{)Ej*XIHXFlMk>o)#&?<W[oB[IzU1rrgquN%NmQCGbTG&>z$<>)f]lbL%]5m4zhv+NiU]u<bw.Tc:jAjUtD?O9lnC%kaVLiMa6}=:(AZ)Xy-c9=Y]4(79Lc$x5?weu#uZb9GYxHb7LjH*:)cq<tfLTb!UsZ:9msa39xKySu2z1Rs)mru-K!Vde{5uhxAwlrHKCLVS%cu-9Joq<xr[]9Qwr-h>4u+JSs=fxH/x2HOw^hG-@X-KNzavZR6/cxWF4L4-7VKa0-fdE]k!frm>JA.0z-VHFtx$RaK[*vZ!u7J=c4?(1wc[uz#2w@dhCCizkbB+$fh&7oxhmI)MIOug)8UcyTgVTPnwYL%>gur7RHwRu(HwRu/4eGcopCD/vNkYclfw{U!@dFrh*<b?b)MKOO1bC4S?A$<[%dIh)[k6#+E5EE5Ew^N6CC>]>j5=zWe?*>}3RTXV7mqxye?*<ZzSD0]fLfnLoXF8boXx!(<zbJ#VqGq%1TUM7kx6&TeEcfCpD.Ko]v9<C3}U1HejN/w{w2J>fjg@QYA2-R}LxY+q?2m1^NQSt?whIt>0tgaDU4&h![hy7E/*OLVD{o[Rar$5P7Uy}V#@8T!U.Z9H*DBsy*2.55Vr%(([qZ@I&4]27SuNEH2NYOmA2A<bz(>HummBRP093:TZx(*Z^ruU=wX.gZ-R=$OoX4axc]/4L6Kn4z)AAorH&.M{p/(D<3A^qa+9D$rm9Y]r5?@M1[m]$Rw$st:A.xL3hLeEZ#HgSvdQLQPL@C0/+X>*MFF$mhw!F6xjh5aTC^lpLN>[pet)#&Bn%+!w&8:g@JgJez96U+zq>e2pSMZ/WI/P3*x-/dOa{wrxQ3uSe}zo)f34fLYccpE/-/--6#n<ik[pWqAX:[KP#1Wm=+ev9Ja]zwCC+v9NRw}%QwX=*TEUA-pR9:KXz1/4L.1%)aWmA$NJtF.E{EO2kdS04:WZM<NY/@O>c50}!%tWzWWlv4Dt!1y/2LybV!^u$V?vn4[%dDg<G5.nA<*#{7kxKUO&%5vH6$m4{ZjC=xcE0yOl8}2s*8nawXA@@V*U(wxv1GHFmv@?qkUofXm6:GUvm-z[6v58wL{yakXkoH-1g$Zhw1=U(TKdhR)tH84@bC77)IvA>o&v>f5$9QRBl+AZqhHvOwyqLwIAhaPo6ZoNvzVd.SKDos72sRCGiHIf}3sO=x}pTs>GbjEDZr2LJ/4gSl3(-H3ZrYcr-K0G>BtAOJ7Ymwia[[deF:hV^ZA*OilX^:-xXpjzMXYw)%9+F]60n0>rNBqmMgPQI%?&CI^57.J5gv{ZX+hwbbN)[msen!SloxprgT(6%?Lk9Zfi:/1D?b3jq/=}Tjbc!0RpPf6^k?{A&&5>>ukC=qgs:^x7}dm[>tV^w9Olf+H+GgJYiwicU1[bhipIIkaj2mXhdVicShHgf}zuR24u?PX%Tf>)kG&i-RVKa8vQUy5mfNbK?h(4SZt7Edz1BvE*hdEy}j*-nyCGn2FT#!bb^1Je<hR!SmPXdaf}4DdjCxq6R2+-{G?rQmS8{6KNtOZf3#VrS7*]e@Xajj*FZf^iBjPNsTgt3J.t]iOrIuG&&rNoSSW40=h^YSCV-Y0nIWi?ULU-C)u}zDfXHXZpMKDO6>:4RQ-IyY*egMxppf4N5k.RvTl%0]U}@{ug=hVBl$i6*%{#iXQK%d<uwAGP1tQyNPB1^>09p3BjQ&<:4S#89W]&OhK1z^{APWFr$$UA?Y&5i=-CmJMryX=X9wan8k0TES=()FpD{.er^4*vmmx8@UTlm2Fsd33ySmI5Q@:]T6-V4a7+/f-6IFP<-h=K.r-6UxK/:JB:$MfW0@V}^AajFk!R*:E^V3]wC1/M*dV)4iq1oR!&dj/e(=0SWvLr=}mze$QRY6OlaY=Ac0W#EcFdDr^CV$ml-BzPdxKa1c9W&QS[)XKbLiQioQ{s!RIQ:eJ[=otjF@DTl.EueuZ[AbqCjvfRN*u8v?#=WOa7humve]:L3Mo5o!xF9S>]uky=2*9y8?FyM?!xG5s?CQ-eKlSWbJa<PZ!D*B+cP.s+vg[NB#MJ9GA9]u1GC{/JUR]AHrQN.J.dt1QcezeJ1L:IN0sig^6]hSAaomUomro:F<CJtVW(cLAmx)]N/Qun^AV$FGdo[x(!Wyw![RDeuG>=3I0c7WP[@2Lmg#Fso%z<ryMn.fwqL*>9:erP1Nb@fSYCo[Hr4J5H&@n@Gpo&NXRz[PWaV<#LQpi5nFv6qcA)SRFZ3s%ctTTE61/b]:8q{q61!M.:1=sx^ZLJAVJAOt4H+iR^6EfoWS9I0zm&zSN&[YzAgpNIYUObQZeV<gmIRW{s#iy-xe7gKY6#KCbmpyuGJRGqYu3*AsEpk]4wKbufC:m{M.JaNZsiZhv(Yf*Iku.tG!T(=1b!-=og<)sEl&VC[)A]a>3Y+JLWR0=aL</Sb-Ppu<IURz:WOoopd(wBa=i(ceF9:lG3oyzJBET2?EZlQWSccmW^!hcWH3:W56Qol)=-(#PX&9P}4f}IJJK]$8sqGVWv?9]Dm0Nxu=4(V?:c#(jz&8vZ:CMus?(B]Mu6M0Sxv.swo*^)yi:1Uc}q1xx/lFkFhtBOW{OyXSfkZ*8W/nrPMA+iZ1A0$q7TiHq1O+j/$9(4I3?Ddw}aN=Ht[h8.%LBaiZHu<CTBiHPaHpIr6?bZZSHILkj&j!x9?u218Gfp}9kP^!+:)(4x5(Ics?qFh.r7J/o^2}0ANfOilzGI@Y?976f9&lss]s12)UD&aQrnSatam5!5@uo{8>#:hlb{#JIEH71oKb:VdDHIys!mT^iA4+5<P%3Awt#!{h=X:POZL?NBN-s[]Ds5^kLjW9k<dKw1<]3f4JIlDL>y+L(<>i+wfa8@l9(Whh-cqi[aF)lX)#cMnrnRY@3]Ge(&]cyy/B0NN8-/?HyO:P(9}*OEBG$LzXs#XqXC7reobPT}rrvmRfvfWgs5}&=EwO.<osl>(WEjXe:&Zt@Ith1{FGpozSQbITI($De5VEJSI2:WUwFI6MeNmPWEHTGvl5]k])$ckem*7xCeWE3vO31lOkl}f9gYjf9e.sFLv0tk+(Eb*<2FV45kiE)wa#=5Og5M8@8o+LDR!8/i&^p09CTfu)xH/}Vv+J*NG)ge!hN)B6X6<60V{KVO]}BTok]sN2MU#DP++L3NOJ6N@ITuKq1OqGPkI-&/tcMjIc[+]<W4hG]:G<UH)PTL9XM3:&Tz3LK$7f]M!0hA(U/F{Rl.7(KQ-1-VaKaD#[eS4i4h/V%*<R55m!**W<rKD&A@58-G%^ANQ^(ZW]:2fwci=m<1<#GTCRb?]0>0JTZ]nMwG4Mn&k4Qubnw^2S0RJAdnF<jx{+puI&P[2ap*nw:!FN[bu!H]*2S8?0jmNC+i<IFld7Z>*oLie!(CYeJ9Kwn8}:%alY+<GAoOk0R=t4LHv(S]Y81=Vir9C>iQHR<Vdr+O%:KghM20Uqy)eRo1!ND+DsuIce/uxn2Qz2xOmoKx5!k&^{bvlM/8(=*xP)g]ar.ibD{BXAbj6mW:F6IOBnfC&*syPRiVS6xP$czEq2d7=aZV<!vR?+C0e[S3hFy#U/qKM8HtPP2YEE5YBJPjs*:AO+L3f}Xw5yD[oM+B6c5y1jX{2#mlgYyLkv{L2wFfu{A@-yYXj))qy-6G/DeuLtOT{9+LdwYtu=o[ptvf)pqUPsbCGaeo9goodFmNbMC4=2]!)Md?AvZ(Gt>c.eCgtBWupJLef-S>&#Y>ML<]aP/K9<y)og(MGE]%Ecr909H]FzlCQPJ5{p^Rxx]$<pfU?(E4%SNN{5p.h0i]DUO/BYv{jop]?p?CLhk/fpu!g2YBLB=+DeG090Htn8rIf&6Qly!8q=uQ+JVp5m4w/qNL:24umVy2mo?^Htm<qD.J.NnmbxEygtai?#w@Gg]DLe+pa4&ktq0r:n)pvD#/@]Xou^[OTyFHC/GmqtGPrs2{h:)C:-s.LHRqvAP5PqcT/h9ESJXp1Y.QI)cv2OZ2)9%Y(dRguB{oG+>d%dEKFPQh8Xdb[B@N24Ux83*L-DNke4bo3T*hJ.m6>{!+*1J.>.D{}9KfzX&O@f+=eLvqOWu^T3WY=IK&>hu8fY$(:q{)Uqg%P##q02Sipl/X@mu7B65i.6bu6M4!n5].J(K)x%&>2n1YwYCEcUW8G?lMTDw@R6%oBjuge{3zaJI$<L*dJtW)fsB+le4lzysXI9wP^s@ZOE0F@G/t)[5OnL/3C/2X)J)wC[2gm}*qF:-3/.phT}(BUCyT>vuHiebjnsi1gA@1qQkm]JHj.VN^R.v!1[=K9sg}oXs?C*OS<NX7@H:gD8rAvF44[q@qHoL-MKY-<8h!i8F+6KceY&W<+^^NCYnW-(tk!UWZuqUQF3m7RSp#O^<>K&m-p+vx.?@lp*GXSWOj41}DY=O}zdMRZY-1cRZt%1sx/steT^jO6k7v}hOG7&O(Q:2<0(:TW+Lg[+AJ*@(Uz$9rwVJ-SWLg8F4&eeq^UbP3VMYG{1l42Z4iTJuESk+C*UJ91=B</NK:$m><ZF..ZwKzp51&YxEE<Sp18V&8KWF1?.^nP=ns9M!yMSzFyw7OjW9Vj>u[I*d94Q1XjmS?R!GNrq!3beMeG[D/Q#DbpJ1gUj[%$WXw>AuN&jp.q/bEIGlc-P}eYb-]]eVoqN}/ckKqxoq*Dn!6).SN/LsRBh5T8<])if?QqiJ$C%$O0iKr9<-J>Ur6]J&d6Qs]F6JHwJd>9m)!6.5WRO6TwKY/h)YUWQLW!ds(d+rqsM+tO(+=WieL{{6AqD}A#eu-eNV8<[+:C=</wV%<Dp{VtQb]ag0r(erm+zE^n6+@qJvW7F.:$5{sw/1DDPJuz:qf+eKt2@2sBt!xwOgva#1TRbR6:$4v&I(qXh5e0mg)=c@&+}!K?Sq{M+8tP]d[QNTL:0*Jm]CN8@o.v}IIjFloI)/Grkb2m^sNlA<T59)op2K?*{p$pTFY*5M$Ak7EQMeDzf6#tDhSf0mqI7&eIezPsfYhy?p*rNwKN{6f%nf5*0^w5HV!SQq=cD.rccf).6g@<dTFb9-9LuJgbPWQ]8O&Dk(!ozKha/21?U2eFcz#sch5y*5{<$j0jcdHZ%T}TXdgcy6iCzmOto?igV>:Bdy<HQNKV)YUleG$I)3@lNi<.iyfB!Ayu?-{QTg5]oIlrXw>VxiDu%)vt1g$Js@IZwpq@y!suO}-ovkHQdsEdfeHrz>)!%A.Fry%wy2lHF]b-kwP[:.s{#h2=HhB%+y-Kt)+iOq&O1s]5Nnr{*&wXay]Yc#50x9:y!oU<G(L]eD5G5Ix0hqA9fBM8VBHw*j{eSbv:H2cKurVh)L@T07gCptf[X(q.ZDH4hemlbs+9poT.y{P/K+2:2I]gC?ftvEnsN@U1W@gP!JGMI3pz/?#+A@lA}R}VPXnHcG><$]R=S8a]8k:C0XHIxzRH+WP7(m8V}JV=-R]@@k@D30UA>i!$Pi/2.eCXrq^m[0v(>6c4Tet[EDCpf5N@k9}uE^@nJk84RCtyQIB9De)=!JUQRH+aW=:2(gX}eGUm<s7DFDk(Uwo)aV(?hC0y>Z%IVTfngXfs0kF>CgS%bK/R5#AtYGe-2[g[kRn]$>aslzp)25Bw-F)y&86!Zh]<bp$M50n@5(KPvDLX2^t^(bhUtV$ojj{3pldnS9I8d!VTuFwwhYX{yL+K/LF@27oI0A.2^43bBbF2EZ.G]X>O@Z<%pf+k?ru.SoM7xRf-x)=%82E]+@Q:D]96bM(8gDhWQjkD+qmmI2FQjPFu90ew%7-I4Xvn]E^r6=4F.L#@rp=h):U4>(-I*yU9GjnJ9F{4ZbK2O[#W(BGnjs6k#mMJw@PY+ChW[dHt5tdn$VRs!6NFR-w?UFxTJyGn]/Zp{n0v0cR1ec(7GC2.KB<)8bC1CaFH{XT[4)E=i2a?]pVE.T!00c5?[7?*Wi}azQwNWLc$@{]Tw{jm^Jt^F+H9^F(GV&h0n3#<cYnS>u=<pd(>AIC37[K+Ak7iaiDH%0I.nkTXgqLqhVnN^]FIB=fBQpjf6jVNf2Z48UokgOkcW>cz#xu(YO@cbSTOS-7P%b(ewWC[:WO%sJ^KI^kXdA*43{UpSQT5Vr!Q{dHwHR@N[llNXeaCpqqlYx{>2&d-S1vcFr+^uk-aDy8Cs/&N5+JF!hIz:C:oxVjrM:5:/MCKO-8t^ihr!-KKJRO?.kl8Ms}irbBvG:FWoF>@x2OH)y=oQTz>*}f^dT:t&tnEimr1BCP[}G:^.#1JQC+@Nfk3=$8Az(QrbC(?C8E-&(yT+:sE2LC:7e**GHhobyi/-![29<.M7z8q}=}p@+^FfF!]zu@7b*/WwvLCxyr?YGni^{bjrAi40r+[N-sHz[]BzD0#IU4rZYnCI*r@IMxyGAg.t>>hA%hL}w@q<:[]O1/4S/2oet^qfp=?bWw?BSTO?/hU*5#SIgKfwEo4/=4sscOf]5yESn@}MaBE0>?KKW@QB:01)jXC.BLeuaPCc4CZI)rr7VH=xGE&rwXF(c[ThA:55oWeX8*f>ew]XPsgHAMDvfLaO8vc/SGWXPKIivxzN2Wq1tNcQ3FZ:00:@5ydXmijdvP^1HUtip]OXl&[u?lTkLkb:E?OlJw/(=$CmQi3N%Xq+7o%S5iLjJ(oC4lIVRps6*goaP$V92o[*L+y%<ym2j1i*>$m/]nszr-:HdvSR^[jBspX>jdb*t!5m{kPJs!@>WNCMx<FbY&lJiHp>d:b(T#9jg@eRrK&UXg!*V5ZmEFM#aaGj(nT-tnno/HiXMSx#GZTfN*?BXG10(mLbqP^e!>xj+fLDL5t1q^$8zT*S?%iPE/O>{5jB*fXoe[ECv&<pizC8%9m[eq[uK65lTEkFR!&n9uOV=NacYA(X1=-W49P6y@-2}/duPtSBk(7X!0yyoI7/pk.eU=){=?)EG92ak64)^(peRX?$Fe)(ZP?25]?14=3[BMUT4VQ+-@Sf$!IWpAAVhN4h]==qZNihIV1C1.u7:FXcwqDXdQ&npaP(7nz6?fyLFKFatL.3?ZaC2WX27[l(JU?+1viyowhu:mb9f{/J0L*FJATTNE5*6j&9s/&84Np{wcuYQu[sK(40*6^e5f<:N&5y3DKHtgM9Z>dn<0Cnibiibzl)$6i2CJTE[l$YYP0wxb&vsFAoS3moQRiA{k#[Zs6>ysrK*Xv)Qgt/at.Ot)ss*?h6C.RKsty!O>{TI<1U*{Pg>+Fy+f4(9]Z}w@Q5m1UFpX{u@k#e9FtEw:HWI?D=o7#NkzGC*>BD/XC4K:FKS}]Wxp<RCsZ$[0<9FyBKmEMwnUM7xG[S0>^u>)ARI#vH-s^x%qqM[tv@/S!sci5@d=9xY=x{shd>q1Og^$m!Nu:3{w5X]>z:q2@4DuHtCjCcFYg?J1L#Q%y0M[wAgSb9p7ZU*O+=D#dKAC9dC9@t-2JL]cS!TD+A>GCvax=$)h@*?$Lw}D}4n^rpjXnjNnPxB}EwTzc6G3j+>b3j8gO>U+@i&g?ZU4qw)*f7-ROQkZ0ZFM8lna4?1A+KYn]oyTpLX0F@B0W*xis#4TWfG5}&qmgcCJyW0e0E2Z78.iv*A5(}t!b8>=2vGa8z-BKgd+4Gt7qEws5{a?mv:{R:HkhnW>S$W*.j=^h?DmU>(<NqD9QR}PhwSxj>0Y.y)/8h8OWLx<(OfrHiXlE0?h[m!JPJR&Z.b(GWW18kY]F0z@QuS-pM1M1r8sZ73^=w2(Ey7oQKx3JUIh!yQR3)cm>lYN}2+ZBVdUrMxsIKy!lG!0d$tsfi%hflIa!^bl)Sqh)mA!L*c%7<>C7xz7H80kJYldQjn&&P025F4$3A@UC]cyyzKiuo8pHF*-fP{eO=K%nzlhso5epvh@<e8PL<TGR:&N]+&xF4l?vJ]>sLsdl3LQ^3v=zTHcvAY[M.W^AivhF*dOH!bSrAl^{OnR5c2{:u:GHdPYO8WN4A3MJ7}@U9]<&>}B6%RYdxEz[dgyPAdqLK]Pgb}Sl+yepNYoQ9t+9]U)5XZw^c${s68x-aDSdsb<y9zaJpo2y{S7xLqTu3QP5F8H#W+)skoQQ&oAyoxWDz.t]1=9fvkZrLr>:J.Oev*wJ%(vErGONHzDoB)vFQ:.nB/Tc8A4fNXm)XJ}f*iTQxv1lFSVOLE0krq6H^[G%S}E?RDA)k$O>-!H}ZN&<G)g4.2-3>bF-6bRdDiq:Pyc$RfpeH%)jGg)YU{S1A}*W{#[[xj]+)Ff%Llbw6tIkfTLj)gaYj6aO3Up/4)]>C*iH/X!)*TPxfDjSrG(Y4(CCLrjPsC:=J]$dUmIgPd}r)Vo.Z<#Q9{.Q1MuCB7APT}u7!J[Pe8WcyElbscjF=+M.&>JPIWqKXQH?&>66CKl>4e1nv5({KRpQ>JUz}!:Cd+DNm?u6K=Q5I7r?k(UJEslKY<T(&X.jX]rgkG<C^Lcbw7?K&eUv8CNMnLHD{&)g3]cncX-4.0-EB.wvC(r(=@K>nxX{y)2QW<#}kaXns7zEMeT>[bk7&Eu$Q*-*uT>{yg7}%.kRD}anvo]/8TK1&CE}IM?tfw1qYU5xalB{3SQ[NQ:?N6n[DEB0yoj>[:IwR^nGty./fL{VIGArM:l43ufg!JyB8hX6x-Z8Zyq.EpS+PaN#Yhd/P!.JDC[7s@B!+9c&:A18W}%q4nt<eAW(PPKm}!<Yy-L]*n2Ax[-Vsy}n9Mtp<bBhg9:T&Dt}7oTFa9WLVP@@u5J+Ynb}b6LOqG+Dtc=$76l]cI[rFtbkn(>npg:7qV^nIzPl.*zZT]:@0S.<mk1&P)h3&[5rLD+b(=^dG>h%l3@E0-q7v[{k+(b9Gj[=m)hTj1N<J!OU?zA69e)2+qFS64v9L)uB9/e^?oDbKB?OZi&*U/eUZQDyjw>@PT6mXYq4RBPyA8zCtAL]Gk[X^:z(aGuH?QXYn}2]ViW&+cSur70rQrAifT2pzLDJTMs8(Kkg>bM]KNxs]T47@6Tql&J^%h*$]bl/CL)OV9%uQ3UZ/K7f32p6VWNHT5iCQ^zB)7NvotQKiu[+ZX=AZCMo>:P0Y@oQM*It]&*YXd5@(n2Xg<)y<{v&CWQoLB<<TILQ({vgNh({R>^=Y70Cw(4Ng/+D$rw*XpVeUAXAn?8ECn^vV{8@Npi:{xuE{<5X:+?/(lKNMo8?U59y(j]LueBnwBLQTt*>9%RQ3=#wbgw+J$tc5QG6]4z^S@ObJ-Nf^PBve)Y0DVyG9nKJB}ga!+!k2&U:we{$Q>&}&6{.&$PMDe>QF9LcFoqVd4%miI-}GfYqg.#!*Fyd)SOhr/6I#VLura[3oR<*OR9&&7dKjycpTdL#mHgSo4=Q.2H3(NI>Y^+:DE7Xs8Ilo-C^$yzTp#SfU00(()GKK^gg5!.H82@x1@8Z3^SXQ1UT)*uOx#JXz=V@OyIR1Q.1GBWbMI-daF:ihi{&J(b^}R[X(p/Uf1+[ll-Qae8paF1Yr?zN(Q^dOO?G4r:J(#u%+aC&LQ5DOI95^^d(vj$-qtK7H]}9q>?Xbnj5@(]1/t<MZ}bc})]>xlEB8.4PBO{&$g+1.Cgw2[amX-*4g]Kw6JyGX{(Oyp}dWs5no?OY}Qo.6W6BE1]:LssEiGsG3ly0?3d]{Qeh*sYBm&)HG8tJZAcQ#5N=&}F*U)1<FiFJr#v^#4t)o+J[QKQ{%($xnpc)D&<PtbtD1vo)O+zq-r**#Gn2$s!d2JHZnT1^2oi:)pdBqR}2c6^OF.yO24=[ANyR8beVFL))*K@]qXo{wP[Gn$CwHj=api.i-<HFuf-Qd@zuP>I)<*ObX!pZ/XjLci2:N42&/al:LjNu9Oqf=0H!fA%m<p?ycNAaN4N/^5mBNn2/L-BjADhxKzoX<-4k-fx5J}lV}pL>&J$nZ$YvqX+!FH$efx<+oXRTQFqRLa}LP)tG&L@YbC({LgjagyY2Z-)75hqB.pKmQE0#@5y>cp7cd6+(FlhH62k1rPk3LzT6AZpkSc*N7)O8U(dYx0aA@1Tpj}6GL]>DXTTbh?:k2haPh4^x<aK6Ka=J.q@B>?}vwEggVX1Qo^>MoF3:7AO=!LH&PDQa-Va>n&AHi5T@-PCxk+q{6agotG[!Mn*JgX-5a+0?TZn=yT9TDy{i!s#&>I[**QCHUv-Ugx?C?h+w=SP:idg2^PfF?A*&8qg/MQ-H}PV^6A@t!N-zy*5MGc3E)<4x/}=ODNw!+mnX.?eI]iW@cveTX(vob8>.!!hxDdz64N?tPAv)f(K>+1/+gHg8[8hh.sc7pchNz5?45O12+{LgrhFR0*^TS-fx?(3S+BkLfc2I96BNs1^2pHTfI/{Ttj^Ftq!6e=hE}^eYRu:E+1V-4x=*KBSpILU(a(H6UO83@%N=IfZ3.lykYDty-#iLG7CFY<1GSVxcPBn9QEk1Z^X}ziS[kGdpmq#wflh]YpYz&zO-(SjMn(&g3g]V3*0R]*<Xq>xC0E9i1DeBz7ho(UNT=3i7]?7=!Ka<Z^d:bYgQaIQOtft&[}%mk7lBa.Cif[mW+yWRngK<Zx8s0E9Hv3PL=/v=cu/Uh!h.1JtA7c>l:Sk@>=@o/t8blvIuminf9oKBSvH<*DFqwUS:COmrxnCG]3IU(0n<n)Aev]f[-E8XR)Fr-cll-TkrFGHP*92GW0^MJzgUH)ujP[W]v==5!2es^eq)xwJi*#/U{JO[CYM3Iro&6()dedHOzgh?7cal4qudC<[2yCbUj)=n>Y@Vqau";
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
tinf_uncompress(src.subarray(0, 16802), out);
src = null;

window.ROM_BUFFER = out.buffer;
window.ROM_DATA = out.buffer;
window.ROM_READY = Promise.resolve(out.buffer);
console.log('可鲁冒险世界 ROM 载入完毕，字节大小: ' + out.byteLength);
})();
