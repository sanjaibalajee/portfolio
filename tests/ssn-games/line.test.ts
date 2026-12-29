/** A connection that drops for a moment in the middle of a game. */
import assert from "node:assert/strict";
import test from "node:test";
import { unpackAvatar } from "../../lib/ssn-live/avatar";
import type { Person, Social } from "../../lib/ssn-live/social";
import { createLink } from "../../lib/ssn-world/games-link";
import { newBot } from "../../lib/ssn-world/games-bots";
import { FLAG } from "../../lib/ssn-world/games-round";
import { Session } from "../../lib/ssn-world/games-session";
import { LAND } from "./crowd";

/** Two pages with one shelf between them, whose lines can be cut. */
function pair() {
  let now = 1_800_000_000_000;
  const shelf = new Map<number, Uint8Array>();
  const seats = [4, 9].map(name => ({ name, on: true, changed: [] as (() => void)[], heard: [] as ((key: number, bytes: Uint8Array, from: number) => void)[] }));
  type Seat = (typeof seats)[number];
  const person = (seat: Seat, me: boolean): Person => ({ id: seat.name + 1, ref: seat.name + 1, name: "", avatar: unpackAvatar(0), at: { x: 1, z: 1 }, where: "campus", me, closed: false });
  const tellAll = () => seats.forEach(seat => seat.changed.forEach(changed => changed()));
  const pages = seats.map(seat => {
    const social = {
      get together() { return seat.on; },
      now: () => now,
      people: () => seats.filter(each => each === seat || (seat.on && each.on)).map(each => person(each, each === seat)),
      onPeople: (listener: () => void) => (seat.changed.push(listener), () => {}),
      onNudge: () => () => {},
      onShelf: (listener: (typeof seat.heard)[number]) => (seat.heard.push(listener), () => {}),
      shelf: (key: number) => shelf.get(key) ?? null,
      setShelf(key: number, bytes: Uint8Array) {
        if (!seat.on) return "sent";
        shelf.set(key, bytes);
        for (const other of seats) if (other !== seat && other.on) other.heard.forEach(listener => listener(key, bytes, seat.name + 1));
        return "sent";
      },
    } as unknown as Social;
    const connection = createLink(() => social, () => now);
    const session = new Session(connection.link, LAND, () => false);
    connection.refresh(false);
    const cut = (on: boolean) => {
      seat.on = on;
      tellAll();
    };
    return { connection, session, cut, start(run: () => boolean) {
      connection.refresh(false, true);
      const started = run();
      connection.refresh(started);
      return started;
    } };
  });
  const body = newBot(5, 5);
  const run = (seconds: number, each = () => {}) => {
    for (let t = 0; t < seconds; t += 0.05) {
      now += 50;
      for (const { connection, session } of pages) {
        connection.refresh(!!session.round && session.round.phase !== "end");
        session.step(0.05, () => body);
      }
      each();
    }
  };
  return { pages, run };
}

for (const who of [0, 1]) {
  test(`${who ? "a player" : "the one keeping score"} loses the line for two seconds and the game stays`, () => {
    const { pages, run } = pair();
    assert.ok(pages[0].start(() => pages[0].session.begin("lock")));
    run(0.5);
    assert.ok(pages[1].start(() => pages[1].session.join(pages[1].session.open[0])));
    run(12);
    const id = pages[0].session.round?.id;
    assert.ok(pages.every(({ session }) => session.round?.phase === "play" && session.round.id === id));
    const me = pages[who].session.me;
    pages[who].cut(false);
    run(2, () => {
      assert.equal(pages[who].session.round?.id, id, "never out of it");
      assert.equal(pages[who].session.me, me);
    });
    pages[who].cut(true);
    run(5);
    for (const { session } of pages) {
      assert.equal(session.round?.id, id);
      assert.equal(session.round?.phase, "play");
      assert.equal(session.round?.rows.filter(row => row.flags & FLAG.gone).length, 0);
    }
    assert.equal(pages.filter(({ session }) => session.refereeing).length, 1, "and one of them keeps the score");
  });
}

test("a game begun without a connection stays a lone one when it arrives", () => {
  const { pages: [page], run } = pair();
  page.cut(false);
  run(25);
  assert.ok(page.start(() => page.session.begin("lock")));
  run(4);
  const id = page.session.round?.id;
  assert.ok(page.session.bots.size > 0);
  page.cut(true);
  run(3);
  assert.equal(page.session.round?.id, id);
  assert.equal(page.connection.link.together, false);
});
