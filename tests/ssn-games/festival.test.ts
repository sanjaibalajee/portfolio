import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as THREE from "three";
import type { Social } from "../../lib/ssn-live/social";
import { createFestival, type FestivalOptions } from "../../lib/ssn-world/festival";
import { dayFrom, eventsOf, festivalOn, MINUTE, momentOf, SECOND, type EventKind, type Happening } from "../../lib/ssn-world/festival-calendar";
import { pack, SHELF_KEY, unpack, type Act } from "../../lib/ssn-world/festival-share";
import { TOWER } from "../../lib/ssn-world/places";
import { createBus, type Happenings, type Player, type Prompt, type Stage, type Tier } from "../../lib/ssn-world/stage";

const campus = JSON.parse(readFileSync("public/ssn/campus.json", "utf8"));
const pixels = (wide: number, tall: number) => ({ data: new Uint8ClampedArray(wide * tall * 4), width: wide, height: tall });
const own: Record<string | symbol, unknown> = { measureText: () => ({ width: 10 }), createImageData: pixels, getImageData: (_x: number, _y: number, wide: number, tall: number) => pixels(wide, tall) };
const brush = new Proxy({}, { get: (_, name) => own[name] ?? (() => ({ addColorStop() {} })), set: () => true });
const box = new Map<string, string>();
Object.assign(globalThis, {
  document: { createElement: () => ({ getContext: () => brush, width: 0, height: 0 }) },
  window: Object.assign(new EventTarget(), { innerWidth: 800, innerHeight: 480 }),
  localStorage: { getItem: (key: string) => box.get(key) ?? null, setItem: (key: string, value: string) => void box.set(key, value) },
});

const KINDS: EventKind[] = ["lanterns", "mob", "kites", "peacock", "holi", "fest", "power", "midnight", "lights"];
const first = (kind: EventKind): Happening => {
  for (let day = dayFrom(2026, 12, 28); ; day++) for (const event of eventsOf(day)) if (event.kind === kind) return event;
};

function setUp(tier: Tier, options: FestivalOptions = {}, still = false) {
  box.clear();
  let now = 0;
  const bus = createBus();
  const said: string[] = [];
  bus.on("say", ({ text }) => said.push(text));
  let offers: Prompt[] = [];
  const player = { position: new THREE.Vector3(), yaw: 0, pitch: 0, speed: 0, lift: 0, riding: null, view: "first", emote: -1, emoteAt: 0, enabled: true, pace: 1, seated: false } as Player;
  const stage = {
    scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(60, 1.6, 0.1, 2000), campus, tier, still, time: 0, now: () => now, player, bus, remotes: new Map(), tags: [],
    renderer: { toneMappingExposure: 1, compileAsync: () => Promise.resolve(), capabilities: { getMaxAnisotropy: () => 4 }, getDrawingBufferSize: (size: THREE.Vector2) => size.set(800, 480) },
    air: { hour: 20, night: 1, rain: 0, wet: 0, cloud: 0.2, mist: 0, flash: 0, wind: { x: 1, z: 0, power: 0.4 }, light: new THREE.Vector3(0, 1, 0) },
    offer: (prompt: Prompt) => void offers.push(prompt),
    ground: { blocked: () => false, isSolid: () => false, isWild: () => true, heightAt: () => 0 },
    place: () => {},
  } as unknown as Stage;
  const festival = createFestival(stage, options);
  const step = (delta: number) => {
    now += delta * SECOND;
    stage.time += delta;
    stage.air.night = 1;
    stage.renderer.toneMappingExposure = 1;
    stage.tags.length = 0;
    offers = [];
    stage.camera.position.set(player.position.x, 1.6, player.position.z);
    stage.camera.updateMatrixWorld();
    festival.update(delta);
  };
  return {
    stage, player, bus, said, festival, step,
    offers: () => offers,
    run(seconds: number, delta = 0.1) {
      for (let t = 0; t < seconds; t += delta) step(delta);
    },
    set: (ms: number) => void (now = ms),
    stand: (x: number, z: number) => void player.position.set(x, 0, z),
    draws: () => stage.scene.children.filter((object) => object.visible && !(object instanceof THREE.InstancedMesh && object.count === 0)).length,
    sane: () => stage.scene.traverse((object) => assert.ok([...object.position, ...object.scale].every(Number.isFinite), object.name)),
  };
}

