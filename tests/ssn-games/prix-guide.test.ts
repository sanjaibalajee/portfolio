/** The help a rider gets with the road, and seeing the others where they really are. */
import "../ssn-traffic/fake-page";
import assert from "node:assert/strict";
import test from "node:test";
import { along, BENDS, beside, further, guide, hairpinAt, holds, LAP, PACE, spotAt } from "../../lib/ssn-world/games-prix";
import { createBus } from "../../lib/ssn-world/stage";
import { Walker } from "../../lib/ssn-world/walker";
import { canvas } from "../ssn-traffic/fake-page";

const ground = { blocked: () => false, isSolid: () => false, isWild: () => true, heightAt: () => 0 };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Rides from the line, and says how long the laps took and how far from the middle of the road it ever got. */
function ride({ led = true, side = 0, laps = 2, from = 0, push = () => 0 }: { led?: boolean; side?: number; laps?: number; from?: number; push?: (metres: number) => number }) {
  const walker = new Walker(canvas, ground, createBus());
  walker.enabled = true;
  walker.board("scooter", ...beside(from, side), spotAt(from).yaw);
  walker.racing = PACE.alone;
  walker.guide = led ? guide : null;
  walker.stick.y = 1;
  let [gone, was, wide, time] = [0, from, 0, 0];
  while (gone < LAP * laps && time < 240) {
    walker.stick.x = push(from + gone);
    walker.update(1 / 60);
    time += 1 / 60;
    const { x, z } = walker.position;
    const at = along(x, z);
    gone += ((at - was + LAP * 1.5) % LAP) - LAP / 2;
    was = at;
    const road = spotAt(at);
    wide = Math.max(wide, Math.hypot(x - road.x, z - road.z));
  }
  return { time, wide, gone, walker };
}

test("somebody who only holds forward gets round both laps, on the road", () => {
  for (const side of [-2, 0, 2]) {
    const { time, wide } = ride({ side });
    assert.ok(time < 150, `${time.toFixed(0)} s from ${side}`);
    assert.ok(wide < 3, `${wide.toFixed(1)} m from the middle`);
  }
  assert.ok(ride({ led: false, laps: 1 }).wide > 20, "and would not without the help");
});

test("a push to one side takes the rider to that side, and holding it never spins them round", () => {
  for (const way of [1, -1]) {
    const { walker } = ride({ laps: 0.035, from: 660, push: () => way });
    const road = spotAt(along(walker.position.x, walker.position.z));
    // Positive to the right of the way the road goes.
    const side = (walker.position.x - road.x) * Math.cos(road.yaw) - (walker.position.z - road.z) * Math.sin(road.yaw);
    assert.ok(side * way > 2, `${side.toFixed(1)} m across`);
    assert.ok(Math.abs(wrap(walker.yaw - road.yaw)) < 0.9);
  }
});

test("off the throttle the handlebars are their own, so they can turn round", () => {
  const { walker } = ride({ laps: 0.03, from: 660 });
  const before = walker.yaw;
  walker.stick.y = 0;
  walker.stick.x = 1;
  for (let i = 0; i < 120; i++) walker.update(1 / 60);
  assert.ok(wrap(before - walker.yaw) > 0.7);
});

test("nobody is turned round against their will", () => {
  const { x, z, yaw } = spotAt(300);
  assert.equal(guide({ x, z, yaw: yaw + Math.PI, speed: 5 }), null);
  assert.ok(guide({ x, z, yaw, speed: 5 }));
});

test("red arrows come before the bends, and signs name the hairpin's way", () => {
  assert.ok(BENDS.length >= 2);
  for (const { from, to, turn } of BENDS) {
    assert.ok(holds((from + to) / 2) < PACE.alone - 1.5 || Math.abs(turn) < 1, "slow in the bend");
    const really = Array.from({ length: Math.ceil(to - from) + 18 }, (_, i) => wrap(spotAt(from - 8 + i).yaw - spotAt(from - 9 + i).yaw)).reduce((a, b) => a + b, 0);
    assert.equal(Math.sign(really), Math.sign(turn));
  }
  const sharp = BENDS.find(({ turn }) => Math.abs(turn) > 1.8)!;
  assert.equal(hairpinAt(sharp.from - 40), sharp.turn > 0 ? "left" : "right");
  assert.equal(hairpinAt(sharp.to + 30), "");
  // Braking is spread out: the speed never has to fall faster than the brakes can manage.
  for (let at = 0; at < LAP; at++) assert.ok(holds(at) ** 2 - holds(at + 1) ** 2 < 2 * 5, `at ${at}`);
});

test("others are shown where they are by now, bends included", () => {
  let [before, after] = [0, 0];
  for (let at = 0; at < LAP; at += 7) {
    const speed = Math.min(PACE.alone, holds(at));
    const [x, z] = beside(at, 1);
    const [nx, nz] = beside(at + speed * 0.45, 1);
    const there = further({ x, z, yaw: spotAt(at).yaw, speed }, 0.45);
    before = Math.max(before, Math.hypot(nx - x, nz - z));
    after = Math.max(after, Math.hypot(nx - there.x, nz - there.z));
  }
  assert.ok(before > 4 && after < 1, `${before.toFixed(1)} m out before, ${after.toFixed(1)} m now`);
  const { x, z, yaw } = spotAt(300);
  const back = further({ x, z, yaw: yaw + Math.PI, speed: 8 }, 0.5);
  assert.ok(Math.abs(Math.hypot(back.x - x, back.z - z) - 4) < 0.01, "somebody going the wrong way goes on going the wrong way");
  assert.deepEqual(further({ x, z, yaw, speed: 0 }, 0.5).yaw, yaw);
});
