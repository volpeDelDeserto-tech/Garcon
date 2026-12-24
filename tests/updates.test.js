import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {CONFIG} from '../config.js';
import {compareVersions,fetchUpdate,interpretRelease,isAndroidApp,openUpdate,versionParts} from '../updates.js';

const makeRelease=(v='0.7.0',overrides={})=>({
  tag_name:'v'+v,draft:false,prerelease:false,assets:[{name:'Garcon.apk',state:'uploaded',size:15000000,browser_download_url:'https://github.com/volpeDelDeserto-tech/Garcon/releases/download/v'+v+'/Garcon.apk'}],...overrides
});
test('versioni numeriche: 0.10.0 è successiva a 0.9.9, niente downgrade o versioni ambigue',()=>{
  assert.equal(compareVersions('0.10.0','0.9.9'),1);
  assert.equal(compareVersions('1.0.0','1.0.0'),0);
  assert.equal(compareVersions('0.5.0','0.6.0'),-1);
  for(const s of ['0.6','0.06.0','v0.6.0','0.6.0-rc','0.6.0/../apk','9999999999.1.1'])assert.throws(()=>versionParts(s));
});
test('seleziona solo APK caricato in una Release stabile e più nuova',()=>{
  assert.deepEqual(interpretRelease(makeRelease('0.7.0'),'0.6.0'),{kind:'available',version:'0.7.0',url:'https://github.com/volpeDelDeserto-tech/Garcon/releases/download/v0.7.0/Garcon.apk',size:15000000});
  assert.equal(interpretRelease(makeRelease('0.5.0'),'0.6.0').kind,'current');
  assert.equal(interpretRelease(makeRelease('0.6.0'),'0.6.0').kind,'current');
  assert.throws(()=>interpretRelease(makeRelease('0.7.0',{draft:true}),'0.6.0'));
  assert.throws(()=>interpretRelease(makeRelease('0.7.0',{prerelease:true}),'0.6.0'));
  assert.throws(()=>interpretRelease(makeRelease('0.7.0',{assets:[]}),'0.6.0'),/non ancora disponibile/);
});
test('rifiuta asset da origini differenti o URL alterati',()=>{
  for(const url of [
    'https://example.test/Garcon.apk',
    'https://github.com/altro/Garcon/releases/download/v0.7.0/Garcon.apk',
    'https://github.com/volpeDelDeserto-tech/Garcon/releases/download/v0.8.0/Garcon.apk',
    'http://github.com/volpeDelDeserto-tech/Garcon/releases/download/v0.7.0/Garcon.apk',
    'https://github.com/volpeDelDeserto-tech/Garcon/releases/download/v0.7.0/Garcon.apk?redirect=evil'
  ]){
    const rel=makeRelease();rel.assets[0].browser_download_url=url;
    assert.throws(()=>interpretRelease(rel,'0.6.0'),/Origine APK/);
  }
  const rel=makeRelease();rel.assets[0].size=0;assert.throws(()=>interpretRelease(rel,'0.6.0'));
});
test('lettura pubblica di GitHub, senza credenziali',async()=>{
  const output=await fetchUpdate('0.6.0',async(url,options)=>{
    assert.equal(url,'https://api.github.com/repos/volpeDelDeserto-tech/Garcon/releases/latest');
    assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');assert(!options.headers.Authorization);assert(!options.headers.apikey);
    return new Response(JSON.stringify(makeRelease()),{status:200});
  });assert.equal(output.kind,'available');
});
test('assenza release, limite API e rete scollegata non fingono un update',async()=>{
  assert.equal((await fetchUpdate('0.6.0',async()=>new Response('{}',{status:404}))).kind,'no-release');
  await assert.rejects(fetchUpdate('0.6.0',async()=>new Response('{}',{status:403})),/Limite temporaneo/);
  await assert.rejects(fetchUpdate('0.6.0',async()=>{throw new TypeError('network')}),/non raggiungibile/);
});
test('download si apre solo su Android, nel browser di sistema e con URL verificato',async()=>{
  const original=globalThis.Capacitor;let opened=[];
  try{
    globalThis.Capacitor=undefined;assert.equal(isAndroidApp(),false);
    const release=interpretRelease(makeRelease(),'0.6.0');
    await assert.rejects(openUpdate(release),/solo su Android/);
    globalThis.Capacitor={isNativePlatform:()=>true,getPlatform:()=> 'android',Plugins:{GarconUpdates:{openDownload:async opts=>opened.push(opts)}}};
    assert(isAndroidApp());await openUpdate(release);assert.deepEqual(opened,[{url:release.url}]);
    await assert.rejects(openUpdate({...release,url:'https://example.test/file.apk'}),/non valido/);assert.equal(opened.length,1);
  }finally{globalThis.Capacitor=original;}
});
test('versione web, APK e cache coerenti; stesso appId e asset',async()=>{
  const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
  const conf=JSON.parse(await readFile(new URL('../capacitor.config.json',import.meta.url),'utf8'));
  const sw=await readFile(new URL('../sw.js',import.meta.url),'utf8');
  assert.equal(CONFIG.version,pkg.version);assert.equal(conf.appId,'it.garcon.app');assert(sw.includes('garcon-shell-'+pkg.version));assert(sw.includes('updates.js'));
  const wf=await readFile(new URL('../.github/workflows/android-apk.yml',import.meta.url),'utf8');
  assert(wf.includes('dist/Garcon.apk'));assert(wf.includes('--draft=false --latest'));assert(wf.includes('GARCON_ANDROID_KEYSTORE_B64'));assert(wf.includes('admin')===false);
});
