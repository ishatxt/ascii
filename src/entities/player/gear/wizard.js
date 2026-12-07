import { ellipsoidGeometry, limbGeometry } from '../../../render/glyphGeometry.js';
import { shellGeometry, bandGeometry, boxGeometry, mergeGeometries, sub, foldLines, limb, gripFist, clumpGeometry, orientTo } from '../heroGeo.js';
import { panelSkirt } from './sheet.js';
import { buildFreeHand } from './hands.js';

// THE HERMIT (phases 1B / 1C): a weathered wilderness sage — wild silver hair and a full layered
// beard instead of a pointed hat, a heavy draped cowl-mantle over a patched slate-moss robe, a
// thick braided hemp belt with a pouch/scroll, wide rolled sleeves, and two tools: a carved rowan
// wand and a gnarled rootwood staff (weapon slot, swapped with X; spells on 1–5).
//
//   head   wizard.hat     wild swept-back silver hair locks, bushy brows, full multi-tiered beard,
//                         moustache, and weathered temple braids (no hat; `hidesHair: true` kept
//                         so the custom hair clumps replace the default cap cleanly)
//   chest  wizard.robe    layered cross-wrap hermit tunic, draped shoulder cowl/mantle, double
//                         braided rope belt with hanging cord ends
//   arms   wizard.sleeves ragged-cuff layered sleeves with forearm wraps and higher-detail joints
//   waist  wizard.skirt   WIZARD_PANELS (panelSkirt): six heavy, asymmetric weathered panels
//   weapon wizard.wand /  carved rowan twig wand with raw amber crystal, and a gnarled rootwood
//          wizard.staff  staff cradling a glowing spirit-stone in twisted branches
//
// Reuses heroGeo.js builders and animator constraints (DIM.drawnTip, panelSkirt) and keeps the
// exported identifiers (`WIZARD_ITEMS`, `WIZARD_TOOLS`, `WIZARD_LOADOUT`, `WIZARD_TINT`) drop-in
// compatible with the rest of the rig.

// ---------------------------------------------------------------- head: wild hair, brows & full hermit beard
/** Multi-tiered beard, moustache, wild swept hair, and temple locks in head space. Higher segment
 *  counts (`cols: 8, rows: 5`) and overlapping clumps create a fuller, more organic silhouette. */
function buildBeard(head, M, mesh) {
  const strand = (L, w, base, dir, bend, curl) =>
    sub(orientTo(clumpGeometry(L, w, w * 0.58, { curl, taper: 0.78, cols: 8, rows: 5 }), base, dir, bend), 1);

  const hairParts = [
    // full multi-layered beard: deep center mass + splayed outer & under-layers
    strand(0.21, 0.052, [0, 0.055, 0.072], [0, -1, 0.25], [0, 0, 1], 0.24),
    strand(0.185, 0.04, [0.036, 0.058, 0.07], [0.22, -1, 0.25], [0.18, 0, 1], 0.22),
    strand(0.185, 0.04, [-0.036, 0.058, 0.07], [-0.22, -1, 0.25], [-0.18, 0, 1], 0.22),
    strand(0.15, 0.032, [0.064, 0.068, 0.058], [0.42, -1, 0.2], [0.3, 0, 1], 0.2),
    strand(0.15, 0.032, [-0.064, 0.068, 0.058], [-0.42, -1, 0.2], [-0.3, 0, 1], 0.2),

    // heavy drooping hermit moustache
    strand(0.088, 0.02, [0.02, 0.1, 0.095], [0.55, -0.5, 0.48], [0.35, 0, 1], 0.34),
    strand(0.088, 0.02, [-0.02, 0.1, 0.095], [-0.55, -0.5, 0.48], [-0.35, 0, 1], 0.34),

    // bushy overhanging eyebrows for strong top-down facial expression
    strand(0.048, 0.013, [0.018, 0.168, 0.096], [0.85, -0.18, 0.32], [0, 0.2, 1], 0.14),
    strand(0.048, 0.013, [-0.018, 0.168, 0.096], [-0.85, -0.18, 0.32], [0, 0.2, 1], 0.14),

    // long temple locks framing the cheeks
    strand(0.17, 0.03, [0.094, 0.175, 0.015], [0.24, -1, 0.16], [0.22, 0, 1], 0.2),
    strand(0.17, 0.03, [-0.094, 0.175, 0.015], [-0.24, -1, 0.16], [-0.22, 0, 1], 0.2),

    // wild swept-back crown & nape mane (replaces the pointed hat)
    strand(0.22, 0.058, [0, 0.235, -0.02], [0, -0.78, -0.62], [0, 0.3, -1], 0.26),
    strand(0.2, 0.05, [0.055, 0.225, -0.01], [0.32, -0.82, -0.52], [0.25, 0.2, -1], 0.24),
    strand(0.2, 0.05, [-0.055, 0.225, -0.01], [-0.32, -0.82, -0.52], [-0.25, 0.2, -1], 0.24),
    strand(0.16, 0.042, [0.088, 0.2, 0.01], [0.48, -0.85, -0.32], [0.4, 0.1, -1], 0.22),
    strand(0.16, 0.042, [-0.088, 0.2, 0.01], [-0.48, -0.85, -0.32], [-0.4, 0.1, -1], 0.22),
    // windswept top locks so the crown has natural volume from above
    strand(0.13, 0.044, [0, 0.242, 0.035], [0, 0.22, -0.96], [0, 1, -0.2], 0.25),
    strand(0.115, 0.036, [0.042, 0.236, 0.03], [0.26, 0.18, -0.94], [0.2, 1, -0.2], 0.22),
    strand(0.115, 0.036, [-0.042, 0.236, 0.03], [-0.26, 0.18, -0.94], [-0.2, 1, -0.2], 0.22),
  ];

  mesh(head, mergeGeometries(hairParts), M.hem);
}

