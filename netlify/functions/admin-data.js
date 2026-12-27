import { inventoryAPI } from '../lib/inventory.mjs';
import { catalogStorage } from '../lib/storage.mjs';

export default async function adminData(request,context) {
  const password=process.env.ADMIN_PASSWORD || Netlify.env.get('ADMIN_PASSWORD');
  if(!password){
    console.error('admin-data: missing production password');
    return Response.json({error:'La clave del panel no está configurada en esta publicación. Revisá ADMIN_PASSWORD en Netlify.'},
      {status:503,headers:{'Cache-Control':'private, no-store'}});
  }
  return inventoryAPI(request,{...catalogStorage(context),password});
}
