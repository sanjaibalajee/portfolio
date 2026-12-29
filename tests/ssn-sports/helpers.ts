import { readFileSync } from "node:fs";
import { cricketField, ropeOf } from "../../lib/ssn-world/fields";
import { random } from "../../lib/ssn-world/geo";
import type { Campus } from "../../lib/ssn-world/types";

export const campus = JSON.parse(readFileSync(new URL("../../public/ssn/campus.json", import.meta.url), "utf8")) as Campus;
/** The boundary rope as it is drawn, measured from the middle of the pitch. */
export const rope = ropeOf(cricketField(campus)!);

/** Normally distributed numbers that are the same on every run. */
export function bell(seed: number) {
  const next = random(seed);
  return () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(Math.PI * 2 * next());
}

export const between = (next: () => number, low: number, high: number) => low + next() * (high - low);
