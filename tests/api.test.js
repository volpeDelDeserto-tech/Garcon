import {test} from 'node:test';
import assert from 'node:assert/strict';
const memory=new Map();
globalThis.localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
const {auth,rpc}=await import('../api.js');
const {CONFIG}=await import('../config.js');
function json(d,status=200){return new Response(JSON.stringify(d),{status,headers:{'Content-Type':'application/json'}})}
const user={id:'mock-user',email:'mock@example.test'};
test('auth e RPC usano solo chiave pubblicabile e token utente; rinnovo su 401',async()=>{
  const calls=[];let rejected=false;
  globalThis.fetch=async (url,options)=>{
    calls.push({url,options});
    assert.equal(options.headers.apikey,CONFIG.publishableKey);
    if(url.includes('grant_type=password')){
      assert.deepEqual(JSON.parse(options.body),{email:user.email,password:'mock-password'});
      return json({access_token:'mock-access',refresh_token:'mock-refresh',expires_in:3600,user});
    }
    if(url.includes('grant_type=refresh_token')){
      assert.equal(JSON.parse(options.body).refresh_token,'mock-refresh');
      return json({access_token:'mock-access-new',refresh_token:'mock-refresh-new',expires_in:3600,user});
    }
    if(url.endsWith('/garcon_me')){
      if(!rejected){rejected=true;assert.equal(options.headers.Authorization,'Bearer mock-access');return json({message:'JWT expired'},401);}
      assert.equal(options.headers.Authorization,'Bearer mock-access-new');
      return json({id:'member',display_name:'Prova',is_admin:true});
    }
    throw new Error('Endpoint non atteso');
  };
  await auth.login(user.email,'mock-password');
  assert.equal((await rpc('garcon_me')).display_name,'Prova');
  assert.equal(calls.length,4);
  assert(!JSON.stringify([...memory.values()]).includes('mock-password'));
  auth.clear();assert.equal(auth.session(),null);
});
test('connessione assente restituisce errore di rete, non falsifica successo',async()=>{
  globalThis.fetch=async()=>{throw new TypeError('network')};
  await assert.rejects(auth.login(user.email,'mock-password'),/non raggiungibile/);
  assert.equal(auth.session(),null);
});
test('recupero password: richieste senza token persistito',async()=>{
  let called=0;
  globalThis.fetch=async (url,options)=>{
    called++;
    if(url.includes('/recover?')){
      assert.equal(JSON.parse(options.body).email,'mock@example.test');
      assert(!options.headers.Authorization);
      return json({});
    }
    assert(url.endsWith('/auth/v1/user'));assert.equal(options.method,'PUT');
    assert.equal(options.headers.Authorization,'Bearer mock-recovery');
    assert.equal(JSON.parse(options.body).password,'new-mock-password');
    return json({id:'mock-user'});
  };
  await auth.recover('mock@example.test','https://example.test/garcon/');
  await auth.setRecoveredPassword('new-mock-password','mock-recovery');
  assert.equal(called,2);assert.equal(auth.session(),null);
  assert(!JSON.stringify([...memory.values()]).includes('mock-recovery'));
});
test('registrazione e reinvio e-mail non salvano eventuali token nella memoria locale',async()=>{
  const calls=[];
  globalThis.fetch=async (url,options)=>{
    calls.push({url,options});
    assert.equal(new URL(url).searchParams.get('redirect_to'),CONFIG.webUrl);
    assert(!options.headers.Authorization);
    if(url.includes('/signup?')){
      assert.deepEqual(JSON.parse(options.body),{email:user.email,password:'mock-password',data:{display_name:'Prova'}});
      return json({user,access_token:'never-store-this',refresh_token:'never-store-this'});
    }
    assert(url.includes('/resend?'));
    assert.deepEqual(JSON.parse(options.body),{email:user.email,type:'signup'});return json({});
  };
  await auth.signup(user.email,'mock-password','Prova');await auth.resendConfirmation(user.email);
  assert.equal(calls.length,2);assert.equal(auth.session(),null);
  assert(!JSON.stringify([...memory.values()]).includes('never-store-this'));
});
test('revoca globale sessioni con token temporaneo, non persistito',async()=>{
  globalThis.fetch=async (url,options)=>{
    assert(url.endsWith('/logout?scope=global'));assert.equal(options.headers.Authorization,'Bearer mock-recovery');return json({});
  };
  await auth.endRecovery('mock-recovery');assert.equal(auth.session(),null);
});

