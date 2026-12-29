import assert from "node:assert/strict";
import test from "node:test";
import "./fake-page";
import { TOWER } from "../../lib/ssn-world/places";
import { heightAt } from "../../lib/ssn-world/landmarks";
import { createWalk } from "./walks";

const open = () => false;

test("a step is about 1.7 metres walking and 2.9 running, and every step is heard", () => {
  for (const [push, long] of [[0.9, 1.7], [1, 2.9]] as const) {
    const { walker, stage } = createWalk(open);
    let steps = 0;
    walker.enabled = true;
    walker.stand([0, 200], [0, 0]);
    walker.yaw = 0;
    walker.stick.y = push;
    for (let t = 0; t < 2; t += 1 / 60) walker.update(1 / 60);
    const from = walker.position.z;
    stage.bus.on("step", () => steps++);
    for (let t = 0; t < 10; t += 1 / 60) walker.update(1 / 60);
    const stride = (from - walker.position.z) / steps;
    assert.ok(Math.abs(stride - long) < 0.12 * long, `stride ${stride.toFixed(2)}`);
  }
});

test("moving feels the same at any frame rate", () => {
  const went = [120, 60, 30, 15].map((hz) => {
    const { walker } = createWalk(open);
    walker.enabled = true;
    walker.stand([0, 200], [0, 0]);
    walker.yaw = 0;
    walker.stick.y = 0.9;
    for (let i = 0; i < 3 * hz; i++) walker.update(1 / hz);
    const far = 200 - walker.position.z;
    walker.hop();
    let high = 0;
    for (let i = 0; i < hz; i++) {
      walker.update(1 / hz);
      high = Math.max(high, walker.lift);
    }
    return { far, high };
  });
  for (const { far, high } of went) {
    assert.ok(Math.abs(far - went[0].far) < 0.25, `${far} against ${went[0].far}`);
    assert.ok(Math.abs(high - went[0].high) < 0.03, `${high} against ${went[0].high}`);
  }
});

test("you slide along a wall rather than stopping at it", () => {
  const { walker } = createWalk((_, z) => z < 100);
  walker.enabled = true;
  walker.stand([0, 102], [0, 0]);
  walker.yaw = -0.8;
  walker.stick.y = 0.9;
  for (let i = 0; i < 180; i++) walker.update(1 / 60);
  assert.ok(walker.position.x > 7, `only got to ${walker.position.x}`);
  assert.ok(walker.position.z > 100.3);
});

test("the tower mound can be walked up and down but not ridden up", () => {
  for (let k = 0; k < 12; k++) {
    const [dx, dz] = [Math.cos(k * 0.5236), Math.sin(k * 0.5236)];
    const { walker } = createWalk(open);
    walker.enabled = true;
    walker.stand([TOWER[0] + dx * 35, TOWER[1] + dz * 35], TOWER);
    walker.stick.y = 0.9;
    let worst = 0;
    for (let i = 0; i < 60 * 6; i++) {
      walker.update(1 / 60);
      worst = Math.max(worst, Math.abs(walker.position.y - heightAt(walker.position.x, walker.position.z)), walker.lift);
    }
    assert.ok(walker.position.y > 2.6, `up to ${walker.position.y}`);
    walker.yaw += Math.PI;
    for (let i = 0; i < 60 * 9; i++) walker.update(1 / 60);
    assert.ok(walker.position.y < 0.05, `down to ${walker.position.y}`);
    assert.ok(worst < 0.35, `feet ${worst} from the steps`);
    for (const mount of ["cycle", "scooter", "buggy"] as const) {
      walker.stand([TOWER[0] + dx * 40, TOWER[1] + dz * 40], TOWER);
      walker.board(mount, walker.position.x, walker.position.z, Math.atan2(dx, dz));
      walker.stick.y = 1;
      for (let i = 0; i < 60 * 8; i++) {
        walker.update(1 / 60);
        assert.ok(heightAt(walker.position.x, walker.position.z) < 0.1, `${mount} rode up the steps`);
      }
      walker.alight();
    }
  }
});

test("your eyes move a little with each step, and not at all when motion is turned down", () => {
  const travel = (still: boolean) => {
    const { walker, camera } = createWalk(() => false);
    walker.enabled = true;
    walker.view = "first";
    walker.stand([300, 100], [300, 0]);
    walker.stick.y = 1;
    let [low, high, tilt] = [Infinity, -Infinity, 0];
    for (let i = 0; i < 240; i++) {
      walker.update(1 / 60);
      walker.pose(camera, still);
      if (i < 90) continue;
      low = Math.min(low, camera.position.y);
      high = Math.max(high, camera.position.y);
      tilt = Math.max(tilt, Math.abs(camera.rotation.z));
    }
    return { heave: high - low, tilt };
  };
  const moving = travel(false);
  const calm = travel(true);
  assert.ok(moving.heave > 0.01 && moving.heave < 0.1, `heave ${moving.heave}`);
  assert.ok(calm.heave < 1e-4 && calm.tilt < 1e-4, `${calm.heave} ${calm.tilt}`);
});
