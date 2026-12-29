import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { dayFrom, DAY, momentOf } from "../../lib/ssn-world/festival-calendar";
import { createKeepsakes, KEEPSAKES, keepsakesOf, mended, REWARD, taskOf, TASKS, type TaskId } from "../../lib/ssn-world/games-keepsakes";
import { createShelf, SHELF, shelfGeometry } from "../../lib/ssn-world/games-keepsakes-shelf";
import { createTasks } from "../../lib/ssn-world/games-keepsakes-tasks";
import { purseOf } from "../../lib/ssn-world/purse";
import { createBus, type Player, type Stage } from "../../lib/ssn-world/stage";

const KEY = "ssn-keepsakes";
const box = new Map<string, string>();
const working = {
  getItem: (key: string) => box.get(key) ?? null,
  setItem: (key: string, value: string) => void box.set(key, value),
};
const store = (value: unknown) => Object.defineProperty(globalThis, "localStorage", { value, configurable: true, writable: true });
beforeEach(() => {
  box.clear();
  store(working);
});

const DAY_ONE = dayFrom(2026, 12, 28);
const noon = (day: number) => momentOf(day, 12);
const dayFor = (id: TaskId) => {
  for (let day = DAY_ONE; ; day++) if (taskOf(day).id === id) return day;
};

function fakeStage(now: () => number) {
  const said: string[] = [];
  const bus = createBus();
  bus.on("say", ({ text }) => said.push(text));
  const player = { position: new THREE.Vector3(500, 0, 500), speed: 0, seated: false, riding: null, view: "first", enabled: true } as unknown as Player;
  return { stage: { bus, player, now, time: 0 } as unknown as Stage, player, bus, said };
}

test("keepsakes are given once and still there next time", () => {
  const keep = createKeepsakes(() => noon(DAY_ONE));
  assert.equal(keep.give("lantern"), true);
  assert.equal(keep.give("lantern"), false);
  const again = createKeepsakes(() => noon(DAY_ONE + 5));
  assert.equal(again.has("lantern"), true);
  assert.deepEqual(again.view().have, [{ id: "lantern", name: "singed lantern paper", day: DAY_ONE }]);
  assert.equal(again.view().missing.length, KEEPSAKES.length - 1);
});

test("days add up, and a day missed takes nothing away", () => {
  let now = noon(DAY_ONE);
  const keep = createKeepsakes(() => now);
  assert.equal(keep.view().visits, 1);
  for (const later of [0, 0.4, 1, 1, 9, 40, 41, 42, 43]) {
    now = noon(DAY_ONE) + later * DAY;
    keep.tick();
  }
  assert.equal(keep.view().visits, 7);
  assert.ok(keep.has("pass") && !keep.has("attendance"));
});

test("a clock that has gone wrong costs nothing", () => {
  let now = noon(DAY_ONE + 900);
  const keep = createKeepsakes(() => now);
  keep.give("page");
  now = noon(DAY_ONE);
  keep.tick();
  assert.equal(keep.view().visits, 1);
  now = noon(DAY_ONE + 1);
  keep.tick();
  assert.equal(keep.view().visits, 2);
  for (const odd of [Number.NaN, Number.POSITIVE_INFINITY, 0]) {
    now = odd;
    assert.doesNotThrow(() => keep.tick());
    assert.ok(keep.has("page") && keep.view().visits === 2 && keep.view().task);
  }
});

test("blocked storage, full storage and no storage at all", () => {
  const refuse = () => { throw new Error("denied"); };
  Object.defineProperty(globalThis, "localStorage", { get: refuse, configurable: true });
  const cases = [() => {}, () => store({ getItem: refuse, setItem: refuse }), () => store(undefined), () => store({ getItem: () => null, setItem: refuse })];
  for (const set of cases) {
    set();
    const keep = createKeepsakes(() => noon(DAY_ONE));
    assert.equal(keep.give("kite"), true);
    assert.equal(keep.has("kite"), true);
    assert.equal(keep.view().visits, 1);
  }
});

test("broken or meddled-with storage comes back as something that works", () => {
  const broken = [
    "", "{", "null", "[]", "7", "\"hello\"", "{\"have\":7}", "{\"have\":[1,2]}", "{\"have\":{\"lantern\":\"yes\",\"gold bar\":4}}", "{\"visits\":-4,\"last\":\"x\",\"done\":1e99,\"tasks\":null}",
    "{\"visits\":1e400}", "{\"have\":{\"__proto__\":1,\"toString\":2}}",
  ];
  for (const text of broken) {
    box.set(KEY, text);
    const keep = createKeepsakes(() => noon(DAY_ONE));
    const view = keep.view();
    assert.equal(view.have.length, 0, text);
    assert.ok(Number.isInteger(view.visits) && view.visits >= 0 && Number.isFinite(view.done));
    assert.equal(keep.give("star"), true);
    assert.equal(JSON.parse(box.get(KEY)!).have.star, DAY_ONE);
  }
  assert.deepEqual(mended({ have: { lantern: 20815.7, nope: 1 }, visits: 3.9, last: 20815, done: 2, finished: true, tasks: 4 }),
    { have: { lantern: 20815 }, visits: 3, last: 20815, done: 2, finished: true, tasks: 4 });
});