for (const tier of ["low", "high"] as const) {
  for (const kind of KINDS) {
    test(`${kind} is put up in time, runs, and leaves nothing behind (${tier})`, () => {
      const event = first(kind);
      const world = setUp(tier);
      world.stand(event.at[0] + 6, event.at[1] + 4);
      world.set(event.from - 40 * SECOND);
      world.run(39);
      assert.ok(kind === "peacock" || world.festival.on.includes(event.id), String(world.festival.on));
      world.run(25);
      world.sane();
      assert.ok(world.festival.on.includes(event.id));
      if (tier === "low") assert.ok(world.draws() <= 14, `${world.draws()} with the board and the decorations`);
      world.set(event.to - 2 * SECOND);
      world.run(100);
      assert.ok(!world.festival.on.includes(event.id));
      world.stand(5000, 5000);
      world.run(60);
      assert.deepEqual(world.festival.on, []);
      world.festival.dispose?.();
      assert.deepEqual(world.stage.scene.children.map(({ name }) => name), []);
    });
  }
}

test("arriving in the middle builds it already going, and nothing at all is built from far away or from indoors", () => {
  for (const kind of KINDS) {
    const event = first(kind);
    const world = setUp("low");
    world.set((event.from + event.to) / 2);
    if (kind !== "power") {
      world.stand(4000, 4000);
      world.run(3);
      assert.equal(world.stage.scene.children.length, 0, kind);
    }
    world.stand(event.at[0] + 3, event.at[1]);
    world.run(4);
    assert.ok(world.festival.on.includes(event.id), kind);
    world.sane();
    world.festival.dispose?.();
    assert.equal(world.stage.scene.children.length, 0, kind);
  }
});

test("every festival dresses the tower, and undresses it", () => {
  for (const [year, month, date] of [[2026, 12, 25], [2026, 12, 31], [2027, 1, 15], [2027, 3, 22], [2027, 9, 4], [2027, 9, 12], [2027, 10, 28], [2029, 11, 4]] as [number, number, number][]) {
    const day = dayFrom(year, month, date);
    const world = setUp("low");
    world.stand(TOWER[0] + 36, TOWER[1]);
    world.set(momentOf(day, 9));
    world.run(12);
    assert.ok(world.festival.on.some((id) => id.startsWith(festivalOn(day)!.id)), `${year}-${month}-${date}`);
    assert.ok(world.said.length > 0);
    world.set(momentOf(day + 40, 9));
    world.run(3);
    assert.deepEqual(world.festival.on.filter((id) => id !== "board" && id !== "quiet"), []);
    world.festival.dispose?.();
    assert.equal(world.stage.scene.children.length, 0);
  }
});

