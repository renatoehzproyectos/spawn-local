# Spawnfile Overture Studio

Aplicación estática para Vercel. El viewport 3D usa Three.js y exporta GLB desde el navegador.

## Desarrollo local
```bash
npm install
npm start
```

Abre `http://127.0.0.1:4173`. Las dependencias JavaScript están incluidas en `vendor/` y fijadas en `package-lock.json`, por lo que el visor no depende de CDNs para cargar Three.js o el lector MVT.

## Comprobaciones
```bash
npm test
```

## Deploy en Vercel
1. Descomprime el ZIP.
2. Sube el contenido de esta carpeta a la raíz de un repositorio GitHub.
3. En Vercel importa ese repositorio.
4. Framework Preset: **Other**.
5. Build Command: vacío.
6. Output Directory: `.` (raíz).
7. Deploy.

No requiere Node.js, backend, variables de entorno ni build step.

## Uso
1. Introduce latitud, longitud, zoom y cantidad de tiles X/Y.
2. Pulsa **Generate 3D Scene**.
3. Espera a que descargue los tiles Terrarium DEM y Spawnfile MVT.
4. Inspecciona el terreno con orbit/pan/zoom.
5. Pulsa **Download GLB**.

Para añadir edificios Overture, importa un GeoJSON `FeatureCollection` descargado para la misma área geográfica. El importador espera coordenadas GeoJSON WGS84 (longitud, latitud).

La configuración inicial usa zoom 15 y detalle de malla de 256 segmentos por tile para aprovechar los píxeles DEM disponibles sin inventar detalle adicional; la exageración vertical queda en 1×. Las distancias horizontales se corrigen por la latitud del centro para mantener una escala local en metros, por lo que áreas muy extensas siguen siendo una aproximación plana.

## Fuentes
- Elevación: AWS Terrain Tiles, formato Terrarium: `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`
- Spawnfile: `https://maps.spawnfile.io/osm/latest.json` y tiles MVT bajo el build publicado.
- Overture: GeoParquet global publicado por Overture Maps; este frontend permite importar un extracto GeoJSON. La extracción automática desde GeoParquet no está implementada en esta versión estática.

## Limitaciones importantes
- La resolución topográfica nativa y la exactitud vertical dependen de la cobertura de Terrarium; un zoom mayor no crea datos topográficos nuevos.
- El modelo Terrarium contiene elevación, no un levantamiento topográfico certificado.
- Las geometrías MVT se simplifican para visualización; no se conservan estilos, etiquetas ni todos los atributos originales.
- En esta versión, las capas Spawnfile de carreteras, agua, land y parking se representan de forma simplificada. Algunas capas puntuales y multipolígonos complejos pueden no visualizarse.
- La importación Overture se realiza mediante GeoJSON. Para extracción directa de Overture GeoParquet desde navegador se necesita integrar DuckDB-WASM y verificar compatibilidad CORS/HTTP Range del proveedor.
- Las peticiones de datos son cross-origin. Si un proveedor cambia sus cabeceras CORS o limita tráfico, el navegador puede bloquear la descarga.
- El procesamiento ocurre en memoria del navegador. Empieza con 1×1 o 2×2 tiles; áreas mayores requieren bastante RAM y GPU.
- El GLB se exporta en coordenadas locales métricas, no como georreferenciación GLB estándar. Conserva los parámetros de entrada para reconstruir su ubicación.

## Licencias y atribución
Consulta los términos y licencias de cada fuente antes de redistribuir datos derivados. Atribuye AWS Terrain Tiles, Spawnfile Maps y Overture Maps en los productos finales según sus respectivas condiciones.
