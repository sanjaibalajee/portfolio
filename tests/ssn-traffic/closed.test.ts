import assert from "node:assert/strict";
import test from "node:test";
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
