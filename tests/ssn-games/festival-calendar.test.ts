import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clockWords, createNotices, dateOf, DAY, dayFrom, dayOf, eventsAt, eventsOf, festivalOn, greeting, HOUR, hourOf, isExamWeek, MINUTE, momentOf, nextFestival, nextFew,
  SECOND, SURPRISES, whenWords, WORDS, type EventKind, type FestivalId, type Notice,
} from "../../lib/ssn-world/festival-calendar";

const at = (year: number, month: number, date: number, hour = 0) => momentOf(dayFrom(year, month, date), hour);
const FIRST = dayFrom(2026, 12, 28);
const LAST = dayFrom(2029, 12, 31);
const eachDay = (visit: (day: number) => void) => { for (let day = FIRST; day <= LAST; day++) visit(day); };
const kinds = (day: number, kind: EventKind) => eventsOf(day).filter(event => event.kind === kind);

test("a day is chennai's day, whatever the visitor's own clock says", () => {
  assert.equal(at(2027, 1, 1), Date.parse("2026-12-31T18:30:00Z"));
  assert.equal(dayOf(Date.parse("2026-12-31T18:29:59.999Z")), dayFrom(2026, 12, 31));
  assert.equal(dayOf(Date.parse("2026-12-31T18:30:00Z")), dayFrom(2027, 1, 1));
  assert.equal(hourOf(Date.parse("2027-06-01T00:00:00Z")), 5.5);
  assert.deepEqual(dateOf(dayFrom(2028, 2, 29)), { year: 2028, month: 2, date: 29, weekday: 2 });
  const zone = process.env.TZ;
  // Enough days to push the first answer out of memory, so it is worked out afresh each time.
  const read = () => Array.from({ length: 45 }, (_, i) => eventsOf(FIRST + 400 + i)).length && JSON.stringify([eventsOf(FIRST + 3), whenWords(eventsOf(FIRST + 3).at(-1)!, at(2026, 12, 31, 1)), clockWords(at(2027, 1, 1, 17.5)), festivalOn(FIRST + 3)]);
  const here = read();
  for (const TZ of ["America/Los_Angeles", "Pacific/Kiritimati", "Europe/London"]) {
    process.env.TZ = TZ;
    assert.equal(read(), here, TZ);
  }
  process.env.TZ = zone ?? "";
  if (zone === undefined) delete process.env.TZ;
});

test("three years of days: every event is whole, in order, and has its own name", () => {
  const seen = new Set<string>();
  eachDay(day => {
    const events = eventsOf(day);
    let before = 0;
    for (const event of events) {
      assert.ok(event.from >= momentOf(day) && event.from < momentOf(day + 1), event.id);
      assert.ok(event.to > event.from && event.to <= momentOf(day + 1) + HOUR, event.id);
      assert.ok(event.from >= before && Number.isInteger(event.seed) && event.at.every(Number.isFinite));
      assert.ok(!seen.has(event.id));
      seen.add(event.id);
      before = event.from;
      for (const words of Object.values(WORDS[event.kind](event))) assert.match(words, /^[a-z0-9][^A-Z]*$/, words);
    }
  });
});

test("lanterns go up at eight and hourly until one in the morning, once only in exam week", () => {
  eachDay(day => {
    const hours = kinds(day, "lanterns").map(event => Math.round(hourOf(event.from)));
    const { month, date } = dateOf(day);
    const late = month === 1 && date === 1 ? [] : [0, 1];
    assert.deepEqual(hours, isExamWeek(day) ? [20] : [...late, 20, 21, 22, 23]);
  });
});

test("saturdays have colours at five, weekends have a fest, and exam weeks have neither", () => {
  eachDay(day => {
    const { weekday } = dateOf(day);
    const quiet = isExamWeek(day);
    const holi = festivalOn(day)?.id === "holi";
    assert.equal(kinds(day, "holi").some(event => Math.abs(hourOf(event.from) - 17) < 1e-6), holi || (weekday === 6 && !quiet));
    assert.equal(kinds(day, "fest").length, (weekday === 0 || weekday === 6) && !quiet ? 1 : 0);
    assert.equal(kinds(day, "mob").length + kinds(day, "kites").length, quiet ? 0 : 2);
    assert.ok(kinds(day, "peacock").length === 3 && kinds(day, "peacock").every(event => hourOf(event.from) > 6 && hourOf(event.to) < 18));
  });
});

