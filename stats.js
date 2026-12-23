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
    for(const d of ds)for(const c of d.criteria){const k=c.key+'|'+c.min+'|'+c.max;const v=criterionMean(d,c.key);if(v!=null){if(!map.has(k))map.set(k,{label:c.label+' ('+c.min+'–'+c.max+')',max:c.max,values:[]});map.get(k).values.push(v);}}
    return [...map.values()].map(r=>({...r,value:mean(r.values),detail:r.values.length+' cene'}));
  }
  if(id==='drivers'||id==='attendance'||id==='organizers')return members.map(m=>({label:m.display_name,value:ds.filter(d=>id==='drivers'?d.driver_id===m.id:id==='organizers'?d.organizer_id===m.id:d.attendees.some(a=>a.member_id===m.id)).length,max:Math.max(1,ds.length)})).sort((a,b)=>b.value-a.value);
  if(id==='year-cost')return [...new Set(ds.map(d=>d.year))].sort((a,b)=>b-a).map(y=>{const rows=ds.filter(d=>d.year===y&&d.cost_per_person!=null);return {label:String(y),value:mean(rows.map(d=>d.cost_per_person)),detail:rows.length+' cene con costo'};}).filter(r=>r.value!=null);
  if(id==='value')return ds.filter(d=>d.cost_per_person>0&&historicalScore(d)!=null).map(d=>({label:d.restaurant_name,detail:d.year+' · '+d.cost_per_person+' € a testa',id:d.id,value:historicalScore(d)/d.cost_per_person})).sort((a,b)=>b.value-a.value);
  return [];
}
