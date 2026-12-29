import { test } from "node:test";
import assert from "node:assert/strict";
import { nameOf, NAMES } from "../../lib/ssn-live/protocol";
import {
  BOT, codeOf, FLAG, GAMES, has, MOST, newRow, readClaim, readRound, writeClaim, writeRound, type GameId, type Round,
} from "../../lib/ssn-world/games-round";
import { COURSE, FASTEST, LEGS, playing, routine, RULES, STEPS, timetable } from "../../lib/ssn-world/games-rules";
import { Feet } from "../../lib/ssn-world/games-feet";
import { createGhost } from "../../lib/ssn-world/games-ghost";
import { random } from "../../lib/ssn-world/geo";
import { Campus, LAND, type Page } from "./crowd";

const round = (extra: Partial<Round> = {}): Round =>
  ({ game: "lock", id: 7, phase: "play", at: 1_800_000_000_000, seed: 4242, a: 1, b: 2, c: 345, rows: [newRow(3), newRow(77)], ...extra });

/** Plays until everyone's card is up, and gives back how long the playing took. */
function play(campus: Campus, players: Page[], during?: (seconds: number) => void) {
  let began = 0;
  let ended = 0;
  const done = campus.run(260, () => {
    const now = players.find(page => campus.people.get(page.name) === page)?.session.round;
    if (now?.phase === "play") {
      began ||= campus.now;
      during?.((campus.now - began) / 1000);
    }
    const left = players.filter(page => campus.people.get(page.name) === page && !page.asleep && page.session.round);
    if (left.length && left.every(page => page.session.round?.phase === "end")) {
      ended = campus.now;
      return true;
    }
  });
  assert.ok(done, `never ended: ${players.map(page => `${page.name}:${page.session.round?.phase}`).join(" ")}`);
  return (ended - began) / 1000;
}

test("names are known by their place in the lists", () => {
  for (const index of [0, 1, 19, 20, 399]) assert.equal(codeOf(nameOf(index)), index);
  assert.equal(codeOf("the class rep (bot)"), -1);
});

test("a round survives the trip, fits on the shelf, and leaves the bots behind", () => {
  const rows = Array.from({ length: MOST }, (_, i) => ({ name: i * 40, flags: i, a: i * 9, b: i * 1000 }));
  const sent = round({ rows });
  const bytes = writeRound(sent);
  assert.ok(bytes.length <= 64);
  assert.deepEqual(readRound(bytes, sent.at + 60_000), sent);
  assert.equal(writeRound(round({ rows: [newRow(1), newRow(BOT)] })).length, 20);
});

test("the shared clock may pass a multiple of 2^32 in the middle of a game", () => {
  const edge = 2 ** 32 * 419;
  for (const at of [edge - 500, edge, edge + 500]) assert.equal(readRound(writeRound(round({ at })), edge + 900)?.at, at);
});

test("nonsense on the shelf is ignored", () => {
  const next = random(5);
  const now = 1_800_000_000_000;
  let believed = 0;
  for (let n = 0; n < 40_000; n++) {
    const bytes = Uint8Array.from({ length: Math.floor(next() * 65) }, () => Math.floor(next() * 256));
    if (n % 2) bytes[0] = 0xa7;
    const read = readRound(bytes, now);
    readClaim(bytes);
    if (read) believed++;
  }
  assert.equal(believed, 0);
  assert.equal(readRound(writeRound(round({ rows: [newRow(3), newRow(3)] })), now), null, "the same person twice");
  assert.equal(readRound(writeRound(round({ rows: [newRow(NAMES)] })), now), null, "a name that doesn't exist");
  assert.equal(readRound(writeRound(round()), now + 600_000), null, "left over from ten minutes ago");
  assert.equal(readRound(writeRound(round({ at: now + 60_000 })), now), null, "from the future");
  assert.deepEqual(readClaim(writeClaim({ table: 1, round: 9, ask: "score", value: 77, name: 12 })), { table: 1, round: 9, ask: "score", value: 77, name: 12 });
});

