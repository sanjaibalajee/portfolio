import assert from "node:assert/strict";
import { test } from "node:test";
import type { Social } from "../../lib/ssn-live/social";
import { KITES, LAWN, momentOf, dayFrom, SECOND } from "../../lib/ssn-world/festival-calendar";
import { ACTS, believable, createShared, MOST, pack, SHELF_KEY, unpack, type Act } from "../../lib/ssn-world/festival-share";
import { TOWER } from "../../lib/ssn-world/places";

const EVENING = momentOf(dayFrom(2027, 2, 6), 20) + 60 * SECOND;
const lantern = (at: number, x = TOWER[0] + 5, choice = 2): Act => ({ kind: "lantern", x, z: TOWER[1], at, choice });
const round = (act: Act) => ({ ...act, x: Math.round(act.x * 10) / 10, z: Math.round(act.z * 10) / 10, at: Math.floor(act.at / (2 * SECOND)) * 2 * SECOND });

/** A shared shelf with nobody checking what goes on it, as in the real thing. */
function shelves() {
  let held: Uint8Array | null = null;
  const listeners = new Set<(key: number, bytes: Uint8Array) => void>();
  let refuse = 0;
  let writes = 0;
  const social = () =>
    ({
      shelf: (key: number) => (key === SHELF_KEY ? held : null),
      onShelf: (listener: (key: number, bytes: Uint8Array) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      setShelf: (key: number, bytes: Uint8Array) => {
        assert.equal(key, SHELF_KEY);
        assert.ok(bytes.length <= 64);
        writes += 1;
        if (refuse-- > 0) return "too fast";
        held = bytes;
        listeners.forEach((listener) => listener(key, bytes));
        return "sent";
      },
    }) as unknown as Social;
  return { social, put: (bytes: Uint8Array) => listeners.forEach((listener) => listener(SHELF_KEY, bytes)), refuse: (times: number) => (refuse = times), listeners, writes: () => writes };
}

test("what goes on the shelf comes back, to a tenth of a metre and two seconds", () => {
  const places = { lantern: TOWER, powder: LAWN, kite: KITES };
  const acts = ACTS.map((kind, i) => ({ kind, x: places[kind][0] + 3.21, z: places[kind][1] - 4.56, at: EVENING - i * 7000, choice: i * 60 }));
  const back = unpack(pack(acts), EVENING);
  assert.deepEqual(back, acts.map(round));
  assert.ok(pack(Array.from({ length: 30 }, () => lantern(EVENING))).length <= 64);
  assert.equal(unpack(pack(Array.from({ length: 30 }, () => lantern(EVENING))), EVENING).length, MOST);
});

test("nothing written by a stranger can break it or be believed when it could not be true", () => {
  for (const nothing of [null, undefined, new Uint8Array(), new Uint8Array(1), new Uint8Array(64), new Uint8Array(64).fill(255)]) assert.deepEqual(unpack(nothing, EVENING), []);
  let seed = 11;
  const next = () => (seed = (seed * 48271) % 2147483647);
  for (let i = 0; i < 4000; i++) {
    const bytes = Uint8Array.from({ length: next() % 90 }, () => next() % 256);
    if (bytes.length) bytes[0] = 1;
    for (const act of unpack(bytes, EVENING)) assert.ok(believable(act, EVENING));
  }
  const good = pack([lantern(EVENING)]);
  assert.deepEqual(unpack(good.slice(0, 7), EVENING), []);
  assert.equal(unpack(good, EVENING).length, 1);
  assert.deepEqual(unpack(good, Number.NaN), []);
  assert.deepEqual(unpack(pack([lantern(EVENING, TOWER[0] + 300)]), EVENING), []);
  assert.deepEqual(unpack(pack([lantern(EVENING - 400 * SECOND)]), EVENING), []);
  assert.deepEqual(unpack(pack([lantern(EVENING + 60 * SECOND)]), EVENING), []);
});

test("a lantern let go just before midnight is still there just after", () => {
  const midnight = momentOf(dayFrom(2027, 1, 1));
  const bytes = pack([lantern(midnight - 20 * SECOND), lantern(midnight + 4 * SECOND, TOWER[0] - 6)]);
  assert.deepEqual(unpack(bytes, midnight + 10 * SECOND).map(({ at }) => at - midnight), [-20 * SECOND, 4 * SECOND]);
});

test("two visitors see each other's once, and nobody needs a second visitor", () => {
  const now = EVENING;
  const desk = shelves();
  const one = createShared(() => now, desk.social);
  const link = desk.social();
  const two = createShared(() => now, () => link);
  const seen: string[] = [];
  one.on("lantern", (act) => seen.push(`one ${act.choice}`));
  two.on("lantern", (act) => seen.push(`two ${act.choice}`));
  two.update(1);
  desk.refuse(1);
  const solid = desk.social();
  const three = createShared(() => now, () => solid);
  three.tell("lantern", TOWER[0] + 1, TOWER[1], 9);
  three.update(2);
  assert.equal(seen.length, 0);
  three.update(1.3);
  assert.equal(desk.writes(), 1);
  three.update(1.3);
  assert.deepEqual(seen, ["two 9"]);
  desk.put(pack([lantern(EVENING, TOWER[0] + 1, 9)]));
  assert.deepEqual(seen, ["two 9"]);
  three.tell("lantern", TOWER[0] + 500, TOWER[1], 9);
  three.update(5);
  assert.equal(desk.writes(), 2);
  two.dispose();
  three.dispose();
  assert.equal(desk.listeners.size, 0);

  const alone = createShared(() => now, () => null);
  alone.tell("kite", KITES[0], KITES[1], 1);
  alone.update(5);
  alone.dispose();
});
