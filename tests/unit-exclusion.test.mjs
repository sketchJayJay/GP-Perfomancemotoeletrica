import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync,readdirSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID,randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {build} from 'esbuild';
import {emptyData,demoAction} from '../lib/domain.ts';
import {validate} from '../lib/validation.ts';
import {monthlyResult} from '../lib/monthly.ts';

const compiled=await build({stdin:{contents:"export {Database} from './lib/runtime.ts';export {bikeStatements} from './lib/bikes-server.ts';export {unitExclusionStatements} from './lib/unit-exclusion-server.ts';export {lotExclusionStatements} from './lib/lot-exclusion-server.ts';export {LotBook} from './lib/lot-stock.ts';",resolveDir:process.cwd(),sourcefile:'unit-exclusion-test-entry.ts'},bundle:true,platform:'node',format:'esm',target:'node24',write:false});
const {Database,bikeStatements,unitExclusionStatements,lotExclusionStatements,LotBook}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const date='2026-11-13',scope='gp-store',stamp=date+'T12:00:00Z';
const lotDraft={code:'LOTE EXCLUSÃO',supplier:'Fornecedor fictício',carrier:'Transporte fictício',receivedDate:date,notes:''};
const unitDraft={newModel:{name:'Moto de teste',color:'Preta',brand:''},chassis:'TESTE-EXCLUSAO-01',condition:'used',price:800000,unitCost:100000,image:'/images/catalogo/tank-cinza.jpg',odometer:1250,year:2024,date,notes:'Unidade fictícia',registerPayment:false,payment:'Pix'};
let proc,base,cookie='',adminPassword='';
async function boot(dir,seed=false){
 proc=spawn(process.execPath,['build/server.mjs'],{cwd:process.cwd(),env:{...process.env,DATA_DIR:dir,PORT:'0',HOST:'127.0.0.1',PUBLIC_URL:'',SEED_GP_BIKES:seed?'1':'0',DISABLE_SCHEDULER:'1',ZAPI_INSTANCE_ID:'',ZAPI_TOKEN:'',ZAPI_CLIENT_TOKEN:'',ADMIN_USERNAME:'',ADMIN_PASSWORD:''},stdio:['ignore','pipe','pipe']});
 let log='';await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Servidor não iniciou: '+log)),15000);proc.stdout.on('data',chunk=>{log+=chunk;const match=log.match(/pronta na porta (\d+)/);if(match){base='http://127.0.0.1:'+match[1];clearTimeout(timer);resolve();}});proc.stderr.on('data',chunk=>{log+=chunk;});proc.once('exit',code=>{clearTimeout(timer);reject(Error('Servidor encerrou '+code+': '+log));});});
}
async function stop(){const p=proc;proc=null;if(!p||p.exitCode!==null)return;await new Promise(resolve=>{p.once('exit',resolve);p.kill('SIGTERM');});}
async function api(path,body){const r=await fetch(base+path,{method:body?'POST':'GET',headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {r,j:await r.json()};}
const action=(action,payload,requestId=randomUUID())=>api('/api/action',{action,payload,requestId});
const data=async()=>(await api('/api/data')).j;
async function setup(){adminPassword=randomBytes(20).toString('base64url');const r=await api('/api/auth/setup',{username:'teste',password:adminPassword});assert.equal(r.r.status,200);cookie=r.r.headers.get('set-cookie').split(';')[0];}
async function ok(name,payload,key){const r=await action(name,payload,key);assert.equal(r.r.status,200,JSON.stringify(r.j));return r.j.id;}
function reconciles(d){for(const m of d.models)assert.equal(m.stock,d.bikeUnits.filter(u=>u.modelId===m.id&&u.status==='available').length);for(const b of d.stockLotBalances)assert.equal(b.quantity,d.bikeUnits.filter(u=>u.modelId===b.modelId&&u.lotId===b.lotId&&u.status==='available').length);}
const requestFor=(d,id)=>({id,revision:d.bikeUnits.find(u=>u.id===id).revision});
const unitEdit=u=>({id:u.id,revision:u.revision,modelId:u.modelId,lotId:u.lotId,chassis:u.chassis,condition:u.condition,price:u.price,unitCost:u.unitCost,image:u.image,odometer:u.odometer,year:u.year,date:u.receivedDate,notes:u.notes,registerPayment:false,payment:'Pix'});

const lotRequest=(d,id)=>({id,revision:d.stockLots.find(l=>l.id===id).revision});
const saleFor=(u,customerId)=>({unitId:u.id,modelId:u.modelId,lotId:u.lotId,customerId,quantity:1,unitPrice:u.price,discount:0,paid:u.price,payment:'Pix',date,dueDate:'',chassis:u.chassis,notes:''});
const client={name:'Cliente fictício',phone:'',document:'',birthday:'',email:'',city:'',address:'',notes:'',consent:0};
const identities=d=>d.bikeUnits.map(({id,modelId,lotId,chassis,unitCost,image,odometer,year,condition,price,notes,sourceKey})=>({id,modelId,lotId,chassis,unitCost,image,odometer,year,condition,price,notes,sourceKey})).sort((a,b)=>a.id.localeCompare(b.id));

test('excluir somente uma moto é idempotente, reconcilia estoque e preserva identificação, despesas e caixa',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'gp-delete-unit-'));cookie='';
 try{
  await boot(dir);await setup();const lotId=await ok('stockLot',lotDraft),otherLot=await ok('stockLot',{...lotDraft,code:'OUTRO LOTE'});
  const unitId=await ok('stockUnit',{...unitDraft,lotId});let d=await data();const modelId=d.bikeUnits.find(u=>u.id===unitId).modelId;
  const other=await ok('stockUnit',{...unitDraft,newModel:undefined,modelId,lotId,chassis:'TESTE-MANTER-02',unitCost:200000});
  await ok('stockUnit',{...unitDraft,newModel:undefined,modelId,lotId:otherLot,chassis:'TESTE-OUTRO-LOTE'});
  for(const link of [{unitId,lotId:null},{unitId:null,lotId}])await ok('expense',{...link,description:'Montagem de teste',category:'Montagem',payee:'Montador fictício',purchaseId:null,saleId:null,quantity:1,unitAmount:5500,paid:1500,date,dueDate:'2026-12-15',notes:'Despesa preservada',payment:'Pix',paymentDate:date});
  const before=await data(),request=requestFor(before,unitId),key=randomUUID();
  assert.equal(await ok('deleteUnit',request,key),unitId);assert.equal(await ok('deleteUnit',request,key),unitId);
  d=await data();const u=d.bikeUnits.find(u=>u.id===unitId);assert.equal(u.status,'out');assert.ok(u.deletedAt);assert.equal(u.excludedWithLot,0);assert.equal(d.bikeUnits.find(u=>u.id===other).status,'available');assert.equal(d.stockLots.find(l=>l.id===lotId).deletedAt,'');assert.equal(d.models.find(m=>m.id===modelId).stock,2);assert.ok(d.stockLots.find(l=>l.id===lotId).revision>before.stockLots.find(l=>l.id===lotId).revision);reconciles(d);
  assert.deepEqual(identities(d),identities(before));assert.deepEqual(d.expenses,before.expenses);assert.deepEqual(d.ledger,before.ledger);assert.equal(monthlyResult(d,'2026-11').result,monthlyResult(before,'2026-11').result);assert.equal(d.movements.filter(m=>m.kind==='exclusao_moto').length,1);assert.equal(d.movements.find(m=>m.kind==='exclusao_moto').unitCost,unitDraft.unitCost);
  for(const [name,payload] of [['deleteUnit',requestFor(d,unitId)],['restoreUnit',request],['stockUnit',unitEdit(u)],['stockUnit',{...unitDraft,lotId,newModel:undefined,modelId}],['movement',{unitId,lotId,modelId,kind:'saida',quantity:1,unitCost:100000,date,reference:'Não pode sair de novo',notes:'',registerPayment:false,payment:'Pix'}]])assert.equal((await action(name,payload)).r.status,400,name);
  const restore=requestFor(d,unitId),restoreKey=randomUUID();assert.equal(await ok('restoreUnit',restore,restoreKey),unitId);assert.equal(await ok('restoreUnit',restore,restoreKey),unitId);d=await data();assert.equal(d.bikeUnits.find(u=>u.id===unitId).status,'available');assert.equal(d.bikeUnits.find(u=>u.id===unitId).deletedAt,'');assert.equal(d.models.find(m=>m.id===modelId).stock,3);assert.deepEqual(d.expenses,before.expenses);assert.deepEqual(d.ledger,before.ledger);assert.deepEqual(identities(d),identities(before));assert.equal(d.movements.filter(m=>m.kind==='restauracao_moto').length,1);reconciles(d);
 }finally{await stop();rmSync(dir,{recursive:true,force:true});}
});

