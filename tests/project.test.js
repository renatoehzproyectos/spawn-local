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