/** Hermit head slot: no pointed hat — instead builds the full wild hair/beard silhouette plus a
 *  weathered braided leather headband holding the mane back. */
function buildHat({ head, M, mesh }) {
  buildBeard(head, M, mesh);
  // weathered leather brow-cord / circlet keeping hair out of the eyes
  mesh(head, sub(bandGeometry(0.106, 0.112, 0.018, 24).translate(0, 0.198, -0.004), 1), M.leather);
  mesh(head, sub(bandGeometry(0.108, 0.114, 0.008, 24).translate(0, 0.198, -0.004), 0), M.piping);
  // small bone/brass bead clasp at the temple
  mesh(head, ellipsoidGeometry(0.012, 0.012, 0.01, { widthSegs: 8, heightSegs: 6 }), M.trim, 0.098, 0.198, 0.038);
}

// ---------------------------------------------------------------- chest: cross-wrap robe, draped cowl & hemp belt
function buildRobe({ spine, chest, M, BODY, REST, mesh }) {
  const ySp = (h) => h - REST.spine, yCh = (h) => h - REST.chest;
  const SHELL = BODY.shell, top = SHELL[SHELL.length - 1];
  const rings = [...SHELL, { y: top.y + 0.022, rx: 0.062, rz: 0.06 }].map((r) => ({
    ...r, rx: r.rx + 0.01, rz: r.rz + 0.01, gap: 0, y: ySp(r.y),
  }));

  // overlapping cross-front hermit tunic with deep fold relief
  const g = foldLines(shellGeometry(rings, { sub: 4, cols: 32 }), (x, y, z) =>
    (z > 0 ? 0.55 + 10 * (x - (ySp(1.45) - y) * 0.72) : 0.12 * Math.sin(x * 28)),
  );
  mesh(spine, g, M.coat);

  // layered inner linen shirt collar + weathered shawl/cowl mantle draped over the shoulders
  mesh(chest, sub(bandGeometry(0.102, 0.094, 0.056, 24).translate(0, yCh(1.5), 0.006), 0), M.shirt);
  const COWL = [
    { y: yCh(1.515), rx: 0.112, rz: 0.104, cz: 0.004 },
    { y: yCh(1.475), rx: 0.148, rz: 0.132, cz: -0.004 },
    { y: yCh(1.425), rx: 0.176, rz: 0.152, cz: -0.012 },
    { y: yCh(1.385), rx: 0.188, rz: 0.16, cz: -0.016 },
  ];
  const cowlGeo = foldLines(shellGeometry(COWL, { sub: 3, cols: 30 }), (x, y, z) =>
    (z > 0.03 ? 0.45 + 8 * Math.abs(x) : 0.18 * Math.cos(x * 22)),
  );
  mesh(chest, cowlGeo, M.facing);
  // trim border along the bottom edge of the cowl mantle
  mesh(chest, sub(bandGeometry(0.186, 0.158, 0.016, 28).translate(0, yCh(1.39), -0.015), 1), M.piping);

  // thick triple-wrapped hemp rope belt with heavy side knot & hanging cord tassels
  const W = SHELL[1], ry = ySp(1.19), cz = W.cz ?? 0;
  mesh(spine, sub(bandGeometry(W.rx + 0.026, W.rz + 0.026, 0.024, 36).translate(0, ry + 0.012, cz), 0), M.leather);
  mesh(spine, sub(bandGeometry(W.rx + 0.029, W.rz + 0.029, 0.022, 36).translate(0, ry - 0.005, cz), 1), M.leather);
  mesh(spine, sub(bandGeometry(W.rx + 0.025, W.rz + 0.025, 0.018, 36).translate(0, ry - 0.02, cz), 0), M.piping);
  mesh(spine, mergeGeometries([
    boxGeometry(0.064, 0.054, 0.034, 0.104, ry - 0.004, 0.112, 0, -0.5, 0.2),
    sub(boxGeometry(0.028, 0.125, 0.022, 0.114, ry - 0.075, 0.122, 0, -0.45, 0.14), 1),
    sub(boxGeometry(0.024, 0.105, 0.02, 0.092, ry - 0.065, 0.126, 0, -0.55, 0.26), 1),
  ]), M.leather);
}

