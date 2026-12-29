import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { indoors, interiorOf, type Indoor, type Interior } from "../../lib/ssn-world/interior";
import { simpleRoom } from "../../lib/ssn-world/interior-room";
import { guard } from "../../lib/ssn-world/guard";
import { createSpread } from "../../lib/ssn-world/interior-library-seats";
import type { Player, Stage } from "../../lib/ssn-world/stage";

const FRAME = 1 / 30;
const globals = globalThis as { document?: unknown };
const real = { document: globals.document, now: performance.now };
const veil = { style: { cssText: "", opacity: "0" }, textContent: "", setAttribute() {}, remove() {} };
before(() => {
  globals.document = { createElement: () => veil };
});
after(() => {
  globals.document = real.document;
  performance.now = real.now;
});

/** A campus with nothing on it but a lamp, and a graphics card that answers when it is told to. */
function campus() {
  const scene = new THREE.Scene();
  const hall = new THREE.Mesh();
  scene.add(hall, new THREE.PointLight());
  const answers: (() => void)[] = [];
  const asked: { object: THREE.Object3D; lamps: string[] }[] = [];
  const offered: string[] = [];
  const player = { position: new THREE.Vector3(0, 0, -60), yaw: 0, speed: 0, lift: 0, riding: null, view: "first", enabled: true, seated: false };
  const renderer = {
    domElement: { parentElement: null }, toneMappingExposure: 1, initTexture() {},
    compileAsync(object: THREE.Object3D, _camera: THREE.Camera, target: THREE.Scene) {
      asked.push({ object, lamps: target.children.map(child => child.type) });
      return new Promise<void>(done => answers.push(done));
    },
  };
  const stage = {
    scene, renderer, tier: "low", still: false, time: 0, camera: new THREE.PerspectiveCamera(), player: player as unknown as Player,
    air: { night: 0, cloud: 0, rain: 0, flash: 0 },
    offer: ({ text }: { text: string }) => offered.push(text),
    place: ([x, z]: [number, number]) => player.position.set(x, 0, z),
  } as unknown as Stage;
  return { scene, hall, stage, player, answers, asked, offered };
}

const counts = { built: 0, dropped: 0 };
const place = (): Indoor => ({
  id: "some-room", room: simpleRoom([{ x0: -4, x1: 4, z0: 1, z1: 9 }], 3),
  door: { at: [0, 0], text: "go in" }, exit: { at: [0, 1.5], text: "go out" },
  arrive: { at: [0, 2], look: [0, 9] }, depart: { at: [0, -1], look: [0, -9] },
  *build(group) {
    counts.built++;
    for (let i = 0; i < 4; i++) {
      group.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial()));
      yield;
    }
    group.add(new THREE.PointLight());
    return { dispose: () => void counts.dropped++ };
  },
});

let at: ReturnType<typeof campus>;
let host: Interior;
beforeEach(() => {
  counts.built = counts.dropped = 0;
  Object.assign(veil.style, { opacity: "0" });
  at = campus();
  // The clock on the wall keeps step with the world's, as it does in play.
  performance.now = () => at.stage.time * 1000;
  host = interiorOf(at.stage);
  host.add(place());
});
const run = async (seconds: number, answer = true) => {
  for (let t = 0; t < seconds; t += FRAME) {
    at.stage.time += FRAME;
    at.offered.length = 0;
    host.update(FRAME);
    if (answer) at.answers.splice(0).forEach(done => done());
    await Promise.resolve();
  }
};
const dark = () => veil.style.opacity === "1";
const clear = () => Number(veil.style.opacity) === 0;

test("a room is got ready as you walk up, in its own light, and nothing of it is seen outside", async () => {
  await run(0.5);
  assert.equal(counts.built, 0, "too far away to matter");
  at.player.position.z = -20;
  await run(1);
  assert.equal(counts.built, 1);
  assert.equal(at.asked.length, 4);
  assert.deepEqual(at.asked[0].lamps, ["HemisphereLight", "AmbientLight", "PointLight"], "the room's own lamp is counted");
  assert.equal(at.scene.children.length, 2);
  host.enter("some-room");
  await run(0.5);
  assert.equal(host.inside, "some-room");
  assert.ok(clear(), "no waiting once it is ready");
  assert.equal(at.asked.length, 4, "nothing is asked for twice");
});

