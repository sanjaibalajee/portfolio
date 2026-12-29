/** A connection that drops for a moment in the middle of a game. */
import assert from "node:assert/strict";
import test from "node:test";
import { FLAG } from "../../lib/ssn-world/games-round";
import { party } from "./lines";

const pair = () => party([4, 9]);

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