test('cambio password: verifica credenziali correnti, usa il token nuovo in memoria e revoca globalmente',async()=>{
  Object.defineProperty(globalThis,'navigator',{value:{onLine:true},configurable:true});
  const calls=[];
  globalThis.fetch=async (url,options)=>{
    calls.push({url,options});
    assert.equal(options.headers.apikey,CONFIG.publishableKey);
    if(url.includes('grant_type=password')){
      assert.deepEqual(JSON.parse(options.body),{email:user.email,password:'current-password'});
      return json({access_token:calls.length===1?'old-access':'temporary-access',refresh_token:calls.length===1?'old-refresh':'temporary-refresh',expires_in:3600,user});
    }
    assert.equal(options.headers.Authorization,'Bearer temporary-access');
    if(url.endsWith('/auth/v1/user')){
      assert.equal(options.method,'PUT');
      assert.deepEqual(JSON.parse(options.body),{password:'new-secret-password',current_password:'current-password'});
      return json(user);
    }
    assert(url.endsWith('/logout?scope=global'));return json({});
  };
  await auth.login(user.email,'current-password');
  assert.deepEqual(await auth.changePassword('current-password','new-secret-password'),{revoked:true});
  assert.equal(calls.length,4);assert.equal(auth.session().access_token,'old-access');
  const local=JSON.stringify([...memory.values()]);
  for(const secret of ['current-password','new-secret-password','temporary-access','temporary-refresh'])assert(!local.includes(secret));
  auth.clear();
});

test('cambio password: credenziali sbagliate non modificano password né sessione; errore PUT revoca solo sessione di verifica',async()=>{
  let mode='login',calls=[];
  globalThis.fetch=async(url,options)=>{
    calls.push({url,options});
    if(url.includes('grant_type=password')){
      if(mode==='wrong')return json({msg:'Invalid login credentials',error_code:'invalid_credentials'},400);
      return json({access_token:mode==='login'?'old-access':'temporary-access',refresh_token:'mock-refresh',expires_in:3600,user});
    }
    if(url.endsWith('/auth/v1/user'))return json({message:'Password troppo debole'},422);
    assert(url.endsWith('/logout?scope=local'));assert.equal(options.headers.Authorization,'Bearer temporary-access');return json({});
  };
  await auth.login(user.email,'current-password');mode='wrong';calls=[];
  await assert.rejects(auth.changePassword('wrong-password','new-secret-password'),/password attuale non è corretta/);
  assert.equal(calls.length,1);assert.equal(auth.session().access_token,'old-access');
  mode='update-error';calls=[];
  await assert.rejects(auth.changePassword('current-password','new-secret-password'),/Password troppo debole/);
  assert.equal(calls.length,3);assert.equal(auth.session().access_token,'old-access');
  auth.clear();
});

test('cambio password: account non corrispondente non viene modificato; offline logout cancella il token locale',async()=>{
  let mode='login',calls=[];
  globalThis.fetch=async(url,options)=>{
    calls.push({url,options});
    if(url.includes('grant_type=password'))return json({access_token:mode==='login'?'old-access':'other-access',refresh_token:'mock-refresh',expires_in:3600,user:mode==='login'?user:{id:'other-user',email:'other@example.test'}});
    assert(url.endsWith('/logout?scope=local'));assert.equal(options.headers.Authorization,'Bearer other-access');return json({});
  };
  await auth.login(user.email,'current-password');mode='other';calls=[];
  await assert.rejects(auth.changePassword('current-password','new-secret-password'),/Sessione modificata/);
  assert.equal(calls.length,2);assert.equal(auth.session().user.id,user.id);
  navigator.onLine=false;calls=[];
  await assert.rejects(auth.changePassword('current-password','new-secret-password'),/Internet/);
  await auth.logout();assert.equal(auth.session(),null);assert.equal(calls.length,0);
  navigator.onLine=true;
});

test('cambio riuscito con revoca globale non confermata: risposta distinta dal fallimento del cambio',async()=>{
  let loginCount=0;
  globalThis.fetch=async (url,options)=>{
    if(url.includes('grant_type=password'))return json({access_token:'access-'+(++loginCount),refresh_token:'mock-refresh',expires_in:3600,user});
    if(url.endsWith('/auth/v1/user'))return json(user);
    assert(url.endsWith('/logout?scope=global'));return json({message:'Sessione scaduta'},401);
  };
  await auth.login(user.email,'current-password');
  assert.deepEqual(await auth.changePassword('current-password','new-secret-password'),{revoked:false});
  auth.clear();
});
