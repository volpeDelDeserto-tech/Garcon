import {CONFIG} from './config.js';
const SESSION_KEY='garcon.session.v1:'+CONFIG.url;
export class ApiError extends Error {
  constructor(message,status=0,code=''){super(message);this.name='ApiError';this.status=status;this.code=code;}
}
function load(){try{return JSON.parse(localStorage.getItem(SESSION_KEY)||'null')}catch{return null}}
let session=load(), refreshing=null, generation=0;
function save(value){session=value;if(value)localStorage.setItem(SESSION_KEY,JSON.stringify(value));else localStorage.removeItem(SESSION_KEY);}
function normalize(data){
  if(!data?.access_token||!data?.refresh_token||!data?.user?.id)throw new ApiError('Risposta di autenticazione non valida');
  return {access_token:data.access_token,refresh_token:data.refresh_token,user:{id:data.user.id,email:data.user.email},expires_at:data.expires_at||Math.floor(Date.now()/1000)+(data.expires_in||3600)};
}
async function request(path,{method='POST',body,token}={}){
  const headers={'apikey':CONFIG.publishableKey,'Accept':'application/json','Content-Type':'application/json'};
  if(token)headers.Authorization='Bearer '+token;
  let response;
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),14000);
  try{
    response=await fetch(CONFIG.url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:controller.signal,cache:'no-store'});
    const raw=await response.text();let data=null;
    try{data=raw?JSON.parse(raw):null}catch{if(response.ok)throw new ApiError('Risposta non valida',response.status);}
    if(!response.ok)throw new ApiError(data?.message||data?.msg||data?.error_description||('Errore HTTP '+response.status),response.status,data?.error_code||data?.code||'');
    return data;
  }catch(e){if(e instanceof ApiError)throw e;throw new ApiError('Supabase non raggiungibile. Verifica la connessione.',0)}
  finally{clearTimeout(timeout)}
}
export const auth={
  session:()=>session,
  async login(email,password){
    const g=++generation;
    const data=await request('/auth/v1/token?grant_type=password',{body:{email,password}});
    if(g!==generation)throw new ApiError('Accesso annullato');
    save(normalize(data));return session;
  },
  async signup(email,password,displayName){
    // Non assumere che la risposta identifichi un nuovo account: Supabase può
    // restituire una risposta offuscata quando l'e-mail è già in uso.
    await request('/auth/v1/signup?redirect_to='+encodeURIComponent(CONFIG.webUrl),{body:{email,password,data:{display_name:displayName}}});
  },
  async resendConfirmation(email){
    await request('/auth/v1/resend?redirect_to='+encodeURIComponent(CONFIG.webUrl),{body:{email,type:'signup'}});
  },
  async token(force=false){
    if(!session)throw new ApiError('Accesso richiesto',401);
    if(!force&&session.expires_at>Date.now()/1000+60)return session.access_token;
    if(refreshing)return refreshing;
    const g=generation;
    const run=async()=>{
      // Se un'altra scheda ha già aggiornato la sessione, riusa la nuova.
      const current=load();
      if(current?.user?.id===session?.user?.id&&current.access_token!==session.access_token){
        session=current;if(session.expires_at>Date.now()/1000+60)return session.access_token;
      }
      const token=session.refresh_token;
      const next=await request('/auth/v1/token?grant_type=refresh_token',{body:{refresh_token:token}});
      if(g!==generation)throw new ApiError('Sessione modificata',401);
      save(normalize(next));return session.access_token;
    };
    refreshing=(globalThis.navigator?.locks?.request?navigator.locks.request(SESSION_KEY,run):run()).finally(()=>refreshing=null);
    return refreshing;
  },
  async recover(email,redirectTo){
    return request('/auth/v1/recover?redirect_to='+encodeURIComponent(redirectTo),{body:{email}});
  },
  async changePassword(currentPassword,newPassword){
    const original=session,g=generation;
    if(!original?.user?.email)throw new ApiError('Accesso richiesto',401);
    if(!navigator.onLine)throw new ApiError('Per cambiare password serve Internet.');
    // Nuova autenticazione per verificare davvero la password corrente.
    // La sessione di verifica resta in memoria: non sostituisce quella locale.
    let verified;
    try{
      verified=normalize(await request('/auth/v1/token?grant_type=password',{body:{email:original.user.email,password:currentPassword}}));
    }catch(error){
      if(error.code==='invalid_credentials'||/invalid login credentials/i.test(error.message))throw new ApiError('La password attuale non è corretta.',error.status,error.code);
      throw error;
    }
    try{
      if(g!==generation||session?.user.id!==original.user.id||verified.user.id!==original.user.id)throw new ApiError('Sessione modificata',401);
      await request('/auth/v1/user',{method:'PUT',body:{password:newPassword,current_password:currentPassword},token:verified.access_token});
    }catch(error){
      // Se il cambio fallisce, chiudi soltanto la sessione di verifica.
      try{await request('/auth/v1/logout?scope=local',{token:verified.access_token});}catch{}
      throw error;
    }
    // Dopo il cambio chiedi la revoca globale, senza conservare token temporanei.
    let revoked=false;
    try{await request('/auth/v1/logout?scope=global',{token:verified.access_token});revoked=true;}catch{}
    return {revoked};
  },
  async setRecoveredPassword(password,token){
    return request('/auth/v1/user',{method:'PUT',body:{password},token});
  },
  async endRecovery(token){
    // Revoca le sessioni refresh dopo il cambio password; il token temporaneo
    // resta soltanto in memoria e non viene scritto nel database locale.
    await request('/auth/v1/logout?scope=global',{token});
  },
  clear(){generation++;save(null);},
  async logout(){
    const token=session?.access_token;this.clear();
    if(token&&navigator.onLine){try{await request('/auth/v1/logout?scope=local',{token});}catch{/* uscita locale anche senza rete */}}
  }
};
export async function rpc(name,body={}){
  const path='/rest/v1/rpc/'+name;
  let token=await auth.token();
  try{return await request(path,{body,token})}
  catch(e){if(e.status!==401)throw e;token=await auth.token(true);return request(path,{body,token})}
}
