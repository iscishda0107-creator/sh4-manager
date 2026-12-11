/* The release workflow replaces this metadata when publishing an approved tag. */
(function(root){
 'use strict';
 const metadata={"channel":"development","version":"1.2.0-dev.3","label":"開発版"};
 const publicOrigin='https://iscishda0107-creator.github.io';
 const publicPath=metadata.channel==='production'?'/sh4-manager/':'/sh4-manager-dev/';
 const allowed=root.location?.origin!==publicOrigin||root.location.pathname?.startsWith(publicPath)===true;
 root.SH4Release=Object.freeze({...metadata,allowed});
})(globalThis);