// ---------------------------------------------------------------- arms: layered hermit sleeves & forearm wraps
function buildSleeves(ctx) {
  const { arms, sword, M, DIM, BODY, mesh } = ctx;
  const [ua0, ua1] = BODY.upperArm, [fa0, fa1] = BODY.foreArm, HK = BODY.hand;
  {
    const F = gripFist(HK);
    mesh(sword, mergeGeometries([F.fingers, F.thumb, F.ridge]), M.skin);
  }
  const deltoid = (side) =>
    sub(ellipsoidGeometry(...BODY.deltoid, { widthSegs: 14, heightSegs: 10 }).translate(side * 0.008, -0.02, 0), 1);

  for (const side of ['R', 'L']) {
    const s = side === 'R' ? -1 : 1, { upper, fore } = arms[side];
    mesh(upper, mergeGeometries([
      sub(limb({ length: DIM.upperArm, r0: ua0 + 0.01, r1: ua1 + 0.024, bulge: 0.006, radial: 14 }), 1),
      deltoid(s),
    ]), M.coat);

    // wide draped forearm sleeve stopping slightly short so wrapped wrists show beneath
    const sleeveLen = DIM.foreArm - 0.022;
    mesh(fore, sub(limb({ length: sleeveLen, r0: fa0 + 0.014, r1: fa1 + 0.056, bulge: 0.006, radial: 16 }), 1), M.coat);
    // folded contrasting cuff & dark inner sleeve lining
    mesh(fore, sub(bandGeometry(fa1 + 0.058, fa1 + 0.058, 0.032, 22).translate(0, -sleeveLen, 0), 0), M.facing);
    mesh(fore, sub(bandGeometry(fa1 + 0.06, fa1 + 0.06, 0.01, 22).translate(0, -sleeveLen + 0.016, 0), 1), M.piping);
    mesh(fore, bandGeometry(fa1 + 0.028, fa1 + 0.028, 0.05, 18).translate(0, -sleeveLen, 0), M.lining);
    // cloth/leather wrist binding underneath the wide cuff
    mesh(fore, sub(bandGeometry(fa1 + 0.007, fa1 + 0.007, 0.038, 16).translate(0, -(DIM.foreArm - 0.012), 0), 0), M.leather);
  }
  const H = buildFreeHand(ctx);
  return { offHand: H.offHand, keep: H.keep };
}

