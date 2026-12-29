import * as THREE from "three";
import { canvas } from "./fake-page";
import { random } from "../../lib/ssn-world/geo";
import { heightAt } from "../../lib/ssn-world/landmarks";
import { createWalkCamera } from "../../lib/ssn-world/walk-camera";
import { Walker, type Mount } from "../../lib/ssn-world/walker";
import { VIEWS, type Stage } from "../../lib/ssn-world/stage";
import type { Point } from "../../lib/ssn-world/types";
import { bareStage } from "./world";

/** Places worth getting stuck in: corners, courtyards, the bus yard, the tower steps, the gate. */
export const STARTS: Point[] = [[762, 107], [-1.5, -10.7], [-104, 134], [53, 173], [318, 172], [-740, 74], [716, 0], [740, 30], [-104, 60], [300, 250], [-38, -10], [-160, 95], [360, 260], [-60, 110], [134, 141], [800, 140], [-20, 5]];

export type Solid = (x: number, z: number) => boolean;
export function createWalk(solid: Solid) {
  const blocked = (x: number, z: number, width = 0.38) => (width ? [[width, 0], [-width, 0], [0, width], [0, -width]].some(([dx, dz]) => solid(x + dx, z + dz)) : solid(x, z));
  const { stage } = bareStage(solid);
  const walker = new Walker(canvas, { blocked, heightAt }, stage.bus);
  Object.assign(stage, { player: walker, ground: { ...stage.ground, heightAt, blocked } });
  walker.surroundings = createWalkCamera(stage as Stage, walker.solids, walker.obstacles);
  return { walker, stage, camera: new THREE.PerspectiveCamera(62, 1.6, 0.15, 5000) };
}

/** Wanders about at random and writes down every time somebody ends up somewhere they should not be. */
export function wander({ solid, starts, walks, seed = 3, step = 1 / 30, seconds = 3 }: { solid: Solid; starts: Point[]; walks: number; seed?: number; step?: number; seconds?: number }) {
  const { walker, camera } = createWalk(solid);
  const next = random(seed);
  const wrong: string[] = [];
  const note = (what: string) => { if (wrong.length < 12) wrong.push(`${what} at ${walker.position.x.toFixed(2)},${walker.position.z.toFixed(2)} riding ${walker.mount}`); };
  const counts = { inside: 0, camera: 0, stuck: 0, broken: 0, fell: 0, climbed: 0, leap: 0 };
  walker.enabled = true;
  walker.stand(starts[0], [0, 0]);
  const at = new THREE.Vector3();
  let spent = 0, frames = 0;
  for (let n = 0; n < walks; n++) {
    if (n % 12 === 0) {
      if (walker.mount) walker.alight();
      const [x, z] = starts[Math.floor(next() * starts.length)];
      walker.stand([x + (next() - 0.5) * 24, z + (next() - 0.5) * 24], [next(), next()]);
      if (next() < 0.35) walker.board((["cycle", "scooter", "buggy"] as Mount[])[Math.floor(next() * 3)], walker.position.x, walker.position.z, next() * 7);
    }
    if (next() < 0.4) walker.view = VIEWS[Math.floor(next() * 4)];
    if (next() < 0.1 && walker.mount) walker.alight();
    if (!walker.mount) walker.yaw += (next() - 0.5) * 4;
    walker.pitch = (next() - 0.5) * 1.6;
    walker.stick.x = walker.mount ? (next() - 0.5) * 2 : (next() - 0.5) * 0.8;
    walker.stick.y = next() < 0.85 ? 1 : -1;
    if (next() < 0.3) walker.hop();
    const began = performance.now();
    for (let t = 0; t < seconds; t += step) {
      at.copy(walker.position);
      walker.update(step);
      walker.pose(camera, false);
      frames++;
      const width = walker.mount ? 0.3 : 0.34;
      if (Math.hypot(walker.position.x - at.x, walker.position.z - at.z) > 16 * step + 0.25) { counts.leap++; note(`leapt ${Math.hypot(walker.position.x - at.x, walker.position.z - at.z).toFixed(2)} speed ${walker.speed.toFixed(1)} drive ${(walker as unknown as { drive: number }).drive.toFixed(1)} stick ${walker.stick.y}`); }
      if (walker.solids.touches(walker.position.x, walker.position.z, width)) { counts.inside++; note("inside something"); }
      if (![walker.position.x, walker.position.y, walker.position.z, camera.position.x, camera.position.y, camera.quaternion.w].every(Number.isFinite)) { counts.broken++; note("broken numbers"); }
      if (walker.position.y < heightAt(walker.position.x, walker.position.z) - 0.35) { counts.fell++; note("below the ground"); }
      if (walker.mount && heightAt(walker.position.x, walker.position.z) > 0.2 && heightAt(at.x, at.z) < 0.1) { counts.climbed++; note("rode up the steps"); }
      if (walker.view !== "above" && walker.solids.top(camera.position.x, camera.position.z) > camera.position.y && !walker.solids.isThin(camera.position.x, camera.position.z)) { counts.camera++; note(`camera in a wall (${walker.view})`); }
    }
    spent += performance.now() - began;
    // Could they still walk away from here, in at least one direction?
    if (n % 6 === 5) {
      const { x, z } = walker.position;
      if (walker.mount) walker.alight();
      let best = 0;
      walker.stick.x = 0;
      walker.stick.y = 1;
      walker.view = "third";
      for (let k = 0; k < 8 && best < 1; k++) {
        walker.yaw = k * 0.785;
        const from = walker.position.clone();
        for (let t = 0; t < 0.7; t += step) walker.update(step);
        best = Math.max(best, Math.hypot(walker.position.x - from.x, walker.position.z - from.z));
      }
      if (best < 1) { counts.stuck++; note(`stuck (${x.toFixed(1)},${z.toFixed(1)})`); }
    }
  }
  return { ...counts, walks, msPerFrame: +(spent / frames).toFixed(4), wrong };
}
