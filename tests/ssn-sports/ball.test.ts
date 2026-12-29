import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BASKETBALL, createBall, createClock, CRICKET, energy, FOOTBALL, moveBall, pace, set, STEP, turf, vec,
  type Ball, type Bar, type Box, type Solid,
} from "../../lib/ssn-world/ball";
import { goalSolids, GOAL } from "../../lib/ssn-world/football";
import { random } from "../../lib/ssn-world/geo";
import { hoopSolids, RIM } from "../../lib/ssn-world/hoops";
import { between } from "./helpers";

const DRY = { bounce: 1, grip: 0.5, drag: 1 };
const KINDS = [CRICKET, FOOTBALL, BASKETBALL];

function launch(ball: Ball, next: () => number, fastest: number) {
  const speed = between(next, 1, fastest);
  const [turn, rise] = [between(next, 0, Math.PI * 2), between(next, -1.4, 1.4)];
  set(ball.velocity, Math.cos(turn) * Math.cos(rise) * speed, Math.sin(rise) * speed, Math.sin(turn) * Math.cos(rise) * speed);
  set(ball.spin, between(next, -90, 90), between(next, -90, 90), between(next, -90, 90));
}

/** Distance from a point to the surface of a solid; negative inside. */
function gap(solid: Solid, p: { x: number; y: number; z: number }) {
  if (solid.shape === "box") {
    const out = (["x", "y", "z"] as const).map(axis => Math.max(solid.low[axis] - p[axis], p[axis] - solid.high[axis]));
    return Math.max(...out);
  }
  const { a, b, radius } = solid;
  const along = [b.x - a.x, b.y - a.y, b.z - a.z];
  const from = [p.x - a.x, p.y - a.y, p.z - a.z];
  const k = Math.max(0, Math.min(1, along.reduce((sum, v, i) => sum + v * from[i], 0) / along.reduce((sum, v) => sum + v * v, 0)));
  return Math.hypot(...from.map((v, i) => v - along[i] * k)) - radius;
}

test("energy never grows, in the air, bouncing, rolling or hitting things", () => {
  const next = random(1);
  const solids = [...goalSolids(-8, -1), ...hoopSolids({ x: 0, z: 5, facing: 1 })];
  for (let n = 0; n < 240; n++) {
    const ball = createBall(KINDS[n % 3], between(next, -5, 5), between(next, 0.3, 4), between(next, -7, 3));
    launch(ball, next, 45);
    ball.swing = between(next, -6, 6);
    const ground = turf(DRY, next());
    let before = energy(ball);
    for (let i = 0; i < 700; i++) {
      moveBall(ball, solids, ground);
      const after = energy(ball);
      assert.ok(after <= before + 1e-6 * (1 + before), `throw ${n}, step ${i}: ${before} became ${after}`);
      before = after;
    }
  }
});

test("a ball never sinks into the ground and always comes to rest", () => {
  const next = random(2);
  for (let n = 0; n < 90; n++) {
    const ball = createBall(KINDS[n % 3], 0, between(next, 0.2, 9), 0);
    launch(ball, next, 100);
    for (let i = 0; i < 120 * 60; i++) {
      moveBall(ball, [], DRY);
      assert.ok(ball.at.y >= ball.kind.radius - 1e-6);
    }
    assert.equal(pace(ball.velocity), 0);
    assert.equal(ball.at.y, ball.kind.radius);
  }
});