test("exam weeks run monday to saturday, twice a year", () => {
  for (const year of [2027, 2028, 2029]) {
    const days: number[] = [];
    for (let day = dayFrom(year, 1, 1); day <= dayFrom(year, 12, 31); day++) if (isExamWeek(day)) days.push(day);
    assert.equal(days.length, 12);
    assert.deepEqual([0, 6].map(i => dateOf(days[i]).weekday), [1, 1]);
    assert.deepEqual([5, 11].map(i => dateOf(days[i]).weekday), [6, 6]);
  }
});

test("the power never goes on the last night of the year, nor while lanterns or lights are up", () => {
  eachDay(day => {
    const { month, date } = dateOf(day);
    const cuts = kinds(day, "power");
    assert.equal(cuts.length, month === 12 && date === 31 ? 0 : 1);
    for (const cut of cuts) {
      assert.ok(hourOf(cut.from) >= 19.2 && hourOf(cut.to) < 23);
      assert.ok(cut.to - cut.from <= 110 * SECOND && cut.to - cut.from >= 70 * SECOND);
      for (const other of eventsOf(day)) {
        if (other.kind === "lanterns" || other.kind === "lights") assert.ok(cut.to < other.from || cut.from > other.to, `${cut.id} ${other.id}`);
      }
    }
  });
});

test("surprises are the same for everyone but not the same every day", () => {
  const minutes = new Set<number>();
  eachDay(day => kinds(day, "power").forEach(cut => minutes.add(Math.round(hourOf(cut.from) * 60))));
  assert.ok(minutes.size > 90);
});

test("midnight on 31 december", () => {
  for (const year of [2027, 2028, 2029, 2030]) {
    const midnight = at(year, 1, 1);
    const [event] = eventsAt(midnight);
    assert.equal(event.kind, "midnight");
    assert.equal(event.from, midnight);
    assert.equal(eventsAt(midnight - 1).length, 0);
    assert.match(WORDS.midnight(event).start, new RegExp(String(year)));
    assert.match(WORDS.midnight(event).ten!, new RegExp(String(year - 1)));
    assert.equal(festivalOn(dayFrom(year - 1, 12, 31))?.id, "newyear");
    assert.equal(festivalOn(dayFrom(year, 1, 1))?.id, "newyear");
    assert.equal(festivalOn(dayFrom(year, 1, 2)), null);
  }
});

const DAYS: Record<Exclude<FestivalId, "christmas" | "newyear">, [number, number][]> = {
  pongal: [[1, 15], [1, 15], [1, 14]], holi: [[3, 22], [3, 11], [3, 1]], ganesh: [[9, 4], [8, 23], [9, 11]], onam: [[9, 12], [9, 1], [8, 22]], diwali: [[10, 28], [10, 16], [11, 4]],
};

test("the festivals fall on the looked-up days, and one is always next", () => {
  for (const [id, dates] of Object.entries(DAYS)) dates.forEach(([month, date], i) => {
    const day = dayFrom(2027 + i, month, date);
    const festival = festivalOn(day);
    assert.equal(festival?.id, id, `${id} ${2027 + i}`);
    assert.equal(festival?.day, day);
    assert.equal(festivalOn(festival!.from - 1)?.id === id, false);
  });
  eachDay(day => {
    const festival = festivalOn(day);
    if (festival) assert.match(greeting(festival, day), /^[a-z][^A-Z]+\.$/);
    const next = nextFestival(day);
    assert.ok(next && next.day > day && next.day - day < 200);
  });
  assert.equal(festivalOn(dayFrom(2027, 3, 23))?.id, "holi");
  assert.equal(festivalOn(dayFrom(2027, 12, 25))?.id, "christmas");
  assert.equal(festivalOn(dayFrom(2027, 7, 10)), null);
});

