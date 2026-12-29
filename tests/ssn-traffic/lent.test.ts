import assert from "node:assert/strict";
import test from "node:test";
import { Vector3 } from "three";
import type { Remote } from "../../lib/ssn-world/stage";
import { town } from "./town";

const driverOf = (x: number, z: number, yaw: number, speed = 0) =>
  ({ id: 7, name: "somebody", look: 0, position: new Vector3(x, 0, z), yaw, speed, riding: "buggy", emote: -1, emoteAt: 0 }) as Remote;

test("the buggy a friend drives off in goes from your campus too, and stands where they park it", () => {
  const { walker, stage, rides, step, offers } = town();
  const cart = rides.rides.find(({ kind }) => kind === "buggy")!;
  const [x, z] = [cart.x, cart.z];
  const solid = () => {
    let count = 0;
    rides.solids(() => count++);
    return count;
  };
  walker.stand([x + 1.5, z], [x, z]);
  step(0.2);
  assert.ok(offers.includes("drive the buggy") && solid() === 1);
  const friend = driverOf(x + 0.8, z, cart.yaw);
  stage.remotes.set(7, friend);
  step(0.2);
  assert.ok(!offers.includes("drive the buggy") && solid() === 0, "one buggy, and they are in it");
  // The line drops for a moment.
  stage.remotes.delete(7);
  step(2);
  assert.equal(solid(), 0);
  stage.remotes.set(7, friend);
  friend.position.set(x + 30, 0, z);
  step(0.5);
  friend.riding = null;
  step(0.2);
  assert.equal(cart.taken, false);
  assert.ok(Math.hypot(cart.x - x - 30, cart.z - z) < 1);
});

test("somebody driving past a parked buggy leaves it where it is", () => {
  const { stage, rides, step } = town();
  const cart = rides.rides.find(({ kind }) => kind === "buggy")!;
  stage.remotes.set(7, driverOf(cart.x + 2, cart.z, cart.yaw, 9));
  step(0.5);
  assert.equal(cart.taken, false);
});
