// Branching hierarchies of head & neck arteries, nerves and veins.
// Nodes whose name exists in the 3D model get a "3D" badge and open there.
import { loadMeta, descriptionHTML } from './data.js';

// node: [name, note?, children?]  (a leading '~' in the name means "same as name" for 3D lookup is disabled)
const A = (n, d, c) => ({ n, d, c });

const ARTERIES = A('Aortic arch', 'Gives the three great vessels that supply the head, neck and upper limbs.', [
  A('Brachiocephalic trunk', 'First branch of the arch; divides behind the right sternoclavicular joint.', [
    A('Right common carotid artery', 'Ascends in the carotid sheath with the internal jugular vein and vagus nerve; divides at C3–C4 (upper border of the thyroid cartilage).', [
      A('External carotid artery', 'Supplies the face, scalp, neck and jaws. Eight branches: "Some Anatomists Like Freaking Out Poor Medical Students".'),
      A('Internal carotid artery', 'No branches in the neck; enters the carotid canal to supply brain and orbit.'),
    ]),
    A('Right subclavian artery', 'Arches over the cervical pleura behind scalenus anterior; branches mirror the left side.'),
  ]),
  A('Left common carotid artery', 'Arises directly from the arch; the carotid sinus (baroreceptor) and carotid body (chemoreceptor) sit at its bifurcation.', [
    A('External carotid artery', 'Begins at the carotid bifurcation and ends in the parotid gland behind the neck of the mandible by dividing into maxillary and superficial temporal arteries.', [
      A('Superior thyroid artery', 'First branch, descends to the upper pole of the thyroid with the external laryngeal nerve.', [
        A('Infrahyoid branch'), A('Sternocleidomastoid branch'), A('Superior laryngeal artery', 'Pierces the thyrohyoid membrane with the internal laryngeal nerve.'), A('Cricothyroid branch'), A('Glandular branches (anterior, posterior, lateral)'),
      ]),
      A('Ascending pharyngeal artery', 'Smallest branch; runs up the pharyngeal wall.', [A('Pharyngeal branches'), A('Inferior tympanic artery'), A('Posterior meningeal artery')]),
      A('Lingual artery', 'Loops above the greater horn of the hyoid, passes deep to hyoglossus. Often shares a linguofacial trunk with the facial artery.', [
        A('Suprahyoid branch'), A('Dorsal lingual arteries', 'Supply the posterior tongue and palatine tonsil.'), A('Sublingual artery', 'Supplies the sublingual gland and floor of mouth.'), A('Deep lingual artery', 'Tortuous terminal branch running to the tip of the tongue.'),
      ]),
      A('Facial artery', 'Arches over the submandibular gland, crosses the mandible at the anterior border of masseter (pulse palpable here), then runs tortuously to the medial canthus.', [
        A('Ascending palatine artery'), A('Tonsillar branch', 'Main supply of the palatine tonsil; source of post-tonsillectomy bleeding.'), A('Submental artery'), A('Glandular branches'),
        A('Inferior labial artery'), A('Superior labial artery', 'Forms the labial arch with its partner; gives the septal branch to Kiesselbach area.'), A('Lateral nasal branch'), A('Angular artery', 'Terminal branch; anastomoses with the dorsal nasal branch of the ophthalmic artery (external–internal carotid link).'),
      ]),
      A('Occipital artery', 'Runs deep to the mastoid process along the occipital groove to the back of the scalp.', [
        A('Sternocleidomastoid branches'), A('Mastoid branch'), A('Auricular branch'), A('Meningeal branches'), A('Descending branch', 'Anastomoses with the deep cervical and vertebral arteries.'), A('Occipital branches'),
      ]),
      A('Posterior auricular artery', 'Runs behind the ear above the stylohyoid.', [A('Stylomastoid artery', 'Supplies the facial nerve canal and middle ear.'), A('Auricular branch'), A('Occipital branch')]),
      A('Superficial temporal artery', 'Smaller terminal branch; pulse palpable in front of the tragus. Biopsied in giant-cell arteritis.', [
        A('Transverse facial artery'), A('Middle temporal artery'), A('Zygomatico-orbital artery'), A('Frontal branch of superficial temporal artery'), A('Parietal branch'),
      ]),
      A('Maxillary artery', 'Larger terminal branch, passes deep to the neck of the mandible into the infratemporal and pterygopalatine fossae. Three parts relative to the lateral pterygoid.', [
        A('Mandibular (first) part', 'Branches pass through foramina; all supply bone or the ear and meninges.', [
          A('Deep auricular artery'), A('Anterior tympanic artery'),
          A('Middle meningeal artery', 'Enters the skull through the foramen spinosum; lies under the pterion where fractures tear it (extradural haematoma).', [A('Accessory branch of middle meningeal artery')]),
          A('Inferior alveolar artery', 'Enters the mandibular foramen with the inferior alveolar nerve.', [A('Mylohyoid branch of inferior alveolar artery'), A('Dental branches'), A('Incisive branch'), A('Mental branch of inferior alveolar artery')]),
        ]),
        A('Pterygoid (second) part', 'Muscular branches to the muscles of mastication and buccinator.', [
          A('Anterior deep temporal artery'), A('Posterior deep temporal artery'), A('Pterygoid branches'), A('Masseteric artery'), A('Buccal artery'),
        ]),
        A('Pterygopalatine (third) part', 'Branches accompany the branches of the maxillary nerve (V2).', [
          A('Posterior superior alveolar artery', 'Supplies upper molars, premolars and the maxillary sinus.'),
          A('Infra-orbital artery', 'Gives the anterior superior alveolar arteries to the upper front teeth.', [A('Anterior superior alveolar arteries')]),
          A('Descending palatine artery', '', [A('Greater palatine artery'), A('Lesser palatine arteries')]),
          A('Artery of pterygoid canal'), A('Pharyngeal branch'),
          A('Sphenopalatine artery', 'Main artery of the nasal cavity ("artery of epistaxis").', [A('Posterior lateral nasal branches of sphenopalatine artery'), A('Posterior septal branches of sphenopalatine artery')]),
        ]),
      ]),
    ]),
    A('Internal carotid artery', 'Cervical (C1), petrous (C2), lacerum (C3), cavernous (C4), clinoid (C5), ophthalmic (C6) and communicating (C7) segments.', [
      A('Caroticotympanic artery', 'Petrous segment, to the middle ear.'),
      A('Meningohypophyseal trunk', 'Cavernous segment; supplies the pituitary, tentorium and clivus dura.'),
      A('Ophthalmic artery', 'Enters the orbit through the optic canal below the optic nerve.', [
        A('Central retinal artery', 'End artery of the inner retina; occlusion causes sudden painless blindness.'), A('Lacrimal artery'), A('Short posterior ciliary arteries'), A('Long posterior ciliary arteries'),
        A('Supra-orbital artery'), A('Posterior ethmoidal artery', '', [A('Septal branches of posterior ethmoidal artery')]),
        A('Anterior ethmoidal artery', '', [A('Anterior septal branches of anterior ethmoidal artery')]), A('Supratrochlear artery'), A('Dorsal nasal artery'),
      ]),
      A('Posterior communicating artery', 'Joins the posterior cerebral artery; part of the circle of Willis. Aneurysms here can compress the oculomotor nerve.'),
      A('Anterior choroidal artery', 'Supplies the choroid plexus, optic tract and posterior limb of the internal capsule.'),
      A('Anterior cerebral artery', 'Runs in the longitudinal fissure over the corpus callosum; supplies the medial frontal and parietal lobes (leg area).', [
        A('Anterior communicating artery', 'Links both anterior cerebral arteries; the commonest site of berry aneurysm.'),
        A('Orbitofrontal branches of anterior cerebral artery'), A('Pericallosal artery'),
        A('Callosomarginal artery', '', [A('Frontal branches of callosomarginal artery')]),
      ]),
      A('Middle cerebral artery (M1-segment)', 'Largest terminal branch; runs in the lateral sulcus. Supplies the lateral hemisphere (face, arm, speech areas).', [
        A('Proximal lateral striate branches', 'Lenticulostriate arteries to the basal ganglia and internal capsule — "arteries of stroke".'), A('Distal lateral striate branches'),
        A('Insular branches of middle cerebral artery (M2)', 'M2 segment over the insula.'),
        A('Middle cerebral artery (M3-segment)', 'Opercular segment, giving the cortical (M4) branches.', [
          A('Lateral frontobasal artery'), A('Prefrontal artery'), A('Artery of precentral sulcus'), A('Artery of central sulcus'), A('Postcentral arterial branch'),
          A('Posterior parietal artery'), A('Branch to angular gyrus'), A('Temporo-occipital branch'), A('Anterior temporal branch'), A('Posterior temporal branch'),
          A('Temporal branches of middle cerebral artery'), A('Parietal branches of middle cerebral artery'),
        ]),
      ]),
    ]),
  ]),
  A('Left subclavian artery', 'Three parts relative to scalenus anterior.', [
    A('Vertebral artery', 'V1 pre-foraminal, V2 through the transverse foramina of C6–C1, V3 over the atlas, V4 intracranial through the foramen magnum.', [
      A('Spinal branches'), A('Muscular branches'), A('Anterior spinal artery', 'Both vertebrals contribute; supplies the anterior two-thirds of the cord.'),
      A('Posterior inferior cerebellar artery', 'Largest vertebral branch; occlusion causes lateral medullary (Wallenberg) syndrome.'),
      A('Basilar artery', 'Formed by both vertebral arteries at the pontomedullary junction; runs in the basilar groove of the pons.', [
        A('Anterior inferior cerebellar artery', 'Usually gives the labyrinthine artery to the inner ear.', [A('Labyrinthine artery')]),
        A('Medial pontine branches of basilar artery'), A('Lateral pontine branches of basilar artery'),
        A('Superior cerebellar artery', 'The oculomotor nerve passes between it and the posterior cerebral artery.'),
        A('Posterior cerebral artery', 'Supplies the occipital lobe (visual cortex) and inferior temporal lobe.', [
          A('Medial occipital artery'), A('Lateral occipital artery'), A('Parieto-occipital artery'), A('Posterior choroidal arteries'), A('Thalamoperforating arteries'),
        ]),
      ]),
    ]),
    A('Internal thoracic artery', 'Descends behind the costal cartilages; common coronary bypass graft.'),
    A('Thyrocervical trunk', 'Short trunk from the first part of the subclavian.', [
      A('Inferior thyroid artery', 'Arches medially behind the carotid sheath; intimately related to the recurrent laryngeal nerve.', [A('Ascending cervical artery'), A('Inferior laryngeal artery'), A('Glandular branches')]),
      A('Transverse cervical artery', '', [A('Superficial branch of transverse cervical artery'), A('Deep branch of transverse cervical artery', 'Equivalent to the dorsal scapular artery when that vessel does not arise separately.')]),
      A('Suprascapular artery', 'Passes over the superior transverse scapular ligament.'),
    ]),
    A('Costocervical trunk', '', [A('Deep cervical artery'), A('Supreme intercostal artery')]),
    A('Dorsal scapular artery', 'From the second or third part in about two-thirds of people.'),
  ]),
]);

