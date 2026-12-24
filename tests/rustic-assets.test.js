import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
test('tutti gli asset grafici sono locali, inclusi nella cache PWA e nel bundle APK',async()=>{
  const sw=await readFile(new URL('sw.js',root),'utf8'),css=await readFile(new URL('styles.css',root),'utf8');
  const prepare=await readFile(new URL('scripts/prepare-android.mjs',root),'utf8');
  const assets=['assets/rustic-wall.webp','assets/fonts/playfair-regular.ttf','assets/fonts/playfair-italic.ttf','assets/fonts/playfair-bold.ttf',...['fork','utensils','book','chart','notes','gear'].map(n=>'assets/ui/'+n+'.png')];
  for(const name of assets){assert((await stat(new URL(name,root))).size>0,name);assert(sw.includes("'./"+name+"'"),name+' non in cache');}
  assert(prepare.includes("'assets'"));
  assert(css.includes('@font-face'));assert(css.includes('./assets/rustic-wall.webp'));
  assert(!/url\(["']?https?:/i.test(css),'risorsa grafica esterna');
  assert((await stat(new URL('assets/fonts/OFL-Playfair-Display.txt',root))).size>1000);
  assert((await stat(new URL('assets/rustic-wall.webp',root))).size<500000);
});
test('grafica separata dai comandi e layout adattivo senza bloccare zoom o schermi piccoli',async()=>{
  const html=await readFile(new URL('index.html',root),'utf8'),css=await readFile(new URL('styles.css',root),'utf8');
  assert(!html.includes('user-scalable=no'));assert(!html.includes('maximum-scale=1'));
  assert(css.includes('.home-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))'));
  assert(css.includes('@media(max-height:700px)'));assert(css.includes('safe-area-inset-bottom'));
});
