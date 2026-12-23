import test from 'node:test';
import assert from 'node:assert/strict';
import {makeBackup,publishedWorkbook} from '../export.js';
import {filterArchive,additionalStats} from '../stats.js';
import {DEFAULT_CRITERIA} from '../domain.js';
const mid='a',d={id:'d',year:2026,dinner_date:'2026-04-04',restaurant_name:'=1+1',organizer_id:mid,driver_id:mid,theme:'Pesce',cost_per_person:20,published_at:'2026-04-05',attendees:[{member_id:mid,received:true}],criteria:DEFAULT_CRITERIA,published_ballots:[{member_id:mid,scores:{menu:0,location:8,conto:10,tema:1,aperitivo:2,presenza_scenica:null}}],my_ballot:{scores:{secret:41}}};
const data={catalog:{members:[{id:mid,display_name:'Marco',enabled:true,auth_user_id:'secret id'}],restaurants:[],seasons:[],season_members:[]},dinners:[d,{...d,id:'open',published_at:null,restaurant_name:'UNPUBLISHED',published_ballots:[{member_id:mid,scores:{secret:101}}]}],notes:['secret notes']};
test('backup contiene solo cene pubblicate, niente credenziali, bozze o note',()=>{
  const b=makeBackup(data),json=JSON.stringify(b);assert.equal(b.dinners.length,1);assert.equal(b.omitted_open_count,1);assert.equal(b.dinners[0].published_ballots[0].scores.menu,0);assert.ok(!json.includes('secret'));assert.ok(!json.includes('UNPUBLISHED'));assert.equal(b.dinners[0].published_ballots[0].scores.presenza_scenica,null);
});
test('Excel ZIP: celle testo, esclusione voti non pubblicati',()=>{
  const x=publishedWorkbook(data),s=new TextDecoder().decode(x);
  assert.equal(new DataView(x.buffer).getUint32(0,true),0x04034b50);
  assert.ok(s.includes('<t xml:space="preserve">=1+1</t>'));assert.ok(!s.includes('<f>'));assert.ok(!s.includes('UNPUBLISHED'));assert.ok(!s.includes('secret'));assert.ok(s.includes('<v>0</v>'));
});
test('filtri su costi, voti e cene pubblicate',()=>{
  assert.equal(filterArchive(data.dinners,{maxCost:20,minScore:18,theme:'Pesce',year:'2026'}).length,1);
  assert.equal(filterArchive(data.dinners,{minScore:19}).length,0);
  assert.equal(filterArchive(data.dinners,{minCost:20.01}).length,0);
});
test('statistiche: zero vale, N/D e cene aperte esclusi',()=>{
  assert.equal(additionalStats(data,'voters')[0].value,6);assert.equal(additionalStats(data,'drivers')[0].value,1);assert.equal(additionalStats(data,'value')[0].value,.9);assert.equal(additionalStats(data,'year-cost')[0].value,20);
});
