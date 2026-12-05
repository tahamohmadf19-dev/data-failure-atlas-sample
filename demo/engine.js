/* Data Failure Atlas — Offline Interactive Incident Studio Engine (v1.1.0-rc1)
 * Zero external dependencies. Works identically under file://, http://, and Node.js (node --test).
 * Enforces strict schema validation, prototype-pollution protection, and graceful in-memory fallback.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.DFAStudioEngine = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SCHEMA_VERSION = 1;
  const PRODUCT_ID = "data-failure-atlas-studio";
  const STORAGE_KEY = "dfa_studio_progress_v1";
  const MAX_IMPORT_BYTES = 65536;
  const STAGE_IDS = [
    "brief",
    "investigate",
    "diagnose",
    "remediate",
    "verify",
    "challenge",
    "complete",
  ];
  const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);

  function createEmptyLabProgress() {
    return {
      currentStageIndex: 0,
      visitedStages: [0],
      inspectedProbes: [],
      revealedHints: 0,
      selectedDiagnosisId: null,
      diagnosisCorrect: false,
      diagnosisAttempts: 0,
      mutationTriggered: false,
      challengeHintsRevealed: 0,
      selfAssessmentChecked: [],
      solutionRevealed: false,
      completed: false,
      completedAtUtc: null,
    };
  }

  function createInitialState(labIds) {
    const labs = {};
    for (const id of labIds) {
      labs[id] = createEmptyLabProgress();
    }
    return {
      schemaVersion: SCHEMA_VERSION,
      product: PRODUCT_ID,
      theme: "light",
      activeLabId: labIds.length > 0 ? labIds[0] : null,
      labs,
    };
  }

  function normalizeCatalog(rawCatalog) {
    if (!rawCatalog || typeof rawCatalog !== "object" || !Array.isArray(rawCatalog.labs)) {
      return {
        version: "unknown",
        edition: "offline-studio",
        isPublicDemo: false,
        labs: [],
        error: "Malformed or missing studio catalog payload.",
      };
    }
    const cleanLabs = [];
    for (const lab of rawCatalog.labs) {
      if (!lab || typeof lab !== "object" || typeof lab.id !== "string" || !lab.id.trim()) {
        continue;
      }
      cleanLabs.push({
        id: lab.id,
        slug: typeof lab.slug === "string" ? lab.slug : lab.id.toLowerCase(),
        title: typeof lab.title === "string" ? lab.title : lab.id,
        shortTitle: typeof lab.shortTitle === "string" ? lab.shortTitle : lab.id,
        category: typeof lab.category === "string" ? lab.category : "Data Pipeline",
        difficulty: typeof lab.difficulty === "string" ? lab.difficulty : "Intermediate",
        estimatedMinutes: Number.isFinite(lab.estimatedMinutes) ? lab.estimatedMinutes : 25,
        isFreeSample: Boolean(lab.isFreeSample),
        brief: lab.brief && typeof lab.brief === "object" ? lab.brief : {},
        investigation: lab.investigation && typeof lab.investigation === "object" ? lab.investigation : {},
        diagnosis: lab.diagnosis && typeof lab.diagnosis === "object" ? lab.diagnosis : {},
        remediation: lab.remediation && typeof lab.remediation === "object" ? lab.remediation : {},
        verification: lab.verification && typeof lab.verification === "object" ? lab.verification : {},
        challenge: lab.challenge && typeof lab.challenge === "object" ? lab.challenge : {},
        completion: lab.completion && typeof lab.completion === "object" ? lab.completion : {},
        localLinks: lab.localLinks && typeof lab.localLinks === "object" ? lab.localLinks : {},
      });
    }
    return {
      version: typeof rawCatalog.version === "string" ? rawCatalog.version : "1.1.0-rc1",
      edition: typeof rawCatalog.edition === "string" ? rawCatalog.edition : "Complete Offline Studio",
      isPublicDemo: Boolean(rawCatalog.isPublicDemo),
      labs: cleanLabs,
      error: cleanLabs.length === 0 ? "No laboratories are loaded in this studio bundle." : null,
    };
  }

  function hasForbiddenKeyDeep(obj, depth) {
    if (depth > 8 || !obj || typeof obj !== "object") {
      return false;
    }
    if (Array.isArray(obj)) {
      return obj.some((item) => hasForbiddenKeyDeep(item, depth + 1));
    }
    for (const key of Object.keys(obj)) {
      if (FORBIDDEN_KEYS.has(key)) {
        return true;
      }
      if (hasForbiddenKeyDeep(obj[key], depth + 1)) {
        return true;
      }
    }
    return false;
  }

  function sanitizeStringArray(arr, maxLen) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (const item of arr) {
      if (typeof item === "string" && item.length <= 120 && !seen.has(item)) {
        seen.add(item);
        out.push(item);
        if (out.length >= maxLen) break;
      }
    }
    return out;
  }

  function sanitizeIntArray(arr, minVal, maxVal) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (const item of arr) {
      if (Number.isInteger(item) && item >= minVal && item <= maxVal && !seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
    return out.sort((a, b) => a - b);
  }

  function validateProgressPayload(rawText, allowedLabIds) {
    if (typeof rawText !== "string" || !rawText.trim()) {
      return { ok: false, error: "Import payload is empty." };
    }
    if (rawText.length > MAX_IMPORT_BYTES) {
      return { ok: false, error: "Import file exceeds 64 KB safety limit." };
    }
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (_err) {
      return { ok: false, error: "Invalid JSON syntax." };
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "Progress file must be a JSON object." };
    }
    if (hasForbiddenKeyDeep(parsed, 0)) {
      return { ok: false, error: "Rejected unsafe object keys in import payload." };
    }
    if (parsed.product !== PRODUCT_ID || parsed.schemaVersion !== SCHEMA_VERSION) {
      return {
        ok: false,
        error: "Unrecognized progress file format or incompatible schemaVersion.",
      };
    }
    if (!parsed.labs || typeof parsed.labs !== "object" || Array.isArray(parsed.labs)) {
      return { ok: false, error: "Missing 'labs' progress map." };
    }

    const cleanState = createInitialState(allowedLabIds);
    cleanState.theme = parsed.theme === "dark" ? "dark" : "light";
    if (typeof parsed.activeLabId === "string" && allowedLabIds.includes(parsed.activeLabId)) {
      cleanState.activeLabId = parsed.activeLabId;
    }

    for (const labId of allowedLabIds) {
      const rawLab = Object.prototype.hasOwnProperty.call(parsed.labs, labId)
        ? parsed.labs[labId]
        : null;
      if (!rawLab || typeof rawLab !== "object" || Array.isArray(rawLab)) {
        continue;
      }
      const lp = createEmptyLabProgress();
      if (
        Number.isInteger(rawLab.currentStageIndex) &&
        rawLab.currentStageIndex >= 0 &&
        rawLab.currentStageIndex < STAGE_IDS.length
      ) {
        lp.currentStageIndex = rawLab.currentStageIndex;
      }
      const visited = sanitizeIntArray(rawLab.visitedStages, 0, STAGE_IDS.length - 1);
      if (!visited.includes(0)) visited.unshift(0);
      if (!visited.includes(lp.currentStageIndex)) visited.push(lp.currentStageIndex);
      lp.visitedStages = visited.sort((a, b) => a - b);
      lp.inspectedProbes = sanitizeStringArray(rawLab.inspectedProbes, 20);
      lp.revealedHints =
        Number.isInteger(rawLab.revealedHints) && rawLab.revealedHints >= 0 && rawLab.revealedHints <= 10
          ? rawLab.revealedHints
          : 0;
      lp.selectedDiagnosisId =
        typeof rawLab.selectedDiagnosisId === "string" && rawLab.selectedDiagnosisId.length <= 64
          ? rawLab.selectedDiagnosisId
          : null;
      lp.diagnosisCorrect = Boolean(rawLab.diagnosisCorrect);
      lp.diagnosisAttempts =
        Number.isInteger(rawLab.diagnosisAttempts) &&
        rawLab.diagnosisAttempts >= 0 &&
        rawLab.diagnosisAttempts <= 100
          ? rawLab.diagnosisAttempts
          : 0;
      lp.mutationTriggered = Boolean(rawLab.mutationTriggered);
      lp.challengeHintsRevealed =
        Number.isInteger(rawLab.challengeHintsRevealed) &&
        rawLab.challengeHintsRevealed >= 0 &&
        rawLab.challengeHintsRevealed <= 10
          ? rawLab.challengeHintsRevealed
          : 0;
      lp.selfAssessmentChecked = sanitizeStringArray(rawLab.selfAssessmentChecked, 20);
      lp.solutionRevealed = Boolean(rawLab.solutionRevealed);
      lp.completed = Boolean(rawLab.completed);
      lp.completedAtUtc =
        lp.completed && typeof rawLab.completedAtUtc === "string" && rawLab.completedAtUtc.length <= 40
          ? rawLab.completedAtUtc
          : null;
      cleanState.labs[labId] = lp;
    }

    return { ok: true, state: cleanState };
  }

  function createSafeStorage(storageObj) {
    let inMemory = null;
    let mode = "memory";
    if (storageObj) {
      try {
        const probeKey = "__dfa_probe__";
        storageObj.setItem(probeKey, "1");
        storageObj.removeItem(probeKey);
        mode = "localStorage";
      } catch (_err) {
        mode = "memory";
      }
    }
    return {
      mode,
      load(allowedLabIds) {
        let raw = null;
        if (mode === "localStorage") {
          try {
            raw = storageObj.getItem(STORAGE_KEY);
          } catch (_err) {
            raw = inMemory;
          }
        } else {
          raw = inMemory;
        }
        if (!raw) return createInitialState(allowedLabIds);
        const res = validateProgressPayload(raw, allowedLabIds);
        return res.ok ? res.state : createInitialState(allowedLabIds);
      },
      save(state) {
        const serialized = JSON.stringify(state);
        inMemory = serialized;
        if (mode === "localStorage") {
          try {
            storageObj.setItem(STORAGE_KEY, serialized);
            return true;
          } catch (_err) {
            return false;
          }
        }
        return false;
      },
      clear() {
        inMemory = null;
        if (mode === "localStorage") {
          try {
            storageObj.removeItem(STORAGE_KEY);
          } catch (_err) {
            // ignore
          }
        }
      },
    };
  }

  function goToStage(state, labId, stageIndex) {
    if (!state.labs[labId]) return false;
    if (!Number.isInteger(stageIndex) || stageIndex < 0 || stageIndex >= STAGE_IDS.length) {
      return false;
    }
    const lp = state.labs[labId];
    lp.currentStageIndex = stageIndex;
    if (!lp.visitedStages.includes(stageIndex)) {
      lp.visitedStages.push(stageIndex);
      lp.visitedStages.sort((a, b) => a - b);
    }
    if (stageIndex === STAGE_IDS.length - 1 && lp.diagnosisCorrect && !lp.completed) {
      lp.completed = true;
      lp.completedAtUtc = new Date().toISOString();
    }
    return true;
  }

  function recordProbeInspection(state, labId, probeId) {
    const lp = state.labs[labId];
    if (!lp || typeof probeId !== "string" || !probeId) return false;
    if (!lp.inspectedProbes.includes(probeId)) {
      lp.inspectedProbes.push(probeId);
    }
    return true;
  }

  function revealNextHint(state, labId, totalHints, isChallenge) {
    const lp = state.labs[labId];
    if (!lp || !Number.isInteger(totalHints) || totalHints <= 0) return 0;
    if (isChallenge) {
      if (lp.challengeHintsRevealed < totalHints) {
        lp.challengeHintsRevealed += 1;
      }
      return lp.challengeHintsRevealed;
    }
    if (lp.revealedHints < totalHints) {
      lp.revealedHints += 1;
    }
    return lp.revealedHints;
  }

  function evaluateDiagnosis(state, lab, optionId) {
    const lp = state.labs[lab.id];
    const options = Array.isArray(lab.diagnosis && lab.diagnosis.options) ? lab.diagnosis.options : [];
    const chosen = options.find((o) => o && o.id === optionId);
    if (!lp || !chosen) {
      return { ok: false, correct: false, feedback: "Invalid diagnosis selection." };
    }
    lp.selectedDiagnosisId = chosen.id;
    lp.diagnosisAttempts += 1;
    lp.diagnosisCorrect = Boolean(chosen.isCorrect);
    return {
      ok: true,
      correct: Boolean(chosen.isCorrect),
      feedback: typeof chosen.feedback === "string" ? chosen.feedback : "",
      evidenceRef: typeof chosen.evidenceRef === "string" ? chosen.evidenceRef : "",
    };
  }

  function toggleSelfAssessment(state, labId, criterionId) {
    const lp = state.labs[labId];
    if (!lp || typeof criterionId !== "string") return false;
    const idx = lp.selfAssessmentChecked.indexOf(criterionId);
    if (idx === -1) {
      lp.selfAssessmentChecked.push(criterionId);
      return true;
    }
    lp.selfAssessmentChecked.splice(idx, 1);
    return false;
  }

  function markLabCompleted(state, labId) {
    const lp = state.labs[labId];
    if (!lp) return false;
    lp.completed = true;
    lp.completedAtUtc = new Date().toISOString();
    if (!lp.visitedStages.includes(STAGE_IDS.length - 1)) {
      lp.visitedStages.push(STAGE_IDS.length - 1);
    }
    return true;
  }

  function resetLab(state, labId) {
    if (!state.labs[labId]) return false;
    state.labs[labId] = createEmptyLabProgress();
    return true;
  }

  function computeLabCompletionPercent(lp) {
    if (!lp) return 0;
    if (lp.completed) return 100;
    let score = 0;
    // 7 stages visited (up to 50%) + diagnosis correct (35%) + probe inspected (15%)
    const visitedFrac = Math.min(lp.visitedStages.length, STAGE_IDS.length) / STAGE_IDS.length;
    score += Math.round(visitedFrac * 50);
    if (lp.diagnosisCorrect) score += 35;
    if (lp.inspectedProbes.length > 0) score += 15;
    return Math.min(score, 95);
  }

  function computeOverallProgress(state, labIds) {
    if (!labIds || labIds.length === 0) {
      return { completedLabs: 0, totalLabs: 0, percent: 0 };
    }
    let sum = 0;
    let completedLabs = 0;
    for (const id of labIds) {
      const lp = state.labs[id];
      if (lp && lp.completed) completedLabs += 1;
      sum += computeLabCompletionPercent(lp);
    }
    return {
      completedLabs,
      totalLabs: labIds.length,
      percent: Math.round(sum / labIds.length),
    };
  }

  function exportProgressJson(state) {
    return JSON.stringify(state, null, 2);
  }

  return {
    SCHEMA_VERSION,
    PRODUCT_ID,
    STORAGE_KEY,
    STAGE_IDS,
    createEmptyLabProgress,
    createInitialState,
    normalizeCatalog,
    validateProgressPayload,
    createSafeStorage,
    goToStage,
    recordProbeInspection,
    revealNextHint,
    evaluateDiagnosis,
    toggleSelfAssessment,
    markLabCompleted,
    resetLab,
    computeLabCompletionPercent,
    computeOverallProgress,
    exportProgressJson,
  };
});
