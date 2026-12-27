import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryAPI} from '../netlify/lib/inventory.mjs';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('panel y catálogo tienen JS válido',()=>{
 for(const path of ['admin.html','index.html'])new vm.Script(readFileSync(path,'utf8').split('<script>')[1].split('</script>')[0]);
});
function setup(){
 const inventory=JSON.parse(readFileSync('inventario.json','utf8'));
 const snapshots=new Map();
 let revision=1,data=inventory;
 const env={password:'test-only',token:'test-only',store:()=>({get:key=>snapshots.get(key),setJSON:(key,value)=>snapshots.set(key,value)}),
 request:async(path,options)=>{
  if(options.method==='PUT'){
   const body=JSON.parse(options.body);
   assert.equal(body.sha,String(revision));
   data=JSON.parse(Buffer.from(body.content,'base64'));
   assert.ok(data.watches.every(w=>!('cost' in w)&&!('stock' in w)));
   return Response.json({content:{sha:String(++revision)}});
  }
  const payload=path.includes('costos.json')?{costs:[]}:data;
  return Response.json({sha:String(revision),content:Buffer.from(JSON.stringify(payload)).toString('base64')});
 }};
 return (obj,pw=env.password)=>inventoryAPI(new Request('https://example.org/inventory',{method:obj?'POST':'GET',headers:{'x-admin-password':pw,'Content-Type':'application/json'},body:obj?JSON.stringify(obj):undefined}),env);
}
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
