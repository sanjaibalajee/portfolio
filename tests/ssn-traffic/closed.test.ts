import assert from "node:assert/strict";
import test from "node:test";
import { spotAt } from "../../lib/ssn-world/games-prix";
import { town } from "./town";

test("the road can be shut for a race: nobody drives, the parked stay, and everything comes back after", () => {
  const { campus, step } = town(10);
  const count = (state: string) => campus.movers.filter((mover) => mover.state === state).length;
  assert.ok(step(400, () => count("driving") > 1), "traffic to begin with");
  const parked = count("parked");
  assert.ok(parked > 0);
  campus.close(true);
  assert.equal(step(200, () => count("driving") + count("sent") > 0), false, "somebody drove down a closed road");
  assert.equal(count("parked"), parked);
  assert.ok(campus.hazards.length === parked);
  campus.close(true);
  campus.close(false);
  assert.ok(step(400, () => count("driving") > 1), "it opens again");
});

test("nothing appears on top of somebody when the road opens", () => {
  const { campus, step, walker } = town(10);
  assert.ok(step(400, () => campus.movers.filter((mover) => mover.state === "driving").length > 1));
  for (let go = 0; go < 60; go++) {
    campus.close(true);
    step(11);
    // Sitting where the road is, all the way round the ring in turn.
    const { x, z } = spotAt(go * 14);
    walker.position.set(x, 0, z);
    campus.close(false);
    for (const mover of campus.movers) if (mover.state === "driving") assert.ok(Math.hypot(mover.x - x, mover.z - z) > 25, `a ${mover.kind} ${Math.hypot(mover.x - x, mover.z - z).toFixed(1)} m away`);
  }
});

test("a bus that was due when the road opened still comes", () => {
  const { campus, step } = town(10);
  step(240 * 3 - 20);
  campus.close(true);
  // Twenty seconds past the time it sets out, thirty five before it would be at the turning.
  step(40);
  campus.close(false);
  const due = campus.nextBus();
  assert.ok(due < 120, `${due}`);
  assert.ok(step(20, () => campus.movers.some((mover) => mover.role === "shuttle" && mover.state === "sent")), "sent after all");
});
