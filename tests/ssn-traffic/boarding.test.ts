import assert from "node:assert/strict";
import test from "node:test";
import { town } from "./town";

test("you can catch a bus at one stop and get off at the next", () => {
  const { walker, campus, rides, step, waiting, toDoor, isSafe, offers } = town();
  assert.ok(step(400, () => !!waiting()), "no bus ever stopped");
  toDoor(waiting()!);
  assert.ok(offers.includes("get on the bus"));
  rides.board.run();
  const bus = rides.aboard!;
  assert.ok(bus && walker.carried && walker.seated);
  const first = campus.stopName(bus);
  assert.ok(step(30, () => !bus.who.waiting), "the bus never left");
  assert.ok(step(300, () => bus.who.waiting || !rides.aboard), "it never got to the next stop");
  if (rides.aboard) {
    assert.notEqual(campus.stopName(bus), first);
    assert.ok(Math.hypot(walker.position.x - bus.x, walker.position.z - bus.z) < 2, "you are not where the bus is");
    rides.alight();
  }
  step(0.2);
  assert.ok(!walker.carried && !walker.seated);
  isSafe("getting off at a stop");
  // It does not wait for you to walk away from the door.
  const from = [bus.x, bus.z];
  assert.ok(step(45, () => Math.hypot(bus.x - from[0], bus.z - from[1]) > 14), "it would not leave with you standing there");
});