const NERVES = A('Nerves of the head and neck', 'Twelve pairs of cranial nerves, the cervical and brachial plexuses and the cervical sympathetic trunk.', [
  A('Olfactory nerve (I)', 'Bundles of olfactory axons through the cribriform plate to the olfactory bulb. Smell.'),
  A('Optic nerve (II)', 'Tract of the brain wrapped in meninges; fibres from the nasal retinas cross in the optic chiasm.', [A('Optic chiasm'), A('Optic tract')]),
  A('Oculomotor nerve (III)', 'Passes through the cavernous sinus and superior orbital fissure.', [
    A('Superior division', 'Superior rectus and levator palpebrae superioris.'), A('Inferior division', 'Medial rectus, inferior rectus, inferior oblique; parasympathetic root of the ciliary ganglion (pupil constriction, accommodation).'),
  ]),
  A('Trochlear nerve (IV)', 'Only cranial nerve to exit dorsally; supplies the superior oblique.'),
  A('Trigeminal nerve (V)', 'Sensory to the face, scalp, eye, nasal and oral cavities, teeth; motor to the muscles of mastication.', [
    A('Sensory root of trigeminal nerve'), A('Motor root of trigeminal nerve'), A('Trigeminal ganglion', 'Sensory ganglion in Meckel cave.'),
    A('Ophthalmic nerve', 'V1 — through the superior orbital fissure.', [
      A('Frontal nerve', '', [A('Supra-orbital nerve'), A('Supratrochlear nerve')]), A('Lacrimal nerve'),
      A('Nasociliary nerve', 'Its external nasal branch explains Hutchinson sign in herpes zoster ophthalmicus.', [A('Long ciliary nerves'), A('Posterior ethmoidal nerve'), A('Anterior ethmoidal nerve'), A('Infratrochlear nerve')]),
      A('Tentorial branch'),
    ]),
    A('Maxillary nerve', 'V2 — through the foramen rotundum to the pterygopalatine fossa.', [
      A('Meningeal branch of maxillary nerve'), A('Zygomatic nerve', '', [A('Zygomaticotemporal nerve'), A('Zygomaticofacial nerve')]),
      A('Ganglionic branches to the pterygopalatine ganglion', '', [A('Greater palatine nerve'), A('Lesser palatine nerves'), A('Nasopalatine nerve'), A('Posterior superior nasal nerves')]),
      A('Posterior superior alveolar nerve', 'Upper molars.'),
      A('Infra-orbital nerve', 'Exits at the infra-orbital foramen.', [A('Middle superior alveolar nerve', 'Upper premolars.'), A('Anterior superior alveolar nerve', 'Upper incisors and canine.'), A('Inferior palpebral branches'), A('External nasal branches'), A('Superior labial branches')]),
    ]),
    A('Mandibular nerve', 'V3 — through the foramen ovale; the only division with motor fibres.', [
      A('Meningeal branch (nervus spinosus)'), A('Nerve to medial pterygoid', 'Also supplies tensor tympani and tensor veli palatini.'),
      A('Anterior division of mandibular nerve', 'Mainly motor.', [A('Buccal nerve', 'The only sensory branch of the anterior division: cheek skin and mucosa.'), A('Masseteric nerve'), A('Deep temporal nerves'), A('Nerve to lateral pterygoid')]),
      A('Posterior division of mandibular nerve', 'Mainly sensory.', [
        A('Auriculotemporal nerve', 'Encircles the middle meningeal artery; carries parasympathetic fibres to the parotid.'),
        A('Lingual nerve', 'General sensation to the anterior two-thirds of the tongue; joined by the chorda tympani.', [A('Chorda tympani')]),
        A('Inferior alveolar nerve', 'Enters the mandibular foramen; anaesthetised for lower dental work.', [A('Nerve to mylohyoid muscle', 'Mylohyoid and anterior belly of digastric.'), A('Dental branches'), A('Incisive branch'), A('Mental nerve', 'Chin and lower lip.')]),
      ]),
    ]),
  ]),
  A('Abducens nerve (VI)', 'Long intracranial course over the petrous apex and through the cavernous sinus; lateral rectus.'),
  A('Facial nerve (VII)', 'Muscles of facial expression, taste to the anterior two-thirds of the tongue, lacrimal, nasal and submandibular/sublingual glands.', [
    A('Greater petrosal nerve', 'Parasympathetic to the lacrimal gland via the pterygopalatine ganglion.'), A('Nerve to stapedius', 'Damping of loud sounds; lesions cause hyperacusis.'),
    A('Chorda tympani', 'Crosses the tympanic membrane; taste and submandibular/sublingual secretion.'),
    A('Posterior auricular nerve'), A('Digastric branch'), A('Stylohyoid branch'),
    A('Parotid plexus (terminal branches)', '"To Zanzibar By Motor Car": temporal, zygomatic, buccal, marginal mandibular, cervical.', [A('Temporal branches'), A('Zygomatic branches'), A('Buccal branches'), A('Marginal mandibular branch'), A('Cervical branch')]),
  ]),
  A('Vestibulocochlear nerve (VIII)', 'Through the internal acoustic meatus with the facial nerve.', [A('Vestibular nerve', 'Balance.'), A('Cochlear nerve', 'Hearing.')]),
  A('Glossopharyngeal nerve (IX)', 'Through the jugular foramen.', [A('Tympanic nerve', 'Continues as the lesser petrosal nerve to the otic ganglion and parotid.'), A('Carotid sinus branch'), A('Pharyngeal branches'), A('Nerve to stylopharyngeus'), A('Tonsillar branches'), A('Lingual branches', 'Taste and general sensation, posterior third of the tongue.')]),
  A('Vagus nerve (X)', 'Descends in the carotid sheath to thorax and abdomen.', [A('Auricular branch'), A('Pharyngeal branch', 'Motor to most pharyngeal and palatal muscles.'), A('Superior laryngeal nerve', '', [A('Internal laryngeal nerve', 'Sensory above the vocal folds.'), A('External laryngeal nerve', 'Cricothyroid; at risk in thyroidectomy.')]), A('Recurrent laryngeal nerve', 'All intrinsic laryngeal muscles except cricothyroid; loops under the subclavian (right) or arch of aorta (left).'), A('Cardiac branches')]),
  A('Accessory nerve (XI)', 'Spinal root supplies sternocleidomastoid and trapezius; crosses the posterior triangle superficially.'),
  A('Hypoglossal nerve (XII)', 'All muscles of the tongue except palatoglossus; carries C1 fibres that form the superior root of the ansa cervicalis.'),
  A('Cervical plexus (C1–C4)', 'Ventral rami deep to sternocleidomastoid.', [
    A('Lesser occipital nerve'), A('Great auricular nerve'), A('Transverse cervical nerve'), A('Supraclavicular nerves'),
    A('Ansa cervicalis', 'Superior root (C1) and inferior root (C2–C3); supplies the infrahyoid strap muscles.'),
    A('Phrenic nerve', 'C3, C4, C5 "keep the diaphragm alive"; descends on scalenus anterior.'),
  ]),
  A('Roots of brachial plexus', 'C5–T1 emerging between scalenus anterior and medius.', [
    A('Superior trunk of brachial plexus', 'C5–C6; Erb point.', [A('Anterior division of superior trunk of brachial plexus'), A('Posterior division of superior trunk of brachial plexus'), A('Suprascapular nerve'), A('Subclavian nerve')]),
    A('Middle trunk of brachial plexus', 'C7.', [A('Anterior division of middle trunk of brachial plexus'), A('Posterior division of middle trunk of brachial plexus')]),
    A('Inferior trunk of brachial plexus', 'C8–T1.', [A('Anterior division of inferior trunk of brachial plexus'), A('Posterior division of inferior trunk of brachial plexus')]),
    A('Dorsal scapular nerve', 'From C5; rhomboids and levator scapulae.'), A('Long thoracic nerve', 'C5–C7; serratus anterior.'),
  ]),
  A('Sympathetic trunk', 'Cervical part with three ganglia; postganglionic fibres follow the arteries to the head.', [A('Ganglia of sympathetic trunk', 'Superior, middle and inferior (stellate) cervical ganglia. Interruption causes Horner syndrome.'), A('Sympathetic nerves')]),
]);

