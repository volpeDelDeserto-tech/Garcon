import {auth,rpc,ApiError} from './api.js';
import * as db from './store.js';
import {CONFIG} from './config.js';
import {isAndroidApp,fetchUpdate,openUpdate} from './updates.js';
import {makeBackup,publishedWorkbook,saveFile} from './export.js';
import {filterArchive,additionalStats} from './stats.js';
import {DEFAULT_CRITERIA,core,parseScore,money,euro,fmt,mean,safeSnapshot,historicalScore,criterionMean,annualScore,localDate} from './domain.js';

const root=document.querySelector('#app');
const blank=()=>({catalog:{members:[],seasons:[],season_members:[],restaurants:[]},dinners:[]});
const S={page:'home',id:null,year:null,me:null,data:blank(),drafts:{},pending:{},notes:[],syncing:false,last:null,error:'',ready:false,memberList:[],registrationList:[],accessStatus:'unknown',authMessage:'',registrationEmail:'',recoveryToken:null,loginMode:'login',archiveFilter:{},update:{kind:'unknown'},checkingUpdate:false};
const esc=v=>String(v??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const e=esc;
const key=kind=>'user:'+auth.session()?.user.id+':'+kind;
const date=v=>v?new Date(v+'T12:00:00').toLocaleDateString('it-IT',{day:'numeric',month:'long',year:'numeric'}):'—';
const stateLabel=d=>d.published_at?'Conclusa':d.state==='in_attesa'?'In attesa':'Da valutare';
const season=y=>S.data.catalog.seasons.find(x=>x.year===Number(y));
const dinner=id=>S.data.dinners.find(d=>d.id===id);
const memberName=id=>S.data.catalog.members.find(m=>m.id===id)?.display_name||'—';
const latestSeason=()=>S.data.catalog.seasons.find(s=>s.year===new Date().getFullYear())||S.data.catalog.seasons[0];
const notice=(msg,style='')=>msg?'<div class="callout '+style+'" role="status">'+e(msg)+'</div>':'';
const field=(label,inside)=>'<label class="field">'+e(label)+inside+'</label>';
const option=(v,label,selected=false)=>'<option value="'+e(v)+'"'+(selected?' selected':'')+'>'+e(label)+'</option>';
const btn=(label,action,cls='primary',more='')=>'<button type="button" class="'+cls+'" data-action="'+action+'" '+more+'>'+e(label)+'</button>';
const empty=(title,body)=>'<div class="empty"><h2>'+e(title)+'</h2><p>'+e(body)+'</p></div>';
const statusText=()=>S.syncing?'Sincronizzazione…':!navigator.onLine?'Offline':S.error?'Da sincronizzare':Object.keys(S.pending).length?'Voti in attesa':S.last?'Sincronizzato':'Non sincronizzato';
const statusGood=()=>!S.syncing&&navigator.onLine&&!S.error&&S.last&&Object.keys(S.pending).length===0;
const footer=()=>'<footer class="footer"><span>'+e(S.me?.display_name)+(S.me?.is_admin?' · Admin':'')+'</span><span class="status"><i class="dot '+(statusGood()?'good':'')+'"></i><span id="sync-status">'+e(statusText())+'</span></span><button class="sync-btn" data-action="sync" '+(S.syncing?'disabled':'')+'>Aggiorna</button></footer>';
const title=(t,sub='')=>'<div class="pagehead"><button class="back" data-action="nav" data-page="home">‹ &nbsp; Home</button><h1>'+e(t)+'</h1>'+(sub?'<p class="muted">'+e(sub)+'</p>':'')+'</div>';
function nav(page,id=null,year=null){S.page=page;S.id=id;S.year=year;render();window.scrollTo(0,0);}
function remember(){return Promise.all([db.put(key('profile'),S.me),db.put(key('snapshot'),{data:S.data,last:S.last})]);}
function saveDrafts(){return db.put(key('drafts'),S.drafts);}
function savePending(){return db.put(key('pending'),S.pending);}
function replaceDinner(d){const index=S.data.dinners.findIndex(x=>x.id===d.id);if(!d.published_at)d.published_ballots=[];if(index<0)S.data.dinners.unshift(d);else S.data.dinners[index]=d;}
function safeRender(){if(!S.me||!['archive','vote','create','year','note-edit','admin-vote','edit-dinner','members'].includes(S.page))render();else{const el=document.querySelector('#sync-status');if(el)el.textContent=statusText();if(S.page==='archive'){const box=document.querySelector('#archive-results');if(box)box.innerHTML=archiveRows();}}}
async function clearPrivateView(){
  S.me=null;S.data=blank();S.last=null;S.drafts={};S.pending={};S.notes=[];S.memberList=[];S.registrationList=[];
  if(auth.session()){
    try{await Promise.all([db.del(key('snapshot')),db.del(key('profile'))]);}
    catch{auth.clear();S.accessStatus='unknown';S.error='Archivio locale non disponibile. Accedi nuovamente.';}
  }
}
async function loadAdminUsers(){
  const [members,registrations]=await Promise.all([rpc('garcon_admin_member_list'),rpc('garcon_admin_registration_list')]);
  S.memberList=members;S.registrationList=registrations;
}
async function loadLocal(){
  const [profile,cache,drafts,pending,notes]=await Promise.all(['profile','snapshot','drafts','pending','notes'].map(x=>db.get(key(x))));
  S.me=profile||null;S.data=cache?.data?safeSnapshot(cache.data):blank();S.last=cache?.last||null;S.drafts=drafts||{};S.pending=pending||{};S.notes=Array.isArray(notes)?notes:[];
}
let syncTask=null;
async function sync({manual=false}={}){
  if(syncTask)return syncTask;
  if(!auth.session()||S.recoveryToken)return;
  if(!navigator.onLine){S.error='Connessione assente';safeRender();return;}
  S.syncing=true;S.error='';safeRender();
  const account=auth.session().user.id;
  syncTask=(async()=>{
    try{
      const access=await rpc('garcon_access_status');
      if(auth.session()?.user.id!==account)return;
      S.accessStatus=access.status;
      if(access.status!=='approved'||!access.profile?.id){
        await clearPrivateView();
        S.page='home';return;
      }
      if(!S.me)await loadLocal();
      if(auth.session()?.user.id!==account)return;
      S.me=access.profile;
      S.loginMode='login';
      // Trasmette soltanto schede esplicitamente confermate con Condividi.
      for(const [id,p] of Object.entries(S.pending)){
        if(p.error&&!manual)continue;
        try{
          const d=await rpc('garcon_submit_ballot',{p_dinner_id:id,p_scores:p.scores,p_expected_revision:p.revision});
          if(auth.session()?.user.id!==account)return;
          replaceDinner(d);delete S.pending[id];delete S.drafts[id];
          await Promise.all([savePending(),saveDrafts()]);
        }catch(error){
          if(auth.session()?.user.id!==account)return;
          if(error.status===401)throw error;
          if(error.status>=400&&error.status<500){p.error=error.message;await savePending();continue;}
          throw error;
        }
      }
      const data=safeSnapshot(await rpc('garcon_snapshot'));
      if(auth.session()?.user.id!==account)return;
      S.data=data;S.last=new Date().toISOString();await remember();
      // Scarta le bozze non inviate relative a cene già concluse.
      let changed=false;
      for(const d of data.dinners)if(d.published_at&&S.drafts[d.id]&&!S.pending[d.id]){delete S.drafts[d.id];changed=true;}
      if(changed)await saveDrafts();
    }catch(error){
      if(auth.session()?.user.id!==account)return;
      if(error.status===401||error.status===403||/invalid refresh token|refresh token not found/i.test(error.message)){
        await clearPrivateView();auth.clear();S.accessStatus='unknown';S.loginMode='login';S.error='Sessione non valida. Accedi nuovamente.';
      }else S.error=error.message||'Sincronizzazione non riuscita.';
    }finally{S.syncing=false;syncTask=null;safeRender();}
  })();
  return syncTask;
}
// Il controllo aggiornamenti non blocca accesso, inserimento voti o offline.
let updateTask=null,lastUpdateCheck=0;
function updateContent(placement){
  const u=S.update,settings=placement==='settings';
  if(!settings){
    if(u.kind!=='available')return '';
    return '<section class="card update-card"><div class="row"><strong>Nuova versione '+e(u.version)+'</strong><span class="chip">Aggiornamento</span></div><p class="hint">Garçon '+e(CONFIG.version)+' installato</p>'+btn('Scarica aggiornamento','download-update','primary')+'</section>';
  }
  const msg=u.kind==='available'?'Disponibile la versione '+u.version+'.':u.kind==='current'?'Hai già l’ultima versione.':u.kind==='no-release'?'Nessuna Release Android pubblicata.':u.kind==='error'?u.message:'';
  return '<section class="card update-card"><h3>Aggiornamenti Android</h3><p class="hint">Versione installata: '+e(CONFIG.version)+'</p>'+(S.checkingUpdate?notice('Ricerca aggiornamenti…'):msg?notice(msg,u.kind==='error'?'error':''):'')+(u.kind==='available'?btn('Scarica aggiornamento','download-update','primary'):'')+btn('Controlla aggiornamenti','check-update','secondary',S.checkingUpdate?'disabled':'')+'</section>';
}
function updatePanel(placement){
  return isAndroidApp()?'<div data-update-panel="'+placement+'">'+updateContent(placement)+'</div>':'';
}
function refreshUpdatePanels(){
  document.querySelectorAll?.('[data-update-panel]').forEach(node=>{node.innerHTML=updateContent(node.dataset.updatePanel);});
}
async function checkUpdates(manual=false){
  if(!isAndroidApp())return;
  if(updateTask)return updateTask;
  if(!navigator.onLine){
    if(manual){S.update={kind:'error',message:'Connessione assente. Riprova online.'};refreshUpdatePanels();}
    return;
  }
  if(!manual&&Date.now()-lastUpdateCheck<30*60*1000)return;
  lastUpdateCheck=Date.now();S.checkingUpdate=true;refreshUpdatePanels();
  updateTask=(async()=>{
    try{S.update=await fetchUpdate(CONFIG.version);}
    catch(error){S.update={kind:'error',message:error.message||'Controllo aggiornamenti non riuscito.'};}
    finally{S.checkingUpdate=false;updateTask=null;refreshUpdatePanels();}
  })();
  return updateTask;
}
function loginHtml(){
  const intro='<main class="login rustic-login">'+rusticBrand();
  const emailField=(value='')=>field('E-mail','<input name="email" type="email" required maxlength="254" autocomplete="username" value="'+e(value)+'">');
  const passwordFields=()=>field('Password','<input name="password" type="password" minlength="8" required autocomplete="new-password">')+field('Conferma password','<input name="confirm" type="password" minlength="8" required autocomplete="new-password">');
  const version=updatePanel('login')+'<div class="small muted">Versione '+CONFIG.version+'</div></main>';
  if(S.recoveryToken)return intro+'<section class="card"><h2>Nuova password</h2><form id="reset-form" class="stack">'+passwordFields()+'<div id="form-msg"></div><button class="primary" type="submit">Salva nuova password</button>'+btn('Annulla','login-mode','secondary')+'</form></section>'+version;
  if(S.loginMode==='recover')return intro+'<section class="card"><h2>Password dimenticata?</h2><form id="recover-form" class="stack">'+emailField(S.registrationEmail)+'<p class="hint">Ti invieremo un link per impostare una nuova password. Aprilo dal browser.</p><div id="form-msg"></div><button class="primary" type="submit">Invia link di recupero</button>'+btn('Torna al login','login-mode','secondary')+'</form></section>'+version;
  if(S.loginMode==='register')return intro+'<section class="card"><h2>Crea account</h2><form id="register-form" class="stack">'+field('Nome o soprannome','<input name="name" required maxlength="100" autocomplete="name">')+emailField()+passwordFields()+'<p class="hint">Dopo la conferma dell’e-mail, l’amministratore dovrà approvare il tuo account.</p><div id="form-msg"></div><button class="primary" type="submit">Registrati</button>'+btn('Torna al login','login-mode','secondary')+'</form></section>'+version;
  if(S.loginMode==='confirm-email')return intro+'<section class="card"><h2>Controlla la tua e-mail</h2><p>Se l’indirizzo è utilizzabile, riceverai un link per confermarlo. Dopo la conferma, accedi e attendi l’approvazione.</p><form id="resend-form" class="stack">'+emailField(S.registrationEmail)+'<div id="form-msg"></div><button class="secondary" type="submit">Reinvia conferma</button>'+btn('Vai al login','login-mode')+'</form></section>'+version;
  if(auth.session()){
    const messages={pending:['In attesa di approvazione','La tua richiesta è stata ricevuta. L’amministratore deve associarti al gruppo.'],rejected:['Richiesta non approvata','Contatta l’amministratore del gruppo.'],disabled:['Account disabilitato','Contatta l’amministratore del gruppo.'],unverified:['Conferma e-mail richiesta','Conferma l’indirizzo e-mail prima di accedere.'],unknown:['Verifica account','Per verificare il tuo account serve la connessione.']};
    const msg=messages[S.accessStatus]||messages.unknown;
    return intro+'<section class="card"><h2>'+msg[0]+'</h2><p>'+msg[1]+'</p><p class="small muted">'+e(auth.session()?.user.email)+'</p>'+notice(S.error,'error')+btn(S.syncing?'Verifica in corso…':'Controlla approvazione','sync','primary',S.syncing?'disabled':'')+btn('Esci','logout','secondary')+'</section>'+version;
  }
  return intro+'<section class="card"><h2>Accedi</h2><form id="login-form" class="stack">'+emailField(S.registrationEmail)+field('Password','<input name="password" type="password" required autocomplete="current-password">')+'<div id="form-msg">'+notice(S.error,'error')+notice(S.authMessage,'ok')+'</div><button class="primary" type="submit">Entra</button>'+btn('Password dimenticata?','recover-mode','text-button')+btn('Crea account','register-mode','secondary')+btn('Reinvia conferma e-mail','confirm-mode','text-button')+'</form></section><p class="small muted">Accesso riservato ai partecipanti autorizzati. Per il primo accesso serve Internet.</p>'+version;
}
// The brand artwork is a local backdrop; every label and control is HTML.
const uiIcon=(name,cls='')=>'<img class="ui-icon '+cls+'" src="./assets/ui/'+name+'.png" alt="" aria-hidden="true" draggable="false">';
function rusticBrand(){
  return '<header class="rustic-brand"><div class="brand-ornament" aria-hidden="true">'+uiIcon('fork')+'</div><div class="wordmark">Garçon</div><div class="brand-tagline">Le nostre cene</div></header>';
}
function homeHtml(){
  const open=S.data.dinners.filter(d=>!d.published_at);
  const own=open.filter(d=>d.attendees?.some(a=>a.member_id===S.me.id));
  const pending=own.filter(d=>!d.my_ballot&&!S.pending[d.id]).length;
  const detail=pending?pending+' '+(pending===1?'cena da valutare':'cene da valutare'):open.length?open.length+' '+(open.length===1?'cena in corso':'cene in corso'):'';
  const tiles=[['archive','book','Archivio ristoranti','Archivio<br>ristoranti'],['stats','chart','Statistiche','Statistiche'],['notes','notes','Note personali','Note<br>personali'],['settings','gear','Impostazioni','Impostazioni']];
  return rusticBrand()+'<section class="home-content"><h1 class="home-greeting">Ciao, '+e(S.me.display_name)+'.</h1>'+updatePanel('home')+
    '<button class="home-main-action" data-action="nav" data-page="after">'+uiIcon('utensils')+'<span class="home-action-copy"><strong>Valuta ristorante</strong>'+(detail?'<span class="home-detail">'+e(detail)+'</span>':'')+'</span><span class="home-chevron" aria-hidden="true">›</span></button>'+
    '<nav class="home-grid" aria-label="Menu principale">'+tiles.map(([page,icon,label,display])=>'<button class="home-tile" data-action="nav" data-page="'+page+'" aria-label="'+label+'">'+uiIcon(icon)+'<span class="home-tile-label">'+display+'</span></button>').join('')+'</nav>'+
    (S.error?notice(S.error,'error'):'')+'</section><footer class="home-footer" aria-label="Sincronizzazione"><span class="status" role="status"><i class="dot '+(statusGood()?'good':'')+'"></i><span id="sync-status">'+e(statusText())+'</span></span><span class="footer-divider" aria-hidden="true"></span><button class="home-sync" data-action="sync" '+(S.syncing?'disabled':'')+'>Aggiorna</button></footer>';
}
function dinnerCard(d){
  const count=(d.attendees||[]).filter(a=>a.received).length;
  return '<button class="card-button" data-action="dinner" data-id="'+e(d.id)+'"><div class="row"><h3>'+e(d.restaurant_name)+'</h3><span class="chip">'+e(stateLabel(d))+'</span></div><p class="small muted">'+e(date(d.dinner_date))+(d.theme?' · '+e(d.theme):'')+'</p><div class="row"><span class="small muted">'+(d.published_at?e(euro(d.cost_per_person)):e(count+'/'+(d.attendees||[]).length+' valutazioni'))+'</span><span class="arrow muted">›</span></div></button>';
}
function afterHtml(){
  const open=S.data.dinners.filter(d=>!d.published_at);
  const ss=S.data.catalog.seasons;
  return title('Valuta ristorante')+'<div class="stack">'+(ss.length?btn('＋  Nuova cena','create-select'):notice(S.me.is_admin?'Configura prima un anno nelle impostazioni.':'L’amministratore deve ancora configurare l’anno.'))+(open.length?open.map(dinnerCard).join(''):empty('Nessuna cena in corso','Le nuove cene compariranno qui dopo la creazione.'))+'</div>';
}
function createSelectHtml(){
  return title('Nuova cena','Seleziona l’anno della valutazione.')+'<div class="stack">'+S.data.catalog.seasons.map(s=>'<button class="card-button" data-action="create" data-year="'+s.year+'"><div class="row"><h2>'+s.year+'</h2><span class="arrow">›</span></div></button>').join('')+'</div>';
}
function createHtml(){
  const y=season(S.year);if(!y)return empty('Anno non configurato','Torna alle impostazioni.');
  const ids=S.data.catalog.season_members.filter(x=>x.year===y.year).map(x=>x.member_id);
  const members=S.data.catalog.members.filter(x=>ids.includes(x.id));
  if(!ids.includes(S.me.id))return title('Nuova cena')+notice('Non sei iscritto a questo anno.','error');
  const current=localDate();let dt=y.year===Number(current.slice(0,4))?current:y.year+'-01-01';
  return title('Nuova cena',y.year+' · inserimento dell’organizzatore')+
  '<form id="create-form" class="spaced"><section class="card">'+field('Ristorante già in archivio','<select name="restaurant">'+option('','Nuovo ristorante')+S.data.catalog.restaurants.map(r=>option(r.id,r.name+(r.location?' · '+r.location:''))).join('')+'</select>')+field('Nome del nuovo ristorante','<input name="restaurant_name" maxlength="250" placeholder="Nome del locale">')+field('Località (facoltativa)','<input name="location" maxlength="150">')+field('Data','<input type="date" name="date" required min="'+y.year+'-01-01" max="'+(y.year===Number(current.slice(0,4))?current:y.year+'-12-31')+'" value="'+dt+'">')+field('Tema',y.themes?.length?'<select name="theme" required>'+option('','Scegli tema')+y.themes.map(t=>option(t,t)).join('')+'</select>':'<input name="theme" placeholder="Tema della cena">')+field('Chi ha scelto','<input value="'+e(S.me.display_name)+'" readonly>')+field('Chi guida','<select name="driver">'+option('','Non indicato')+members.map(m=>option(m.id,m.display_name)).join('')+'</select>')+'</section><section class="card"><fieldset><legend>Presenti alla cena</legend>'+members.map(m=>'<label class="check"><input type="checkbox" name="attendee" value="'+e(m.id)+'" checked '+(m.id===S.me.id?'disabled':'')+'>'+e(m.display_name)+'</label>').join('')+'</fieldset></section><section class="card"><h3>Costo della cena</h3>'+field('Inserisci','<select name="cost_mode">'+option('person','Costo a testa')+option('total','Conto totale')+'</select>')+field('Importo (€)','<input name="cost" inputmode="decimal" placeholder="Facoltativo">')+field('Diviso per','<input type="number" name="split" min="1" step="1" required value="'+y.default_split+'">')+'</section><div id="form-msg"></div><button class="primary" type="submit">Crea cena</button></form>';
}
function attendance(d){
  const voters=d.attendees||[],count=voters.filter(a=>a.received).length;
  return '<section class="card"><div class="row"><h3>Valutazioni ricevute</h3><span class="chip">'+count+' / '+voters.length+'</span></div><div class="progress"><progress aria-label="Valutazioni ricevute" value="'+count+'" max="'+Math.max(1,voters.length)+'"></progress></div>'+voters.map(v=>'<div class="statusline"><span class="avatar">'+e(v.display_name?.[0]||'?')+'</span><span>'+e(v.display_name)+'</span><span class="end '+(v.received?'good':'')+'">'+(v.received?'✓ Ricevuto':'In attesa')+'</span></div>').join('')+(d.published_at?'':'<p class="hint">I punteggi degli altri restano segreti fino all’ultimo voto.</p>')+'</section>';
}
function dinnerHtml(d){
  if(!d)return title('Cena')+empty('Cena non trovata','Aggiorna il database.');
  const p=S.pending[d.id];const own=d.attendees?.some(a=>a.member_id===S.me.id);
  return title(d.restaurant_name,date(d.dinner_date))+'<div class="spaced">'+(d.legacy_source&&!d.published_at?notice('Storico Excel incompleto: i risultati saranno disponibili solo dopo i voti mancanti.'):'')+'<section class="card"><div class="row"><span>Scelto da</span><strong>'+e(memberName(d.organizer_id))+'</strong></div><div class="row"><span>Tema</span><strong>'+e(d.theme||'—')+'</strong></div><div class="row"><span>Chi guida</span><strong>'+e(memberName(d.driver_id))+'</strong></div><div class="row"><span>Costo a testa</span><strong>'+e(euro(d.cost_per_person))+'</strong></div></section>'+attendance(d)+(d.published_at?resultsHtml(d):own?'<div class="stack">'+(p?notice(p.error?'Invio non riuscito: '+p.error:'Voto salvato sul telefono, in attesa di sincronizzazione.',p.error?'error':''):'')+(p?btn('Annulla invio in attesa','cancel-pending','secondary','data-id="'+e(d.id)+'"'):btn(d.my_ballot?'Modifica i miei voti':'Inserisci i miei voti','vote','primary','data-id="'+e(d.id)+'"'))+'</div>':notice('Non risulti presente alla cena.'))+((S.me.is_admin||(!d.published_at&&d.organizer_id===S.me.id))?'<section class="card"><h3>Gestione cena</h3>'+btn('Modifica dati','edit-dinner','secondary','data-id="'+e(d.id)+'"')+(S.me.is_admin?btn('Elimina cena','delete-dinner','danger','data-id="'+e(d.id)+'"'):'')+'</section>':'')+btn('Aggiorna','sync','secondary')+'</div>';
}
function resultsHtml(d){
  const ballots=d.published_ballots||[],score=historicalScore(d),annual=annualScore(d);
  return '<section class="card"><p class="eyebrow">Punteggio annuale</p><div class="count">'+e(fmt(annual))+'</div><p class="hint">Regole salvate per questa cena.</p></section><section class="card"><p class="eyebrow">Confronto storico</p><div class="row"><div class="count">'+e(fmt(score))+' <span class="small muted">/ 30</span></div></div><p class="hint">Somma delle medie di menù, location e conto. Esclude i valori N/D.</p></section><section class="card"><h2>Voti della cena</h2><div class="table-wrap"><table><thead><tr><th>Criterio</th>'+ballots.map(b=>'<th>'+e(memberName(b.member_id))+'</th>').join('')+'<th>Media</th></tr></thead><tbody>'+d.criteria.map(c=>'<tr><td>'+e(c.label)+'</td>'+ballots.map(b=>'<td>'+e(c.type==='yesno'?(b.scores[c.key]==null?'—':b.scores[c.key]===1?'Sì':'No'):fmt(b.scores[c.key]))+'</td>').join('')+'<td>'+e(fmt(criterionMean(d,c.key)))+'</td></tr>').join('')+'</tbody></table></div></section>'+(S.me.is_admin?'<section class="card"><h3>Correzione amministrativa</h3>'+ballots.map(b=>btn('Correggi voto di '+memberName(b.member_id),'admin-vote','secondary','data-id="'+e(d.id)+'" data-member="'+e(b.member_id)+'"')).join('')+'</section>':'');
}
function voteHtml(d){
  if(!d||d.published_at)return title('Valutazione')+notice('La cena è già conclusa.');
  const draft=S.drafts[d.id]||{},base=d.my_ballot?.scores||{};
  return title('La tua valutazione',d.restaurant_name)+'<form id="vote-form" class="spaced"><section class="card"><h3>Voti</h3>'+d.criteria.map(c=>{
    const item=draft[c.key]||{raw:base[c.key]==null?'':String(base[c.key]).replace('.',','),nd:Object.hasOwn(base,c.key)&&base[c.key]===null};
    let control;
    if(c.type==='number')control='<input aria-label="'+e(c.label)+'" name="score-'+e(c.key)+'" inputmode="decimal" value="'+e(item.raw)+'" placeholder="'+c.min+' – '+c.max+'" '+(item.nd?'disabled':'')+'>';
    else control='<select aria-label="'+e(c.label)+'" name="score-'+e(c.key)+'" '+(item.nd?'disabled':'')+'>'+option('','Scegli')+Array.from({length:Math.max(0,c.max-c.min+1)},(_,i)=>{const v=c.min+i;return option(v,c.type==='yesno'?(v===1?'Sì':'No'):v,String(v)===String(item.raw))}).join('')+'</select>';
    return '<div class="score-row"><div class="value-label"><strong>'+e(c.label)+'</strong><span class="small muted">'+(core.includes(c.key)?'Criterio storico':c.min+'–'+c.max)+'</span></div>'+control+'<label class="nd"><input type="checkbox" name="nd-'+e(c.key)+'" '+(item.nd?'checked':'')+'> Non applicabile (N/D)</label></div>';
  }).join('')+'</section><p class="hint">Zero è un voto valido. N/D non entra nelle medie. La bozza resta solo su questo telefono fino a Condividi.</p><div id="form-msg"></div><button type="submit" class="primary">Condividi</button>'+btn('Salva bozza e torna','save-draft','secondary')+'</form>';
}
function archiveRows(){
  const items=filterArchive(S.data.dinners,S.archiveFilter);
  return '<p class="small muted">'+items.length+' cene trovate</p>'+(items.map(d=>dinnerCard(d)).join('')||empty('Nessuna cena trovata','Modifica i filtri di ricerca.'));
}
function archiveHtml(){
  const f=S.archiveFilter,items=S.data.dinners.filter(d=>d.published_at),themes=[...new Set(items.map(d=>d.theme).filter(Boolean))].sort();
  const select=(name,label,opts)=>field(label,'<select data-filter="'+name+'">'+option('','Tutti',!f[name])+opts.map(([v,t])=>option(v,t,String(v)===String(f[name]))).join('')+'</select>');
  return title('Archivio ristoranti','Le cene concluse')+'<div class="stack"><input data-filter="q" value="'+e(f.q||'')+'" placeholder="Cerca ristorante, tema o anno" type="search" aria-label="Cerca nell’archivio"><details class="card" '+(Object.keys(f).some(k=>k!=='q'&&f[k])?'open':'')+'><summary>Filtri e ordinamento</summary><div class="stack">'+select('year','Anno',S.data.catalog.seasons.map(y=>[y.year,y.year]))+select('organizer','Scelto da',S.data.catalog.members.map(m=>[m.id,m.display_name]))+select('theme','Tema',themes.map(t=>[t,t]))+['minCost','maxCost','minScore'].map((k,i)=>field(['Costo minimo (€)','Costo massimo (€)','Punteggio storico minimo / 30'][i],'<input data-filter="'+k+'" type="number" min="0" '+(i===2?'max="30"':'')+' step="0.01" value="'+e(f[k]??'')+'">')).join('')+field('Ordina per','<select data-filter="order">'+[['','Data (più recenti)'],['score','Punteggio storico'],['cost','Costo crescente']].map(([v,t])=>option(v,t,(f.order||'')===v)).join('')+'</select>')+btn('Azzera filtri','clear-filters','secondary')+'</div></details><div class="stack" id="archive-results">'+archiveRows()+'</div></div>';
}
function statsHtml(){
  const items=S.data.dinners.filter(d=>d.published_at);const withCost=items.filter(d=>d.cost_per_person!=null);
  return title('Statistiche','Seleziona cosa consultare.')+'<div class="stack">'+[['annual','Classifica annuale','Tutti i criteri dell’anno'],['ranking','Classifica storica','Menù, location e conto'],['spese','Spese','Costo a persona'],['anni','Cene per anno','Numero di visite'],['voters','Voti medi per partecipante','Menù, location e conto'],['criteria','Medie per criterio','Confronto per scala di voto'],['drivers','Chi guida di più','Numero di volte'],['attendance','Presenze','Cene concluse a cui si è partecipato'],['organizers','Chi ha scelto più ristoranti','Numero di cene organizzate'],['year-cost','Costo medio per anno','Spesa pro capite'],['value','Qualità / prezzo','Punti storici per euro']].map(([id,t,s])=>'<button class="card-button" data-action="stat" data-id="'+id+'"><div class="row"><h3>'+t+'</h3><span class="arrow">›</span></div><p class="hint">'+s+'</p></button>').join('')+(!items.length?notice('Nessuna cena conclusa da analizzare.'):notice(items.length+' cene concluse · '+withCost.length+' con costo registrato'))+'</div>';
}
function statHtml(id){
  const items=S.data.dinners.filter(d=>d.published_at);
  if(id==='annual')return title('Classifica annuale')+'<div class="stack">'+(S.data.catalog.seasons.map(y=>btn(String(y.year),'annual-year','secondary','data-year="'+y.year+'"')).join('')||empty('Nessun anno','Configura prima un anno.'))+'</div>';
  if(id.startsWith('year:')){
    const y=Number(id.slice(5)), rows=items.filter(d=>d.year===y).map(d=>({d,v:annualScore(d)})).filter(x=>x.v!=null).sort((a,b)=>b.v-a.v);
    const top=Math.max(1,...rows.map(x=>x.v));
    return title('Classifica '+y,'Totale secondo i criteri salvati nella cena')+'<div class="stack">'+(rows.map(x=>'<button class="card-button" data-action="dinner" data-id="'+e(x.d.id)+'"><div class="row"><h3>'+e(x.d.restaurant_name)+'</h3><strong>'+e(fmt(x.v))+'</strong></div><div class="bar"><meter min="0" max="'+top+'" value="'+x.v+'"></meter></div></button>').join('')||empty('Nessun risultato','Nessuna cena conclusa.'))+'</div>';
  }
  if(id==='ranking'){
    const vals=items.map(d=>({d,v:historicalScore(d)})).filter(x=>x.v!=null).sort((a,b)=>b.v-a.v);
    return title('Classifica storica','Punteggio medio dei tre criteri fondamentali, su 30')+'<div class="stack">'+(vals.length?vals.map((x,i)=>'<button class="card-button" data-action="dinner" data-id="'+e(x.d.id)+'"><div class="row"><h3>'+e(x.d.restaurant_name)+'</h3><strong>'+e(fmt(x.v))+'</strong></div><div class="bar"><span class="small muted">'+e(x.d.year)+'</span><meter min="0" max="30" value="'+x.v+'"></meter></div></button>').join(''):empty('Nessun risultato','Servono cene concluse con i tre criteri fondamentali.'))+'</div>';
  }
  if(id==='spese'){
    const costs=items.map(d=>d.cost_per_person).filter(x=>x!=null);
    return title('Spese')+'<div class="stack">'+(costs.length?'<div class="card"><div class="eyebrow">Spesa media a persona</div><div class="count">'+e(euro(mean(costs)))+'</div><hr><div class="row"><span>Totale delle cene registrate</span><strong>'+e(euro(costs.reduce((a,b)=>a+b,0)))+'</strong></div></div>'+items.filter(d=>d.cost_per_person!=null).map(d=>'<div class="card"><div class="row"><span>'+e(d.restaurant_name)+'</span><strong>'+e(euro(d.cost_per_person))+'</strong></div><span class="small muted">'+e(date(d.dinner_date))+'</span></div>').join(''):empty('Nessun costo disponibile','I costi non presenti vengono esclusi.'))+'</div>';
  }
  const extra={voters:['Voti medi per partecipante','Media di tutti i voti individuali dei tre criteri base (N/D esclusi).'],criteria:['Medie per criterio','Media delle medie delle cene. Le scale differenti restano separate.'],drivers:['Chi guida di più','Solo cene concluse.'],attendance:['Presenze','Solo cene concluse.'],organizers:['Cene organizzate','Solo cene concluse.'], 'year-cost':['Costo medio per anno','Solo cene con costo registrato.'],value:['Qualità / prezzo','Punteggio storico su 30 diviso per il costo a persona (maggiore è meglio).']};
  if(extra[id]){
    const rows=additionalStats(S.data,id),max=Math.max(1,...rows.map(r=>r.max??r.value));
    return title(...extra[id])+'<div class="stack">'+(rows.map(r=>'<section class="card"><div class="row"><h3>'+e(r.label)+'</h3><strong>'+e(id==='year-cost'?euro(r.value):fmt(r.value))+'</strong></div>'+(r.detail?'<p class="hint">'+e(r.detail)+'</p>':'')+'<div class="bar"><meter min="0" max="'+(r.max||max)+'" value="'+r.value+'"></meter></div>'+(r.id?btn('Apri cena','dinner','secondary','data-id="'+e(r.id)+'"'):'')+'</section>').join('')||empty('Nessun dato','Non ci sono dati sufficienti.'))+'</div>';
  }
  const years=[...new Set(items.map(d=>d.year))].sort((a,b)=>b-a),counts=years.map(y=>items.filter(d=>d.year===y).length);
  return title('Cene per anno')+'<div class="stack">'+(years.length?years.map((y,i)=>'<div class="card"><div class="row"><h3>'+y+'</h3><strong>'+counts[i]+'</strong></div><div class="bar"><meter min="0" max="'+Math.max(...counts)+'" value="'+counts[i]+'"></meter></div></div>').join(''):empty('Nessuna cena','Lo storico è ancora vuoto.'))+'</div>';
}
function notesHtml(){
  return title('Note personali','I tuoi appunti restano su questo dispositivo.')+'<div class="stack">'+btn('＋ Nuova nota','note-new')+(S.notes.length?S.notes.map(n=>'<section class="card"><div class="row"><span class="small muted">'+e(new Date(n.created_at).toLocaleDateString('it-IT'))+'</span><span class="chip">'+(n.discussed?'Discussa':'Da discutere')+'</span></div><p class="note-body">'+e(n.text)+'</p>'+btn('Modifica','note-edit','secondary','data-id="'+e(n.id)+'"')+'</section>').join(''):empty('Nessuna nota','Annota qui le idee per il prossimo regolamento.'))+'</div>';
}
function noteEditHtml(){
  const n=S.notes.find(n=>n.id===S.id);
  return title(n?'Modifica nota':'Nuova nota')+'<form id="note-form" class="stack"><label class="field">Appunto<textarea name="text" required maxlength="20000" rows="8">'+e(n?.text||'')+'</textarea></label><label class="check"><input type="checkbox" name="discussed" '+(n?.discussed?'checked':'')+'> Proposta discussa</label><div id="form-msg"></div><button class="primary">Salva nota</button>'+(n?btn('Elimina nota','note-delete','danger','data-id="'+e(n.id)+'"'):'')+'</form>';
}
function settingsHtml(){
  return title('Impostazioni')+'<div class="stack">'+updatePanel('settings')+'<section class="card"><h3>Account</h3><p>'+e(S.me.display_name)+(S.me.is_admin?' · Amministratore':' · Partecipante')+'</p><p class="small muted">'+e(auth.session()?.user.email)+'</p>'+btn('Esci','logout','secondary')+'</section><section class="card"><h3>Regolamento</h3>'+(S.data.catalog.seasons.length?S.data.catalog.seasons.map(s=>btn(String(s.year),'rules','secondary','data-year="'+s.year+'"')).join(''):'<p class="hint">Ancora nessun regolamento.</p>')+'</section>'+(S.me.is_admin?'<section class="card"><h3>Amministrazione</h3><p class="hint">Utenti, criteri e regolamenti</p>'+btn('Gestisci partecipanti','members','secondary')+btn('Ristoranti inutilizzati','unused','secondary')+btn('＋ Configura nuovo anno','year-new')+S.data.catalog.seasons.map(s=>btn('Modifica '+s.year,'year-edit','secondary','data-year="'+s.year+'"')).join('')+'</section>':'')+'<section class="card"><h3>Sincronizzazione</h3><p class="hint">Ultimo aggiornamento: '+e(S.last?new Date(S.last).toLocaleString('it-IT'):'mai')+'</p>'+btn('Sincronizza ora','sync','secondary')+'</section><section class="card"><h3>Esportazione</h3><p class="hint">Solo cene concluse; nessuna nota personale o voto in attesa.</p>'+btn('Esporta Excel (.xlsx)','excel','secondary')+(S.me.is_admin?btn('Backup JSON','backup','secondary')+btn('Ripristina da backup','restore','secondary')+'<input type="file" id="restore-file" accept=".json,application/json" hidden>':'')+'</section><p class="small muted">Garçon '+CONFIG.version+'</p></div>';
}
function rulesHtml(){
  const y=season(S.year);return title('Regolamento '+S.year)+'<section class="card"><p class="note-body">'+e(y?.rules||'Regolamento non ancora inserito.')+'</p><hr><h3>Criteri</h3>'+((y?.criteria||[]).map(c=>'<div class="row"><span>'+e(c.label)+'</span><strong>'+e(c.min)+'–'+e(c.max)+'</strong></div>').join(''))+'</section>';
}
function criterionRow(c){
  const fixed=core.includes(c.key);
  return '<div class="card criterion-row" data-criterion="'+e(c.key)+'"><div class="row"><strong>'+e(fixed?'Criterio storico':c.label)+'</strong>'+(fixed?'':btn('Rimuovi','remove-criterion','text-button'))+'</div>'+
    field('Nome','<input class="cr-label" required maxlength="80" value="'+e(c.label)+'" '+(fixed?'readonly':'')+'>')+
    field('Tipo','<select class="cr-type" '+(fixed?'disabled':'')+'>'+option('number','Numero',c.type==='number')+option('yesno','Sì / No',c.type==='yesno')+option('choice','Scelta intera',c.type==='choice')+'</select>')+
    '<div class="form-row">'+field('Minimo','<input class="cr-min" type="number" min="0" max="10" step=".001" value="'+c.min+'" '+(fixed?'readonly':'')+'>')+field('Massimo','<input class="cr-max" type="number" min="0" max="10" step=".001" value="'+c.max+'" '+(fixed?'readonly':'')+'>')+'</div>'+
    field('Decimali','<select class="cr-dec" '+(fixed?'disabled':'')+'>'+[0,1,2,3].map(x=>option(x,x,x===c.decimals)).join('')+'</select>')+
    field('Calcolo','<select class="cr-agg">'+option('sum','Somma dei voti',c.aggregation==='sum')+option('mean','Media dei voti',c.aggregation==='mean')+option('threshold','Soglia con bonus',c.aggregation==='threshold')+'</select>')+
    field('Peso / moltiplicatore','<input class="cr-weight" type="number" min="0" step=".001" value="'+(c.weight??1)+'" required>')+
    '<div class="form-row cr-threshold" '+(c.aggregation==='threshold'?'':'hidden')+'>'+field('Soglia (somma)','<input class="cr-limit" type="number" min="0" step=".001" value="'+(c.threshold??2)+'">')+field('Bonus','<input class="cr-bonus" type="number" min="0" step=".001" value="'+(c.bonus??5)+'">')+'</div></div>';
}
function readCriteria(form){
  return [...form.querySelectorAll('.criterion-row')].map(r=>{
    const v=cl=>r.querySelector(cl).value,key=r.dataset.criterion,type=v('.cr-type'),fixed=core.includes(key);
    const c={key,label:v('.cr-label').trim(),type,min:fixed?0:type==='yesno'?0:Number(v('.cr-min')),max:fixed?10:type==='yesno'?1:Number(v('.cr-max')),decimals:fixed?3:type==='number'?Number(v('.cr-dec')):0,aggregation:v('.cr-agg'),weight:Number(v('.cr-weight'))};
    if(c.aggregation==='threshold'){c.threshold=Number(v('.cr-limit'));c.bonus=Number(v('.cr-bonus'));}
    if(!c.label||!Number.isFinite(c.weight)||c.weight<0||c.min>c.max)throw new Error('Verifica i criteri della cena.');
    if(type==='choice'&&(!Number.isInteger(c.min)||!Number.isInteger(c.max)))throw new Error('Le scelte devono essere intere.');
    return c;
  });
}
function yearHtml(){
  const old=season(S.year),source=old||latestSeason(),year=old?.year||new Date().getFullYear();
  const ids=old?S.data.catalog.season_members.filter(x=>x.year===old.year).map(x=>x.member_id):S.data.catalog.members.filter(m=>m.enabled).map(m=>m.id);
  return title(old?'Configurazione '+year:'Nuovo anno')+'<form id="year-form" class="spaced"><section class="card">'+field('Anno','<input name="year" type="number" required min="1900" max="2200" value="'+year+'" '+(old?'readonly':'')+'>')+field('Divisore del conto','<input name="split" type="number" min="1" value="'+(source?.default_split||4)+'" required>')+field('Temi (uno per riga)','<textarea name="themes" rows="5">'+e((source?.themes||[]).join('\n'))+'</textarea>')+field('Regolamento','<textarea name="rules" rows="5">'+e(source?.rules||'')+'</textarea>')+'</section><section class="card"><fieldset><legend>Partecipanti iscritti</legend>'+S.data.catalog.members.map(m=>'<label class="check"><input type="checkbox" name="member" value="'+e(m.id)+'" '+(ids.includes(m.id)?'checked':'')+'>'+e(m.display_name)+(m.enabled?'':' (disattivato)')+'</label>').join('')+'</fieldset></section><h2>Criteri di voto</h2><div class="stack" id="criteria-list">'+(source?.criteria||DEFAULT_CRITERIA).map(criterionRow).join('')+'</div>'+btn('＋ Aggiungi criterio','add-criterion','secondary')+'<p class="hint">Le cene concluse mantengono le proprie regole. Puoi applicare esplicitamente pesi e aggregazioni già salvati.</p><div id="form-msg"></div><button class="primary" type="submit">Salva configurazione</button></form>'+(old?'<section class="card admin-section"><h3>Ricalcolo dello storico</h3><p class="hint">Applica i pesi e tipi di aggregazione salvati per i criteri esistenti alle cene concluse, senza modificare i voti.</p>'+btn('Ricalcola '+year,'recalculate','secondary','data-year="'+year+'"')+'</section>':'');
}
function adminMembersHtml(){
  const selectable=S.memberList.filter(m=>!m.linked&&!m.is_admin);
  const registrations=S.registrationList||[];
  const row=r=>'<section class="card"><div class="row"><strong>'+e(r.display_name||'Nome non indicato')+'</strong><span class="chip">'+(r.rejected?'Rifiutata':r.verified?'Da approvare':'E-mail non confermata')+'</span></div><p class="small muted">'+e(r.email)+'</p>'+(r.verified?'<form data-form="approve" data-id="'+e(r.id)+'" class="stack">'+field('Profilo partecipante','<select name="member">'+option('','Nuovo partecipante')+selectable.map(m=>option(m.id,m.display_name)).join('')+'</select>')+field('Nome (solo nuovo partecipante)','<input name="name" maxlength="100" value="'+e(r.display_name)+'">')+'<div data-form-msg></div><button class="primary" type="submit">'+(r.rejected?'Approva comunque':'Approva account')+'</button></form>':'<p class="hint">L’utente deve prima confermare il proprio indirizzo.</p>')+(!r.rejected?btn('Rifiuta richiesta','reject-registration','danger','data-id="'+e(r.id)+'"'):'')+'</section>';
  return title('Partecipanti','Gestisci gli account del gruppo.')+'<div class="stack">'+btn('Aggiorna richieste','refresh-registrations','secondary')+'<h3>Richieste di registrazione</h3>'+(registrations.filter(r=>!r.rejected).map(row).join('')||'<p class="muted">Nessuna richiesta in attesa.</p>')+(registrations.some(r=>r.rejected)?'<details class="card"><summary>Richieste rifiutate</summary><div class="stack">'+registrations.filter(r=>r.rejected).map(row).join('')+'</div></details>':'')+'<h3>Profili partecipanti</h3>'+S.memberList.map(m=>'<div class="card"><div class="row"><strong>'+e(m.display_name)+'</strong><span class="chip">'+(m.linked?'Collegato':'Da collegare')+'</span></div><p class="hint">'+(m.is_admin?'Amministratore':'Partecipante')+(!m.enabled?' · Disabilitato':'')+'</p></div>').join('')+'<p class="hint">Per partecipare alle cene di un anno, aggiungi il profilo alla configurazione annuale.</p></div>';
}
function unusedHtml(){
  const unused=S.data.catalog.restaurants.filter(r=>!S.data.dinners.some(d=>d.restaurant_id===r.id));
  return title('Ristoranti inutilizzati')+'<div class="stack">'+(unused.map(r=>'<div class="card"><h3>'+e(r.name)+'</h3>'+btn('Elimina ristorante','delete-restaurant','danger','data-id="'+e(r.id)+'"')+'</div>').join('')||empty('Nessun ristorante inutilizzato','I locali con cene registrate non possono essere eliminati.'))+'</div>';
}
function editDinnerHtml(){
  const d=dinner(S.id);if(!d)return title('Cena')+notice('Cena non trovata.');
  const y=season(d.year),themes=[...new Set([...(y?.themes||[]),...(d.theme?[d.theme]:[])])];
  return title('Modifica cena',d.restaurant_name)+'<form id="edit-dinner-form" class="stack"><section class="card">'+field('Ristorante','<select name="restaurant">'+S.data.catalog.restaurants.map(r=>option(r.id,r.name,r.id===d.restaurant_id)).join('')+'</select>')+field('Data','<input type="date" name="date" required value="'+e(d.dinner_date)+'">')+field('Tema',themes.length?'<select name="theme">'+option('','Non indicato')+themes.map(t=>option(t,t,t===d.theme)).join('')+'</select>':'<input name="theme" value="'+e(d.theme||'')+'">')+field('Chi guida','<select name="driver">'+option('','Non indicato')+(d.attendees||[]).map(a=>option(a.member_id,a.display_name,a.member_id===d.driver_id)).join('')+'</select>')+field('Costo a testa (€)','<input name="cost" inputmode="decimal" value="'+e(d.cost_per_person??'')+'">')+field('Divisore','<input name="split" type="number" min="1" required value="'+d.split_count+'">')+field('Motivazione','<textarea name="reason" '+(d.published_at?'required':'')+'></textarea>')+'</section><p class="hint">Se modifichi costo o divisore, il totale originale non viene più utilizzato.</p><div id="form-msg"></div><button class="primary">Salva modifica</button></form>';
}
function adminVoteHtml(){
  const d=dinner(S.id),b=d?.published_ballots?.find(b=>b.member_id===S.year);
  if(!d?.published_at||!b)return title('Correggi voto')+notice('Scheda non disponibile.');
  return title('Correggi voto',memberName(b.member_id)+' · '+d.restaurant_name)+'<form id="admin-vote-form" class="stack"><section class="card">'+d.criteria.map(c=>'<div class="score-row"><strong>'+e(c.label)+'</strong><input name="score-'+e(c.key)+'" inputmode="decimal" value="'+e(b.scores[c.key]??'')+'" placeholder="'+c.min+' – '+c.max+'"><label class="nd"><input type="checkbox" name="nd-'+e(c.key)+'" '+(b.scores[c.key]==null?'checked':'')+'> N/D</label></div>').join('')+field('Motivazione','<textarea name="reason" required></textarea>')+'</section><div id="form-msg"></div><button class="primary">Conferma correzione</button></form>';
}
function render(){
  if(!S.ready){root.innerHTML='<main class="loading"><div class="wordmark">Garçon<span>.</span></div><p>Caricamento…</p></main>';return;}
  if(!S.me){root.innerHTML=loginHtml();return;}
  let html;
  switch(S.page){
    case 'after':html=afterHtml();break;case 'create-select':html=createSelectHtml();break;case 'create':html=createHtml();break;
    case 'dinner':html=dinnerHtml(dinner(S.id));break;case 'vote':html=voteHtml(dinner(S.id));break;
    case 'archive':html=archiveHtml();break;case 'stats':html=statsHtml();break;case 'stat':html=statHtml(S.id);break;
    case 'notes':html=notesHtml();break;case 'note-edit':html=noteEditHtml();break;
    case 'members':html=adminMembersHtml();break;case 'unused':html=unusedHtml();break;case 'edit-dinner':html=editDinnerHtml();break;case 'admin-vote':html=adminVoteHtml();break;case 'settings':html=settingsHtml();break;case 'rules':html=rulesHtml();break;case 'year':html=yearHtml();break;
    default:root.innerHTML='<main class="shell home-shell">'+homeHtml()+'</main>';return;
  }
  root.innerHTML='<main class="shell">'+html+footer()+'</main>';
}
function formMsg(form,message,error=true){const node=form.querySelector('#form-msg, [data-form-msg]');if(node)node.innerHTML=notice(message,error?'error':'ok');}
function formValue(form,name){return form.elements[name]?.value??'';}
function collectDraft(form){
  const d=dinner(S.id);if(!d)return null;const out={};
  for(const c of d.criteria)out[c.key]={raw:formValue(form,'score-'+c.key),nd:form.elements['nd-'+c.key].checked};
  S.drafts[d.id]=out;return out;
}
async function submitForm(form){
  if(form.id==='recover-form'){
    await auth.recover(formValue(form,'email').trim(),CONFIG.webUrl);
    formMsg(form,'Se esiste un account associato a questo indirizzo, riceverai un link. Controlla anche lo spam.',false);return;
  }
  if(form.id==='reset-form'){
    const pw=formValue(form,'password');
    if(pw!==formValue(form,'confirm'))throw new Error('Le password non coincidono.');
    if(!S.recoveryToken)throw new Error('Link di recupero assente o scaduto.');
    await auth.setRecoveredPassword(pw,S.recoveryToken);
    const token=S.recoveryToken;S.recoveryToken=null;S.loginMode='login';auth.clear();S.me=null;S.error='';S.authMessage='Password aggiornata. Accedi con quella nuova.';render();
    try{await auth.endRecovery(token);}catch{alert('Password aggiornata, ma non è stato possibile revocare tutte le altre sessioni.');}return;
  }
  if(form.id==='register-form'){
    const name=formValue(form,'name').trim(),email=formValue(form,'email').trim(),pw=formValue(form,'password');
    if(!name||name.length>100)throw new Error('Inserisci il nome o soprannome.');
    if(pw.length<8)throw new Error('La password deve avere almeno 8 caratteri.');
    if(pw!==formValue(form,'confirm'))throw new Error('Le password non coincidono.');
    await auth.signup(email,pw,name);S.registrationEmail=email;S.loginMode='confirm-email';S.error='';render();return;
  }
  if(form.id==='resend-form'){
    await auth.resendConfirmation(formValue(form,'email').trim());
    formMsg(form,'Se necessario, verrà inviato un nuovo link. Controlla la posta e lo spam.',false);return;
  }
  if(form.id==='login-form'){
    S.registrationEmail=formValue(form,'email').trim();S.authMessage='';
    try{await auth.login(S.registrationEmail,formValue(form,'password'));}
    catch(err){if(err.code==='email_not_confirmed'||/email not confirmed/i.test(err.message))throw new Error('Conferma prima il tuo indirizzo e-mail. Puoi usare Reinvia conferma e-mail.');throw err;}
    S.accessStatus='unknown';S.error='';S.page='home';S.loginMode='login';S.me=null;
    await sync();return;
  }
  if(form.id==='create-form'){
    if(!navigator.onLine)throw new Error('Per creare una cena serve la connessione.');
    const y=season(S.year),fd=new FormData(form),attendees=[...new Set([...fd.getAll('attendee'),S.me.id])];
    const d=formValue(form,'date'),driver=formValue(form,'driver')||null,split=Number(formValue(form,'split')),amount=money(formValue(form,'cost'));
    if(driver&&!attendees.includes(driver))throw new Error('Chi guida deve essere tra i presenti.');
    if(!d||Number(d.slice(0,4))!==y.year||d>localDate())throw new Error('Data non valida.');
    if(!Number.isInteger(split)||split<1)throw new Error('Divisore non valido.');
    let restaurant=formValue(form,'restaurant')||form.dataset.restaurantId;
    if(!restaurant){const name=formValue(form,'restaurant_name').trim();if(!name)throw new Error('Inserisci il nome del ristorante.');restaurant=await rpc('garcon_create_restaurant',{p_name:name,p_location:formValue(form,'location').trim()||null});form.dataset.restaurantId=restaurant;}
    // Il tentativo conserva l'UUID; una ripetizione dopo risposta persa non duplica la cena.
    if(!form.dataset.dinnerId)form.dataset.dinnerId=crypto.randomUUID();
    const mode=formValue(form,'cost_mode');
    const result=await rpc('garcon_create_dinner',{p_id:form.dataset.dinnerId,p_restaurant_id:restaurant,p_date:d,p_theme:formValue(form,'theme').trim()||null,p_driver_id:driver,p_attendees:attendees,p_cost_per_person:mode==='person'?amount:null,p_cost_total:mode==='total'?amount:null,p_split_count:split});
    replaceDinner(result);await remember();nav('dinner',result.id);await sync();return;
  }
  if(form.id==='vote-form'){
    const d=dinner(S.id);if(!d||d.published_at)throw new Error('Cena già conclusa.');
    const draft=collectDraft(form);await saveDrafts();const scores={};
    for(const c of d.criteria)scores[c.key]=parseScore(draft[c.key].raw,c,draft[c.key].nd);
    if(Object.values(scores).every(v=>v===null))throw new Error('È necessario almeno un voto valido.');
    S.pending[d.id]={scores,revision:d.my_ballot?.revision||0};await savePending();
    nav('dinner',d.id);await sync();return;
  }
  if(form.id==='note-form'){
    const text=formValue(form,'text').trim();if(!text)throw new Error('Scrivi una nota.');
    const existing=S.notes.find(n=>n.id===S.id);
    const n={id:existing?.id||crypto.randomUUID(),created_at:existing?.created_at||new Date().toISOString(),text,discussed:form.elements.discussed.checked};
    S.notes=[n,...S.notes.filter(x=>x.id!==n.id)];await db.put(key('notes'),S.notes);nav('notes');return;
  }
  if(form.dataset.form==='approve'){
    if(!S.me?.is_admin)throw new Error('Richiesto amministratore.');
    const member=formValue(form,'member')||null,name=formValue(form,'name').trim();
    if(!member&&!name)throw new Error('Inserisci il nome del nuovo partecipante oppure seleziona un profilo.');
    const req=S.registrationList.find(r=>r.id===form.dataset.id);
    if(!req||!confirm('Approvare '+req.email+' e consentire l’accesso al gruppo?'))return;
    await rpc('garcon_admin_approve_registration',{p_auth_user_id:req.id,p_name:name,p_member_id:member});
    await loadAdminUsers();render();await sync();return;
  }
  if(form.id==='edit-dinner-form'){
    const d=dinner(S.id);const cost=money(formValue(form,'cost'));
    const updated=await rpc('garcon_update_dinner',{p_id:d.id,p_restaurant_id:formValue(form,'restaurant'),p_date:formValue(form,'date'),p_theme:formValue(form,'theme')||null,p_driver_id:formValue(form,'driver')||null,p_cost_per_person:cost,p_cost_total:cost===d.cost_per_person&&Number(formValue(form,'split'))===d.split_count?d.cost_total:null,p_split_count:Number(formValue(form,'split')),p_expected_revision:d.revision,p_reason:formValue(form,'reason')||null});
    replaceDinner(updated);await remember();nav('dinner',d.id);await sync();return;
  }
  if(form.id==='admin-vote-form'){
    const d=dinner(S.id),b=d.published_ballots.find(b=>b.member_id===S.year),scores={};
    for(const c of d.criteria)scores[c.key]=parseScore(formValue(form,'score-'+c.key),c,form.elements['nd-'+c.key].checked);
    if(!confirm('Correggere definitivamente questa scheda già pubblicata?'))return;
    const updated=await rpc('garcon_admin_correct_ballot',{p_dinner_id:d.id,p_member_id:b.member_id,p_scores:scores,p_reason:formValue(form,'reason'),p_expected_revision:b.revision});
    replaceDinner(updated);await remember();nav('dinner',d.id);await sync();return;
  }
  if(form.id==='year-form'){
    if(!navigator.onLine)throw new Error('Per salvare le impostazioni serve Internet.');
    const old=season(S.year),y=Number(formValue(form,'year')),split=Number(formValue(form,'split'));
    if(!old&&season(y))throw new Error('Anno già presente: aprilo da Impostazioni.');
    const members=new FormData(form).getAll('member');if(!members.length)throw new Error('Seleziona almeno un partecipante.');
    const criteria=readCriteria(form);
    const themes=[...new Set(formValue(form,'themes').split('\n').map(x=>x.trim()).filter(Boolean))];
    if(old&&!confirm('Salvare le nuove impostazioni dell’anno? Le cene già registrate non saranno ricalcolate.'))return;
    await rpc('garcon_admin_save_season',{p_year:y,p_rules:formValue(form,'rules'),p_themes:themes,p_criteria:criteria,p_members:members,p_default_split:split,p_expected_revision:old?.revision||0});
    nav('settings');await sync();return;
  }
}
root.addEventListener('submit',async ev=>{
  ev.preventDefault();const form=ev.target;if(form.dataset.busy)return;form.dataset.busy='1';const submit=form.querySelector('[type=submit],button:not([type])');if(submit)submit.disabled=true;
  formMsg(form,'');
  try{await submitForm(form);}catch(error){formMsg(form,error.message||'Operazione non riuscita.');}
  finally{delete form.dataset.busy;if(submit)submit.disabled=false;}
});
root.addEventListener('input',ev=>{
  if(ev.target.dataset.filter){S.archiveFilter[ev.target.dataset.filter]=ev.target.value;const box=document.querySelector('#archive-results');if(box)box.innerHTML=archiveRows();}
  const form=ev.target.closest('#vote-form');
  if(form){collectDraft(form);saveDrafts().catch(err=>formMsg(form,'Bozza non salvata: '+err.message));}
});
root.addEventListener('change',async ev=>{
  if(ev.target.id==='restore-file'){
    const file=ev.target.files?.[0];ev.target.value='';
    if(!file||!S.me?.is_admin)return;
    try{
      if(file.size>10000000)throw new Error('File troppo grande.');
      const backup=JSON.parse(await file.text());
      if(backup.format!=='garcon-backup-v1'||!Array.isArray(backup.dinners)||!backup.catalog)throw new Error('Backup non riconosciuto.');
      if(!confirm('Ripristinare '+backup.dinners.length+' cene pubblicate? Le cene già presenti non vengono sovrascritte.'))return;
      const r=await rpc('garcon_admin_restore_backup',{p_backup:backup});
      alert('Ripristino concluso: '+r.dinners_added+' cene aggiunte, '+r.dinners_skipped+' già presenti.');await sync();
    }catch(error){alert(error.message||'Ripristino non riuscito.');}
    return;
  }
  if(ev.target.dataset.filter){S.archiveFilter[ev.target.dataset.filter]=ev.target.value;const box=document.querySelector('#archive-results');if(box)box.innerHTML=archiveRows();}

  if(ev.target.classList.contains('cr-agg')){const box=ev.target.closest('.criterion-row').querySelector('.cr-threshold');box.hidden=ev.target.value!=='threshold';}
  const form=ev.target.closest('#vote-form');
  if(form&&ev.target.name?.startsWith('nd-')){
    const input=form.elements['score-'+ev.target.name.slice(3)];if(input)input.disabled=ev.target.checked;
    collectDraft(form);saveDrafts().catch(err=>formMsg(form,'Bozza non salvata: '+err.message));
  }
});
root.addEventListener('click',async ev=>{
  const b=ev.target.closest('button[data-action]');if(!b||b.disabled)return;
  const {action,page,id,year}=b.dataset;
  try{
    if(action==='check-update'){await checkUpdates(true);return;}
    if(action==='download-update'){
      if(!navigator.onLine)throw new Error('Per scaricare l’APK serve la connessione.');
      if(S.update.kind!=='available')throw new Error('Nessun aggiornamento disponibile.');
      await openUpdate(S.update);return;
    }
    if(action==='recover-mode'){S.loginMode='recover';S.error='';render();return;}
    if(action==='register-mode'){S.loginMode='register';S.error='';render();return;}
    if(action==='confirm-mode'){S.loginMode='confirm-email';S.error='';render();return;}
    if(action==='login-mode'){S.loginMode='login';S.recoveryToken=null;S.error='';render();return;}
    if(action==='nav'){nav(page);return;}
    if(action==='clear-filters'){S.archiveFilter={};render();return;}
    if(action==='excel'||action==='backup'){
      if(action==='backup'&&!S.me?.is_admin)throw new Error('Operazione riservata all’amministratore.');
      if(!S.last)throw new Error('Sincronizza prima l’archivio.');
      if(action==='backup'&&(!navigator.onLine||S.syncing||S.error))throw new Error('Sincronizza online prima di creare il backup.');
      if(action==='backup'&&!confirm('Salvare soltanto le cene concluse e le impostazioni del gruppo? Le cene in corso, gli account di accesso e le note personali non sono incluse.'))return;
      const stamp=localDate();
      if(action==='excel')await saveFile('Garcon_'+stamp+'.xlsx',publishedWorkbook(S.data),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      else await saveFile('Garcon_backup_'+stamp+'.json',JSON.stringify(makeBackup(S.data),null,2),'application/json');
      return;
    }
    if(action==='restore'){if(!S.me?.is_admin)throw new Error('Richiesto amministratore.');if(!navigator.onLine)throw new Error('Ripristino disponibile online.');document.querySelector('#restore-file').click();return;}

    if(action==='sync'){await sync({manual:true});return;}
    if(action==='dinner'){nav('dinner',id);return;}
    if(action==='create-select'){nav('create-select');return;}
    if(action==='create'){nav('create',null,Number(year));return;}
    if(action==='vote'){nav('vote',id);return;}
    if(action==='save-draft'){const f=document.querySelector('#vote-form');collectDraft(f);await saveDrafts();nav('dinner',S.id);return;}
    if(action==='cancel-pending'){if(S.syncing)throw new Error('Attendi la fine della sincronizzazione.');if(confirm('Annullare il voto in attesa? La bozza resta sul telefono.')){delete S.pending[id];await savePending();nav('dinner',id);}return;}
    if(action==='stat'){nav('stat',id);return;}
    if(action==='annual-year'){nav('stat','year:'+year);return;}
    if(action==='members'||action==='refresh-registrations'){await loadAdminUsers();nav('members');return;}
    if(action==='reject-registration'){
      const req=S.registrationList.find(r=>r.id===id);
      if(!req||!confirm('Rifiutare la registrazione di '+req.email+'? Potrai approvarla in seguito.'))return;
      await rpc('garcon_admin_reject_registration',{p_auth_user_id:id});await loadAdminUsers();render();return;
    }
    if(action==='unused'){nav('unused');return;}
    if(action==='edit-dinner'){nav('edit-dinner',id);return;}
    if(action==='admin-vote'){nav('admin-vote',id,b.dataset.member);return;}
    if(action==='delete-dinner'){
      const d=dinner(id),reason=prompt('Motivo dell’eliminazione di '+d.restaurant_name+'?');
      if(!reason?.trim()||!confirm('Eliminare la cena e tutti i suoi voti?'))return;
      await rpc('garcon_admin_delete_dinner',{p_id:id,p_expected_revision:d.revision,p_reason:reason.trim()});
      S.data.dinners=S.data.dinners.filter(x=>x.id!==id);delete S.pending[id];delete S.drafts[id];await Promise.all([remember(),savePending(),saveDrafts()]);nav('after');await sync();return;
    }
    if(action==='delete-restaurant'){
      const r=S.data.catalog.restaurants.find(r=>r.id===id);
      if(!confirm('Eliminare definitivamente '+r.name+'?'))return;
      await rpc('garcon_admin_delete_unused_restaurant',{p_id:id,p_reason:'Eliminazione locale inutilizzato'});
      S.data.catalog.restaurants=S.data.catalog.restaurants.filter(r=>r.id!==id);await remember();nav('unused');await sync();return;
    }
    if(action==='recalculate'){
      const reason=prompt('Motivazione del ricalcolo?');if(!reason?.trim()||!confirm('Applicare le regole salvate alle cene concluse del '+year+'?'))return;
      const n=await rpc('garcon_admin_apply_weights',{p_year:Number(year),p_reason:reason.trim()});alert(n+' cene aggiornate.');await sync();return;
    }
    if(action==='add-criterion'){
      document.querySelector('#criteria-list').insertAdjacentHTML('beforeend',criterionRow({key:'c_'+crypto.randomUUID().replaceAll('-','').slice(0,20),label:'Nuovo criterio',type:'number',min:0,max:10,decimals:3,aggregation:'sum',weight:1}));return;
    }
    if(action==='remove-criterion'){b.closest('.criterion-row').remove();return;}

    if(action==='note-new'){nav('note-edit');return;}
    if(action==='note-edit'){nav('note-edit',id);return;}
    if(action==='note-delete'){if(confirm('Eliminare definitivamente questa nota personale?')){S.notes=S.notes.filter(n=>n.id!==id);await db.put(key('notes'),S.notes);nav('notes');}return;}
    if(action==='rules'){nav('rules',null,Number(year));return;}
    if(action==='year-new'){nav('year');return;}
    if(action==='year-edit'){nav('year',null,Number(year));return;}
    if(action==='logout'){
      if(Object.keys(S.pending).length&&!confirm('Ci sono voti ancora da inviare. Uscire comunque? Saranno conservati per questo account.'))return;
      if(S.syncing)throw new Error('Attendi la fine della sincronizzazione.');
      await db.del(key('snapshot'));await db.del(key('profile'));S.me=null;S.data=blank();S.notes=[];S.drafts={};S.pending={};S.last=null;S.error='';S.accessStatus='unknown';S.loginMode='login';S.authMessage='';S.memberList=[];S.registrationList=[];await auth.logout();render();return;
    }
  }catch(error){if(error.name!=='AbortError')alert(error.message||'Operazione non riuscita.');}
});
window.addEventListener('online',()=>{sync();checkUpdates();});
window.addEventListener('offline',()=>{S.error='Connessione assente';safeRender();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(auth.session())sync();checkUpdates();}});
setInterval(()=>{if(!document.hidden&&['home','after','dinner','archive'].includes(S.page)&&auth.session())sync();},20000);
window.addEventListener('storage',ev=>{if(!ev.key?.startsWith('garcon.session.v1:'))return;let other=null;try{other=JSON.parse(ev.newValue||'null')}catch{};if(other?.user?.id!==auth.session()?.user?.id)location.reload();});
async function init(){
  try{
    // Il token recovery arriva nel frammento URL, mai nello storage locale.
    const frag=new URLSearchParams(location.hash.slice(1));
    if(frag.get('type')==='recovery'&&frag.get('access_token')){
      S.recoveryToken=frag.get('access_token');history.replaceState(null,'',location.pathname+location.search);auth.clear();S.me=null;S.ready=true;render();return;
    }
    if(frag.get('type')==='signup'&&frag.get('access_token')){
      history.replaceState(null,'',location.pathname+location.search);auth.clear();S.me=null;S.authMessage='E-mail confermata. Accedi per controllare l’approvazione.';S.ready=true;render();return;
    }
    if(frag.has('error')){history.replaceState(null,'',location.pathname+location.search);S.error='Link scaduto o non valido. Richiedine uno nuovo.';}

    if('serviceWorker' in navigator&&!globalThis.Capacitor?.isNativePlatform?.()){navigator.serviceWorker.register('./sw.js').catch(()=>{});}
    if(globalThis.Capacitor?.isNativePlatform?.())globalThis.Capacitor.Plugins.App?.addListener('backButton',()=>{if(S.me&&S.page!=='home')nav('home');else globalThis.Capacitor.Plugins.App.minimizeApp();});
    if(auth.session())await loadLocal();
    S.ready=true;render();
    checkUpdates();
    if(auth.session()){
      if(navigator.onLine)await sync();
      else if(!S.me){S.error='Prima verifica online necessaria.';render();}
    }
  }catch(err){S.ready=true;S.error='Archivio locale non disponibile: '+err.message;render();}
}
init();
