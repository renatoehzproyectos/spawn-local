import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";

const $=id=>document.getElementById(id);
const state={scene:null,renderer:null,camera:null,controls:null,terrain:null,objects:[],overture:null,dem:null,wire:false,glb:null,tiles:null,exaggeration:1};
const EARTH=6378137, MAX_LAT=85.05112878;
function setProgress(p,msg){$("progressBar").style.width=`${p}%`;$("progressText").textContent=`${Math.round(p)}%`;$("status").textContent=msg}
function fail(msg){$("error").hidden=false;$("error").textContent=msg;setProgress(0,"Generation failed")}
function config(){const lat=Number($("lat").value),lon=Number($("lon").value),z=Number($("zoom").value),nx=Number($("tilesX").value),ny=Number($("tilesY").value),detail=Number($("terrainDetail").value);if(!Number.isFinite(lat)||lat<-MAX_LAT||lat>MAX_LAT)throw Error("Latitud inválida. Usa un valor entre -85.0511 y 85.0511.");if(!Number.isFinite(lon)||lon<-180||lon>180)throw Error("Longitud inválida. Usa un valor entre -180 y 180.");if(!Number.isInteger(z)||z<1||z>15||!Number.isInteger(nx)||!Number.isInteger(ny)||nx<1||ny<1||nx>8||ny>8)throw Error("Zoom o cantidad de tiles fuera de rango.");return{lat,lon,z,nx,ny,detail,ex:Number($("exaggeration").value),defaultHeight:Math.max(2,Math.min(200,Number($("buildingHeight").value)||6))}}
function xyz(lon,lat,z){const n=2**z,phi=THREE.MathUtils.degToRad(Math.max(-MAX_LAT,Math.min(MAX_LAT,lat)));return{x:(lon+180)/360*n,y:(1-Math.asinh(Math.tan(phi))/Math.PI)/2*n}}
function lonLat(tx,ty,z){const n=2**z,lon=tx/n*360-180,lat=THREE.MathUtils.radToDeg(Math.atan(Math.sinh(Math.PI*(1-2*ty/n))));return[lon,lat]}
function localGroundScale(lat){return Math.cos(THREE.MathUtils.degToRad(lat))}
function localXY(lon,lat,c){const n=2**c.z,tx=(lon+180)/360*n,phi=THREE.MathUtils.degToRad(Math.max(-MAX_LAT,Math.min(MAX_LAT,lat))),ty=(1-Math.asinh(Math.tan(phi))/Math.PI)/2*n,first=state.tiles[0],tileW=40075016.68557849/n,scale=localGroundScale(c.lat);return[(tx-(first.x+c.nx/2))*tileW*scale,((first.y+c.ny/2)-ty)*tileW*scale]}
function tileList(c) {
  const p = xyz(c.lon, c.lat, c.z);
  const n = 2 ** c.z;
  const cx = ((Math.floor(p.x) % n) + n) % n;
  const cy = Math.max(0, Math.min(n - 1, Math.floor(p.y)));
  const sx = cx - Math.floor(c.nx / 2);
  const sy = cy - Math.floor(c.ny / 2);
  const out = [];
  for (let y = 0; y < c.ny; y++) {
    for (let x = 0; x < c.nx; x++) {
      const ty = Math.max(0, Math.min(n - 1, sy + y));
      out.push({ x: sx + x, y: ty, z: c.z });
    }
  }
  return out;
}
async function fetchJson(url){const r=await fetch(url);if(!r.ok)throw Error(`HTTP ${r.status}: ${url}`);return r.json()}
async function fetchTerrarium(t) {
  const n = 2 ** t.z;
  const tileX = ((t.x % n) + n) % n;
  const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${t.z}/${tileX}/${t.y}.png`;
  const r = await fetch(url);
  if (!r.ok) throw Error(`DEM no disponible (${r.status}) para ${t.z}/${tileX}/${t.y}`);
  const blob = await r.blob();
  let image;
  if ("createImageBitmap" in window) {
    image = await createImageBitmap(blob);
  } else {
    image = await new Promise((resolve, reject) => {
      let objectUrl;
      const img = new Image();
      img.onload = () => {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        resolve(img);
      };
      img.onerror = () => {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        reject(new Error("No se pudo decodificar el raster DEM."));
      };
      objectUrl = URL.createObjectURL(blob);
      img.src = objectUrl;
    });
  }
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw Error("El navegador no permite leer datos de píxeles DEM.");
  ctx.drawImage(image, 0, 0);
  return ctx.getImageData(0, 0, 256, 256).data;
}
function decodeHeight(data,i){return data[i]*256+data[i+1]+data[i+2]/256-32768}
async function buildTerrain(c,tiles,group){const per=new Map();for(let i=0;i<tiles.length;i++){setProgress(5+i/tiles.length*30,`Downloading elevation ${i+1}/${tiles.length}`);per.set(`${tiles[i].x}/${tiles[i].y}`,await fetchTerrarium(tiles[i]))}
const w=c.nx*256,h=c.ny*256,seg=c.detail,cols=c.nx*seg+1,rows=c.ny*seg+1,positions=[],uv=[],indices=[],heights=new Float32Array(w*h);
for(let ty=0;ty<c.ny;ty++)for(let tx=0;tx<c.nx;tx++){const tile=tiles.find(t=>t.x===tiles[0].x+tx&&t.y===tiles[0].y+ty);const d=per.get(`${tile.x}/${tile.y}`);for(let py=0;py<256;py++)for(let px=0;px<256;px++){const idx=(py*256+px)*4;heights[(ty*256+py)*w+tx*256+px]=decodeHeight(d,idx)}}
const tileWidth=40075016.68557849/2**c.z*localGroundScale(c.lat),worldW=tileWidth*c.nx,worldH=tileWidth*c.ny;
function sample(px,py){const x=Math.max(0,Math.min(w-1,px)),y=Math.max(0,Math.min(h-1,py));const x0=Math.floor(x),y0=Math.floor(y),x1=Math.min(w-1,x0+1),y1=Math.min(h-1,y0+1),fx=x-x0,fy=y-y0,a=heights[y0*w+x0],b=heights[y0*w+x1],d=heights[y1*w+x0],e=heights[y1*w+x1];return(a*(1-fx)+b*fx)*(1-fy)+(d*(1-fx)+e*fx)*fy}
for(let gy=0;gy<=c.ny*seg;gy++){for(let gx=0;gx<=c.nx*seg;gx++){const px=gx/seg*256,py=gy/seg*256;const wx=-worldW/2+gx/(c.nx*seg)*worldW,wy=worldH/2-gy/(c.ny*seg)*worldH;positions.push(wx,wy,sample(px,py)*c.ex);uv.push(gx/(c.nx*seg),1-gy/(c.ny*seg));}}
for(let y=0;y<rows-1;y++)for(let x=0;x<cols-1;x++){const a=y*cols+x,b=a+1,d=(y+1)*cols+x,e=d+1;indices.push(a,d,b,b,d,e)}
const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();const mat=new THREE.MeshStandardMaterial({color:0x879b83,roughness:1,metalness:0,side:THREE.DoubleSide});const mesh=new THREE.Mesh(g,mat);mesh.name="Terrarium_Elevation_Terrain";mesh.receiveShadow=true;group.add(mesh);state.dem={sample,w,h,heights,worldW,worldH,tiles};$("demStat").textContent=`TERRARIUM · ${tiles.length} TILES`;return mesh}
function tileCoordToWorld(t,px,py,c){const tileW=40075016.68557849/2**c.z*localGroundScale(c.lat);const worldW=tileW*c.nx,worldH=tileW*c.ny;return[-worldW/2+(t.x-state.tiles[0].x+px/4096)*tileW,worldH/2-(t.y-state.tiles[0].y+py/4096)*tileW]}
function sampleTerrainAtWorld(x,y){const d=state.dem;if(!d)return 0;const px=(x/d.worldW+0.5)*d.w,py=(0.5-y/d.worldH)*d.h;const x0=Math.max(0,Math.min(d.w-1,Math.floor(px))),y0=Math.max(0,Math.min(d.h-1,Math.floor(py)));return d.heights[y0*d.w+x0]*state.exaggeration}
function polygonMesh(coords,baseHeight,height,material,name){if(!coords||coords.length<3)return null;const closed=coords.length>1&&coords[0][0]===coords.at(-1)[0]&&coords[0][1]===coords.at(-1)[1];const ring=closed?coords.slice(0,-1):coords;const pts=ring.map(p=>new THREE.Vector2(p[0],p[1]));if(pts.length<3)return null;const triangles=THREE.ShapeUtils.triangulateShape(pts,[]);if(!triangles.length)return null;const verts=[],faces=[];for(const p of pts){const z=sampleTerrainAtWorld(p.x,p.y);verts.push(p.x,p.y,z); }for(const p of pts){const z=sampleTerrainAtWorld(p.x,p.y)+height;verts.push(p.x,p.y,z)}const n=pts.length;for(const tri of triangles){faces.push(tri[0]+n,tri[1]+n,tri[2]+n,tri[2],tri[1],tri[0])}for(let i=0;i<n;i++){const j=(i+1)%n;faces.push(i,j,j+n,i,j+n,i+n)}const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(verts,3));g.setIndex(faces);g.computeVertexNormals();const mesh=new THREE.Mesh(g,material);mesh.name=name;return mesh}
function mvtToWorld(pt,t,c){const tileW=40075016.68557849/2**c.z*localGroundScale(c.lat);return[-(c.nx*tileW)/2+(t.x-state.tiles[0].x+pt[0]/4096)*tileW,(c.ny*tileW)/2-(t.y-state.tiles[0].y+pt[1]/4096)*tileW]}
async function addSpawnfile(c,tiles,group){const latest=await fetchJson("https://maps.spawnfile.io/osm/latest.json");if(!latest.build)throw Error("Spawnfile latest.json no incluye build.");let count=0;for(let i=0;i<tiles.length;i++){const t=tiles[i];setProgress(38+i/tiles.length*25,`Downloading Spawnfile ${i+1}/${tiles.length}`);const n=2**t.z, tileX=((t.x%n)+n)%n;const url=`https://maps.spawnfile.io/osm/${latest.build}/${t.z}/${tileX}/${t.y}.mvt`;const r=await fetch(url);if(!r.ok)throw Error(`Spawnfile tile ${t.z}/${tileX}/${t.y}: HTTP ${r.status}`);const bytes=await r.arrayBuffer();const vt=new VectorTile(new Pbf(new Uint8Array(bytes)));for(const layerName of Object.keys(vt.layers)){if(layerName==="buildings")continue;const layer=vt.layers[layerName];for(let fi=0;fi<layer.length;fi++){const f=layer.feature(fi),geom=f.loadGeometry(),props=f.properties||{};if(layerName==="roads"||layerName==="waterways"||layerName==="structures"){const mat=new THREE.LineBasicMaterial({color:layerName==="waterways"?0x55a9d9:layerName==="roads"?0xb8a98e:0x9c8b72});for(const line of geom){const pts=line.map(p=>{const [x,y]=mvtToWorld([p.x,p.y],t,c);return new THREE.Vector3(x,y,sampleTerrainAtWorld(x,y)+0.8)});if(pts.length>1){const mesh=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),mat);mesh.name=`Spawnfile_${layerName}`;group.add(mesh);count++}}}
else if(["water","land","parking"].includes(layerName)){const mat=new THREE.MeshStandardMaterial({color:layerName==="water"?0x347da8:layerName==="parking"?0x777b82:0x65765d,side:THREE.DoubleSide,roughness:1});for(const ring of geom){if(ring.length<4)continue;const points=ring.map(p=>{const [x,y]=mvtToWorld([p.x,p.y],t,c);return new THREE.Vector2(x,y)});const tris=THREE.ShapeUtils.triangulateShape(points.slice(0,-1),[]);if(!tris.length)continue;const verts=[];points.slice(0,-1).forEach(p=>verts.push(p.x,p.y,sampleTerrainAtWorld(p.x,p.y)+0.25));const idx=[];tris.forEach(q=>idx.push(...q));const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(verts,3));g.setIndex(idx);g.computeVertexNormals();const mesh=new THREE.Mesh(g,mat);mesh.name=`Spawnfile_${layerName}`;group.add(mesh);count++}}}}}return count}
function polygonCoords(geometry){if(geometry.type==="Polygon")return geometry.coordinates[0];if(geometry.type==="MultiPolygon")return geometry.coordinates.flatMap(p=>p[0]);return[]}
function addOverture(geojson,c,group){let count=0;const mat=new THREE.MeshStandardMaterial({color:0xb9b4ac,roughness:.88,side:THREE.DoubleSide});for(const feature of geojson.features||[]){const geom=feature.geometry;if(!geom)continue;const props=feature.properties||{},height=Number(props.height)||((Number(props.num_floors)||0)*3)||c.defaultHeight;if(geom.type!=="Polygon"&&geom.type!=="MultiPolygon")continue;const polygons=geom.type==="Polygon"?[geom.coordinates]:geom.coordinates;for(const poly of polygons){const ring=poly[0];const coords=ring.map(([lon,lat])=>localXY(lon,lat,c));const mesh=polygonMesh(coords,0,Math.max(2,Math.min(300,height)),mat,"Overture_Building");if(mesh){group.add(mesh);count++}}}return count}
function initViewport(){const host=$("viewport");try{state.scene=new THREE.Scene();state.scene.background=new THREE.Color(0x0b1220);state.scene.fog=new THREE.Fog(0x0b1220,3000,12000);state.camera=new THREE.PerspectiveCamera(45,Math.max(1,host.clientWidth)/Math.max(1,host.clientHeight),.1,100000);state.camera.position.set(900,-1100,950);state.renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});state.renderer.setPixelRatio(Math.min(devicePixelRatio,2));state.renderer.setSize(host.clientWidth,host.clientHeight);state.renderer.outputColorSpace=THREE.SRGBColorSpace;state.renderer.toneMapping=THREE.ACESFilmicToneMapping;host.prepend(state.renderer.domElement);state.controls=new OrbitControls(state.camera,state.renderer.domElement);state.controls.enableDamping=true;state.scene.add(new THREE.HemisphereLight(0xc8dcff,0x35402e,2));const sun=new THREE.DirectionalLight(0xffffff,2.2);sun.position.set(-500,-700,1500);state.scene.add(sun);const grid=new THREE.GridHelper(3000,30,0x34445e,0x1b2a40);grid.position.z=-3;state.scene.add(grid);const tick=()=>{requestAnimationFrame(tick);state.controls.update();state.renderer.render(state.scene,state.camera)};tick();new ResizeObserver(()=>{const w=host.clientWidth,h=host.clientHeight;if(w&&h){state.camera.aspect=w/h;state.camera.updateProjectionMatrix();state.renderer.setSize(w,h)}}).observe(host)}catch(error){console.error(error);fail("WebGL no está disponible en este navegador o contexto. Habilita aceleración gráfica e intenta de nuevo.");}}
function fitView(){if(!state.scene||!state.terrain)return;const box=new THREE.Box3().setFromObject(state.terrain),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());state.controls.target.copy(center);const span=Math.max(size.x,size.y,size.z);state.camera.position.set(center.x+span*1.1,center.y-span*1.3,center.z+span*1.0);state.camera.near=Math.max(.1,span/10000);state.camera.far=span*30;state.camera.updateProjectionMatrix();state.controls.update()}
async function generate(){$("error").hidden=true;$("download").disabled=true;state.glb=null;const btn=$("generate");btn.disabled=true;try{if(!state.scene||!state.renderer)throw Error("WebGL no está disponible. Habilita aceleración gráfica e intenta de nuevo.");const c=config(),tiles=tileList(c);state.tiles=tiles;state.exaggeration=c.ex;const group=new THREE.Group();group.name="Spawnfile_Overture_World";setProgress(2,"Preparing tile coverage");const terrain=await buildTerrain(c,tiles,group);state.terrain=terrain;const spawnCount=await addSpawnfile(c,tiles,group);let buildings=0;if(state.overture){setProgress(70,"Building Overture geometry");buildings=addOverture(state.overture,c,group)}setProgress(82,"Finalizing 3D scene");state.scene.children.filter(x=>x.userData.generated).forEach(x=>state.scene.remove(x));group.userData.generated=true;state.scene.add(group);state.objects=[group];$("empty").hidden=true;$("sceneStats").textContent=`${tiles.length} TILES · ${spawnCount} FEATURES`;$("buildingStat").textContent=buildings.toLocaleString();$("sizeStat").textContent=`${c.nx} × ${c.ny} TILES`;fitView();setProgress(92,"Exporting GLB");const exporter=new GLTFExporter();const glb=await exporter.parseAsync(group,{binary:true,onlyVisible:true});state.glb=new Blob([glb],{type:"model/gltf-binary"});$("download").disabled=false;setProgress(100,"Scene generated");}catch(e){console.error(e);fail(`${e.message}\n\nSi el error menciona CORS o Failed to fetch, el proveedor bloqueó la petición desde el navegador. Prueba otra red o consulta el README.`)}finally{btn.disabled=false}}
$("generate").addEventListener("click",generate);$("download").addEventListener("click",()=>{if(!state.glb)return;const a=document.createElement("a");a.href=URL.createObjectURL(state.glb);a.download="spawnfile_overture_terrain.glb";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)});$("fit").addEventListener("click",fitView);$("wire").addEventListener("click",()=>{state.wire=!state.wire;state.scene?.traverse(o=>{if(o.isMesh&&o.material)o.material.wireframe=state.wire});$("wire").classList.toggle("active",state.wire)});$("exaggeration").addEventListener("input",e=>$("exaggerationValue").textContent=`${Number(e.target.value).toFixed(1)}×`);$("reset").addEventListener("click",()=>{location.reload()});$("overtureFile").addEventListener("change",async e=>{const f=e.target.files?.[0];if(!f)return;try{const j=JSON.parse(await f.text());if(!j.features||!Array.isArray(j.features))throw Error("El archivo no contiene un FeatureCollection GeoJSON válido.");state.overture=j;$("buildingStat").textContent=j.features.length.toLocaleString();$("status").textContent=`Overture loaded: ${j.features.length} features`}catch(err){fail(`No se pudo leer GeoJSON: ${err.message}`)}});
initViewport();
