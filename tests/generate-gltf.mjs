// Test script: generate GLTF from floorplan engine and save for cad-viewer

import { buildSpatialProgramme } from "../lib/floorplan.mjs";
import { exportGltf } from "../lib/floorplan-gltf.mjs";
import { writeFileSync, mkdirSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Generate a test programme
const programme = buildSpatialProgramme({
  programKey: "school",
  siteKey: "slope",
  seed: 42,
  lang: "zh",
  area: 0,
  classes: 24,
});

console.log("Generated spatial programme:");
console.log(`  GFA: ${programme.gfa} m²`);
console.log(`  Floors: ${programme.floors}`);
console.log(`  Footprint: ${programme.footprint.w} × ${programme.footprint.d} m`);
console.log(`  Levels: ${programme.levels.length}`);

// Export GLTF
const gltfJson = exportGltf(programme, {
  includeCorridor: true,
  includeCore: true,
  includeSlabs: true,
  includeWalls: true,
  includeRooms: true,
});

// Save to project models directory
const modelsDir = resolve(__dirname, "..", "models");
mkdirSync(modelsDir, { recursive: true });

const gltfPath = resolve(modelsDir, "floorplan-school-slope-seed42.gltf");
writeFileSync(gltfPath, gltfJson);

console.log(`\n✅ GLTF saved to: ${gltfPath}`);
console.log(`   File size: ${(gltfJson.length / 1024).toFixed(1)} KB`);
console.log(`\n📱 View in cad-viewer:`);
console.log(`   http://127.0.0.1:4178/?dir=C:\\Users\\panbo\\.claude\\archcore&file=models/floorplan-school-slope-seed42.gltf`);