test("nobody can speak for anybody else, or take over a round they are not running", () => {
  const campus = new Campus();
  const [host, friend, pest] = [campus.add(10), campus.add(20), campus.add(30, false)];
  host.session.begin("lock");
  campus.run(1);
  friend.session.join(friend.session.open[0]);
  campus.run(1);
  const now = host.session.round!;
  assert.deepEqual(now.rows.map(row => row.name), [10, 20]);
  campus.write(10, writeClaim({ table: 0, round: now.id, ask: "leave", value: 0, name: 20 }), pest);
  campus.write(8, writeRound({ ...now, phase: "end", at: campus.now }), pest);
  campus.write(8, writeRound({ ...now, id: (now.id + 1) % 256, rows: [newRow(30)], at: campus.now }), pest);
  campus.run(1);
  assert.equal(host.session.round?.phase, "gather");
  assert.equal(friend.session.round?.id, now.id);
  assert.equal(playing(host.session.round!).length, 2);
});

for (const game of GAMES) {
  test(`${game}: alone against the bots, from start to end, and again`, () => {
    for (let time = 0; time < 5; time++) {
      const campus = new Campus();
      campus.next = random(900 + time);
      const page = campus.add(42);
      assert.ok(page.session.begin(game));
      for (const lap of [0, 1]) {
        const seconds = play(campus, [page]);
        assert.ok(seconds <= RULES[game].seconds + 1, `${seconds} s`);
        const card = page.session.card!;
        assert.equal(card.rows.length, 1 + RULES[game].bots);
        assert.ok(card.verdict && card.rows.every(({ note }) => note && !/NaN|undefined|Infinity/.test(note)), JSON.stringify(card));
        assert.equal(card.rows.filter(({ name }) => name === 42).length, 1);
        if (!lap) assert.ok(page.session.again());
      }
      page.session.leave();
      assert.equal(page.session.round, null);
      assert.equal(page.session.bots.size, 0);
    }
  });

  test(`${game}: eight people see the same game and the same card`, () => {
    for (const seed of [1, 2, 3]) {
      const campus = new Campus();
      campus.next = random(seed);
      const pages = Array.from({ length: MOST }, (_, i) => campus.add(11 + i * 37));
      pages[0].session.begin(game);
      campus.run(0.5);
      for (const page of pages.slice(1)) assert.ok(page.session.join(page.session.open[0]), `${page.name} was asked`);
      play(campus, pages);
      campus.run(1.5);
      const [first, ...rest] = pages.map(page => page.session.card);
      assert.equal(first?.rows.length, MOST);
      for (const card of rest) assert.deepEqual(card, first);
      for (const page of pages) assert.deepEqual(page.phases.slice(-3), [`${game} ready`, `${game} play`, `${game} end`]);
      assert.ok(pages.every(page => page.session.bots.size === 0), "no bots among people");
    }
  });

  test(`${game}: people leaving, and the referee vanishing, don't stop it`, () => {
    const campus = new Campus();
    const pages = Array.from({ length: MOST }, (_, i) => campus.add(5 + i * 11));
    pages[0].session.begin(game);
    campus.run(0.5);
    for (const page of pages.slice(1)) page.session.join(page.session.open[0]);
    const gone = new Set<string>();
    const once = (what: string, run: () => void) => {
      if (gone.has(what)) return;
      gone.add(what);
      run();
    };
    play(campus, pages, seconds => {
      if (seconds > 3) once("leaves", () => pages[3].session.leave());
      if (seconds > 5) once("drops", () => campus.drop(pages[5].name));
      if (seconds > 7) once("referee", () => campus.drop(pages[0].name));
      if (seconds > 9) once("sleeps", () => (pages[1].asleep = true));
    });
    campus.run(1.5);
    assert.equal(pages[3].session.round?.rows.some(row => row.name === pages[3].name && !has(row, FLAG.gone)) ?? false, false);
    const cards = [2, 4, 6, 7].map(i => pages[i].session.card);
    assert.ok(cards[0]);
    for (const card of cards) assert.deepEqual(card, cards[0]);
    assert.ok(!cards[0].rows.some(({ name }) => name === pages[3].name));
  });
}