test('venda ativa protege sua moto mas permite excluir outra unidade do mesmo lote; cancelamento mantém histórico',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'gp-delete-unit-sale-'));cookie='';
 try{
  await boot(dir);await setup();const lotId=await ok('stockLot',lotDraft),u1=await ok('stockUnit',{...unitDraft,lotId});let d=await data();const sold=d.bikeUnits.find(u=>u.id===u1),u2=await ok('stockUnit',{...unitDraft,lotId,newModel:undefined,modelId:sold.modelId,chassis:'TESTE-MOTO-EXCLUIR'}),customerId=await ok('customer',client);
  const saleId=await ok('sale',saleFor(sold,customerId));d=await data();const before=d;
  const blocked=await action('deleteUnit',requestFor(d,u1));assert.equal(blocked.r.status,400);assert.match(blocked.j.error,/venda ativa/);
  await ok('deleteUnit',requestFor(d,u2));d=await data();assert.deepEqual(d.sales,before.sales);assert.deepEqual(d.saleUnits,before.saleUnits);assert.deepEqual(d.saleLots,before.saleLots);assert.deepEqual(d.ledger,before.ledger);assert.equal((await action('sale',saleFor(d.bikeUnits.find(u=>u.id===u2),customerId))).r.status,400);reconciles(d);
  await ok('cancelSale',{id:saleId,revision:d.sales.find(s=>s.id===saleId).revision});d=await data();const history={sales:d.sales,saleUnits:d.saleUnits,saleLots:d.saleLots,ledger:d.ledger};await ok('deleteUnit',requestFor(d,u1));d=await data();for(const k of Object.keys(history))assert.deepEqual(d[k],history[k]);await ok('restoreUnit',requestFor(d,u1));d=await data();assert.equal(d.bikeUnits.find(u=>u.id===u1).status,'available');assert.equal(d.bikeUnits.find(u=>u.id===u2).status,'out');reconciles(d);
 }finally{await stop();rmSync(dir,{recursive:true,force:true});}
});

