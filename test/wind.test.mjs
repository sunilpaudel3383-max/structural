// Wind loads against the worked examples of the IITK-GSDMA explanatory handbook on IS 875 (Part 3) (document Wind06),
// and against values read from the code tables. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import "../js/wind-code.js";

const { compute, getKa, getWalls, getCf, getCpi, frictionalDrag, ROOFS } = globalThis.WindCode;
const base = {
  vb: 47, lifeKey: "50", terrainKey: "2", k3: 1, k4: 1, L: 50, W: 10, H: 5, storyH: 5,
  roofType: "flat", ridge: "L", slope: 0, rise: 2, spans: 4, steep: 60, blockage: 0, fascia: 0, overhang: 0,
  opening: "0.5", trib: 10, kd: 0.9, kc: 1, kaMode: "auto", method: "table5", cfDrag: 0.02, lowRise: false
};
const run = extra => compute({ ...base, ...extra });
const near = (a, b, tol = 0.006) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);
const cpe = (r, theta) => Object.fromEntries(r.roof.cases.find(c => c.theta === theta).zones.map(z => [z.id, z.cpe]));
const local = (r, id) => r.localRows.find(l => l.id === id).cp;

test("Example 1: flat roof", () => {
  const r = run({ trib: 500 });
  near(r.eave.pz, 1.3254, 0.0001);
  near(getKa(50), 0.867, 0.001);
  near(r.pdRoof, 0.954, 0.001);
  assert.deepEqual(cpe(r, 0), { EF: -0.8, GH: -0.4 });
  assert.deepEqual(cpe(r, 90), { EG: -0.8, FH: -0.4 });
  assert.deepEqual(r.walls.Y, { ww: 0.7, lw: -0.25, side: -0.6 });
  assert.deepEqual(r.walls.X, { ww: 0.7, lw: -0.1, side: -0.5 });
  near(r.minP, -1.3 * 0.954, 0.001);                          // roof suction 1.2402 kN/m²
  near(r.wallRows.find(w => w.dir === "Y" && w.name === "Windward wall").net[1].p, 1.1448, 0.001);
  near(run({ trib: 50 }).wallRows.find(w => w.dir === "X" && w.name === "Windward wall").net[1].p, 1.2408, 0.001);
});

test("Example 4: pitched roof at 15°", () => {
  const r = run({ roofType: "gable", slope: 15 });
  near(cpe(r, 0).EF, -0.8); near(cpe(r, 0).GH, -0.4);
  near(cpe(r, 90).EG, -0.75); near(cpe(r, 90).FH, -0.6);
  near(local(r, "1"), -1.2); assert.equal(local(r, "2"), null); assert.equal(local(r, "3"), null); near(local(r, "4"), -1.2);
  assert.equal(local(r, "W"), -1.0);
  near(r.roof.y, 1.5); near(r.walls.localWidth, 2.5);
  near(getKa(25), 0.9); near(getKa(51.76), 0.864, 0.001); near(getKa(56.7), 0.858, 0.001);
  near(r.pdRoof, 1.193, 0.001);
});

test("Example 5: the same building 18 m high", () => {
  const r = run({ roofType: "gable", slope: 15, H: 18, opening: "0.2" });
  near(cpe(r, 0).EF, -0.75); near(cpe(r, 0).GH, -0.6);
  near(cpe(r, 90).EG, -0.8); near(cpe(r, 90).FH, -0.8);
  near(local(r, "1"), -1.75); near(local(r, "2"), -1.75); near(local(r, "3"), -1.5); near(local(r, "4"), -1.2);
  assert.deepEqual(r.walls.Y, { ww: 0.7, lw: -0.4, side: -0.7 });
  assert.deepEqual(r.walls.X, { ww: 0.8, lw: -0.1, side: -0.5 });
  near(r.eave.k2, 1.062, 0.001);                              // the handbook rounds this to 1.07
});

test("Examples 8 and 9: monoslope roof at 10°, closed and with the high side open", () => {
  const r = run({ roofType: "mono", slope: 10 });
  assert.deepEqual([0, 45, 135, 180].map(t => [cpe(r, t).H, cpe(r, t).L]), [[-1, -0.5], [-1, -0.8], [-0.8, -1], [-0.4, -1]]);
  assert.deepEqual(cpe(r, 90), { "w/2": -1, rest: -0.5 });
  const open = { ...base, opening: "openL" };
  assert.deepEqual(getCpi(open, "Y").map(c => c.value), [0.8, -0.4]);
  assert.deepEqual(getCpi(open, "X").map(c => c.value), [-0.5]);
});

test("Example 15: hipped roof", () => {
  const r = run({ L: 20, roofType: "hip", slope: 15 });
  near(cpe(r, 0).MN, -0.6); near(cpe(r, 90).M, -0.64); near(cpe(r, 90).N, -0.32);
  near(local(r, "1"), -0.96); near(local(r, "4"), -1.2);
});