// ---------------------------------------------------------------- waist: heavy weathered robe panels
/** Six layered panels with slightly richer flare and a weathered contrast hem band (`hemFrom`). */
export const WIZARD_PANELS = [
  { az: 0.5, w: [0.145, 0.195, 0.25], len: [0.34, 0.29], strips: [], fork: [], out: 0.005, flare: 0.16, edge: -1, skew: 1, slant: 0.035, hemFrom: 0.72 },
  { az: -0.5, w: [0.145, 0.195, 0.25], len: [0.34, 0.29], strips: [], fork: [], out: 0.005, flare: 0.16, edge: 1, skew: -1, slant: 0.035, hemFrom: 0.72 },
  { az: 1.55, w: [0.135, 0.185, 0.26], len: [0.36, 0.31], strips: [], fork: [], out: 0, flare: 0.32, hemFrom: 0.76 },
  { az: -1.55, w: [0.135, 0.185, 0.26], len: [0.36, 0.31], strips: [], fork: [], out: 0, flare: 0.32, hemFrom: 0.76 },
  { az: 2.55, w: [0.175, 0.255, 0.34], len: [0.38, 0.33], strips: [], fork: [], out: 0.009, flare: 0.26, edge: 1, skew: -1.3, slant: 0.055, hemFrom: 0.78 },
  { az: -2.55, w: [0.175, 0.255, 0.34], len: [0.38, 0.33], strips: [], fork: [], out: 0.009, flare: 0.26, edge: -1, skew: 1.3, slant: 0.055, hemFrom: 0.78 },
];
const buildSkirt = (ctx) => panelSkirt(ctx, WIZARD_PANELS, { seed: 151 });

// ---------------------------------------------------------------- weapon: carved rowan wand & gnarled rootwood staff
export const WAND_DIMS = { drawnTip: 0.44, bladeBase: 0.08, bladeTip: 0.5 };

function buildWand({ sword, M, mesh, joint }) {
  // organic tapered rowan branch with subtle curve/bulge
  mesh(sword, sub(limbGeometry({ length: 0.41, r0: 0.013, r1: 0.007, radial: 10, rings: 6, bulge: 0.002 }), 1), M.leather, 0, 0, -0.06);
  // wrapped cord grip + bone pommel cap
  mesh(sword, sub(limbGeometry({ length: 0.125, r0: 0.0165, r1: 0.0155, radial: 12, rings: 4 }), 0), M.facing, 0, 0, -0.055);
  mesh(sword, ellipsoidGeometry(0.019, 0.019, 0.017, { widthSegs: 10, heightSegs: 6 }), M.trim, 0, 0, -0.068);
  // bronze/brass binding rings and raw amber shard held at the tip
  mesh(sword, bandGeometry(0.0175, 0.0175, 0.014, 14).rotateX(Math.PI / 2).translate(0, 0, 0.09), M.trim);
  mesh(sword, bandGeometry(0.022, 0.022, 0.02, 14).rotateX(Math.PI / 2).translate(0, 0, 0.35), M.trim);
  mesh(sword, ellipsoidGeometry(0.018, 0.018, 0.046, { widthSegs: 8, heightSegs: 6 }), M.gem, 0, 0, 0.39);
  return { gem: joint(sword, 0, 0, 0.41) };
}

export const STAFF_DIMS = { drawnTip: 0.89, bladeBase: 0.16, bladeTip: 1.0 };

