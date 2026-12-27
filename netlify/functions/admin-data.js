import { inventoryAPI } from '../lib/inventory.mjs';
import { catalogStorage } from '../lib/storage.mjs';

export default async function adminData(request,context) {
  return inventoryAPI(request,{...catalogStorage(context),password:Netlify.env.get('ADMIN_PASSWORD')});
}
