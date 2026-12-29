import { test } from "node:test";
import assert from "node:assert/strict";
import { createBall, FOOTBALL, moveBall, STEP, vec } from "../../lib/ssn-world/ball";
import { createFootball, GOAL, SHOTS, solveKick, type Shot } from "../../lib/ssn-world/football";
import { random } from "../../lib/ssn-world/geo";
import { HOOP } from "../../lib/ssn-world/fields";
import { createHoops } from "../../lib/ssn-world/hoops";
import { bell } from "./helpers";

const LINES = { north: -43.55, south: 43.55 };
const GRASS = { bounce: 0.92, grip: 0.5, drag: 1 };

function five(seed: number, aim: () => { x: number; y: number; power: number }) {
  const shots: Shot[] = [];
  let ended = -1;
  const game = createFootball(LINES, 33, random(seed), { shot: what => void shots.push(what), over: score => { ended = score; } });
  game.start();
  let wait = 0;
  for (let i = 0; i < 120 * 80 && game.playing; i++) {
    if (game.phase === "placed" && ++wait > 90) {
      const { x, y, power } = aim();
      game.look(x);
      game.kick(game.ball, power, 2, 0, 0, vec(x, y, LINES.north));
      wait = 0;
    }
    game.step(null);
  }
  assert.equal(shots.length, SHOTS);
  assert.equal(ended, shots.reduce((sum, what) => sum + (what === "corner" ? 2 : what === "goal" ? 1 : 0), 0));
  return ended;
}

test("a kick goes where you look, whatever the speed and spin", () => {
  const ghost = createBall(FOOTBALL);
  for (const speed of [15, 18, 24, 30]) for (const x of [-3, 0, 3]) for (const y of [0.4, 1.4, 2.2]) for (const bend of [-9, 0, 9]) {
    const from = createBall(FOOTBALL, 1, FOOTBALL.radius, 12);
    solveKick(from, vec(x, y, 0), speed, ghost, GRASS, vec(0, bend, 0));
    while (ghost.at.z > 0) moveBall(ghost, [], GRASS);
    assert.ok(Math.hypot(ghost.at.x - x, ghost.at.y - y) < 0.3, `${speed} m/s to ${x},${y} went to ${ghost.at.x},${ghost.at.y}`);
  }
});

test("five shots score 0 to 10, corners pay best, and straight at him rarely works", () => {
  const chance = bell(6);
  const mean = (aim: () => { x: number; y: number; power: number }) => {
    let sum = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const score = five(seed, aim);
      assert.ok(score >= 0 && score <= 10);
      sum += score;
    }
    return sum / 24;
  };
  const corners = mean(() => ({ x: (chance() > 0 ? 1 : -1) * (2.9 + chance() * 0.25), y: 1.7 + chance() * 0.25, power: 0.7 }));
  const straight = mean(() => ({ x: chance() * 0.6, y: 1 + chance() * 0.2, power: 0.55 }));
  const anyhow = mean(() => ({ x: chance() * 2, y: Math.max(0.2, 1 + chance() * 0.6), power: 0.6 }));
  assert.ok(corners > anyhow && anyhow > straight, `${corners} ${anyhow} ${straight}`);
  assert.ok(anyhow > 1 && anyhow < 6);
  assert.ok(straight < 3);
});

test("walking into a ball knocks it on ahead of you", () => {
  const game = createFootball(LINES, 33, random(3));
  const { ball } = game;
  const player = { x: ball.at.x, z: ball.at.z + 3, vx: 0, vz: -4.6, yaw: 0 };
  let nearest = Infinity;
  for (let i = 0; i < 1.6 / STEP; i++) {
    player.z += player.vz * STEP;
    game.step(player);
    nearest = Math.min(nearest, player.z - ball.at.z);
  }
  assert.ok(nearest > 0, "you never run past it");
  assert.ok(player.z - ball.at.z < 4, "and it doesn't run away");
  assert.ok(Math.abs(ball.at.x - player.x) < 0.5);
});

test("a ball kicked off the pitch comes back", () => {
  const game = createFootball(LINES, 33, random(8));
  const { ball } = game;
  game.kick(ball, 1, 6, -Math.PI / 2, 0.6, null);
  for (let i = 0; i < 25 / STEP; i++) game.step(null);
  assert.ok(Math.abs(ball.at.x) < 40 && Math.abs(ball.at.z) < 50);
});

test("walking off resets the five", () => {
  const game = createFootball(LINES, 33, random(9));
  game.start();
  game.kick(game.ball, 0.5, 0, 0, 0, vec(3, 1, LINES.north));
  for (let i = 0; i < 0.3 / STEP; i++) game.step(null);
  game.stop();
  assert.equal(game.playing, false);
  assert.deepEqual([game.ball.at.x, game.ball.at.z], game.spot);
  assert.equal(game.taken, 0);
  assert.equal(GOAL.height, 2.44);
});

test("free throws mostly drop; long ones mostly don't; looking away never works", () => {
  const rate = (away: number, off: number) => {
    let made = 0;
    for (let seed = 0; seed < 60; seed++) {
      const game = createHoops([{ x: 0, z: -13.5, facing: 1 }, { x: 0, z: 13.5, facing: -1 }], { x: 2, z: 0 }, random(seed + 40), { score: () => { made++; } });
      game.take();
      game.ball.at.y = 1.6;
      game.ball.at.x = 0;
      game.ball.at.z = -13.5 + HOOP.rim + away;
      game.shoot(off, 0);
      for (let i = 0; i < 5 / STEP; i++) game.step();
      assert.equal(game.flying, false);
    }
    return made / 60;
  };
  assert.ok(rate(4.6, 0) > 0.55);
  assert.ok(rate(9, 0) < rate(4.6, 0));
  assert.equal(rate(4.6, 0.5), 0);
});