for (const game of GAMES) {
  test(`${game}: someone who turns up late gets in, or is told why not`, () => {
    for (const when of ["ready", "early", "late"] as const) {
      const campus = new Campus();
      const pages = [campus.add(3), campus.add(14), campus.add(25)];
      pages[0].session.begin(game);
      campus.run(0.5);
      for (const page of pages.slice(1)) page.session.join(page.session.open[0]);
      campus.run(0.5);
      pages[0].session.hurry();
      // Opened the page after it all began, so all they have is what is on the shelf.
      let latecomer: Page | null = null;
      let joined = false;
      const turnUp = () => {
        latecomer = campus.add(36);
        const [round] = latecomer.session.open;
        const open = when === "ready" || (when === "early" && game !== "race" && game !== "prix");
        assert.equal(!!round, open, `${game} ${when}`);
        if (round) joined = latecomer.session.join(round);
      };
      if (when === "ready") {
        campus.run(1);
        turnUp();
      }
      play(campus, pages, seconds => {
        if (!latecomer && seconds > (when === "early" ? 6 : 82)) turnUp();
      });
      if (when !== "late") assert.equal(!!latecomer, true, `${game} ended before anyone could be late`);
      campus.run(1.5);
      if (!joined) continue;
      const theirs: Page = latecomer!;
      assert.deepEqual(theirs.heard, []);
      assert.deepEqual(theirs.session.card, pages[0].session.card);
      assert.equal(theirs.session.card?.rows.some(({ name }) => name === 36), true);
    }
  });
}

test("somebody playing alone with bots is left in peace, and doesn't hold up anyone who arrives", () => {
  const campus = new Campus();
  const one = campus.add(1);
  one.session.begin("lock");
  campus.run(8);
  const two = campus.add(2);
  campus.run(2);
  assert.deepEqual(two.session.open, []);
  assert.ok(two.session.begin("dance"));
  play(campus, [one]);
  assert.equal(one.session.card?.rows.length, 1 + RULES.lock.bots);
  assert.equal(two.session.round?.game, "dance");
});

test("when only a catcher and somebody locked are left, the lock starts changing hands", () => {
  const campus = new Campus();
  const pages = [1, 2, 3, 4].map(name => campus.add(name));
  pages[0].session.begin("lock");
  campus.run(0.5);
  for (const page of pages.slice(1)) page.session.join(page.session.open[0]);
  let checked = false;
  play(campus, pages, () => {
    const { round } = pages[0].session;
    if (checked || !round || !round.rows.some(row => has(row, FLAG.done))) return;
    checked = true;
    const stays = [round.rows.find(row => has(row, FLAG.it))!.name, round.rows.find(row => has(row, FLAG.done))!.name];
    for (const page of pages) if (!stays.includes(page.name)) page.session.leave();
    campus.run(3);
    const left = playing(pages.find(page => stays.includes(page.name))!.session.round!);
    assert.equal(left.length, 2);
    assert.equal(left.filter(row => has(row, FLAG.it)).length, 1);
    assert.equal(left.some(row => has(row, FLAG.done)), false);
  });
  assert.ok(checked);
});

test("two people leave each other with a finished game, not a stuck one", () => {
  for (const game of GAMES) {
    const campus = new Campus();
    const [one, two] = [campus.add(1), campus.add(2)];
    one.session.begin(game);
    campus.run(0.5);
    two.session.join(two.session.open[0]);
    campus.run(1);
    one.session.hurry();
    let left = false;
    play(campus, [two], seconds => {
      if (left || seconds < 4) return;
      left = true;
      one.session.leave();
    });
    assert.equal(two.session.card?.rows.length, 1);
    assert.ok(two.session.again());
  }
});

test("starting at the same moment ends with both games, or both people in one", () => {
  const start = (first: GameId, second: GameId) => {
    const campus = new Campus();
    const [one, two] = [campus.add(1), campus.add(2)];
    one.session.begin(first);
    campus.run(0.05);
    two.session.begin(second);
    campus.run(6);
    return [one, two].map(page => page.session.round);
  };
  const [a, b] = start("lock", "lock");
  assert.ok(a && b);
  assert.equal(a.id, b.id);
  assert.equal(a.rows.length, 2);
  const [c, d] = start("lock", "dance");
  assert.equal(c?.game, "lock");
  assert.equal(d?.game, "dance");
});

