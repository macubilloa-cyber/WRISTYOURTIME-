import { createHash, timingSafeEqual } from 'node:crypto';
const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const fail=(status,error)=>reply(status,{error});
function validPassword(candidate,expected){
  if (!candidate || !expected) return false;
  const input=Buffer.from(candidate), secret=Buffer.from(expected);
  return input.length===secret.length && timingSafeEqual(input,secret);
}
function clean(w,ids){
  if (!w||!Number.isSafeInteger(w.id)||w.id<1||ids.has(w.id)||typeof w.active!=='boolean') throw Error();
  ids.add(w.id);
  const result={id:w.id,active:w.active,currency:'CRC'};
  for (const k of ['brand','name','ref','sku','movement','dial','material']) {
    if(typeof w[k]!=='string'||w[k].length>200) throw Error();
    result[k]=w[k].trim();
  }
  if (!result.brand||!result.name||!result.ref||w.currency!=='CRC') throw Error();
  if (!Number.isSafeInteger(w.price)||w.price<=0||!Number.isSafeInteger(w.stock)||w.stock<0||
    (w.cost!==null&&(!Number.isFinite(w.cost)||w.cost<0))) throw Error();
  if(!Array.isArray(w.imgs)||w.imgs.length>20) throw Error();
  result.imgs=w.imgs.map(src=>{
    if(typeof src!=='string'||src.length>2500) throw Error();
    const url=new URL(src);
    if(url.protocol!=='https:'||url.username||url.password) throw Error();
    return url.href;
  });
  return {...result,price:w.price};
}

const documentKey='catalog-v1.json';
export function initialDocument(inventory,legacy) {
  if(inventory.privateVersion||!Array.isArray(legacy?.costs))throw Error('Unknown initial inventory');
  const byId=new Map(legacy.costs.map(item=>[item.id,item]));
  const watches=inventory.watches.map(w=>({...w,cost:byId.get(w.id)?.cost??null,stock:byId.get(w.id)?.stock??0}));
  return {watches,revision:'seed-'+createHash('sha256').update(JSON.stringify(watches)).digest('hex')};
}
async function load(env){
  const entry=await env.store().getWithMetadata(documentKey,{type:'json'});
  if(entry===null)return env.initial();
  if(!Array.isArray(entry.data?.watches)||!entry.etag)throw Error('Invalid inventory');
  return {watches:entry.data.watches,revision:entry.etag};
}
export async function publicCatalog(env){
  try{
    const {watches}=await load(env);
    return reply(200,{watches:watches.filter(w=>w.active===true).map(
      ({id,brand,name,ref,movement,dial,material,price,currency,imgs})=>
      ({id,brand,name,ref,movement,dial,material,price,currency,imgs}))});
  }catch{
    console.error('catalog: read failed');
    return fail(503,'No se pudo leer la colección.');
  }
}
export async function inventoryAPI(req,env){
  if(new URL(req.url).protocol!=='https:')return fail(403,'Abrí el panel seguro.');
  if(!validPassword(req.headers.get('x-admin-password'),env.password))return fail(401,'Revisá la contraseña del panel.');
  if(!['GET','POST'].includes(req.method))return fail(405,'Método no permitido.');
  const conflict=()=>fail(409,'El inventario cambió en otra sesión. Actualizá antes de volver a editar.');
  try{
    if(req.method==='GET')return reply(200,await load(env));
    if(!req.headers.get('content-type')?.startsWith('application/json'))return fail(415,'Formato inválido.');
    const body=await req.json().catch(()=>null);
    if(!body||!Array.isArray(body.watches))return fail(400,'Faltan las piezas.');
    if(!body.revision||typeof body.revision!=='string')return conflict();
    const ids=new Set();
    let watches;
    try{watches=body.watches.map(w=>({...clean(w,ids),cost:w.cost,stock:w.stock}));}
    catch{return fail(422,'Revisá nombre, marca, referencia, precio, fotos y cantidades.');}
    if(Buffer.byteLength(JSON.stringify(watches))>3000000)return fail(413,'El inventario supera el tamaño disponible.');
    const first=body.revision===env.initial().revision;
    if(!first && body.revision!==(await load(env)).revision)return conflict();
    const store=env.store();
    const saved=await store.setJSON(documentKey,{watches},first?{onlyIfNew:true}:{onlyIfMatch:body.revision});
    if(!saved.modified)return conflict();
    return reply(200,{revision:saved.etag});
  }catch{
    console.error('inventory: storage operation failed',req.method);
    return fail(503,req.method==='GET'?'No se pudo leer el inventario privado. Intentá de nuevo.':'Guardado sin confirmar. Actualizá para comprobar los cambios.');
  }
}
