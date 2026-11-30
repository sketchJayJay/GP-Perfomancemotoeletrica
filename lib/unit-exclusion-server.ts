import type {Database,Prepared} from './runtime.ts';
import {LotBook} from './lot-stock.ts';

export async function unitExclusionStatements(db:Database,scope:string,action:string,p:any,createdAt:string,date:string){
 const statements:Prepared[]=[],stmt=(sql:string,...values:any[])=>db.prepare(sql).bind(...values);
 const u=await stmt('SELECT * FROM bikeUnits WHERE scope=? AND id=?',scope,p.id).first<any>();
 if(!u||u.revision!==p.revision)throw Error('Esta moto foi alterada. Atualize a página e confira novamente.');
 const lot=await stmt('SELECT * FROM stockLots WHERE scope=? AND id=?',scope,u.lotId).first<any>();
 if(!lot||lot.deletedAt)throw Error('Restaure o lote antes de alterar as motos dentro dele.');
 const removing=action==='deleteUnit';
 const activeSale="EXISTS(SELECT 1 FROM saleUnits r JOIN sales s ON s.id=r.saleId AND s.scope=r.scope WHERE r.unitId=bikeUnits.id AND r.scope=bikeUnits.scope AND s.status='active')";
 if(u.status==='sold'||await stmt('SELECT id FROM bikeUnits WHERE scope=? AND id=? AND '+activeSale,scope,u.id).first())throw Error('Esta moto tem venda ativa. Resolva a venda antes de excluir a moto.');
 if(removing&&(u.status!=='available'||u.deletedAt||u.excludedWithLot))throw Error('Só é possível excluir uma moto disponível no estoque.');
 if(!removing&&(u.status!=='out'||!u.deletedAt||u.excludedWithLot))throw Error('Esta moto não está excluída individualmente. Confira o histórico.');
 // The guard runs inside the transaction too: a sale, edit, transfer or lot
 // exclusion prepared concurrently must invalidate this operation entirely.
 statements.push(stmt("UPDATE bikeUnits SET status=?,deletedAt=?,excludedWithLot=0,revision=CASE WHEN revision=? AND status=? AND "+(removing?"deletedAt=''":"deletedAt!=''")+" AND excludedWithLot=0 AND EXISTS(SELECT 1 FROM stockLots l WHERE l.id=bikeUnits.lotId AND l.scope=bikeUnits.scope AND l.deletedAt='') AND NOT ("+activeSale+") THEN revision+1 ELSE NULL END WHERE id=? AND scope=?",removing?'out':'available',removing?createdAt:'',p.revision,removing?'available':'out',u.id,scope));
 statements.push(stmt('INSERT INTO movements(id,scope,modelId,lotId,unitId,delta,kind,unitCost,reference,notes,date,createdAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',crypto.randomUUID(),scope,u.modelId,u.lotId,u.id,removing?-1:1,removing?'exclusao_moto':'restauracao_moto',u.unitCost??0,lot.code,(removing?'Moto excluída individualmente. ':'Moto restaurada ao lote. ')+(u.chassis||'Chassi a informar'),date,createdAt));
 const book=new LotBook(db,scope,createdAt);book.sync(u.modelId);statements.push(...book.statements);
 return statements;
}
