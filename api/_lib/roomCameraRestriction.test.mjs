import test from "node:test";
import assert from "node:assert/strict";
import { TrackSource } from "livekit-server-sdk";
import { allowedRoomMediaSources, cameraRestrictionMinutes } from "./roomCameraRestriction.ts";

test("accepts whole minutes up to 24 hours only", () => {
  for (const value of [1, 15, 60, 360, 1440]) assert.equal(cameraRestrictionMinutes(value), value);
  for (const value of [0, -1, 1441, 1.5, NaN, Infinity, "60", null]) assert.equal(cameraRestrictionMinutes(value), null);
});

test("camera restriction combines with mic policy and preserves screen share", () => {
  assert.deepEqual(allowedRoomMediaSources(false, true), [
    TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO,
  ]);
  assert.deepEqual(allowedRoomMediaSources(true, true), [TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO]);
});
