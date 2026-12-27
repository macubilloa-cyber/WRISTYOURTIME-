import { mkdirSync, readFileSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
const pages = process.argv.includes('--pages');
const inventory = JSON.parse(readFileSync('inventario.json','utf8'));
const watches = inventory.watches.filter(w=>w.active!==false).map(
  ({id,brand,name,ref,movement,dial,material,price,currency,imgs}) =>
  ({id,brand,name,ref,movement,dial,material,price,currency,imgs}));
rmSync('public-site',{recursive:true,force:true});
mkdirSync('public-site');
for(const f of ['index.html','catalogo-pedido.json']) copyFileSync(f,'public-site/'+f);
writeFileSync('public-site/inventario.json',JSON.stringify({watches}));
if (pages) {
  copyFileSync('wristyourtime/public/CNAME','public-site/CNAME');
  writeFileSync('public-site/.nojekyll','');
  writeFileSync('public-site/admin.html','<!doctype html><html lang="es"><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=https://ephemeral-sunburst-45c871.netlify.app/admin.html"><title>Inventario</title><a href="https://ephemeral-sunburst-45c871.netlify.app/admin.html">Abrir el panel de inventario</a></html>');
} else copyFileSync('admin.html','public-site/admin.html');
