import { getStore } from '@netlify/blobs';
import inventory from '../../inventario.json' with { type:'json' };
import legacy from '../../costos.json' with { type:'json' };
import { initialDocument } from './inventory.mjs';

export function catalogStorage(context){
  const name=context.deploy.context==='production'?'wrt-inventory':'wrt-inventory-preview-'+context.deploy.id;
  return {
    store:()=>getStore({name,consistency:'strong'}),
    initial:()=>initialDocument(inventory,legacy)
  };
}