test('restaurar lote não recoloca moto excluída individualmente nem outras saídas',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'gp-delete-unit-lot-'));cookie='';
 try{
  await boot(dir);await setup();const lotId=await ok('stockLot',lotDraft),u1=await ok('stockUnit',{...unitDraft,lotId});let d=await data();const modelId=d.bikeUnits[0].modelId;
  const u2=await ok('stockUnit',{...unitDraft,lotId,newModel:undefined,modelId,chassis:'TESTE-VOLTA-COM-LOTE'}),u3=await ok('stockUnit',{...unitDraft,lotId,newModel:undefined,modelId,chassis:'TESTE-SAIDA-MANUAL'});
  await ok('movement',{unitId:u3,lotId,modelId,kind:'saida',quantity:1,unitCost:100000,date,reference:'Devolução manual',notes:'',registerPayment:false,payment:'Pix'});
  d=await data();await ok('deleteUnit',requestFor(d,u1));d=await data();await ok('deleteLot',lotRequest(d,lotId));d=await data();assert.equal((await action('restoreUnit',requestFor(d,u1))).r.status,400);assert.equal((await action('restoreUnit',requestFor(d,u2))).r.status,400);
  await stop();await boot(dir);d=await data();assert.ok(d.bikeUnits.find(u=>u.id===u1).deletedAt);await ok('restoreLot',lotRequest(d,lotId));d=await data();assert.equal(d.bikeUnits.find(u=>u.id===u1).status,'out');assert.equal(d.bikeUnits.find(u=>u.id===u2).status,'available');assert.equal(d.bikeUnits.find(u=>u.id===u3).status,'out');assert.equal((await action('restoreUnit',requestFor(d,u3))).r.status,400);
  await ok('restoreUnit',requestFor(d,u1));d=await data();assert.equal(d.models.find(m=>m.id===modelId).stock,2);reconciles(d);
 }finally{await stop();rmSync(dir,{recursive:true,force:true});}
});

