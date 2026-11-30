import type {Data} from './domain.ts';
import {syncDemoModel} from './bikes-domain.ts';

export function demoUnitExclusion(d:Data,action:string,p:any,createdAt:string,date:string){
 const u=d.bikeUnits.find(u=>u.id===p.id);
 if(!u||u.revision!==p.revision)throw Error('Esta moto foi alterada. Atualize a página.');
 const lot=d.stockLots.find(l=>l.id===u.lotId);
 if(!lot||lot.deletedAt)throw Error('Restaure o lote antes de alterar as motos dentro dele.');
 const removing=action==='deleteUnit';
 if(u.status==='sold'||d.saleUnits.some(r=>r.unitId===u.id&&d.sales.some(s=>s.id===r.saleId&&s.status==='active')))throw Error('Esta moto tem venda ativa. Resolva a venda antes de excluir a moto.');
 if(removing&&(u.status!=='available'||u.deletedAt||u.excludedWithLot))throw Error('Só é possível excluir uma moto disponível no estoque.');
 if(!removing&&(u.status!=='out'||!u.deletedAt||u.excludedWithLot))throw Error('Esta moto não está excluída individualmente. Confira o histórico.');
 u.status=removing?'out':'available';u.deletedAt=removing?createdAt:'';u.excludedWithLot=0;u.revision++;
 d.movements.unshift({id:crypto.randomUUID(),modelId:u.modelId,lotId:u.lotId,unitId:u.id,delta:removing?-1:1,kind:removing?'exclusao_moto':'restauracao_moto',unitCost:u.unitCost??0,reference:lot.code,notes:(removing?'Moto excluída individualmente. ':'Moto restaurada ao lote. ')+(u.chassis||'Chassi a informar'),date,createdAt});
 syncDemoModel(d,u.modelId);return d;
}
