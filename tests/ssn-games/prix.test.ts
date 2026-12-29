import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { along, bend, beside, covered, laneAt, LAP, LAPS, PACE, PRIX, ROUND_FLAGS, spotAt, tucked } from "../../lib/ssn-world/games-prix";
import { FLAG, has, newRow, readRound, writeRound, type Round } from "../../lib/ssn-world/games-round";
import { cardOf, FLAGS, QUICKEST, RULES } from "../../lib/ssn-world/games-rules";
import { startOf } from "../../lib/ssn-world/games-session";
import { nearestOn } from "../../lib/ssn-world/traffic-roads";
import { TOP_SPEED } from "../../lib/ssn-live/protocol";
import type { Point } from "../../lib/ssn-world/types";
import { random } from "../../lib/ssn-world/geo";
import { Campus, LAND } from "./crowd";

const campus = JSON.parse(readFileSync("public/ssn/campus.json", "utf8")) as { roads: { line: Point[]; width: number }[] };
const round = (extra: Partial<Round> = {}): Round => ({ game: "prix", id: 7, phase: "play", at: 1_800_000_000_000, seed: 4242, a: 0, b: 0, c: 0, rows: [newRow(3), newRow(77)], ...extra });

test("the track is the ring road, all the way round", () => {
  assert.ok(LAP > 800 && LAP < 900, `${LAP}`);
  for (let s = 0; s < LAP; s += 2) {
    const { x, z } = spotAt(s);
    assert.ok(campus.roads.some(({ line, width }) => nearestOn(line, [x, z]).away < width / 2), `off the road at ${s}: ${x}, ${z}`);
  }
  assert.ok(ROUND_FLAGS.some(([x, z]) => Math.hypot(x + 187, z + 40.2) < 1) && ROUND_FLAGS.some(([x, z]) => Math.hypot(x - 203, z - 24) < 1), "flags at both hairpins");
  assert.equal(PRIX.length, ROUND_FLAGS.length * LAPS);
});

test("everybody's place comes from how far they have really gone", () => {
  const passed: number[] = [];
  let flags = 0;
  for (let s = -8; s < LAP * LAPS - 1; s += 1) {
    const { x, z } = spotAt(s);
    if (Math.hypot(PRIX[flags][0] - x, PRIX[flags][1] - z) < FLAGS) flags = Math.min(flags + 1, PRIX.length - 1);
    passed.push(covered(flags, x, z));
  }
  for (let i = 1; i < passed.length; i++) assert.ok(passed[i] >= passed[i - 1] - 0.01 && passed[i] - passed[i - 1] < FLAGS + 5, `${i}: ${passed[i - 1]} then ${passed[i]}`);
  assert.ok(Math.abs(passed[0] + 8) < 0.01, `${passed[0]}`);
});

test("the grid is behind the line, on the road, with room for eight", () => {
  const rows = Array.from({ length: 8 }, (_, i) => newRow(i));
  const spots = rows.map((_, i) => startOf(round({ rows }), i, LAND).at);
  spots.forEach((spot, i) => {
    assert.ok(along(...spot) > LAP - 12);
    assert.ok(nearestOn(campus.roads[80].line, spot).away < 3);
    for (const other of spots.slice(i + 1)) assert.ok(Math.hypot(spot[0] - other[0], spot[1] - other[1]) > 1.4);
  });
});

test("a slipstream is behind somebody going your way, and no faster than the server believes", () => {
  const rider = (metres: number, right = 0, speed = 12) => {
    const [x, z] = beside(metres, right);
    return { x, z, yaw: spotAt(metres).yaw, speed };
  };
  assert.ok(tucked(rider(30), rider(36)));
  assert.ok(!tucked(rider(36), rider(30)), "not in front");
  assert.ok(!tucked(rider(30), rider(36, 3.5)), "not alongside");
  assert.ok(!tucked(rider(30), rider(50)), "not from far back");
  assert.ok(!tucked(rider(30), rider(36, 0, 2)), "not behind somebody parked");
  assert.ok(!tucked(rider(30), { ...rider(36), yaw: rider(36).yaw + Math.PI }), "not behind somebody coming the other way");
  assert.ok(PACE.tow < TOP_SPEED[3]);
});

test("the hairpins are sharp and the rest is not", () => {
  const sharp = Array.from({ length: Math.floor(LAP) }, (_, s) => s).filter(s => bend(s) > 1.2);
  assert.ok(sharp.length > 10 && sharp.length < 60, `${sharp.length}`);
});

test("the inside lane never doubles back on itself, not even at a hairpin", () => {
  for (const right of [-2, 2]) for (let s = 0; s < LAP; s += 1) {
    const at = along(...laneAt(s, right));
    const gap = Math.abs(((at - s + LAP * 1.5) % LAP) - LAP / 2);
    assert.ok(gap < 4, `${s} in lane ${right} is nearest to ${at}`);
  }
});

test("everybody gets home: nobody is left standing at a hairpin", () => {
  for (let seed = 0; seed < 12; seed++) {
    const campus = new Campus();
    campus.next = random(300 + seed);
    const page = campus.add(42);
    page.session.begin("prix");
    assert.ok(campus.run(230, () => !!page.session.over));
    const { rows, c } = page.session.over!;
    assert.equal(rows.length, 6);
    assert.ok(rows.every(row => has(row, FLAG.done)), JSON.stringify(rows));
    assert.ok(c > 1200 && c < 1700, `won in ${c / 10} s`);
  }
});

test("a race of two laps outlives the limit the shorter games have", () => {
  const sent = round();
  assert.ok(readRound(writeRound(sent), sent.at + RULES.prix.seconds * 1000));
  assert.equal(readRound(writeRound(sent), sent.at + 230_000), null);
  assert.equal(readRound(writeRound(round({ game: "race" })), sent.at + 170_000), null);
});

test("the last one home buys the chai, and nobody does alone", () => {
  const home = (name: number, b: number) => ({ ...newRow(name), flags: FLAG.done, a: PRIX.length, b });
  const { rows } = cardOf(round({ rows: [home(5, 13120), home(9, 12905), { ...newRow(2), a: 15 }] }));
  assert.deepEqual(rows.map(({ name }) => name), [9, 5, 2]);
  assert.deepEqual(rows.map(({ note }) => note), ["2:09.05", "2:11.20", "still on lap 2 · buys the chai"]);
  assert.equal(cardOf(round({ rows: [home(5, 13120)] })).rows[0].note, "2:11.20");
  assert.ok(has(home(1, 1), FLAG.done) && QUICKEST > 9000 && QUICKEST < 11600, `${QUICKEST}`);
});