test('exclusão funciona com custos protegidos e preserva o custo real depois de reiniciar e restaurar',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'gp-delete-unit-private-'));cookie='';
 try{
  await boot(dir);await setup();const lotId=await ok('stockLot',lotDraft),unitId=await ok('stockUnit',{...unitDraft,lotId}),password=randomBytes(20).toString('base64url');
  assert.equal((await api('/api/costs/settings',{action:'enable',adminPassword,newPassword:password})).r.status,200);
  let d=await data();assert.equal(d.bikeUnits[0].unitCost,null);await ok('deleteUnit',requestFor(d,unitId));d=await data();assert.equal(d.movements.find(m=>m.kind==='exclusao_moto').unitCost,0);assert.ok(d.bikeUnits[0].deletedAt);
  await stop();await boot(dir);d=await data();await ok('restoreUnit',requestFor(d,unitId));d=await data();assert.equal(d.bikeUnits[0].unitCost,null);const unlocked=await api('/api/costs/unlock',{password});assert.equal(unlocked.r.status,200);
  const r=await fetch(base+'/api/data',{headers:{Cookie:cookie,'X-GP-Cost-Token':unlocked.j.token}});d=await r.json();assert.equal(d.bikeUnits[0].unitCost,unitDraft.unitCost);assert.equal(d.movements.find(m=>m.kind==='exclusao_moto').unitCost,unitDraft.unitCost);assert.equal(d.movements.find(m=>m.kind==='restauracao_moto').unitCost,unitDraft.unitCost);assert.equal(d.models[0].stock,1);reconciles(d);
 }finally{await stop();rmSync(dir,{recursive:true,force:true});}
});

test('moto fornecida excluída não reaparece nem duplica ao reiniciar com importação ativada',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'gp-delete-unit-seed-'));cookie='';
 try{
  await boot(dir,true);await setup();let d=await data();const u=d.bikeUnits.find(u=>u.chassis);const before=identities(d);await ok('deleteUnit',requestFor(d,u.id));await stop();await boot(dir,true);d=await data();assert.equal(d.bikeUnits.length,7);assert.equal(d.bikeUnits.filter(u=>u.status==='available').length,6);assert.equal(d.bikeUnits.find(b=>b.id===u.id).status,'out');assert.ok(d.bikeUnits.find(b=>b.id===u.id).deletedAt);assert.equal(d.dataImports.length,1);assert.deepEqual(identities(d),before);reconciles(d);
  await ok('restoreUnit',requestFor(d,u.id));d=await data();assert.equal(d.bikeUnits.filter(u=>u.status==='available').length,7);reconciles(d);
 }finally{await stop();rmSync(dir,{recursive:true,force:true});}
});

