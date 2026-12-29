/** A campus of simulated people, each with their own page: their own session, their own late view of everyone else. */
import { further } from "../../lib/ssn-world/games-prix";
import { EDGE, newBot, pullIn, think, type Bot } from "../../lib/ssn-world/games-bots";
import { SHELF_SIZE } from "../../lib/ssn-live/protocol";
import { startOf, Session, type Link } from "../../lib/ssn-world/games-session";
import { CARRY, type Body, type Land } from "../../lib/ssn-world/games-rules";
import { carrierOf } from "../../lib/ssn-world/games-rules";
import type { Round } from "../../lib/ssn-world/games-round";
import { random } from "../../lib/ssn-world/geo";

export const LAND: Land = {
  rooms: [
    { name: "cse", at: [62, 153] }, { name: "it", at: [1, 153] }, { name: "cse annexe", at: [31, 90] }, { name: "ece", at: [0, 183] },
    { name: "cdc", at: [-62, 107] }, { name: "admin", at: [-137, 104] }, { name: "central library", at: [-64, 197] }, { name: "open-air theatre", at: [120, 127] },
  ],
  shop: [-172, 137], feast: [122, 129], stage: [121, 129],
};
const LATE = 250;

export class Campus {
  now = 1_800_000_000_000;
  people = new Map<number, Page>();
  shelf = new Map<number, Uint8Array>();
  writes = 0;
  next = random(77);
  private post: { at: number; to: Page; key: number; bytes: Uint8Array; from: number }[] = [];

  add(name: number, clever = true) {
    const page = new Page(this, name, clever);
    this.people.set(name, page);
    page.open();
    return page;
  }

  /** Shuts someone's laptop: everybody sees them go. */
  drop(name: number) {
    this.people.delete(name);
  }

  /** Somebody picks another name in the middle of things. Everyone hears of it at once. */
  rename(from: number, to: number) {
    const page = this.people.get(from)!;
    this.people.delete(from);
    page.name = to;
    this.people.set(to, page);
  }

  write(key: number, bytes: Uint8Array, from: Page) {
    if (bytes.length > SHELF_SIZE) throw new Error(`${bytes.length} bytes is too many`);
    this.writes++;
    this.shelf.set(key, bytes.slice());
    for (const to of this.people.values()) if (to !== from) this.post.push({ at: this.now + 40 + this.next() * 120, to, key, bytes: bytes.slice(), from: from.name });
  }

  run(seconds: number, each?: () => void | boolean) {
    const step = 1 / 20;
    for (let t = 0; t < seconds; t += step) {
      this.now += step * 1000;
      const due = this.post.filter(({ at }) => at <= this.now).sort((a, b) => a.at - b.at);
      this.post = this.post.filter(({ at }) => at > this.now);
      for (const { to, key, bytes, from } of due) if (this.people.get(to.name) === to) to.listeners.forEach(heard => heard(key, bytes, from));
      for (const page of this.people.values()) page.step(step);
      if (each?.()) return true;
    }
    return false;
  }
}

export class Page {
  listeners = new Set<(key: number, bytes: Uint8Array, from: number) => void>();
  body: Bot = newBot(0, 0);
  session!: Session;
  phases: string[] = [];
  private placed = -1;
  heard: string[] = [];
  /** Stops answering without leaving, like a phone in a pocket. */
  asleep = false;
  private trail: { at: number; body: Body }[] = [];
  private written: number[] = [];

  constructor(private campus: Campus, public name: number, private clever: boolean) {}

  open() {
    const { campus } = this;
    const called = () => this.name;
    const link: Link = {
      get me() { return called(); },
      get together() { return campus.people.size > 1; },
      away: false,
      now: () => campus.now,
      present: other => campus.people.has(other),
      others: () => campus.people.size - 1,
      read: key => campus.shelf.get(key) ?? null,
      write: (key, bytes) => {
        this.written = this.written.filter(at => campus.now - at < 2000);
        if (this.written.length >= 11) return false;
        this.written.push(campus.now);
        campus.write(key, bytes, this);
        return true;
      },
      listen: heard => {
        this.listeners.add(heard);
        return () => void this.listeners.delete(heard);
      },
    };
    this.session = new Session(link, LAND, () => false, {
      phase: round => this.arrive(round),
      say: text => void this.heard.push(text),
    }, campus.next);
  }

  private arrive(round: Round) {
    this.phases.push(`${round.game} ${round.phase}`);
    if (round.phase !== "ready" && (round.phase !== "play" || this.placed === round.id)) return;
    this.placed = round.id;
    const { at, look } = startOf(round, round.rows.findIndex(row => row.name === this.name), LAND);
    this.body = newBot(...at, Math.atan2(-(look[0] - at[0]), -(look[1] - at[1])));
  }

  /** Where the others think this person is. */
  seen(): Body {
    const late = this.trail.find(({ at }) => at >= this.campus.now - LATE)?.body ?? this.body;
    // Riders in the scooter race are put where they will have got to by now.
    return this.session.round?.game === "prix" ? { ...late, ...further(late, LATE / 1000) } : late;
  }

  step(delta: number) {
    if (this.asleep) return;
    const { campus, session, name } = this;
    const eyes = (other: number) => (other === name ? this.body : campus.people.get(other)?.seen() ?? null);
    session.step(delta, eyes);
    const { round, row } = session;
    if (round?.phase === "play" && row && this.clever) {
      const all = (other: number): Body | null => session.bots.get(other) ?? eyes(other);
      const before = { x: this.body.x, z: this.body.z };
      const said = think(this.body, row, round, LAND, all, campus.now, delta, () => false);
      // The snack slows people down on their own page; keep the simulated ones honest.
      if (carrierOf(round) === row) {
        this.body.x = before.x + (this.body.x - before.x) * Math.min(1, (10.5 * CARRY) / 6.4);
        this.body.z = before.z + (this.body.z - before.z) * Math.min(1, (10.5 * CARRY) / 6.4);
      }
      if (said) session.claim(said.ask, said.value);
      const edge = EDGE[round.game];
      if (edge) pullIn(this.body, edge);
    }
    this.trail.push({ at: campus.now, body: { ...this.body } });
    if (this.trail.length > 20) this.trail.shift();
  }
}
