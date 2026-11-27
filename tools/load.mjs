import fs from 'fs';
import * as THREE from 'three';
globalThis.self = globalThis;
globalThis.window = globalThis;
globalThis.document = { createElementNS: () => ({ style:{}, addEventListener(){}, removeEventListener(){} }) };
THREE.PropertyBinding.sanitizeNodeName = n => n;
const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
export function loadFBX(file){
  const buf = fs.readFileSync(file);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset+buf.byteLength);
  const loader = new FBXLoader();
  const origWarn = console.warn; console.warn=()=>{};
  const g = loader.parse(ab, '');
  console.warn = origWarn;
  g.updateMatrixWorld(true);
  return g;
}
