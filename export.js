(function (root) {
  "use strict";

  function download(name, contents, type) {
    const blob = new Blob([contents], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function csvCell(value) {
    const text = String(value ?? "");
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function partsCsv(project) {
    const rows = [["Nama potongan", "Material ID", "Tebal (mm)", "Panjang (mm)", "Lebar (mm)", "Jumlah", "Serat", "Rotasi", "Edgebanding", "Tebal edging (mm)", "Catatan"]];
    for (const part of project.parts || []) {
      rows.push([part.name, part.materialId, part.thickness, part.length, part.width, part.quantity, part.grain, part.rotationAllowed ? "Ya" : "Tidak", part.edgeBanding, part.edgeBandingThickness, part.notes]);
    }
    return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  }

  function escapeXml(text) {
    return String(text ?? "").replace(/[<>&'"]/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[char]);
  }

  function sheetSvg(sheet, scale = 1) {
    const width = sheet.sheetWidth;
    const height = sheet.sheetLength;
    const colors = ["#c6f36b", "#70aaff", "#62d6c6", "#f0ad64", "#db95ff", "#ff8e9b", "#83d3f0"];
    const rects = (sheet.placements || []).map((p, index) => {
      const color = colors[index % colors.length];
      const label = `${escapeXml(p.name)} · ${p.width}×${p.length}`;
      const fontSize = Math.max(12, Math.min(20, Math.min(p.width, p.length) / 8));
      const vertical = (p.grain === "vertical" || p.grain === "fixed") !== Boolean(p.rotated);
      const ax = p.x + p.width / 2, ay = p.y + p.length / 2;
      const dx = vertical ? 0 : Math.min(p.width * .2, p.length * .2);
      const dy = vertical ? Math.min(p.length * .2, p.width * .2) : 0;
      const grain = p.grain === "any" ? "" : `<path d="M ${ax - dx} ${ay + dy} L ${ax + dx} ${ay - dy} M ${ax + dx} ${ay - dy} l ${-dx * .25} ${dy * .45} m ${dx * .25} ${-dy * .45} l ${-dx * .25} ${-dy * .45}" stroke="#e9f0f3" stroke-width="${Math.max(3, fontSize / 3)}" fill="none" opacity=".8"/>`;
      return `<g><rect x="${p.x}" y="${p.y}" width="${p.width}" height="${p.length}" rx="7" fill="${color}" fill-opacity=".72" stroke="${color}" stroke-width="3"/><text x="${p.x + p.width / 2}" y="${p.y + p.length / 2}" text-anchor="middle" dominant-baseline="middle" fill="#152019" font-family="Arial,sans-serif" font-size="${fontSize}" font-weight="700">${label}</text>${grain}</g>`;
    }).join("");
    const cuts = (sheet.cuts || []).map((cut) => cut.axis === "vertical"
      ? `<line x1="${cut.x}" y1="${cut.y}" x2="${cut.x}" y2="${cut.y + cut.length}" stroke="#fa797c" stroke-width="2" stroke-dasharray="10 7" opacity=".8"/>`
      : `<line x1="${cut.x}" y1="${cut.y}" x2="${cut.x + cut.length}" y2="${cut.y}" stroke="#fa797c" stroke-width="2" stroke-dasharray="10 7" opacity=".8"/>`).join("");
    const fitScale = scale || 1;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width * fitScale}" height="${height * fitScale}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="#111a23"/><rect x="${sheet.trim.left || 0}" y="${sheet.trim.top || 0}" width="${sheet.usableWidth}" height="${sheet.usableHeight}" fill="none" stroke="#94a2a9" stroke-width="2" stroke-dasharray="12 8"/>${rects}${cuts}<text x="16" y="28" fill="#e9f0f3" font-family="Arial,sans-serif" font-size="20">${escapeXml(sheet.material)} · ${width} × ${height} mm · Sheet ${sheet.number}</text></svg>`;
  }

  function saveFile(name, content, type) {
    download(name, content, type);
  }

  root.CutExport = {
    download,
    partsCsv,
    sheetSvg,
    saveJson(project) {
      download(`elcarlotcut-pro-${safeName(project.name)}.json`, JSON.stringify(project, null, 2), "application/json");
    },
    saveCsv(project) {
      download(`elcarlotcut-pro-${safeName(project.name)}-cutlist.csv`, partsCsv(project), "text/csv;charset=utf-8");
    },
    saveSvg(sheet) {
      download(`elcarlotcut-pro-${safeName(sheet.material)}-sheet-${sheet.number}.svg`, sheetSvg(sheet, 1), "image/svg+xml");
    },
    savePng(canvas, name) {
      canvas.toBlob((blob) => {
        if (!blob) throw new Error("Diagram tidak dapat diubah menjadi PNG.");
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${safeName(name)}.png`;
        link.click();
        URL.revokeObjectURL(url);
      });
    },
    print() {
      root.print();
    },
    printReport(project) {
      const result = project.results;
      const parts = (project.parts || []).map((part) => `<tr><td>${escapeXml(part.name)}</td><td>${escapeXml(part.materialId)}</td><td>${part.length} × ${part.width} mm</td><td>${part.quantity}</td><td>${escapeXml(part.grain || "any")}</td></tr>`).join("");
      const sheets = (result?.sheets || []).map((sheet) => `<section class="sheet"><h2>Sheet ${sheet.number} · ${escapeXml(sheet.material)} · ${sheet.sheetWidth} × ${sheet.sheetLength} mm</h2><p>${sheet.placements.length} parts · ${sheet.source === "remnant" ? "Remnant" : "Sheet baru"} · Kerf ${sheet.kerf} mm</p>${sheetSvg(sheet)}</section>`).join("");
      const report = `<html><head><meta charset="utf-8"><title>${escapeXml(project.name)} — ElcarlotCUT PRO</title><style>
        body{font:12px Arial,sans-serif;color:#172019;margin:28px}h1{font-size:24px;margin:0 0 4px}h2{font-size:15px;margin:18px 0 5px}p{color:#53615b;margin:4px 0 12px}.meta{display:flex;gap:25px;margin:14px 0 20px}.meta span{display:block;color:#69766f;font-size:10px;margin-bottom:3px}table{width:100%;border-collapse:collapse;font-size:10px}th,td{text-align:left;padding:7px;border-bottom:1px solid #d8ded9}th{background:#edf1ed;text-transform:uppercase;font-size:9px}.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:14px 0}.summary div{border:1px solid #d8ded9;padding:9px}.summary small{display:block;color:#69766f}.summary strong{display:block;margin-top:3px}.sheet{page-break-before:always}.sheet svg{width:min(100%,760px);height:auto;max-height:75vh;object-fit:contain;border:1px solid #cbd4ce}.notes{white-space:pre-wrap}@media print{body{margin:14mm}.sheet svg{max-height:240mm}}
        </style></head><body><h1>ElcarlotCUT PRO</h1><p>Furniture Cutting System</p><div class="meta"><div><span>PROYEK</span><strong>${escapeXml(project.name)}</strong></div><div><span>PELANGGAN</span><strong>${escapeXml(project.customer || "—")}</strong></div><div><span>TANGGAL</span><strong>${escapeXml(project.date || "—")}</strong></div></div>
        <h2>Daftar potong</h2><table><thead><tr><th>Nama</th><th>Material ID</th><th>Ukuran</th><th>Qty</th><th>Serat</th></tr></thead><tbody>${parts}</tbody></table>
        ${result ? `<h2>Ringkasan optimasi</h2><div class="summary"><div><small>Total sheet</small><strong>${result.totals.totalSheets}</strong></div><div><small>Area sheet</small><strong>${Math.round(result.totals.sheetArea / 1e6 * 100) / 100} m²</strong></div><div><small>Area parts</small><strong>${Math.round(result.totals.partArea / 1e6 * 100) / 100} m²</strong></div><div><small>Efisiensi</small><strong>${Math.round(result.totals.utilization * 10) / 10}%</strong></div><div><small>Kerf loss</small><strong>${Math.round(result.totals.kerfLoss / 1e6 * 100) / 100} m²</strong></div><div><small>Trim loss</small><strong>${Math.round(result.totals.trimLoss / 1e6 * 100) / 100} m²</strong></div><div><small>Remnant reusable</small><strong>${Math.round(result.totals.reusableRemnant / 1e6 * 100) / 100} m²</strong></div><div><small>Unusable waste</small><strong>${Math.round(result.totals.unusableWaste / 1e6 * 100) / 100} m²</strong></div></div>${sheets}` : "<p>Belum ada hasil optimasi tersimpan.</p>"}
        ${project.notes ? `<h2>Catatan</h2><p class="notes">${escapeXml(project.notes)}</p>` : ""}<script>window.onload=()=>window.print()</script></body></html>`;
      const popup = root.open("", "_blank");
      if (!popup) throw new Error("Popup diblokir browser. Izinkan popup untuk mencetak laporan.");
      popup.document.open();
      popup.document.write(report);
      popup.document.close();
    },
    saveFile
  };

  function safeName(name) {
    return String(name || "elcarlotcut-pro").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "") || "elcarlotcut-pro";
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
