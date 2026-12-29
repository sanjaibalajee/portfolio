/** The scooter race waits for the friends you want in it: whoever started it says when. */
import "../ssn-traffic/fake-page";
import assert from "node:assert/strict";
import test from "node:test";
import { FLAG, has, MOST, newRow, type Round } from "../../lib/ssn-world/games-round";
import { onHold, playing, RULES } from "../../lib/ssn-world/games-rules";
import { sayWhat } from "../../lib/ssn-world/games-words";
import { Campus, LAND, type Page } from "./crowd";

const phase = (page: Page) => page.session.round?.phase;
const inIt = (page: Page) => (page.session.round ? playing(page.session.round).map(({ name }) => name) : []);
const joins = (page: Page) => page.session.join(page.session.open.find(({ game }) => game === "prix")!);

test("it waits for friends for as long as they take, and goes when the starter says so", () => {
  const campus = new Campus();
  const [host, one] = [campus.add(4), campus.add(5)];
  host.session.begin("prix");
  campus.run(90);
  assert.equal(phase(host), "gather");
  assert.ok(joins(one), "still open after a minute and a half");
  campus.run(120);
  assert.deepEqual([phase(host), phase(one)], ["gather", "gather"], "everybody on the campus is in, and it still waits");
  const late = campus.add(6);
  campus.run(1);
  assert.ok(joins(late), "somebody who has only just opened the link can see it");
  campus.run(2);
  one.session.hurry();
  campus.run(1);
  assert.equal(phase(host), "gather", "nobody else can start it");
  host.session.hurry();
  campus.run(6);
  for (const page of [host, one, late]) {
    assert.equal(phase(page), "play");
    assert.deepEqual(inIt(page), [4, 5, 6]);
  }
});

test("with friends still to come, being the only one here is no reason to start", () => {
  const campus = new Campus();
  const host = campus.add(4);
  campus.add(9);
  host.session.begin("prix");
  campus.run(700);
  assert.equal(phase(host), "gather");
  host.session.hurry();
  campus.run(5);
  assert.equal(host.session.round?.rows.length, 1 + RULES.prix.bots, "or with the bots, if that is what they want");
});

test("the other games still go by the clock", () => {
  const campus = new Campus();
  const [host] = [campus.add(4), campus.add(5)];
  host.session.begin("lock");
  campus.run(12);
  assert.notEqual(phase(host), "gather");
});

test("off to send somebody the link, and back in time for the race", () => {
  for (const friends of [[], [5], [5, 6]]) for (const away of [4, 9, 30, 90]) {
    const campus = new Campus();
    const host = campus.add(4);
    campus.add(30);
    const others = friends.map((name) => campus.add(name));
    host.session.begin("prix");
    campus.run(1);
    for (const page of others) joins(page);
    campus.run(2);
    host.asleep = true;
    campus.run(away);
    host.asleep = false;
    campus.run(8);
    const what = `${friends.length} friends, ${away} s`;
    for (const page of [host, ...others]) {
      assert.equal(phase(page), "gather", what);
      assert.deepEqual(inIt(page).sort(), [4, ...friends], what);
    }
    const [starter] = [host, ...others].filter((page) => page.session.refereeing);
    assert.equal([host, ...others].filter((page) => page.session.refereeing).length, 1, what);
    starter.session.hurry();
    campus.run(6);
    for (const page of [host, ...others]) assert.equal(phase(page), "play", what);
  }
});

test("if the starter goes home, the next one in says when", () => {
  for (const goes of ["leaves", "vanishes"]) {
    const campus = new Campus();
    const [host, one, two] = [4, 5, 6].map((name) => campus.add(name));
    host.session.begin("prix");
    campus.run(1);
    for (const page of [one, two]) joins(page);
    campus.run(1);
    if (goes === "leaves") host.session.leave();
    else campus.drop(4);
    campus.run(20);
    assert.deepEqual([phase(one), phase(two)], ["gather", "gather"], goes);
    if (goes === "leaves") assert.equal(host.session.round, null, "and leaving is leaving");
    one.session.hurry();
    campus.run(6);
    assert.deepEqual([phase(one), phase(two), inIt(two)], ["play", "play", [5, 6]], goes);
  }
});

test("coming and going while it waits doesn't use up the places", () => {
  const campus = new Campus();
  const host = campus.add(4);
  const fickle = campus.add(5);
  host.session.begin("prix");
  campus.run(1);
  for (let name = 40; name < 40 + MOST + 3; name++) {
    const passing = campus.add(name);
    campus.run(0.5);
    assert.ok(joins(passing), `${name}`);
    campus.run(1);
    passing.session.leave();
    campus.run(2);
    campus.drop(name);
  }
  assert.ok(joins(fickle));
  campus.run(1);
  assert.equal(phase(host), "gather");
  assert.deepEqual(inIt(host), [4, 5]);
  // Eight is everybody there is room for.
  for (let name = 60; name < 66; name++) {
    joins(campus.add(name));
    campus.run(1);
  }
  campus.run(1);
  assert.equal(phase(host), "ready");
  assert.equal(inIt(host).length, MOST);
});

test("two who start one at the same moment end up in the same one", () => {
  for (let time = 0; time < 40; time++) {
    const campus = new Campus();
    const pages = [4, 5].map((name) => campus.add(name));
    pages[time % 2].session.begin("prix");
    campus.run((time % 5) * 0.05);
    pages[1 - (time % 2)].session.begin("prix");
    campus.run(12);
    for (const page of pages) assert.deepEqual(inIt(page).sort(), [4, 5], `${time}`);
  }
});

test("a starter who has wandered off doesn't keep everybody waiting for ever", () => {
  const campus = new Campus();
  const [host, one] = [campus.add(4), campus.add(5)];
  host.session.begin("prix");
  campus.run(1);
  joins(one);
  campus.run(590);
  assert.equal(phase(host), "gather");
  campus.run(20);
  assert.equal(phase(host), "play");
});

test("the bar says who everybody is waiting for", () => {
  const rows = [newRow(4), newRow(5)];
  const round: Round = { game: "prix", id: 1, phase: "gather", at: 0, seed: 1, a: 0, b: 0, c: 0, rows };
  const bar = (row = rows[0]) => sayWhat({ round, row, land: LAND, together: true, nameOf: (name) => `n${name}`, placeOf: () => null, feet: { score: 0, streak: 0 } }).line;
  assert.equal(onHold(round), true);
  assert.deepEqual([bar(), bar(rows[1])], ["2 of 8 in. start when everyone is here", "2 of 8 in. n4 says when"]);
  rows.pop();
  assert.equal(bar(), "waiting for people. start when you like");
  assert.equal(has(rows[0], FLAG.gone), false);
});
