import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseGuide,fetchGuide,filterRestaurants,annualTrends,visitTotal} from '../guida/guide-data.js';
const ids=['aaaaaaaa-1111-2222-3333-444444444444','bbbbbbbb-1111-2222-3333-444444444444','cccccccc-1111-2222-3333-444444444444'];
const source={format:'garcon-guide-v1',restaurants:[
 {id:ids[0],name:'Osteria Èdera',locality:'Verona',category:'Osteria',members:['NON PUBBLICO'],organizer_id:'secret',visits:[
  {date:'2023-01-01',cost:40,menu:9,location:8,conto:7,ballots:['secret']},
  {date:'2026-01-01',cost:0,menu:7,location:9,conto:10},
  {date:'2026-02-01',cost:20,menu:10,location:null,conto:0}
 ]},
 {id:ids[1],name:'B',category:'Pizzeria',visits:[{date:'2025-01-01',cost:30,menu:0,location:0,conto:0}]},
 {id:ids[2],name:'C',visits:[{date:'2025-01-01',cost:15,menu:null,location:null,conto:null}]}
]};
test('guida pubblica: allowlist, medie per visita, criteri N/D, costo zero e parità',()=>{
  const rows=parseGuide(source);assert.equal(rows.length,2);
  const a=rows[0];assert.equal(a.score,25);assert.deepEqual(a.totalMeans,{menu:8,location:8.5,conto:8.5});assert.equal(a.means.menu,26/3);
  assert.equal(a.cost,20);assert.equal(a.value,.6);assert.equal(a.ratedVisits,2);assert.equal(a.ratioVisits,1);
  assert.equal(rows[1].score,0);assert.equal(rows[1].value,0);
  assert.equal(visitTotal(a.visits[0]),null);
  const json=JSON.stringify(rows);assert(!json.includes('secret'));assert(!json.includes('NON PUBBLICO'));assert(!json.includes('organizer_id'));assert(!json.includes('ballots'));
  assert.throws(()=>parseGuide({format:'other',restaurants:[]}));
  assert.deepEqual(filterRestaurants(rows,{q:'edera',category:'Osteria',price:'low'}).map(r=>r.id),[ids[0]]);
  assert.deepEqual(filterRestaurants(rows,{price:'mid',sort:'cost'}).map(r=>r.id),[ids[1]]);
  assert.deepEqual(annualTrends(rows).map(r=>[r.year,r.count,r.cost]),[['2023',1,40],['2025',1,30],['2026',2,10]]);
});
test('endpoint pubblico anonimo: nessun token, cookie, login o snapshot privato',async()=>{
  const old=globalThis.fetch;
  globalThis.fetch=async (url,options)=>{
    assert(url.endsWith('/rest/v1/rpc/garcon_public_guide'));
    assert.equal(options.credentials,'omit');assert.equal(options.cache,'no-store');assert.equal(options.method,'POST');
    assert.equal(options.headers.Authorization,undefined);assert.equal(options.body,'{}');
    return {ok:true,json:async()=>source};
  };
  try{assert.equal((await fetchGuide()).length,2);globalThis.fetch=async()=>({ok:false});await assert.rejects(fetchGuide());}
  finally{globalThis.fetch=old;}
});
test('guida separata dal client privato e dalla cache offline',async()=>{
  const js=await readFile(new URL('../guida/guide.js',import.meta.url),'utf8'),data=await readFile(new URL('../guida/guide-data.js',import.meta.url),'utf8');
  assert(!/from ['"].*(api|store|app)\.js['"]/.test(js+'\n'+data));assert(!/localStorage|indexedDB|sessionStorage|garcon_snapshot|garcon_submit_ballot/.test(js+data));
  const html=await readFile(new URL('../guida/index.html',import.meta.url),'utf8'),sw=await readFile(new URL('../sw.js',import.meta.url),'utf8');
  assert(html.includes('form-action'));assert(html.includes('script-src'));assert(sw.includes("new URL('guida/',self.registration.scope)"));
});

test('pagine pubbliche: rendering simulato, classifiche, scheda, confronto, rimozione e nota',async()=>{
  const vm=await import('node:vm');
  const guide=await import('../guida/guide-data.js');
  const charts=await import('../charts.js');
  let payload=parseGuide(source),calls=0;
  const root={innerHTML:'',addEventListener(){}},location={hash:'#ristoranti'};
  const context=vm.createContext({
    document:{querySelector:()=>root,getElementById:()=>null,addEventListener(){},hidden:false},
    window:{addEventListener(){},scrollTo(){}},location,AbortController,setTimeout,clearTimeout,setInterval:()=>0,alert:()=>{},console
  });
  const code=(await readFile(new URL('../guida/guide.js',import.meta.url),'utf8'))+'\nexport {render,refresh,state};';
  const module=new vm.SourceTextModule(code,{context});
  const dependencies={'./guide-data.js':{...guide,fetchGuide:async()=>{calls++;return payload;}},'../charts.js':charts};
  await module.link(specifier=>{const dep=dependencies[specifier];return new vm.SyntheticModule(Object.keys(dep),function(){for(const k of Object.keys(dep))this.setExport(k,dep[k]);},{context});});
  await module.evaluate();
  const {render,refresh,state}=module.namespace;
  await refresh();
  assert(calls>0);
  assert(root.innerHTML.includes('Osteria Èdera'));assert(root.innerHTML.includes('opinioni personali'));assert(!root.innerHTML.includes('NON PUBBLICO'));assert(!root.innerHTML.includes('secret'));
  assert(root.innerHTML.includes('Cerca'));
  location.hash='#ristorante/'+ids[0];render();assert(root.innerHTML.includes('Storico delle visite'));assert(root.innerHTML.includes('Cerca su Google Maps'));assert(root.innerHTML.includes('Andamento delle visite'));assert(root.innerHTML.includes('N/D'));
  location.hash='#classifiche';state.metric='value';render();assert(root.innerHTML.includes('Qualità / prezzo'));assert(root.innerHTML.includes('0,6 pt/€'));
  location.hash='#statistiche';render();assert(root.innerHTML.includes('Numero di visite'));assert(root.innerHTML.includes('Dettaglio annuale'));
  location.hash='#chi-siamo';render();assert(root.innerHTML.includes('non costituiscono giudizi professionali'));
  state.selected.add(ids[0]);state.selected.add(ids[1]);location.hash='#confronto';render();assert(root.innerHTML.includes('Confronto completo'));
  // An unpublished venue disappears from the next successful retrieval.
  payload=payload.filter(r=>r.id!==ids[0]);await refresh();
  location.hash='#ristorante/'+ids[0];render();assert(root.innerHTML.includes('Ristorante non disponibile'));assert(!root.innerHTML.includes('Osteria Èdera'));
});
