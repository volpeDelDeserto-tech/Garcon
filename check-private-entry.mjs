// Prima della compilazione, evita di inserire nell'APK la pagina della guida pubblica.
import {readFile} from 'node:fs/promises';
const html=await readFile(new URL('./index.html',import.meta.url),'utf8');
if(!/\bid\s*=\s*["']app["']/i.test(html) ||
   !/<script\b[^>]*\bsrc\s*=\s*["']\.\/app\.js(?:\?[^"']*)?["']/i.test(html) ||
   /\bid\s*=\s*["']guide["']/i.test(html)) {
  throw new Error('INDEX ERRATO: il file index.html nella radice di GitHub deve essere quello dell’app privata, non guida/index.html. Ripristina il file e ricompila.');
}
console.log('Pagina iniziale dell’app privata: OK');
