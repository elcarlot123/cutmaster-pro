"use strict";

importScripts("./optimizer.js");

self.addEventListener("message", (event) => {
  const { groups, settings } = event.data || {};
  try {
    if (!Array.isArray(groups) || groups.length === 0) throw new Error("Tidak ada kelompok material untuk dioptimasi.");
    const combined = {
      sheets: [],
      totals: {},
      algorithm: settings.mode === "guillotine" ? "Guillotine" : "MaxRects",
      mode: settings.mode,
      validation: { valid: true, partsPlaced: 0, partsExpected: 0 }
    };
    const groupResults = [];
    groups.forEach((group, index) => {
      const { material, parts, remnants, thickness } = group;
      self.postMessage({
        type: "progress",
        percent: 10 + Math.round(75 * index / groups.length),
        label: `Menghitung ${material.name} ${thickness} mm (${index + 1}/${groups.length})...`
      });
      const result = self.CutOptimizer.optimize(parts, {
        material: material.name,
        thickness,
        sheetWidth: material.sheetWidth,
        sheetLength: material.sheetLength,
        kerf: settings.kerf,
        trim: {
          top: settings.trimTop,
          bottom: settings.trimBottom,
          left: settings.trimLeft,
          right: settings.trimRight
        },
        mode: settings.mode,
        price: material.price,
        remnants,
        remnantMin: settings.remnantMin
      });
      const offset = combined.sheets.length;
      result.sheets.forEach((sheet, sheetIndex) => {
        sheet.number = offset + sheetIndex + 1;
        sheet.materialId = material.id;
      });
      combined.sheets.push(...result.sheets);
      for (const [key, value] of Object.entries(result.totals)) combined.totals[key] = Number(combined.totals[key] || 0) + Number(value || 0);
      combined.validation.partsPlaced += result.validation.partsPlaced;
      combined.validation.partsExpected += result.validation.partsExpected;
      if (result.algorithm === "Guillotine") combined.algorithm = result.algorithm;
      groupResults.push({ materialId: material.id, thickness, result });
    });
    combined.totals.utilization = combined.totals.usableArea ? combined.totals.partArea / combined.totals.usableArea * 100 : 0;
    combined.totals.estimatedCost = combined.sheets
      .filter((sheet) => sheet.source === "stock")
      .reduce((sum, sheet) => sum + Number(groups.find((group) => group.material.id === sheet.materialId)?.material.price || 0), 0);
    combined.groupResults = groupResults;
    self.postMessage({ type: "progress", percent: 95, label: "Memvalidasi dan menyusun hasil..." });
    self.postMessage({ type: "complete", result: combined });
  } catch (error) {
    self.postMessage({ type: "error", message: error.message || "Optimasi gagal." });
  }
});
