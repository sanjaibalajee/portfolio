/** Phones go into pockets and lines go down, and the scooter race has to wait for the same people all the same. */
import assert from "node:assert/strict";
import test from "node:test";
import { playing } from "../../lib/ssn-world/games-rules";
import { random } from "../../lib/ssn-world/geo";
import { Campus } from "./crowd";
import { party } from "./lines";

type Page = ReturnType<typeof party>["pages"][number];
const phase = ({ session }: Page) => session.round?.phase;
const inIt = ({ session }: Page) => (session.round ? playing(session.round).map(({ name }) => name).sort() : []);
const starters = (pages: Page[]) => pages.filter(({ session }) => session.mayStart).length;

/** A race that waits, with these in it, and somebody who only looks on. */
function lobby(names: number[], forgetful = false) {
  const it = party([...names, 30], forgetful);
  const pages = it.pages.slice(0, -1);
  assert.ok(pages[0].start(() => pages[0].session.begin("prix")));
  it.run(1);
  for (const page of pages.slice(1)) {
    assert.ok(page.start(() => page.session.join(page.session.open[0])));
    it.run(0.5);
  }
  for (const page of pages) assert.deepEqual(inIt(page), names);
  return { ...it, pages, sent: () => it.writes };
}

test("the starter's line goes down for any time at all, and it is still the same race", () => {
  for (const forgetful of [false, true]) for (const names of [[4], [4, 5], [4, 5, 6]]) for (const away of [1, 4, 9, 19, 25, 60, 300]) {
    const { pages, run } = lobby(names, forgetful);
    pages[0].cut(false);
    pages[0].sleep(true);
    run(away);
    // Awake again a moment before the line is.
    pages[0].sleep(false);
    run(1.5);
    pages[0].cut(true);
    run(12);
    const what = `${names} ${away} s ${forgetful}`;
    for (const page of pages) assert.deepEqual([phase(page), inIt(page)], ["gather", names], what);
    assert.equal(starters(pages), 1, what);
    pages.find(({ session }) => session.mayStart)!.session.hurry();
    run(6);
    if (names.length > 1) for (const page of pages) assert.deepEqual([phase(page), inIt(page)], ["play", names], what);
  }
});

test("a race that started while the starter's line was down doesn't go back to waiting", () => {
  for (const names of [[4, 5], [4, 5, 6]]) for (const [before, after] of [[2, 2], [2, 0.3], [4, 0.1], [9, 2], [9, 0.2], [25, 1]]) {
    const { pages, run } = lobby(names, true);
    const [host, second] = pages;
    host.cut(false);
    run(before);
    second.session.hurry();
    let back = false;
    const steady = () => {
      if (phase(second) === "gather") back = true;
    };
    run(after, steady);
    host.cut(true);
    run(12, steady);
    const what = `${names}, ${before} s and ${after} s`;
    assert.equal(back, false, what);
    assert.equal(phase(second), "play", what);
    // Either in the very same race, or told why not. Never waiting for one that has gone.
    if (host.session.round) assert.deepEqual([phase(host), inIt(host)], ["play", inIt(second)], what);
    else assert.deepEqual(host.said, ["they started without you. there will be another"], what);
    assert.equal(pages.filter(({ session }) => session.refereeing).length, 1, what);
  }
});

test("if whoever took over has gone too, it is the first one's race again", () => {
  const it = lobby([4, 5]);
  const [host, second] = it.pages;
  host.sleep(true);
  it.run(10);
  second.cut(false);
  second.sleep(true);
  it.run(0.5);
  host.sleep(false);
  it.run(10);
  assert.deepEqual([phase(host), inIt(host), host.session.mayStart], ["gather", [4], true]);
  const before = it.sent();
  it.run(20);
  assert.ok(it.sent() - before < 40, `${it.sent() - before} writes`);
});

