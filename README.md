# Head & Neck Atlas

An interactive, fully labeled atlas of human head and neck anatomy that runs in the browser.

| View | What it shows |
| --- | --- |
| **3D Dissection** | 1,188 named structures built from real human-derived 3D anatomy: skin regions, muscles, fasciae, 176 arterial segments and branches, veins and dural sinuses, cranial and cervical nerves, glands, lymph nodes, pharynx and airway, eye and ear, skull and cervical spine, all 28 modelled teeth, cartilages, joints, meninges, brain (252 parts: gyri, sulci, deep nuclei, ventricles) and spinal cord. Tissue shaders (fibre-oriented muscle and tendon, bone porosity, skin pores, glossy vessels), ambient occlusion, layer opacity, dissection presets, a section plane with filled cut surfaces, search, and atlas-style leader labels computed from what is actually visible on screen. |
| **MRI Sections** | Sagittal, coronal and axial sections through a 1 mm labeled voxel volume of the same model, rendered as synthetic T1, T2, FLAIR or CT (or a colored segmentation). Every pixel is identifiable; labels, outlines, window/level, localizers and a per-slice structure list work like a radiology teaching atlas. |
| **Skin & Scalp** | Painted histology-style sections: skin from stratum corneum to deep fascia with appendages, plexuses and receptors, and the scalp (S·C·A·L·P) through skull, meninges and cortex. Numbered labels with descriptions and clinical notes. |
| **Teeth** | Permanent and primary dental charts (Universal, FDI and Palmer numbering) with eruption ages, roots, cusps, nerve and blood supply for every tooth, plus a labeled section through a lower first molar. |
| **Branches** | Expandable trees of every named arterial branch (aortic arch to cortical MCA branches), the twelve cranial nerves with their divisions plus the cervical and brachial plexuses, and the venous drainage. Branches that exist in the 3D model open there. |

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
- Skin, scalp and tooth plates are schematic illustrations drawn to textbook proportions, not measurements.

## Credits and licences

- 3D geometry: **BodyParts3D**, © The Database Center for Life Science, licensed under [CC BY-SA 2.1 Japan](https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en). Mitsuhashi N. et al. *BodyParts3D: 3D structure database for anatomical concepts.* Nucleic Acids Res. 2009;37:D782-5.
- Extended and labeled models: **Z-Anatomy**, the open-source atlas of anatomy, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- Structure descriptions: adapted from Wikipedia via Z-Anatomy, CC BY-SA.

The files in `data/` are derivatives of these works and are shared under the same CC BY-SA terms.
