/** Vehicles whose models are still being made: nobody may bump into them, get on them, or find them in the scene after leaving. */
import "./fake-page";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { atOnce } from "../../lib/ssn-world/bit-by-bit";
import { startTraffic } from "../../lib/ssn-world/traffic";
import { Fleet } from "../../lib/ssn-world/vehicles";
import { Walker } from "../../lib/ssn-world/walker";
import { bareStage } from "./world";
import { canvas } from "./fake-page";

(globalThis as { ImageData?: unknown }).ImageData ??= class {};

/** A stage whose graphics card keeps the big mesh waiting until it is told to let go. */
function yard() {
  const { stage } = bareStage(() => false, "low");
  const card: { mesh: THREE.BatchedMesh | null; ready: () => void } = { mesh: null, ready() {} };
  const scene = new THREE.Scene();
  const walker = new Walker(canvas, { blocked: () => false, heightAt: () => 0 }, stage.bus);
  Object.assign(stage, {
    scene, player: walker,
    renderer: { getDrawingBufferSize() {}, compileAsync: (mesh: THREE.BatchedMesh) => (card.mesh = mesh, new Promise<void>(done => (card.ready = done))) },
  });
  Object.assign(stage.air, { wind: { x: 0, z: 0, power: 0 } });
  return { stage, scene, walker, card };
}

test("a fleet put away while its shaders are being made frees the mesh once and never brings it on", async () => {
  const { stage, scene, card } = yard();
  const fleet = new Fleet(stage);
  for (let i = 0; i < 500 && !card.mesh; i++) fleet.finish();
  assert.ok(card.mesh);
  assert.equal(fleet.ready, false);
  let freed = 0;
  (card.mesh.material as THREE.Material).addEventListener("dispose", () => freed++);
  fleet.dispose();
  fleet.dispose();
  scene.clear();
  card.ready();
  await Promise.resolve();
  assert.equal(scene.children.length, 0);
  assert.equal(freed, 1);
  assert.equal(fleet.ready, false);
});

test("nothing on wheels is in the way, or can be ridden, until it can be seen", async () => {
  const { stage, walker, card } = yard();
  const offers: string[] = [];
  stage.offer = ({ text }) => void offers.push(text);
  const traffic = atOnce(startTraffic(stage));
  walker.enabled = true;
  const ride = traffic.rides!.rides.find(({ kind }) => kind === "buggy")!;
  walker.position.set(ride.x, 0, ride.z + 0.5);
  stage.camera.position.copy(walker.position);
  const settle = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      offers.length = 0;
      traffic.update(1 / 60);
    }
  };
  for (let i = 0; i < 500 && !card.mesh; i++) settle(1);
  settle(5);
  assert.equal(walker.obstacles.length, 0);
  assert.deepEqual(offers, []);
  card.ready();
  await Promise.resolve();
  settle(2);
  assert.ok(walker.obstacles.length > 0);
  assert.ok(offers.length > 0);
  traffic.dispose!();
});
