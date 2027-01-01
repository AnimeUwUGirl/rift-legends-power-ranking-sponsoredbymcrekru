import {readFile, writeFile} from 'node:fs/promises';
import vm from 'node:vm';
const names=['index.html','style.css','app.js','questions.js','online.html','online.js','online.css','profile.html','profile.js','profile.css'];
const assets=Object.fromEntries(await Promise.all(names.map(async n=>['/'+n,await readFile('client/'+n,'utf8')])));
const serverPacks=JSON.parse(vm.runInNewContext(assets['/questions.js']+'\nJSON.stringify(packs)'));
const logic=await readFile('worker/index.js','utf8');
await writeFile('dist/server/index.js','const assets='+JSON.stringify(assets)+';\nconst serverPacks='+JSON.stringify(serverPacks)+';\n'+logic);
