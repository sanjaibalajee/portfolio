import assert from "node:assert/strict";
import test from "node:test";
import "./fake-page";
import { STARTS, wander } from "./walks";
import { mapSolid } from "./world";

test("2,500 random walks, rides and view switches at 15 frames a second", () => {
  const { wrong, inside, stuck, camera, broken, fell, climbed, leap } = wander({ solid: mapSolid(), starts: STARTS, walks: 2500, seed: 14, step: 1 / 15, seconds: 2 });
  assert.deepEqual({ inside, stuck, camera, broken, fell, climbed, leap }, { inside: 0, stuck: 0, camera: 0, broken: 0, fell: 0, climbed: 0, leap: 0 }, wrong.join("\n"));
});