test("leaving is leaving, even for somebody who was passed over or was still on the way in", () => {
  const { pages, run } = lobby([4, 5]);
  const [host, second] = pages;
  host.sleep(true);
  run(10);
  assert.deepEqual(inIt(second), [5]);
  host.session.leave();
  host.sleep(false);
  run(10);
  assert.deepEqual([host.session.round, inIt(second)], [null, [5]]);

  const campus = new Campus();
  const [one, two] = [campus.add(4), campus.add(5)];
  one.session.begin("prix");
  campus.run(1);
  two.session.join(two.session.open[0]);
  two.session.leave();
  campus.run(10);
  assert.equal(two.session.round, null);
  assert.deepEqual(playing(one.session.round!).map(({ name }) => name), [4]);
});

test("two races that happen to have the same number still become one", () => {
  for (let time = 0; time < 10; time++) {
    const campus = new Campus();
    const pages = [campus.add(4), campus.add(5)];
    // The number first, and then what tells them apart.
    const throws = [0.5, 0.1 + time / 100, 0.5, 0.9];
    for (const page of pages) Object.assign(page.session, { random: () => throws.shift() ?? 0.3 });
    for (const page of pages) page.session.begin("prix");
    assert.equal(pages[0].session.round!.id, pages[1].session.round!.id);
    assert.notEqual(pages[0].session.round!.seed, pages[1].session.round!.seed);
    campus.run(12);
    for (const page of pages) assert.deepEqual(playing(page.session.round!).map(({ name }) => name).sort(), [4, 5]);
  }
});

test("the ten minutes of patience don't start again when somebody else takes over", () => {
  const campus = new Campus();
  const pages = [4, 5, 6].map((name) => campus.add(name));
  pages[0].session.begin("prix");
  campus.run(1);
  for (const page of pages.slice(1)) page.session.join(page.session.open[0]);
  campus.run(580);
  pages[0].session.leave();
  campus.run(10);
  assert.equal(pages[1].session.round?.phase, "gather");
  campus.run(20);
  assert.equal(pages[1].session.round?.phase, "play");
});

test("whatever happens to three friends, those who are left agree about who is in it", () => {
  for (let seed = 0; seed < 150; seed++) {
    const next = random(seed);
    const { pages, run } = party([4, 5, 6, 30], next() < 0.7);
    const down = [false, false, false];
    const asleep = [false, false, false];
    pages[0].start(() => pages[0].session.begin("prix"));
    run(next() * 2);
    for (let turn = 0; turn < 14; turn++) {
      const i = Math.floor(next() * 3);
      const page = pages[i];
      const { session } = page;
      const what = next();
      if (what < 0.3) page.cut(!(down[i] = !down[i]));
      else if (what < 0.5) page.sleep((asleep[i] = !asleep[i]));
      else if (asleep[i]) continue;
      else if (what < 0.58) session.leave();
      else if (what < 0.9) {
        const open = down[i] || session.round ? undefined : session.open.find(({ game }) => game === "prix");
        if (open) page.start(() => session.join(open));
      } else if (what < 0.94) session.hurry();
      run(next() * (next() < 0.5 ? 3 : 14));
    }
    down.forEach((cut, i) => {
      if (cut) pages[i].cut(true);
      pages[i].sleep(false);
    });
    run(25);
    const rounds = new Map<string, Page[]>();
    for (const page of pages) {
      const { round } = page.session;
      if (round && round.phase !== "end") rounds.set(`${round.id} ${round.seed}`, [...(rounds.get(`${round.id} ${round.seed}`) ?? []), page]);
    }
    for (const together of rounds.values()) {
      const names = together.map(({ session }) => session.me).sort();
      for (const page of together) assert.deepEqual([phase(page), inIt(page).filter((name) => name < 60_000)], [phase(together[0]), names], `${seed}`);
      assert.equal(together.filter(({ session }) => session.refereeing).length, 1, `${seed}`);
    }
  }
});
