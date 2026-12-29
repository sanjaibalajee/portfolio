/** The scooter race when people come, go, change their names and arrive together. */
import "../ssn-traffic/fake-page";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as THREE from "three";
import type { Person, Social } from "../../lib/ssn-live/social";
import { createGames } from "../../lib/ssn-world/games";
import { along, beside, clockTime, LAP, PACE, PRIX, spotAt, tucked } from "../../lib/ssn-world/games-prix";
import { FLAG, GAMES, has, newRow, readRound, type Round } from "../../lib/ssn-world/games-round";
import { FLAGS, homeFirst, RULES } from "../../lib/ssn-world/games-rules";
import { sayWhat } from "../../lib/ssn-world/games-words";
import { createBus, type Stage } from "../../lib/ssn-world/stage";
import { Walker } from "../../lib/ssn-world/walker";
import { nameOf } from "../../lib/ssn-live/protocol";
import { canvas } from "../ssn-traffic/fake-page";
import { Campus, LAND, type Page } from "./crowd";

const campusMap = JSON.parse(readFileSync("public/ssn/campus.json", "utf8"));

/** One real rider's page, with somebody else on the campus. */
function page() {
  let now = 1_800_000_000_000;
  const bus = createBus();
  const ground = { blocked: () => false, isSolid: () => false, isWild: () => true, heightAt: () => 0 };
  const walker = new Walker(canvas, ground, bus);
  walker.enabled = true;
  const offers: string[] = [];
  const stage = {
    scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), campus: campusMap, tier: "low", still: false, time: 0, now: () => now, player: walker, bus, remotes: new Map(), tags: [],
    air: { night: 0, hour: 12 }, offer: ({ text }: { text: string }) => void offers.push(text), ground,
    place: ([x, z]: [number, number]) => void walker.position.set(x, 0, z),
  } as unknown as Stage;
  const people = [{ id: 6, name: nameOf(5), me: true, where: "campus" }, { id: 9, name: nameOf(8), me: false, where: "campus" }];
  let changed = () => {};
  const social = {
    together: true, now: () => now, people: () => people as unknown as Person[], shelf: () => null, setShelf: () => "sent", onNudge: () => () => {}, onShelf: () => () => {},
    onPeople(listener: () => void) {
      changed = listener;
      return () => {};
    },
  } as unknown as Social;
  const roads: boolean[] = [];
  const games = createGames(stage, () => social, { closeRoad: (closed) => void (roads.at(-1) !== closed && roads.push(closed)) });
  const step = (seconds: number) => {
    for (let left = seconds; left > 1e-6; left -= 1 / 60) {
      now += 1000 / 60;
      stage.time += 1 / 60;
      offers.length = 0;
      walker.update(1 / 60);
      games.update(1 / 60);
    }
  };
  const rename = (to: number) => {
    Object.assign(people[0], { id: to + 1, name: nameOf(to) });
    changed();
  };
  const start = () => {
    step(1);
    games.session.hurry();
    step(5);
  };
  step(0.5);
  return { games, walker, stage, step, start, rename, offers, roads };
}

test("a new name in the middle of a race leaves you on your scooter", () => {
  const { games, walker, step, start, rename, roads } = page();
  assert.ok(games.begin("prix"));
  start();
  assert.equal(games.session.round?.phase, "play");
  assert.equal(walker.riding, "scooter");
  for (const name of [40, 41, 42]) {
    rename(name);
    step(0.7);
    assert.equal(walker.riding, "scooter");
    assert.ok(walker.racing > 0);
    assert.equal(games.session.row?.name, name);
  }
  games.leave();
  step(1);
  assert.deepEqual([walker.riding, walker.racing, games.session.round], [null, 0, null]);
  assert.deepEqual(roads.slice(-2), [true, false], "and the road is open again");
});

test("off the scooter for any reason, there is a way back on", () => {
  const { games, walker, step, start, offers } = page();
  games.begin("prix");
  start();
  walker.alight();
  step(0.1);
  assert.ok(offers.includes("back on the scooter"), offers.join());
});

test("somebody who has left is no longer worth hiding behind", () => {
  const { games, walker, stage, step, start } = page();
  games.begin("prix");
  start();
  const round = games.session.round!;
  round.rows.push(newRow(8));
  const ride = () => {
    // Half a lap from the bots, who are worth hiding behind too.
    const [x, z] = beside(500, 0);
    walker.board("scooter", x, z, spotAt(500).yaw);
    stage.remotes.clear();
    Object.assign(walker.stick, { x: 0, y: 1 });
    step(2.5);
    assert.ok(walker.speed > 7, `${walker.speed}`);
    const { yaw } = walker;
    const position = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(5).add(walker.position);
    stage.remotes.set(9, { id: 9, name: "x", look: 0, position, yaw, speed: 12, riding: "scooter", emote: -1, emoteAt: 0 } as never);
    step(1 / 60);
    return walker.racing;
  };
  assert.equal(ride(), PACE.tow);
  round.rows.find((row) => row.name === 8)!.flags |= FLAG.gone;
  assert.equal(ride(), PACE.alone);
});

