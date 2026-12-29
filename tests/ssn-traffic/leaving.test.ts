import assert from "node:assert/strict";
import test from "node:test";
import { random } from "../../lib/ssn-world/geo";
import { town } from "./town";

test("what you leave stays where you left it, but never in the way of the buses", () => {
  const { walker, rides, campus, step, isSafe } = town();
  const next = random(21);
  const ways = campus.plan.tracks();
  for (let go = 0; go < 40; go++) {
    const ride = rides.rides[Math.floor(next() * rides.rides.length)];
    const [px, pz] = [ride.x, ride.z];
    walker.stand([px + 1.2, pz], [px, pz]);
    walker.board(ride.kind, px, pz, ride.yaw);
    ride.taken = true;
    walker.alight();
    ride.taken = false;
    // Half of them dropped right in the road, the rest anywhere.
    const track = ways[Math.floor(next() * ways.length)];
    const at = 60 + Math.floor(next() * (track.count - 160));
    walker.stand([track.x[at], track.z[at]], [0, 0]);
    walker.board(ride.kind, track.x[at], track.z[at], next() * 6);
    rides.adopt(ride);
    step(0.4);
    walker.alight();
    step(0.1);
    isSafe(`leaving a ${ride.kind}`);
    walker.stand([-740, 74], [0, 0]);
    assert.ok(step(20, () => !ride.goal), "still being wheeled aside");
    assert.equal(campus.aside(ride.x, ride.z, ride.yaw, 0.6, 0.2), null, `a ${ride.kind} is still in the road at ${ride.x.toFixed(1)},${ride.z.toFixed(1)}`);
    const [x, z] = [ride.x, ride.z];
    if (go % 10 === 0) step(200);
    assert.deepEqual([ride.x, ride.z], [x, z]);
  }
});
