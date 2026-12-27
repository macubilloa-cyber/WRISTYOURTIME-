import { publicCatalog } from '../lib/inventory.mjs';
import { catalogStorage } from '../lib/storage.mjs';

export default async function catalog(request,context) {
  return publicCatalog(catalogStorage(context));
}
export const config={path:'/inventario.json',preferStatic:false};