test("a third game waits for a table, and everyone can go again together", () => {
  const campus = new Campus();
  const pages = [1, 2, 3, 4].map(name => campus.add(name));
  pages[0].session.begin("lock");
  campus.run(1);
  pages[1].session.begin("dance");
  campus.run(1);
  assert.equal(pages[2].session.open.length, 2);
  assert.equal(pages[2].session.begin("race"), false);
  assert.match(pages[2].heard[0], /two games/);
  pages[2].session.join(pages[2].session.open.find(({ game }) => game === "dance")!);
  play(campus, [pages[1], pages[2]]);
  pages[2].session.again();
  campus.run(0.6);
  pages[1].session.again();
  campus.run(1.5);
  assert.equal(pages[1].session.round?.id, pages[2].session.round?.id);
  assert.equal(pages[1].session.round?.rows.length, 2);
});

test("everybody can walk out at once, and nobody is pulled back in", () => {
  for (const [count, leavers] of [[2, 2], [3, 3], [4, 3], [5, 2]]) {
    const campus = new Campus();
    const pages = Array.from({ length: count }, (_, i) => campus.add(i + 1));
    pages[0].session.begin("lock");
    campus.run(0.6);
    for (const page of pages.slice(1)) page.session.join(page.session.open[0]);
    campus.run(24);
    assert.equal(pages[0].session.round?.phase, "play");
    for (const page of pages.slice(0, leavers)) page.session.leave();
    let pulled = false;
    campus.run(9, () => void (pulled ||= pages.slice(0, leavers).some(page => page.session.round)));
    assert.equal(pulled, false, `${leavers} of ${count} left`);
    const stayed = pages.slice(leavers);
    if (!stayed.length) assert.equal(pages[0].session.open.length, 0, "the table is free again");
    for (const page of stayed) assert.deepEqual(page.session.round?.rows.filter(row => !has(row, FLAG.gone)).map(row => row.name).sort(), stayed.map(({ name }) => name));
    pages[0].session.begin("dance");
    campus.run(1);
    assert.equal(pages[0].session.round?.game, "dance");
  }
});

test("changing your name in the middle of a game keeps your place, whoever you are", () => {
  for (const who of [0, 1, 3]) for (const game of ["dance", "lock"] as const) {
    const campus = new Campus();
    const pages = [1, 2, 3, 4].map(name => campus.add(name));
    pages[0].session.begin(game);
    campus.run(0.6);
    for (const page of pages.slice(1)) page.session.join(page.session.open[0]);
    campus.run(26);
    const { id } = pages[who].session.round!;
    const seat = pages[who].session.round!.rows.findIndex(row => row.name === pages[who].name);
    const before = pages[who].session.row!.b;
    campus.rename(who + 1, 77);
    let lost = false;
    campus.run(8, () => void (lost ||= pages.some(page => page.session.round?.id !== id || page.session.round.phase !== "play")));
    assert.equal(lost, false, `${game}: nobody drops out when number ${who + 1} is renamed`);
    for (const page of pages) {
      const { rows } = page.session.round!;
      assert.equal(rows.length, 4);
      assert.equal(rows[seat].name, 77);
      assert.ok(rows.every(row => !has(row, FLAG.gone)));
      assert.ok(rows[seat].b >= before, "the score came along");
    }
    assert.equal(pages.filter(page => page.session.refereeing).length, 1);
    assert.ok(pages[0].session.refereeing, "the same person keeps the score");
    // And again straight away, as people do when they can't decide.
    campus.rename(77, 78);
    campus.run(0.05);
    campus.rename(78, 79);
    campus.run(6);
    assert.ok(pages.every(page => page.session.round?.rows[seat].name === 79 || page.session.round === null), "twice in a row");
  }
});

