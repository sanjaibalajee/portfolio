import { createCampusTraffic, type Mover } from "../../lib/ssn-world/campus-traffic";
import { random } from "../../lib/ssn-world/geo";
import { createHighway, type Hazard } from "../../lib/ssn-world/highway";
import { createBox, touching, type Box } from "../../lib/ssn-world/traffic-track";
import { SIZE, type Vehicle } from "../../lib/ssn-world/vehicles";
import { bareStage, undrawn } from "./world";

type Seen = { x: number; z: number; yaw: number };
export type Report = {
  overlaps: string[]; jumps: string[]; through: string[]; longestWait: number; waitedAt: string;
  journeys: number; parked: number; most: number; msPerFrame: number; hit: number;
};
const boxOf = ({ kind, x, z, yaw }: Vehicle, into: Box) => {
  const { length, width, back } = SIZE[kind];
  into.x = x + Math.sin(yaw) * back;
  into.z = z + Math.cos(yaw) * back;
  into.yaw = yaw;
  into.along = length / 2;
  into.across = width / 2;
  into.reach = Math.hypot(into.along, into.across);
  return into;
};

/** Drives everything for a while and writes down anything that should not have happened. */
export function simulate({ hours, from, step = 1 / 15, seed = 5, people = 3, tier = "high" as const, solid = undefined as ((x: number, z: number) => boolean) | undefined }: {
  hours: number; from: number; step?: number; seed?: number; people?: number; tier?: "low" | "mid" | "high"; solid?: (x: number, z: number) => boolean;
}): Report {
  const { stage, clock } = bareStage(solid, tier);
  const next = random(seed);
  stage.air.hour = from;
  const highway = createHighway(stage, undrawn);
  const campus = createCampusTraffic(stage, undrawn, highway, { at: solid ?? (() => false) });
  // Every journey first, however long that takes.
  while (!campus.ready) campus.update(0, []);
  highway.update(0, []);
  campus.update(0, []);
  highway.update(0, []);
  const walkers: Hazard[] = Array.from({ length: people }, () => ({ x: 0, z: 0, yaw: 0, speed: 0, halfWidth: 0.35, halfLength: 0.35, person: true }));
  const goals = walkers.map(() => ({ x: 0, z: 0, left: 0 }));
  const report: Report = { overlaps: [], jumps: [], through: [], longestWait: 0, waitedAt: "", journeys: 0, parked: 0, most: 0, msPerFrame: 0, hit: 0 };
  const last = new Map<Mover, Seen & { state: string }>();
  const [a, b] = [createBox(), createBox()];
  const onRoad: Hazard[] = [];
  const shown: Vehicle[] = [];
  const frames = Math.round((hours * 3600) / step);
  let spent = 0;
  for (let f = 0; f < frames; f++) {
    clock.ms += step * 1000;
    stage.time += step;
    stage.air.hour = from + (f * step) / 3600;
    // People cross the road, dawdle, and stand about in it for a while, near wherever something is driving.
    walkers.forEach((walker, i) => {
      const goal = goals[i];
      goal.left -= step;
      if (goal.left < 0) {
        const driving = campus.movers.filter(({ state }) => state === "driving");
        const near = driving[Math.floor(next() * driving.length)];
        goal.left = 15 + next() * 30;
        if (near) {
          walker.x = near.x - Math.sin(near.yaw) * (24 + next() * 20) + (next() - 0.5) * 14;
          walker.z = near.z - Math.cos(near.yaw) * (24 + next() * 20) + (next() - 0.5) * 14;
          // Nobody appears out of nowhere right under a bus.
          if (campus.movers.some((m) => m.state === "driving" && Math.hypot(m.x - walker.x, m.z - walker.z) < 22)) walker.x = 9999;
          goal.x = walker.x + (next() - 0.5) * 12;
          goal.z = walker.z + (next() - 0.5) * 12;
        }
      }
      const [dx, dz] = [goal.x - walker.x, goal.z - walker.z];
      const away = Math.hypot(dx, dz);
      if (away > 0.2 && away < 100) {
        walker.x += (dx / away) * 1.3 * step;
        walker.z += (dz / away) * 1.3 * step;
      }
    });
    const start = performance.now();
    campus.update(step, walkers.map((w) => ({ x: w.x, z: w.z, yaw: 0, halfLength: 0.35, halfWidth: 0.35, person: true })));
    onRoad.length = 0;
    onRoad.push(...campus.hazards);
    highway.update(step, onRoad);
    spent += performance.now() - start;

    let driving = 0;
    for (const mover of campus.movers) {
      const before = last.get(mover);
      if (mover.state === "driving") {
        driving++;
        if (before && before.state === "driving") {
          const moved = Math.hypot(mover.x - before.x, mover.z - before.z);
          // Far ones are moved every fourth frame, so allow for that.
          if (moved > 11 * step * 5) report.jumps.push(`${mover.role} ${moved.toFixed(1)} at ${mover.x.toFixed(0)},${mover.z.toFixed(0)}`);
        }
        if (!mover.who.held && mover.who.stuck > report.longestWait) {
          report.longestWait = mover.who.stuck;
          report.waitedAt = `${mover.role} ${mover.way}${mover.place} at ${mover.x.toFixed(0)},${mover.z.toFixed(0)} s ${mover.who.s.toFixed(0)} of ${mover.who.track.length}, clock ${stage.air.hour.toFixed(2)}`;
        }
      }
      if (before?.state === "driving" && mover.state !== "driving") report.journeys++;
      if (before?.state !== "parked" && mover.state === "parked") report.parked++;
      if (before) Object.assign(before, { x: mover.x, z: mover.z, yaw: mover.yaw, state: mover.state });
      else last.set(mover, { x: mover.x, z: mover.z, yaw: mover.yaw, state: mover.state });
    }
    if (process.env.WHY && f % 900 === 0) for (const mover of campus.movers) if (mover.state === "driving" && mover.who.stuck > 40) {
      const zone = mover.errand?.merge?.zone;
      console.log(stage.air.hour.toFixed(3), mover.role, mover.way, mover.place, "stuck", mover.who.stuck.toFixed(0), "s", mover.who.s.toFixed(1), "end", mover.who.end, "merge", mover.errand?.merge?.s, "bars", mover.who.bars.length, zone && highway.sides[0].list.filter((d) => d.s > zone.from - 12 && d.s < zone.to + 5).map((d) => `${d.kind}@${(d.s - zone.from).toFixed(1)}/${(zone.to - zone.from).toFixed(0)} l${d.left.toFixed(1)} v${d.v.toFixed(1)}`).join(" "));
    }
    report.most = Math.max(report.most, driving);
    if (f % 5) continue;
    shown.length = 0;
    for (const mover of campus.movers) if (mover.state === "driving" || mover.state === "parked") shown.push(mover);
    const own = shown.length;
    for (const driver of highway.sides[0].list) if (own) shown.push(driver);
    for (let i = 0; i < own; i++) {
      boxOf(shown[i], a);
      for (let j = i + 1; j < shown.length; j++) {
        const other = shown[j];
        if (Math.abs(other.x - shown[i].x) > 13 || Math.abs(other.z - shown[i].z) > 13) continue;
        boxOf(other, b);
        if (touching(a.x, a.z, a.yaw, a.along - 0.02, a.across - 0.02, b)) report.overlaps.push(`${(shown[i] as Mover).role} ${shown[i].kind} (${(shown[i] as Mover).who.s.toFixed(0)}, ${shown[i].speed.toFixed(1)}) and ${"role" in other ? `${(other as Mover).role} ${(other as Mover).who.s.toFixed(0)}` : `passing ${(other as unknown as { left: number }).left.toFixed(1)}`} ${other.kind} ${other.speed.toFixed(1)} at ${other.x.toFixed(0)},${other.z.toFixed(0)}, clock ${stage.air.hour.toFixed(3)}`);
      }
      const mover = shown[i] as Mover;
      if (solid && mover.who.s > 30 && !mover.driver) for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) {
        const [across, along] = [u * a.across, v * a.along];
        if (solid(a.x + across * Math.cos(a.yaw) + along * Math.sin(a.yaw), a.z - across * Math.sin(a.yaw) + along * Math.cos(a.yaw)) && !(mover.errand?.on && mover.who.s > mover.who.track.length - 45)) {
          report.through.push(`${mover.role} at ${mover.x.toFixed(0)},${mover.z.toFixed(0)}`);
          break;
        }
      }
      if (mover.speed > 0.5) for (const walker of walkers) {
        Object.assign(b, { x: walker.x, z: walker.z, yaw: 0, along: 0.25, across: 0.25, reach: 0.4 });
        const front = Math.abs(walker.x) < 5000 && touching(a.x, a.z, a.yaw, a.along, a.across, b);
        if (front) report.hit++;
      }
    }
  }
  report.msPerFrame = spent / frames;
  return report;
}

export const showReport = (report: Report) => JSON.stringify({ ...report, overlaps: [report.overlaps.length, ...report.overlaps.slice(0, 4)], jumps: [report.jumps.length, ...report.jumps.slice(0, 4)], through: [report.through.length, ...new Set(report.through.slice(0, 200))].slice(0, 6) });
