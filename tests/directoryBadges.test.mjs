import test from "node:test";
import assert from "node:assert/strict";

import {
  directoryBadges,
  directoryBadgeRepeatCount,
  renderDirectoryBadgesHtml,
} from "../src/config/directoryBadges.mjs";

test("the homepage badge list is the verified Fazier snippet only", () => {
  assert.deepEqual(directoryBadges, [
    {
      name: "Fazier",
      href: "https://fazier.online",
      imgSrc: "https://fazier.online/badge.svg",
      alt: "Featured on Fazier",
      width: 210,
      height: 56,
    },
  ]);
});

test("a single badge is repeated into a seamless ticker with one crawlable link", () => {
  const html = renderDirectoryBadgesHtml();
  const repeats = directoryBadgeRepeatCount();

  assert.ok(repeats >= 8, `expected enough copies to fill a desktop row, got ${repeats}`);
  assert.equal((html.match(/alt="Featured on Fazier"/g) || []).length, 1);
  assert.equal((html.match(/href="https:\/\/fazier\.online"/g) || []).length, repeats * 2);
  assert.equal((html.match(/src="https:\/\/fazier\.online\/badge\.svg"/g) || []).length, repeats * 2);
  assert.match(html, /width="210"/);
  assert.match(html, /height="56"/);
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noopener"/);
  assert.doesNotMatch(html, /nofollow|ugc|sponsored|noreferrer/i);
  assert.match(html, /class="ms-dir-badges__row" aria-hidden="true"/);
  assert.match(html, /ms-dir-badges__copy/);
  assert.match(html, /id="ms-dir-badges"/);
  assert.match(html, /Featured on/);
});

test("a row that already fills a wide desktop is not repeated", () => {
  const wide = {
    name: "Example",
    href: "https://example.com/listing",
    imgSrc: "https://example.com/badge.svg",
    alt: "Featured on Example",
    width: 1000,
    height: 56,
  };
  const badges = [0, 1, 2, 3].map((index) => ({
    ...wide,
    name: `Example ${index}`,
    alt: `Featured on Example ${index}`,
    href: `https://example.com/${index}`,
  }));

  assert.equal(directoryBadgeRepeatCount(badges), 1);
  const html = renderDirectoryBadgesHtml(badges);
  for (const badge of badges) {
    assert.equal((html.match(new RegExp(`alt="${badge.alt}"`, "g")) || []).length, 1);
  }
  assert.match(html, /class="ms-dir-badges__row" aria-hidden="true"/);
  assert.equal((html.match(/<img\b/g) || []).length, badges.length * 2);
});

test("badges without an http link are omitted", () => {
  const html = renderDirectoryBadgesHtml([
    {
      name: "Broken",
      href: "javascript:alert(1)",
      imgSrc: "https://example.com/badge.svg",
      alt: "Featured on Broken",
      width: 210,
      height: 56,
    },
  ]);

  assert.equal(html, "");
});

test("an empty badge list renders nothing", () => {
  assert.equal(renderDirectoryBadgesHtml([]), "");
});