test("a clock that leaps about, a player who presses everything, and a stranger on the shared shelf break nothing", () => {
  let seed = 5;
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const listeners = new Set<(key: number, bytes: Uint8Array, from: number) => void>();
  const social = { shelf: () => Uint8Array.from({ length: 64 }, () => next() * 256), onShelf: (listener: never) => (listeners.add(listener), () => listeners.delete(listener)), setShelf: () => (next() < 0.5 ? "sent" : "too fast"), setAvatar() {} } as unknown as Social;
  const dressed: number[] = [];
  const world = setUp("mid", { social: () => (next() < 0.95 ? social : null), dress: (code) => dressed.push(code), real: () => next() < 0.9 });
  const noises: (keyof Happenings)[] = ["emote"];
  for (let leap = 0; leap < 160; leap++) {
    const kind = KINDS[Math.floor(next() * KINDS.length)];
    const event = first(kind);
    world.set(event.from + (next() - 0.3) * 6 * MINUTE + (next() < 0.1 ? 400 * 86_400_000 : 0));
    world.stand(event.at[0] + (next() - 0.5) * 30, event.at[1] + (next() - 0.5) * 30);
    world.stage.air.rain = next() < 0.2 ? 0.8 : 0;
    for (let i = 0; i < 40; i++) {
      world.step(next() < 0.05 ? 0 : next() * 0.4);
      const offered = world.offers();
      if (offered.length && next() < 0.5) offered[Math.floor(next() * offered.length)].run();
      if (next() < 0.05) world.bus.emit(noises[0] as "emote", { index: 0 });
      if (next() < 0.1) for (const listener of listeners) listener(next() < 0.8 ? SHELF_KEY : 3, Uint8Array.from({ length: next() * 70 }, (_, n) => (n ? next() * 256 : 1)), 9);
    }
    world.sane();
  }
  assert.ok(dressed.every((code) => Number.isSafeInteger(code) && code >= 0));
  world.festival.dispose?.();
  assert.equal(world.stage.scene.children.length, 0);
  assert.equal(listeners.size, 0);
});

test("with less motion asked for, everything still goes up and comes down", () => {
  for (const kind of KINDS) {
    const event = first(kind);
    const world = setUp("low", {}, true);
    world.stand(event.at[0] + 3, event.at[1]);
    world.set(event.from + 5 * SECOND);
    world.run(20);
    assert.ok(world.festival.on.includes(event.id), kind);
    world.festival.dispose?.();
    assert.equal(world.stage.scene.children.length, 0);
  }
});

/** Somebody else on the line, who can put things on the shared shelf and see what is put there. */
function company() {
  const listeners = new Set<(key: number, bytes: Uint8Array) => void>();
  let held: Uint8Array | null = null;
  const social = { shelf: () => held, onShelf: (listener: never) => (listeners.add(listener), () => listeners.delete(listener)), setShelf: (_: number, bytes: Uint8Array) => ((held = bytes), "sent"), setAvatar() {} } as unknown as Social;
  return { social: () => social, held: () => held, put: (acts: Act[]) => listeners.forEach((listener) => listener(SHELF_KEY, pack(acts))) };
}
const part = <T extends THREE.Object3D>(world: ReturnType<typeof setUp>, name: string) => world.stage.scene.getObjectByName(`festival-${name}`) as T;
const press = (world: ReturnType<typeof setUp>, text: string) => {
  const offer = world.offers().find((one) => one.text === text);
  assert.ok(offer, `${text}, of ${world.offers().map((one) => one.text)}`);
  offer.run();
};

test("only stalls that serve can be queued for", () => {
  const event = first("fest");
  for (const [tier, open] of [["low", 5], ["high", 8]] as const) {
    const world = setUp(tier);
    world.stand(event.at[0], event.at[1]);
    world.set(event.from + MINUTE);
    world.run(4);
    const names = new Set<string>();
    for (let x = -16; x <= 16; x += 1) for (let z = -9; z <= 9; z += 1) {
      world.stand(event.at[0] + x, event.at[1] + z);
      world.step(0.01);
      for (const { text } of world.offers()) if (text.startsWith("join the queue")) names.add(text);
    }
    assert.equal(names.size, open, [...names].join());
    world.festival.dispose?.();
  }
});

