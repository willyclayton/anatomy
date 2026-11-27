import { loadFBX } from './load.mjs';
import * as THREE from 'three';
const file = process.argv[2];
const t0=Date.now();
const g = loadFBX(file);
const out=[];
g.traverse(o=>{
  if(o.isMesh){
    const b=new THREE.Box3().setFromObject(o);
    const path=[]; let p=o.parent; while(p && p!==g){path.unshift(p.name); p=p.parent;}
    out.push({name:o.name, path:path.join('/'), v:o.geometry.attributes.position.count, min:b.min.toArray().map(x=>+x.toFixed(1)), max:b.max.toArray().map(x=>+x.toFixed(1)), mat:(Array.isArray(o.material)?o.material.map(m=>m.name).join('|'):o.material.name)});
  }
});
console.error('loaded', file, out.length, 'meshes in', Date.now()-t0,'ms');
console.log(JSON.stringify(out));
