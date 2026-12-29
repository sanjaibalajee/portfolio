import assert from "node:assert/strict";
import test from "node:test";
import { showReport, simulate } from "./drive";
import { mapSolid } from "./world";

test("half an hour of buses and cars coming in", () => {
  const report = simulate({ from: 7.55, hours: 0.5, seed: 1, tier: "high", solid: mapSolid() });
  const said = showReport(report);
  assert.equal(report.overlaps.length, 0, said);
  assert.equal(report.jumps.length, 0, said);
  assert.equal(report.through.length, 0, said);
  assert.equal(report.hit, 0, said);
  assert.ok(report.longestWait < 150, said);
  assert.ok(report.journeys + report.parked >= 8, said);
});
