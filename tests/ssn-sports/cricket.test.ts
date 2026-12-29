import { test } from "node:test";
import assert from "node:assert/strict";
import { createClock, STEP } from "../../lib/ssn-world/ball";
import { BALLS, createCricket, type Result } from "../../lib/ssn-world/cricket";
import { inside, random } from "../../lib/ssn-world/geo";
import { bell, rope } from "./helpers";

type Batter = { bias: number; spread: number; yaw: number; pitch: number };
const PERFECT = { bias: 0, spread: 0, yaw: 0.35, pitch: 0.15 };
const GOOD = { bias: 0.01, spread: 0.032, yaw: 0.35, pitch: 0.1 };
const AVERAGE = { bias: 0.02, spread: 0.07, yaw: 0.35, pitch: 0.03 };
const AWFUL = { bias: 0.05, spread: 0.18, yaw: 0.35, pitch: 0 };

function over(seed: number, batter: Batter | null, wet = 0) {
  const chance = bell(seed + 9000);
  const results: Result[] = [];
  const game = createCricket(rope, random(seed), { ball: result => void results.push(result) });
  game.start(wet);
  let press = -1;
  for (let i = 0; i < 120 * 240 && game.phase !== "done"; i++) {
    game.step();
    if (game.phase !== "delivery") press = -1;
    else if (batter) {
      if (press < 0) {
        press = Math.max(0.01, game.arrives - 0.07 + batter.bias + chance() * batter.spread);
        game.aim.yaw = chance() * batter.yaw;
        game.aim.pitch = batter.pitch + chance() * 0.09;
      }
      if (game.since >= press) game.swing();
    }
  }
  assert.equal(game.phase, "done");
  return { game, results };
}

const mean = (batter: Batter, overs: number, wet = 0) => {
  let sum = 0;
  for (let i = 0; i < overs; i++) sum += over(i * 31 + 7, batter, wet).game.total;
  return sum / overs;
};

test("an over is six balls, 0 to 36 runs, and always ends", () => {
  for (const batter of [PERFECT, GOOD, AVERAGE, AWFUL, null]) for (let seed = 0; seed < 12; seed++) {
    const { game, results } = over(seed * 13 + 1, batter);
    assert.equal(results.length, BALLS);
    assert.equal(game.left, 0);
    assert.ok(Number.isInteger(game.total) && game.total >= 0 && game.total <= 36);
    assert.equal(game.total, results.reduce((sum, { runs }) => sum + runs, 0));
    for (const { runs, out } of results) {
      assert.ok([0, 1, 2, 3, 4, 6].includes(runs));
      if (out) assert.equal(runs, 0);
    }
  }
});

test("better timing scores more, and average timing gets 10 to 16 an over", () => {
  const [perfect, good, average, awful] = [PERFECT, GOOD, AVERAGE, AWFUL].map(batter => mean(batter, 40));
  assert.ok(perfect > good && good > average && average > awful, `${perfect} ${good} ${average} ${awful}`);
  assert.ok(average >= 10 && average <= 16, `average timing scored ${average}`);
});

test("a four bounces before the rope, a six doesn't, and nothing else crosses it", () => {
  let fours = 0;
  let sixes = 0;
  for (let seed = 0; seed < 25; seed++) {
    let called = "";
    let phase = "";
    const chance = bell(seed);
    const game = createCricket(rope, random(seed * 3 + 2), { moment: kind => { called = kind; } });
    game.start();
    while (game.phase !== "done") {
      if (game.phase === "delivery" && game.since >= game.arrives - 0.07) {
        game.aim.yaw = chance() * 0.5;
        game.aim.pitch = chance() * 0.2;
        game.swing();
      }
      called = "";
      game.step();
      if (game.phase === "play") {
        phase = "play";
        assert.ok(inside([game.ball.at.x, game.ball.at.z], rope), "still in play beyond the rope");
      } else if (phase === "play") {
        phase = "";
        const crossed = !inside([game.ball.at.x, game.ball.at.z], rope);
        assert.equal(crossed, called === "four" || called === "six");
        if (!crossed) continue;
        assert.equal(called, game.ball.bounces ? "four" : "six");
        assert.equal(game.result!.runs, called === "four" ? 4 : 6);
        if (called === "four") fours++;
        else sixes++;
      }
    }
  }
  assert.ok(fours > 10 && sixes > 10, `${fours} fours, ${sixes} sixes`);
});

test("only the first swing at each ball counts, and only once it has been bowled", () => {
  const game = createCricket(rope, random(4));
  assert.equal(game.swing(), false);
  game.start();
  while (game.phase !== "delivery") {
    assert.equal(game.swing(), false);
    game.step();
  }
  assert.equal(game.swing(), true);
  assert.equal(game.swing(), false);
});

test("an over plays out the same at 10 and 60 frames a second", () => {
  const play = (rate: number) => {
    const clock = createClock();
    const game = createCricket(rope, random(21));
    game.start();
    for (let i = 0; i < rate * 200 && game.phase !== "done"; i++) clock.run(1 / rate, () => {
      if (game.phase === "delivery" && game.since >= game.arrives - 0.05) game.swing();
      game.step();
    });
    return [game.phase, game.total, game.wickets];
  };
  assert.deepEqual(play(10), play(60));
});

test("stopping in the middle leaves nothing behind", () => {
  const game = createCricket(rope, random(5));
  game.start();
  for (let i = 0; i < 6 / STEP; i++) game.step();
  game.stop();
  assert.equal(game.phase, "idle");
  assert.equal(game.swing(), false);
  for (let i = 0; i < 30 / STEP; i++) game.step();
  assert.equal(game.phase, "idle");
  game.start();
  assert.deepEqual([game.total, game.wickets, game.left], [0, 0, BALLS]);
});

test("a wet outfield still gives a sensible score", () => {
  const wet = mean(AVERAGE, 25, 1);
  assert.ok(wet > 5 && wet < 18, `${wet}`);
});
