/** Pages with one shelf between them, whose lines can be cut: the real link between a session and the connection. */
import { unpackAvatar } from "../../lib/ssn-live/avatar";
import type { Person, Social } from "../../lib/ssn-live/social";
import { createLink } from "../../lib/ssn-world/games-link";
import { newBot } from "../../lib/ssn-world/games-bots";
import { Session } from "../../lib/ssn-world/games-session";
import { LAND } from "./crowd";

/** `forgetful`: with the line down a page doesn't even know who it is itself, as in real life. */
export function party(names: number[], forgetful = false) {
  let now = 1_800_000_000_000;
  const shelf = new Map<number, Uint8Array>();
  let writes = 0;
  const seats = names.map(name => ({ name, on: true, asleep: false, changed: [] as (() => void)[], heard: [] as ((key: number, bytes: Uint8Array, from: number) => void)[] }));
  type Seat = (typeof seats)[number];
  const person = (seat: Seat, me: boolean): Person => ({ id: seat.name + 1, ref: seat.name + 1, name: "", avatar: unpackAvatar(0), at: { x: 1, z: 1 }, where: "campus", me, closed: false });
  const tellAll = () => seats.forEach(seat => seat.changed.forEach(changed => changed()));
  const pages = seats.map(seat => {
    const said: string[] = [];
    const social = {
      get together() { return seat.on; },
      now: () => now,
      people: () => seats.filter(each => (each === seat ? seat.on || !forgetful : seat.on && each.on)).map(each => person(each, each === seat)),
      onPeople: (listener: () => void) => (seat.changed.push(listener), () => {}),
      onNudge: () => () => {},
      onShelf: (listener: (typeof seat.heard)[number]) => (seat.heard.push(listener), () => {}),
      shelf: (key: number) => shelf.get(key) ?? null,
      setShelf(key: number, bytes: Uint8Array) {
        if (!seat.on) return "sent";
        writes++;
        shelf.set(key, bytes);
        for (const other of seats) if (other !== seat && other.on) other.heard.forEach(listener => listener(key, bytes, seat.name + 1));
        return "sent";
      },
    } as unknown as Social;
    const connection = createLink(() => social, () => now);
    const session = new Session(connection.link, LAND, () => false, { say: text => void said.push(text) });
    connection.refresh(false);
    const cut = (on: boolean) => {
      seat.on = on;
      tellAll();
      // Everybody who arrives is shown what is on the shelf, without a word about who put it there.
      if (on) for (const [key, bytes] of shelf) seat.heard.forEach(listener => listener(key, bytes, 0));
    };
    return { connection, session, said, cut, sleep(on: boolean) {
      seat.asleep = on;
    }, start(run: () => boolean) {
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
      pages.forEach(({ connection, session }, i) => {
        if (seats[i].asleep) return;
        connection.refresh(!!session.round && session.round.phase !== "end");
        session.step(0.05, () => body);
      });
      each();
    }
  };
  return { pages, run, get writes() { return writes; } };
}
