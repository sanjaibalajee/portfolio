import assert from "node:assert/strict";
import test from "node:test";
import { random } from "../../lib/ssn-world/geo";
import { town } from "./town";

test("getting on and off anywhere, at any moment, is always safe", () => {
  const { walker, stage, rides, campus, step, waiting, toDoor, isSafe } = town();
  const next = random(8);
  let times = 0;
  for (let go = 0; go < 24; go++) {
    if (!step(260, () => !!waiting())) continue;
    toDoor(waiting()!);
    rides.board.run();
    if (!rides.aboard) continue;
    times++;
    step(next() * 45);
    const way = go % 4;
    if (way === 0) walker.stand([53, 173], [47, 140]);
    else if (way === 1) stage.air.hour = go % 8 === 1 ? 23.5 : 10;
    else rides.alight();
    step(0.3);
    if (stage.air.hour > 23) stage.air.hour = 10;
    if (rides.aboard) rides.alight();
    step(0.3);
    assert.ok(!walker.carried, `still aboard, way ${way}`);
    isSafe(`time ${go}, way ${way}`);
    assert.ok(campus.movers.every((mover) => !mover.ridden));
  }
  assert.ok(times >= 12, `only got on ${times} times`);
});
