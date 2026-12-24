import {mean,historicalScore,criterionMean,core} from './domain.js';
export function filterArchive(dinners,f={}){
  const q=(f.q||'').trim().toLowerCase();
  return dinners.filter(d=>d.published_at&&(!q||[d.restaurant_name,d.theme,d.year].join(' ').toLowerCase().includes(q))
    &&(!f.year||String(d.year)===String(f.year))&&(!f.organizer||d.organizer_id===f.organizer)
    &&(!f.theme||d.theme===f.theme)
    &&(f.minCost==null||f.minCost===''||d.cost_per_person!=null&&d.cost_per_person>=Number(f.minCost))
    &&(f.maxCost==null||f.maxCost===''||d.cost_per_person!=null&&d.cost_per_person<=Number(f.maxCost))
    &&(f.minScore==null||f.minScore===''||historicalScore(d)!=null&&historicalScore(d)>=Number(f.minScore)))
    .sort((a,b)=>f.order==='score'?(historicalScore(b)??-1)-(historicalScore(a)??-1):f.order==='cost'?(a.cost_per_person??Infinity)-(b.cost_per_person??Infinity):b.dinner_date.localeCompare(a.dinner_date));
}
export function additionalStats(snapshot,id){
  const ds=snapshot.dinners.filter(d=>d.published_at),members=snapshot.catalog.members;
  if(id==='voters')return members.map(m=>({label:m.display_name,value:mean(ds.flatMap(d=>d.published_ballots.filter(b=>b.member_id===m.id).flatMap(b=>core.map(k=>b.scores[k])))),max:10})).filter(r=>r.value!=null).sort((a,b)=>b.value-a.value);
  if(id==='criteria'){
    const map=new Map();
    for(const d of ds)for(const c of d.criteria){const k=c.key+'|'+c.min+'|'+c.max;const v=criterionMean(d,c.key);if(v!=null){if(!map.has(k))map.set(k,{label:c.label+' ('+c.min+'–'+c.max+')',min:c.min,max:c.max,values:[]});map.get(k).values.push(v);}}
    return [...map.values()].map(r=>({...r,value:mean(r.values),detail:r.values.length+' cene'}));
  }
  if(id==='drivers'||id==='attendance'||id==='organizers')return members.map(m=>({label:m.display_name,value:ds.filter(d=>id==='drivers'?d.driver_id===m.id:id==='organizers'?d.organizer_id===m.id:d.attendees.some(a=>a.member_id===m.id)).length,max:Math.max(1,ds.length)})).sort((a,b)=>b.value-a.value);
  if(id==='year-cost')return [...new Set(ds.map(d=>d.year))].sort((a,b)=>b-a).map(y=>{const rows=ds.filter(d=>d.year===y&&d.cost_per_person!=null);return {label:String(y),value:mean(rows.map(d=>d.cost_per_person)),detail:rows.length+' cene con costo'};}).filter(r=>r.value!=null);
  if(id==='value')return ds.filter(d=>d.cost_per_person>0&&historicalScore(d)!=null).map(d=>({label:d.restaurant_name,detail:d.year+' · '+d.cost_per_person+' € a testa',id:d.id,year:d.year,cost:d.cost_per_person,score:historicalScore(d),value:historicalScore(d)/d.cost_per_person})).sort((a,b)=>b.value-a.value);
  return [];
}

// Classifiche storiche, indipendenti dai pesi annuali e dal numero di presenti.
// Sono incluse esclusivamente cene con risultati pubblicati.
export const CORE_LABELS={menu:'Menù',location:'Location',conto:'Conto'};
export function commonMeans(d){
  return Object.fromEntries(core.map(k=>[k,criterionMean(d,k)]));
}
export function restaurantKey(d){
  return d.restaurant_id?'id:'+d.restaurant_id:'name:'+String(d.restaurant_name||'').trim().toLocaleLowerCase('it-IT');
}
function compareRank(a,b){return b.value-a.value||a.label.localeCompare(b.label,'it')||(a.date||'').localeCompare(b.date||'');}
export function historicalRanking(snapshot,metric='total',group='restaurants'){
  if(metric!=='total'&&!core.includes(metric))return [];
  const dinners=(snapshot.dinners||[]).filter(d=>d.published_at);
  const catalog=snapshot.catalog?.restaurants||[];
  const eligible=dinners.map(d=>({d,means:commonMeans(d)})).filter(({means})=>metric==='total'?core.every(k=>means[k]!=null):means[metric]!=null);
  if(group==='visits')return eligible.map(({d,means})=>({
    key:d.id,id:d.id,label:d.restaurant_name,year:d.year,date:d.dinner_date,means,
    visits:1,value:metric==='total'?core.reduce((a,k)=>a+means[k],0):means[metric],max:metric==='total'?30:10
  })).sort(compareRank);
  const map=new Map();
  for(const item of eligible){
    const key=restaurantKey(item.d);
    if(!map.has(key))map.set(key,[]);
    map.get(key).push(item);
  }
  return [...map.entries()].map(([key,rows])=>{
    const d=rows[0].d,restaurant=catalog.find(r=>r.id===d.restaurant_id);
    const means=Object.fromEntries(core.map(k=>[k,mean(rows.map(r=>r.means[k]))]));
    return {key,label:restaurant?.name||d.restaurant_name,location:restaurant?.location||'',means,
      visits:rows.length,totalVisits:dinners.filter(x=>restaurantKey(x)===key).length,
      value:metric==='total'?core.reduce((a,k)=>a+means[k],0):means[metric],max:metric==='total'?30:10};
  }).sort(compareRank);
}
export function yearlyCommonTrends(snapshot){
  const ds=(snapshot.dinners||[]).filter(d=>d.published_at);
  return [...new Set(ds.map(d=>d.year))].sort((a,b)=>a-b).map(year=>{
    const rows=ds.filter(d=>d.year===year);
    return {year,visits:rows.length,means:Object.fromEntries(core.map(k=>[k,mean(rows.map(d=>criterionMean(d,k)))]))};
  });
}
export function yearlyDinnerCounts(snapshot){
  const ds=(snapshot.dinners||[]).filter(d=>d.published_at);
  return [...new Set(ds.map(d=>d.year))].sort((a,b)=>a-b).map(year=>({label:String(year),value:ds.filter(d=>d.year===year).length}));
}
export function yearlyCosts(snapshot){
  const ds=(snapshot.dinners||[]).filter(d=>d.published_at);
  return [...new Set(ds.map(d=>d.year))].sort((a,b)=>a-b).map(year=>{
    const rows=ds.filter(d=>d.year===year&&typeof d.cost_per_person==='number'&&Number.isFinite(d.cost_per_person));
    return {label:String(year),value:mean(rows.map(d=>d.cost_per_person)),count:rows.length};
  });
}
export function rankPositions(rows){
  let position=0,previous=null;
  return rows.map((row,index)=>{
    const value=Math.round(row.value*1e9)/1e9;
    if(index===0||value!==previous)position=index+1;
    previous=value;
    return {...row,position};
  });
}
