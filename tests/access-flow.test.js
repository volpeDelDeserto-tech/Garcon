import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import * as domain from '../domain.js';
import * as exportsModule from '../export.js';
import * as stats from '../stats.js';
import * as updates from '../updates.js';
import * as charts from '../charts.js';
import {CONFIG} from '../config.js';

test('flusso registrazione, approvazione, protezione archivio e ripristino password (DOM e API simulati)',async()=>{
  const admin={id:'a',display_name:'Andrea',is_admin:true,enabled:true,linked:true};
  const member={id:'historical-b',display_name:'Marco',is_admin:false,enabled:true,linked:false};
  const req={id:'auth-b',email:'marco@example.test',display_name:'Marco',verified:true,rejected:false};
  let session=null,registered=false,approved=false,rejected=false,changed=false,revoked=false,resend=false,recovered=false,unauthorizedSnapshots=0,personalChanged=false;
  let cache=new Map(),guidePublished=false;
  const auth={
    session:()=>session,
    clear:()=>{session=null;},
    changePassword:async(current,password)=>{assert.equal(session.user.id,req.id);if(current!=='test1234')throw new Error('La password attuale non è corretta.');assert.equal(password,'personal-new1234');personalChanged=true;return {revoked:true};},
    logout:async()=>{session=null;},
    signup:async(email,password,name)=>{assert.equal(email,req.email);assert.equal(name,'Marco');assert.equal(password,'test1234');registered=true;},
    resendConfirmation:async(email)=>{assert.equal(email,req.email);resend=true;},
    recover:async(email,url)=>{assert.equal(email,req.email);assert.equal(url,CONFIG.webUrl);recovered=true;},
    setRecoveredPassword:async(password,token)=>{assert.equal(password,'new-test1234');assert.equal(token,'mock-recovery');changed=true;},
    endRecovery:async(token)=>{assert.equal(token,'mock-recovery');revoked=true;},
    login:async(email,password)=>{assert.equal(password,email===req.email&&personalChanged?'personal-new1234':'test1234');session={user:{id:email===req.email?req.id:'auth-a',email}};}
  };
  const rpc=async(name,args)=>{
    const isAdmin=session?.user.id==='auth-a';
    if(name==='garcon_access_status')return isAdmin?{status:'approved',profile:admin}:approved?{status:'approved',profile:member}:{status:rejected?'rejected':'pending'};
    if(name==='garcon_snapshot'){
      if(!isAdmin&&!approved){unauthorizedSnapshots++;throw new Error('dati riservati');}
      return {catalog:{members:[admin,member],seasons:[],season_members:[],restaurants:[]},dinners:[]};
    }
    assert(isAdmin,'solo admin');
    if(name==='garcon_admin_guide_list')return [{id:'r1',name:'Trattoria prova',original_location:'Verona',enabled:guidePublished,public_name:'Trattoria prova',locality:'Verona',category:'Osteria',eligible_visits:1,published_visits:1}];
    if(name==='garcon_admin_guide_save'){assert.equal(args.p_restaurant_id,'r1');assert.equal(args.p_public_name,'Trattoria prova');assert.equal(args.p_category,'Osteria');guidePublished=args.p_enabled;return null;}
    if(name==='garcon_admin_member_list')return [admin,{...member,linked:approved}];
    if(name==='garcon_admin_registration_list')return registered&&!approved?[{...req,rejected}]:[];
    if(name==='garcon_admin_reject_registration'){assert.equal(args.p_auth_user_id,req.id);rejected=true;return null;}
    if(name==='garcon_admin_approve_registration'){assert.equal(args.p_auth_user_id,req.id);assert.equal(args.p_member_id,member.id);approved=true;return member.id;}
    throw new Error('RPC inattesa: '+name);
  };
  const storage={get:async k=>cache.get(k),put:async(k,v)=>{cache.set(k,v);},del:async k=>{cache.delete(k);}};
  const listeners={};const root={innerHTML:'',addEventListener(name,fn){listeners[name]=fn;}};
  const document={querySelector:s=>s==='#app'?root:null,addEventListener(){},hidden:false};
  const context=vm.createContext({document,window:{addEventListener(){},scrollTo(){}},navigator:{onLine:true},location:{hash:'',pathname:'/',search:'',href:CONFIG.webUrl},history:{replaceState(){}},confirm:()=>true,alert:()=>{},setInterval:()=>0,URL,URLSearchParams,console,structuredClone});
  const code=(await readFile(new URL('../app.js',import.meta.url),'utf8'))+'\nexport {S,submitForm,sync,render,loadAdminUsers};';
  const module=new vm.SourceTextModule(code,{context,identifier:'app.js'});
  const dependencies={'./api.js':{auth,rpc,ApiError:Error},'./store.js':storage,'./config.js':{CONFIG},'./domain.js':domain,'./export.js':exportsModule,'./stats.js':stats,'./updates.js':updates,'./charts.js':charts};
  await module.link(specifier=>{
    const dep=dependencies[specifier];assert(dep,specifier);
    return new vm.SyntheticModule(Object.keys(dep),function(){for(const key of Object.keys(dep))this.setExport(key,dep[key]);},{context,identifier:specifier});
  });
  await module.evaluate();
  const {S,submitForm,sync,render,loadAdminUsers}=module.namespace;
  const form=(id,fields={},dataset={})=>({id,dataset,elements:Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,{value:v}])),querySelector:()=>({innerHTML:''})});
  await submitForm(form('register-form',{name:'Marco',email:req.email,password:'test1234',confirm:'test1234'}));
  assert(registered);assert(root.innerHTML.includes('Controlla la tua e-mail'));
  await submitForm(form('resend-form',{email:req.email}));assert(resend);
  S.loginMode='login';
  await submitForm(form('login-form',{email:req.email,password:'test1234'}));
  assert.equal(S.me,null);assert(root.innerHTML.includes('In attesa di approvazione'));assert(!root.innerHTML.includes('class="home-shell"'));assert(!root.innerHTML.includes('data-page="archive"'));
  rejected=true;await sync();assert(root.innerHTML.includes('Richiesta non approvata'));
  await auth.logout();S.me=null;
  await submitForm(form('login-form',{email:'andrea@example.test',password:'test1234'}));
  assert.equal(S.me.id,admin.id);await loadAdminUsers();S.page='members';render();assert(root.innerHTML.includes('Approva comunque'));
  await submitForm(form('',{member:member.id,name:'Marco'},{form:'approve',id:req.id}));assert(approved);
  // Accesso amministrativo alla guida, esplicito opt-in e revoca.
  const guideClick=(action,props={})=>listeners.click({target:{closest:()=>({dataset:{action,...props},disabled:false})}});
  await guideClick('nav',{page:'home'});await guideClick('nav',{page:'settings'});
  assert(root.innerHTML.includes('Guida pubblica'));
  await guideClick('guide-admin');assert.equal(S.page,'guide-admin');assert(root.innerHTML.includes('Privato'));
  await guideClick('guide-edit',{id:'r1'});assert.equal(S.page,'guide-edit');assert(root.innerHTML.includes('Mostra nella guida pubblica'));
  const gf=form('guide-form',{name:'Trattoria prova',locality:'Verona',category:'Osteria',enabled:''});
  gf.elements.enabled.checked=true;await submitForm(gf);assert(guidePublished);assert.equal(S.page,'guide-admin');assert(root.innerHTML.includes('1 ristorante visibile'));
  await guideClick('guide-edit',{id:'r1'});gf.elements.enabled.checked=false;await submitForm(gf);assert(!guidePublished);assert(root.innerHTML.includes('Privato'));
  await auth.logout();S.me=null;
  await submitForm(form('login-form',{email:req.email,password:'test1234'}));
  assert.equal(S.me.id,member.id);assert(root.innerHTML.includes('Ciao, Marco.'));assert.equal(unauthorizedSnapshots,0);
  assert(root.innerHTML.includes('home-shell'));assert(root.innerHTML.includes('Valuta ristorante'));
  assert(!root.innerHTML.includes('Dopo la cena'));assert.equal((root.innerHTML.match(/class="home-tile"/g)||[]).length,4);
  await guideClick('nav',{page:'settings'});assert(!root.innerHTML.includes('data-action="guide-admin"'));await guideClick('nav',{page:'home'});
  await assert.rejects(submitForm(form('guide-form',{name:'Non autorizzato'})),/amministratore/);
  // All five Home menus still reach their real app pages.
  for(const [page,label] of [['after','Valuta ristorante'],['archive','Archivio ristoranti'],['stats','Statistiche'],['notes','Note personali'],['settings','Impostazioni']]){
    assert(root.innerHTML.includes('data-page="'+page+'"'));
    await listeners.click({target:{closest:()=>({dataset:{action:'nav',page},disabled:false})}});
    assert.equal(S.page,page);assert(root.innerHTML.includes('<h1>'+label+'</h1>'));
    await listeners.click({target:{closest:()=>({dataset:{action:'nav',page:'home'},disabled:false})}});
  }
  // Update panel support and footer action are retained on the redesigned home.
  assert(root.innerHTML.includes('id="sync-status"'));assert(root.innerHTML.includes('data-action="sync"'));
  S.me={...member,display_name:'<Nome & prova>'};render();assert(root.innerHTML.includes('Ciao, &lt;Nome &amp; prova&gt;.'));S.me=member;render();

  // Statistiche e dettaglio: il ritorno segue davvero la cronologia in-app.
  S.data.dinners=[{id:'d1',restaurant_id:'r1',restaurant_name:'Trattoria prova',year:2026,dinner_date:'2026-04-04',organizer_id:member.id,driver_id:member.id,published_at:'2026-04-05',cost_per_person:40,split_count:4,criteria:domain.DEFAULT_CRITERIA,attendees:[{member_id:member.id,display_name:'Marco',received:true}],published_ballots:[{member_id:member.id,scores:{menu:8,location:9,conto:7,tema:1,aperitivo:2,presenza_scenica:null}}],my_ballot:null}];
  const click=(action,props={})=>listeners.click({target:{closest:()=>({dataset:{action,...props},disabled:false})}});
  await click('nav',{page:'stats'});
  await click('stat',{id:'ranking:restaurants:total'});
  assert.equal(S.page,'stat');assert(root.innerHTML.includes('24 / 30'));assert(root.innerHTML.includes('Come si calcola'));assert(root.innerHTML.includes('id="stat-chart"'));assert(root.innerHTML.includes('Trattoria prova'));
  await click('rank-mode',{id:'ranking:restaurants:menu'});assert(root.innerHTML.includes('8 / 10'));
  await click('back');assert.equal(S.page,'stats');
  await click('stat',{id:'annual'});await click('annual-year',{year:'2026'});assert.equal(S.id,'year:2026');await click('back');assert.equal(S.id,'annual');await click('back');assert.equal(S.page,'stats');
  await click('stat',{id:'value'});assert(root.innerHTML.includes('Punteggio storico ÷ costo a persona'));assert(root.innerHTML.includes('0,6 pt/€'));await click('back');assert.equal(S.page,'stats');
  for(const id of ['core-trend','spese','year-cost','anni','voters','criteria','drivers','attendance','organizers','ranking:visits:total']){
    await click('stat',{id});assert(root.innerHTML.includes('Come si calcola'),id);assert(root.innerHTML.includes('id="stat-chart"'),id);await click('back');assert.equal(S.page,'stats');
  }
  await click('stat',{id:'ranking:restaurants:total'});await click('stat',{id:'restaurant:id:r1'});assert.equal(S.id,'restaurant:id:r1');
  await click('dinner',{id:'d1'});assert.equal(S.page,'dinner');
  await click('back');assert.equal(S.id,'restaurant:id:r1');await click('back');assert.equal(S.id,'ranking:restaurants:total');await click('back');assert.equal(S.page,'stats');await click('back');assert.equal(S.page,'home');

  // Logout in Home e cambio password senza invio di e-mail.
  assert(root.innerHTML.includes('data-action="logout"'));
  await click('nav',{page:'settings'});assert(root.innerHTML.includes('Cambia password'));assert(root.innerHTML.includes('Esci (logout)'));
  await click('change-password');assert.equal(S.page,'change-password');assert(root.innerHTML.includes('Password attuale'));assert(root.innerHTML.includes('Conferma nuova password'));
  await click('back');assert.equal(S.page,'settings');await click('change-password');
  const pwd=(current,password,confirm)=>form('change-password-form',{current,password,confirm});
  await assert.rejects(submitForm(pwd('test1234','personal-new1234','mismatch')),/non coincidono/);
  context.navigator.onLine=false;await assert.rejects(submitForm(pwd('test1234','personal-new1234','personal-new1234')),/Internet/);context.navigator.onLine=true;
  await assert.rejects(submitForm(pwd('wrong','personal-new1234','personal-new1234')),/non è corretta/);assert(session);assert.equal(S.me.id,member.id);assert(!personalChanged);
  const localKey='user:'+req.id+':';
  const draft={d1:{menu:{raw:'7,125',nd:false}}},pending={d1:{scores:{menu:7.125},revision:0,error:'mock pending'}},notes=[{id:'p',text:'Personale'}];
  S.drafts=draft;S.pending=pending;S.notes=notes;
  cache.set(localKey+'drafts',draft);cache.set(localKey+'pending',pending);cache.set(localKey+'notes',notes);
  await submitForm(pwd('test1234','personal-new1234','personal-new1234'));
  assert(personalChanged);assert.equal(session,null);assert.equal(S.me,null);assert(root.innerHTML.includes('Password aggiornata.'));
  assert.equal(cache.has(localKey+'snapshot'),false);assert.equal(cache.has(localKey+'profile'),false);
  assert.deepEqual(cache.get(localKey+'drafts'),draft);assert.deepEqual(cache.get(localKey+'pending'),pending);assert.deepEqual(cache.get(localKey+'notes'),notes);
  await submitForm(form('login-form',{email:req.email,password:'personal-new1234'}));assert.equal(S.me.id,member.id);assert.equal(S.notes.length,1);assert.equal(S.pending.d1.scores.menu,7.125);
  assert(root.innerHTML.includes('data-action="logout"'));context.confirm=()=>false;await click('logout');assert(session);
  context.confirm=()=>true;context.navigator.onLine=false;await click('logout');assert.equal(session,null);assert.equal(S.me,null);assert(root.innerHTML.includes('Disconnessione effettuata.'));
  assert.deepEqual(cache.get(localKey+'drafts'),draft);assert.deepEqual(cache.get(localKey+'pending'),pending);assert.deepEqual(cache.get(localKey+'notes'),notes);
  context.navigator.onLine=true;
  await submitForm(form('login-form',{email:'andrea@example.test',password:'test1234'}));assert.equal(S.me.id,admin.id);assert.equal(S.notes.length,0);assert.equal(Object.keys(S.pending).length,0);
  await click('logout');
  await submitForm(form('login-form',{email:req.email,password:'personal-new1234'}));assert.equal(S.notes.length,1);assert.equal(S.pending.d1.scores.menu,7.125);
  await click('logout');S.loginMode='recover';
  await submitForm(form('recover-form',{email:req.email}));assert(recovered);
  S.recoveryToken='mock-recovery';render();assert(root.innerHTML.includes('Nuova password'));
  await submitForm(form('reset-form',{password:'new-test1234',confirm:'new-test1234'}));assert(changed&&revoked);assert.equal(S.recoveryToken,null);assert(root.innerHTML.includes('Password aggiornata.'));
});
