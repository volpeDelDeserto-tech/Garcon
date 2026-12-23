import {annualScore,historicalScore,criterionMean} from './domain.js';
const enc=new TextEncoder();
const pick=(o,keys)=>Object.fromEntries(keys.filter(k=>o[k]!==undefined).map(k=>[k,o[k]]));
export function makeBackup(snapshot){
  const c=snapshot.catalog;
  const dinners=snapshot.dinners.filter(d=>d.published_at).map(d=>({
    ...pick(d,['id','restaurant_id','restaurant_name','dinner_date','year','organizer_id','driver_id','theme','cost_per_person','cost_total','split_count','criteria','legacy_source','published_at']),
    attendees:d.attendees.map(a=>pick(a,['member_id'])),
    published_ballots:d.published_ballots.map(b=>pick(b,['member_id','scores']))
  }));
  return {format:'garcon-backup-v1',created_at:new Date().toISOString(),omitted_open_count:snapshot.dinners.length-dinners.length,catalog:{
    members:c.members.map(m=>pick(m,['id','display_name','enabled'])),
    seasons:c.seasons.map(s=>pick(s,['year','rules','themes','default_split','criteria'])),
    restaurants:c.restaurants.map(r=>pick(r,['id','name','location'])),
    season_members:c.season_members.map(m=>pick(m,['year','member_id']))
  },dinners};
}
const xml=s=>String(s??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const head='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg='http://schemas.openxmlformats.org/package/2006/relationships';
function column(i){let s='';for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s;}
function sheet(rows){return head+'<worksheet xmlns="'+ns+'"><sheetData>'+rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{if(v==null)return '';const r=column(j)+(i+1);return typeof v==='number'&&Number.isFinite(v)?'<c r="'+r+'"><v>'+v+'</v></c>':'<c r="'+r+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';}).join('')+'</row>').join('')+'</sheetData></worksheet>';}
const crcTable=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=i&1?0xedb88320^(i>>>1):i>>>1;return i>>>0;});
function crc32(b){let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function zip(files){
  let offset=0,centralSize=0;const local=[],central=[];
  for(const [name,value] of Object.entries(files)){
    const n=enc.encode(name),b=enc.encode(value),crc=crc32(b);
    const h=new Uint8Array(30+n.length),v=new DataView(h.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,b.length,true);v.setUint32(22,b.length,true);v.setUint16(26,n.length,true);h.set(n,30);
    const c=new Uint8Array(46+n.length),w=new DataView(c.buffer);w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint16(14,33,true);w.setUint32(16,crc,true);w.setUint32(20,b.length,true);w.setUint32(24,b.length,true);w.setUint16(28,n.length,true);w.setUint32(42,offset,true);c.set(n,46);
    local.push(h,b);central.push(c);offset+=h.length+b.length;centralSize+=c.length;
  }
  const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,central.length,true);v.setUint16(10,central.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);
  const out=new Uint8Array(offset+centralSize+22);let p=0;for(const b of [...local,...central,end]){out.set(b,p);p+=b.length;}return out;
}
export function xlsxBytes(sheets){
  const files={};
  files['[Content_Types].xml']=head+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>';
  files['_rels/.rels']=head+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  files['xl/workbook.xml']=head+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+sheets.map((s,i)=>'<sheet name="'+xml(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>';
  files['xl/_rels/workbook.xml.rels']=head+'<Relationships xmlns="'+pkg+'">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'</Relationships>';
  sheets.forEach((s,i)=>files['xl/worksheets/sheet'+(i+1)+'.xml']=sheet(s.rows));return zip(files);
}
export function publishedWorkbook(snapshot){
  const b=makeBackup(snapshot),name=id=>b.catalog.members.find(m=>m.id===id)?.display_name||null;
  const cene=[['ID cena','Data','Anno','Ristorante','Scelto da','Tema','Guida','Costo a testa (€)','Costo totale (€)','Divisore','Punteggio annuale','Storico / 30']];
  const voti=[['ID cena','Data','Ristorante','Partecipante','Criterio','Voto','Min','Max']];
  const criteri=[['ID cena','Criterio','Tipo','Aggregazione','Peso','Soglia','Bonus','Media']];
  for(const d of b.dinners){
    cene.push([d.id,d.dinner_date,d.year,d.restaurant_name,name(d.organizer_id),d.theme,name(d.driver_id),d.cost_per_person,d.cost_total,d.split_count,annualScore(d),historicalScore(d)]);
    for(const c of d.criteria){
      criteri.push([d.id,c.label,c.type,c.aggregation,c.weight,c.threshold,c.bonus,criterionMean(d,c.key)]);
      for(const v of d.published_ballots)voti.push([d.id,d.dinner_date,d.restaurant_name,name(v.member_id),c.label,v.scores[c.key],c.min,c.max]);
    }
  }
  return xlsxBytes([{name:'Cene',rows:cene},{name:'Voti',rows:voti},{name:'Criteri',rows:criteri}]);
}
export async function saveFile(name,data,mime){
  const bytes=typeof data==='string'?enc.encode(data):data;
  if(globalThis.Capacitor?.isNativePlatform?.()){
    const {Filesystem,Share}=globalThis.Capacitor.Plugins;
    if(!Filesystem||!Share)throw new Error('Condivisione Android non disponibile.');
    let bin='';for(let i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode(...bytes.subarray(i,i+8192));
    const {uri}=await Filesystem.writeFile({path:name,data:btoa(bin),directory:'CACHE'});
    await Share.share({title:name,url:uri,dialogTitle:'Salva o condividi il file'});return;
  }
  const file=new File([bytes],name,{type:mime});
  if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:name});return;}
  const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
