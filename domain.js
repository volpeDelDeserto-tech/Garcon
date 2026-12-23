export const DEFAULT_CRITERIA=[
  {key:'menu',label:'Menù',type:'number',min:0,max:10,decimals:3,aggregation:'sum',weight:1},
  {key:'location',label:'Location',type:'number',min:0,max:10,decimals:3,aggregation:'sum',weight:1},
  {key:'conto',label:'Conto',type:'number',min:0,max:10,decimals:3,aggregation:'sum',weight:1},
  {key:'tema',label:'Tema azzeccato',type:'yesno',min:0,max:1,decimals:0,aggregation:'threshold',threshold:2,bonus:5,weight:1},
  {key:'aperitivo',label:'Aperitivo',type:'choice',min:0,max:2,decimals:0,aggregation:'mean',weight:1},
  {key:'presenza_scenica',label:'Presenza scenica',type:'number',min:0,max:10,decimals:3,aggregation:'sum',weight:1}
];
export const core=['menu','location','conto'];
export function parseScore(raw,c,nd=false){
  if(nd)return null;
  const s=String(raw??'').trim().replace(',','.');
  if(!s||!/^\d+(?:\.\d+)?$/.test(s))throw new Error(c.label+': inserire un valore oppure N/D.');
  const x=Number(s);
  if(!Number.isFinite(x)||x<c.min||x>c.max||(s.split('.')[1]?.length||0)>c.decimals)throw new Error(c.label+': valore da '+c.min+' a '+c.max+' (max '+c.decimals+' decimali).');
  return x;
}
export function money(raw){
  if(String(raw??'').trim()==='')return null;
  const s=String(raw).trim().replace(',','.');
  if(!/^\d+(?:\.\d{1,2})?$/.test(s)||Number(s)>9999999999)throw new Error('Costo non valido. Usa al massimo 2 decimali.');
  return Number(s);
}
export function euro(x){return x==null?'—':Number(x).toLocaleString('it-IT',{style:'currency',currency:'EUR'});}
export function fmt(x){return x==null?'—':Number(x).toLocaleString('it-IT',{maximumFractionDigits:3});}
export function mean(values){const v=values.filter(x=>typeof x==='number'&&Number.isFinite(x));return v.length?v.reduce((a,b)=>a+b,0)/v.length:null;}
export function safeSnapshot(data){
  if(!data||!data.catalog||!Array.isArray(data.dinners))throw new Error('Formato snapshot non valido.');
  return {...data,dinners:data.dinners.map(d=>({...d,published_ballots:d.published_at?d.published_ballots||[]:[]}))};
}
export function historicalScore(d){
  if(!d.published_at)return null;
  const means=core.map(k=>mean((d.published_ballots||[]).map(b=>b.scores[k])));
  return means.every(x=>x!=null)?means.reduce((a,b)=>a+b,0):null; // 0..30, media per criterio
}
export function criterionMean(d,k){if(!d.published_at)return null;return mean((d.published_ballots||[]).map(b=>b.scores[k]));}
export function localDate(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}

// Riproduce la logica della classifica annuale Excel dai voti originari:
// somma delle voci numeriche, medie dei bonus, soglia per il tema.
export function annualScore(d){
  if(!d.published_at)return null;
  let total=0,any=false;
  for(const c of d.criteria||[]){
    const values=(d.published_ballots||[]).map(b=>b.scores?.[c.key]).filter(v=>typeof v==='number'&&Number.isFinite(v));
    if(!values.length)continue;
    any=true;
    const sum=values.reduce((a,b)=>a+b,0);
    const v=c.aggregation==='mean'?sum/values.length:c.aggregation==='threshold'?(sum>=c.threshold?c.bonus:0):sum;
    total+=v*(c.weight??1);
  }
  return any?Math.round(total*1000000)/1000000:null;
}