test("a round no game could have written is not believed", () => {
  const campus = new Campus();
  const [one, pest] = [campus.add(10), campus.add(30)];
  for (const bad of [{ game: "panic", a: LEGS }, { game: "panic", a: 255 }, { game: "monkey", b: 200 }] as const) {
    campus.write(8, writeRound(round({ ...bad, phase: "gather", at: campus.now, rows: [newRow(30)] })), pest);
    campus.run(0.4);
    assert.equal(one.session.open.length, 0, JSON.stringify(bad));
  }
  campus.write(8, writeRound(round({ game: "panic", a: LEGS - 1, b: 0, phase: "gather", at: campus.now, rows: [newRow(30)] })), pest);
  campus.run(0.4);
  assert.equal(one.session.open.length, 1, "the last class is a class");
});

test("writing somebody's name in a round does not put them in it", () => {
  for (const phase of ["gather", "ready", "play", "end"] as const) {
    const campus = new Campus();
    const [one, pest] = [campus.add(10), campus.add(30)];
    campus.write(8, writeRound(round({ phase, at: campus.now, rows: [newRow(30), newRow(10)] })), pest);
    campus.run(0.4);
    assert.equal(one.session.round, null, phase);
    assert.equal(one.session.card, null, phase);
    assert.equal(one.phases.length, 0, phase);
    if (phase !== "gather") continue;
    // Being on the list already is no reason not to say yes.
    assert.ok(one.session.join(one.session.open[0]));
    assert.ok(one.session.row);
  }
});

test("nobody can put themselves in charge of a round, from inside it or out", () => {
  const campus = new Campus();
  const [host, friend, pest] = [campus.add(10), campus.add(20), campus.add(30)];
  host.session.begin("lock");
  campus.run(1);
  friend.session.join(friend.session.open[0]);
  campus.run(12);
  host.session.hurry();
  campus.run(8);
  const now = host.session.round!;
  assert.equal(now.phase, "play");
  for (const from of [pest, friend]) {
    const rows = [newRow(from.name), { ...newRow(10), flags: FLAG.gone }, ...(from === friend ? [] : [newRow(20)])];
    campus.write(8, writeRound({ ...now, phase: "end", at: campus.now, rows: from === friend ? [{ ...newRow(10) }, newRow(20)] : rows }), from);
    campus.run(0.5);
    assert.equal(host.session.round?.phase, "play", `${from.name}`);
    assert.equal(host.session.refereeing, true, `${from.name}`);
  }
});

test("a new dance starts from nothing, even when its number has come round again", () => {
  const feet = new Feet();
  const first = round({ game: "dance", a: 104, seed: 1 });
  const [{ beat, step }] = routine(1);
  assert.equal(feet.press(first, step, first.at + (beat * 60_000) / 104), 3);
  feet.follow({ ...first, seed: 2 });
  assert.equal(feet.score, 0);
  assert.equal(feet.marked(beat), null);
});

test("a best time nobody could have ridden is not kept", () => {
  const ghost = createGhost();
  for (let t = 0; t < 80; t += 0.25) ghost.record(t, [t, 0]);
  for (const time of [0.01, 21, 399, NaN]) assert.equal(ghost.keep(time), false, `${time}`);
  assert.equal(ghost.keep(80.2), true);
  assert.ok(ghost.at(10));
});

test("the shelf is not written to more often than it allows", () => {
  const campus = new Campus();
  const pages = Array.from({ length: MOST }, (_, i) => campus.add(i));
  pages[0].session.begin("dance");
  campus.run(0.5);
  for (const page of pages.slice(1)) page.session.join(page.session.open[0]);
  campus.run(20);
  campus.writes = 0;
  campus.run(30);
  assert.ok(campus.writes / 30 < 16, `${campus.writes / 30} a second between eight people`);
});

test("routines and time tables make sense whatever the seed", () => {
  for (let seed = 0; seed < 400; seed++) {
    const beats = routine(seed);
    assert.ok(beats.every(({ step, beat }, i) => step >= 0 && step < STEPS.length && (!i || beat > beats[i - 1].beat)));
    const order = timetable(seed, LAND);
    assert.equal(order.length, LEGS);
    assert.ok(order.every((room, i) => LAND.rooms[room] && room !== order[i - 1]));
  }
  const length = COURSE.length;
  assert.ok(length > 6 && FASTEST > 4500 && FASTEST < 9000, `${FASTEST}`);
});
