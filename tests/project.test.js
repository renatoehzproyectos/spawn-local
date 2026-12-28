import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("the HTML uses a valid local import map", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const match = html.match(/<script type="importmap">\s*(\{[\s\S]*?\})\s*<\/script>/);

  assert.ok(match, "index.html must define an import map");
  const imports = JSON.parse(match[1]).imports;
  assert.equal(imports.three, "./vendor/three/build/three.module.js");
  assert.equal(imports["three/addons/"], "./vendor/three/addons/");
});

test("the application imports all vendor aliases", async () => {
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");

  assert.match(app, /from "three"/);
  assert.match(app, /from "three\/addons\/controls\/OrbitControls\.js"/);
  assert.match(app, /from "three\/addons\/exporters\/GLTFExporter\.js"/);
  assert.match(app, /from "@mapbox\/vector-tile"/);
  assert.match(app, /from "pbf"/);
});

test("the initial terrain settings use the native raster without vertical exaggeration", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

  assert.match(html, /id="zoom"[^>]*max="15" value="15"/);
  assert.match(html, /value="256" selected>Native raster/);
  assert.match(html, /id="exaggeration"[^>]*value="1"/);
  assert.doesNotMatch(html, /value="384"/);
});

test("terrain and map layers are scaled to local ground meters", async () => {
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");

  assert.match(app, /function localGroundScale\(lat\)\{return Math\.cos/);
  assert.match(app, /tileWidth=40075016\.68557849\/2\*\*c\.z\*localGroundScale\(c\.lat\)/);
  assert.match(app, /function mvtToWorld\(pt,t,c\)\{const tileW=40075016\.68557849\/2\*\*c\.z\*localGroundScale\(c\.lat\)/);
});
