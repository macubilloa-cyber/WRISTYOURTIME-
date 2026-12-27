import { randomUUID, timingSafeEqual } from 'node:crypto';
const base='https://api.github.com/repos/macubilloa-cyber/WRISTYOURTIME-/contents/';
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
export async function inventoryAPI(req,env) {
  if (!validPassword(req.headers.get('x-admin-password'),env.password)) return fail(401,'Revisá la contraseña del panel.');
  if (!env.token) return fail(503,'Falta configurar la conexión de GitHub en Netlify.');
  if(!['GET','POST'].includes(req.method)) return fail(405,'Método no permitido.');
  const headers={Authorization:'Bearer '+env.token,Accept:'application/vnd.github+json','Content-Type':'application/json','User-Agent':'WristYourTime'};
  const read=async path=>{
    const r=await env.request(base+path+'?ref=main',{headers,cache:'no-store'});
    if(!r.ok) throw Error();
    const file=await r.json();
    return {data:JSON.parse(Buffer.from(file.content,'base64').toString('utf8')),sha:file.sha};
  };
  const conflict=()=>fail(409,'El inventario cambió en otra sesión. Actualizá antes de volver a editar.');
  try {
    const current=await read('inventario.json');
    if(req.method==='GET'){
      const version=current.data.privateVersion;
      const details=version ? await env.store().get(version,{type:'json'}) : (await read('costos.json')).data;
      if(!Array.isArray(details?.costs))throw Error();
      const map=new Map(details.costs.map(item=>[item.id,item]));
      const watches=current.data.watches.map(w=>{
        const item=map.get(w.id);
        return {...w,cost:item?.cost??null,stock:item?.stock??0};
      });
      return reply(200,{watches,revision:current.sha});
    }
    if(!req.headers.get('content-type')?.startsWith('application/json'))return fail(415,'Formato inválido.');
    const body=await req.json().catch(()=>null);
    if(!body||!Array.isArray(body.watches))return fail(400,'Faltan las piezas.');
    if(body.revision!==current.sha)return conflict();
    const ids=new Set();
    let watches;
    try {watches=body.watches.map(w=>clean(w,ids))}
    catch {return fail(422,'Revisá nombre, marca, referencia, precio, fotos y cantidades.');}
    const privateVersion=randomUUID();
    const costs=body.watches.map(({id,cost,stock})=>({id,cost,stock}));
    const content=Buffer.from(JSON.stringify({watches,privateVersion},null,2)).toString('base64');
    if(content.length>1250000)return fail(413,'El inventario supera el tamaño disponible.');
    // Only a successful conditional GitHub update makes the private snapshot current.
    await env.store().setJSON(privateVersion,{costs});
    const saved=await env.request(base+'inventario.json',{method:'PUT',headers,
      body:JSON.stringify({branch:'main',sha:current.sha,content,message:'Actualizar catálogo desde el panel'})});
    if(saved.status===409||saved.status===422)return conflict();
    if(!saved.ok)return fail(502,'GitHub no pudo guardar el catálogo. Revisá los permisos de escritura.');
    return reply(200,{revision:(await saved.json()).content.sha});
  } catch {
    return fail(502,'No se pudo completar la operación. Revisá la conexión de Netlify con GitHub y el almacenamiento privado.');
  }
}