test('operações concorrentes, isolamento de escopo e demonstração preservam as regras de exclusão',async()=>{
 const raw=new DatabaseSync(':memory:');raw.exec('PRAGMA foreign_keys=ON');for(const n of readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort())raw.exec(readFileSync(join('drizzle',n),'utf8'));const db=new Database(raw);
 try{
  raw.prepare('INSERT INTO stockLots(id,scope,code,createdAt) VALUES (?,?,?,?)').run('lot',scope,'LOTE CONCORRENTE',stamp);raw.prepare('INSERT INTO models(id,scope,name,createdAt) VALUES (?,?,?,?)').run('model',scope,'Modelo fictício',stamp);
  const draft=validate('stockUnit',{...unitDraft,newModel:undefined,lotId:'lot',modelId:'model'});await db.batch(await bikeStatements(db,scope,'stockUnit',draft,'unit',stamp,date));
  const unit=()=>raw.prepare('SELECT * FROM bikeUnits WHERE id=?').get('unit'),request=()=>({id:'unit',revision:unit().revision});
  await assert.rejects(unitExclusionStatements(db,'outro','deleteUnit',request(),stamp,date));
  const pending=await unitExclusionStatements(db,scope,'deleteUnit',request(),stamp,date),take=new LotBook(db,scope,stamp);await take.take('model',1,'lot','unit','sold');take.sync('model');await db.batch(take.statements);await assert.rejects(db.batch(pending));assert.equal(unit().status,'sold');assert.equal(unit().deletedAt,'');assert.equal(raw.prepare("SELECT count(*) n FROM movements WHERE kind='exclusao_moto'").get().n,0);
  const cancel=new LotBook(db,scope,stamp);cancel.restoreUnit({unitId:'unit'});cancel.sync('model');await db.batch(cancel.statements);
  const staleEdit=await bikeStatements(db,scope,'stockUnit',{...draft,id:'unit',revision:unit().revision,price:900000},'ignored',stamp,date),staleSale=new LotBook(db,scope,stamp);await staleSale.take('model',1,'lot','unit','sold');
  await db.batch(await unitExclusionStatements(db,scope,'deleteUnit',request(),stamp,date));await assert.rejects(db.batch(staleEdit));await assert.rejects(db.batch(staleSale.statements));assert.equal(unit().price,800000);assert.equal(unit().status,'out');
  const pendingRestore=await unitExclusionStatements(db,scope,'restoreUnit',request(),stamp,date),lot=raw.prepare('SELECT * FROM stockLots').get();await db.batch(await lotExclusionStatements(db,scope,'deleteLot',{id:lot.id,revision:lot.revision},stamp,date));await assert.rejects(db.batch(pendingRestore));assert.equal(unit().status,'out');assert.ok(unit().deletedAt);assert.deepEqual(raw.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{raw.close();}
 let d=demoAction(emptyData(),'stockLot',validate('stockLot',lotDraft));const lotId=d.stockLots[0].id;d=demoAction(d,'stockUnit',validate('stockUnit',{...unitDraft,lotId}));const unitId=d.bikeUnits[0].id;d=demoAction(d,'stockUnit',validate('stockUnit',{...unitDraft,lotId,newModel:undefined,modelId:d.models[0].id,chassis:'TESTE-DEMO-OUTRA'}));
 d=demoAction(d,'deleteUnit',requestFor(d,unitId));assert.equal(d.models[0].stock,1);assert.ok(d.bikeUnits.find(u=>u.id===unitId).deletedAt);assert.throws(()=>demoAction(d,'deleteUnit',requestFor(d,unitId)));
 d=demoAction(d,'deleteLot',lotRequest(d,lotId));assert.throws(()=>demoAction(d,'restoreUnit',requestFor(d,unitId)));d=demoAction(d,'restoreLot',lotRequest(d,lotId));assert.equal(d.models[0].stock,1);d=demoAction(d,'restoreUnit',requestFor(d,unitId));assert.equal(d.models[0].stock,2);assert.equal(d.bikeUnits.find(u=>u.id===unitId).chassis,unitDraft.chassis);reconciles(d);
});
