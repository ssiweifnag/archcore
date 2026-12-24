// ArchCore — GLTF export for 3D floor plans.
// Zero-dependency minimal GLTF 2.0 writer. All geometry is packed into a
// single binary buffer embedded as a base64 data URI, so exported .gltf
// files load standalone in common viewers (Blender, three.js/cad-viewer…).

export function spatialProgrammeToGltf(programme, options = {}) {
  const {
    includeCorridor = true,
    includeCore = true,
    includeSlabs = true,
    includeWalls = true,
    includeRooms = true,
  } = options;

  const { footprint, levels, floorHeight } = programme;
  const { w, d } = footprint;

  const gltf = {
    asset: {
      version: "2.0",
      generator: "ArchCore floorplan.mjs",
      copyright: "ArchCore · 逢甲大學建築專業學院",
    },
    scene: 0,
    scenes: [{ name: "ArchCore 3D Floor Plan", nodes: [] }],
    nodes: [],
    meshes: [],
    materials: [
      { name: "slab", pbrMetallicRoughness: { baseColorFactor: [0.11, 0.20, 0.28, 0.92], metallicFactor: 0.0, roughnessFactor: 0.9 } },
      { name: "wall", pbrMetallicRoughness: { baseColorFactor: [0.11, 0.27, 0.38, 0.9], metallicFactor: 0.0, roughnessFactor: 0.85 } },
      { name: "core", pbrMetallicRoughness: { baseColorFactor: [0.92, 0.76, 0.49, 0.95], metallicFactor: 0.0, roughnessFactor: 0.7 } },
      { name: "corridor", pbrMetallicRoughness: { baseColorFactor: [0.54, 0.68, 0.76, 0.1], metallicFactor: 0.0, roughnessFactor: 0.9 } },
      { name: "room-primary", pbrMetallicRoughness: { baseColorFactor: [0.47, 0.83, 0.74, 0.12], metallicFactor: 0.0, roughnessFactor: 0.9 } },
      { name: "room-public", pbrMetallicRoughness: { baseColorFactor: [0.92, 0.76, 0.49, 0.12], metallicFactor: 0.0, roughnessFactor: 0.9 } },
      { name: "room-support", pbrMetallicRoughness: { baseColorFactor: [0.54, 0.68, 0.76, 0.1], metallicFactor: 0.0, roughnessFactor: 0.9 } },
      { name: "room-service", pbrMetallicRoughness: { baseColorFactor: [0.91, 0.54, 0.42, 0.1], metallicFactor: 0.0, roughnessFactor: 0.9 } },
    ],
    accessors: [],
    bufferViews: [],
    buffers: [{ byteLength: 0 }],
  };

  const matIndex = {
    slab: 0,
    wall: 1,
    core: 2,
    corridor: 3,
    "room-primary": 4,
    "room-public": 5,
    "room-support": 6,
    "room-service": 7,
  };

  function boxGeometry(x, y, z, bw, bh, bd) {
    const vertices = [
      [x, y, z], [x + bw, y, z], [x + bw, y + bh, z], [x, y + bh, z],
      [x, y, z + bd], [x + bw, y, z + bd], [x + bw, y + bh, z + bd], [x, y + bh, z + bd],
    ];
    const indices = [
      0, 1, 2, 0, 2, 3, // bottom
      4, 7, 6, 4, 6, 5, // top
      0, 4, 5, 0, 5, 1, // front
      2, 6, 7, 2, 7, 3, // back
      0, 3, 7, 0, 7, 4, // left
      1, 5, 6, 1, 6, 2, // right
    ];
    return { vertices, indices };
  }

  const slabGeometry = (x, y, z, bw, bd, thickness = 0.3) => boxGeometry(x, y, z, bw, thickness, bd);
  const wallGeometry = (x, y, z, bw, bh, thickness = 0.2) => boxGeometry(x, y, z, bw, bh, thickness);

  const stride = floorHeight;

  // Collect per-part geometry; the binary buffer is assembled afterwards so
  // every accessor can reference absolute byte offsets into one buffer.
  const meshGeometries = [];
  const addGeometry = (vertices, indices, material, name) => {
    meshGeometries.push({ vertices, indices, material, name });
  };

  levels.forEach((level, li) => {
    const z0 = li * stride;
    const floorName = `L${li + 1}`;

    if (includeSlabs) {
      const { vertices, indices } = slabGeometry(0, z0, 0, w, d, 0.3);
      addGeometry(vertices, indices, "slab", `${floorName}-slab`);
    }

    if (includeCorridor && level.corridor && level.corridor.w > 0 && level.corridor.d > 0) {
      const c = level.corridor;
      const { vertices, indices } = slabGeometry(c.x, z0, c.y, c.w, c.d, 0.02);
      addGeometry(vertices, indices, "corridor", `${floorName}-corridor`);
    }

    if (includeCore && level.core && level.core.w > 0 && level.core.d > 0) {
      const k = level.core;
      const { vertices, indices } = boxGeometry(k.x, z0, k.y, k.w, floorHeight, k.d);
      addGeometry(vertices, indices, "core", `${floorName}-core`);
    }

    if (includeWalls) {
      const wallTop = z0 + 1.2; // WALL_CUT
      const { vertices: v1, indices: i1 } = wallGeometry(0, z0, 0, 0.2, wallTop, d);
      addGeometry(v1, i1, "wall", `${floorName}-wall-x0`);
      const { vertices: v2, indices: i2 } = wallGeometry(0, z0, 0, w, wallTop, 0.2);
      addGeometry(v2, i2, "wall", `${floorName}-wall-y0`);
      if (li === levels.length - 1) {
        const { vertices: v3, indices: i3 } = wallGeometry(0, z0 + wallTop, d, w, 0.2, 0.2);
        addGeometry(v3, i3, "wall", `${floorName}-parapet-y-d`);
        const { vertices: v4, indices: i4 } = wallGeometry(w, z0 + wallTop, 0, 0.2, 0.2, d);
        addGeometry(v4, i4, "wall", `${floorName}-parapet-x-w`);
      }
    }

    if (includeRooms) {
      level.placed.forEach((room) => {
        const material = `room-${room.cat || "support"}`;
        const { vertices, indices } = boxGeometry(room.x, z0, room.y, room.w, 0.02, room.d);
        addGeometry(vertices, indices, material, `${floorName}-room-${room.id}`);
      });
    }
  });

  // Assemble one binary buffer: all positions (Float32) then all indices
  // (Uint32). POSITION accessors carry min/max as the spec requires.
  let totalVerts = 0;
  let totalIdx = 0;
  for (const geo of meshGeometries) {
    geo.vertStart = totalVerts;
    geo.idxStart = totalIdx;
    totalVerts += geo.vertices.length;
    totalIdx += geo.indices.length;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const v of geo.vertices) {
      for (let a = 0; a < 3; a += 1) {
        if (v[a] < min[a]) min[a] = v[a];
        if (v[a] > max[a]) max[a] = v[a];
      }
    }
    geo.min = min;
    geo.max = max;
  }

  const positions = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIdx);
  for (const geo of meshGeometries) {
    geo.vertices.forEach((v, i) => {
      const o = (geo.vertStart + i) * 3;
      positions[o] = v[0];
      positions[o + 1] = v[1];
      positions[o + 2] = v[2];
    });
    // Indices stay local to each primitive's POSITION accessor — adding the
    // global vertStart here makes strict loaders (Blender) read out of range.
    geo.indices.forEach((idx, i) => {
      indices[geo.idxStart + i] = idx;
    });
  }

  const posBytes = positions.byteLength;
  const idxBytes = indices.byteLength;
  if (posBytes + idxBytes > 0) {
    const buf = new Uint8Array(posBytes + idxBytes);
    buf.set(new Uint8Array(positions.buffer, positions.byteOffset, posBytes), 0);
    buf.set(new Uint8Array(indices.buffer, indices.byteOffset, idxBytes), posBytes);
    gltf.buffers[0] = {
      uri: `data:application/octet-stream;base64,${Buffer.from(buf).toString("base64")}`,
      byteLength: buf.byteLength,
    };
    gltf.bufferViews = [
      { buffer: 0, byteOffset: 0, byteLength: posBytes, target: 34962 },
      { buffer: 0, byteOffset: posBytes, byteLength: idxBytes, target: 34963 },
    ];
  }

  for (const geo of meshGeometries) {
    const posAcc = gltf.accessors.length;
    gltf.accessors.push({
      bufferView: 0,
      byteOffset: geo.vertStart * 12,
      componentType: 5126,
      count: geo.vertices.length,
      type: "VEC3",
      min: geo.min,
      max: geo.max,
    });
    const idxAcc = gltf.accessors.length;
    gltf.accessors.push({
      bufferView: 1,
      byteOffset: geo.idxStart * 4,
      componentType: 5125,
      count: geo.indices.length,
      type: "SCALAR",
    });
    const meshIndex = gltf.meshes.length;
    gltf.meshes.push({
      name: geo.name,
      primitives: [
        {
          attributes: { POSITION: posAcc },
          indices: idxAcc,
          material: matIndex[geo.material],
        },
      ],
    });
    gltf.nodes.push({ name: geo.name, mesh: meshIndex, translation: [0, 0, 0], children: [] });
    gltf.scenes[0].nodes.push(gltf.nodes.length - 1);
  }

  return gltf;
}

/**
 * Export GLTF as a self-contained .gltf JSON string (geometry embedded as a
 * base64 data URI — no external .bin needed).
 */
export function exportGltf(programme, options = {}) {
  const gltf = spatialProgrammeToGltf(programme, options);
  return JSON.stringify(gltf, null, 2);
}

export function exportGlb(programme, options = {}) {
  // Minimal GLB binary format: header + JSON chunk + BIN chunk
  const gltf = spatialProgrammeToGltf(programme, options);
  const jsonText = JSON.stringify(gltf);
  const jsonBytes = new TextEncoder().encode(jsonText);
  const jsonPadded = new Uint8Array(Math.ceil(jsonBytes.length / 4) * 4);
  jsonPadded.set(jsonBytes);
  // Fill padding with spaces
  for (let i = jsonBytes.length; i < jsonPadded.length; i++) jsonPadded[i] = 0x20;
  // Build binary buffer data
  // We need to reconstruct the buffer data from accessors... simpler: return JSON for now
  // Real GLB would need proper buffer layout. For cad-viewer, .gltf JSON works.
  return jsonPadded; // Return Uint8Array for .gltf
}
