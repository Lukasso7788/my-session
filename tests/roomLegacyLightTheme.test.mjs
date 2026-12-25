import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const room = source("../src/pages/RoomPageLiveKit.tsx");
const topBar = source("../src/components/RoomTopBar.tsx");
const bottomBar = source("../src/pages/livekit/LiveKitBottomBarLegacy.tsx");
const roomUi = source("../src/pages/livekit/LiveKitUI.tsx");
const preJoin = source("../src/pages/livekit/PreJoinModalLiveKit.tsx");
const settings = source("../src/pages/livekit/RoomSettingsModalLiveKit.tsx");

test("muted surfaces only apply inside light rooms with matching side panels", () => {
  const appearance = source("../src/components/room-appearance.css");
  const light = appearance.match(/\.ms-room-page\[data-room-appearance="light"\] \{[^}]*--day-canvas:[^}]*\}/)?.[0] ?? "";
  assert.match(light, /--day-canvas: #dedfe1/);
  assert.match(light, /--day-tile: #e9eaec/);
  assert.match(light, /--day-panel: #e4e6e9/);
  assert.match(appearance, /\.ms-room-page\[data-room-appearance="light"\] \.ms-room-side-panel\[data-panel-theme="light"\]/);
  assert.doesNotMatch(appearance, /data-soft-light/);
});

test("camera and mic chevrons follow the media state and light choices use dark text", () => {
  const dock = source("../src/pages/livekit/room-control-dock.css");
  const preview = source("../src/pages/livekit/LiveKitBottomBar.tsx");
  assert.doesNotMatch(dock, /color:\s*inherit\s*!important/);
  for (const device of ["micOn", "camOn"]) {
    assert.ok(bottomBar.includes('isLight && ' + device + ' ? "text-[#253342]" : "text-white"'));
  }
  for (const component of [bottomBar, preview]) {
    assert.match(component, /bg-\[#DCE7F5\] text-\[#1C426C\]/);
  }
});

test("room canvas and controls retain their neutral fallback palette", () => {
  assert.match(room, /bg-\[#F3F1F1\] text-\[#1F1F1F\]/);
  assert.match(room, /const ctlBtnBase = roomBottomControlPalette\[theme\]\.idle/);
  assert.match(roomUi, /bg-\[#E7E7E7\] hover:bg-\[#DCDCDC\] text-black\/75/);
  assert.match(topBar, /\? "bg-\[#F3F1F1\]\/95"/);
  // The bar itself has no border, to save space in the room.
  assert.doesNotMatch(topBar, /const topBarBg = [^;]*border/);
  assert.match(bottomBar, /bg-\[#2F2F2F\] text-white hover:bg-\[#111111\]/);
  assert.doesNotMatch(room, /flowRoomLightTheme\.css/);
});

test("pre-join and room settings keep their original light surfaces", () => {
  assert.match(preJoin, /border-\[#D8D0D0\] bg-\[#F3F1F1\] text-\[#20242D\]/);
  assert.match(preJoin, /bg-\[#5286F6\] text-white/);
  assert.match(settings, /bg-\[#F5F5F5\] text-black border border-\[#D8D0D0\]/);
  assert.match(settings, /bg-\[#1F1F1F\] text-white/);
});

test("original sun and moon icons remain unchanged", () => {
  assert.equal(topBar.match(/name=\{isLight \? "theme-sun" : "theme-moon"\}/g)?.length, 2);
  assert.match(bottomBar, /<Icon name="settings" theme=\{theme\}/);
});