const VEINS = A('Venous drainage of the head and neck', 'Brain → dural sinuses → internal jugular vein; face and scalp → facial, retromandibular and external jugular veins.', [
  A('Dural venous sinuses', 'Valveless channels between the two layers of dura.', [
    A('Superior sagittal sinus', 'Along the attached border of the falx; receives superior cerebral veins and CSF via arachnoid granulations.'),
    A('Inferior sagittal sinus', 'In the free edge of the falx.'),
    A('Straight sinus', 'Formed by the inferior sagittal sinus and great cerebral vein.'),
    A('Occipital sinus'), A('Confluence of sinuses', 'Meeting point at the internal occipital protuberance.'),
    A('Transverse sinus', 'Grooves the occipital bone along the tentorium attachment.', [A('Sigmoid sinus', 'S-shaped course to the jugular foramen, behind the mastoid air cells (risk in mastoiditis).')]),
    A('Cavernous sinus', 'Either side of the sella; contains the internal carotid artery and abducens nerve, with III, IV, V1 and V2 in its lateral wall.', [A('Anterior intercavernous sinus'), A('Posterior intercavernous sinus'), A('Superior petrosal sinus'), A('Inferior petrosal sinus'), A('Basilar venous plexus'), A('Superior ophthalmic vein', 'Connects facial veins to the cavernous sinus — the danger triangle of the face.'), A('Inferior ophthalmic vein')]),
  ]),
  A('Internal jugular vein', 'Begins at the jugular foramen as the continuation of the sigmoid sinus; runs in the carotid sheath and joins the subclavian vein.', [
    A('Inferior petrosal sinus'), A('Pharyngeal veins'),
    A('Common facial vein', '', [
      A('Facial vein', 'Valveless; communicates with the cavernous sinus via ophthalmic veins and the pterygoid plexus.', [A('Angular vein'), A('Superior labial vein'), A('Inferior labial veins'), A('Submental vein')]),
      A('Anterior division of retromandibular vein'),
    ]),
    A('Lingual vein'), A('Superior thyroid vein'), A('Middle thyroid vein'),
  ]),
  A('Retromandibular vein', 'Formed in the parotid by the superficial temporal and maxillary veins.', [A('Superficial temporal veins'), A('Maxillary veins', 'Drain the pterygoid venous plexus.'), A('Anterior division of retromandibular vein'), A('Posterior division of retromandibular vein')]),
  A('External jugular vein', 'Formed by the posterior division of the retromandibular and the posterior auricular veins; crosses sternocleidomastoid.', [A('Posterior auricular vein'), A('Transverse cervical vein'), A('Suprascapular vein'), A('Anterior jugular vein')]),
  A('Subclavian vein', 'Joins the internal jugular to form the brachiocephalic vein.', [A('Right subclavian vein'), A('Left subclavian vein')]),
]);

