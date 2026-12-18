(function () {
  "use strict";

  const store = window.CutStorage;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const num = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  const state = store.get();
  let page = "dashboard";
  let lastResults = null;
  let activeSheet = 0;
  let diagramZoom = 1;
  let diagramPan = { x: 0, y: 0 };
  let dragState = null;
  let installPrompt = null;
  let optimizationWorker = null;

  const pageTitles = {
    dashboard: "Dashboard", project: "Proyek baru", cutlist: "Daftar potong", optimizer: "Sheet optimizer",
    diagram: "Diagram potong", materials: "Material", remnants: "Sisa material", history: "Riwayat proyek",
    reports: "Laporan & ekspor", settings: "Pengaturan"
  };

  function toast(message, error = false) {
    const item = document.createElement("div");
    item.className = `toast${error ? " error" : ""}`;
    item.textContent = message;
    $("#toastRegion").append(item);
    setTimeout(() => item.remove(), 3400);
  }

  function persist(mutator) {
    try {
      store.update(mutator);
      Object.assign(state, store.get());
      $("#remnantCount").textContent = state.remnants.length;
      return true;
    } catch (error) {
      toast(error.message, true);
      return false;
    }
  }

  function activeProject() {
    return state.projects.find((project) => project.id === state.currentProjectId) || null;
  }

  function saveProject(project, makeCurrent = true) {
    const existingIndex = state.projects.findIndex((item) => item.id === project.id);
    project.updatedAt = new Date().toISOString();
    persist((data) => {
      if (existingIndex < 0) data.projects.unshift(project);
      else data.projects[existingIndex] = project;
      if (makeCurrent) data.currentProjectId = project.id;
    });
  }

  function currentProjectOrCreate() {
    let project = activeProject();
    if (!project) {
      project = {
        id: store.uid("PRJ"),
        name: "Proyek tanpa nama",
        customer: "",
        date: new Date().toISOString().slice(0, 10),
        notes: "",
        parts: [],
        results: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      saveProject(project);
    }
    return project;
  }

  function newProject() {
    const project = {
      id: store.uid("PRJ"),
      name: "",
      customer: "",
      date: new Date().toISOString().slice(0, 10),
      notes: "",
      parts: [],
      results: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    saveProject(project);
    navigate("project");
    toast("Proyek baru dibuat. Lengkapi detailnya untuk mulai.");
  }

  function materialById(id) {
    return state.materials.find((material) => material.id === id);
  }

  function formatArea(mm2) {
    const m2 = num(mm2) / 1e6;
    return `${m2.toLocaleString("id-ID", { maximumFractionDigits: 2 })} m²`;
  }

  function formatNumber(value, digits = 0) {
    return num(value).toLocaleString("id-ID", { maximumFractionDigits: digits });
  }

  function allProjectStats() {
    const projects = state.projects;
    const results = projects.map((project) => project.results).filter(Boolean);
    const sheets = results.reduce((sum, result) => sum + num(result.totals?.totalSheets), 0);
    const area = results.reduce((sum, result) => sum + num(result.totals?.sheetArea), 0);
    const used = results.reduce((sum, result) => sum + num(result.totals?.partArea), 0);
    const waste = results.reduce((sum, result) => sum + num(result.totals?.unusableWaste) + num(result.totals?.kerfLoss) + num(result.totals?.trimLoss), 0);
    const efficiency = area ? used / area * 100 : 0;
    return { projects: projects.length, sheets, area, used, waste, efficiency, remnants: state.remnants.length };
  }

  function navActive() {
    $$(".side-nav [data-nav]").forEach((link) => link.classList.toggle("active", link.dataset.nav === page));
    $("#pageCrumb").textContent = pageTitles[page] || "Dashboard";
    $("#sidebar").classList.remove("open");
  }

  function navigate(next) {
    page = pageTitles[next] ? next : "dashboard";
    if (location.hash !== `#${page}`) history.replaceState(null, "", `#${page}`);
    navActive();
    render();
  }

  function emptyState(title, message, action = "") {
    return `<div class="empty-state"><strong>${escapeHtml(title)}</strong>${escapeHtml(message)}${action ? `<div style="margin-top:13px">${action}</div>` : ""}</div>`;
  }

  function heading(eyebrow, title, description, actions = "") {
    return `<div class="page-heading"><div><p class="eyebrow">${escapeHtml(eyebrow)}</p><h1>${escapeHtml(title)}</h1><p class="subheading">${escapeHtml(description)}</p></div><div class="heading-actions">${actions}</div></div>`;
  }

  function renderDashboard() {
    const stats = allProjectStats();
    const latest = state.projects.slice(0, 5);
    const actions = `<button class="button button-primary" data-action="new-project"><span>＋</span> Proyek baru</button>`;
    return `${heading("PRODUCTION OVERVIEW", "Ringkasan workshop", "Pantau kebutuhan material dan efisiensi produksi Anda.", actions)}
      <div class="stat-grid">
        <article class="card stat-card"><div class="stat-label">Total proyek <span class="stat-icon">◷</span></div><strong class="stat-value">${formatNumber(stats.projects)}<span class="stat-unit">proyek</span></strong><div class="stat-foot">Seluruh proyek tersimpan lokal</div></article>
        <article class="card stat-card"><div class="stat-label">Kebutuhan lembar <span class="stat-icon">▦</span></div><strong class="stat-value stat-blue">${formatNumber(stats.sheets)}<span class="stat-unit">sheet</span></strong><div class="stat-foot">Dari hasil optimasi tersimpan</div></article>
        <article class="card stat-card"><div class="stat-label">Area material <span class="stat-icon">▧</span></div><strong class="stat-value stat-cyan">${formatArea(stats.area)}</strong><div class="stat-foot">Total sheet yang diproses</div></article>
        <article class="card stat-card"><div class="stat-label">Sisa tersimpan <span class="stat-icon">◫</span></div><strong class="stat-value stat-orange">${formatNumber(stats.remnants)}<span class="stat-unit">remnant</span></strong><div class="stat-foot">Siap dipakai pada proyek berikutnya</div></article>
      </div>
      <div class="dashboard-grid">
        <section class="card utilization-card"><div class="card-heading"><div><h2>Efisiensi pemotongan</h2><p>Agregat hasil optimasi proyek yang tersimpan</p></div><span class="badge">CUT YIELD</span></div>
          <div class="utilization-content"><div class="ring-chart" style="--progress:${Math.min(100, stats.efficiency) * 3.6}deg"><div class="ring-copy"><strong>${formatNumber(stats.efficiency, 1)}%</strong><small>PART YIELD</small></div></div>
            <div class="legend"><div class="legend-item"><span class="legend-dot" style="background:var(--accent)"></span>Material terpakai<strong>${formatArea(stats.used)}</strong></div><div class="legend-item"><span class="legend-dot" style="background:#f0ad64"></span>Area sisa & limbah<strong>${formatArea(stats.waste)}</strong></div><div class="legend-item"><span class="legend-dot" style="background:#46545e"></span>Stok lembar<strong>${formatNumber(state.materials.reduce((sum, item) => sum + num(item.stock), 0))}</strong></div></div></div>
        </section>
        <section class="card"><div class="card-heading"><div><h2>Akses cepat</h2><p>Mulai pekerjaan produksi Anda</p></div></div>
          <div class="quick-actions"><button class="quick-action" data-action="new-project"><span class="quick-action-icon">＋</span><span>Proyek baru<small>Buat daftar potong</small></span></button><button class="quick-action" data-nav="materials"><span class="quick-action-icon">▦</span><span>Material<small>Kelola stok sheet</small></span></button><button class="quick-action" data-nav="optimizer"><span class="quick-action-icon">◈</span><span>Optimasi<small>Susun layout sheet</small></span></button><button class="quick-action" data-nav="remnants"><span class="quick-action-icon">◫</span><span>Sisa material<small>${state.remnants.length} remnant siap pakai</small></span></button></div>
        </section>
      </div>
      <div class="lower-grid">
        <section class="card"><div class="card-heading"><div><h2>Proyek terkini</h2><p>Perbarui dan lanjutkan pekerjaan Anda</p></div><button class="text-button" data-nav="history">Lihat semua →</button></div>
          ${latest.length ? `<div class="table-wrap"><table><thead><tr><th>Nama proyek</th><th>Pelanggan</th><th>Tanggal</th><th>Sheet</th><th>Status</th></tr></thead><tbody>${latest.map((project) => `<tr data-action="open-project" data-id="${escapeHtml(project.id)}"><td><strong>${escapeHtml(project.name || "Tanpa nama")}</strong></td><td>${escapeHtml(project.customer || "—")}</td><td class="mono">${escapeHtml(project.date || "—")}</td><td class="mono">${project.results?.totals?.totalSheets ?? "—"}</td><td><span class="badge ${project.results ? "" : "badge-muted"}">${project.results ? "OPTIMIZED" : "DRAFT"}</span></td></tr>`).join("")}</tbody></table></div>` : emptyState("Belum ada proyek", "Buat proyek pertama untuk mulai menghitung kebutuhan sheet.", `<button class="button button-primary button-small" data-action="new-project">＋ Buat proyek</button>`)}
        </section>
        <section class="card"><div class="card-heading"><div><h2>Ringkasan material</h2><p>Stok lembar baru di workshop</p></div><button class="text-button" data-nav="materials">Kelola →</button></div>
          <div class="card-body">${state.materials.slice(0, 4).map((material) => `<div class="settings-row"><div><strong>${escapeHtml(material.name)} · ${material.thickness} mm</strong><small>${material.sheetWidth} × ${material.sheetLength} mm</small></div><span class="badge ${material.stock <= material.lowStock ? "badge-orange" : ""}">${material.stock} lembar</span></div>`).join("") || emptyState("Belum ada material", "Tambahkan material sheet pada inventaris.")}</div>
        </section>
      </div>`;
  }

  function renderProject() {
    const project = activeProject() || { id: "", name: "", customer: "", date: new Date().toISOString().slice(0, 10), notes: "" };
    const actions = `${project.id ? `<button class="button button-secondary" data-nav="cutlist">Lanjut ke daftar potong →</button>` : ""}`;
    return `${heading("PROJECT SETUP", project.id ? "Detail proyek" : "Proyek baru", "Simpan informasi pekerjaan sebelum menambahkan daftar potong.", actions)}
      <form class="card" id="projectForm" data-project-id="${escapeHtml(project.id)}">
        <div class="form-section"><div class="form-section-title"><h3>Informasi proyek</h3><span>Auto-save setelah disimpan</span></div>
          <div class="project-meta"><div class="field"><label for="projectName">Nama proyek *</label><input id="projectName" name="name" required maxlength="100" placeholder="Contoh: Lemari pakaian utama" value="${escapeHtml(project.name)}"></div>
            <div class="field"><label for="projectCustomer">Nama pelanggan</label><input id="projectCustomer" name="customer" maxlength="100" placeholder="Nama pelanggan" value="${escapeHtml(project.customer)}"></div>
            <div class="field"><label for="projectDate">Tanggal proyek</label><input id="projectDate" name="date" type="date" value="${escapeHtml(project.date)}"></div>
            <div class="field field-full"><label for="projectNotes">Catatan produksi</label><textarea id="projectNotes" name="notes" placeholder="Catatan untuk operator atau tim produksi">${escapeHtml(project.notes)}</textarea></div>
          </div>
        </div>
        <div class="form-section"><div class="form-section-title"><h3>Material tersedia</h3><span>${state.materials.length} tipe material</span></div>
          <p class="subheading">Setiap baris daftar potong memilih material dan ketebalan tertentu. Material dari ketebalan berbeda akan dioptimasi pada sheet terpisah.</p>
          <div class="section-spacer toolbar"><button class="button button-primary" type="submit">Simpan detail proyek</button><button class="button button-secondary" type="button" data-nav="cutlist">Buka daftar potong</button></div>
        </div>
      </form>`;
  }

  function materialOptions(selected) {
    return state.materials.map((material) => `<option value="${escapeHtml(material.id)}" ${material.id === selected ? "selected" : ""}>${escapeHtml(material.name)} · ${material.thickness} mm (${material.sheetWidth}×${material.sheetLength})</option>`).join("");
  }

  function ensureProject() {
    const project = activeProject();
    if (!project) {
      return `<section class="card">${emptyState("Pilih proyek terlebih dahulu", "Daftar potong disimpan di dalam proyek.", `<button class="button button-primary button-small" data-action="new-project">＋ Buat proyek</button>`)}</section>`;
    }
    return "";
  }

  function renderCutlist() {
    const project = activeProject();
    if (!project) return `${heading("CUT LIST", "Daftar potong", "Kelola komponen yang akan diproduksi.")}${ensureProject()}`;
    const parts = project.parts || [];
    const total = parts.reduce((sum, part) => sum + num(part.width) * num(part.length) * num(part.quantity), 0);
    const actions = `<button class="button button-secondary" data-action="import-cutlist">⇧ Import CSV</button><button class="button button-secondary" data-action="export-csv">↓ Ekspor CSV</button><button class="button button-primary" data-action="add-part">＋ Tambah potongan</button>`;
    return `${heading("CUT LIST · " + (project.name || "DRAFT"), "Daftar potong", "Dimensi aktual dalam mm. Setiap material dan ketebalan diproses terpisah.", actions)}
      <div class="material-banner"><div><strong>${escapeHtml(project.name || "Proyek tanpa nama")}</strong><small>${escapeHtml(project.customer || "Pelanggan belum ditentukan")} · ${parts.length} jenis part · Area total ${formatArea(total)}</small></div><button class="button button-secondary button-small" data-nav="project">Edit proyek</button></div>
      <section class="card"><div class="card-heading"><div><h2>Komponen produksi</h2><p>Paste dari Excel juga didukung: salin baris/kolom lalu tekan Ctrl+V pada tabel.</p></div><span class="badge">${parts.reduce((sum, p) => sum + num(p.quantity), 0)} TOTAL PART</span></div>
        <div class="table-wrap" id="cutlistPasteTarget"><table class="cutlist-table"><thead><tr><th>Nama part</th><th>Material · tebal</th><th>Panjang</th><th>Lebar</th><th>Qty</th><th>Arah serat</th><th>Rotasi</th><th>Edgebanding</th><th>Tebal edging</th><th>Catatan</th><th></th></tr></thead><tbody id="cutlistRows">${parts.length ? parts.map((part) => `<tr data-part-id="${escapeHtml(part.id)}">
          <td><input class="table-input part-field" data-key="name" aria-label="Nama part" value="${escapeHtml(part.name)}"></td>
          <td><select class="table-input part-field" data-key="materialId" aria-label="Material">${materialOptions(part.materialId)}</select></td>
          <td><input class="table-input number part-field" data-key="length" type="number" min="1" step="1" aria-label="Panjang" value="${escapeHtml(part.length)}"></td>
          <td><input class="table-input number part-field" data-key="width" type="number" min="1" step="1" aria-label="Lebar" value="${escapeHtml(part.width)}"></td>
          <td><input class="table-input short part-field" data-key="quantity" type="number" min="1" step="1" aria-label="Jumlah" value="${escapeHtml(part.quantity)}"></td>
          <td><select class="table-input part-field" data-key="grain" aria-label="Arah serat"><option value="vertical" ${part.grain === "vertical" ? "selected" : ""}>Vertikal</option><option value="horizontal" ${part.grain === "horizontal" ? "selected" : ""}>Horizontal</option><option value="any" ${!part.grain || part.grain === "any" ? "selected" : ""}>Bebas</option><option value="fixed" ${part.grain === "fixed" ? "selected" : ""}>Tetap</option></select></td>
          <td><input type="checkbox" class="part-field" data-key="rotationAllowed" aria-label="Rotasi diizinkan" ${part.rotationAllowed ? "checked" : ""}></td>
          <td><input class="table-input part-field" aria-label="Edgebanding" value="${escapeHtml(part.edgeBanding || "")}" data-key="edgeBanding"></td>
          <td><input class="table-input short part-field" aria-label="Tebal edging" type="number" min="0" step=".1" value="${escapeHtml(part.edgeBandingThickness || 0)}" data-key="edgeBandingThickness"></td>
          <td><input class="table-input part-field" aria-label="Catatan" value="${escapeHtml(part.notes || "")}" data-key="notes"></td>
          <td><button class="delete-row" title="Duplikasi" data-action="duplicate-part" data-id="${escapeHtml(part.id)}">⧉</button><button class="delete-row" title="Hapus" data-action="delete-part" data-id="${escapeHtml(part.id)}">×</button></td>
        </tr>`).join("") : `        <tr><td colspan="11">${emptyState("Daftar potong masih kosong", "Tambahkan komponen atau impor daftar dari CSV.")}</td></tr>`}</tbody></table></div>
        <div class="card-heading"><span class="muted" style="font-size:10px">Area bruto part: <strong class="mono">${formatArea(total)}</strong></span><div class="toolbar"><button class="button button-secondary button-small" data-action="add-part">＋ Baris</button><button class="button button-primary button-small" data-nav="optimizer">Lanjut optimasi →</button></div></div>
      </section>`;
  }

  function renderOptimizer() {
    const project = activeProject();
    if (!project) return `${heading("NESTING ENGINE", "Sheet optimizer", "Optimasi geometri aktual dengan kerf, trim, dan sisa sheet.")}${ensureProject()}`;
    const result = project.results;
    const modes = [
      ["balanced", "Balanced optimization", "Minimalkan sheet terlebih dahulu, lalu bandingkan waste dan rotasi."],
      ["sheets", "Minimum sheets", "Prioritaskan jumlah sheet paling sedikit."],
      ["waste", "Minimum waste", "Prioritaskan sisa dan kerugian kerf paling kecil."],
      ["grain", "Grain direction priority", "Utamakan orientasi asli saat beberapa layout setara."],
      ["guillotine", "Guillotine cutting", "Bagi ruang melalui potongan lurus bertahap yang dapat dijalankan."]
    ];
    const actions = `<button class="button button-secondary" data-nav="cutlist">← Edit cut list</button><button class="button button-primary" data-action="run-optimizer">◈ Jalankan optimasi</button>`;
    return `${heading("NESTING ENGINE", "Sheet optimizer", "MaxRects dan Guillotine dibandingkan pada orientasi, urutan, dan strategi penempatan yang berbeda.", actions)}
      <div class="metric-strip"><div class="metric"><small>Komponen</small><strong>${project.parts.reduce((sum, p) => sum + num(p.quantity), 0)}</strong></div><div class="metric"><small>Jenis material</small><strong>${new Set(project.parts.map((p) => p.materialId)).size}</strong></div><div class="metric"><small>Area parts</small><strong>${formatArea(project.parts.reduce((sum, p) => sum + num(p.width) * num(p.length) * num(p.quantity), 0))}</strong></div><div class="metric"><small>Status</small><strong class="${result ? "stat-accent" : "stat-orange"}">${result ? "TEROPTIMASI" : "MENUNGGU"}</strong></div></div>
      <div class="optimizer-layout">
        <section class="card"><div class="card-heading"><div><h2>Parameter optimasi</h2><p>Ukuran sheet diambil dari inventaris material</p></div></div><div class="card-body settings-list">
          <div class="field"><label for="optimizationMode">Mode optimasi</label><select id="optimizationMode">${modes.map(([value, name]) => `<option value="${value}" ${state.settings.mode === value ? "selected" : ""}>${name}</option>`).join("")}</select><small class="option-description">${modes.find(([value]) => value === state.settings.mode)?.[2] || modes[0][2]}</small></div>
          <div class="field"><label for="optimizationKerf">Kerf mata gergaji (mm)</label><input type="number" id="optimizationKerf" min="0" max="25" step=".1" value="${escapeHtml(state.settings.kerf)}"></div>
          <div class="field"><label>Trim allowance (mm)</label><div class="form-grid cols-4"><input class="table-input trim-value" aria-label="Atas" data-side="top" type="number" min="0" value="${escapeHtml(state.settings.trimTop)}" placeholder="Atas"><input class="table-input trim-value" aria-label="Bawah" data-side="bottom" type="number" min="0" value="${escapeHtml(state.settings.trimBottom)}" placeholder="Bawah"><input class="table-input trim-value" aria-label="Kiri" data-side="left" type="number" min="0" value="${escapeHtml(state.settings.trimLeft)}" placeholder="Kiri"><input class="table-input trim-value" aria-label="Kanan" data-side="right" type="number" min="0" value="${escapeHtml(state.settings.trimRight)}" placeholder="Kanan"></div></div>
          <div class="field"><label for="minimumRemnant">Ukuran minimum sisa (mm)</label><input type="number" id="minimumRemnant" min="0" step="10" value="${escapeHtml(state.settings.remnantMin)}"><small class="option-description">Remnant hanya disimpan bila kedua sisi memenuhi ukuran minimum.</small></div>
          <button class="button button-primary" data-action="run-optimizer">◈ Optimasi sekarang</button>
          <button class="button button-secondary" data-action="cancel-optimizer" hidden>Batalkan</button>
          <div id="optimizerProgress" hidden><div class="progress-track"><span id="progressBar"></span></div><small class="option-description" id="progressLabel">Menyiapkan layout...</small></div>
        </div></section>
        <section class="card"><div class="card-heading"><div><h2>Hasil layout</h2><p>${result ? `${result.totals.totalSheets} sheet · ${result.validation.partsPlaced} part tervalidasi` : "Hasil terbaik dari strategi packing geometri aktual"}</p></div>${result ? `<span class="badge">${escapeHtml(result.algorithm || "MaxRects")}</span>` : ""}</div>
          ${result ? `<div class="card-body"><div class="form-grid cols-3"><div class="metric"><small>Jumlah sheet</small><strong>${result.totals.totalSheets}</strong></div><div class="metric"><small>Utilisasi part / usable area</small><strong>${formatNumber(result.totals.utilization, 1)}%</strong></div><div class="metric"><small>Validasi</small><strong class="stat-accent">✓ LOLOS</strong></div></div>
            <div class="section-spacer alert"><span>ⓘ</span><span>Kerf dimodelkan sebagai ruang clearance antar part. Layout dijamin tidak tumpang tindih; area sisa diekstrak sebagai persegi panjang bebas yang terverifikasi.</span></div>
            <div class="toolbar section-spacer"><button class="button button-secondary button-small" data-nav="diagram">Lihat diagram</button><button class="button button-primary button-small" data-action="save-result">Simpan hasil & catat stok</button></div>
          </div>` : emptyState("Belum ada hasil optimasi", "Jalankan optimizer untuk menghasilkan susunan potongan nyata.", `<button class="button button-primary button-small" data-action="run-optimizer">Optimasi sekarang</button>`)}
        </section>
      </div>
      ${result ? renderResultTable(result) : ""}`;
  }

  function renderResultTable(result) {
    return `<section class="card section-spacer"><div class="card-heading"><div><h2>Rincian material per sheet</h2><p>Area kerf, trim, sisa reusable, dan limbah dipisahkan</p></div></div><div class="table-wrap"><table><thead><tr><th>Sheet</th><th>Ukuran</th><th>Sumber</th><th>Parts</th><th>Kerf loss</th><th>Remnant</th><th>Unusable waste</th></tr></thead><tbody>${result.sheets.map((sheet) => `<tr><td class="mono">#${sheet.number}</td><td class="mono">${sheet.sheetWidth} × ${sheet.sheetLength} mm</td><td><span class="badge ${sheet.source === "remnant" ? "badge-blue" : ""}">${sheet.source === "remnant" ? "REMNANT" : "STOK BARU"}</span></td><td>${sheet.placements.length}</td><td>${formatArea(sheet.kerfLoss)}</td><td>${formatArea(sheet.reusableArea)}</td><td>${formatArea(sheet.unusableWaste)}</td></tr>`).join("")}</tbody></table></div></section>`;
  }

  function renderDiagram() {
    const project = activeProject();
    const result = project?.results;
    if (!result?.sheets?.length) return `${heading("CUTTING DIAGRAM", "Diagram potong", "Layout skala aktual dari hasil optimasi.")}<section class="card">${emptyState("Belum ada diagram", "Jalankan optimasi dan simpan hasil terlebih dahulu.", `<button class="button button-primary button-small" data-nav="optimizer">Buka optimizer</button>`)}</section>`;
    activeSheet = Math.min(activeSheet, result.sheets.length - 1);
    const sheet = result.sheets[activeSheet];
    return `${heading("CUTTING DIAGRAM", "Layout material", `${escapeHtml(project.name)} · ${result.sheets.length} sheet tervalidasi`, `<button class="button button-secondary" data-action="print">⎙ Cetak</button><button class="button button-secondary" data-action="save-svg">↓ SVG</button><button class="button button-primary" data-action="save-png">↓ PNG</button>`)}
      <section class="card">
        <div class="diagram-toolbar"><div class="diagram-toolbar-group"><span class="badge">SHEET ${sheet.number} / ${result.sheets.length}</span><span class="mono muted">${sheet.sheetWidth} × ${sheet.sheetLength} mm</span></div>
          <div class="diagram-toolbar-group"><button class="icon-button" data-action="zoom-out" title="Zoom out">−</button><button class="button button-secondary button-small" data-action="fit-diagram">Fit</button><button class="icon-button" data-action="zoom-in" title="Zoom in">＋</button></div>
        </div>
        <div class="diagram-canvas-wrap" id="diagramWrap"><canvas class="diagram-canvas" id="diagramCanvas" aria-label="Diagram sheet hasil optimasi"></canvas></div>
        <div class="sheet-tabs">${result.sheets.map((item, index) => `<button class="sheet-tab ${index === activeSheet ? "active" : ""}" data-action="select-sheet" data-index="${index}">${item.source === "remnant" ? "R" : "S"}${item.number} · ${item.placements.length} part</button>`).join("")}</div>
        <div class="optimizer-notes"><strong>Legenda:</strong> blok berwarna = part aktual · garis putus-putus merah = urutan potong guillotine · garis abu = area bersih setelah trim · panah = arah serat. ${result.algorithm === "Guillotine" ? `${sheet.cuts.length} tahap potong terhitung.` : "Algoritma MaxRects menghasilkan layout 2D; gunakan mode Guillotine bila urutan panel saw diperlukan."}</div>
      </section>
      <section class="card section-spacer"><div class="card-heading"><div><h2>Urutan pemotongan</h2><p>${result.algorithm === "Guillotine" ? "Potongan lurus berurutan pada ruang rectangular yang tersisa" : "Urutan visual berdasarkan posisi pada layout; bukan urutan panel-saw guillotine"}</p></div></div>
        ${sheet.cuts?.length ? `<div class="table-wrap"><table><thead><tr><th>Langkah</th><th>Arah potong</th><th>Posisi</th><th>Panjang garis</th><th>Potongan terkait</th><th>Sisi sisa</th></tr></thead><tbody>${sheet.cuts.map((cut) => `<tr><td class="mono">${cut.order}</td><td>${cut.axis === "vertical" ? "Vertikal" : "Horizontal"}</td><td class="mono">${cut.x}, ${cut.y} mm</td><td class="mono">${cut.length} mm</td><td>${escapeHtml(cut.part)}</td><td>${escapeHtml(cut.retained)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="table-wrap"><table><thead><tr><th>Urutan</th><th>Part</th><th>Koordinat</th><th>Dimensi</th><th>Rotasi</th></tr></thead><tbody>${sheet.placements.map((part, index) => `<tr><td class="mono">${index + 1}</td><td>${escapeHtml(part.name)}</td><td class="mono">${part.x}, ${part.y} mm</td><td class="mono">${part.width} × ${part.length} mm</td><td>${part.rotated ? "90°" : "—"}</td></tr>`).join("")}</tbody></table></div>`}
      </section>`;
  }

  function renderMaterials() {
    const actions = `<button class="button button-primary" data-action="add-material">＋ Tambah material</button>`;
    const stockSheets = state.materials.reduce((sum, item) => sum + num(item.stock), 0);
    const inventoryValue = state.materials.reduce((sum, item) => sum + num(item.price) * num(item.stock), 0);
    const lowStock = state.materials.filter((item) => num(item.stock) <= num(item.lowStock)).length;
    return `${heading("MATERIAL INVENTORY", "Inventaris material", "Atur sheet, harga, stok, toleransi, dan karakteristik permukaan.", actions)}
      <div class="metric-strip"><div class="metric"><small>Jenis material</small><strong>${state.materials.length}</strong></div><div class="metric"><small>Stok sheet baru</small><strong>${stockSheets}</strong></div><div class="metric"><small>Nilai inventaris</small><strong>Rp ${formatNumber(inventoryValue)}</strong></div><div class="metric"><small>Peringatan stok</small><strong class="${lowStock ? "stat-orange" : "stat-accent"}">${lowStock}</strong></div></div>
      <div class="material-card-grid">${state.materials.map((material) => `<article class="card material-card"><div class="material-card-top"><div><h3>${escapeHtml(material.name)} <span class="muted">· ${material.thickness} mm</span></h3><p>${escapeHtml(material.type)} · ${escapeHtml(material.surface || "Standar")}</p></div><button class="icon-button" data-action="edit-material" data-id="${escapeHtml(material.id)}" aria-label="Edit material">✎</button></div>
        <div class="material-dimensions"><span><small>PANJANG</small>${formatNumber(material.sheetLength)} mm</span><span><small>LEBAR</small>${formatNumber(material.sheetWidth)} mm</span></div>
        <div class="material-card-foot"><span>Serat ${escapeHtml(material.grain || "any")}</span><span class="badge ${num(material.stock) <= num(material.lowStock) ? "badge-orange" : ""}">${formatNumber(material.stock)} sheet</span></div>
        <div class="toolbar section-spacer"><button class="button button-secondary button-small" data-action="stock-change" data-id="${escapeHtml(material.id)}" data-amount="1">＋ Stok</button><button class="button button-secondary button-small" data-action="stock-change" data-id="${escapeHtml(material.id)}" data-amount="-1">− Stok</button><button class="button button-quiet button-small" data-action="delete-material" data-id="${escapeHtml(material.id)}">Hapus</button></div>
      </article>`).join("") || emptyState("Belum ada material", "Tambahkan jenis material sheet untuk mulai.")}</div>
      <section class="card section-spacer"><div class="card-heading"><div><h2>Riwayat pemakaian</h2><p>Sheet baru dan remnant yang dicatat dari hasil optimasi tersimpan</p></div></div>${state.usage.length ? `<div class="table-wrap"><table><thead><tr><th>Tanggal</th><th>Proyek</th><th>Material</th><th>Sheet</th><th>Remnant</th><th>Sheet baru</th></tr></thead><tbody>${state.usage.slice(0, 12).map((usage) => `<tr><td class="mono">${escapeHtml(usage.date?.slice(0, 10) || "")}</td><td>${escapeHtml(usage.projectName)}</td><td>${escapeHtml(usage.materialName)}</td><td>${usage.sheets}</td><td>${usage.remnantSheets}</td><td>${usage.newSheets}</td></tr>`).join("")}</tbody></table></div>` : emptyState("Belum ada pemakaian", "Simpan hasil optimasi untuk mencatat pemakaian material.")}</section>`;
  }

  function renderRemnants() {
    const actions = `<button class="button button-secondary" data-action="add-remnant">＋ Tambah sisa manual</button>`;
    return `${heading("REMNANT STORAGE", "Sisa material", "Persegi panjang sisa yang terverifikasi dari layout tersimpan.", actions)}
      <div class="card">${state.remnants.length ? state.remnants.map((item) => `<div class="remnant-card"><div class="remnant-shape">${item.width} × ${item.height}</div><div class="remnant-info"><strong>${escapeHtml(item.materialName)} · ${item.thickness} mm</strong><small>${item.width} × ${item.height} mm · ${escapeHtml(item.location || "Lokasi belum diatur")}</small><small>Sumber: ${escapeHtml(item.projectName || "Input manual")} · ${escapeHtml(item.createdAt?.slice(0, 10) || "")}</small></div><span class="badge">${escapeHtml(item.status || "Tersedia")}</span><div class="remnant-actions"><button class="icon-button" data-action="edit-remnant" data-id="${escapeHtml(item.id)}" aria-label="Edit remnant">✎</button><button class="icon-button" data-action="delete-remnant" data-id="${escapeHtml(item.id)}" aria-label="Hapus remnant">×</button></div></div>`).join("") : emptyState("Belum ada remnant tersimpan", "Saat menyimpan hasil optimasi, sisa rectangular yang memenuhi ukuran minimum akan ditambahkan ke inventaris.")}</div>`;
  }

  function renderHistory() {
    const actions = `<button class="button button-primary" data-action="new-project">＋ Proyek baru</button>`;
    return `${heading("PROJECT ARCHIVE", "Riwayat proyek", "Buka, duplikasi, atau hapus pekerjaan yang tersimpan di perangkat.", actions)}
      <section class="card">${state.projects.length ? state.projects.map((project) => `<div class="history-item"><div class="history-mark">▤</div><div class="history-main"><strong>${escapeHtml(project.name || "Tanpa nama")}</strong><small>${escapeHtml(project.customer || "Pelanggan tidak ditentukan")} · ${escapeHtml(project.date || "")} · ${project.parts.length} jenis part</small></div><div class="history-metric">${project.results?.totals?.totalSheets ?? "—"}<small>sheet</small></div><button class="button button-secondary button-small" data-action="open-project" data-id="${escapeHtml(project.id)}">Buka</button><button class="icon-button" data-action="duplicate-project" data-id="${escapeHtml(project.id)}" title="Duplikasi">⧉</button><button class="icon-button" data-action="delete-project" data-id="${escapeHtml(project.id)}" title="Hapus">×</button></div>`).join("") : emptyState("Belum ada riwayat", "Proyek yang disimpan akan muncul di sini.")}</section>`;
  }

  function renderReports() {
    const project = activeProject();
    return `${heading("REPORTS & EXPORT", "Laporan & ekspor", "Unduh data proyek atau cetak ringkasan layout untuk produksi.")}
      <div class="settings-layout"><section class="card"><div class="card-heading"><div><h2>Ekspor proyek</h2><p>Format data untuk backup atau integrasi workflow</p></div></div><div class="card-body">
        ${project ? `<div class="settings-row"><div><strong>${escapeHtml(project.name || "Tanpa nama")}</strong><small>${project.parts.length} jenis potongan · ${project.results?.totals?.totalSheets ?? 0} sheet teroptimasi</small></div><span class="badge">${project.results ? "READY" : "DRAFT"}</span></div>
          <div class="toolbar section-spacer"><button class="button button-primary" data-action="export-project-json">↓ JSON proyek</button><button class="button button-secondary" data-action="export-csv">↓ Cut list CSV</button><button class="button button-secondary" data-action="print-report">⎙ Cetak / PDF</button></div>
          ${project.results ? `<div class="section-spacer"><h3>Ringkasan aktual</h3><div class="metric-strip"><div class="metric"><small>Total sheet</small><strong>${project.results.totals.totalSheets}</strong></div><div class="metric"><small>Area part</small><strong>${formatArea(project.results.totals.partArea)}</strong></div><div class="metric"><small>Kerf loss</small><strong>${formatArea(project.results.totals.kerfLoss)}</strong></div><div class="metric"><small>Efisiensi</small><strong>${formatNumber(project.results.totals.utilization, 1)}%</strong></div></div><button class="button button-secondary button-small" data-nav="diagram">Lihat diagram per sheet →</button></div>` : emptyState("Hasil belum tersedia", "Jalankan optimasi untuk menyertakan diagram dan analisis material.")}` : emptyState("Tidak ada proyek aktif", "Pilih atau buat proyek untuk mengekspor cut list.")}</div></section>
        <section class="card"><div class="card-heading"><div><h2>Backup perangkat</h2><p>Ekspor/restore seluruh material, proyek, dan remnant</p></div></div><div class="card-body"><p class="subheading">Simpan file JSON di lokasi aman. Data browser dapat terhapus saat cache perangkat dibersihkan.</p><div class="toolbar section-spacer"><button class="button button-primary" data-action="backup">↓ Backup JSON</button><button class="button button-secondary" data-action="restore">↑ Restore backup</button></div><div class="alert section-spacer"><span>ⓘ</span><span>Ekspor PNG tersedia pada halaman diagram. PDF dibuat melalui dialog cetak browser dengan pilihan “Save as PDF”.</span></div></div></section></div>`;
  }

  function renderSettings() {
    return `${heading("APPLICATION SETTINGS", "Pengaturan", "Preferensi pemotongan dan pengelolaan data lokal.")}
      <div class="settings-layout"><section class="card"><div class="card-heading"><div><h2>Default produksi</h2><p>Nilai awal untuk optimasi baru</p></div></div><div class="card-body">
        ${settingRow("Kerf default", "Lebar mata gergaji standar dalam millimeter.", `<input id="settingKerf" type="number" min="0" step=".1" value="${escapeHtml(state.settings.kerf)}">`)}
        ${settingRow("Ukuran minimum remnant", "Panjang dan lebar minimal untuk menyimpan sisa.", `<input id="settingRemnantMin" type="number" min="0" step="10" value="${escapeHtml(state.settings.remnantMin)}">`)}
        ${settingRow("Mode optimasi", "Mode yang dipilih saat halaman optimizer dibuka.", `<select id="settingMode"><option value="balanced" ${state.settings.mode === "balanced" ? "selected" : ""}>Balanced</option><option value="sheets" ${state.settings.mode === "sheets" ? "selected" : ""}>Minimum sheets</option><option value="waste" ${state.settings.mode === "waste" ? "selected" : ""}>Minimum waste</option><option value="grain" ${state.settings.mode === "grain" ? "selected" : ""}>Grain priority</option><option value="guillotine" ${state.settings.mode === "guillotine" ? "selected" : ""}>Guillotine</option></select>`)}
        ${settingRow("Tema antarmuka", "Mode gelap atau terang.", `<select id="settingTheme"><option value="dark" ${state.settings.theme === "dark" ? "selected" : ""}>Dark</option><option value="light" ${state.settings.theme === "light" ? "selected" : ""}>Light</option></select>`)}
        ${settingRow("Presisi desimal", "Jumlah digit tampilan untuk hasil area.", `<input id="settingPrecision" type="number" min="0" max="4" step="1" value="${escapeHtml(state.settings.precision)}">`)}
        <div class="section-spacer"><button class="button button-primary" data-action="save-settings">Simpan pengaturan</button></div>
      </div></section>
      <section class="card"><div class="card-heading"><div><h2>Data & aplikasi</h2><p>Backup dan informasi build</p></div></div><div class="card-body"><div class="settings-row"><div><strong>Penyimpanan</strong><small>LocalStorage pada perangkat ini</small></div><span class="badge">OFFLINE</span></div><div class="settings-row"><div><strong>Versi data</strong><small>Format backup yang kompatibel</small></div><span class="mono">1.0</span></div><div class="toolbar section-spacer"><button class="button button-secondary" data-action="backup">Backup data</button><button class="button button-secondary" data-action="restore">Pulihkan data</button></div><div class="section-spacer"><button class="button button-danger" data-action="reset-data">Reset aplikasi</button></div></div></section></div>`;
  }

  function settingRow(title, description, control) {
    return `<div class="settings-row"><div><strong>${title}</strong><small>${description}</small></div>${control}</div>`;
  }

  function render() {
    navActive();
    const views = {
      dashboard: renderDashboard, project: renderProject, cutlist: renderCutlist, optimizer: renderOptimizer,
      diagram: renderDiagram, materials: renderMaterials, remnants: renderRemnants, history: renderHistory,
      reports: renderReports, settings: renderSettings
    };
    $("#viewRoot").innerHTML = (views[page] || renderDashboard)();
    if (page === "diagram") requestAnimationFrame(drawDiagram);
  }

  function addPart(values = {}) {
    const project = currentProjectOrCreate();
    const defaultMaterial = state.materials[0];
    const part = {
      id: store.uid("part"), name: "", materialId: defaultMaterial?.id || "", thickness: defaultMaterial?.thickness || 18,
      length: "", width: "", quantity: 1, grain: "vertical", rotationAllowed: false,
      edgeBanding: "", edgeBandingThickness: 0, notes: "", ...values
    };
    project.parts.push(part);
    project.results = null;
    saveProject(project);
    if (page !== "cutlist") navigate("cutlist");
    else render();
  }

  function updatePartField(input) {
    const row = input.closest("[data-part-id]");
    const project = activeProject();
    if (!row || !project) return;
    const part = project.parts.find((item) => item.id === row.dataset.partId);
    if (!part) return;
    const key = input.dataset.key;
    const value = input.type === "checkbox" ? input.checked : (input.type === "number" ? num(input.value, "") : input.value);
    part[key] = value;
    project.results = null;
    if (key === "materialId") {
      const material = materialById(value);
      if (material) part.thickness = material.thickness;
      project.results = null;
    }
    saveProject(project);
  }

  function parseDelimited(text) {
    const rows = [];
    let row = [], cell = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
      const char = text[i], next = text[i + 1];
      if (char === '"' && quoted && next === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = !quoted;
      else if ((char === "," || char === "\t" || char === ";") && !quoted) { row.push(cell.trim()); cell = ""; }
      else if ((char === "\n" || char === "\r") && !quoted) {
        if (char === "\r" && next === "\n") i++;
        row.push(cell.trim());
        if (row.some(Boolean)) rows.push(row);
        row = []; cell = "";
      } else cell += char;
    }
    row.push(cell.trim());
    if (row.some(Boolean)) rows.push(row);
    return rows;
  }

  function importRows(text) {
    if (/^\s*[\[{]/.test(text)) {
      let parsed;
      try { parsed = JSON.parse(text); } catch { throw new Error("File JSON tidak valid."); }
      const parts = Array.isArray(parsed) ? parsed : (parsed.parts || parsed.project?.parts || []);
      if (!Array.isArray(parts) || !parts.length) throw new Error("JSON harus berisi array parts atau project.parts.");
      const project = currentProjectOrCreate();
      const imported = parts.map((part) => {
        const material = state.materials.find((item) => item.id === part.materialId) || state.materials[0];
        const width = num(part.width, NaN);
        const length = num(part.length, NaN);
        const quantity = Math.floor(num(part.quantity, 1));
        if (!Number.isFinite(width) || !Number.isFinite(length) || width <= 0 || length <= 0 || quantity <= 0) return null;
        return {
          id: store.uid("part"), name: String(part.name || "Part impor"), materialId: material?.id || "",
          thickness: num(part.thickness, material?.thickness || 18), width, length, quantity,
          grain: part.grain || "vertical", rotationAllowed: Boolean(part.rotationAllowed),
          edgeBanding: part.edgeBanding || "", edgeBandingThickness: num(part.edgeBandingThickness),
          notes: part.notes || ""
        };
      }).filter(Boolean);
      if (!imported.length) throw new Error("Tidak ada part JSON dengan ukuran dan jumlah yang valid.");
      project.parts.push(...imported);
      project.results = null;
      saveProject(project);
      navigate("cutlist");
      toast(`${imported.length} baris potongan JSON berhasil diimpor.`);
      return;
    }
    const rows = parseDelimited(text);
    if (!rows.length) throw new Error("File tidak berisi baris potongan.");
    const first = rows[0].map((cell) => cell.toLowerCase());
    const headered = first.some((cell) => /nama|name|part|panjang|length|lebar|width|qty|jumlah/.test(cell));
    const dataRows = headered ? rows.slice(1) : rows;
    const project = currentProjectOrCreate();
    const newParts = dataRows.filter((row) => row.length >= 3).map((row, index) => {
      const value = (names, fallbackIndex) => {
        const found = headered ? first.findIndex((cell) => names.some((name) => cell.includes(name))) : fallbackIndex;
        return row[found < 0 ? fallbackIndex : found] || "";
      };
      const name = value(["nama", "name", "part"], 0) || `Part impor ${index + 1}`;
      const length = num(value(["panjang", "length"], 1), NaN);
      const width = num(value(["lebar", "width"], 2), NaN);
      const quantity = Math.floor(num(value(["qty", "jumlah", "quantity"], 3), 1));
      if (!Number.isFinite(length) || !Number.isFinite(width) || length <= 0 || width <= 0 || quantity <= 0) return null;
      return {
        id: store.uid("part"), name, materialId: state.materials[0]?.id || "", thickness: state.materials[0]?.thickness || 18,
        length, width, quantity, grain: "vertical", rotationAllowed: false, edgeBanding: "", edgeBandingThickness: 0, notes: ""
      };
    }).filter(Boolean);
    if (!newParts.length) throw new Error("Tidak ditemukan baris yang valid. Gunakan kolom: Nama, Panjang, Lebar, Qty.");
    project.parts.push(...newParts);
    project.results = null;
    saveProject(project);
    navigate("cutlist");
    toast(`${newParts.length} baris potongan berhasil diimpor.`);
  }

  function openModal(title, body, saveLabel, onSave) {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = `<form class="modal" id="activeModal"><div class="modal-header"><h2>${escapeHtml(title)}</h2><button class="icon-button" type="button" data-action="close-modal" aria-label="Tutup">×</button></div><div class="modal-body">${body}</div><div class="modal-footer"><button class="button button-secondary" type="button" data-action="close-modal">Batal</button><button class="button button-primary" type="submit">${escapeHtml(saveLabel)}</button></div></form>`;
    document.body.append(backdrop);
    backdrop.addEventListener("click", (event) => { if (event.target === backdrop) backdrop.remove(); });
    $("#activeModal").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      try {
        onSave(new FormData(form), form);
        backdrop.remove();
      } catch (error) {
        toast(error.message, true);
      }
    });
    const first = $("input, select", backdrop);
    if (first) first.focus();
  }

  function materialModal(material) {
    const edit = Boolean(material);
    const item = material || {
      id: store.uid("mat"), name: "", type: "Plywood", thickness: 18, sheetWidth: 1220, sheetLength: 2440,
      price: 0, stock: 0, grain: "vertical", surface: "Standar", kerf: state.settings.kerf,
      trimTop: 0, trimBottom: 0, trimLeft: 0, trimRight: 0, lowStock: 2
    };
    const value = (key) => escapeHtml(item[key] ?? "");
    openModal(edit ? "Edit material" : "Material baru", `<div class="form-grid cols-3">
      <div class="field field-full"><label>Nama material</label><input name="name" required value="${value("name")}" placeholder="Contoh: Plywood Meranti"></div>
      <div class="field field-full"><label>Preset ukuran sheet</label><select name="preset" data-sheet-preset><option value="standard" ${item.sheetLength === 2440 && item.sheetWidth === 1220 ? "selected" : ""}>Standar · 2440 × 1220 mm</option><option value="alternative" ${item.sheetLength === 1830 && item.sheetWidth === 1220 ? "selected" : ""}>Alternatif · 1830 × 1220 mm</option><option value="custom" ${!(item.sheetLength === 2440 && item.sheetWidth === 1220) && !(item.sheetLength === 1830 && item.sheetWidth === 1220) ? "selected" : ""}>Custom</option></select></div>
      <div class="field"><label>Jenis</label><select name="type">${["Plywood", "MDF", "HDF", "Blockboard", "Particle Board", "Melamine Board", "PVC Board", "Acrylic", "ACP", "Lainnya"].map((x) => `<option ${item.type === x ? "selected" : ""}>${x}</option>`).join("")}</select></div>
      <div class="field"><label>Ketebalan (mm)</label><input type="number" min="1" step=".1" name="thickness" required value="${value("thickness")}"></div>
      <div class="field"><label>Stok sheet</label><input type="number" min="0" step="1" name="stock" value="${value("stock")}"></div>
      <div class="field"><label>Panjang sheet (mm)</label><input type="number" min="1" name="sheetLength" required value="${value("sheetLength")}"></div>
      <div class="field"><label>Lebar sheet (mm)</label><input type="number" min="1" name="sheetWidth" required value="${value("sheetWidth")}"></div>
      <div class="field"><label>Harga / sheet (IDR)</label><input type="number" min="0" step="1000" name="price" value="${value("price")}"></div>
      <div class="field"><label>Arah serat sheet</label><select name="grain"><option value="vertical" ${item.grain === "vertical" ? "selected" : ""}>Vertikal</option><option value="horizontal" ${item.grain === "horizontal" ? "selected" : ""}>Horizontal</option><option value="any" ${item.grain === "any" ? "selected" : ""}>Bebas</option></select></div>
      <div class="field"><label>Kondisi permukaan</label><input name="surface" value="${value("surface")}"></div>
      <div class="field"><label>Kerf default (mm)</label><input name="kerf" type="number" min="0" step=".1" value="${value("kerf")}"></div>
      <div class="field"><label>Stok menipis pada</label><input name="lowStock" type="number" min="0" value="${value("lowStock")}"></div>
      <div class="field"><label>Trim atas (mm)</label><input name="trimTop" type="number" min="0" value="${value("trimTop")}"></div>
      <div class="field"><label>Trim bawah (mm)</label><input name="trimBottom" type="number" min="0" value="${value("trimBottom")}"></div>
      <div class="field"><label>Trim kiri (mm)</label><input name="trimLeft" type="number" min="0" value="${value("trimLeft")}"></div>
      <div class="field"><label>Trim kanan (mm)</label><input name="trimRight" type="number" min="0" value="${value("trimRight")}"></div>
    </div>`, edit ? "Simpan perubahan" : "Tambah material", (formData) => {
      const next = { ...item };
      for (const [key, val] of formData.entries()) {
        if (key === "preset") continue;
        next[key] = ["name", "type", "grain", "surface"].includes(key) ? String(val).trim() : num(val);
      }
      if (next.sheetWidth <= 0 || next.sheetLength <= 0 || next.thickness <= 0) throw new Error("Dimensi sheet dan ketebalan harus lebih besar dari 0.");
      persist((data) => {
        const index = data.materials.findIndex((entry) => entry.id === next.id);
        if (index < 0) data.materials.push(next);
        else data.materials[index] = next;
      });
      render();
      toast(edit ? "Material diperbarui." : "Material ditambahkan.");
    });
  }

  function remnantModal(remnant) {
    const edit = Boolean(remnant);
    const item = remnant || { id: store.uid("rem"), width: 600, height: 600, materialId: state.materials[0]?.id || "", location: "", status: "Tersedia", thickness: state.materials[0]?.thickness || 18 };
    openModal(edit ? "Edit remnant" : "Tambah remnant manual", `<div class="form-grid">
      <div class="field field-full"><label>Material / ketebalan</label><select name="materialId" required>${materialOptions(item.materialId)}</select></div>
      <div class="field"><label>Panjang (mm)</label><input name="height" type="number" min="1" required value="${escapeHtml(item.height)}"></div>
      <div class="field"><label>Lebar (mm)</label><input name="width" type="number" min="1" required value="${escapeHtml(item.width)}"></div>
      <div class="field"><label>Lokasi simpan</label><input name="location" value="${escapeHtml(item.location || "")}" placeholder="Rak A-01"></div>
      <div class="field"><label>Status</label><select name="status"><option>Tersedia</option><option ${item.status === "Dipakai" ? "selected" : ""}>Dipakai</option><option ${item.status === "Tidak tersedia" ? "selected" : ""}>Tidak tersedia</option></select></div>
    </div>`, edit ? "Simpan remnant" : "Tambah remnant", (data) => {
      const material = materialById(data.get("materialId"));
      const next = { ...item, materialId: material?.id || "", materialName: material?.name || "Material", thickness: material?.thickness || item.thickness, width: num(data.get("width")), height: num(data.get("height")), location: String(data.get("location") || "").trim(), status: String(data.get("status")), createdAt: item.createdAt || new Date().toISOString() };
      if (next.width <= 0 || next.height <= 0) throw new Error("Ukuran remnant harus lebih besar dari 0.");
      persist((stateData) => {
        const index = stateData.remnants.findIndex((entry) => entry.id === next.id);
        if (index < 0) stateData.remnants.push(next);
        else stateData.remnants[index] = next;
      });
      render();
      toast(edit ? "Remnant diperbarui." : "Remnant ditambahkan.");
    });
  }

  function runOptimization() {
    const project = activeProject();
    if (!project) return toast("Buat atau buka proyek terlebih dahulu.", true);
    if (!project.parts.length) return toast("Tambahkan potongan sebelum menjalankan optimasi.", true);
    if (optimizationWorker) return toast("Optimasi sedang berjalan.", true);
    try {
      const settings = { ...state.settings };
      settings.kerf = num($("#optimizationKerf")?.value, settings.kerf);
      settings.mode = $("#optimizationMode")?.value || settings.mode;
      settings.remnantMin = num($("#minimumRemnant")?.value, settings.remnantMin);
      for (const field of $$(".trim-value")) settings[`trim${field.dataset.side[0].toUpperCase()}${field.dataset.side.slice(1)}`] = num(field.value);
      if (settings.kerf < 0) throw new Error("Kerf tidak boleh negatif.");
      const groups = new Map();
      for (const part of project.parts) {
        const material = materialById(part.materialId);
        if (!material) throw new Error(`Material untuk potongan "${part.name || "Tanpa nama"}" belum dipilih atau telah dihapus.`);
        const key = `${part.materialId}:${part.thickness}`;
        if (!groups.has(key)) groups.set(key, { material, parts: [] });
        groups.get(key).parts.push(part);
      }
      const payload = [...groups.values()].map(({ material, parts }) => ({
        material: { ...material },
        parts: store.clone(parts),
        remnants: state.remnants.filter((item) => item.status !== "Tidak tersedia" && item.materialId === material.id && num(item.thickness) === num(parts[0].thickness)).map((item) => ({ ...item })),
        thickness: parts[0].thickness
      }));
      const sourceFingerprint = JSON.stringify(project.parts);
      if (typeof Worker === "undefined") throw new Error("Browser ini tidak mendukung Web Worker untuk optimasi.");
      optimizationWorker = new Worker(new URL("./optimizer-worker.js", location.href));
      const button = $('[data-action="run-optimizer"]');
      if (button) button.disabled = true;
      if ($("#optimizerProgress")) $("#optimizerProgress").hidden = false;
      if ($('[data-action="cancel-optimizer"]')) $('[data-action="cancel-optimizer"]').hidden = false;
      $("#progressBar")?.style.setProperty("width", "5%");
      if ($("#progressLabel")) $("#progressLabel").textContent = "Mengirim pekerjaan ke optimizer...";
      optimizationWorker.onmessage = (event) => {
        const message = event.data;
        if (message.type === "progress") {
          $("#progressBar")?.style.setProperty("width", `${message.percent}%`);
          if ($("#progressLabel")) $("#progressLabel").textContent = message.label;
        } else if (message.type === "error") {
          finishOptimization();
          toast(message.message, true);
          if ($("#progressLabel")) $("#progressLabel").textContent = message.message;
        } else if (message.type === "complete") {
          finishOptimization();
          const current = state.projects.find((item) => item.id === project.id);
          if (!current || JSON.stringify(current.parts) !== sourceFingerprint) {
            toast("Daftar potong berubah selama optimasi. Jalankan ulang agar hasil sesuai data terbaru.", true);
            return;
          }
          lastResults = message.result;
          current.results = message.result;
          saveProject(current);
          if ($("#progressBar")) $("#progressBar").style.width = "100%";
          if ($("#progressLabel")) $("#progressLabel").textContent = `Selesai — ${message.result.validation.partsPlaced} potongan tervalidasi.`;
          render();
          toast(`Optimasi selesai: ${message.result.totals.totalSheets} sheet, ${message.result.validation.partsPlaced} part tervalidasi.`);
        }
      };
      optimizationWorker.onerror = (event) => {
        finishOptimization();
        toast(event.message || "Web Worker gagal menjalankan optimasi.", true);
      };
      optimizationWorker.postMessage({ groups: payload, settings });
    } catch (error) {
      finishOptimization();
      toast(error.message || "Optimasi gagal.", true);
    }
  }

  function finishOptimization() {
    if (optimizationWorker) optimizationWorker.terminate();
    optimizationWorker = null;
    const button = $('[data-action="run-optimizer"]');
    if (button) button.disabled = false;
    const cancelButton = $('[data-action="cancel-optimizer"]');
    if (cancelButton) cancelButton.hidden = true;
  }

  function stopOptimization() {
    if (!optimizationWorker) return;
    finishOptimization();
    if ($("#progressLabel")) $("#progressLabel").textContent = "Optimasi dibatalkan.";
    toast("Optimasi dibatalkan.");
  }

  function saveResult() {
    const project = activeProject();
    const result = project?.results || lastResults;
    if (!project || !result) return toast("Belum ada hasil optimasi yang dapat disimpan.", true);
    const alreadySaved = project.resultSavedAt && project.results?.saved;
    if (alreadySaved) return toast("Hasil ini sudah dicatat pada inventaris.");
    const consumed = result.sheets.filter((sheet) => sheet.source === "remnant" && sheet.remnantId).map((sheet) => sheet.remnantId);
    const generated = result.sheets.flatMap((sheet) => sheet.reusableRects.map((rect) => {
      return {
        id: store.uid("rem"), materialId: sheet.materialId, materialName: sheet.material,
        thickness: sheet.thickness, width: rect.width, height: rect.height,
        location: "", status: "Tersedia", projectId: project.id, projectName: project.name,
        createdAt: new Date().toISOString(), sourceSheet: sheet.number, x: rect.x, y: rect.y
      };
    }));
    persist((data) => {
      data.remnants = data.remnants.filter((item) => !consumed.includes(item.id));
      for (const sheet of result.sheets.filter((item) => item.source === "stock")) {
        const material = data.materials.find((item) => item.id === sheet.materialId);
        if (material) material.stock = Math.max(0, num(material.stock) - 1);
      }
      data.remnants.push(...generated);
      const usageByMaterial = new Map();
      for (const sheet of result.sheets) {
        const usage = usageByMaterial.get(sheet.materialId) || { materialId: sheet.materialId, materialName: sheet.material, sheets: 0, remnantSheets: 0, newSheets: 0 };
        usage.sheets++;
        if (sheet.source === "remnant") usage.remnantSheets++;
        else usage.newSheets++;
        usageByMaterial.set(sheet.materialId, usage);
      }
      for (const usage of usageByMaterial.values()) {
        data.usage.unshift({ id: store.uid("usage"), projectId: project.id, projectName: project.name, date: new Date().toISOString(), ...usage });
      }
      const target = data.projects.find((item) => item.id === project.id);
      if (target) {
        target.results = { ...target.results, saved: true };
        target.resultSavedAt = new Date().toISOString();
      }
    });
    render();
    toast(`Hasil dicatat: ${result.totals.purchasedSheets} sheet baru, ${consumed.length} remnant dipakai, ${generated.length} remnant tersimpan.`);
  }

  function drawDiagram() {
    const canvas = $("#diagramCanvas");
    const wrap = $("#diagramWrap");
    const project = activeProject();
    const sheet = project?.results?.sheets?.[activeSheet];
    if (!canvas || !wrap || !sheet) return;
    const rect = wrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    canvas.style.width = `${rect.width}px`;
    canvas.style.height = `${rect.height}px`;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    const margin = 48;
    const fit = Math.min((rect.width - margin * 2) / sheet.sheetWidth, (rect.height - margin * 2) / sheet.sheetLength);
    const scale = fit * diagramZoom;
    const x0 = (rect.width - sheet.sheetWidth * scale) / 2 + diagramPan.x;
    const y0 = (rect.height - sheet.sheetLength * scale) / 2 + diagramPan.y;
    ctx.save();
    ctx.translate(x0, y0);
    ctx.scale(scale, scale);
    ctx.fillStyle = "#1a2731";
    ctx.fillRect(0, 0, sheet.sheetWidth, sheet.sheetLength);
    ctx.strokeStyle = "#a9b5b9";
    ctx.lineWidth = Math.max(1, 2 / scale);
    ctx.setLineDash([12 / scale, 8 / scale]);
    ctx.strokeRect(sheet.trim.left, sheet.trim.top, sheet.usableWidth, sheet.usableHeight);
    ctx.setLineDash([]);
    const colors = ["#c6f36b", "#70aaff", "#62d6c6", "#f0ad64", "#db95ff", "#ff8e9b", "#83d3f0"];
    sheet.placements.forEach((part, index) => {
      const x = part.x, y = part.y, w = part.width, h = part.length;
      const color = colors[index % colors.length];
      ctx.fillStyle = `${color}bb`;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, 2 / scale);
      ctx.strokeRect(x, y, w, h);
      if (scale > .025 && w > 90 && h > 90) {
        ctx.fillStyle = "#111a23";
        const font = Math.max(12, Math.min(42, Math.min(w, h) / 8));
        ctx.font = `600 ${font}px Arial, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const maxChars = Math.max(8, Math.floor(w / (font * .6)));
        const title = `${part.name}${part.instance > 1 ? ` #${part.instance}` : ""}`.slice(0, maxChars);
        ctx.fillText(title, x + w / 2, y + h / 2 - font * .45);
        ctx.font = `${font * .78}px Arial, sans-serif`;
        ctx.fillText(`${w} × ${h} mm`, x + w / 2, y + h / 2 + font * .55);
      }
      if (part.grain && part.grain !== "any" && w > 45 && h > 45) {
        const vertical = (part.grain === "vertical" || part.grain === "fixed") !== Boolean(part.rotated);
        const cx = x + w / 2, cy = y + h / 2;
        const startX = vertical ? cx : cx - w * .18;
        const startY = vertical ? cy + h * .18 : cy;
        const endX = vertical ? cx : cx + w * .18;
        const endY = vertical ? cy - h * .18 : cy;
        const head = Math.min(w, h) * .035;
        ctx.strokeStyle = "#f3f5e9";
        ctx.lineWidth = Math.max(1, 4 / scale);
        ctx.beginPath();
        ctx.moveTo(startX, startY); ctx.lineTo(endX, endY);
        if (vertical) {
          ctx.moveTo(endX, endY); ctx.lineTo(endX - head, endY + head * 1.6);
          ctx.moveTo(endX, endY); ctx.lineTo(endX + head, endY + head * 1.6);
        } else {
          ctx.moveTo(endX, endY); ctx.lineTo(endX - head * 1.6, endY - head);
          ctx.moveTo(endX, endY); ctx.lineTo(endX - head * 1.6, endY + head);
        }
        ctx.stroke();
      }
    });
    for (const cut of sheet.cuts || []) {
      ctx.strokeStyle = "#fa797c";
      ctx.lineWidth = Math.max(1, 2 / scale);
      ctx.setLineDash([8 / scale, 5 / scale]);
      ctx.beginPath();
      if (cut.axis === "vertical") { ctx.moveTo(cut.x, cut.y); ctx.lineTo(cut.x, cut.y + cut.length); }
      else { ctx.moveTo(cut.x, cut.y); ctx.lineTo(cut.x + cut.length, cut.y); }
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = "#d1dce0";
    ctx.font = "11px Arial, sans-serif";
    ctx.fillText(`${sheet.material} · ${sheet.thickness} mm · ${sheet.sheetWidth} × ${sheet.sheetLength} mm · Sheet ${sheet.number}`, 14, 20);
    ctx.fillStyle = "#96a6af";
    ctx.fillText(`Skala ${Math.round(scale * 1000) / 1000} px/mm · ${sheet.placements.length} part`, 14, 37);
  }

  function confirmAction(message) {
    return window.confirm(message);
  }

  function handleAction(action, target) {
    const id = target.dataset.id;
    switch (action) {
      case "new-project": newProject(); break;
      case "add-part": addPart(); break;
      case "delete-part": {
        const project = activeProject();
        if (project) { project.parts = project.parts.filter((part) => part.id !== id); project.results = null; saveProject(project); render(); }
        break;
      }
      case "duplicate-part": {
        const project = activeProject();
        const item = project?.parts.find((part) => part.id === id);
        if (item) addPart({ ...store.clone(item), id: store.uid("part"), name: `${item.name} (salinan)` });
        break;
      }
      case "open-project": {
        persist((data) => { data.currentProjectId = id; });
        navigate("project");
        break;
      }
      case "duplicate-project": {
        const original = state.projects.find((project) => project.id === id);
        if (original) {
          const copy = store.clone(original);
          copy.id = store.uid("PRJ");
          copy.name = `${original.name} (salinan)`;
          copy.parts = copy.parts.map((part) => ({ ...part, id: store.uid("part") }));
          copy.results = null; copy.createdAt = new Date().toISOString();
          saveProject(copy);
          toast("Proyek diduplikasi.");
          render();
        }
        break;
      }
      case "delete-project": {
        const project = state.projects.find((item) => item.id === id);
        if (project && confirmAction(`Hapus proyek "${project.name}"?`)) {
          persist((data) => { data.projects = data.projects.filter((item) => item.id !== id); if (data.currentProjectId === id) data.currentProjectId = null; });
          render();
        }
        break;
      }
      case "run-optimizer": runOptimization(); break;
      case "cancel-optimizer": stopOptimization(); break;
      case "save-result": saveResult(); break;
      case "add-material": materialModal(); break;
      case "edit-material": materialModal(materialById(id)); break;
      case "delete-material": {
        if (confirmAction("Hapus material ini? Proyek historis tetap tersimpan, tetapi tidak dapat dioptimasi sebelum material dipilih ulang.")) {
          persist((data) => { data.materials = data.materials.filter((material) => material.id !== id); });
          render();
        }
        break;
      }
      case "stock-change": {
        const material = materialById(id);
        if (material) { persist((data) => { const item = data.materials.find((m) => m.id === id); item.stock = Math.max(0, num(item.stock) + num(target.dataset.amount)); }); render(); }
        break;
      }
      case "add-remnant": remnantModal(); break;
      case "edit-remnant": remnantModal(state.remnants.find((item) => item.id === id)); break;
      case "delete-remnant": {
        if (confirmAction("Hapus remnant ini dari inventaris?")) { persist((data) => { data.remnants = data.remnants.filter((item) => item.id !== id); }); render(); }
        break;
      }
      case "select-sheet": activeSheet = Number(target.dataset.index); diagramZoom = 1; diagramPan = { x: 0, y: 0 }; render(); break;
      case "zoom-in": diagramZoom = Math.min(5, diagramZoom * 1.2); drawDiagram(); break;
      case "zoom-out": diagramZoom = Math.max(.25, diagramZoom / 1.2); drawDiagram(); break;
      case "fit-diagram": diagramZoom = 1; diagramPan = { x: 0, y: 0 }; drawDiagram(); break;
      case "save-svg": {
        const sheet = activeProject()?.results?.sheets?.[activeSheet];
        if (sheet) window.CutExport.saveSvg(sheet);
        break;
      }
      case "save-png": {
        const canvas = $("#diagramCanvas");
        if (canvas) window.CutExport.savePng(canvas, `elcarlotcut-pro-${activeProject()?.name || "project"}-sheet-${activeSheet + 1}`);
        break;
      }
      case "print": window.CutExport.print(); break;
      case "print-report": { const project = activeProject(); if (project) window.CutExport.printReport(project); break; }
      case "export-project-json": { const project = activeProject(); if (project) window.CutExport.saveJson(project); break; }
      case "export-csv": { const project = activeProject(); if (project) window.CutExport.saveCsv(project); break; }
      case "import-cutlist": $("#importFile").dataset.importType = "cutlist"; $("#importFile").click(); break;
      case "backup": window.CutExport.download("elcarlotcut-pro-backup.json", store.exportBackup(), "application/json"); break;
      case "restore": $("#importFile").dataset.importType = "backup"; $("#importFile").click(); break;
      case "save-settings": saveSettings(); break;
      case "reset-data":
        if (confirmAction("Reset aplikasi akan menghapus seluruh proyek, material, dan remnant lokal. Ekspor backup sebelum melanjutkan. Lanjutkan?")) {
          try { store.reset(); Object.assign(state, store.get()); toast("Data lokal direset."); navigate("dashboard"); }
          catch (error) { toast(error.message, true); }
        }
        break;
      case "close-modal": target.closest(".modal-backdrop")?.remove(); break;
    }
  }

  function saveSettings() {
    const next = {
      kerf: num($("#settingKerf")?.value, state.settings.kerf),
      remnantMin: num($("#settingRemnantMin")?.value, state.settings.remnantMin),
      mode: $("#settingMode")?.value || state.settings.mode,
      theme: $("#settingTheme")?.value || state.settings.theme,
      precision: Math.max(0, Math.min(4, num($("#settingPrecision")?.value, state.settings.precision)))
    };
    if (next.kerf < 0 || next.remnantMin < 0) return toast("Nilai kerf dan remnant minimum tidak boleh negatif.", true);
    persist((data) => { data.settings = { ...data.settings, ...next }; });
    document.documentElement.classList.toggle("light-theme", next.theme === "light");
    toast("Pengaturan disimpan.");
  }

  document.addEventListener("click", (event) => {
    const nav = event.target.closest("[data-nav]");
    if (nav) { event.preventDefault(); navigate(nav.dataset.nav); return; }
    const button = event.target.closest("[data-action]");
    if (button) { event.preventDefault(); handleAction(button.dataset.action, button); return; }
    const projectRow = event.target.closest("tr[data-action='open-project']");
    if (projectRow) handleAction("open-project", projectRow);
  });

  document.addEventListener("change", (event) => {
    const input = event.target;
    if (input.matches("[data-sheet-preset]")) {
      const form = input.closest("form");
      const sizes = { standard: [1220, 2440], alternative: [1220, 1830] }[input.value];
      if (sizes && form) {
        form.elements.sheetWidth.value = sizes[0];
        form.elements.sheetLength.value = sizes[1];
      }
      return;
    }
    if (input.matches(".part-field")) {
      updatePartField(input);
      return;
    }
    if (input.id === "settingTheme") {
      document.documentElement.classList.toggle("light-theme", input.value === "light");
    }
    if (input.closest("#projectForm")) autosaveProjectForm(input.closest("#projectForm"));
  });

  let projectSaveTimer;
  document.addEventListener("input", (event) => {
    const form = event.target.closest("#projectForm");
    if (!form) return;
    clearTimeout(projectSaveTimer);
    projectSaveTimer = setTimeout(() => autosaveProjectForm(form), 500);
  });

  function autosaveProjectForm(form) {
    if (!form.checkValidity()) return;
    const values = new FormData(form);
    const id = form.dataset.projectId || store.uid("PRJ");
    const project = state.projects.find((item) => item.id === id) || {
      id, parts: [], results: null, createdAt: new Date().toISOString()
    };
    project.name = String(values.get("name") || "").trim();
    project.customer = String(values.get("customer") || "").trim();
    project.date = String(values.get("date") || "");
    project.notes = String(values.get("notes") || "").trim();
    if (!project.name) return;
    saveProject(project);
    form.dataset.projectId = id;
  }

  document.addEventListener("submit", (event) => {
    if (event.target.id !== "projectForm") return;
    event.preventDefault();
    const form = new FormData(event.target);
    const id = event.target.dataset.projectId || store.uid("PRJ");
    const existing = state.projects.find((project) => project.id === id);
    const project = existing || { id, parts: [], results: null, createdAt: new Date().toISOString() };
    project.name = String(form.get("name") || "").trim();
    project.customer = String(form.get("customer") || "").trim();
    project.date = String(form.get("date") || "");
    project.notes = String(form.get("notes") || "").trim();
    if (!project.name) return toast("Nama proyek wajib diisi.", true);
    saveProject(project);
    toast("Detail proyek tersimpan.");
    render();
  });

  document.addEventListener("paste", (event) => {
    if (page !== "cutlist" || !event.target.closest("#cutlistPasteTarget")) return;
    const text = event.clipboardData?.getData("text/plain") || "";
    if (!text.includes("\t") && !text.includes("\n")) return;
    event.preventDefault();
    try { importRows(text); } catch (error) { toast(error.message, true); }
  });

  $("#importFile").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (event.target.dataset.importType === "backup") {
        const backup = JSON.parse(text);
        store.importBackup(backup);
        Object.assign(state, store.get());
        toast("Backup berhasil dipulihkan.");
        navigate("dashboard");
      } else {
        importRows(text);
      }
    } catch (error) {
      toast(error.message || "File tidak dapat diproses.", true);
    } finally { event.target.value = ""; }
  });

  $("#menuToggle").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
  $("#themeToggle").addEventListener("click", () => {
    const next = state.settings.theme === "dark" ? "light" : "dark";
    persist((data) => { data.settings.theme = next; });
    document.documentElement.classList.toggle("light-theme", next === "light");
  });

  const canvasWrap = $("#viewRoot");
  canvasWrap.addEventListener("pointerdown", (event) => {
    if (event.target.id !== "diagramCanvas") return;
    dragState = { x: event.clientX, y: event.clientY, panX: diagramPan.x, panY: diagramPan.y };
    event.target.setPointerCapture(event.pointerId);
  });
  canvasWrap.addEventListener("pointermove", (event) => {
    if (!dragState || event.target.id !== "diagramCanvas") return;
    diagramPan = { x: dragState.panX + event.clientX - dragState.x, y: dragState.panY + event.clientY - dragState.y };
    drawDiagram();
  });
  canvasWrap.addEventListener("pointerup", () => { dragState = null; });
  canvasWrap.addEventListener("wheel", (event) => {
    if (event.target.id !== "diagramCanvas") return;
    event.preventDefault();
    diagramZoom = Math.max(.25, Math.min(5, diagramZoom * (event.deltaY < 0 ? 1.1 : .9)));
    drawDiagram();
  }, { passive: false });

  window.addEventListener("resize", () => { if (page === "diagram") drawDiagram(); });
  window.addEventListener("hashchange", () => { const next = location.hash.slice(1); if (pageTitles[next]) { page = next; render(); } });
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    $("#installButton").hidden = false;
  });
  $("#installButton").addEventListener("click", async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    $("#installButton").hidden = true;
  });

  function init() {
    document.documentElement.classList.toggle("light-theme", state.settings.theme === "light");
    $("#todayLabel").textContent = new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
    $("#remnantCount").textContent = state.remnants.length;
    page = pageTitles[location.hash.slice(1)] ? location.hash.slice(1) : "dashboard";
    if (!location.hash) history.replaceState(null, "", "#dashboard");
    render();
    if ("serviceWorker" in navigator && location.protocol !== "file:") {
      navigator.serviceWorker.register("./sw.js").then(() => {
        $("#connectionLabel").textContent = navigator.onLine ? "Siap digunakan offline" : "Mode offline aktif";
      }).catch((error) => console.error("Service worker registration failed.", error));
    }
    window.addEventListener("online", () => { $("#connectionLabel").textContent = "Siap digunakan offline"; });
    window.addEventListener("offline", () => { $("#connectionLabel").textContent = "Mode offline aktif"; });
  }

  init();
})();
