const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'index.html'),'utf8').split('<script>')[1].split('</script>')[0];
const local=JSON.parse(fs.readFileSync(path.join(root,'inventario.json'),'utf8'));
async function harness(ageHours){
 const elements=new Map();
 const el=id=>{if(!elements.has(id))elements.set(id,{id,style:{},value:'',textContent:'',innerHTML:'',classList:{add(){},remove(){},toggle(){}},addEventListener(){},appendChild(){},querySelectorAll(){return[];}});return elements.get(id)};
 const orders=Array.from({length:30},(_,i)=>({id:1000000000+i,brand:'Casio',name:'Fixture '+i,ref:'TEST-'+i,price:50000+i*1000,currency:'CRC',imgs:[],active:true,movement:'Cuarzo',dial:'Negro',material:'Acero',previous_price:i===0?65000:0}));
 orders[0].name='<img src=x onerror=alert(1)>';
 const ctx=vm.createContext({URL,console,Date,document:{addEventListener(){},getElementById:el,createElement:el,querySelectorAll(){return []}},fetch:async url=>({ok:true,json:async()=>url.includes('inventario')?local:{updated_at:new Date(Date.now()-ageHours*3600000).toISOString(),watches:orders}})});
 // Run the application unchanged except the automatic async invocation; await explicitly.
 vm.runInContext(source.replace(/loadInventory\(\);\s*$/,''),ctx);
 await vm.runInContext('loadInventory()',ctx);
 return {el,ctx,run:s=>vm.runInContext(s,ctx)};
}
(async()=>{
 const {el,run}=await harness(0);
 const localCount=run("watches.filter(w=>w.fulfillment==='local').length");
 assert.equal(run('watches.length'),localCount+30);
 run("availabilityFilter='order';renderGrid()");
 assert.equal((el('watchGrid').innerHTML.match(/class="wrt-card"/g)||[]).length,24);
 assert(!el('watchGrid').innerHTML.includes('<img src=x onerror=alert(1)>'));
 assert(el('watchGrid').innerHTML.includes('&lt;img src=x'));
 run("availabilityFilter='order';renderGrid()");
 assert.equal(run('filtered().length'),30);
 run("currentPage=2;renderGrid()");
 assert.equal((el('watchGrid').innerHTML.match(/class="wrt-card"/g)||[]).length,6);
 run("sortFilter='offers';renderGrid()");
 assert.equal(run('filtered().length'),1);
 run("sortFilter='default';searchQuery='TEST-29';renderGrid()");
 assert.equal(run('filtered().length'),1);
 run("searchQuery='';availabilityFilter='local';renderGrid()");
 assert.equal(run('filtered().length'),localCount);
 const stale=await harness(49);
 assert.equal(stale.run('watches.length'),localCount);
 console.log('OK: 8 validaciones del catálogo, filtros, paginación, escape de HTML y caducidad.');
})().catch(e=>{console.error(e);process.exit(1)});
