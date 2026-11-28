// Dental data for the 3D dentition: numbering systems and per-tooth facts.
export const TOOTH_TYPES = {
  I1: { name: 'Central incisor', roots: { U: '1 (conical)', L: '1 (flattened)' }, cusps: 'Incisal edge (3 mamelons when newly erupted)', erupt: { U: '7–8 yr', L: '6–7 yr' }, fn: 'Cutting and biting' },
  I2: { name: 'Lateral incisor', roots: { U: '1', L: '1' }, cusps: 'Incisal edge', erupt: { U: '8–9 yr', L: '7–8 yr' }, fn: 'Cutting' },
  C: { name: 'Canine', roots: { U: '1 (longest in the mouth, about 17 mm)', L: '1' }, cusps: '1 pointed cusp', erupt: { U: '11–12 yr', L: '9–10 yr' }, fn: 'Tearing; guides the bite (canine guidance)' },
  P1: { name: 'First premolar', roots: { U: '2 (buccal and palatal)', L: '1' }, cusps: { U: '2 (buccal, palatal)', L: '2 (large buccal, small lingual)' }, erupt: { U: '10–11 yr', L: '10–12 yr' }, fn: 'Tearing and grinding' },
  P2: { name: 'Second premolar', roots: { U: '1', L: '1' }, cusps: { U: '2', L: '2–3' }, erupt: { U: '10–12 yr', L: '11–12 yr' }, fn: 'Grinding' },
  M1: { name: 'First molar', roots: { U: '3 (mesiobuccal, distobuccal, palatal)', L: '2 (mesial, distal)' }, cusps: { U: '4 (+ cusp of Carabelli)', L: '5' }, erupt: { U: '6–7 yr', L: '6–7 yr' }, fn: 'Grinding; key to the occlusion' },
  M2: { name: 'Second molar', roots: { U: '3', L: '2' }, cusps: { U: '3–4', L: '4' }, erupt: { U: '12–13 yr', L: '11–13 yr' }, fn: 'Grinding' },
};
const ORDER = ['M3', 'M2', 'M1', 'P2', 'P1', 'C', 'I2', 'I1'];
const MESH_TYPE = [[/medial incisor/i, 'I1'], [/lateral incisor/i, 'I2'], [/canine/i, 'C'], [/first premolar/i, 'P1'], [/second premolar/i, 'P2'], [/first molar/i, 'M1'], [/second molar/i, 'M2']];
const PALMER = { UR: '⏌', UL: '⎿', LL: '⎾', LR: '⏋' };

// info for a 3D tooth mesh (name like "Upper first molar tooth", side 'L' | 'R')
export function toothInfo(name, side) {
  const tm = MESH_TYPE.find(([re]) => re.test(name)); if (!tm) return null;
  const type = tm[1], arch = /^Upper/i.test(name) ? 'U' : 'L', i = ORDER.indexOf(type), q = arch + side;
  const uni = { UR: i + 1, UL: 16 - i, LL: 17 + i, LR: 32 - i }[q];
  const fdi = { UR: 10, UL: 20, LL: 30, LR: 40 }[q] + (8 - i);
  const T = TOOTH_TYPES[type], val = (v) => typeof v === 'object' ? v[arch] : v;
  const ant = type.startsWith('I') || type === 'C';
  return {
    type, arch, side, uni, fdi, palmer: PALMER[q] + (8 - i), name: T.name,
    rows: [
      ['Erupts', val(T.erupt)], ['Roots', val(T.roots)], ['Cusps', val(T.cusps)], ['Function', T.fn],
      ['Pulp nerve', arch === 'U' ? (ant ? 'Anterior superior alveolar nerve (from infra-orbital, V2)' : type.startsWith('P') ? 'Middle superior alveolar nerve (V2)' : 'Posterior superior alveolar nerve (V2)') : (ant ? 'Incisive branch of inferior alveolar nerve (V3)' : 'Inferior alveolar nerve (V3)')],
      ['Gingiva', arch === 'U' ? (ant ? 'Labial: superior alveolar and infra-orbital; palatal: nasopalatine' : 'Buccal: superior alveolar; palatal: greater palatine') : (ant || type === 'P1' ? 'Labial: mental nerve; lingual: lingual nerve' : 'Buccal: buccal nerve; lingual: lingual nerve')],
      ['Blood supply', arch === 'U' ? (type.startsWith('M') ? 'Posterior superior alveolar artery' : 'Anterior and middle superior alveolar arteries') : 'Inferior alveolar artery'],
    ],
  };
}
export function toothNumber(name, side, system) {
  const t = toothInfo(name, side); if (!t) return '';
  return system === 'fdi' ? String(t.fdi) : system === 'palmer' ? t.palmer : String(t.uni);
}