const TREES = {
  arteries: { title: 'Arteries', root: ARTERIES, color: '#d8352d', preset: 'arteries' },
  nerves: { title: 'Nerves', root: NERVES, color: '#e9c64a', preset: 'nerves' },
  veins: { title: 'Veins & sinuses', root: VEINS, color: '#3f66cc', preset: 'vessels' },
};

export function initBranches(root, goto3D) {
  root.textContent = '';
  const head = document.createElement('div'); head.className = 'plate-head';
  head.innerHTML = `<h2>Branches</h2><p>Every named branch from the aortic arch to the cortical arteries, the twelve cranial nerves with their divisions, and the venous drainage. Items marked <span class="has3d" style="font:500 10px var(--font-mono);color:var(--accent);border:1px solid currentColor;border-radius:3px;padding:0 3px">3D</span> exist in the model and open there.</p>`;
  const tabs = document.createElement('div'); tabs.className = 'tree-tabs';
  tabs.innerHTML = Object.entries(TREES).map(([k, t], i) => `<button type="button" class="chip${i === 0 ? ' on' : ''}" data-tree="${k}">${t.title}</button>`).join('') + `<button type="button" class="btn" data-expand style="margin-left:auto">Expand all</button>`;
  const wrap = document.createElement('div'); wrap.className = 'trees';
  const treeEl = document.createElement('div'); treeEl.className = 'tree';
  const detail = document.createElement('div'); detail.className = 'tree-detail';
  wrap.append(treeEl, detail);
  root.append(head, tabs, wrap);
  let meta = null, names = new Map(), current = 'arteries', selBtn = null;
  const has3d = (n) => names.has(n.toLowerCase());
  const render = () => {
    const T = TREES[current];
    const build = (node, depth) => {
      const li = document.createElement('li');
      if (node.c && depth >= 2) li.classList.add('collapsed');
      const b = document.createElement('button'); b.type = 'button'; b.className = 'node';
      b.innerHTML = `<span class="tw">${node.c ? (li.classList.contains('collapsed') ? '+' : '−') : ''}</span><i style="background:${T.color}"></i><span>${node.n}</span>${has3d(node.n) ? '<span class="has3d">3D</span>' : ''}${node.c ? `<span class="mnemonic">${node.c.length}</span>` : ''}`;
      b.addEventListener('click', (e) => {
        if (node.c && (e.target.classList.contains('tw') || selBtn === b)) { li.classList.toggle('collapsed'); b.querySelector('.tw').textContent = li.classList.contains('collapsed') ? '+' : '−'; }
        if (selBtn) selBtn.classList.remove('on'); selBtn = b; b.classList.add('on');
        showDetail(node, T);
      });
      li.append(b);
      if (node.c) { const ul = document.createElement('ul'); node.c.forEach(ch => ul.append(build(ch, depth + 1))); li.append(ul); }
      return li;
    };
    treeEl.textContent = '';
    const ul = document.createElement('ul'); ul.append(build(T.root, 0)); treeEl.append(ul);
    showDetail(T.root, T);
  };
  const showDetail = (node, T) => {
    const wiki = meta && meta.desc[node.n.toLowerCase()];
    const kids = node.c ? node.c.map(c => c.n) : [];
    detail.innerHTML = `<p class="eyebrow">${T.title}</p><h3>${node.n}</h3>
      ${node.d ? `<p>${node.d}</p>` : ''}
      ${kids.length ? `<p class="muted small">${kids.length} branch${kids.length > 1 ? 'es' : ''}: ${kids.join(', ')}.</p>` : ''}
      ${has3d(node.n) ? `<div class="btns"><button type="button" class="btn primary" data-open3d>Show in 3D</button></div>` : '<p class="muted small">Not modelled in the 3D dataset.</p>'}
      ${wiki ? `<div class="desc">${descriptionHTML(wiki.split('\n').slice(0, 5).join('\n'))}</div><p class="desc-src">Text adapted from Wikipedia via Z-Anatomy (CC BY-SA).</p>` : ''}`;
    detail.querySelector('[data-open3d]')?.addEventListener('click', () => goto3D({ preset: T.preset, names: [node.n] }));
  };
  tabs.addEventListener('click', e => {
    const b = e.target.closest('[data-tree]');
    if (b) { current = b.dataset.tree; tabs.querySelectorAll('[data-tree]').forEach(x => x.classList.toggle('on', x === b)); render(); }
    if (e.target.closest('[data-expand]')) treeEl.querySelectorAll('li.collapsed').forEach(li => { li.classList.remove('collapsed'); const tw = li.querySelector(':scope > .node .tw'); if (tw) tw.textContent = '−'; });
  });
  loadMeta().then(m => { meta = m; for (const s of m.list) names.set(s.name.toLowerCase(), s.id); render(); }).catch(() => render());
  render();
  return {};
}
