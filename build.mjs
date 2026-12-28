import {build} from 'esbuild';import fs from 'fs';
const r=await build({entryPoints:['src/main.js'],bundle:true,minify:true,format:'iife',external:['node:*'],write:false,legalComments:'inline'});
const js=r.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/index.html',fs.readFileSync('src/page.html','utf8').replace('/*JS*/',()=>js));
fs.cpSync('assets',  'dist',{recursive:true});
