import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  directoryBadges,
  launchScalerVerifyContent,
  renderDirectoryBadgesHtml,
} from "../src/config/directoryBadges.mjs";

const DEVHUB_HREF = "https://devhub.best/projects/mysession?utm_source=badge";
const DEVHUB_IMG = "https://r2.direasy-multi-tenant.focusapps.app/uploads/616d0b1a-3979-4b8c-94d1-b4f1fedd3ead/1783239702078/53yqmim54zv/featured-on-light.svg";
const BUILTBYINDIES_HREF = "https://builtbyindies.com/products/mysession?utm_source=badge&utm_medium=embed&utm_campaign=live";
const BUILTBYINDIES_IMG = "https://builtbyindies.com/badge/d19b84f5-5c66-4fc8-a5f5-de4de745cef6.svg";
const FOUNDRLIST_HREF = "https://foundrlist.com/product/mysession?utm_source=badge&utm_medium=embed";
const FOUNDRLIST_IMG = "https://foundrlist.com/api/badge/mysession";
const LAUNCHNEST_HREF = "https://launchnest.io/p/mysession";
const LAUNCHNEST_IMG = "https://launchnest.io/badge/mysession.svg?variant=listed";

test("the homepage lists the verified directory badges only", () => {
  assert.deepEqual(directoryBadges, [
    {
      name: "DevHub",
      href: DEVHUB_HREF,
      imgSrc: DEVHUB_IMG,
      alt: "Featured on DevHub",
      width: 150,
      height: 44,
    },
    {
      name: "Builtbyindies",
      href: BUILTBYINDIES_HREF,
      imgSrc: BUILTBYINDIES_IMG,
      alt: "BuiltByIndies",
      width: 250,
      height: 60,
    },
    {
      name: "FoundrList",
      href: FOUNDRLIST_HREF,
      imgSrc: FOUNDRLIST_IMG,
      alt: "Featured on FoundrList",
      width: 150,
      height: 48,
    },
    {
      name: "LaunchNest",
      href: LAUNCHNEST_HREF,
      imgSrc: LAUNCHNEST_IMG,
      alt: "MySession on LaunchNest",
      width: 220,
      height: 56,
    },
  ]);
  assert.equal(launchScalerVerifyContent, "17af33d694f7223f4f77b19ae880ab46");
  assert.doesNotMatch(JSON.stringify(directoryBadges), /fazier/i);
});

test("the badges scroll as one set plus a hidden loop copy", () => {
  const html = renderDirectoryBadgesHtml();

  assert.equal((html.match(/alt="Featured on DevHub"/g) || []).length, 1);
  assert.equal((html.match(/alt="BuiltByIndies"/g) || []).length, 1);
  assert.equal((html.match(/alt="Featured on FoundrList"/g) || []).length, 1);
  assert.equal((html.match(/alt="MySession on LaunchNest"/g) || []).length, 1);
  assert.equal((html.match(/devhub\.best\/projects\/mysession\?utm_source=badge/g) || []).length, 2);
  assert.equal((html.match(/utm_source=badge&amp;utm_medium=embed&amp;utm_campaign=live/g) || []).length, 2);
  assert.equal((html.match(/foundrlist\.com\/product\/mysession\?utm_source=badge&amp;utm_medium=embed/g) || []).length, 2);
  assert.equal((html.match(/launchnest\.io\/p\/mysession/g) || []).length, 2);
  assert.equal((html.match(/launchnest\.io\/badge\/mysession\.svg\?variant=listed/g) || []).length, 2);
  assert.equal((html.match(new RegExp(DEVHUB_IMG.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) || []).length, 2);
  assert.equal((html.match(new RegExp(BUILTBYINDIES_IMG.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) || []).length, 2);
  assert.equal((html.match(new RegExp(FOUNDRLIST_IMG.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) || []).length, 2);
  assert.equal((html.match(new RegExp(LAUNCHNEST_IMG.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) || []).length, 2);
  assert.equal((html.match(/<img\b/g) || []).length, 8);
  assert.match(html, /width="220"/);
  assert.match(html, /height="56"/);
  assert.match(html, /width="150"/);
  assert.match(html, /height="44"/);
  assert.match(html, /width="250"/);
  assert.match(html, /height="60"/);
  assert.match(html, /height="48"/);
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noopener"/);
  assert.doesNotMatch(html, /nofollow|ugc|sponsored|noreferrer|fazier|ms-dir-badges--static/i);
  assert.match(html, /class="ms-dir-badges__row" aria-hidden="true"/);
});

test("a single badge is static, centered, and not repeated", () => {
  const html = renderDirectoryBadgesHtml([directoryBadges[0]]);

  assert.match(html, /ms-dir-badges--static/);
  assert.equal((html.match(/<img\b/g) || []).length, 1);
  assert.equal((html.match(/alt="Featured on DevHub"/g) || []).length, 1);
  assert.doesNotMatch(html, /aria-hidden="true"/);
  assert.doesNotMatch(html, /--ms-dir-duration/);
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

test("the strip label uses the site Inter face", async () => {
  const css = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  const label = css.slice(css.indexOf(".ms-dir-badges__label {"), css.indexOf(".ms-dir-badges__viewport"));
  assert.match(label, /font-family:\s*"Inter",\s*sans-serif/);
  assert.match(css, /font-family:\s*"Inter"/);
  assert.match(css, /url\("\/fonts\/Inter-SemiBold\.woff2"\)/);
});
