// Generates public/models/edge-ai-module.glb: a stylised edge-AI system-on-module (Jetson/IGX-class layout) as NAMED parts
// so the hero can animate an exploded view. Geometry only (no textures); materials are assigned at runtime.
//   cd frontend && node scripts/gen-chip-glb.mjs
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import fs from "node:fs";

// GLTFExporter expects browser Blob/FileReader; Node has Blob, so a tiny FileReader shim is enough.
globalThis.FileReader = class {
  readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); this.onload?.({ target: this }); }); }
  readAsDataURL(b) { b.arrayBuffer().then((r) => { this.result = `data:${b.type};base64,${Buffer.from(r).toString("base64")}`; this.onloadend?.(); this.onload?.({ target: this }); }); }
};
const rng = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rand = rng(20240611);

const scene = new THREE.Scene();
scene.name = "edge-ai-module";
const add = (name, geo, x, y, z) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name })); m.name = name; m.position.set(x, y, z); scene.add(m); return m; };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const roundedBox = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 1, r); // 1 segment keeps the GLB small
const noUV2 = (g) => { g.deleteAttribute("uv1"); return g; };

const SOC = { x: -0.35, z: 0 };
add("pcb", roundedBox(4.0, 0.1, 2.6, 0.05), 0, 0, 0);

// passives: ~70 tiny 0402/0603-style parts scattered on free PCB area (merged into one mesh)
const passives = [];
const free = (x, z) => !(Math.abs(x - SOC.x) < 0.95 && Math.abs(z - SOC.z) < 0.95) && !(x > 0.75 && x < 1.65 && Math.abs(z) < 1.0) && !(z > 0.95) && !(x < -1.5 && Math.abs(z) > 0.6 && Math.abs(z) < 1.1);
while (passives.length < 70) {
  const x = (rand() - 0.5) * 3.7, z = (rand() - 0.5) * 2.3;
  if (!free(x, z)) continue;
  const horizontal = rand() > 0.5, w = 0.07 + rand() * 0.05, d = 0.04 + rand() * 0.02, h = 0.035;
  const g = new THREE.BoxGeometry(horizontal ? w : d, h, horizontal ? d : w);
  g.translate(x, 0.05 + h / 2, z);
  passives.push(noUV2(g));
}
add("passives", mergeGeometries(passives), 0, 0, 0);

add("memory_a", box(0.8, 0.07, 0.6), 1.2, 0.085, -0.62);
add("memory_b", box(0.8, 0.07, 0.6), 1.2, 0.085, 0.62);
add("flash_a", box(0.36, 0.05, 0.36), -1.68, 0.075, -0.88);
add("flash_b", box(0.36, 0.05, 0.36), -1.68, 0.075, 0.88);
add("connector", box(3.2, 0.12, 0.2), 0, 0.11, 1.17);
add("connector_pins", new THREE.BoxGeometry(3.1, 0.016, 0.12), 0, 0.178, 1.17);

// (BGA solder balls are generated at runtime as an InstancedMesh - no geometry shipped for them)
add("soc_substrate", box(1.5, 0.05, 1.5), SOC.x, 0.13, SOC.z);
add("die", box(0.72, 0.05, 0.72), SOC.x, 0.18, SOC.z);

// heat-spreader / stiffener frame with an opening that leaves the die exposed
const outer = new THREE.Shape(), s = 0.68, r = 0.06;
outer.moveTo(-s + r, -s); outer.lineTo(s - r, -s); outer.quadraticCurveTo(s, -s, s, -s + r); outer.lineTo(s, s - r); outer.quadraticCurveTo(s, s, s - r, s);
outer.lineTo(-s + r, s); outer.quadraticCurveTo(-s, s, -s, s - r); outer.lineTo(-s, -s + r); outer.quadraticCurveTo(-s, -s, -s + r, -s);
const hole = new THREE.Path(), h = 0.43; hole.moveTo(-h, -h); hole.lineTo(-h, h); hole.lineTo(h, h); hole.lineTo(h, -h); hole.lineTo(-h, -h); outer.holes.push(hole);
const frame = new THREE.ExtrudeGeometry(outer, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 3 });
frame.rotateX(-Math.PI / 2); frame.translate(0, -0.035, 0);
add("ihs", frame, SOC.x, 0.19, SOC.z);

// heat sink: base plate + 12 fins (merged), floating above the module
const hs = [new THREE.BoxGeometry(1.3, 0.06, 1.3)];
for (let i = 0; i < 12; i++) { const f = new THREE.BoxGeometry(0.045, 0.36, 1.3); f.translate(-0.6 + i * 0.109, 0.21, 0); hs.push(f); }
add("heatsink", mergeGeometries(hs.map(noUV2)), SOC.x, 0.62, SOC.z);

const NEEDS_UV = new Set(["pcb", "soc_substrate", "die"]);
for (const m of scene.children) if (!NEEDS_UV.has(m.name)) { m.geometry.deleteAttribute("uv"); m.geometry.deleteAttribute("uv1"); }
for (const m of scene.children) console.log(m.name.padEnd(16), "verts", m.geometry.attributes.position.count, "tris", (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3);
const out = await new Promise((res, rej) => new GLTFExporter().parse(scene, res, rej, { binary: true }));
fs.writeFileSync(new URL("../public/models/edge-ai-module.glb", import.meta.url), Buffer.from(out));
console.log("wrote public/models/edge-ai-module.glb", (out.byteLength / 1024).toFixed(1), "KB;", scene.children.length, "named parts:", scene.children.map((c) => c.name).join(", "));