test("powder is the same colour for whoever throws it and whoever sees it", () => {
  const event = first("holi");
  const [here, there] = [company(), company()];
  const worlds = [here, there].map(({ social }) => {
    const world = setUp("low", { social });
    world.stand(event.at[0] + 3, event.at[1]);
    world.set(event.from - 20 * SECOND);
    world.run(24);
    return world;
  });
  const latest = (world: (typeof worlds)[number]) => {
    const splats = part<THREE.InstancedMesh>(world, "splats");
    return Array.from(splats.instanceColor!.array.slice((splats.count - 1) * 3, splats.count * 3));
  };
  press(worlds[0], "throw some colour");
  const thrown = latest(worlds[0]);
  worlds[0].run(1.5);
  const acts = unpack(here.held(), worlds[0].stage.now());
  assert.equal(acts.length, 1);
  there.put(acts);
  assert.deepEqual(latest(worlds[1]), thrown);
  worlds.forEach(({ festival }) => festival.dispose?.());
});

test("the lantern in your hands stays there whatever others do, and the first is not lost when you light a second", () => {
  const event = first("lanterns");
  const others = company();
  const world = setUp("low", { social: others.social });
  world.stand(event.at[0] + 30, event.at[1]);
  world.set(event.from - 20 * SECOND);
  world.run(30);
  const lot = () => part<THREE.Mesh>(world, "lanterns").geometry.getAttribute("aLot");
  const hands = lot().count - 1;
  const at = () => (world.stage.now() - event.from) / SECOND;
  const flying = () => Array.from({ length: 40 }, (_, i) => lot().getX(hands - 1 - i)).filter((born) => born < 1e5).length;
  press(world, "light a lantern");
  world.run(2);
  for (let i = 0; i < 45; i++) others.put([{ kind: "lantern", x: event.at[0] + i / 10, z: event.at[1], at: world.stage.now(), choice: 1 }]);
  world.step(0.1);
  assert.ok(Math.abs(lot().getX(hands) - at() - 1.5) < 0.01);
  assert.equal(flying(), 40);
  press(world, "let it go");
  assert.ok(lot().getX(hands) > 1e5);
  const born = at();
  world.run(5);
  press(world, "light a lantern");
  world.run(2);
  assert.ok(Array.from({ length: 40 }, (_, i) => lot().getX(hands - 1 - i)).some((one) => Math.abs(one - born) < 0.2));
  world.festival.dispose?.();
});

test("lights and powder are ready before they are wanted", () => {
  for (const [kind, name] of [["midnight", "lights"], ["lights", "lights"], ["holi", "powder"]] as const) {
    const event = first(kind);
    const world = setUp("low");
    world.stand(event.at[0] + 6, event.at[1]);
    world.set(event.from - 30 * SECOND);
    world.run(5);
    assert.equal(part(world, name)?.visible, false, kind);
    world.festival.dispose?.();
  }
});

test("the power coming back is only cheered by those who were there", () => {
  const event = first("power");
  for (const [late, cheers] of [[0, 1], [30, 0]]) {
    const world = setUp("low");
    let cheered = 0;
    world.bus.on("crowd", ({ mood }) => void (cheered += mood === "cheer" ? 1 : 0));
    world.set(event.from);
    world.run(5);
    world.set(event.to + late * SECOND);
    world.step(0.1);
    assert.equal(cheered, cheers, `${late} s after`);
    world.festival.dispose?.();
  }
});

test("rain is only blamed once, when it should have begun, and not if it did", () => {
  const event = first("lanterns");
  const listen = (rainFrom: number) => {
    const world = setUp("low");
    world.stand(event.at[0] + 20, event.at[1]);
    world.set(event.from - 100 * SECOND);
    for (let t = -100; t < 25; t += 0.1) {
      world.stage.air.rain = t >= rainFrom ? 0.8 : 0;
      world.step(0.1);
    }
    world.festival.dispose?.();
    return world.said;
  };
  const soaked = listen(-100);
  assert.equal(soaked.filter((text) => text.startsWith("too wet")).length, 1, soaked.join());
  assert.equal(soaked.filter((text) => text.includes("lantern")).length, 2, soaked.join());
  assert.equal(new Set(soaked).size, soaked.length, soaked.join());
  const late = listen(-10);
  assert.ok(!late.some((text) => text.startsWith("too wet")), late.join());
});
