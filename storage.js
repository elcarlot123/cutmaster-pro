(function (root) {
  "use strict";

  const KEY = "cutmaster-pro-data-v1";
  const defaults = {
    version: 1,
    settings: { kerf: 2, trimTop: 0, trimBottom: 0, trimLeft: 0, trimRight: 0, mode: "balanced", theme: "dark", currency: "IDR", precision: 1, remnantMin: 200 },
    materials: [
      { id: "mat-plywood-18", name: "Plywood", type: "Plywood", thickness: 18, sheetWidth: 1220, sheetLength: 2440, price: 0, stock: 12, grain: "vertical", surface: "Satu sisi", kerf: 2, trimTop: 0, trimBottom: 0, trimLeft: 0, trimRight: 0, lowStock: 3 },
      { id: "mat-mdf-18", name: "MDF", type: "MDF", thickness: 18, sheetWidth: 1220, sheetLength: 2440, price: 0, stock: 6, grain: "any", surface: "Standar", kerf: 2, trimTop: 0, trimBottom: 0, trimLeft: 0, trimRight: 0, lowStock: 2 },
      { id: "mat-mdf-12", name: "MDF", type: "MDF", thickness: 12, sheetWidth: 1220, sheetLength: 2440, price: 0, stock: 8, grain: "any", surface: "Standar", kerf: 2, trimTop: 0, trimBottom: 0, trimLeft: 0, trimRight: 0, lowStock: 2 }
    ],
    remnants: [],
    projects: [],
    currentProjectId: null,
    usage: []
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function load() {
    try {
      const saved = root.localStorage.getItem(KEY);
      if (!saved) return clone(defaults);
      const parsed = JSON.parse(saved);
      return {
        ...clone(defaults),
        ...parsed,
        settings: { ...defaults.settings, ...(parsed.settings || {}) },
        materials: Array.isArray(parsed.materials) ? parsed.materials : clone(defaults.materials),
        remnants: Array.isArray(parsed.remnants) ? parsed.remnants : [],
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        usage: Array.isArray(parsed.usage) ? parsed.usage : []
      };
    } catch (error) {
      console.error("Could not read local project data.", error);
      throw new Error("Data lokal tidak dapat dibaca. Ekspor cadangan sebelum mengatur ulang penyimpanan.");
    }
  }

  let state = load();

  function save() {
    try {
      root.localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      console.error("Could not save local project data.", error);
      throw new Error("Penyimpanan perangkat penuh atau tidak tersedia. Ekspor cadangan untuk mengamankan data.");
    }
  }

  function update(mutator) {
    const next = clone(state);
    mutator(next);
    const previous = state;
    state = next;
    try {
      save();
    } catch (error) {
      state = previous;
      throw error;
    }
    return state;
  }

  function uid(prefix) {
    return `${prefix || "id"}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  root.CutStorage = {
    get: () => state,
    clone,
    uid,
    save,
    update,
    exportBackup: () => JSON.stringify(state, null, 2),
    importBackup(data) {
      if (!data || data.version !== 1 || !Array.isArray(data.materials) || !Array.isArray(data.projects)) {
        throw new Error("File cadangan bukan format ElcarlotCUT PRO yang didukung.");
      }
      state = { ...clone(defaults), ...data, settings: { ...defaults.settings, ...(data.settings || {}) } };
      save();
      return state;
    },
    reset() {
      state = clone(defaults);
      save();
      return state;
    }
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
