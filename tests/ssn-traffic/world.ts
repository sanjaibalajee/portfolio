import fs from "node:fs";
import * as THREE from "three";
import { createBus, type Stage } from "../../lib/ssn-world/stage";
import { insideOf } from "../../lib/ssn-world/geo";
import { TOWER } from "../../lib/ssn-world/places";
import type { Campus } from "../../lib/ssn-world/types";

/** The parts of a stage that traffic and walking need, over the real map, with nothing drawn. */
export const campus = JSON.parse(fs.readFileSync(new URL("../../public/ssn/campus.json", import.meta.url), "utf8")) as Campus;

export function bareStage(solid: (x: number, z: number) => boolean = () => false, tier: Stage["tier"] = "high") {
  const clock = { ms: 0 };
  const stage = {
    campus, tier, still: false, time: 0, now: () => clock.ms, bus: createBus(), remotes: new Map(), tags: [],
    air: { hour: 9, rain: 0, wet: 0, night: 0, light: new THREE.Vector3(0, 1, 0) },
    camera: new THREE.PerspectiveCamera(), offer() {},
    ground: { blocked: (x: number, z: number) => solid(x, z), isSolid: solid, isWild: () => false, heightAt: () => 0 },
    player: { position: new THREE.Vector3(), enabled: false, speed: 0, riding: null, view: "third" },
  } as unknown as Stage;
  return { stage, clock };
}
export const undrawn = { show() {}, place() {} };

const [CELL, WEST, NORTH, ACROSS, DOWN] = [0.35, -1000, -445, 5600, 2880];
/** What is solid on the real map: every building, the foot of the tower, and a scattering of posts away from the roads. */
export function mapSolid() {
  const bits = new Uint8Array((ACROSS * DOWN) / 8);
  const mark = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= ACROSS || j >= DOWN) return;
    const n = j * ACROSS + i;
    bits[n >> 3] |= 1 << (n & 7);
  };
  const column = (x: number) => Math.floor((x - WEST) / CELL);
  const row = (z: number) => Math.floor((z - NORTH) / CELL);
  for (const { outer, holes = [] } of campus.buildings) {
    const [xs, zs] = [outer.map((p) => p[0]), outer.map((p) => p[1])];
    const [within, courts] = [insideOf(outer), holes.map((hole) => insideOf(hole))];
    for (let i = column(Math.min(...xs)); i <= column(Math.max(...xs)); i++) for (let j = row(Math.min(...zs)); j <= row(Math.max(...zs)); j++) {
      const at: [number, number] = [WEST + (i + 0.5) * CELL, NORTH + (j + 0.5) * CELL];
      if (within(at) && !courts.some((court) => court(at))) mark(i, j);
    }
  }
  for (let i = column(TOWER[0] - 6); i <= column(TOWER[0] + 6); i++) for (let j = row(TOWER[1] - 6); j <= row(TOWER[1] + 6); j++) if (Math.hypot(WEST + i * CELL - TOWER[0], NORTH + j * CELL - TOWER[1]) < 5.5) mark(i, j);
  const roads = campus.roads.flatMap(({ line, width }) => line.slice(1).map((b, i) => ({ a: line[i], b, half: width / 2 + 1 })));
  for (let k = 0; k < 2500; k++) {
    // A fixed scatter, the same every time.
    const [x, z] = [-900 + ((k * 617.13) % 1750), -120 + ((k * 389.71) % 500)];
    const near = roads.some(({ a, b, half }) => {
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < half;
    });
    if (!near) mark(column(x), row(z));
  }
  return (x: number, z: number) => {
    const [i, j] = [column(x), row(z)];
    if (i < 0 || j < 0 || i >= ACROSS || j >= DOWN) return true;
    const n = j * ACROSS + i;
    return ((bits[n >> 3] >> (n & 7)) & 1) === 1;
  };
}