test("the campus is not drawn in the dark, and the room is once the dark lifts", async () => {
  host.enter("some-room");
  await run(1, false);
  assert.ok(dark(), "kept dark while the shaders are made");
  assert.equal(at.scene.visible, false);
  assert.equal(host.busy, true);
  assert.equal(veil.textContent, "some room");
  await run(0.5);
  assert.ok(clear());
  assert.equal(at.scene.visible, true);
  assert.equal(at.hall.visible, false);
  host.leave();
  await run(1);
  assert.equal(host.inside, null);
  assert.equal(indoors.room, null);
  assert.equal(at.hall.visible, true);
  assert.ok(clear());
});

test("shaders that never come do not keep you in the dark", async () => {
  host.enter("some-room", true);
  assert.equal(host.inside, "some-room", "being taken there is at once");
  await run(6, false);
  assert.ok(clear());
  assert.equal(at.scene.visible, true);
});

test("a tool that runs time on faster than the clock still gets its picture", async () => {
  performance.now = real.now;
  host.enter("some-room", true);
  await run(1, false);
  assert.ok(clear());
  assert.equal(at.scene.visible, true);
});

test("a room that will not build lets you go again", async () => {
  const quiet = console.error;
  console.error = () => {};
  host.add({ ...place(), id: "bad-room", *build(group) {
    group.add(new THREE.Mesh());
    yield;
    throw new Error("no key");
  } });
  host.enter("bad-room");
  await run(2);
  console.error = quiet;
  assert.equal(host.inside, null);
  assert.equal(indoors.hidden, false);
  assert.equal(host.busy, false);
  assert.ok(clear());
  assert.equal(at.scene.visible, true);
  assert.equal(at.hall.visible, true);
  host.enter("some-room");
  await run(2);
  assert.equal(host.inside, "some-room", "the others still work");
});

test("leaving before the room is ready, and closing the world, put everything back", async () => {
  host.enter("some-room", true);
  await run(0.1, false);
  host.leave(true);
  assert.equal(at.scene.visible, true);
  assert.equal(at.hall.visible, true);
  await run(0.5, false);
  assert.ok(clear());
  host.dispose!();
  assert.equal(counts.dropped, 1);
});

test("a phone lets go of a room it has walked away from, not of one it is walking up to", async () => {
  at.player.position.z = -20;
  await run(50);
  assert.equal(counts.dropped, 0);
  at.player.position.z = -200;
  await run(50);
  assert.equal(counts.dropped, 1);
  assert.equal(counts.built, 1);
});

test("chairs behind you are left out and those across the room are plainer", () => {
  const spots = [[0, -3], [0, -20], [0, 20], [1, 1]];
  const made = createSpread({ full: new THREE.BoxGeometry(), plain: new THREE.PlaneGeometry(), at: spots.map(([x, z]) => new THREE.Matrix4().setPosition(x, 0, z)) }, new THREE.MeshBasicMaterial());
  const camera = new THREE.PerspectiveCamera(60, 2);
  camera.lookAt(0, 0, -1);
  camera.updateMatrixWorld();
  made.update(camera);
  const [full, plain] = made.meshes;
  assert.equal(full.count, 2, "the near one ahead, and the one at your elbow");
  assert.equal(plain.count, 1);
  camera.lookAt(0, 0, 1);
  camera.updateMatrixWorld();
  made.update(camera);
  assert.deepEqual([full.count, plain.count], [1, 1]);
});

test("a world closed while a room is being built leaves nothing hidden for the next one", async () => {
  host.add({ ...place(), id: "slow-room", *build() {
    for (;;) yield at.stage.time;
  } });
  // The clock runs on as the room is built, or one go would never end.
  let clock = 0;
  performance.now = () => (clock += 5);
  host.enter("slow-room");
  await run(0.5);
  assert.equal(indoors.hidden, true);
  assert.equal(host.inside, null);
  host.dispose!();
  assert.equal(indoors.hidden, false);
  assert.equal(at.scene.visible, true);
});

