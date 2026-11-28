# Head & Neck Atlas

An interactive, fully labeled 3D atlas of human head and neck anatomy that runs in the browser. Everything happens in one 3D view with five modes:

| Mode | What it shows |
| --- | --- |
| **Anatomy** | 1,188 named structures built from real human-derived 3D anatomy: skin regions, muscles, fasciae, 176 arterial segments and branches, veins and dural sinuses, cranial and cervical nerves, glands, lymph nodes, pharynx and airway, eye and ear, skull and cervical spine, all 28 modelled teeth, cartilages, joints, meninges, brain (252 parts: gyri, sulci, deep nuclei, ventricles) and spinal cord. Natural dissection-room colors (or atlas colors), wet tissue shaders with fibre-oriented muscle and tendon, rim translucency for skin and soft tissue, soft shadows, ambient occlusion, layer opacity, dissection presets, a section plane with filled cut surfaces, search, and leader labels computed from what is actually visible. |
| **MRI** | A synthetic T1, T2, FLAIR, CT or color-atlas slice from a 1 mm labeled voxel volume, placed on a cutting plane through the 3D head so the scan sits on the cut face. Sagittal, coronal or axial, window/level, every pixel identifiable, structures labeled on the slice, and a list of everything in the current slice. |
| **Layers** | Procedural 3D tissue blocks: skin (four epidermal strata, papillary and reticular dermis, fat, fascia, muscle, follicles, glands, plexuses, receptors) and scalp to brain (S·C·A·L·P, skull tables and diploë, meninges, sinus, falx, granulations, bridging and emissary veins, cortex). Stepped layers, histology-textured cut faces, an Explode slider and a Tissue transparency slider. |
| **Teeth** | The 3D dentition with Universal, FDI or Palmer numbers on every tooth, plus eruption age, roots, cusps and nerve and blood supply; and a 3D cut-away of a lower first molar with enamel, dentin, pulp, cementum, periodontal ligament, lamina dura, alveolar bone, gingiva and the inferior alveolar bundle. |
| **Branches** | Expandable trees of every named arterial branch (aortic arch to cortical branches), the twelve cranial nerves with their divisions plus the cervical and brachial plexuses, and the venous drainage. Picking a branch highlights it and everything downstream in 3D. |

On phones the modes sit in a bottom tab bar, controls and details open as slide-up sheets, and the layout uses dynamic viewport units so browser toolbars never cover the controls.

## Run it

It is a static site with no build step. Serve the repository root with any static file server and open `index.html`:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

three.js 0.170.0 loads from jsDelivr through an import map. The mesh pack and voxel volume are gzip files that the browser decompresses with the native `DecompressionStream` API, so no WebAssembly is needed.

## Data

| File | Size | Contents |
| --- | --- | --- |
| `data/headneck.bin` | 6.1 MB | 1.56 M triangles: quantised, delta-coded positions and high-watermark-coded indices, gzip |
| `data/volume.bin` | 1.6 MB | 310 × 390 × 270 voxel label map at 1 mm (uint16 structure id, top bit = cortical bone), gzip |
| `data/structures.json` | 0.2 MB | names, side, layer, tissue category per primitive, hierarchy, anchor and bounds |
| `data/descriptions.json` | 0.6 MB | descriptions for 519 structures |

### Rebuilding the data

The scripts in `tools/` regenerate `data/` from the Z-Anatomy FBX exports:

```sh
cd tools && npm install
# Z-Anatomy repository, only the files the pipeline needs
git clone --filter=blob:none --no-checkout --depth 1 https://github.com/LluisV/Z-Anatomy ../build/za
git -C ../build/za checkout HEAD -- Resources/Models/FBX Resources/Descriptions/OriginalDescriptions
node --max-old-space-size=12000 extract.mjs     # clip head & neck, weld, simplify
node --max-old-space-size=12000 build_glb.mjs   # categorise tissues, metadata (also writes a meshopt GLB)
node build_bin.mjs                              # compact web mesh pack
node --max-old-space-size=12000 voxelize.mjs    # 1 mm label volume: parity fill, skin enclosure, fat/CSF/air/sinus rules
node desc.mjs                                   # descriptions
node client_meta.mjs                            # write ../data/
```

`node tools/build_artifact.mjs` bundles the page, CSS and modules into one HTML body (written to `build/artifact/`) with base64 text copies of the two binary files, for hosts that only serve text and image types.

How the volume is made: closed meshes are filled by a three-axis ray-parity vote, open sheets (fasciae, falx, tentorium) are rasterised as membranes, smaller structures overwrite larger ones, and the body interior comes from a skin-enclosure test. Unlabeled space is then classified as fat, cerebrospinal fluid (intracranial or bounded by brain), air (convex hull of the airway mucosa), maxillary sinus (the hollowed body of the solid maxilla), vessel lumen or vitreous.

## Accuracy notes

- The 3D geometry is a single adult male model. It has no third molars, and a few small arteries (superior thyroid, lingual, posterior auricular) are not modelled; they still appear in the Branches trees.
- The MRI view is synthetic. Signal values are typical relative intensities per tissue class, with simulated partial-volume blur, coil bias field and Rician noise. It is for learning sectional anatomy, not patient care.
- The skin, scalp and molar blocks are procedural teaching models drawn to textbook proportions with exaggerated thin layers, not measurements.

## Credits and licences

- 3D geometry: **BodyParts3D**, © The Database Center for Life Science, licensed under [CC BY-SA 2.1 Japan](https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en). Mitsuhashi N. et al. *BodyParts3D: 3D structure database for anatomical concepts.* Nucleic Acids Res. 2009;37:D782-5.
- Extended and labeled models: **Z-Anatomy**, the open-source atlas of anatomy, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- Structure descriptions: adapted from Wikipedia via Z-Anatomy, CC BY-SA.

The files in `data/` are derivatives of these works and are shared under the same CC BY-SA terms.
