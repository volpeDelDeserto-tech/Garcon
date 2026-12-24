import {CORE,LABELS,PERSONAL,fmt,euro,visitTotal,fetchGuide,filterRestaurants,annualTrends} from './guide-data.js';
import {mountChart,niceMax} from '../charts.js';
const root=document.querySelector('#guide');
const e=v=>String(v??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const date=s=>s?new Date(s+'T12:00:00').toLocaleDateString('it-IT',{day:'numeric',month:'short',year:'numeric'}):'—';
const state={rows:[],loaded:false,error:false,loading:false,filter:{q:'',category:'',price:'',sort:'score'},metric:'score',selected:new Set(),updated:null};
let chartSpecs=[],disposers=[],request=null,detailReturn='ristoranti',lastPage=null;
const navItems=[['ristoranti','Ristoranti','fork'],['classifiche','Classifiche','book'],['statistiche','Statistiche','chart'],['chi-siamo','Chi siamo','notes']];
function route(){
  const [page,id]=location.hash.slice(1).split('/');
  return ['ristoranti','classifiche','statistiche','chi-siamo','ristorante','confronto'].includes(page)?{page,id}:{page:'ristoranti'};
}
function go(page,id=''){const hash='#'+page+(id?'/'+id:'');if(location.hash===hash){render();return;}location.hash=hash;}
const button=(text,action,attrs='',cls='btn')=>'<button type="button" class="'+cls+'" data-action="'+action+'" '+attrs+'>'+e(text)+'</button>';
const option=(v,label,sel)=>'<option value="'+e(v)+'"'+(v===sel?' selected':'')+'>'+e(label)+'</option>';
const empty=(title,text,action='')=>'<section class="empty"><h2>'+e(title)+'</h2><p class="muted">'+e(text)+'</p>'+action+'</section>';
const compareBtn=r=>button(state.selected.has(r.id)?'Selezionato ✓':'Confronta','compare-toggle','data-id="'+e(r.id)+'" aria-pressed="'+state.selected.has(r.id)+'"','compare-btn');
const openRestaurant=r=>'<a class="btn primary" href="#ristorante/'+e(r.id)+'">Scheda ristorante</a>';
const scoreLabel=(n,max)=>n==null?'N/D':fmt(n)+' / '+max;
function header(page){
  const active=page==='ristorante'||page==='confronto'?'ristoranti':page;
  return '<header class="header"><div class="header-inner"><a class="wordmark" href="#ristoranti" aria-label="Garçon, ristoranti">Garçon<span>.</span></a><nav class="nav" aria-label="Menu guida">'+navItems.map(([id,text,icon])=>'<button data-action="nav" data-page="'+id+'" class="'+(active===id?'active':'')+'"'+(active===id?' aria-current="page"':'')+'><img class="nav-icon" src="../assets/ui/'+icon+'.png" alt="" aria-hidden="true"><span>'+text+'</span></button>').join('')+'</nav></div></header>';
}
const footer=()=>'<footer class="pagefooter"><span>Garçon · Guida indipendente tra amici</span><span>Opinioni personali, non giudizi professionali.</span><a href="#chi-siamo">Come valutiamo</a></footer>';
function filters(){
  const f=state.filter,cats=[...new Set(state.rows.map(r=>r.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'it'));
  return '<section class="filters" aria-label="Filtri"><label class="field search">Cerca<input type="search" data-filter="q" value="'+e(f.q)+'" placeholder="Ristorante o località"></label><label class="field">Cucina<select data-filter="category">'+option('','Tutte',f.category)+cats.map(c=>option(c,c,f.category)).join('')+'</select></label><label class="field">Costo medio a persona<select data-filter="price">'+[['','Tutti i prezzi'],['low','Fino a 25 €'],['mid','Oltre 25 – 45 €'],['high','Oltre 45 €']].map(([v,l])=>option(v,l,f.price)).join('')+'</select></label><label class="field sort">Ordina per<select data-filter="sort">'+[['score','Punteggio storico'],['menu','Menù'],['location','Location'],['conto','Conto'],['value','Qualità / prezzo'],['cost','Prezzo crescente'],['recent','Visita recente'],['name','Nome']].map(([v,l])=>option(v,l,f.sort)).join('')+'</select></label></section>';
}
const metricGrid=r=>'<div class="metric-grid">'+CORE.map(k=>'<div class="metric"><span>'+LABELS[k]+'</span><strong>'+e(fmt(r.means[k]))+(r.means[k]==null?'':' <span>/10</span>')+'</strong></div>').join('')+'</div>';
function restaurantCard(r){
  return '<article class="card restaurant-card"><div class="row"><div class="card-meta"><a class="rname" href="#ristorante/'+e(r.id)+'">'+e(r.name)+'</a>'+(r.locality?'<p class="caption">'+e(r.locality)+'</p>':'')+(r.category?'<span class="pill">'+e(r.category)+'</span>':'')+'</div><div class="score">'+e(fmt(r.score))+(r.score==null?'':' <span class="unit">/30</span>')+'</div></div>'+metricGrid(r)+'<div class="row"><div><strong>'+e(euro(r.cost))+'</strong><p class="caption">Media a persona</p></div><div><strong>'+r.visits.length+' '+(r.visits.length===1?'visita':'visite')+'</strong><p class="caption">'+e(date(r.last))+'</p></div></div><div class="card-actions">'+openRestaurant(r)+compareBtn(r)+'</div></article>';
}
function restaurantResults(){
  const rows=filterRestaurants(state.rows,state.filter);
  return '<div class="row"><p class="caption">'+rows.length+' '+(rows.length===1?'ristorante':'ristoranti')+'</p>'+button('Azzera filtri','reset','','text-btn')+'</div>'+(rows.length?'<div class="restaurant-grid">'+rows.map(restaurantCard).join('')+'</div>':empty('Nessun ristorante trovato',state.rows.length?'Prova a cambiare i filtri.':'La guida non contiene ancora ristoranti pubblicati.'));
}
function compareStrip(){
  return state.selected.size?'<aside class="compare-strip"><span>'+state.selected.size+' di 3 selezionati</span><div class="row">'+button('Svuota','compare-clear','','text-btn')+button('Confronta','nav','data-page="confronto" '+(state.selected.size<2?'disabled':''),'btn primary')+'</div></aside>':'';
}
function chart(spec,title,sub){
  const id='chart-'+chartSpecs.length;chartSpecs.push([id,spec]);
  return '<figure class="card"><figcaption><h2>'+e(title)+'</h2>'+(sub?'<p class="caption">'+e(sub)+'</p>':'')+'</figcaption><div class="chart-frame"><canvas id="'+id+'" role="img" aria-label="'+e(title+' '+(sub||''))+'"></canvas></div>'+(spec.legend?'<div class="legend">'+spec.legend.map((x,i)=>'<span><i class="dot dot-'+i+'"></i>'+e(x)+'</span>').join('')+'</div>':'')+'</figure>';
}
function table(headers,rows){
  return '<div class="table-wrap"><table><thead><tr>'+headers.map(x=>'<th scope="col">'+e(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+e(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
const note=()=>'<p class="note">'+e(PERSONAL)+'</p>';
function detail(r){
  if(!r)return empty('Ristorante non disponibile','La scheda potrebbe essere stata rimossa.',button('Torna ai ristoranti','nav','data-page="ristoranti"','btn primary'));
  const visits=[...r.visits].reverse();
  const mapUrl='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent([r.name,r.locality].filter(Boolean).join(', '));
  return '<section class="detail-head">'+button(detailReturn==='classifiche'?'‹ Classifiche':'‹ Ristoranti','back','','text-btn back')+'<h1>'+e(r.name)+'</h1><p class="muted">'+e([r.locality,r.category].filter(Boolean).join(' · ')||'')+'</p><div class="row"><a class="btn" href="'+e(mapUrl)+'" target="_blank" rel="noopener noreferrer">Cerca su Google Maps ↗</a>'+compareBtn(r)+'</div><p class="caption">'+r.visits.length+' '+(r.visits.length===1?'visita pubblicata':'visite pubblicate')+' · Ultima visita: '+e(date(r.last))+'</p></section>'+
    '<div class="detail-grid"><section class="card summary-scores"><h2>Valutazione complessiva</h2><div class="summary"><div><strong class="big">'+e(fmt(r.score))+(r.score==null?'':' <span class="unit">/30</span>')+'</strong><p class="caption">Punteggio storico</p></div><div><strong class="big">'+e(euro(r.cost))+'</strong><p class="caption">Costo medio a persona</p></div></div>'+metricGrid(r)+'<p class="caption">Totale: media dei punteggi delle '+r.ratedVisits+' visite con tutti e tre i criteri disponibili. Le medie separate possono includere altre visite. I dati mancanti sono esclusi.</p><div class="row"><span class="caption">Qualità / prezzo</span><strong>'+e(fmt(r.value,3))+(r.value==null?'':' pt/€')+'</strong></div><p class="caption">Media dei punti storici per euro speso nelle visite con costo positivo e voto completo.</p></section>'+
    chart({type:'bars',rows:CORE.filter(k=>r.means[k]!=null).map(k=>({label:LABELS[k],value:r.means[k]})),max:10},'Medie per criterio','Voti medi da 0 a 10')+'</div>'+
    chart({type:'line',labels:visits.map(v=>v.date.slice(8,10)+'/'+v.date.slice(5,7)+'/'+v.date.slice(2,4)),series:CORE.map(k=>({values:visits.map(v=>v[k])})),max:10,legend:CORE.map(k=>LABELS[k])},'Andamento delle visite','Valutazioni medie nelle date indicate')+
    '<section class="card"><h2>Storico delle visite</h2>'+table(['Data','Menù','Location','Conto','Totale /30','Costo'],r.visits.map(v=>[date(v.date),fmt(v.menu),fmt(v.location),fmt(v.conto),fmt(visitTotal(v)),euro(v.cost)]))+'<p class="caption">N/D = dato non disponibile o insufficiente per essere pubblicato.</p></section>'+note();
}
const metricInfo={score:['Totale storico','Media dei punteggi delle visite complete; ciascun punteggio è la somma di Menù, Location e Conto (0–30).',30],menu:['Menù','Media delle visite con una valutazione Menù disponibile (0–10).',10],location:['Location','Media delle visite con una valutazione Location disponibile (0–10).',10],conto:['Conto','Media delle visite con una valutazione Conto disponibile (0–10).',10],value:['Qualità / prezzo','Media, per ristorante, dei rapporti punteggio storico / costo a persona delle visite complete con costo positivo. Più alto è meglio. Esempio: 24 punti / 40 € = 0,600 pt/€; non è un voto su 10.',null]};
const rankVal=(r,k)=>CORE.includes(k)?r.means[k]:r[k];
function ranking(){
  const k=state.metric,[label,method,max]=metricInfo[k];
  const rows=filterRestaurants(state.rows,{q:state.filter.q,category:state.filter.category,price:state.filter.price,sort:k}).filter(r=>rankVal(r,k)!=null);
  const cats=[...new Set(state.rows.map(r=>r.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'it'));
  const tabs='<div class="tabs">'+Object.entries(metricInfo).map(([v,[l]])=>button(l,'metric','data-metric="'+v+'" aria-pressed="'+(k===v)+'"','btn '+(k===v?'active':''))).join('')+'</div>';
  const listTop='<div class="pagehead"><h1>Classifiche</h1><p class="muted">Tutte le visite pubblicate, confrontabili negli anni.</p></div>'+tabs+'<div class="filters"><label class="field search">Cucina<select data-rank-filter="category">'+option('','Tutte',state.filter.category)+cats.map(c=>option(c,c,state.filter.category)).join('')+'</select></label><label class="field">Costo medio<select data-rank-filter="price">'+[['','Tutti i prezzi'],['low','Fino a 25 €'],['mid','Oltre 25 – 45 €'],['high','Oltre 45 €']].map(([v,l])=>option(v,l,state.filter.price)).join('')+'</select></label></div><p class="note">'+e(method)+'</p>';
  if(!rows.length)return listTop+empty('Nessun risultato','Nessun ristorante con dati sufficienti per questa classifica.');
  const pos=[];let last=null,rank=0;
  rows.forEach((r,i)=>{const v=Math.round(rankVal(r,k)*1e9)/1e9;if(i===0||v!==last)rank=i+1;last=v;pos.push(rank);});
  return listTop+chart({type:'bars',rows:rows.slice(0,8).map(r=>({label:r.name,value:rankVal(r,k),...(k==='score'?{segments:CORE.map(c=>r.totalMeans[c])}:{})})),max:max||niceMax(Math.max(...rows.map(r=>rankVal(r,k)))),...(k==='score'?{legend:CORE.map(c=>LABELS[c])}:{})},rows.length>8?'Prime 8 voci':'Confronto',k==='value'?'Punti per euro':label+' · punti su '+max)+
  '<section class="card"><h2>Classifica completa</h2>'+rows.map((r,i)=>'<a class="rank-row" href="#ristorante/'+e(r.id)+'"><span class="rank-pos">'+pos[i]+'</span><span class="rank-name"><strong>'+e(r.name)+'</strong><span class="caption">'+e([r.locality,r.category,r.visits.length+' visite',euro(r.cost)].filter(Boolean).join(' · '))+'</span></span><strong class="rank-value">'+e(k==='value'?fmt(r.value,3)+' pt/€':scoreLabel(rankVal(r,k),max))+'</strong><span aria-hidden="true">›</span></a>').join('')+'</section>'+note();
}
function trends(){
  const rows=annualTrends(state.rows),visits=state.rows.reduce((n,r)=>n+r.visits.length,0);
  return '<div class="pagehead"><h1>Statistiche</h1><p class="muted">'+state.rows.length+' ristoranti · '+visits+' visite pubblicate</p></div>'+(rows.length?
    chart({type:'line',labels:rows.map(r=>r.year),series:CORE.map(k=>({values:rows.map(r=>r.means[k])})),max:10,legend:CORE.map(k=>LABELS[k])},'Andamento dei voti','Media delle visite per anno, esclusi i dati mancanti')+
    chart({type:'line',labels:rows.map(r=>r.year),series:[{values:rows.map(r=>r.cost)}]},'Costo medio','Euro a persona, per anno')+
    chart({type:'columns',labels:rows.map(r=>r.year),series:[{values:rows.map(r=>r.count)}],integer:true},'Numero di visite','Cene pubblicate per anno')+
    '<section class="card"><h2>Dettaglio annuale</h2>'+table(['Anno','Menù','Location','Conto','Costo medio','Visite'],rows.map(r=>[r.year,...CORE.map(k=>fmt(r.means[k])),euro(r.cost),r.count]))+'</section>'+note():empty('Nessun dato','Le statistiche saranno disponibili con le prime visite pubblicate.'));
}
function compare(){
  const rows=state.rows.filter(r=>state.selected.has(r.id));
  if(rows.length<2)return empty('Scegli almeno due ristoranti','Puoi confrontarne un massimo di tre.',button('Torna ai ristoranti','nav','data-page="ristoranti"','btn primary'));
  const scored=rows.filter(r=>r.score!=null);
  return '<div class="pagehead">'+button('‹ Ristoranti','nav','data-page="ristoranti"','text-btn back')+'<h1>Confronto ristoranti</h1><p class="muted">Medie delle visite pubblicate, nessun dato mancante sostituito con zero.</p></div>'+
  (scored.length?chart({type:'bars',rows:scored.map(r=>({label:r.name,value:r.score,segments:CORE.map(k=>r.totalMeans[k])})),max:30,legend:CORE.map(k=>LABELS[k])},'Punteggio storico','Solo visite con tutti i criteri disponibili'):'')+
  '<section class="card"><h2>Confronto completo</h2>'+table(['Ristorante',...rows.map(r=>r.name)],[['Visite',...rows.map(r=>r.visits.length)],['Totale /30',...rows.map(r=>fmt(r.score))],...CORE.map(k=>[LABELS[k]+' /10',...rows.map(r=>fmt(r.means[k]))]),['Costo medio',...rows.map(r=>euro(r.cost))],['Qualità / prezzo',...rows.map(r=>r.value==null?'N/D':fmt(r.value,3)+' pt/€')]])+'</section>'+note();
}
const about=()=>'<div class="pagehead"><h1>Chi siamo</h1><p class="muted">Una guida nata a tavola, tra amici.</p></div><section class="card"><h2>Le nostre valutazioni</h2><p>I punteggi rappresentano le opinioni personali di un gruppo di amici, maturate durante le proprie esperienze nei ristoranti visitati. Sono valutazioni soggettive, riferite alla data della visita, e non costituiscono giudizi professionali.</p><p>La nostra guida nasce dalla passione per la buona cucina e dal piacere di condividere le nostre esperienze, senza finalità commerciali.</p></section><section class="card"><h2>Come leggiamo i voti</h2><p><strong>Menù, Location e Conto:</strong> ciascuno da 0 a 10. Mostriamo soltanto medie con almeno due voti validi. Le cene non concluse e le informazioni dei singoli partecipanti non sono pubblicate.</p><p><strong>Totale storico:</strong> somma delle tre medie per una visita, da 0 a 30; se ci sono più visite complete, facciamo la media dei rispettivi totali.</p><p><strong>Qualità / prezzo:</strong> punti storici divisi per costo a persona; poi media dei rapporti delle visite valide. Costi e punteggi si riferiscono alle date delle visite, non al prezzo o alla qualità attuale.</p><p>I voti non disponibili sono esclusi dal calcolo; lo zero è un voto vero. Il numero di visite aiuta a interpretare il risultato.</p></section>'+note();
function render(){
  disposers.forEach(fn=>fn());disposers=[];chartSpecs=[];
  const {page,id}=route();
  let body='',hero='';
  if(page==='chi-siamo')body=about();
  else if(state.error)body=empty('Guida non disponibile','Non è possibile leggere le valutazioni pubbliche in questo momento. Riprova con una connessione attiva.',button('Riprova','refresh','','btn primary'));
  else if(!state.loaded)body=empty('Caricamento…','Stiamo recuperando le valutazioni pubbliche.');
  else if(page==='ristorante')body=detail(state.rows.find(r=>r.id===id));
  else if(page==='classifiche')body=ranking();
  else if(page==='statistiche')body=trends();
  else if(page==='confronto')body=compare();
  else{
    hero='<section class="hero"><div class="hero-inner"><p class="eyebrow">La nostra guida gastronomica</p><h1>La prossima cena<br>inizia qui.</h1><p>Esperienze vere, opinioni personali. Scopri i ristoranti che abbiamo visitato nel tempo.</p></div></section>';
    body=filters()+'<section id="compare-strip">'+compareStrip()+'</section><div class="stack" id="restaurant-results">'+restaurantResults()+'</div>'+note();
  }
  root.innerHTML=header(page)+hero+'<main class="main">'+body+(state.loaded&&!state.error?'<div class="row"><span class="status">'+(state.updated?'Aggiornato alle '+e(state.updated.toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'})):'')+'</span>'+button('Aggiorna','refresh','','text-btn')+'</div>':'')+'</main>'+footer();
  for(const [id,spec] of chartSpecs)disposers.push(mountChart(document.getElementById(id),spec));
}
function updateResults(){const container=document.getElementById('restaurant-results');if(container)container.innerHTML=restaurantResults();}
async function refresh(showLoading=false){
  if(request)return request;
  if(showLoading&&!state.loaded){state.error=false;render();}
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
  request=(async()=>{
    try{
      const data=await fetchGuide({signal:controller.signal});
      state.rows=data;state.loaded=true;state.error=false;state.updated=new Date();
      state.selected=new Set([...state.selected].filter(id=>data.some(r=>r.id===id)));
      if(state.filter.category&&!data.some(r=>r.category===state.filter.category))state.filter.category='';
    }catch{state.rows=[];state.selected.clear();state.error=true;state.loaded=false;}
    finally{clearTimeout(timeout);request=null;render();}
  })();return request;
}
root.addEventListener('click',ev=>{
  const b=ev.target.closest('button[data-action]');if(!b||b.disabled)return;
  const {action,id,page,metric}=b.dataset;
  if(action==='nav'){if(page==='classifiche')state.filter.q='';go(page);return;}
  if(action==='back'){go(detailReturn);return;}
  if(action==='refresh'){refresh(true);return;}
  if(action==='reset'){state.filter={q:'',category:'',price:'',sort:'score'};render();return;}
  if(action==='metric'&&metricInfo[metric]){state.metric=metric;render();return;}
  if(action==='compare-toggle'){
    if(state.selected.has(id))state.selected.delete(id);else if(state.selected.size<3&&state.rows.some(r=>r.id===id))state.selected.add(id);else{alert('Puoi confrontare al massimo 3 ristoranti.');return;}
    render();return;
  }
  if(action==='compare-clear'){state.selected.clear();render();}
});
root.addEventListener('input',ev=>{const k=ev.target.dataset.filter;if(k==='q'){state.filter.q=ev.target.value;updateResults();}});
root.addEventListener('change',ev=>{
  const k=ev.target.dataset.filter,r=ev.target.dataset.rankFilter;
  if(k){state.filter[k]=ev.target.value;updateResults();}
  if(r){state.filter[r]=ev.target.value;render();}
});
window.addEventListener('hashchange',()=>{const page=route().page;if(page==='ristorante'&&lastPage!=='ristorante')detailReturn=lastPage==='classifiche'?'classifiche':'ristoranti';if(page==='classifiche')state.filter.q='';lastPage=page;render();window.scrollTo(0,0);});
window.addEventListener('online',()=>refresh(true));
window.addEventListener('pageshow',ev=>{if(ev.persisted)refresh(true);});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
setInterval(()=>{if(!document.hidden)refresh();},90000);
lastPage=route().page;render();refresh(true);
