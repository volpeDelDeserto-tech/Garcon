import {test} from 'node:test';
import assert from 'node:assert/strict';
import {historicalRanking,yearlyCommonTrends,yearlyDinnerCounts,yearlyCosts,additionalStats,rankPositions} from '../stats.js';
import {DEFAULT_CRITERIA} from '../domain.js';
import {mountChart,niceMax,scaleTicks} from '../charts.js';
const dinner=(id,restaurant_id,year,cost,ballots,published=true)=>({
  id,restaurant_id,restaurant_name:restaurant_id,year,dinner_date:year+'-01-01',
  cost_per_person:cost,published_at:published?'2026-01-01':null,criteria:DEFAULT_CRITERIA,
  published_ballots:ballots.map(([menu,location,conto])=>({scores:{menu,location,conto}}))
});
const snapshot={catalog:{restaurants:[],members:[]},dinners:[
  dinner('a1','A',2023,40,[[8,6,5],[10,8,7]]),
  dinner('a2','A',2025,0,[[7,9,10]]),
  dinner('a3','A',2026,20,[[10,null,0]]),
  dinner('b1','B',2024,60,[[8,8,8]]),
  dinner('c1','C',2026,20,[[0,0,0]]),
  dinner('d1','D',2026,1,[[10,10,10]],false)
]};
test('classifica assoluta: visite a peso uguale, solo criteri comuni e dati pubblicati',()=>{
  const rows=rankPositions(historicalRanking(snapshot));
  assert.deepEqual(rows.map(r=>[r.label,r.value,r.position,r.visits,r.totalVisits]),[['A',24,1,2,3],['B',24,1,1,1],['C',0,3,1,1]]);
  assert.deepEqual(rows[0].means,{menu:8,location:8,conto:8});
  assert.deepEqual(historicalRanking(snapshot,'total','visits').map(r=>[r.id,r.value]),[['a2',26],['b1',24],['a1',22],['c1',0]]);
  assert.equal(historicalRanking(snapshot,'menu').find(r=>r.label==='A').value,26/3);
  assert.equal(historicalRanking(snapshot,'conto').find(r=>r.label==='A').value,16/3);
  assert.equal(historicalRanking(snapshot,'location').find(r=>r.label==='A').value,8);
});
test('andamenti e qualità/prezzo: N/D, costo zero, assenti e voto zero',()=>{
  const trend=yearlyCommonTrends(snapshot);
  assert.deepEqual(trend.map(r=>r.year),[2023,2024,2025,2026]);
  assert.deepEqual(trend[3].means,{menu:5,location:0,conto:0});
  assert.deepEqual(yearlyDinnerCounts(snapshot).map(r=>r.value),[1,1,1,2]);
  assert.deepEqual(yearlyCosts(snapshot).map(r=>r.value),[40,60,0,20]);
  assert.deepEqual(additionalStats(snapshot,'value').map(r=>[r.id,r.value]),[['a1',.55],['b1',.4],['c1',0]]);
});
test('grafici locali: scale, barre, segmenti, linee con dati mancanti e colonne',()=>{
  assert.equal(niceMax(.38),.5);assert.equal(niceMax(0),1);
  assert.deepEqual(scaleTicks(1,4,true),[0,1]);
  assert.deepEqual(scaleTicks(10),[0,2.5,5,7.5,10]);
  const ops=[];
  const ctx=Object.fromEntries(['setTransform','clearRect','fillRect','beginPath','stroke','moveTo','lineTo','arc','fill','fillText'].map(k=>[k,(...args)=>{assert(args.filter(v=>typeof v==='number').every(Number.isFinite));ops.push(k);}]));
  ctx.measureText=s=>({width:String(s).length*6});
  const canvas={parentElement:{clientWidth:320},getContext:()=>ctx};
  for(const spec of [{type:'bars',rows:[{label:'Ristorante lungo da troncare',value:24,segments:[8,8,8]},{label:'Zero',value:0}],max:30},{type:'bars',rows:[{label:'A',value:.5}],max:1},{type:'line',labels:['2023','2024','2025'],series:[{values:[8,null,5]},{values:[9,7,0]}],max:10},{type:'columns',labels:['2023','2024'],series:[{values:[1,0]}],integer:true,max:1}]){
    ops.length=0;const dispose=mountChart(canvas,spec);
    assert(canvas.width>0&&canvas.height>0);assert(ops.includes('fillText'));assert(ops.includes(spec.type==='line'?'arc':'fillRect'));dispose();
  }
});
