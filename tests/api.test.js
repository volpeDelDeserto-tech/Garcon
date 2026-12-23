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
