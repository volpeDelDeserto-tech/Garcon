import {CONFIG} from '../config.js';
export const CORE=['menu','location','conto'];
export const LABELS={menu:'Menù',location:'Location',conto:'Conto'};
export const PERSONAL='Le valutazioni riflettono le esperienze e le opinioni personali di un gruppo di amici nelle date indicate. Non sono giudizi professionali e possono differire dalle esperienze di altri clienti.';
export const fmt=(n,d=2)=>n==null?'N/D':Number(n).toLocaleString('it-IT',{maximumFractionDigits:d});
export const euro=n=>n==null?'N/D':Number(n).toLocaleString('it-IT',{style:'currency',currency:'EUR'});
export const mean=ns=>{const xs=ns.filter(Number.isFinite);return xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;};
const valid=(n,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=max?n:null;
const str=(s,max)=>typeof s==='string'?s.trim().slice(0,max):'';
const iso=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))?s:null;
export function visitTotal(v){return CORE.every(k=>Number.isFinite(v[k]))?CORE.reduce((n,k)=>n+v[k],0):null;}
export function summarize(r){
  const complete=r.visits.filter(v=>visitTotal(v)!=null);
  const ratios=complete.filter(v=>v.cost>0).map(v=>visitTotal(v)/v.cost);
  return {...r,score:mean(complete.map(visitTotal)),means:Object.fromEntries(CORE.map(k=>[k,mean(r.visits.map(v=>v[k]))])),
    totalMeans:Object.fromEntries(CORE.map(k=>[k,mean(complete.map(v=>v[k]))])),
    cost:mean(r.visits.map(v=>v.cost)),value:mean(ratios),ratedVisits:complete.length,ratioVisits:ratios.length,
    last:r.visits[0]?.date||null};
}
// Difesa aggiuntiva: il client non conserva campi non previsti neppure se il server li restituisce per errore.
// La vera barriera è il contratto SQL, non questo filtro.
export function parseGuide(data){
  if(data?.format!=='garcon-guide-v1'||!Array.isArray(data.restaurants))throw new Error('Formato della guida non riconosciuto.');
  const result=[],seen=new Set();
  for(const item of data.restaurants){
    if(!item||typeof item.id!=='string'||!/^([a-f0-9]{8}-){1}[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(item.id)||seen.has(item.id)||!str(item.name,250)||!Array.isArray(item.visits))continue;
    const visits=item.visits.filter(v=>v&&iso(v.date)).map(v=>({date:iso(v.date),cost:valid(v.cost,1e10),...Object.fromEntries(CORE.map(k=>[k,valid(v[k],10)]))})).filter(v=>CORE.some(k=>v[k]!=null)).sort((a,b)=>b.date.localeCompare(a.date));
    if(!visits.length)continue;
    seen.add(item.id);result.push(summarize({id:item.id,name:str(item.name,250),locality:str(item.locality,150),category:str(item.category,80),visits}));
  }
  return result;
}
export async function fetchGuide({signal}={}){
  const response=await fetch(CONFIG.url+'/rest/v1/rpc/garcon_public_guide',{method:'POST',
    headers:{apikey:CONFIG.publishableKey,'Content-Type':'application/json',Accept:'application/json'},body:'{}',
    credentials:'omit',cache:'no-store',signal});
  if(!response.ok)throw new Error('Guida temporaneamente non disponibile.');
  return parseGuide(await response.json());
}
const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('it-IT');
export function filterRestaurants(rows,{q='',category='',price='',sort='score'}={}){
  const query=normalize(q.trim());
  const by={
    score:r=>r.score,menu:r=>r.means.menu,location:r=>r.means.location,conto:r=>r.means.conto,cost:r=>r.cost,value:r=>r.value
  };
  return rows.filter(r=>(!query||normalize([r.name,r.locality,r.category].join(' ')).includes(query))&&(!category||r.category===category)&&
    (!price||r.cost!=null&&(price==='low'?r.cost<=25:price==='mid'?r.cost>25&&r.cost<=45:r.cost>45)))
    .sort((a,b)=>{
      if(sort==='recent')return b.last.localeCompare(a.last)||a.name.localeCompare(b.name,'it');
      if(sort==='name')return a.name.localeCompare(b.name,'it');
      const f=by[sort]||by.score,x=f(a),y=f(b);
      return (x==null?(y==null?0:1):y==null?-1:sort==='cost'?x-y:y-x)||a.name.localeCompare(b.name,'it');
    });
}
export function annualTrends(rows){
  const visits=rows.flatMap(r=>r.visits),years=[...new Set(visits.map(v=>v.date.slice(0,4)))].sort();
  return years.map(year=>{const vs=visits.filter(v=>v.date.startsWith(year));return {year,count:vs.length,cost:mean(vs.map(v=>v.cost)),means:Object.fromEntries(CORE.map(k=>[k,mean(vs.map(v=>v[k]))]))};});
}