/** Puts everybody in a race on it, and hands back the page of each. */
function field(names: number[]) {
  const campus = new Campus();
  const pages = names.map((name) => campus.add(name));
  pages[0].session.begin("prix");
  campus.run(0.6);
  for (const page of pages.slice(1)) page.session.join(page.session.open[0]);
  campus.run(1);
  pages[0].session.hurry();
  assert.ok(campus.run(20, () => pages.every((page) => page.session.round?.phase === "play")));
  return { campus, pages };
}

test("flags passed while the referee is asleep still count, and nobody has to turn back", () => {
  const { campus, pages } = field([4, 5, 6]);
  let back = 0;
  const far = (page: Page) => page.session.row?.a ?? 0;
  campus.run(9);
  pages[0].asleep = true;
  const before = far(pages[1]);
  campus.run(12);
  for (const page of pages.slice(1)) {
    assert.ok(far(page) > before, `${page.name} has ${far(page)}`);
    const { x, z } = page.body;
    const next = PRIX[far(page)];
    // Round the road, not as the crow flies: at a hairpin the next pair is behind your shoulder.
    if ((along(next[0], next[1]) - along(x, z) + LAP) % LAP > LAP / 2) back++;
  }
  assert.equal(back, 0, "the next pair is in front of them");
  assert.ok(campus.run(200, () => pages.slice(1).every((page) => page.session.over)));
  assert.ok(pages[1].session.over!.rows.filter((row) => row.name !== 4).every((row) => has(row, FLAG.done)));
});

test("nobody is believed about flags they could not have reached", () => {
  const { campus, pages } = field([4, 5]);
  pages[1].session.claim("flags", PRIX.length);
  campus.run(1);
  assert.ok(pages[0].session.round!.rows.every((row) => row.a < 3 && !has(row, FLAG.done)));
});

const riding = (extra: Partial<Round> = {}): Round => ({ game: "prix", id: 7, phase: "play", at: 0, seed: 1, a: 0, b: 0, c: 0, rows: [newRow(3), newRow(77)], ...extra });
test("two people over the line in the same moment have one winner, and the line itself is the finish", () => {
  const round = riding();
  for (const row of round.rows) row.a = PRIX.length - 1;
  const at = (metres: number) => ({ ...spotAt(metres), speed: 13, emote: -1, emoteAt: 0 });
  const step = (metres: number) => RULES.prix.step({ round, land: LAND, eyes: () => at(metres), now: 140_000, delta: 0.03, memory: {} as never });
  step(LAP - 5);
  assert.ok(FLAGS > 5 && !round.rows.some((row) => has(row, FLAG.done)), "not before the line");
  step(1);
  assert.ok(round.rows.every((row) => has(row, FLAG.done)));
  const lines = round.rows.map((row) => sayWhat({ round, row, land: LAND, together: true, nameOf: String, placeOf: () => null, feet: { score: 0, streak: 0 } }).line);
  assert.deepEqual(lines.map((line) => line.split(" · ")[1]), ["1st", "2nd"]);
  assert.ok(has(homeFirst(round)[0], FLAG.won));
});

test("the prix keeps off the table that a page from yesterday would sit down at", () => {
  const campus = new Campus();
  const [one] = [campus.add(4), campus.add(5)];
  one.session.begin("prix");
  campus.run(1);
  assert.equal(campus.shelf.has(8), false);
  assert.equal(GAMES[campus.shelf.get(9)![1]], "prix");
  assert.ok(readRound(campus.shelf.get(9)!, campus.now));
});

test("a thumb leaning into a bend keeps the throttle open, as the keys do", () => {
  const rideFor = (x: number, y: number) => {
    const { walker } = page();
    const start = spotAt(60);
    walker.board("scooter", start.x, start.z, start.yaw);
    walker.racing = PACE.alone;
    Object.assign(walker.stick, { x, y });
    for (let i = 0; i < 300; i++) walker.update(1 / 30);
    return walker.speed;
  };
  const half = Math.SQRT1_2;
  const keys = rideFor(1, 1);
  assert.ok(keys > 0.8 * PACE.alone, `${keys}`);
  assert.ok(Math.abs(rideFor(half, half) - keys) < 0.4, "the same at 45 degrees");
  assert.ok(rideFor(0, 0.5) < 0.6 * PACE.alone, "and half a push is still half");
});

test("the bar says sensible things about times, slipstreams and people out of sight", () => {
  assert.equal(clockTime(119.996 * 100), "2:00.00");
  assert.equal(clockTime(6534.4), "1:05.34");
  const ahead = { x: 0, z: -6, yaw: 0, speed: 12 };
  assert.equal(tucked({ x: 0, z: 0, yaw: 0, speed: 12 }, ahead), true);
  assert.equal(tucked({ x: 0, z: 0, yaw: 0, speed: 0 }, ahead), false, "standing still is not a slipstream");
  const [me, them] = [newRow(4), newRow(5)];
  const round: Round = { game: "prix", id: 1, phase: "play", at: 0, seed: 1, a: 0, b: 0, c: 0, rows: [me, them] };
  const bar = (metres: number) => {
    const [x, z] = beside(metres, 0);
    return sayWhat({ round, row: me, land: LAND, together: true, nameOf, placeOf: (name: number) => (name === 4 ? { x, z } : null), feet: { score: 0, streak: 0 }, tow: false } as never).line;
  };
  assert.match(bar(-3), /1st of 2/, "not behind somebody who hasn't been seen yet");
  them.a = 15;
  assert.match(bar(10), /2nd of 2/, "nor ahead of somebody a lap up");
});
