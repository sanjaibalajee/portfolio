import { test } from "node:test";
import assert from "node:assert/strict";
import { dateText, dayOf, daysLate, dueDate, LOAN_DAYS, search } from "../../lib/ssn-world/interior-library-card";
import { clockTime, outlook, TITLES } from "../../lib/ssn-world/interior-words";
import { FLAGS } from "../../lib/ssn-world/interior-library-plan";

const at = (iso: string) => Date.parse(iso);

test("a book is due at the end of the fourteenth day in Chennai", () => {
  const borrowed = at("2026-12-28T15:10:00+05:30");
  const due = dueDate(borrowed);
  assert.equal(dateText(due), "11 january");
  assert.equal(dayOf(due) - dayOf(borrowed), LOAN_DAYS);
  assert.equal(new Date(due + 1).toISOString(), "2027-01-11T18:30:00.000Z");
});

test("late is counted in whole days, and never before the day is over", () => {
  const due = dueDate(at("2026-12-28T23:50:00+05:30"));
  assert.equal(daysLate(due, at("2027-01-11T23:59:00+05:30")), 0);
  assert.equal(daysLate(due, at("2027-01-12T00:01:00+05:30")), 1);
  assert.equal(daysLate(due, at("2027-01-20T09:00:00+05:30")), 9);
  assert.equal(daysLate(due, at("2026-12-29T09:00:00+05:30")), 0);
});

test("the catalogue finds books by a word, and says which is yours", () => {
  const found = search("pointers", null);
  assert.equal(found[0].title?.id, "pointers");
  assert.equal(search("zzzz", null).length, 0);
  assert.equal(search("", null).length, 6);
  assert.equal(search("os operating", "os")[0].status, "issued to you");
  assert.ok(search("data structures", null)[0].title === null, "some books are only ever in the catalogue");
});

test("every book has a rack to be found on and something to read", () => {
  for (const title of TITLES) {
    assert.ok(title.flag >= 0 && title.flag < FLAGS.length);
    assert.ok(title.pages.length >= 3);
    for (const page of title.pages) assert.equal(page, page.toLowerCase());
  }
});

test("the time is told the way a register has it", () => {
  assert.equal(clockTime(15.25), "3.15 pm");
  assert.equal(clockTime(0.5), "12.30 am");
  assert.equal(clockTime(12), "12.00 pm");
  assert.match(outlook(15, 0, 0.8, 1), /^3\.00 pm\. it is pouring/);
});
