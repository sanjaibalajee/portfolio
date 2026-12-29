import assert from "node:assert/strict";
import "./fake-page";
import { atOnce } from "../../lib/ssn-world/bit-by-bit";
import { createCampusTraffic, type Mover } from "../../lib/ssn-world/campus-traffic";
import { createHighway } from "../../lib/ssn-world/highway";
import { startRides } from "../../lib/ssn-world/rides";
import type { Fleet } from "../../lib/ssn-world/vehicles";
import { createWalk } from "./walks";
import { mapSolid, undrawn } from "./world";

const solid = mapSolid();
const STEP = 1 / 20;

export function town(hour = 10) {
  const { walker, stage, camera } = createWalk(solid);
  stage.air.hour = hour;
  stage.camera = camera;
  let ms = 0;
  stage.now = () => ms;
  const offers: string[] = [];
  stage.offer = ({ text }) => void offers.push(text);
  const highway = createHighway(stage, undrawn);
  const campus = createCampusTraffic(stage, undrawn, highway, walker.solids);
  while (!campus.ready) campus.update(0, []);
  const rides = atOnce(startRides(stage, { ...undrawn, ready: true } as unknown as Fleet, walker, campus));
  walker.enabled = true;
  const step = (seconds: number, until: () => boolean = () => false) => {
    for (let t = 0; t < seconds; t += STEP) {
      ms += STEP * 1000;
      stage.time += STEP;
      offers.length = 0;
      walker.update(STEP);
      walker.pose(camera, false);
      const { position, yaw } = walker;
      const things = walker.carried ? [] : [{ x: position.x, z: position.z, yaw, halfLength: 0.35, halfWidth: 0.35, person: true }];
      rides.litter((x, z, turn, halfLength, halfWidth) => things.push({ x, z, yaw: turn, halfLength, halfWidth, person: false }));
      campus.update(STEP, things);
      highway.update(STEP, []);
      rides.update(STEP);
      if (until()) return true;
    }
    return false;
  };
  const waiting = () => campus.movers.find((mover) => campus.isBus(mover) && mover.who.waiting);
  const toDoor = ({ x, z, yaw }: Mover) => {
    walker.stand([x - Math.sin(yaw) * 4.27 - Math.cos(yaw) * 2.1, z - Math.cos(yaw) * 4.27 + Math.sin(yaw) * 2.1], [x, z]);
    rides.update(0);
  };
  const isSafe = (why: string) => {
    const { x, z } = walker.position;
    assert.ok(!walker.solids.touches(x, z, 0.33), `${why}: inside something at ${x.toFixed(1)},${z.toFixed(1)}`);
    assert.ok([x, z, walker.position.y, camera.position.x].every(Number.isFinite), why);
    for (const mover of campus.movers) {
      if (mover.state !== "driving" && mover.state !== "parked") continue;
      const [dx, dz] = [x - mover.x, z - mover.z];
      const across = Math.abs(dx * Math.cos(mover.yaw) - dz * Math.sin(mover.yaw));
      const along = Math.abs(dx * Math.sin(mover.yaw) + dz * Math.cos(mover.yaw));
      if (mover.kind === "bus") assert.ok(across > 1.25 || along > 5.35, `${why}: under the ${mover.kind}`);
    }
  };
  return { walker, stage, campus, highway, rides, step, waiting, toDoor, isSafe, offers };
}
