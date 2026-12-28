import {build} from 'esbuild';import fs from 'fs';
const r=await build({entryPoints:['src/main.js'],bundle:true,minify:true,format:'iife',external:['node:*'],write:false,legalComments:'inline'});
const js=r.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
fs.mkdirSync('dist',{recursive:true});
const page=fs.readFileSync('src/page.html','utf8');
if(!page.includes('/*JS*/'))throw new Error('src/page.html mein /*JS*/ placeholder nahi mila — build rok diya');
fs.writeFileSync('dist/index.html',page.replace('/*JS*/',()=>js));
if(fs.existsSync('assets'))fs.cpSync('assets','dist',{recursive:true});
