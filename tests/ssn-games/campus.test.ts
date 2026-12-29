/** The campus side of the games, on the real map but with no graphics card: one page playing alone from start to end. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as THREE from "three";
import { newBot, think } from "../../lib/ssn-world/games-bots";
import { createGames, type Games } from "../../lib/ssn-world/games";
import { FLAG, GAMES, has, isBot, type GameId, type Round } from "../../lib/ssn-world/games-round";
import { beatAt, routineOf } from "../../lib/ssn-world/games-rules";
import { createBus, type Prompt, type Stage } from "../../lib/ssn-world/stage";
import { indoors } from "../../lib/ssn-world/interior-room";

const campus = JSON.parse(readFileSync("public/ssn/campus.json", "utf8"));

function lonely(still = false) {
  let now = 1_800_000_000_000;
  let prompt: Prompt | null = null;
  const said: string[] = [];
  const bus = createBus();
  bus.on("say", ({ text }) => said.push(text));
  const player = {
    position: new THREE.Vector3(0, 0, 0), yaw: 0, pitch: 0, speed: 0, lift: 0, riding: null, view: "first" as const, emote: -1, emoteAt: 0, enabled: true, pace: 1, seated: false,
  };
  const stage = {
    scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), campus, tier: "low", still, time: 0, now: () => now, player, bus, remotes: new Map(), tags: [],
    air: { night: 0, hour: 12 },
    offer(next: Prompt) {
      if (!prompt || next.distance < prompt.distance) prompt = next;
    },
    ground: { blocked: () => false, isSolid: () => false, isWild: () => true, heightAt: () => 0 },
    place([x, z]: [number, number], [lx, lz]: [number, number]) {
      player.position.set(x, 0, z);
      player.yaw = Math.atan2(-(lx - x), -(lz - z));
    },
  } as unknown as Stage;
  const games = createGames(stage, () => null);
  const step = (delta: number) => {
    now += delta * 1000;
    stage.time += delta;
    stage.tags.length = 0;
    prompt = null;
    stage.camera.position.copy(player.position).setY(1.7);
    games.update(delta);
  };
  return { stage, games, step, said, prompt: () => prompt, now: () => now };
}

/** Plays our own part the way a bot would, held back by whatever the game does to our legs. */
function playOut(page: ReturnType<typeof lonely>, seconds: number, each?: (round: Round) => void) {
  const { games, stage } = page;
  const body = newBot(0, 0);
  let danced = 0;
  for (let t = 0; t < seconds; t += 1 / 30) {
    const { round, row } = games.session;
    if (round?.phase === "play" && row) {
      each?.(round);
      const { player } = stage;
      body.x = player.position.x;
      body.z = player.position.z;
      think(body, row, round, games.land, name => (name === row.name ? body : games.session.bots.get(name) ?? null), page.now(), 1 / 30, () => false);
      const reach = player.pace;
      player.position.x += (body.x - player.position.x) * Math.min(1, reach);
      player.position.z += (body.z - player.position.z) * Math.min(1, reach);
      player.speed = reach < 0.1 ? 0 : body.speed;
      player.yaw = body.yaw;
      player.emote = body.emote;
      player.emoteAt = body.emoteAt;
      if (round.game === "dance") {
        const next = routineOf(round.seed).filter(({ beat }) => beat <= beatAt(round, page.now()));
        if (next.length > danced) games.press(next[(danced = next.length) - 1].step);
      }
    }
    page.step(1 / 30);
    if (games.session.card) return true;
  }
  return false;
}
const drawn = ({ scene }: Stage) => {
  let calls = 0;
  let triangles = 0;
  scene.traverse(object => {
    if (!(object instanceof THREE.InstancedMesh) || !object.visible || !object.count) return;
    calls++;
    triangles += ((object.geometry.index ?? object.geometry.attributes.position).count / 3) * object.count;
  });
  return { calls, triangles };
};

for (const game of GAMES) {
  test(`${game}: one person on the real map, from the first press to the card and again`, () => {
    const page = lonely();
    const { games, stage } = page;
    page.step(0.1);
    assert.equal(games.begin(game as GameId), true);
    let calls = 0;
    let triangles = 0;
    const finished = playOut(page, 230, () => {
      const cost = drawn(stage);
      calls = Math.max(calls, cost.calls);
      triangles = Math.max(triangles, cost.triangles);
      assert.ok(games.view(), "the page has something to show");
      assert.ok([...stage.remotes.keys()].some(isBot), "bots are walking about");
    });
    assert.ok(finished, "it ends");
    assert.ok(games.session.card!.rows.length >= 3);
    assert.ok(calls <= 10, `${calls} draws`);
    assert.ok(triangles < 40_000, `${triangles} triangles`);
    assert.equal(stage.player.pace, 1, "legs are given back");
    assert.equal(stage.player.view, "first", "and so is the view");
    console.log(`${game}: ${calls} draws, ${Math.round(triangles)} triangles`);
    assert.equal(games.again(), true);
    page.step(2);
    page.step(0.1);
    assert.notEqual(games.session.round, null);
    games.leave();
    page.step(0.1);
    assert.equal(games.view(), null);
    assert.equal([...stage.remotes.keys()].filter(isBot).length, 0, "the bots go home");
    games.dispose!();
    assert.equal(stage.scene.children.length, 0);
  });
}

test("someone hiding as a bin has no name over their head", () => {
  const page = lonely();
  const { games, stage } = page;
  page.step(0.1);
  games.begin("hide");
  let checked = 0;
  playOut(page, 60, round => {
    for (const row of round.rows) if (isBot(row.name) && has(row, FLAG.prop)) {
      stage.tags.push({ text: games.nameOf(row.name), at: new THREE.Vector3(), kind: "person", reach: 30 });
      games.update(0);
      assert.equal(stage.tags.some(({ text }) => text === games.nameOf(row.name)), false);
      checked++;
    }
  });
  assert.ok(checked > 0);
});

test("a chalk circle starts a game with one press, and going indoors ends it", () => {
  const page = lonely();
  const { games, stage } = page;
  page.step(0.1);
  const at = stage.tags.length;
  assert.equal(at >= 0, true);
  stage.player.position.set(-104.2 + 5, 0, 106.6 + 28);
  page.step(0.1);
  assert.equal(page.prompt()?.text, "play hide and seek");
  page.prompt()!.run();
  page.step(2);
  assert.equal(games.session.round?.game, "hide");
  indoors.room = {} as typeof indoors.room;
  try {
    page.step(0.1);
    assert.equal(games.session.round, null);
    assert.equal(games.begin("lock"), false);
  } finally {
    indoors.room = null;
  }
  games.dispose!();
});

test("arrow keys and wrong buttons: pressing everything at once scores badly", async () => {
  const { Feet } = await import("../../lib/ssn-world/games-feet");
  const round: Round = { game: "dance", id: 4, phase: "play", at: 0, seed: 91, a: 104, b: 0, c: 0, rows: [] };
  const beats = routineOf(round.seed);
  const when = (beat: number) => (beat * 60_000) / 104;
  const good = new Feet();
  const lazy = new Feet();
  for (const { beat, step } of beats) {
    assert.equal(good.press(round, step, when(beat) + 40), 3);
    for (const each of [0, 1, 2]) lazy.press(round, each, when(beat));
  }
  assert.equal(good.score, beats.length * 3);
  assert.ok(lazy.score < good.score * 0.55, `${lazy.score} of ${good.score}`);
});