test("every task comes round, and never twice running", () => {
  const seen = new Map<string, number>();
  for (let day = DAY_ONE; day < dayFrom(2030, 1, 1); day++) {
    const { id } = taskOf(day);
    seen.set(id, (seen.get(id) ?? 0) + 1);
    assert.notEqual(id, taskOf(day + 1).id);
  }
  assert.equal(seen.size, TASKS.length);
  assert.ok(Math.max(...seen.values()) - Math.min(...seen.values()) <= 2);
});

test("a task counts up, finishes once, and is remembered through a reload", () => {
  const day = dayFor("jump");
  const keep = createKeepsakes(() => noon(day));
  assert.equal(keep.progress("walk", 500), false);
  for (let i = 0; i < 6; i++) assert.equal(keep.progress("jump"), false);
  const again = createKeepsakes(() => noon(day));
  assert.equal(again.view().done, 6);
  assert.deepEqual([1, 1, 1, 1, 1].map(() => again.progress("jump")), [false, false, false, true, false]);
  assert.ok(again.view().finished && again.view().tasks === 1);
  const tomorrow = createKeepsakes(() => noon(day + 1));
  assert.ok(!tomorrow.view().finished && tomorrow.view().done === 0 && tomorrow.view().tasks === 1);
});

test("nonsense amounts change nothing", () => {
  const keep = createKeepsakes(() => noon(dayFor("walk")));
  for (const amount of [0, -5, Number.NaN]) assert.equal(keep.progress("walk", amount), false);
  assert.equal(keep.view().done, 0);
});

test("the view is one object until something changes", () => {
  const keep = createKeepsakes(() => noon(DAY_ONE));
  let told = 0;
  const stop = keep.on(() => told++);
  const before = keep.view();
  assert.equal(keep.view(), before);
  keep.give("lamp");
  assert.notEqual(keep.view(), before);
  assert.equal(told, 1);
  stop();
  keep.give("star");
  assert.equal(told, 1);
});

test("the day's task is noticed from what you are doing already", () => {
  const cases: [TaskId, (at: ReturnType<typeof fakeStage>, step: (seconds: number) => void) => void][] = [
    ["walk", ({ player }, step) => { player.speed = 4; step(120); }],
    ["cycle", ({ player }, step) => { player.speed = 6; player.riding = "cycle"; step(60); }],
    ["sit", ({ player }, step) => { player.seated = true; step(35); }],
    ["still", (_, step) => step(65)],
    ["wave", ({ bus }) => bus.emit("emote", { index: 0 })],
    ["dance", ({ bus }) => bus.emit("emote", { index: 1 })],
    ["buy", ({ bus }) => bus.emit("buy", { shop: "vishwas", item: "water" })],
    ["jump", ({ bus }) => { for (let i = 0; i < 10; i++) bus.emit("jump"); }],
    ["tower", ({ player }, step) => { player.position.set(-28, 0, -18); step(1); }],
    ["selfie", ({ player }, step) => { player.view = "selfie"; step(5); }],
  ];
  for (const [id, act] of cases) {
    box.clear();
    const day = dayFor(id);
    const made = fakeStage(() => noon(day));
    const purse = purseOf(made.stage);
    const before = purse.coins;
    const system = createTasks(made.stage);
    act(made, seconds => { for (let t = 0; t < seconds; t += 1 / 20) system.update(1 / 20); });
    assert.equal(keepsakesOf(made.stage).view().finished, true, id);
    assert.equal(purse.coins, before + REWARD, id);
    assert.equal(made.said.length, 1, id);
    system.dispose?.();
    made.bus.emit("jump");
    assert.equal(made.said.length, 1);
  }
});

test("the shelf holds everything within its planks, in one light mesh", () => {
  const all = shelfGeometry(KEEPSAKES.map(({ id }) => id));
  all.computeBoundingBox();
  const { min, max } = all.boundingBox!;
  assert.ok(max.x - min.x <= SHELF.wide + 1e-6 && max.y <= SHELF.tall && min.y >= -1e-6 && min.z >= -1e-6 && max.z <= SHELF.deep, JSON.stringify([min, max]));
  assert.ok(all.attributes.position.count / 3 < 4500, String(all.attributes.position.count / 3));
  const { stage } = fakeStage(() => noon(DAY_ONE));
  const shelf = createShelf(stage, new THREE.MeshLambertMaterial());
  const empty = shelf.mesh.geometry.attributes.position.count;
  keepsakesOf(stage).give("feather");
  const one = shelf.mesh.geometry.attributes.position.count;
  assert.ok(one > empty);
  shelf.dispose();
  keepsakesOf(stage).give("pot");
  assert.equal(shelf.mesh.geometry.attributes.position.count, one);
});
