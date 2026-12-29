import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { across, AISLE, ARRIVE, BOUNDS, createRoom, DARK, DEPART, DIM, DOORS, EAST, PLAN, STACKS, standingRoom } from "../../lib/ssn-world/interior-library-plan";
import { simpleRoom, within } from "../../lib/ssn-world/interior-room";
import { Solids } from "../../lib/ssn-world/walk-ground";

const FOOT = 0.38;
const STEP = 0.2;
const key = (x: number, z: number) => `${Math.round(x / STEP)},${Math.round(z / STEP)}`;

/** Everywhere a walker can get to from the door, a step at a time, feeling its way as the real one does. */
function explore() {
  const room = createRoom();
  const solids = new Solids({ blocked: (x: number, z: number) => room.blocked(x, z, 0) });
  const seen = new Map<string, { x: number; z: number }>();
  const start = { x: ARRIVE.at[0], z: ARRIVE.at[1] };
  const queue = [start];
  seen.set(key(start.x, start.z), start);
  while (queue.length) {
    const at = queue.pop()!;
    for (const [dx, dz] of [[STEP, 0], [-STEP, 0], [0, STEP], [0, -STEP]]) {
      const next = { x: at.x + dx, z: at.z + dz };
      const id = key(next.x, next.z);
      if (seen.has(id) || solids.touches(next.x, next.z, FOOT)) continue;
      seen.set(id, next);
      queue.push(next);
    }
  }
  return [...seen.values()];
}

const reached = explore();
const near = (x: number, z: number, reach: number) => reached.some(at => Math.hypot(at.x - x, at.z - z) < reach);

test("nobody walks out of the library, and it is all on one floor", () => {
  const room = createRoom();
  assert.ok(reached.length > 3000);
  for (const at of reached) {
    assert.ok(within(BOUNDS, at.x, at.z), `outside at ${at.x}, ${at.z}`);
    assert.equal(room.heightAt(at.x, at.z), 0);
  }
});

test("every room, chair and rack can be reached from the door", () => {
  assert.ok(near(-41, EAST.z0 + 0.6, 0.6), "the far end of the east side");
  assert.ok(near((DIM.x0 + DIM.x1) / 2, 212, 0.6), "the dark room");
  assert.ok(near(-63, (AISLE.z0 + AISLE.z1) / 2, 0.6), "the aisle of the stacks");
  PLAN.chairs.forEach((chair, i) => assert.ok(near(chair.x, chair.z, 1.15), `chair ${i} at ${chair.x.toFixed(1)}, ${chair.z.toFixed(1)}`));
  for (const rack of PLAN.stacks) assert.ok(near(rack.x1 + 0.45, (rack.z0 + rack.z1) / 2, 0.5) || near(rack.x0 - 0.45, (rack.z0 + rack.z1) / 2, 0.5), `rack ${rack.row}`);
  for (const [x, z] of [[-67.1, 202.7], [-69.7, 204.6], [-73.7, 210.4], [-76.3, 202.7], [-48.1, 210], [-80.8, 203.6], [-59.1, 215.5], [-53.8, 217.5], [-53.6, 223]]) assert.ok(near(x, z, 0.8), `spot ${x}, ${z}`);
});

test("both glass doors and the dark doorway let you through, and the windows between do not", () => {
  for (const { x0, x1 } of DOORS) assert.ok(near((x0 + x1) / 2, STACKS.z0 - 0.15, 0.25), `door at ${x0}`);
  assert.ok(near(DIM.x0 - 0.15, (DARK.from + DARK.to) / 2, 0.25));
  assert.ok(!near(-60.4, STACKS.z0 - 0.15, 0.25), "through a window");
});

test("far outside its walls the room has no say, so being taken away works", () => {
  const room = standingRoom();
  for (const [x, z] of [DEPART.at, [-39, -17]] as const) {
    assert.equal(room.blocked(x, z, FOOT), false);
    assert.equal(room.heightAt(x, z), 0);
  }
});

test("the room stands inside the library's own building, turned to face the road", () => {
  const campus = JSON.parse(readFileSync(new URL("../../public/ssn/campus.json", import.meta.url), "utf8")) as { halls: { name?: string; wings: { outer: [number, number][] }[] }[] };
  const points = campus.halls.find(hall => hall.name === "Central Library")!.wings.flatMap(wing => wing.outer);
  const { x0, x1, z0, z1 } = standingRoom().bounds;
  assert.ok(x0 > Math.min(...points.map(([x]) => x)) && x1 < Math.max(...points.map(([x]) => x)));
  assert.ok(z0 > Math.min(...points.map(([, z]) => z)) && z1 < Math.max(...points.map(([, z]) => z)));
  const [at, look] = [across(...ARRIVE.at), across(...ARRIVE.look)];
  assert.equal(at[0], DEPART.at[0]);
  assert.ok(look[1] < at[1] && at[1] < DEPART.at[1]);
  assert.equal(standingRoom().blocked(...at, FOOT), createRoom().blocked(...ARRIVE.at, FOOT));
});

test("the camera is kept out of walls, floors, ceilings and furniture", () => {
  const room = createRoom();
  assert.equal(room.filled(-64, 1.6, 205), false);
  assert.equal(room.filled(-64, 3.2, 205), true, "above the low ceiling");
  assert.equal(room.filled(-64, 1.6, 190), true);
  assert.equal(room.filled(-55.5, 1.6, 216.55), false, "in the doorway");
  assert.equal(room.filled(-55.5, 2.6, 216.55), true, "over the doorway");
  const stack = PLAN.stacks[0];
  assert.equal(room.filled((stack.x0 + stack.x1) / 2, 1, (stack.z0 + stack.z1) / 2), true);
});

test("a simple room keeps you in and stands things in your way", () => {
  const room = simpleRoom([{ x0: 0, x1: 4, z0: 0, z1: 4 }], 3, [{ x0: 1.5, x1: 2.5, z0: 1.5, z1: 2.5, y0: 0, y1: 1 }]);
  assert.equal(room.blocked(1, 1, FOOT), false);
  assert.equal(room.blocked(0.2, 1, FOOT), true);
  assert.equal(room.blocked(2, 2, FOOT), true);
  assert.equal(room.blocked(40, 40, FOOT), false);
  assert.equal(room.filled(2, 2, 2), false);
  assert.equal(room.filled(2, 0.5, 2), true);
  assert.equal(room.filled(2, 3.2, 2), true);
});
