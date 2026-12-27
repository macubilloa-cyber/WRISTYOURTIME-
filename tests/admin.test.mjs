import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryAPI,initialDocument,publicCatalog} from '../netlify/lib/inventory.mjs';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('panel y catálogo tienen JS válido',()=>{
 for(const path of ['admin.html','index.html'])new vm.Script(readFileSync(path,'utf8').split('<script>')[1].split('</script>')[0]);
});
function setup(){
 const inventory=JSON.parse(readFileSync('inventario.json','utf8'));
 let current=null,n=0;
 const store={
  getWithMetadata:async()=>structuredClone(current),
  setJSON:async(key,data,opt)=>{
    if(opt.onlyIfNew?current!==null:current?.etag!==opt.onlyIfMatch)return {modified:false};
    const etag='v'+(++n);
    current={data:structuredClone(data),etag};
    return {modified:true,etag};
  }
 };
 const env={password:'test-only',store:()=>store,initial:()=>initialDocument(inventory,{costs:[{id:5,cost:10,stock:1}]})};
 const api=(obj,pw=env.password,protocol='https')=>inventoryAPI(new Request(protocol+'://example.org/inventory',{method:obj?'POST':'GET',headers:{'x-admin-password':pw,'Content-Type':'application/json'},body:obj?JSON.stringify(obj):undefined}),env);
 api.catalog=async()=> (await publicCatalog(env)).json();
 return api;
}
test('bloquea HTTP y separa los datos privados de la vista pública',async()=>{
 const api=setup();
 assert.equal((await api(null,undefined,'http')).status,403);
 const doc=await (await api()).json();
 const entry=doc.watches.find(w=>w.active);
 const list=await api.catalog();
 assert.equal(list.watches.length,doc.watches.filter(w=>w.active).length);
 assert.ok(list.watches.every(w=>!('cost' in w)&&!('stock' in w)&&!('sku' in w)));
 entry.active=false;
 assert.equal((await api(doc)).status,200);
 assert.ok(!(await api.catalog()).watches.some(w=>w.id===entry.id));
 const stale=await (await api()).json();
 assert.equal((await api(stale)).status,200);
 assert.equal((await api(stale)).status,409);
});
test('acceso protegido y datos inválidos',async()=>{
 const api=setup();
 assert.equal((await api(null,'')).status,401);
 assert.equal((await api({},'wrong')).status,401);
 assert.equal((await api({})).status,400);
 const catalog=await (await api()).json();
 catalog.watches.push({id:1});
 assert.equal((await api(catalog)).status,422);
});
test('agregar, recuperar costo privado, ocultar, reactivar, prevenir sobrescritura y quitar',async()=>{
 const api=setup(), read=async()=> (await api()).json();
 const initial=await read(),first=structuredClone(initial);
 const extra={id:952710,brand:'Prueba',name:'Reloj',ref:'A1',sku:'',price:90000,cost:12345,stock:2,active:true,currency:'CRC',imgs:[],dial:'',movement:'',material:''};
 first.watches.push(extra);
 assert.equal((await api(first)).status,200);
 assert.equal((await api(initial)).status,409);
 let next=await read();
 assert.deepEqual(next.watches.at(-1),extra);
 for(const active of [false,true]){
   next.watches.at(-1).active=active;
   assert.equal((await api(next)).status,200);
   next=await read();
   assert.equal(next.watches.at(-1).active,active);
 }
 next.watches.pop();
 assert.equal((await api(next)).status,200);
 assert.equal((await read()).watches.length,initial.watches.length);
});
