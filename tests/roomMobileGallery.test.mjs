import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const source = readFileSync(new URL("../src/pages/livekit/sizing.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});
const sizing = {};
new Function("exports", "require", outputText)(sizing, createRequire(import.meta.url));

function gallery(width, height, count, preset = "auto") {
  const Component = count <= 2 ? sizing.MobileFillLayoutSizing : sizing.MobileStackLayoutSizing;
  return renderToStaticMarkup(React.createElement(Component, {
    containerWidth: width, containerHeight: height, layoutPreset: preset,
    items: Array.from({ length: count }, (_, id) => ({ id: String(id) })),
    renderItem: item => React.createElement("span", null, item.id),
  }));
}

test("Auto uses the one-column list below 1024px for three or more tiles", () => {
  for (const [width, height, count] of [[390, 844, 4], [767, 800, 5]]) {
    const auto = gallery(width, height, count);
    assert.equal(auto, gallery(width, height, count, "one"));
    assert.match(auto, /overflow-y-auto/);
    assert.doesNotMatch(auto, /overflow-x-auto/);
    assert.equal(auto.match(/<span>/g).length, count);
  }
});

test("tablet Auto uses two columns", () => {
  for (const width of [768, 1011, 1023]) assert.equal(gallery(width, 800, 9), gallery(width, 800, 9, "two"));
});

test("manual strip, two columns, small calls and the 1024px boundary keep their modes", () => {
  assert.match(gallery(1011, 800, 9, "strip"), /overflow-x-auto/);
  assert.match(gallery(1011, 800, 9, "two"), /repeat\(2|grid-template-columns|\/ 2\)/);
  assert.equal(sizing.resolveMobileGalleryMode("auto", 2, 1011), "auto");
  assert.equal(sizing.resolveMobileGalleryMode("auto", 9, 1024), "auto");
});
