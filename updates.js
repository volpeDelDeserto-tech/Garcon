// Controllo aggiornamenti esclusivamente per l'APK Android ufficiale.
// Nessun token GitHub, dato utente o richiesta Supabase è coinvolto.
const OWNER='volpeDelDeserto-tech',REPO='Garcon';
const API='https://api.github.com/repos/'+OWNER+'/'+REPO+'/releases/latest';
const VERSION=/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
const APK='Garcon.apk';
export const isAndroidApp=()=>globalThis.Capacitor?.isNativePlatform?.()===true&&globalThis.Capacitor?.getPlatform?.()==='android';
export function versionParts(version){
  if(typeof version!=='string'||!VERSION.test(version))throw new Error('Numero di versione non valido');
  return version.split('.').map(Number);
}
export function compareVersions(a,b){
  const aa=versionParts(a),bb=versionParts(b);
  for(let i=0;i<3;i++)if(aa[i]!==bb[i])return aa[i]>bb[i]?1:-1;
  return 0;
}
function downloadUrl(version){
  versionParts(version);
  return 'https://github.com/'+OWNER+'/'+REPO+'/releases/download/v'+version+'/'+APK;
}
export function interpretRelease(data,installed){
  versionParts(installed);
  if(!data||data.draft!==false||data.prerelease!==false||typeof data.tag_name!=='string'||!data.tag_name.startsWith('v'))throw new Error('Release Android non valida.');
  const version=data.tag_name.slice(1);
  if(compareVersions(version,installed)<=0)return {kind:'current',version:installed};
  const assets=Array.isArray(data.assets)?data.assets.filter(a=>a?.name===APK):[];
  if(assets.length!==1||assets[0].state!=='uploaded'||!Number.isSafeInteger(assets[0].size)||assets[0].size<=0)throw new Error('APK della nuova versione non ancora disponibile.');
  const expected=downloadUrl(version);
  // Confronto con il percorso esatto, consentendo solo la diversa
  // capitalizzazione del nome repository e proprietario.
  const actual=assets[0].browser_download_url;
  if(typeof actual!=='string'||actual.toLowerCase()!==expected.toLowerCase())throw new Error('Origine APK non riconosciuta.');
  return {kind:'available',version,url:expected,size:assets[0].size};
}
export async function fetchUpdate(installed,fetcher=globalThis.fetch){
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),9000);
  try{
    const response=await fetcher(API,{method:'GET',headers:{Accept:'application/vnd.github+json'},credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal});
    if(response.status===404)return {kind:'no-release'};
    if(response.status===403||response.status===429)throw new Error('Limite temporaneo di GitHub. Riprova più tardi.');
    if(!response.ok)throw new Error('Controllo aggiornamenti non disponibile.');
    return interpretRelease(await response.json(),installed);
  }catch(error){
    if(error.name==='AbortError'||error instanceof TypeError)throw new Error('GitHub non raggiungibile. Riprova quando sei online.');
    throw error;
  }finally{clearTimeout(timeout);}
}
export async function openUpdate(release){
  if(!isAndroidApp())throw new Error('Gli aggiornamenti APK sono disponibili solo su Android.');
  if(release?.kind!=='available'||release.url!==downloadUrl(release.version))throw new Error('Indirizzo aggiornamento non valido.');
  const plugin=globalThis.Capacitor?.Plugins?.GarconUpdates;
  if(!plugin)throw new Error('Apertura download non disponibile.');
  // Il browser Android gestisce lo scaricamento. Android verifica la firma
  // dell'APK e chiede conferma per installarlo; nessuna installazione silenziosa.
  await plugin.openDownload({url:release.url});
}
