(function (root) {
  "use strict";

  const EPS = 1e-7;
  const round = (n) => Math.round(n * 1000) / 1000;

  function overlaps(a, b) {
    return a.x < b.x + b.w - EPS && a.x + a.w > b.x + EPS &&
      a.y < b.y + b.h - EPS && a.y + a.h > b.y + EPS;
  }

  function contains(a, b) {
    return b.x >= a.x - EPS && b.y >= a.y - EPS &&
      b.x + b.w <= a.x + a.w + EPS && b.y + b.h <= a.y + a.h + EPS;
  }

  function orientations(part, kerf) {
    const normal = { w: part.width, h: part.length, rotated: false };
    const canRotate = Boolean(part.rotationAllowed) && part.grain !== "fixed";
    if (!canRotate || Math.abs(part.width - part.length) < EPS) return [normal];
    return [normal, { w: part.length, h: part.width, rotated: true }];
  }

  function scorePlacement(free, w, h, heuristic) {
    const dx = free.w - w;
    const dy = free.h - h;
    if (dx < -EPS || dy < -EPS) return null;
    if (heuristic === "area") return [free.w * free.h - w * h, Math.min(dx, dy), Math.max(dx, dy)];
    if (heuristic === "bottom-left") return [free.y + h, free.x, Math.min(dx, dy)];
    if (heuristic === "long-side") return [Math.max(dx, dy), Math.min(dx, dy), free.y];
    return [Math.min(dx, dy), Math.max(dx, dy), free.y];
  }

  function compareScores(a, b) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (Math.abs((a[i] || 0) - (b[i] || 0)) > EPS) return (a[i] || 0) - (b[i] || 0);
    }
    return 0;
  }

  function pruneFreeRects(rects) {
    const kept = [];
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (r.w <= EPS || r.h <= EPS) continue;
      let containedByOther = false;
      for (let j = 0; j < rects.length; j++) {
        if (i !== j && contains(rects[j], r) &&
            ((rects[j].w > r.w + EPS || rects[j].h > r.h + EPS) ||
              (j < i && Math.abs(rects[j].w - r.w) < EPS && Math.abs(rects[j].h - r.h) < EPS &&
                Math.abs(rects[j].x - r.x) < EPS && Math.abs(rects[j].y - r.y) < EPS))) {
          containedByOther = true;
          break;
        }
      }
      if (!containedByOther) kept.push(r);
    }
    return kept;
  }

  function splitMaxRects(freeRects, used) {
    const result = [];
    for (const free of freeRects) {
      if (!overlaps(free, used)) {
        result.push(free);
        continue;
      }
      if (used.x > free.x + EPS && used.x < free.x + free.w - EPS) {
        result.push({ x: free.x, y: free.y, w: used.x - free.x, h: free.h });
      }
      if (used.x + used.w < free.x + free.w - EPS) {
        result.push({ x: used.x + used.w, y: free.y, w: free.x + free.w - (used.x + used.w), h: free.h });
      }
      if (used.y > free.y + EPS && used.y < free.y + free.h - EPS) {
        result.push({ x: free.x, y: free.y, w: free.w, h: used.y - free.y });
      }
      if (used.y + used.h < free.y + free.h - EPS) {
        result.push({ x: free.x, y: used.y + used.h, w: free.w, h: free.y + free.h - (used.y + used.h) });
      }
    }
    return pruneFreeRects(result);
  }

  function splitGuillotine(freeRects, index, used) {
    const free = freeRects[index];
    const rightW = free.w - used.w;
    const topH = free.h - used.h;
    const rest = freeRects.filter((_, i) => i !== index);
    if (rightW > EPS) rest.push({ x: free.x + used.w, y: free.y, w: rightW, h: free.h });
    if (topH > EPS) rest.push({ x: free.x, y: free.y + used.h, w: used.w, h: topH });
    return rest;
  }

  function normalizeOptions(options) {
    const kerf = Number(options.kerf ?? 2);
    const trim = {
      top: Number(options.trim?.top ?? 0),
      bottom: Number(options.trim?.bottom ?? 0),
      left: Number(options.trim?.left ?? 0),
      right: Number(options.trim?.right ?? 0)
    };
    const width = Number(options.sheetWidth);
    const height = Number(options.sheetLength);
    if (![width, height, kerf, ...Object.values(trim)].every(Number.isFinite) || width <= 0 || height <= 0 || kerf < 0 ||
      Object.values(trim).some((n) => n < 0) || trim.left + trim.right >= width || trim.top + trim.bottom >= height) {
      throw new Error("Ukuran sheet, kerf, atau trim tidak valid.");
    }
    const usableWidth = width - trim.left - trim.right;
    const usableHeight = height - trim.top - trim.bottom;
    return {
      ...options, sheetWidth: width, sheetLength: height, kerf, trim,
      usableWidth, usableHeight,
      binWidth: usableWidth + kerf,
      binHeight: usableHeight + kerf,
      mode: options.mode || "balanced",
      algorithm: options.algorithm || "maxrects"
    };
  }

  function expandParts(parts) {
    const expanded = [];
    for (const part of parts || []) {
      const width = Number(part.width);
      const length = Number(part.length);
      const quantity = Number(part.quantity);
      if (!Number.isFinite(width) || !Number.isFinite(length) || width <= 0 || length <= 0 ||
        !Number.isInteger(quantity) || quantity <= 0) {
        throw new Error(`Ukuran atau jumlah potongan "${part.name || "Tanpa nama"}" tidak valid.`);
      }
      for (let i = 0; i < quantity; i++) {
        expanded.push({
          ...part,
          id: `${part.id || "part"}:${i + 1}`,
          sourceId: part.id || null,
          instance: i + 1,
          width, length, quantity: 1
        });
      }
    }
    if (!expanded.length) throw new Error("Tambahkan setidaknya satu potongan sebelum optimasi.");
    return expanded;
  }

  function partOrder(a, b, order) {
    if (order === "long-side") return Math.max(b.width, b.length) - Math.max(a.width, a.length) || b.width * b.length - a.width * a.length;
    if (order === "short-side") return Math.min(b.width, b.length) - Math.min(a.width, a.length) || b.width * b.length - a.width * a.length;
    if (order === "width") return b.width - a.width || b.length - a.length;
    return b.width * b.length - a.width * a.length || Math.max(b.width, b.length) - Math.max(a.width, a.length);
  }

  function makeSheet(options, source) {
    const sourceWidth = Number(source?.width || options.sheetWidth);
    const sourceHeight = Number(source?.height || options.sheetLength);
    const trim = source ? { top: 0, bottom: 0, left: 0, right: 0 } : options.trim;
    const innerWidth = sourceWidth - trim.left - trim.right;
    const innerHeight = sourceHeight - trim.top - trim.bottom;
    return {
      id: `${source ? "remnant" : "sheet"}-${Math.random().toString(36).slice(2, 8)}`,
      material: options.material || "",
      thickness: options.thickness || "",
      source: source ? "remnant" : "stock",
      remnantId: source?.id || null,
      sourceProject: source?.projectName || null,
      sheetWidth: sourceWidth,
      sheetLength: sourceHeight,
      trim,
      usableWidth: innerWidth,
      usableHeight: innerHeight,
      placements: [],
      cuts: [],
      freeRects: [{ x: 0, y: 0, w: innerWidth + options.kerf, h: innerHeight + options.kerf }],
      binWidth: innerWidth + options.kerf,
      binHeight: innerHeight + options.kerf,
      kerf: options.kerf
    };
  }

  function findBestFit(sheet, part, options, heuristic) {
    let best = null;
    for (let i = 0; i < sheet.freeRects.length; i++) {
      const free = sheet.freeRects[i];
      for (const orientation of orientations(part, options.kerf)) {
        const allocW = orientation.w + options.kerf;
        const allocH = orientation.h + options.kerf;
        const score = scorePlacement(free, allocW, allocH, heuristic);
        if (!score) continue;
        const grainPenalty = orientation.rotated && part.grain && part.grain !== "any" && part.grain !== "fixed" ? 0.001 : 0;
        score[0] += grainPenalty;
        if (!best || compareScores(score, best.score) < 0) {
          best = { free, freeIndex: i, orientation, allocW, allocH, score };
        }
      }
    }
    if (!best) return null;
    const free = best.free;
    const x = free.x;
    const y = free.y;
    return {
      free,
      freeIndex: best.freeIndex,
      allocW: best.allocW,
      allocH: best.allocH,
      orientation: best.orientation,
      x,
      y,
      score: best.score
    };
  }

  function commitPlacement(sheet, part, fit, options, guillotine) {
    const { x, y, orientation, allocW, allocH } = fit;
    const placed = {
      id: part.id,
      sourceId: part.sourceId,
      name: part.name || "Potongan",
      instance: part.instance,
      originalWidth: part.width,
      originalLength: part.length,
      width: orientation.w,
      length: orientation.h,
      rotated: orientation.rotated,
      grain: part.grain || "any",
      x: x + sheet.trim.left,
      y: y + sheet.trim.top,
      allocX: x,
      allocY: y,
      allocWidth: allocW,
      allocHeight: allocH,
      edgeBanding: part.edgeBanding || "",
      notes: part.notes || ""
    };
    sheet.placements.push(placed);

    if (guillotine) {
      const before = sheet.cuts.length;
      const cutX = x + orientation.w + options.kerf / 2;
      const cutY = y + orientation.h + options.kerf / 2;
      if (allocW < fit.free.w - EPS) {
        const reachesTop = fit.free.y + fit.free.h >= sheet.binHeight - EPS;
        const cutLength = Math.min(fit.free.h - (reachesTop ? options.kerf : 0), sheet.sheetLength - sheet.trim.top - y);
        sheet.cuts.push({ order: before + 1, axis: "vertical", x: cutX + sheet.trim.left, y: y + sheet.trim.top, length: cutLength, retained: "kanan", part: placed.name });
      }
      if (allocH < fit.free.h - EPS) {
        sheet.cuts.push({ order: sheet.cuts.length + 1, axis: "horizontal", x: x + sheet.trim.left, y: cutY + sheet.trim.top, length: orientation.w + options.kerf / 2, retained: "atas", part: placed.name });
      }
      sheet.freeRects = splitGuillotine(sheet.freeRects, fit.freeIndex, { x, y, w: allocW, h: allocH });
    } else {
      sheet.freeRects = splitMaxRects(sheet.freeRects, { x, y, w: allocW, h: allocH });
    }
    return placed;
  }

  function findReusableRectangles(sheet, minSize) {
    const candidates = sheet.freeRects.map((r) => {
      const width = r.w - (r.x + r.w >= sheet.binWidth - EPS ? sheet.kerf : 0);
      const height = r.h - (r.y + r.h >= sheet.binHeight - EPS ? sheet.kerf : 0);
      return {
        x: r.x + sheet.trim.left,
        y: r.y + sheet.trim.top,
        width: round(width),
        height: round(height)
  }
    }).filter((r) => r.width >= minSize && r.height >= minSize)
  .sort((a, b) => b.width * b.height - a.width * a.height);
    const selected = [];
    for (const candidate of candidates) {
  const box = { x: candidate.x, y: candidate.y, w: candidate.width, h: candidate.height };
  if (selected.some((other) => overlaps(box, { x: other.x, y: other.y, w: other.width, h: other.height }))) continue;
  selected.push(candidate);
    }
    return selected;
  }

  function validateLayout(sheets, expandedParts, options) {
    const seen = new Map();
    for (const sheet of sheets) {
      for (const p of sheet.placements) {
        if (p.x < sheet.trim.left - EPS || p.y < sheet.trim.top - EPS ||
          p.x + p.width > sheet.sheetWidth - sheet.trim.right + EPS ||
          p.y + p.length > sheet.sheetLength - sheet.trim.bottom + EPS) {
          throw new Error(`Validasi gagal: "${p.name}" berada di luar area sheet.`);
        }
        const key = p.id;
        seen.set(key, (seen.get(key) || 0) + 1);
      }
      for (let i = 0; i < sheet.placements.length; i++) {
        for (let j = i + 1; j < sheet.placements.length; j++) {
          const a = sheet.placements[i];
          const b = sheet.placements[j];
          if (overlaps({ x: a.x, y: a.y, w: a.width, h: a.length }, { x: b.x, y: b.y, w: b.width, h: b.length })) {
            throw new Error(`Validasi gagal: "${a.name}" bertumpuk dengan "${b.name}".`);
          }
          const allocA = { x: a.allocX, y: a.allocY, w: a.allocWidth, h: a.allocHeight };
          const allocB = { x: b.allocX, y: b.allocY, w: b.allocWidth, h: b.allocHeight };
          if (overlaps(allocA, allocB)) throw new Error("Validasi gagal: jarak kerf antar potongan tidak terpenuhi.");
        }
      }
    }
    for (const part of expandedParts) {
      if (seen.get(part.id) !== 1) throw new Error(`Validasi gagal: "${part.name}" hilang atau terduplikasi.`);
    }
    if (seen.size !== expandedParts.length) throw new Error("Validasi gagal: jumlah potongan pada hasil tidak sesuai.");
    return true;
  }

  function packTrial(parts, options, trial) {
    const sorted = parts.slice().sort((a, b) => partOrder(a, b, trial.order));
    const sheets = (options.remnants || []).map((remnant) => makeSheet(options, remnant));
    for (const part of sorted) {
      let chosen = null;
      for (const sheet of sheets) {
        const fit = findBestFit(sheet, part, options, trial.heuristic);
        if (!fit) continue;
        const score = fit.score;
        if (!chosen || compareScores(score, chosen.score) < 0) chosen = { sheet, fit, score };
      }
      if (!chosen) {
        const sheet = makeSheet(options);
        sheets.push(sheet);
        const fit = findBestFit(sheet, part, options, trial.heuristic);
        if (!fit) {
          throw new Error(`Potongan "${part.name}" (${part.width} × ${part.length} mm) tidak muat pada sheet ${sheet.usableWidth} × ${sheet.usableHeight} mm dengan kerf ${options.kerf} mm.`);
        }
        commitPlacement(sheet, part, fit, options, trial.guillotine);
      } else {
        commitPlacement(chosen.sheet, part, chosen.fit, options, trial.guillotine);
      }
    }
    return sheets.filter((sheet) => sheet.placements.length > 0);
  }

  function objective(result, mode) {
    const sheetCount = result.sheets.length;
    const waste = result.totals.unusableWaste + result.totals.kerfLoss;
    const rotated = result.sheets.reduce((sum, s) => sum + s.placements.filter((p) => p.rotated).length, 0);
    const distance = result.sheets.reduce((sum, s) => sum + s.placements.reduce((n, p) => n + p.x + p.y, 0), 0);
    if (mode === "waste") return [waste, sheetCount, rotated, distance];
    if (mode === "grain") return [rotated, sheetCount, waste, distance];
    if (mode === "balanced") return [sheetCount, waste, rotated, distance];
    if (mode === "guillotine") return [sheetCount, waste, rotated, distance];
    return [sheetCount, rotated, waste, distance];
  }

  function compareObjective(a, b, mode) {
    const aa = objective(a, mode);
    const bb = objective(b, mode);
    for (let i = 0; i < aa.length; i++) if (Math.abs(aa[i] - bb[i]) > EPS) return aa[i] - bb[i];
    return 0;
  }

  function finalize(sheets, parts, options) {
    validateLayout(sheets, parts, options);
    const minRemnant = Number(options.remnantMin ?? 200);
    let partArea = 0, kerfLoss = 0, usableArea = 0, trimLoss = 0;
    for (const sheet of sheets) {
      const sheetArea = sheet.sheetWidth * sheet.sheetLength;
      const trimmedArea = sheet.usableWidth * sheet.usableHeight;
      usableArea += trimmedArea;
      trimLoss += sheetArea - trimmedArea;
      const allocated = sheet.placements.reduce((sum, p) => {
        const physicalWidth = Math.min(p.allocWidth, sheet.usableWidth - p.allocX);
        const physicalHeight = Math.min(p.allocHeight, sheet.usableHeight - p.allocY);
        return sum + Math.max(0, physicalWidth) * Math.max(0, physicalHeight);
      }, 0);
      const actual = sheet.placements.reduce((sum, p) => sum + p.width * p.length, 0);
      partArea += actual;
      kerfLoss += allocated - actual;
      sheet.reusableRects = findReusableRectangles(sheet, minRemnant);
      sheet.reusableArea = sheet.reusableRects.reduce((sum, r) => sum + r.width * r.height, 0);
      sheet.unusableWaste = Math.max(0, trimmedArea - allocated - sheet.reusableArea);
      sheet.partArea = actual;
      sheet.kerfLoss = allocated - actual;
    }
    const sheetArea = sheets.reduce((sum, s) => sum + s.sheetWidth * s.sheetLength, 0);
    const remnantArea = sheets.reduce((sum, s) => sum + s.reusableArea, 0);
    const unusableWaste = sheets.reduce((sum, s) => sum + s.unusableWaste, 0);
    const trimTotal = trimLoss;
    const purchasedSheets = sheets.filter((s) => s.source === "stock").length;
    const remnantSheets = sheets.filter((s) => s.source === "remnant").length;
    return {
      sheets,
      totals: {
        partArea: round(partArea),
        sheetArea: round(sheetArea),
        usableArea: round(usableArea),
        trimLoss: round(trimTotal),
        kerfLoss: round(kerfLoss),
        reusableRemnant: round(remnantArea),
        unusableWaste: round(unusableWaste),
        utilization: usableArea ? round(partArea / usableArea * 100) : 0,
        purchasedSheets,
        remnantSheets,
        totalSheets: sheets.length,
        estimatedCost: round(purchasedSheets * Number(options.price || 0))
      },
      kerf: options.kerf,
      mode: options.mode
    };
  }

  function optimize(parts, rawOptions) {
    const options = normalizeOptions(rawOptions || {});
    const expanded = expandParts(parts);
    for (const p of expanded) {
      const fits = orientations(p, options.kerf).some((o) =>
        o.w + options.kerf <= options.binWidth + EPS && o.h + options.kerf <= options.binHeight + EPS);
      if (!fits) throw new Error(`Potongan "${p.name}" (${p.width} × ${p.length} mm) tidak muat pada area bersih ${options.usableWidth} × ${options.usableHeight} mm.`);
    }

    const trials = options.mode === "guillotine"
      ? [
          { heuristic: "short-side", order: "area", guillotine: true },
          { heuristic: "area", order: "long-side", guillotine: true },
          { heuristic: "bottom-left", order: "short-side", guillotine: true },
          { heuristic: "long-side", order: "area", guillotine: true }
        ]
      : [
          { heuristic: "short-side", order: "area", guillotine: false },
          { heuristic: "area", order: "long-side", guillotine: false },
          { heuristic: "bottom-left", order: "short-side", guillotine: false },
          { heuristic: "long-side", order: "area", guillotine: false },
          { heuristic: "short-side", order: "long-side", guillotine: false }
        ];
    let best = null;
    for (const trial of trials) {
      const sheets = packTrial(expanded, options, trial);
      const candidate = finalize(sheets, expanded, options);
      candidate.algorithm = trial.guillotine ? "Guillotine" : "MaxRects";
      if (!best || compareObjective(candidate, best, options.mode) < 0) best = candidate;
    }
    best.validation = { valid: true, partsPlaced: expanded.length, partsExpected: expanded.length };
    best.sheets.forEach((sheet, i) => {
      sheet.number = i + 1;
      sheet.reusableRects = sheet.reusableRects.map((r, index) => ({ ...r, id: `rem-${sheet.number}-${index + 1}` }));
    });
    return best;
  }

  root.CutOptimizer = { optimize, validateLayout, expandParts };
})(typeof globalThis !== "undefined" ? globalThis : window);