test("posts, bars, stumps and nets stop a ball at any speed, even in steps of a tenth of a second", () => {
  const next = random(3);
  const stump: Bar = { shape: "bar", a: vec(0, 0, 0), b: vec(0, 0.75, 0), radius: 0.028, bounce: 0.35, grip: 0.2, tag: "stumps" };
  const wire: Bar = { shape: "bar", a: vec(-1, 1.5, 0), b: vec(1, 1.5, 0), radius: RIM.wire, bounce: 0.5, grip: 0.3, tag: "rim" };
  const sheet: Box = { shape: "box", low: vec(-2, 0, 0), high: vec(2, 2.4, 0.02), bounce: 0.06, grip: 0.7, tag: "net" };
  for (const time of [STEP, 1 / 30, 1 / 10]) for (const speed of [8, 40, 150, 900]) for (const solid of [stump, wire, sheet]) for (let n = 0; n < 25; n++) {
    const ball = createBall(KINDS[n % 3], 0, 0, 0);
    // Aimed at a point well inside the solid, from anywhere around it.
    const target = solid === stump ? vec(0, between(next, 0.1, 0.7), 0) : solid === wire ? vec(between(next, -0.9, 0.9), 1.5, 0) : vec(between(next, -1.9, 1.9), between(next, 0.2, 2.2), 0.01);
    const side = next() < 0.5 ? -1 : 1;
    const from = vec(target.x + between(next, -0.4, 0.4), target.y + between(next, 0, 0.3) + 0.12, target.z + side * between(next, 0.6, 1.4));
    const size = Math.hypot(target.x - from.x, target.y - from.y, target.z - from.z);
    set(ball.at, from.x, from.y, from.z);
    set(ball.velocity, ((target.x - from.x) / size) * speed, ((target.y - from.y) / size) * speed + (4.905 * size) / speed, ((target.z - from.z) / size) * speed);
    // The extra lift cancels the drop on the way.
    let struck = false;
    for (let i = 0; i < 0.4 / time && !struck; i++) {
      moveBall(ball, [solid], DRY, time, tag => { struck ||= tag === solid.tag; });
      assert.ok(gap(solid, ball.at) >= ball.kind.radius - 1e-4, `${solid.tag} at ${speed} m/s let the ball in`);
    }
    assert.ok(struck, `${solid.tag} missed at ${speed} m/s with steps of ${time}`);
  }
});

test("a ball in the net stays in the net", () => {
  const next = random(4);
  const solids = goalSolids(0, -1);
  for (let n = 0; n < 120; n++) {
    const ball = createBall(FOOTBALL, between(next, -3.2, 3.2), between(next, 0.15, 2.2), 0.4);
    set(ball.velocity, between(next, -4, 4), between(next, -2, 2), -between(next, 8, 60));
    for (let i = 0; i < 400; i++) {
      moveBall(ball, solids, DRY);
      if (ball.at.z > -0.3) continue;
      assert.ok(ball.at.z > -GOAL.depth && Math.abs(ball.at.x) < GOAL.half && ball.at.y < GOAL.height, `shot ${n} went through`);
    }
  }
});

test("the same throw lands in the same place at 10, 24, 60 and 144 frames a second", () => {
  const run = (rate: number) => {
    const clock = createClock();
    const ball = createBall(FOOTBALL, 0, 1, 0);
    set(ball.velocity, 6, 9, -14);
    set(ball.spin, 5, 30, 0);
    const path: number[] = [];
    for (let i = 0; i < rate * 4; i++) clock.run(1 / rate, () => {
      moveBall(ball, [], DRY);
      path.push(ball.at.x, ball.at.y, ball.at.z);
    });
    return path;
  };
  const steady = run(60);
  for (const rate of [10, 24, 144]) {
    const other = run(rate);
    const shared = Math.min(steady.length, other.length);
    assert.ok(Math.abs(steady.length - other.length) <= 6);
    assert.deepEqual(other.slice(0, shared), steady.slice(0, shared));
  }
});

test("wet grass skids first and stops sooner", () => {
  const along = (wet: number, steps: number) => {
    const ball = createBall(FOOTBALL);
    set(ball.velocity, 9, 0, 0);
    for (let i = 0; i < steps; i++) moveBall(ball, [], turf(DRY, wet));
    return ball;
  };
  assert.ok(along(1, 20).spin.z > along(0, 20).spin.z, "a skidding ball has turned less");
  assert.ok(along(1, 3000).at.x < along(0, 3000).at.x);
});
