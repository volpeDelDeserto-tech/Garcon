import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_CRITERIA,parseScore,money,mean,historicalScore,safeSnapshot} from '../domain.js';
test('decimali italiani e zero',()=>{
  const c=DEFAULT_CRITERIA[0];assert.equal(parseScore('7,525',c),7.525);assert.equal(parseScore('0',c),0);assert.equal(parseScore('',c,true),null);
  for(const v of ['','10,001','3,1234','-1','abc','5e0'])assert.throws(()=>parseScore(v,c));
});
test('sì no e aperitivo interi',()=>{
  const theme=DEFAULT_CRITERIA[3],aper=DEFAULT_CRITERIA[4];assert.equal(parseScore('0',theme),0);assert.equal(parseScore('2',aper),2);assert.throws(()=>parseScore('1,5',aper));assert.throws(()=>parseScore('2',theme));
});
test('medie escludono null ma non zero',()=>{assert.equal(mean([0,null,10]),5);assert.equal(mean([null]),null);});
test('classifica storica non dipende dal numero di presenti',()=>{
  let d={published_at:'2026-01-01',published_ballots:[{scores:{menu:10,location:0,conto:8}},{scores:{menu:8,location:null,conto:6}}]};
  assert.equal(historicalScore(d),16);assert.equal(historicalScore({...d,published_at:null}),null);
});
test('snapshot non conserva schede altrui prima dello sblocco',()=>{
  const input={catalog:{},dinners:[{published_at:null,published_ballots:[{scores:{menu:8}}]},{published_at:'2026-01-01',published_ballots:[{scores:{menu:9}}]}]};
  assert.deepEqual(safeSnapshot(input).dinners[0].published_ballots,[]);assert.equal(safeSnapshot(input).dinners[1].published_ballots.length,1);
});
test('costi con virgola, null e zero',()=>{assert.equal(money('45,25'),45.25);assert.equal(money(''),null);assert.equal(money('0'),0);assert.throws(()=>money('12,345'));});
test('totale annuale secondo somma, media, soglia e peso',async()=>{
  const {annualScore}=await import('../domain.js');
  const d={published_at:'2026-01-01',criteria:DEFAULT_CRITERIA,published_ballots:[
    {scores:{menu:8,location:7,conto:6,tema:1,aperitivo:2,presenza_scenica:null}},
    {scores:{menu:9,location:8,conto:7,tema:1,aperitivo:0,presenza_scenica:5}}]};
  assert.equal(annualScore(d),56); // 45+5+1+5
  assert.equal(annualScore({...d,published_at:null}),null);
});