function buildStaff({ sword, M, mesh, joint }) {
  // heavy gnarled rootwood shaft
  mesh(sword, sub(limbGeometry({ length: 0.82, r0: 0.021, r1: 0.015, radial: 12, rings: 7, bulge: 0.0045 }), 1), M.leather, 0, 0, -0.08);
  // wrapped moss-cloth grip, brass bands, and shod foot ferrule
  mesh(sword, sub(limbGeometry({ length: 0.18, r0: 0.024, r1: 0.023, radial: 12, rings: 4 }), 0), M.facing, 0, 0, -0.075);
  mesh(sword, bandGeometry(0.025, 0.025, 0.018, 14).rotateX(Math.PI / 2).translate(0, 0, 0.11), M.trim);
  mesh(sword, bandGeometry(0.022, 0.022, 0.016, 14).rotateX(Math.PI / 2).translate(0, 0, 0.61), M.trim);
  mesh(sword, ellipsoidGeometry(0.022, 0.022, 0.02, { widthSegs: 10, heightSegs: 6 }), M.trim, 0, 0, -0.086);

  // twisted root crown cradling a glowing spirit-stone
  mesh(sword, ellipsoidGeometry(0.054, 0.054, 0.064, { widthSegs: 12, heightSegs: 8 }), M.leather, 0, 0, 0.77);
  mesh(sword, bandGeometry(0.056, 0.056, 0.018, 16).rotateX(Math.PI / 2).translate(0, 0, 0.732), M.trim);
  for (const a of [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3]) {
    // organic twisted wooden tines instead of flat boxes
    const x = Math.sin(a) * 0.038, y = Math.cos(a) * 0.038;
    mesh(sword, ellipsoidGeometry(0.011, 0.011, 0.042, { widthSegs: 8, heightSegs: 6 }), M.leather, x, y, 0.842);
    mesh(sword, ellipsoidGeometry(0.007, 0.007, 0.024, { widthSegs: 6, heightSegs: 5 }), M.trim, x * 0.85, y * 0.85, 0.872);
  }
  mesh(sword, ellipsoidGeometry(0.031, 0.031, 0.042, { widthSegs: 10, heightSegs: 7 }), M.gem, 0, 0, 0.855);
  return { gem: joint(sword, 0, 0, 0.89) };
}

export const WIZARD_ITEMS = [
  { id: 'wizard.hat', slot: 'head', name: 'Hermit Mane', hidesHair: true, build: buildHat },
  { id: 'wizard.robe', slot: 'chest', name: 'Weathered Mantle Robe', build: buildRobe },
  { id: 'wizard.sleeves', slot: 'arms', name: 'Wrapped Bell Sleeves', build: buildSleeves },
  { id: 'wizard.skirt', slot: 'waist', name: 'Tattered Hermit Robe', build: buildSkirt },
  { id: 'wizard.wand', slot: 'weapon', name: 'Rowan Wand', dims: WAND_DIMS, build: buildWand },
  { id: 'wizard.staff', slot: 'weapon', name: 'Rootwood Staff', dims: STAFF_DIMS, build: buildStaff },
];

/** The two tools the hermit carries (player.switchWeapon cycles them). */
export const WIZARD_TOOLS = Object.freeze(['wizard.wand', 'wizard.staff']);

/** The hermit's kit: rowan wand in hand (rootwood staff one swap away), Wanderer's boots underneath. */
export const WIZARD_LOADOUT = Object.freeze({
  head: 'wizard.hat', chest: 'wizard.robe', shoulders: null, arms: 'wizard.sleeves',
  legs: 'wanderer.legs', waist: 'wizard.skirt', back: null, weapon: 'wizard.wand',
});

/** Weathered forest-hermit palette: deep slate-charcoal robe, warm silver-white hair/beard & hem,
 *  forest moss cowl/cuffs, aged bronze trim, and rich bark-brown leather/wood. */
export const WIZARD_TINT = {
  coat: { fill: [0.13, 0.15, 0.16] },     // weathered charcoal-slate wool
  lining: { fill: [0.09, 0.11, 0.11] },   // deep shadow lining inside cuffs
  hem: { fill: [0.76, 0.75, 0.72] },      // warm silver-white hair, beard & robe hem
  facing: { fill: [0.22, 0.31, 0.21] },   // mossy forest green cowl, cuffs & grips
  piping: { fill: [0.42, 0.44, 0.36] },   // faded lichen/oatmeal border trim
  shirt: { fill: [0.54, 0.5, 0.43] },     // unbleached homespun linen under-collar
  pants: { fill: [0.08, 0.08, 0.09] },    // dark travel trousers under the skirt
  trim: { fill: [0.68, 0.56, 0.34] },     // aged antique brass/bronze clasps & bands
  leather: { fill: [0.34, 0.24, 0.15] },  // rich weathered bark, hemp rope & wood
};