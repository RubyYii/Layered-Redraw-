// Hand-drawn editions of the built-in 1200 × 800 plate. Geometry is local to
// each original layer, so movement, stacking, contact points and masking survive.
const DailyCoast=(()=>{
"use strict";
const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join("");
const group=(t,body)=>'<g transform="'+t+'">'+body+'</g>';
const turn=(a,body)=>group("rotate("+a+")",body);
const at=(x,y,body)=>group("translate("+x+" "+y+")",body);
const paint=(fill,ink,w,a)=>' fill="'+fill+'"'+(ink?' stroke="'+ink+'" stroke-width="'+w+'"':"")+(a!==1?' opacity="'+a+'"':"")+'/>';
const p=(d,c,ink,w=3,a=1)=>'<path d="'+d+'"'+paint(c,ink,w,a);
const e=(x,y,r,s,c,ink,w=3,a=1)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+r+'" ry="'+s+'"'+paint(c,ink,w,a);
const stroke=(d,c,w,a=1)=>p(d,"none",c,w,a);
const cut=(d,c,a=1)=>p(d,c,null,0,a);
const fruit="M262 607C245 584 256 569 278 573C329 514 440 516 467 604C497 656 428 696 366 697C284 693 241 659 262 607Z";
const glass="M658 292C674 247 916 243 938 292L905 636C894 675 704 674 691 634Z";
const tea="M673 358Q788 318 923 352L895 608Q791 660 702 607Z";
const table="M-6 536L1208 445V810H-6Z";
const shade="M674 666Q680 601 897 624L1156 692Q1234 721 1147 758Q1091 769 1023 757Z";
const straw="M846 350L893 168L976 141";
const birds="M413 142q11 -5 20 5q8 -13 22 -12M463 165q10 -5 16 1q4 -9 16 -10M495 120q13 -4 21 5q7 -13 24 -13";
const sails="M444 260Q489 309 491 343L444 345ZM434 278L434 344L399 344Z";
const hull="M395 351L500 350Q490 367 475 367H421Z";
function garnish(wheel,leaf){
  return {
    slice:group("translate(696 255) rotate(-39)",leaf)+group("translate(694 258) rotate(-101) scale(.82)",leaf)+at(676,281,wheel),
    leaves:group("translate(296 564) rotate(210) scale(1.19)",leaf)+group("translate(291 567) rotate(173) scale(1.32)",leaf),
    half:group("translate(466 666) rotate(31) scale(1.22 .87)",wheel)
  };
}
const blade="M-4 2Q37 -51 125 -6Q64 43 -4 2Z";
const iceCubes=tile=>[[750,347,21],[871,338,-26],[801,376,-14]].map(([x,y,a])=>at(x,y,turn(a,tile))).join("");
function strokes(seed){
  return limit=>Math.floor((seed=seed*16807%2147483647)/2147483647*limit);
}
function sketch(){
  const rand=strokes(649),paper="#fff9e9",ink="#24333f",lake="#379ba2",gold="#f7a32c",leaf="#397973",clay="#c45236";
  const pen=(d,w=2,a=1)=>stroke(d,ink,w,a);
  // Skip sections of the outline, then come back off register in fine nib.
  const sketchLine=(d,w=3)=>'<g stroke-dasharray="87 5 21 3 169 1 43 8">'+pen(d,w,.91)+'</g>'+group("translate(-3 3)",pen(d,1,.73));
  const wash=(d,c,a=.5)=>cut(d,c,a)+group("translate(-9 7) rotate(-1 600 400)",cut(d,c,a*.47));
  const wheel=e(1,2,76,75,paper)+e(-4,-1,74,71,"#ffcf4f",null,0,.8)+e(0,0,64,63,paper)
    +many(9,i=>turn(i*40-3,cut("M-2 -8L-16 -50Q-5 -66 18 -55L1 -7Z",i%3?gold:"#ec8022",.56)
      +pen("M-2 -9L-21 -56Q-8 -65 12 -60M-4 -22l-8 -25",i%2?1.8:1.2,.87)
      +stroke("M4 -27l5 -23",paper,4)))
    +sketchLine("M27 -72C-41 -95 -99 -31 -67 32C-33 112 91 74 74 -14Q64 -58 26 -73",3.2)
    +pen("M-65 29Q-28 99 43 62M15 -63Q61 -49 64 -18M0 3l22 75",1.8);
  const {slice,leaves,half}=garnish(wheel,at(-6,4,cut(blade,leaf,.72))+sketchLine(blade,2.7)
    +pen("M-13 5Q44 -14 120 -6M37 -5l15 -12M55 -8l16 16M62 -7l18 -11",1.9));
  const sky=cut("M0 0H1200V800H0Z",paper)
    +wash("M-9 -7H617L561 4L800 7L729 26L524 30L633 33L523 41L318 32L172 47L269 51L46 68L0 96Z","#bfdedc",.43)
    +e(305,181,81,79,"#ff9c6c",null,0,.53)+stroke("M243 146Q280 76 354 123Q412 161 369 227","#dc7359",1.9,.64)
    +wash("M-9 206L37 226L55 222L127 265L156 267L237 302H-9ZM752 291L863 263L937 254L1034 193L1067 202L1207 161V306Z","#82ae9b",.48)
    +pen("M-8 215l48 8l18 -4l36 26l10 -1l28 21l30 3l65 28M1202 169l-76 18l-37 21l-55 -17l-64 38l-15 -2l-40 31l-48 3l-72 24",2)
    +wash("M-9 301L533 294L516 306L913 299L1207 304V453L88 525L167 508L-10 513L66 498L-5 504L-9 388L150 364L-6 365Z",lake,.29)
    +wash("M-3 393L192 389L62 410L253 406L-8 451ZM959 320L1204 301L1207 354L957 378L1092 354L947 356ZM371 469L791 420L734 497L253 494Z",lake,.39)
    +many(46,()=>at(258+rand(128),304+rand(182),cut("M0 0l"+(24+rand(46))+" -4l-14 5Z",paper,.83)))
    +many(71,()=>{const x=rand(1180),y=298+rand(176);return stroke("M"+x+" "+y+"l"+(11+rand(89))+" -"+rand(6),[paper,ink,lake][rand(3)],1+rand(4),.32+rand(6)*.1);})
    +sketchLine("M-10 295L561 293M570 294L1205 297",2.1)+pen(birds,3.4);
  return {
    sky,boat:cut(sails,paper)+sketchLine(sails,2.4)+cut(hull,ink)+pen("M440 352L438 249M390 349l110 -1",2.7)
      +cut("M440 253l26 6l-26 4ZM393 350h107l-10 6h-90Z",clay),
    wake:pen("M348 366l68 1M397 370l92 2l-33 4M474 367h47M428 380l35 -1",1.7),
    table:cut(table,paper)+wash("M0 537L532 501L0 593ZM884 487L1200 447V565L1005 517ZM19 806L243 752L199 789L543 772L387 807Z","#f5ca8c",.35)
      +sketchLine("M-9 538L279 513L1116 454L1204 448",2.5)
      +pen("M12 542L619 492M202 523L320 638M444 748L494 805M-5 715L146 699L169 700M566 672L1096 620M1035 460L1225 592M874 754L1200 721",1.4,.58),
    shadow:wash(shade,"#70889a",.29)+many(19,i=>pen("M"+(919+12*i)+" "+(647+3*i)+"l-57 42",1.1,.5)),
    coaster:e(799,647,165,56,paper,ink,3)+e(800,641,166,55,"none",ink,2)
      +e(797,643,146,45,"none",lake,9,.71)+pen("M644 660C682 731 972 705 963 638M662 629Q632 677 810 687",2.8),
    glass:cut(glass,paper,.76)+wash(tea,gold,.61)+wash("M675 381L704 417L728 597Q788 627 878 604L901 525L893 610Q795 660 698 612Z","#e3681c",.68)
      +sketchLine(glass,3.5)+sketchLine("M659 294C670 336 934 340 939 288M675 354Q767 319 919 350Q825 407 675 355",2.5)
      +pen("M649 287C694 248 813 244 900 265M928 304L894 639M680 422L701 629Q767 676 903 627M894 619Q779 657 700 610",1.9)
      +stroke("M702 387L713 482M717 509L723 560M905 398L893 504",paper,9)
      +many(18,i=>pen("M"+(718+i*9)+" "+(607+Math.round(17*Math.sin(i*.18)))+"l"+(6+rand(12))+" -"+(10+rand(25)),1.4,.82))
      +many(37,()=>e(737+rand(143),414+rand(170),rand(4)+1,rand(4)+1,paper,rand(3)?"":ink,1,.85))
      +group("translate(792 508) rotate(-12) scale(.8 .9)",wheel),
    straw:pen(straw,21)+stroke(straw,paper,16)+'<g stroke-linecap="butt" stroke-dasharray="13 17">'+stroke(straw,clay,16)+'</g>'
      +stroke("M846 355L821 445","#a6603f",7,.38)+iceCubes(p("M-28 -16L23 -24L28 19L-20 25Z",paper,ink,2.2,.89)+cut("M-19 20L21 -13L25 15Z",lake,.37)),
    slice,
    lemons:wash("M228 686Q317 628 569 694L611 720Q493 749 243 708Z","#79839b",.36)
      +wash(fruit,"#ffce35",.86)+wash("M264 640Q317 675 416 585L391 685Q293 709 264 640Z",gold,.56)
      +sketchLine(fruit,3.4)+pen("M303 553Q363 517 416 545M270 666Q296 694 356 693M289 565l12 16",2.1)
      +many(25,i=>pen("M"+(274+i*5)+" "+(644+Math.round(33*Math.sin(i*.098)))+"l"+(8+rand(10))+" -"+(8+rand(14)),1.9))
      +many(46,()=>e(296+rand(99),561+rand(68),1.5,1.2,ink,null,0,.62))+leaves+half,
    palm:many(5,i=>group("translate(1199 -10) rotate("+(i*16+102)+") scale("+(1.53+i*.23)+")",
        cut("M0 1Q35 -23 123 14Q57 -11 0 1Z",leaf,.6)+pen("M3 1Q45 -22 124 14M113 10Q41 -31 0 1",1.2)))
      +many(3,i=>group("translate(-10 -12) rotate("+(i*22+15)+") scale(1.38)",cut(blade,leaf,.4)+sketchLine(blade,1.6)+pen("M0 1L110 -7")))
  };
}

// Short tapered cuts reverse light against a dark ink field. The strip of
// reflection widens towards the viewer and the gouge direction follows form.
function wood(){
  const ink="#102943",light="#fff0c9",red="#df4626",tan="#f8ac3d",rand=strokes(977);
  const line=(d,w=4)=>stroke(d,light,w);
  const carve=d=>cut(d,light);
  const wheel=e(0,0,77,77,light,ink,6)+e(0,0,67,67,red,ink,3)
    +many(10,i=>turn(i*36,carve("M-2 -5L-17 -51Q-8 -60 15 -55L2 -6Z")
      +cut("M-3 -11L-7 -47L-2 -52ZM3 -20L9 -51L8 -36Z",ink)
      +cut("M-9 -13L-19 -49L-11 -35Z",red)))
    +e(0,0,8,8,light)+many(32,i=>turn(i*11.25,cut("M-1 -73L5 -72L1 -69Z",ink)));
  const {slice,leaves,half}=garnish(wheel,p(blade,ink,light,3.6)+
    carve("M0 2Q42 -14 114 -6L23 1L32 -10ZM34 -3L58 -22L48 -6ZM56 -7L81 -17L64 -5ZM26 1L66 16L48 2ZM61 -4L93 6L82 -3Z"));
  const sky=cut("M0 0H1200V800H0Z",ink)
    +many(23,i=>{const y=i*10-217,r=241-i*2,half=Math.round(Math.sqrt(r*r-y*y));
      return at(310,183+y,carve("M-"+half+" 0Q0 -"+(i<9?19:7)+" "+(half+rand(35))+" -4Q0 -2 -"+half+" 0Z"));})
    +e(310,183,100,100,light)
    +carve("M-7 210L46 225L66 220L147 255L110 247L164 273L63 239L46 247ZM382 183Q526 164 648 176L471 183L555 188L422 194ZM791 192L903 181L865 189Z")
    +line("M464 293Q558 279 647 249M810 255L851 265L1003 187L1111 219L1208 155",3.5)
    +line("M490 118q13 -4 21 5q7 -13 24 -13M549 97q10 -5 18 1q8 -12 20 -10M549 145q15 -5 21 5q8 -14 24 -14",3.8)
    +e(310,183,87,87,red)+cut("M0 202L66 241L106 236L191 284L244 299H0ZM605 305L808 258L859 268L1004 193L1110 228L1206 161V306Z",ink)
    +carve("M-9 239L51 249L82 262L103 250L184 289L75 271L93 285ZM899 267L1003 200L1099 233L1015 213L1038 231L1003 215L980 242L989 220L949 258L966 231ZM987 247L1017 234L996 250ZM1032 253L1048 244L1076 252Z")
    +cut("M0 294H1200V565H0Z",ink)+line("M0 295H1200",7)
    +many(32,i=>{const y=302+i*4+Math.round(i*i*.14),x=310+rand(51)-27,w=37+rand(50)+i*3;
      return at(x,y,cut("M-"+w+" 0L-5 -2H"+w+"L22 "+(2+Math.floor(i/5))+"L-62 3Z",i%4===1?red:light));})
    +many(84,i=>{const y=302+rand(212),x=rand(1200);return at(x,y,carve("M0 0q32 -6 "+(31+rand(89))+" -4L24 "+(i%4)+"Z"));})
    +carve("M587 153l190 -13l-85 10ZM939 398L1200 382L1146 390Z");
  const cup=cut(glass,ink)+e(798,292,140,35,ink,light,5)+e(800,291,115,22,light)
    +cut(tea,red)+cut("M682 358Q715 391 756 383L773 620L704 603ZM887 352L916 375L893 603L850 618Z",ink)
    +line("M665 298L699 638Q780 679 892 638M933 299L905 573",6)
    +carve("M678 324L699 350L721 586L693 424ZM723 377L733 389L749 555L738 519ZM904 369L878 587L877 490ZM922 368L909 544L896 619L896 534ZM719 631Q791 655 881 628Q819 667 719 631Z")
    +many(19,i=>at(707+10*i,606+Math.floor(17*Math.sin(i*.17)),carve("M0 0L6 -"+(10+rand(20))+"L5 0Z")))
    +many(54,()=>e(731+rand(144),409+rand(181),1+rand(4),2+rand(4),light))
    +group("translate(796 501) rotate(18) scale(.79 .85)",wheel);
  return {
    sky,boat:p(sails,light,ink,4)+cut(hull,red)+stroke("M440 348V246",red,4)
      +cut("M441 246l33 8l-33 7ZM452 284Q482 320 482 339L472 339Z",red)+line("M394 349L502 348"),
    wake:carve("M358 374L491 369L532 373L469 376ZM390 382L451 378L429 386Z"),
    table:p(table,light,ink,7)+many(11,i=>at(0,558+22*i,many(3,k=>at(k*440+rand(135),-k*33,
      cut("M0 0L"+(98+rand(120))+" -14L76 -4Z",ink)))))
      +cut("M-7 636Q65 647 169 708L55 674L116 735L30 695Q64 741 84 821H-7ZM1205 510Q1098 525 1003 591L1169 545L1089 614L1205 553Z",ink),
    shadow:cut(shade,ink)+many(11,i=>at(954,659+5*i,carve("M0 0l"+(105+rand(43))+" 43L36 16Z"))),
    coaster:e(799,647,167,61,ink,light,5)+e(799,641,162,53,red,ink,6)+e(799,643,148,46,ink,light,6)
      +many(19,i=>at(799,640,group("scale(1 .32)",turn(i*10,carve("M118 1L143 9L118 8Z"))))),
    glass:cup,
    straw:line(straw,27)+stroke(straw,ink,21)+'<g stroke-linecap="butt" stroke-dasharray="14 14">'+stroke(straw,red,15)+'</g>'
      +iceCubes(p("M-34 -19L21 -24L33 -12L25 25L-29 14Z",light,ink,5)+cut("M-28 -14L16 -17L-23 -4L-18 10ZM26 -10L18 16L-4 11Z",ink)),
    slice,
    lemons:cut("M191 688Q297 653 578 690L639 716L513 710L548 730L266 711Z",ink)+p(fruit,tan,ink,7)
      +cut("M266 639Q340 712 436 556Q504 600 446 673Q343 734 266 639Z",ink)
      +many(20,i=>at(278+6*i,651+Math.floor(30*Math.sin(i*.17)),carve("M0 4L17 -27L6 3Z")))
      +many(75,()=>{const x=rand(106),y=rand(62);return at(294+x,559+y,cut("M0 0l2 -5l2 4Z",y<25?light:ink));})
      +leaves+half,
    palm:many(6,i=>group("translate(1224 -24) rotate("+(102+i*14)+") scale(2.03 1.81)",p(blade,ink,light,2)+carve("M0 2L112 -7L64 -1L84 11L51 1L39 10L41 1Z")))
      +many(4,i=>group("translate(-10 -11) rotate("+(10+i*20)+") scale(1.73 1.51)",p(blade,ink,light,2)+carve("M2 1L111 -5L34 3L56 14L30 3Z")))
  };
}

// Curved lead cames divide broad panes. Lower bands share boundaries so
// nothing shows through when the boat, citrus or drink is moved.
function stained(){
  const lead="#162138",sun="#fff5ac",gold="#ffba23",amber="#f07917",red="#ce3834",white="#f5fff0";
  const [sky,blue,sea,aqua,jade,light,green,teaGold,orange,violet]=
    Array.from({length:10},(_,i)=>"url(#coast-pane-"+i+")");
  const tile=(d,c,w=8)=>p(d,c,lead,w);
  const seam=(d,w=7)=>stroke(d,lead,w);
  const wheel=e(0,0,77,77,teaGold,lead,8)+e(0,0,64,64,sun,lead,5)
    +many(9,i=>turn(i*40,tile("M0 0L-21 -51Q0 -60 21 -51Z",[teaGold,gold,orange][i%3],4)))
    +e(0,0,10,10,white,lead,4);
  const {slice,leaves,half}=garnish(wheel,tile(blade,green,6)+tile("M-4 2Q36 -10 125 -6Q64 43 -4 2Z",jade,4)
    +seam("M34 -4L59 -24M67 -7L85 10",4));
  const backdrop=cut("M0 0H1200V800H0Z",sky)
    +at(310,183,many(16,i=>turn(i*22.5+3,tile("M0 0L-1652 -329V329Z",[light,sky,blue,sky,aqua,light,sky,blue][i%8],7))))
    +e(310,183,130,130,teaGold,lead,8)+e(310,183,99,99,orange,lead,7)
    +many(16,i=>at(310,183,turn(i*22.5+14,seam("M100 0L131 0",6))))+e(310,183,82,82,sun,lead,7)
    +tile("M-10 193Q100 178 258 314H-10ZM683 305Q853 265 923 220Q1117 113 1210 159V330Z",green)
    +tile("M-10 226Q93 248 162 308H-10ZM871 314Q1077 164 1210 223V340Z",jade);
  const waves=tile("M-8 297Q214 271 457 298T932 295L1210 283V580H-8Z",blue)
    +tile("M-10 314Q120 355 300 317T636 315T947 320T1210 293V568H-10Z",sea)
    +tile("M-10 348Q97 374 234 350T586 350T920 361T1210 331V567H-10Z",aqua)
    +tile("M-10 388Q126 325 343 378T653 375T964 372T1210 380V579H-10Z",sky)
    +tile("M-10 438Q187 453 344 405T683 422T946 417T1210 409V576H-10Z",sea)
    +tile("M-10 498Q179 413 348 448T683 445T934 471T1210 437V569H-10Z",jade)
    +tile("M-10 521Q136 488 356 481T719 492L1210 459V568H-10Z",aqua)
    +tile("M153 387Q282 397 411 364Q330 412 153 387Z",light,5)
    +tile("M236 414Q310 408 389 417Q270 436 236 414Z",light,5)
    +tile("M978 338Q1060 351 1194 319Q1057 365 978 338Z",blue,5);
  const pane=tile(glass,light,10)+e(798,292,140,35,aqua,lead,8)
    +tile(tea,teaGold)+tile("M673 358L719 389L738 621L701 608Z",orange)
    +tile("M719 389L839 475L738 621Z",gold)+tile("M923 352L839 475L895 608Z",orange)
    +tile("M738 621L839 475L895 608Q824 649 738 621Z",orange)
    +tile("M849 366L839 475L923 352Z",red)+seam("M682 462L723 459M738 621L720 653M875 626L877 654",6)
    +e(798,356,124,26,gold,lead,6)
    +group("translate(796 498) rotate(-21) scale(.84 .9)",wheel)
    +stroke("M683 381L691 446M697 483L706 583M906 394L898 463",sun,8,.85);
  return {
    sky:backdrop+waves,
    boat:tile(sails,white,6)+tile(hull,red,6)+tile("M438 248L469 255L438 262Z",amber,4)
      +seam("M439 349L438 250M443 304L473 304M435 325L410 325",4),
    wake:tile("M370 376Q428 367 511 376Q459 395 370 376Z",light,4),
    table:tile(table,orange,11)
      +tile("M-4 536L360 509L261 669L-5 697ZM360 509L717 482L576 627L261 669ZM717 482L1206 446V556L940 587Z",teaGold)
      +tile("M-7 697L261 669L157 806H-7ZM261 669L576 627L542 805H157ZM576 627L940 587L996 805H542Z",red)
      +tile("M940 587L1206 556V804H996Z",amber)+seam("M-8 805L261 669L360 807M542 806L733 609L996 805M996 805L1206 647"),
    shadow:p(shade,violet,lead,7,.88)+seam("M939 636L1011 752L1093 677M1011 752L1191 711"),
    coaster:e(799,649,167,61,blue,lead,8)+e(799,641,166,55,light,lead,7)
      +at(799,641,group("scale(1 .33)",many(16,i=>turn(i*22.5,tile("M0 0L162 -32Q171 0 162 32Z",i%2?blue:aqua,8)))))
      +e(799,640,137,44,sky,lead,6),
    glass:pane,
    straw:seam(straw,27)+stroke(straw,red,16)+'<g stroke-linecap="butt" stroke-dasharray="14 16">'+stroke(straw,gold,16)+'</g>'
      +iceCubes(tile("M-24 -21L17 -21L32 -4L22 23L-21 18L-32 -7Z",white,6)+tile("M-21 18L32 -4L22 23Z",aqua,4)),
    slice,
    lemons:tile("M218 688L380 659L562 686L617 713L459 740L272 715Z",violet)
      +tile(fruit,teaGold)+tile("M262 607Q338 543 403 549L341 611Z",sun,6)
      +tile("M263 649L341 611L418 630L366 697Q294 688 263 649Z",orange,6)
      +seam("M341 611L327 687M403 549L442 601",5)+leaves+half,
    palm:many(5,i=>group("translate(1210 -14) rotate("+(102+i*15)+") scale(2.01 1.61)",tile(blade,i%2?green:jade,5)
      +seam("M0 2L125 -6M46 -1L71 -23M67 -3L86 11",4)))
      +many(3,i=>group("translate(-13 -13) rotate("+(12+i*22)+") scale(1.9 1.45)",tile(blade,i%2?green:jade,5)+seam("M0 2L125 -6",4)))
  };
}
const panes=["5ac9ef 1383cc","3966ca 273091","005889 171d70","74efe1 049aac","14b5ae 026061",
  "fffde3 8ee8f4","b3dc47 0b9575","fff384 f5a316","ffad28 cf3819","4e428e 1c295b"];
const makers={sketch,wood,stained};
const cache=new Map();
function edition(key){
  if(!cache.has(key)){
    const parts=makers[key]();
    const defs=key==="stained"?panes.map((colors,i)=>{
      const [a,b]=colors.split(" ");
      return '<linearGradient id="coast-pane-'+i+'" x2="0.35" y2="1"><stop stop-color="#'+a+'"/><stop offset="1" stop-color="#'+b+'"/></linearGradient>';
    }).join(""):"";
    // Parse constants from this module only. Never interpolate the input SVG or titles.
    const svg='<defs xmlns="http://www.w3.org/2000/svg" data-daily-medium="'+key+'">'+defs
      +Object.entries(parts).map(([id,body])=>'<g data-for="layer-'+id+'" stroke-linejoin="round" stroke-linecap="round">'+body+'</g>').join("")+'</defs>';
    const doc=new DOMParser().parseFromString(svg,"image/svg+xml");
    if(doc.querySelector("parsererror"))throw Error("画风图层无法读取");
    cache.set(key,doc.documentElement);
  }
  return cache.get(key);
}
return {edition};
})();
