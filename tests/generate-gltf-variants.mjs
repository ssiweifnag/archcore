// Test script: generate multiple GLTF variants for cad-viewer

import { buildSpatialProgramme } from "../lib/floorplan.mjs";
import { exportGltf } from "../lib/floorplan-gltf.mjs";
import { writeFileSync, mkdirSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const modelsDir = resolve(__dirname, "..", "models");
mkdirSync(modelsDir, { recursive: true });

const variants = [
  { name: "school-slope", programKey: "school", siteKey: "slope", classes: 24, seed: 42 },
  { name: "library-water", programKey: "library", siteKey: "water", area: 6800, seed: 123 },
  { name: "culture-urban", programKey: "culture", siteKey: "urban", classes: 30, seed: 7 },
  { name: "housing-oldtown", programKey: "housing", siteKey: "oldtown", classes: 48, seed: 99 },
  { name: "renewal-nature", programKey: "renewal", siteKey: "nature", area: 7200, seed: 2024 },
  { name: "exhibition-default", programKey: "exhibition", siteKey: "default", classes: 20, seed: 5 },
  { name: "generic-default", programKey: "generic", siteKey: "default", area: 5000, seed: 1 },
];

console.log("Generating GLTF variants for cad-viewer...\n");

for (const v of variants) {
  const programme = buildSpatialProgramme({
    programKey: v.programKey,
    siteKey: v.siteKey,
    seed: v.seed,
    lang: "zh",
    area: v.area || 0,
    classes: v.classes || 0,
  });

  const gltfJson = exportGltf(programme, {
    includeCorridor: true,
    includeCore: true,
    includeSlabs: true,
    includeWalls: true,
    includeRooms: true,
  });

  const fileName = `floorplan-${v.name}.gltf`;
  const filePath = resolve(modelsDir, fileName);
  writeFileSync(filePath, gltfJson);

  console.log(`✅ ${fileName}`);
  console.log(`   GFA: ${programme.gfa} m² | Floors: ${programme.floors} | Footprint: ${programme.footprint.w}×${programme.footprint.d}m`);
  console.log(`   URL: http://127.0.0.1:4178/?dir=C:\\Users\\panbo\\.claude\\archcore&file=models/${fileName}\n`);
}

console.log("🎉 All variants generated!");
console.log(`Models directory: ${modelsDir}`);