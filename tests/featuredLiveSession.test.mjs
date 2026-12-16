import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickFeaturedLiveSession } from '../src/lib/featuredLiveSession.ts';
const candidate = (sessionId, online, startsAt = 10, endsAt = 20) => ({ sessionId, online, startsAt, endsAt });
test('features the busiest live session, excluding future, ended, empty and invalid counts', () => {
  const winner = candidate('winner', 8);
  assert.equal(pickFeaturedLiveSession([candidate('future', 30, 16, 30), candidate('ended', 40, 0, 15), candidate('quiet', 2), candidate('invalid', NaN), winner], 15), winner);
  assert.equal(pickFeaturedLiveSession([candidate('empty', 0)], 15), undefined);
});
test('starts inclusively, ends exclusively and resolves ties consistently', () => {
  assert.equal(pickFeaturedLiveSession([candidate('b', 8), candidate('a', 8)], 10)?.sessionId, 'a');
  assert.equal(pickFeaturedLiveSession([candidate('a', 8)], 20), undefined);
  assert.equal(pickFeaturedLiveSession([candidate('room', 9, -Infinity, Infinity), candidate('group', 8)], 15)?.sessionId, 'room');
});
