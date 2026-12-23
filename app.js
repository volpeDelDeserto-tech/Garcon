import {auth,rpc,ApiError} from './api.js';
import * as db from './store.js';
import {CONFIG} from './config.js';
import {DEFAULT_CRITERIA,core,parseScore,money,euro,fmt,mean,safeSnapshot,historicalScore,criterionMean,localDate} from './domain.js';

const root=document.querySelector('#app');
const blank=()=>({catalog:{members:[],seasons:[],season_members:[],restaurants:[]},dinners:[]});
const S={page:'home',id:null,year:null,me:null,data:blank(),drafts:{},pending:{},notes:[],syncing:false,last:null,error:'',ready:false};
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
function safeRender(){if(!S.me||!['vote','create','year','note-edit'].includes(S.page))render();else{const el=document.querySelector('#sync-status');if(el)el.textContent=statusText();}}
async function loadLocal(){
  const [profile,cache,drafts,pending,notes]=await Promise.all(['profile','snapshot','drafts','pending','notes'].map(x=>db.get(key(x))));
  S.me=profile||null;S.data=cache?.data?safeSnapshot(cache.data):blank();S.last=cache?.last||null;S.drafts=drafts||{};S.pending=pending||{};S.notes=Array.isArray(notes)?notes:[];
}
let syncTask=null;
async function sync({manual=false}={}){
  if(syncTask)return syncTask;
  if(!auth.session())return;
  if(!navigator.onLine){S.error='Connessione assente';safeRender();return;}
  S.syncing=true;S.error='';safeRender();
  const account=auth.session().user.id;
  syncTask=(async()=>{
    try{
      const me=await rpc('garcon_me');
      if(auth.session()?.user.id!==account)return;
      S.me=me;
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
        auth.clear();S.me=null;S.data=blank();S.error='Sessione non valida o utente non autorizzato. Accedi nuovamente.';
      }else S.error=error.message||'Sincronizzazione non riuscita.';
    }finally{S.syncing=false;syncTask=null;safeRender();}
  })();
  return syncTask;
}
function loginHtml(){
  return '<main class="login"><div class="intro"><div class="wordmark">Garçon<span>.</span></div><p class="muted">Le nostre cene</p></div><section class="card"><h2>Accedi</h2><form id="login-form" class="stack">'+field('E-mail','<input name="email" type="email" required autocomplete="username" placeholder="nome@esempio.it">')+field('Password','<input name="password" type="password" required autocomplete="current-password">')+'<div id="form-msg">'+notice(S.error,'error')+'</div><button class="primary" type="submit">Entra</button></form></section><p class="small muted">Accesso riservato ai partecipanti autorizzati. Per il primo accesso serve Internet.</p><div class="small muted">Versione '+CONFIG.version+'</div></main>';
}
function homeHtml(){
  const open=S.data.dinners.filter(d=>!d.published_at);
  const own=open.filter(d=>d.attendees?.some(a=>a.member_id===S.me.id));
  const pending=own.filter(d=>!d.my_ballot&&!S.pending[d.id]).length;
  return '<header class="brand"><div class="wordmark">Garçon<span>.</span></div><div class="mini-mark" aria-label="Garçon">G</div></header><div class="intro"><p class="eyebrow">Le nostre cene</p><h1>Ciao, '+e(S.me.display_name)+'.</h1></div><section class="spaced"><button class="hero" data-action="nav" data-page="after"><div class="hero-top"><span class="icon">♢</span><span class="arrow">↗</span></div><div><h2>Dopo la cena</h2><p>'+(pending?e(pending+' '+(pending===1?'cena da valutare':'cene da valutare')):open.length?e(open.length+' '+(open.length===1?'cena in corso':'cene in corso')):'Inserisci e condividi la valutazione')+'</p></div></button><div class="grid">'+
  [['archive','▤','Archivio'],['stats','▥','Statistiche'],['notes','✎','Note personali'],['settings','⚙','Impostazioni']].map(([page,icon,label])=>'<button class="tile" data-action="nav" data-page="'+page+'"><span class="icon">'+icon+'</span><span class="row"><strong>'+label+'</strong><span class="arrow muted">›</span></span></button>').join('')+'</div>'+(S.error?notice(S.error,'error'):'')+'</section>'+footer();
}
function dinnerCard(d){
  const count=(d.attendees||[]).filter(a=>a.received).length;
  return '<button class="card-button" data-action="dinner" data-id="'+e(d.id)+'"><div class="row"><h3>'+e(d.restaurant_name)+'</h3><span class="chip">'+e(stateLabel(d))+'</span></div><p class="small muted">'+e(date(d.dinner_date))+(d.theme?' · '+e(d.theme):'')+'</p><div class="row"><span class="small muted">'+(d.published_at?e(euro(d.cost_per_person)):e(count+'/'+(d.attendees||[]).length+' valutazioni'))+'</span><span class="arrow muted">›</span></div></button>';
}
function afterHtml(){
  const open=S.data.dinners.filter(d=>!d.published_at);
  const ss=S.data.catalog.seasons;
  return title('Dopo la cena')+'<div class="stack">'+(ss.length?btn('＋  Nuova cena','create-select'):notice(S.me.is_admin?'Configura prima un anno nelle impostazioni.':'L’amministratore deve ancora configurare l’anno.'))+(open.length?open.map(dinnerCard).join(''):empty('Nessuna cena in corso','Le nuove cene compariranno qui dopo la creazione.'))+'</div>';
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
  return title(d.restaurant_name,date(d.dinner_date))+'<div class="spaced"><section class="card"><div class="row"><span>Scelto da</span><strong>'+e(memberName(d.organizer_id))+'</strong></div><div class="row"><span>Tema</span><strong>'+e(d.theme||'—')+'</strong></div><div class="row"><span>Chi guida</span><strong>'+e(memberName(d.driver_id))+'</strong></div><div class="row"><span>Costo a testa</span><strong>'+e(euro(d.cost_per_person))+'</strong></div></section>'+attendance(d)+(d.published_at?resultsHtml(d):own?'<div class="stack">'+(p?notice(p.error?'Invio non riuscito: '+p.error:'Voto salvato sul telefono, in attesa di sincronizzazione.',p.error?'error':''):'')+(p?btn('Annulla invio in attesa','cancel-pending','secondary','data-id="'+e(d.id)+'"'):btn(d.my_ballot?'Modifica i miei voti':'Inserisci i miei voti','vote','primary','data-id="'+e(d.id)+'"'))+'</div>':notice('Non risulti presente alla cena.'))+btn('Aggiorna','sync','secondary')+'</div>';
}
function resultsHtml(d){
  const ballots=d.published_ballots||[],score=historicalScore(d);
  return '<section class="card"><p class="eyebrow">Confronto storico</p><div class="row"><div class="count">'+e(fmt(score))+' <span class="small muted">/ 30</span></div></div><p class="hint">Somma delle medie di menù, location e conto. Esclude i valori N/D.</p></section><section class="card"><h2>Voti della cena</h2><div class="table-wrap"><table><thead><tr><th>Criterio</th>'+ballots.map(b=>'<th>'+e(memberName(b.member_id))+'</th>').join('')+'<th>Media</th></tr></thead><tbody>'+d.criteria.map(c=>'<tr><td>'+e(c.label)+'</td>'+ballots.map(b=>'<td>'+e(c.type==='yesno'?(b.scores[c.key]==null?'—':b.scores[c.key]===1?'Sì':'No'):fmt(b.scores[c.key]))+'</td>').join('')+'<td>'+e(fmt(criterionMean(d,c.key)))+'</td></tr>').join('')+'</tbody></table></div><p class="hint">Punteggio annuale completo: verrà verificato con le regole del vostro Excel.</p></section>';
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
function archiveHtml(){
  const items=S.data.dinners.filter(d=>d.published_at).sort((a,b)=>b.dinner_date.localeCompare(a.dinner_date));
  return title('Archivio','Le cene concluse')+'<div class="stack"><input id="archive-search" placeholder="Cerca ristorante, tema o anno" type="search" aria-label="Cerca nell’archivio">'+(items.length?items.map(d=>'<div class="archive-item" data-search="'+e((d.restaurant_name+' '+(d.theme||'')+' '+d.year).toLowerCase())+'">'+dinnerCard(d)+'</div>').join(''):empty('Nessuna cena archiviata','Lo storico Excel sarà importato in una versione successiva.'))+'</div>';
}
function statsHtml(){
  const items=S.data.dinners.filter(d=>d.published_at);const withCost=items.filter(d=>d.cost_per_person!=null);
  return title('Statistiche','Seleziona cosa consultare.')+'<div class="stack">'+[['ranking','Classifica storica','Menù, location e conto'],['spese','Spese','Costo a persona'],['anni','Cene per anno','Numero di visite']].map(([id,t,s])=>'<button class="card-button" data-action="stat" data-id="'+id+'"><div class="row"><h3>'+t+'</h3><span class="arrow">›</span></div><p class="hint">'+s+'</p></button>').join('')+(!items.length?notice('Nessuna cena conclusa da analizzare.'):notice(items.length+' cene concluse · '+withCost.length+' con costo registrato'))+'</div>';
}
function statHtml(id){
  const items=S.data.dinners.filter(d=>d.published_at);
  if(id==='ranking'){
    const vals=items.map(d=>({d,v:historicalScore(d)})).filter(x=>x.v!=null).sort((a,b)=>b.v-a.v);
    return title('Classifica storica','Punteggio medio dei tre criteri fondamentali, su 30')+'<div class="stack">'+(vals.length?vals.map((x,i)=>'<button class="card-button" data-action="dinner" data-id="'+e(x.d.id)+'"><div class="row"><h3>'+e(x.d.restaurant_name)+'</h3><strong>'+e(fmt(x.v))+'</strong></div><div class="bar"><span class="small muted">'+e(x.d.year)+'</span><meter min="0" max="30" value="'+x.v+'"></meter></div></button>').join(''):empty('Nessun risultato','Servono cene concluse con i tre criteri fondamentali.'))+'</div>';
  }
  if(id==='spese'){
    const costs=items.map(d=>d.cost_per_person).filter(x=>x!=null);
    return title('Spese')+'<div class="stack">'+(costs.length?'<div class="card"><div class="eyebrow">Spesa media a persona</div><div class="count">'+e(euro(mean(costs)))+'</div><hr><div class="row"><span>Totale delle cene registrate</span><strong>'+e(euro(costs.reduce((a,b)=>a+b,0)))+'</strong></div></div>'+items.filter(d=>d.cost_per_person!=null).map(d=>'<div class="card"><div class="row"><span>'+e(d.restaurant_name)+'</span><strong>'+e(euro(d.cost_per_person))+'</strong></div><span class="small muted">'+e(date(d.dinner_date))+'</span></div>').join(''):empty('Nessun costo disponibile','I costi non presenti vengono esclusi.'))+'</div>';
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
  return title('Impostazioni')+'<div class="stack"><section class="card"><h3>Account</h3><p>'+e(S.me.display_name)+(S.me.is_admin?' · Amministratore':' · Partecipante')+'</p><p class="small muted">'+e(auth.session()?.user.email)+'</p>'+btn('Esci','logout','secondary')+'</section><section class="card"><h3>Regolamento</h3>'+(S.data.catalog.seasons.length?S.data.catalog.seasons.map(s=>btn(String(s.year),'rules','secondary','data-year="'+s.year+'"')).join(''):'<p class="hint">Ancora nessun regolamento.</p>')+'</section>'+(S.me.is_admin?'<section class="card"><h3>Amministrazione</h3><p class="hint">Configurazioni annuali</p>'+btn('＋ Configura nuovo anno','year-new')+S.data.catalog.seasons.map(s=>btn('Modifica '+s.year,'year-edit','secondary','data-year="'+s.year+'"')).join('')+'</section>':'')+'<section class="card"><h3>Sincronizzazione</h3><p class="hint">Ultimo aggiornamento: '+e(S.last?new Date(S.last).toLocaleString('it-IT'):'mai')+'</p>'+btn('Sincronizza ora','sync','secondary')+'</section><p class="small muted">Garçon '+CONFIG.version+' · Prima versione per le prove.</p></div>';
}
function rulesHtml(){
  const y=season(S.year);return title('Regolamento '+S.year)+'<section class="card"><p class="note-body">'+e(y?.rules||'Regolamento non ancora inserito.')+'</p><hr><h3>Criteri</h3>'+((y?.criteria||[]).map(c=>'<div class="row"><span>'+e(c.label)+'</span><strong>'+e(c.min)+'–'+e(c.max)+'</strong></div>').join(''))+'</section>';
}
function yearHtml(){
  const old=season(S.year), source=old||latestSeason(),year=old?.year||new Date().getFullYear();
  const ids=old?S.data.catalog.season_members.filter(x=>x.year===old.year).map(x=>x.member_id):S.data.catalog.members.filter(m=>m.enabled).map(m=>m.id);
  return title(old?'Configurazione '+year:'Nuovo anno')+'<form id="year-form" class="spaced"><section class="card">'+field('Anno','<input name="year" type="number" required min="1900" max="2200" value="'+year+'" '+(old?'readonly':'')+'>')+field('Divisore del conto','<input name="split" type="number" min="1" value="'+(source?.default_split||4)+'" required>')+field('Temi (uno per riga)','<textarea name="themes" rows="5">'+e((source?.themes||[]).join('\n'))+'</textarea>')+field('Regolamento','<textarea name="rules" rows="5">'+e(source?.rules||'')+'</textarea>')+'</section><section class="card"><fieldset><legend>Partecipanti iscritti</legend>'+S.data.catalog.members.map(m=>'<label class="check"><input type="checkbox" name="member" value="'+e(m.id)+'" '+(ids.includes(m.id)?'checked':'')+'>'+e(m.display_name)+(m.enabled?'':' (disattivato)')+'</label>').join('')+'</fieldset></section><section class="card"><h3>Criteri – configurazione tecnica</h3><p class="hint">Bozza JSON modificabile. Per questa versione: valida soprattutto il flusso di voto; i calcoli annuali definitivi saranno confrontati con Excel.</p><textarea name="criteria" rows="12" aria-label="Criteri JSON">'+e(JSON.stringify(source?.criteria||DEFAULT_CRITERIA,null,2))+'</textarea><p class="hint">Le cene già registrate conservano i propri criteri. Non modifica automaticamente lo storico.</p></section><div id="form-msg"></div><button class="primary" type="submit">Salva configurazione</button></form>';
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
    case 'settings':html=settingsHtml();break;case 'rules':html=rulesHtml();break;case 'year':html=yearHtml();break;
    default:root.innerHTML='<main class="shell">'+homeHtml()+'</main>';return;
  }
  root.innerHTML='<main class="shell">'+html+footer()+'</main>';
}
function formMsg(form,message,error=true){const node=form.querySelector('#form-msg');if(node)node.innerHTML=notice(message,error?'error':'ok');}
function formValue(form,name){return form.elements[name]?.value??'';}
function collectDraft(form){
  const d=dinner(S.id);if(!d)return null;const out={};
  for(const c of d.criteria)out[c.key]={raw:formValue(form,'score-'+c.key),nd:form.elements['nd-'+c.key].checked};
  S.drafts[d.id]=out;return out;
}
async function submitForm(form){
  if(form.id==='login-form'){
    await auth.login(formValue(form,'email').trim(),formValue(form,'password'));
    try{await loadLocal();S.me=await rpc('garcon_me');await remember();}catch(err){auth.clear();S.me=null;throw err;}
    S.error='';S.page='home';render();await sync();return;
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
  if(form.id==='year-form'){
    if(!navigator.onLine)throw new Error('Per salvare le impostazioni serve Internet.');
    const old=season(S.year),y=Number(formValue(form,'year')),split=Number(formValue(form,'split'));
    if(!old&&season(y))throw new Error('Anno già presente: aprilo da Impostazioni.');
    const members=new FormData(form).getAll('member');if(!members.length)throw new Error('Seleziona almeno un partecipante.');
    let criteria;try{criteria=JSON.parse(formValue(form,'criteria'));}catch{throw new Error('JSON criteri non valido.');}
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
  if(ev.target.id==='archive-search'){const q=ev.target.value.toLowerCase();root.querySelectorAll('.archive-item').forEach(el=>el.hidden=!el.dataset.search.includes(q));}
  const form=ev.target.closest('#vote-form');
  if(form){collectDraft(form);saveDrafts().catch(err=>formMsg(form,'Bozza non salvata: '+err.message));}
});
root.addEventListener('change',ev=>{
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
    if(action==='nav'){nav(page);return;}
    if(action==='sync'){await sync({manual:true});return;}
    if(action==='dinner'){nav('dinner',id);return;}
    if(action==='create-select'){nav('create-select');return;}
    if(action==='create'){nav('create',null,Number(year));return;}
    if(action==='vote'){nav('vote',id);return;}
    if(action==='save-draft'){const f=document.querySelector('#vote-form');collectDraft(f);await saveDrafts();nav('dinner',S.id);return;}
    if(action==='cancel-pending'){if(S.syncing)throw new Error('Attendi la fine della sincronizzazione.');if(confirm('Annullare il voto in attesa? La bozza resta sul telefono.')){delete S.pending[id];await savePending();nav('dinner',id);}return;}
    if(action==='stat'){nav('stat',id);return;}
    if(action==='note-new'){nav('note-edit');return;}
    if(action==='note-edit'){nav('note-edit',id);return;}
    if(action==='note-delete'){if(confirm('Eliminare definitivamente questa nota personale?')){S.notes=S.notes.filter(n=>n.id!==id);await db.put(key('notes'),S.notes);nav('notes');}return;}
    if(action==='rules'){nav('rules',null,Number(year));return;}
    if(action==='year-new'){nav('year');return;}
    if(action==='year-edit'){nav('year',null,Number(year));return;}
    if(action==='logout'){
      if(Object.keys(S.pending).length&&!confirm('Ci sono voti ancora da inviare. Uscire comunque? Saranno conservati per questo account.'))return;
      if(S.syncing)throw new Error('Attendi la fine della sincronizzazione.');
      await db.del(key('snapshot'));await db.del(key('profile'));S.me=null;S.data=blank();S.notes=[];S.drafts={};S.pending={};S.last=null;S.error='';await auth.logout();render();return;
    }
  }catch(error){alert(error.message||'Operazione non riuscita.');}
});
window.addEventListener('online',()=>sync());
window.addEventListener('offline',()=>{S.error='Connessione assente';safeRender();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&auth.session())sync();});
setInterval(()=>{if(!document.hidden&&['home','after','dinner','archive'].includes(S.page)&&auth.session())sync();},20000);
window.addEventListener('storage',ev=>{if(!ev.key?.startsWith('garcon.session.v1:'))return;let other=null;try{other=JSON.parse(ev.newValue||'null')}catch{};if(other?.user?.id!==auth.session()?.user?.id)location.reload();});
async function init(){
  try{
    if('serviceWorker' in navigator){navigator.serviceWorker.register('./sw.js').catch(()=>{});}
    if(auth.session())await loadLocal();
    S.ready=true;render();
    if(auth.session()){
      if(navigator.onLine)await sync();
      else if(!S.me){S.error='Prima verifica online necessaria.';render();}
    }
  }catch(err){S.ready=true;S.error='Archivio locale non disponibile: '+err.message;render();}
}
init();
