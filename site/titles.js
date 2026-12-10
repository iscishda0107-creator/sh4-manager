/* Ordered title catalogue shared by the screenshot reader and horse details. */
(function(root){
 'use strict';
 const names=['SWBCM','SWBCC','SWBCD','SWBCT','WBCC','WBCD','WBCI','WBCL','WBCK','WBCQ','WBCJ','WBCA','アルクォズS','ドバイGS','ドバイターフ','ドバイSC','ドバイWC','イスパーン賞','キングジョージ','Mロンシャン賞','カドラン賞','オペラ賞','凱旋門賞','QE2世S','チャンピオンS','香港ヴァーズ','香港スプリント','香港マイル','香港カップ','川崎記念','フェブラリーS','高松宮記念','大阪杯','桜花賞','皐月賞','羽田盃','天皇賞(春)','かしわ記念','NHKマイルC','ヴィクトリアM','優駿牝馬','東京優駿','東京ダービー','安田記念','さきたま杯','帝王賞','宝塚記念','スプリンターズS','Jダートクラシック','秋華賞','菊花賞','MCS南部杯','天皇賞(秋)','エリザベス女王杯','マイルCS','ジャパンカップ','チャンピオンズC','有馬記念','東京大賞典'];
 const groups=[['SWBC',0,4],['WBC',4,12],['海外',12,29],['国内',29,names.length]]
  .map(([name,start,end])=>({name,titles:names.slice(start,end)}));
 root.SH4Titles={names,groups};
})(globalThis);
