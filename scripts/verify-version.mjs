import {readFile} from 'node:fs/promises';
import {CONFIG} from '../config.js';
import {versionParts} from '../updates.js';
const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
const sw=await readFile(new URL('../sw.js',import.meta.url),'utf8');
versionParts(pkg.version);
if(pkg.version!==CONFIG.version||!sw.includes("garcon-shell-"+pkg.version+"'"))throw new Error('Versioni incoerenti: aggiornare package.json, config.js, sw.js.');
console.log(pkg.version);
