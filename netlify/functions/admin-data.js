import { getStore } from '@netlify/blobs';
import { inventoryAPI } from '../lib/inventory.mjs';

export default async function adminData(request) {
  return inventoryAPI(request, {
    password: process.env.ADMIN_PASSWORD,
    token: process.env.GITHUB_TOKEN,
    store: () => getStore({ name:'wrt-inventory', consistency:'strong' }),
    request: fetch
  });
}