test("Examples 16 to 18: open canopies", () => {
  const v = (r, load) => r.roof.cases.find(c => c.load === load).zones.map(z => z.cpe);
  const duo = b => run({ roofType: "canopyDuo", slope: 15, blockage: b });
  assert.deepEqual(v(duo(0), "min"), [-0.8, -0.8]); assert.deepEqual(v(duo(0), "max"), [0.4, 0.4]);
  near(v(duo(1), "min")[0], -1.2);
  assert.deepEqual(["0", "1", "2", "3"].map(i => duo(0).localRows.find(l => l.id === i)).map(l => [l.cpPos, l.cp]), [[0.9, -0.9], [1.9, -1.7], [1.4, -1.4], [0.4, -1.8]]);
  const vee = run({ roofType: "canopyTrough", slope: 15, blockage: 0.82 });
  near(v(vee, "min")[0], -0.764); near(v(vee, "max")[0], 0.5);
  near(local(vee, "0"), -1.05); near(local(vee, "1"), -1.63); near(local(vee, "2"), -1.85); near(local(vee, "3"), -1.09);
  const mono = run({ roofType: "canopyMono", slope: 10, L: 20, W: 5, H: 3, terrainKey: "3", trib: 100 });
  near(mono.top.pz, 1.0975, 0.001); near(mono.pdRoof, 0.79, 0.001);
  assert.deepEqual([v(mono, "max")[0], v(mono, "min")[0]], [0.5, -0.9]);
  assert.deepEqual(mono.localRows.map(l => [l.cpPos, l.cp]), [[1.2, -1.5], [2.4, -2.0], [1.6, -2.1]]);
});

test("Curved, multi-span and saw-tooth tables", () => {
  const arch = cpe(run({ roofType: "curved", L: 40, W: 20, rise: 5 }), 0);
  near(arch.C2, -0.5); near(arch.C, -0.95); assert.equal(arch.lee, -0.4);
  near(cpe(run({ roofType: "curvedGround", L: 40, W: 20, rise: 5 }), 0).C1, 0.35);
  const multi = run({ roofType: "multi", L: 60, W: 48, spans: 6, slope: 15 });
  const m = cpe(multi, 0);
  near(m.a, -0.9); near(m.b, -0.6); near(m.c, -0.4); near(m.d, -0.3); near(m.z, -0.45);
  assert.deepEqual(cpe(multi, 90), { h1: -0.8, h2: -0.6, h3: -0.2 });
  assert.deepEqual(cpe(run({ roofType: "saw", L: 60, W: 48, spans: 6, slope: 20 }), 180), { a: -0.5, b: -0.3, c: -0.3, d: -0.3, m: -0.4, n: -0.6, x: -0.6, z: -0.1 });
});

test("Wind pressure follows the wind direction, whichever way the plan is entered", () => {
  const a = run({ roofType: "gable", slope: 15 }), b = run({ L: 10, W: 50, ridge: "W", roofType: "gable", slope: 15 });
  near(a.totalFx, b.totalFy, 1e-9); near(a.totalFy, b.totalFx, 1e-9);
  assert.equal(a.roof.cases[0].axis, "Y"); assert.equal(b.roof.cases[0].axis, "X");
});

test("Every roof is covered exactly once in plan, and closes in the vertical plane", () => {
  for(const roofType of Object.keys(ROOFS)) for(const [L, W, ridge] of [[50, 20, "L"], [24, 20, "L"], [20, 24, "W"], [20, 50, "W"]]){
    const r = run({ roofType, L, W, ridge, slope: 12 });
    r.roof.cases.forEach(c => {
      near(c.zones.reduce((s, z) => s + z.A, 0), L * W, 1e-6);
      const poly = z => z.plan.reduce((s, q) => s + Math.abs(q.reduce((t, [x, y], i) => { const [a, b] = q[(i + 1) % q.length]; return t + x * b - a * y; }, 0)) / 2, 0);
      c.zones.forEach(z => near(poly(z), z.A, 1e-6));
      assert.ok(Number.isFinite(c.uplift[0]));
    });
    assert.ok([r.totalFx, r.totalFy, r.momentX, r.momentY].every(v => Number.isFinite(v) && v > 0), roofType);
  }
});

test("Design pressure floor, tall buildings, Fig. 4 and frictional drag", () => {
  near(run({ kaMode: "0.8", kc: 0.9 }).levels[0].pdX, 0.7 * 1.3254, 0.001);
  assert.ok(getWalls(70, 10, 10).label.includes("≥ 6"));
  near(getCf(10, 10, 100), 1.72, 0.01);
  // d = 50, b = 10, h = 5: 0.02 (50 − 20)(10 + 10) pd
  near(frictionalDrag(50, 10, 5, 0.02, 1), 12, 1e-9);
  assert.equal(frictionalDrag(20, 15, 15, 0.02, 1), 0);
});