/** Days since a new moon, from the mean moon and its largest corrections. Good to about an hour. */
function moonAge(ms: number) {
  const days = ms / DAY - 10957.5;
  const turn = (degrees: number) => (degrees * Math.PI) / 180;
  const [sun, moon, apart] = [turn(357.529 + 0.98560028 * days), turn(134.963 + 13.06499295 * days), turn(297.85 + 12.19074912 * days)];
  const gap = 297.85 + 12.19074912 * days + 6.289 * Math.sin(moon) - 1.274 * Math.sin(moon - 2 * apart) + 0.658 * Math.sin(2 * apart) - 2.1 * Math.sin(sun);
  return ((((gap % 360) + 360) % 360) / 360) * 29.530588;
}
/** How far the sun has come round the sidereal zodiac, in degrees. */
function sunAt(ms: number) {
  const days = ms / DAY - 10957.5;
  const g = ((357.529 + 0.98560028 * days) * Math.PI) / 180;
  const tropical = 280.459 + 0.98564736 * days + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g);
  return (((tropical - 23.853 - (days / 365.25) * 0.01397) % 360) + 360) % 360;
}

test("the sky agrees with the looked-up dates", () => {
  // The day must hold the right part of the moon at some hour: full for holi, fourth for ganesh, the last night for deepavali.
  const holds = (day: number, from: number, to: number) => Array.from({ length: 25 }, (_, hour) => moonAge(momentOf(day, hour))).some(age => age >= from && age <= to);
  const tithi = 29.530588 / 30;
  for (let i = 0; i < 3; i++) {
    const day = (id: keyof typeof DAYS) => dayFrom(2027 + i, ...DAYS[id][i]);
    assert.ok(holds(day("holi"), 14 * tithi, 16 * tithi), `holi ${2027 + i}`);
    assert.ok(holds(day("ganesh"), 3 * tithi, 4 * tithi), `ganesh ${2027 + i}`);
    assert.ok(holds(day("diwali"), 28 * tithi, 29.99 * tithi), `diwali ${2027 + i}`);
    // Pongal is the first day of the sun's northward month.
    assert.ok(sunAt(momentOf(day("pongal"), -12)) < 270.1 && sunAt(momentOf(day("pongal"), 24)) > 270, `pongal ${2027 + i}`);
    // Onam falls in Chingam, when the sun is in Leo and the moon near Altair.
    const sun = sunAt(momentOf(day("onam"), 12));
    assert.ok(sun > 119 && sun < 151, `onam ${2027 + i}: ${sun}`);
    const moon = (sun + (moonAge(momentOf(day("onam"), 12)) / 29.530588) * 360) % 360;
    assert.ok(moon > 270 && moon < 303, `onam moon ${2027 + i}: ${moon}`);
  }
});

const run = (say: (now: number) => Notice[], from: number, to: number, step = SECOND) => {
  const said: Notice[] = [];
  for (let now = from; now <= to; now += step) said.push(...say(now));
  return said;
};

test("ten minutes, one minute and the start are each said once, on time", () => {
  const say = createNotices();
  const eight = at(2027, 2, 2, 20);
  say(eight - 11 * MINUTE);
  const heard: [string, number][] = [];
  for (let now = eight - 11 * MINUTE; now < eight + 3 * MINUTE; now += 700) for (const { event, mark } of say(now)) if (event.kind === "lanterns") heard.push([mark, now - eight]);
  assert.deepEqual(heard.map(([mark]) => mark), ["ten", "one", "start"]);
  heard.forEach(([, when], i) => assert.ok(when - [-10 * MINUTE, -MINUTE, 0][i] < SECOND && when >= [-10 * MINUTE, -MINUTE, 0][i]));
});

test("every event of three years is announced, whatever the hour", () => {
  for (const day of [FIRST + 3, dayFrom(2027, 3, 22), dayFrom(2027, 11, 17), dayFrom(2028, 10, 16), dayFrom(2029, 12, 31)]) {
    const said = run(createNotices(), momentOf(day) - 15 * MINUTE, momentOf(day + 1) + 15 * MINUTE, 5 * SECOND);
    for (const event of eventsOf(day)) assert.equal(said.filter(notice => notice.event.id === event.id && notice.mark === "start").length, 1, event.id);
    assert.equal(new Set(said.map(({ event, mark }) => event.id + mark)).size, said.length);
  }
});

