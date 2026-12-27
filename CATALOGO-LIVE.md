# WristYourTime — catálogo por encargo (fase 1)

El inventario manual existente (inventario.json) es independiente de catalogo-pedido.json.
El nuevo catálogo no publica datos inventados ni reemplaza el panel admin.
En Settings > Pages se confirmó que wristyourtime.com está registrado como
dominio personalizado de GitHub Pages, con origen GitHub Actions. El workflow
previo compilaba la versión React antigua. Este PR prepara el catálogo de la
raíz como artefacto explícito de Pages, sin publicar los archivos de costos ni
administración. El código React y el sitio/configuración Netlify se conservan.
GitHub indica que HTTPS no se puede imponer con la configuración actual del
dominio. Verificar el DNS y el preview antes de habilitar producción. No se ha
cambiado el dominio ni sus registros.

## Activación de la fuente
1. Solicitar a Jomashop acceso al feed oficial de sus relojes y permiso explícito
   para usarlo en un catálogo de reventa (incluidas las fotografías). El programa
   de afiliados existe, pero no se debe presumir que autoriza la reventa o
   republicación. Contacto oficial: affiliate@jomashop.com.
2. Obtener un feed HTTPS autorizado en CSV, TSV, JSON o GZIP de **relojes**
   exclusivamente, moneda USD, con stock explícito. Validar encabezados con
   una muestra real antes de activar. No usar scraping de la web ni enlaces
   no autorizados. El importador admite JSON lista o objeto products.
3. En GitHub, Settings > Secrets and variables > Actions, configurar:
   - JOMASHOP_FEED_URL (secreto: URL HTTPS autorizada, nunca en el código).
   - JOMASHOP_FEED_TOKEN (secreto opcional si el feed requiere un token Bearer).
   - WRT_MARGIN_TIERS (secreto, lista JSON de tramos en CRC; campos
     max_cost_crc y profit_crc; último tramo max_cost_crc null). El propietario aprobó y configuró los tramos privados en GitHub Actions.
   - WRT_FX_BUFFER (variable opcional: 0.025 equivale a 2.5%, valor provisional).
4. Revisar este PR y verificar el deploy antes de fusionar. Ejecutar manualmente
   Actions > Sincronizar catálogo por encargo > Run workflow en main.
   El workflow se programará cada seis horas. El horario no es garantía de
   ejecución exacta: GitHub puede retrasar las ejecuciones. Después de confirmar
   la copia en main, el workflow llama explícitamente al deploy de Pages
   (un push del GITHUB_TOKEN no dispara automáticamente el workflow de push).

## Formato del feed
Campos normalizados: brand, name, sku, mpn, price, currency, availability,
image_url (opcional), movement, dial, material. Los encabezados equivalentes
aceptados están definidos en scripts/sync_catalog.py. Una lista de prueba
en JSON no representa productos comerciales reales. Si el feed de CJ usa
otro formato, se deberá adaptar el importador a la muestra de ese export.
La disponibilidad debe ser explícitamente positiva y la moneda USD.
Las ocho marcas: Citizen, Seiko, Orient, Tissot, Bulova, Hamilton, Invicta y Casio.

## Precio y seguridad
Costo CRC = precio USD × tipo de cambio × (1 + colchón) + ₡2.500.
Precio de venta = costo + ganancia del tramo; redondeo al siguiente ₡1.000.
El tipo de cambio es referencial, no la cotización garantizada de la tarjeta.
Se consulta ExchangeRate-API (https://www.exchangerate-api.com/), fuente
gratuita de actualización diaria. Se rechazan tasas caducadas o inválidas.
Los costos del proveedor, el enlace del feed y la regla de margen no se
incluyen en el JSON público. Se conservan precios e inventario local existentes.
El feed se descarta si no tiene productos válidos o cae más del 80% respecto
de la última copia; el frontend oculta los pedidos si la copia supera 48 h.
Los precios de pedido siempre se confirman por WhatsApp antes de cobrar.
El repositorio ya contiene costos.json en una rama pública: migrar los costos
privados a almacenamiento protegido y revisar el historial en una fase aparte.
No cambiar admin-data ni inventario.json en este PR.

## Pruebas
```sh
python -m unittest discover -s tests -v
node tests/test_ui.cjs
python -m http.server 8000
```
Abrir http://localhost:8000. El catálogo por encargo permanece vacío hasta
la primera sincronización autorizada. Probar con una copia local de datos
ficticios y no subir esa copia al repositorio.