/** Stands a player in a seat of a room whose fittings can be made to throw. */
async function seated(fault: { update?: boolean; left?: boolean }, id = "faulty-room") {
  const seen: (string | null)[] = [];
  const { place: put } = at.stage;
  at.stage.place = (spot, look) => {
    seen.push(indoors.id);
    put(spot, look);
  };
  host.add({ ...place(), id, seats: [{ x: 3, z: 8, yaw: Math.PI }], *build() {
    yield;
    return {
      update() {
        if (fault.update) throw new Error("a fuse has gone");
      },
      left() {
        if (fault.left) throw new Error("the door has stuck");
      },
    };
  } });
  host.enter(id, true, { at: [3, 8], look: [3, 9], seat: 0 });
  await run(0.5);
  assert.equal(host.inside, id);
  assert.equal(host.seat, 0);
  assert.equal(at.player.seated, true);
  return seen;
}
const spot = () => [at.player.position.x, at.player.position.z];

test("a fault in the room puts whoever is in it at the door before anybody is told they are out", async () => {
  const quiet = console.error;
  console.error = () => {};
  const fault = { update: false, left: true };
  const seen = await seated(fault, "faulty-one");
  const part = guard("faulty interior", () => host);
  fault.update = true;
  part.update(FRAME);
  console.error = quiet;
  assert.deepEqual(spot(), [0, -1]);
  assert.equal(seen.at(-1), "faulty-one", "still private as they are moved");
  assert.equal(indoors.id, null);
  assert.equal(indoors.room, null);
  assert.equal(at.player.seated, false);
  assert.equal(at.hall.visible, true);
});

test("the way out works though a fitting's own goodbye throws, and leaves alone somebody already taken elsewhere", async () => {
  const quiet = console.error;
  console.error = () => {};
  await seated({ left: true }, "faulty-two");
  host.leave(true);
  assert.deepEqual(spot(), [0, -1]);
  assert.equal(indoors.id, null);
  host.enter("some-room", true);
  await run(0.5);
  at.player.position.set(200, 0, 200);
  host.dispose!();
  console.error = quiet;
  assert.deepEqual(spot(), [200, 200]);
});

test("stepping out for a rebuild ends at the door from any point of a fade, and says where to go back to", async () => {
  await seated({});
  assert.deepEqual(host.stepOut(), { id: "faulty-room", at: [3, 8], look: [3, 9], seat: 0 });
  assert.deepEqual(spot(), [0, -1]);
  const outside = (words: string) => {
    assert.equal(indoors.id, null, words);
    assert.equal(indoors.room, null, words);
    assert.equal(indoors.hidden, false, words);
    assert.equal(at.scene.visible, true, words);
    assert.ok(clear(), words);
  };
  outside("from a seat");
  assert.equal(host.stepOut(), null, "nowhere to step out of");
  // Fading in, before and after the room is there.
  host.enter("some-room");
  await run(0.1);
  assert.deepEqual(host.stepOut(), { id: "some-room" });
  outside("as it darkens");
  await run(1);
  assert.equal(host.inside, null, "the fade is over for good");
  host.enter("some-room");
  await run(0.4, false);
  assert.equal(indoors.id, "some-room");
  assert.equal(host.stepOut()?.id, "some-room");
  assert.deepEqual(spot(), [0, -1]);
  outside("in the dark");
  // On the way out they are as good as outside.
  host.enter("some-room", true);
  await run(0.5);
  host.leave();
  await run(0.1);
  assert.equal(host.stepOut(), null);
  assert.deepEqual(spot(), [0, -1]);
  outside("on the way out");
});

test("whatever hangs on to the host is put away with it", () => {
  let gone = 0;
  host.whenGone(() => gone++);
  host.dispose!();
  host.dispose!();
  assert.equal(gone, 1);
});