test("arriving in the middle says what is on, once, and nothing that was missed", () => {
  const say = createNotices();
  const said = say(at(2027, 2, 2, 20) + 3 * MINUTE);
  assert.deepEqual(said.map(({ mark, event }) => [mark, event.kind]), [["already", "lanterns"]]);
  assert.deepEqual(run(say, at(2027, 2, 2, 20) + 3 * MINUTE, at(2027, 2, 2, 20) + 6 * MINUTE).filter(({ event }) => event.kind === "lanterns"), []);
});

test("arriving just before says how long is left, but keeps the surprises", () => {
  const [soon] = createNotices()(at(2027, 2, 2, 20) - 4 * MINUTE);
  assert.equal(soon.text, "lantern release in 4 min, by the clock tower.");
  const cut = kinds(dayFrom(2027, 2, 2), "power")[0];
  assert.ok(createNotices()(cut.from - 4 * MINUTE).every(({ event }) => event.kind !== "power"));
});

test("a clock that jumps repeats nothing and misses nothing that is still on", () => {
  const say = createNotices();
  const eight = at(2027, 2, 2, 20);
  run(say, eight - 2 * MINUTE, eight + 10 * SECOND);
  // Back half a minute, and forwards over the start again.
  assert.deepEqual(run(say, eight - 30 * SECOND, eight + MINUTE), []);
  // Asleep for an hour and a bit: the nine o'clock lanterns are up.
  assert.deepEqual(say(eight + HOUR + 2 * MINUTE).map(({ mark, event }) => [mark, event.id]), [["already", kinds(dayFrom(2027, 2, 2), "lanterns").find(event => Math.round(hourOf(event.from)) === 21)!.id]]);
  // A broken clock says nothing at all.
  assert.deepEqual([say(Number.NaN), say(Number.POSITIVE_INFINITY)], [[], []]);
  assert.doesNotThrow(() => say(0));
  assert.doesNotThrow(() => run(say, eight + 5 * DAY, eight + 5 * DAY + MINUTE));
});

test("the board lists the next few, soonest first, across midnight and the year's end", () => {
  for (let now = at(2026, 12, 28); now < at(2027, 1, 12); now += 37 * MINUTE) {
    const next = nextFew(now, 5);
    assert.equal(next.length, 5);
    assert.ok(next.every((event, i) => event.from > now && (!i || event.from >= next[i - 1].from)));
  }
  assert.equal(nextFew(at(2026, 12, 31, 23.5), 1)[0].kind, "midnight");
  const lanterns = kinds(dayFrom(2027, 2, 2), "lanterns").find(event => Math.round(hourOf(event.from)) === 20)!;
  assert.equal(whenWords(lanterns, at(2027, 2, 2, 9)), "8 pm");
  assert.equal(whenWords(lanterns, at(2027, 2, 1, 9)), "tomorrow, 8 pm");
  assert.equal(whenWords(lanterns, at(2027, 2, 2, 19.75)), "in 15 min");
  assert.equal(whenWords(lanterns, at(2027, 2, 2, 20.01)), "now");
  const midnight = eventsOf(dayFrom(2027, 1, 1)).find(({ kind }) => kind === "midnight")!;
  assert.deepEqual([[31, 9], [31, 23.5], [30, 9]].map(([date, hour]) => whenWords(midnight, at(2026, 12, date, hour))), ["midnight", "in 30 min", "thursday midnight"]);
  const cut = kinds(dayFrom(2027, 2, 2), "power")[0];
  assert.ok(SURPRISES.has("power"));
  assert.equal(/\d/.test(whenWords(cut, at(2027, 2, 2, 9))), false);
  assert.deepEqual([0, 12, 17.5, 23.999].map(hour => clockWords(at(2027, 2, 2, hour))), ["12 am", "12 pm", "5:30 pm", "12 am"]);
});
