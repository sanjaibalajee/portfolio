import { test } from "node:test";
import assert from "node:assert/strict";
import { bareGround, basketballCourts, court, cricketField, footballField, fromField, middle, oval, practiceNets, ropeOf, toField } from "../../lib/ssn-world/fields";
import type { Point } from "../../lib/ssn-world/types";
import { campus } from "./helpers";

const near = (actual: number, expected: number, within = 1e-6) => assert.ok(Math.abs(actual - expected) <= within, `${actual} is not ${expected}`);

/** A rectangle turned by `yaw`, in the player's sense, traced from any corner in either direction. */
function rectangle(x: number, z: number, across: number, along: number, yaw: number, start: number, backwards: boolean): Point[] {
  const corners: Point[] = [[-across, -along], [across, -along], [across, along], [-across, along]];
  const ring = corners.map(([a, b]) => fromField({ x, z, yaw, across, along, ring: [] }, a, b));
  const turned = [...ring.slice(start), ...ring.slice(0, start)];
  return backwards ? turned.reverse() : turned;
}

test("a court is found wherever it is, however it is turned and traced", () => {
  for (const yaw of [-1.2, -0.4, 0, 0.03, 0.7, 1.5]) {
    for (let start = 0; start < 4; start++) {
      const field = court(rectangle(120, -45, 7.5, 14, yaw, start, start % 2 === 1));
      near(field.x, 120);
      near(field.z, -45);
      near(field.across, 7.5);
      near(field.along, 14);
      near(Math.sin(field.yaw), Math.sin(yaw));
    }
  }
});

test("up the field is the way the player faces at that yaw", () => {
  const field = court(rectangle(10, 20, 5, 9, 0.6, 0, false));
  const [x, z] = fromField(field, 0, -1);
  near(x, 10 - Math.sin(0.6));
  near(z, 20 - Math.cos(0.6));
  const [a, b] = toField(field, ...fromField(field, 3, -4));
  near(a, 3);
  near(b, -4);
});

test("extra points down one side don't pull the middle of the oval over", () => {
  const ring: Point[] = [[-40, -50], [40, -50], [40, -25], [40, 0], [40, 10], [40, 20], [40, 30], [40, 50], [-40, 50]];
  const [x, z] = middle(ring);
  near(x, 0);
  near(z, 0);
  // The strip is a little off the middle, but the rope still follows the grass.
  const field = oval(ring);
  assert.ok(Math.hypot(field.x, field.z) > 1 && Math.hypot(field.x, field.z) < 5);
  const [ropeX, ropeZ] = middle(ropeOf(field));
  near(field.x + ropeX, 0);
  near(field.z + ropeZ, 0);
});

test("every field on the real map is a believable size and the right way round", () => {
  const cricket = cricketField(campus)!;
  assert.ok(cricket.across > 50 && cricket.across < 95 && cricket.along > 50 && cricket.along < 95);
  const football = footballField(campus)!;
  assert.ok(football.along > 40 && football.along < 60 && football.across > 25 && football.across < football.along);
  assert.ok(Math.abs(football.yaw) < 0.2);
  assert.ok(basketballCourts(campus).length >= 2);
  for (const { across, along } of basketballCourts(campus)) assert.ok(across > 6 && across < 10.5 && along > 11 && along < 17);
});

test("the nets stand outside the rope, and the bare ground is where the games are played", () => {
  const cricket = cricketField(campus)!;
  const nets = practiceNets(campus)!;
  const [x, z] = toField(cricket, nets.x, nets.z);
  assert.ok(Math.hypot(x / cricket.across, z / cricket.along) > 1.1);
  const football = footballField(campus)!;
  for (const ring of bareGround(campus)) {
    assert.ok(ring.every(([px, pz]) => {
      const [cx, cz] = toField(cricket, px, pz);
      const [fx, fz] = toField(football, px, pz);
      return Math.abs(cx) < 4 && Math.abs(cz) < 20 || Math.abs(fx) < 4 && Math.abs(fz) <= football.along;
    }));
  }
});
