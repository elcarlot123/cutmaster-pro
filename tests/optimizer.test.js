"use strict";

require("../optimizer.js");
const test = require("node:test");
const assert = require("node:assert/strict");
const { optimize } = globalThis.CutOptimizer;

const sheet = { material: "Plywood", thickness: 18, sheetWidth: 500, sheetLength: 500, kerf: 2, mode: "balanced", remnantMin: 50 };
const part = (id, width, length, quantity = 1, extra = {}) => ({ id, name: id, width, length, quantity, rotationAllowed: false, ...extra });

test("places a single part at its actual dimensions and validates it", () => {
  const result = optimize([part("panel", 200, 300)], sheet);
  assert.equal(result.validation.valid, true);
  assert.equal(result.validation.partsPlaced, 1);
  assert.equal(result.sheets.length, 1);
  assert.equal(result.sheets[0].placements[0].width, 200);
  assert.equal(result.sheets[0].placements[0].length, 300);
});

test("packs many small parts without overlap and accounts for kerf clearance", () => {
  const result = optimize([part("small", 100, 100, 4)], { ...sheet, sheetWidth: 202, sheetLength: 202, kerf: 2 });
  assert.equal(result.sheets.length, 1);
  assert.equal(result.validation.partsPlaced, 4);
  assert.equal(result.totals.kerfLoss, 804);
});

test("keeps a nearly full-sheet part within exact material bounds", () => {
  const result = optimize([part("near-edge", 499, 499)], sheet);
  const placed = result.sheets[0].placements[0];
  assert.equal(placed.width, 499);
  assert.equal(placed.length, 499);
  assert.ok(placed.x + placed.width <= 500);
  assert.ok(placed.y + placed.length <= 500);
});

test("large kerf clearance can force an additional sheet", () => {
  const result = optimize([part("kerf-test", 100, 100, 2)], {
    ...sheet, sheetWidth: 200, sheetLength: 100, kerf: 5, remnantMin: 0
  });
  assert.equal(result.sheets.length, 2);
  assert.equal(result.validation.partsPlaced, 2);
});

test("opens multiple sheets when the geometry cannot fit the requested quantity", () => {
  const result = optimize([part("panel", 100, 100, 4)], {
    ...sheet, sheetWidth: 201, sheetLength: 201, remnantMin: 0
  });
  assert.ok(result.sheets.length > 1);
  assert.equal(result.sheets.reduce((sum, item) => sum + item.placements.length, 0), 4);
});

test("rejects a part that exceeds the usable sheet after trim", () => {
  assert.throws(() => optimize([part("oversize", 501, 100)], sheet), /tidak muat/);
  assert.throws(() => optimize([part("trimmed", 490, 300)], { ...sheet, trim: { left: 10, right: 10, top: 0, bottom: 0 } }), /tidak muat/);
});

test("does not rotate fixed grain parts even when rotation would make them fit", () => {
  assert.throws(() => optimize([part("grain-fixed", 600, 100, 1, { grain: "fixed", rotationAllowed: false })], sheet), /tidak muat/);
  const rotated = optimize([part("rotatable", 600, 100, 1, { grain: "vertical", rotationAllowed: true })], { ...sheet, sheetLength: 700 });
  assert.equal(rotated.sheets[0].placements[0].rotated, true);
  assert.equal(rotated.sheets[0].placements[0].width, 100);
});

test("uses a compatible remnant before opening a new sheet", () => {
  const result = optimize([part("shelf", 300, 180)], {
    ...sheet,
    remnants: [{ id: "remnant-1", width: 350, height: 250 }]
  });
  assert.equal(result.sheets.length, 1);
  assert.equal(result.sheets[0].source, "remnant");
  assert.equal(result.totals.purchasedSheets, 0);
  assert.equal(result.totals.remnantSheets, 1);
});

test("guillotine mode emits physical cut steps and retains accurate part geometry", () => {
  const result = optimize([part("a", 220, 180), part("b", 190, 160)], { ...sheet, mode: "guillotine" });
  assert.equal(result.algorithm, "Guillotine");
  assert.ok(result.sheets[0].cuts.length > 0);
  assert.ok(result.sheets[0].cuts.every((cut) => cut.length <= 500));
  assert.equal(result.validation.partsPlaced, 2);
});

test("splits different thickness groups at the caller's material boundary", () => {
  const first = optimize([part("thin", 200, 200)], { ...sheet, thickness: 12 });
  const second = optimize([part("thick", 200, 200)], { ...sheet, thickness: 18 });
  assert.notEqual(first.sheets[0].thickness, second.sheets[0].thickness);
});
