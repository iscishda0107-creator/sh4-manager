/* The release workflow replaces this metadata when publishing an approved tag. */
(function(root){
 'use strict';
 const channel='development';
 const productionOrigin='https://iscishda0107-creator.github.io';
 root.SH4Release=Object.freeze({
  channel,version:'1.0.0-dev.1',label:'開発版',
  allowed:channel!=='development'||root.location?.origin!==productionOrigin,
 });
})(globalThis);
