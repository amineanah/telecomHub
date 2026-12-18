import assert from "node:assert/strict";
import {membershipStats} from "../js/community-stats.js";

// Use local dates so these cases also cover a DST transition in Casablanca.
const now = new Date(2026, 2, 24, 15);
const joined = (day, status = "active", hour = 0) => ({
  status, joinedAt:new Date(2026, 2, 24 + day, hour)
});
const records = [
  joined(0), joined(-1,"left",23), joined(-6,"removed"), joined(-6),
  joined(-7,"suspended",23), joined(-29), joined(-30,"active",23)
];
const stats = membershipStats(records,now);
assert.deepEqual(stats.statuses,{all:7,active:4,left:1,removed:1,suspended:1});
assert.deepEqual(stats.days.map(d=>d.count),[2,0,0,0,0,1,1]);
assert.deepEqual([stats.today, stats.week, stats.month],[1,4,6]);
assert.deepEqual(stats.tomorrow, new Date(2026, 2, 25));

// A rejoin only changes the membership status.
records[1].status = "active";
const rejoined = membershipStats(records,now);
assert.equal(rejoined.statuses.active,5);
assert.equal(rejoined.statuses.all,7);
assert.deepEqual(rejoined.days,stats.days);
const next = membershipStats(records,stats.tomorrow);
assert.deepEqual([next.today, next.week, next.month],[0,2,5]);
const empty = membershipStats([],now);
assert.deepEqual(empty.days.map(d=>d.count),[0,0,0,0,0,0,0]);
assert.deepEqual([empty.statuses.all, empty.today, empty.week, empty.month],[0,0,0,0]);
console.log("Membership totals, rejoin, day rollover and inclusive date windows passed.");
