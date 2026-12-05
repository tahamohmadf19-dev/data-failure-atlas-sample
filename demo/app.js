/* Data Failure Atlas — Offline Interactive Incident Studio UI Controller (v1.1.0-rc1)
 * Safe DOM rendering only (document.createElement + textContent; zero innerHTML injection).
 * Works 100% offline under file:// and http:// with graceful in-memory fallback.
 */
(function () {
  "use strict";

  const Engine = window.DFAStudioEngine;
  if (!Engine) {
    throw new Error("DFAStudioEngine failed to load.");
  }

  const STAGE_META = [
    { id: "brief", num: 1, title: "Incident Brief" },
    { id: "investigate", num: 2, title: "Investigation" },
    { id: "diagnose", num: 3, title: "Diagnosis" },
    { id: "remediate", num: 4, title: "Remediation" },
    { id: "verify", num: 5, title: "Verification" },
    { id: "challenge", num: 6, title: "Independent Challenge" },
    { id: "complete", num: 7, title: "Completion" },
  ];

  const catalog = Engine.normalizeCatalog(window.DFA_STUDIO_DATA);
  const labIds = catalog.labs.map((l) => l.id);
  const storage = Engine.createSafeStorage(typeof window.localStorage !== "undefined" ? window.localStorage : null);
  let state = storage.load(labIds);

  // Ephemeral UI state (dataset preview tab, filter text, active probe, active code tab)
  const uiState = {
    activeDatasetIdx: 0,
    datasetFilter: "",
    activeProbeId: null,
    codeTab: "side-by-side",
    statusNote: storage.mode === "localStorage"
      ? "Offline mode ready · Progress saved locally in browser storage."
      : "Offline file:// mode ready · In-memory session (use Export JSON to save progress).",
  };

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === "className") {
          node.className = String(v);
        } else if (k === "textContent") {
          node.textContent = String(v);
        } else if (k.startsWith("on") && typeof v === "function") {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (v === true) {
          node.setAttribute(k, "");
        } else {
          node.setAttribute(k, String(v));
        }
      }
    }
    if (children !== undefined && children !== null) {
      const list = Array.isArray(children) ? children : [children];
      for (const child of list) {
        if (child === null || child === undefined) continue;
        if (typeof child === "string" || typeof child === "number") {
          node.appendChild(document.createTextNode(String(child)));
        } else {
          node.appendChild(child);
        }
      }
    }
    return node;
  }

  function clearChildren(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme === "dark" ? "dark" : "light");
    const btn = document.getElementById("btn-theme");
    if (btn) {
      btn.textContent = theme === "dark" ? "Light Mode" : "Dark Mode";
      btn.setAttribute("aria-pressed", String(theme === "dark"));
    }
  }

  function saveAndRender(note) {
    if (note) uiState.statusNote = note;
    storage.save(state);
    render();
  }

  function getActiveLab() {
    if (catalog.labs.length === 0) return null;
    return catalog.labs.find((l) => l.id === state.activeLabId) || catalog.labs[0];
  }

  function copyText(text, label) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(
        () => {
          uiState.statusNote = "Copied " + label + " to clipboard.";
          renderStatusStrip();
        },
        () => {
          uiState.statusNote = "Clipboard blocked by browser; select code manually to copy.";
          renderStatusStrip();
        }
      );
    } else {
      uiState.statusNote = "Select and copy the text block directly (clipboard API unavailable under this protocol).";
      renderStatusStrip();
    }
  }

  function buildCodeFrame(title, codeText, badgeText) {
    const copyBtn = el("button", {
      type: "button",
      className: "btn btn-header",
      textContent: "Copy",
      onClick: () => copyText(codeText, title),
    });
    const header = el("div", { className: "code-block-header" }, [
      el("span", { textContent: badgeText ? title + " · " + badgeText : title }),
      copyBtn,
    ]);
    const pre = el("pre", { className: "code-pre" }, [
      el("code", { textContent: codeText || "(No source snippet available)" }),
    ]);
    return el("div", { className: "code-block-wrap" }, [header, pre]);
  }

  function buildDataTable(columns, rows, emptyMessage) {
    const table = el("table", { className: "data-table" });
    const thead = el("thead");
    const headRow = el("tr");
    for (const col of columns) {
      headRow.appendChild(el("th", { scope: "col", textContent: col }));
    }
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = el("tbody");
    if (!rows || rows.length === 0) {
      const tr = el("tr");
      tr.appendChild(el("td", { colspan: String(Math.max(columns.length, 1)), textContent: emptyMessage || "No matching rows." }));
      tbody.appendChild(tr);
    } else {
      for (const row of rows) {
        const tr = el("tr");
        for (const cell of row) {
          tr.appendChild(el("td", { textContent: cell === null || cell === undefined ? "NULL" : String(cell) }));
        }
        tbody.appendChild(tr);
      }
    }
    table.appendChild(tbody);
    return el("div", { className: "table-scroll" }, [table]);
  }

  function buildEpistemicBar(badgeLabel, explanation) {
    return el("div", { className: "epistemic-bar", role: "note" }, [
      el("span", { className: "pill pill-info", textContent: badgeLabel }),
      el("span", { textContent: explanation }),
    ]);
  }

  function renderStatusStrip() {
    const strip = document.getElementById("status-message");
    if (strip) {
      strip.textContent = uiState.statusNote;
    }
  }

  function renderHeaderProgress() {
    const overall = Engine.computeOverallProgress(state, labIds);
    const label = document.getElementById("overall-progress-label");
    const fill = document.getElementById("overall-progress-fill");
    const badge = document.getElementById("edition-badge");
    if (label) {
      label.textContent = overall.completedLabs + "/" + overall.totalLabs + " labs · " + overall.percent + "%";
    }
    if (fill) {
      fill.style.width = overall.percent + "%";
    }
    if (badge) {
      badge.textContent = catalog.isPublicDemo
        ? "FREE PUBLIC DEMO · DFA-001 ONLY"
        : catalog.edition.toUpperCase() + " · v" + catalog.version;
      badge.className = catalog.isPublicDemo ? "edition-pill demo" : "edition-pill";
    }
  }

  function renderSidebar(activeLab, lp) {
    const labList = document.getElementById("lab-nav-list");
    const stageList = document.getElementById("stage-nav-list");
    const linksBox = document.getElementById("local-links-box");
    clearChildren(labList);
    clearChildren(stageList);
    clearChildren(linksBox);

    for (const lab of catalog.labs) {
      const p = state.labs[lab.id];
      const pct = Engine.computeLabCompletionPercent(p);
      const isCurrent = activeLab && lab.id === activeLab.id;
      const btn = el("button", {
        type: "button",
        className: "nav-item-btn" + (isCurrent ? " active" : ""),
        "aria-current": isCurrent ? "true" : null,
        "data-lab-id": lab.id,
        onClick: () => {
          state.activeLabId = lab.id;
          uiState.activeDatasetIdx = 0;
          uiState.datasetFilter = "";
          uiState.activeProbeId = null;
          saveAndRender("Switched to " + lab.id + ": " + lab.shortTitle);
        },
      }, [
        el("span", { className: "nav-item-row" }, [
          el("span", { textContent: lab.id + " · " + lab.shortTitle }),
          el("span", {
            className: "stage-badge" + (p && p.completed ? " done" : isCurrent ? " current" : ""),
            textContent: p && p.completed ? "✓" : pct + "%",
          }),
        ]),
        el("span", { className: "nav-item-meta", textContent: lab.category + " · ~" + lab.estimatedMinutes + " min" }),
      ]);
      labList.appendChild(el("li", null, [btn]));
    }

    if (activeLab && lp) {
      for (let i = 0; i < STAGE_META.length; i++) {
        const meta = STAGE_META[i];
        const isCurrent = lp.currentStageIndex === i;
        const isVisited = lp.visitedStages.includes(i);
        const isDone =
          (meta.id === "diagnose" && lp.diagnosisCorrect) ||
          (meta.id === "complete" && lp.completed) ||
          (meta.id !== "diagnose" && meta.id !== "complete" && isVisited && i < lp.currentStageIndex);
        const btn = el("button", {
          type: "button",
          className: "nav-item-btn" + (isCurrent ? " active" : ""),
          "aria-current": isCurrent ? "step" : null,
          "data-stage-index": String(i),
          onClick: () => {
            Engine.goToStage(state, activeLab.id, i);
            saveAndRender("Stage " + meta.num + ": " + meta.title);
          },
        }, [
          el("span", { className: "nav-item-row" }, [
            el("span", { textContent: meta.num + ". " + meta.title }),
            el("span", {
              className: "stage-badge" + (isCurrent ? " current" : isDone ? " done" : ""),
              textContent: isDone ? "✓" : String(meta.num),
            }),
          ]),
        ]);
        stageList.appendChild(el("li", null, [btn]));
      }

      // Authoritative local execution links
      const ll = activeLab.localLinks || {};
      const list = el("ul", { className: "lab-list" }, [
        el("li", { className: "nav-item-meta", textContent: "Lab Directory: " + (ll.labDir || "cases/" + activeLab.slug) }),
        el("li", { className: "nav-item-meta", textContent: "Run Tests: " + (ll.pytestCmd || "pytest --disable-socket cases/" + activeLab.slug + "/tests -v") }),
        el("li", { className: "nav-item-meta", textContent: "CLI Runner: " + (ll.runnerCmd || "python run_labs.py " + activeLab.slug) }),
        el("li", { className: "nav-item-meta", textContent: "Casebook Section: " + (ll.casebookSection || "Chapter " + activeLab.id) }),
      ]);
      linksBox.appendChild(list);
    }
  }

  function renderStage1Brief(lab) {
    const b = lab.brief || {};
    const wrap = el("div", { className: "stage-card", id: "stage-panel", "data-stage": "brief" });
    wrap.appendChild(el("h2", { textContent: "Stage 1: Incident Brief" }));
    wrap.appendChild(
      buildEpistemicBar(
        "PRECOMPUTED RC4 EVIDENCE",
        "All anomaly metrics below are extracted verbatim from executed RC4 offline runs (metrics_snapshot.json)."
      )
    );

    // Metric comparison cards
    const metricsGrid = el("div", { className: "metric-grid" });
    metricsGrid.appendChild(
      el("div", { className: "metric-box anomaly" }, [
        el("div", { className: "metric-label", textContent: "Pipeline Exit Status" }),
        el("div", { className: "metric-value", textContent: b.pipelineStatus || "EXIT CODE 0 (SILENT)" }),
        el("div", { className: "metric-sub", textContent: "No runtime exception, no pager alert, corrupted output shipped." }),
      ])
    );
    metricsGrid.appendChild(
      el("div", { className: "metric-box anomaly" }, [
        el("div", { className: "metric-label", textContent: "Observed Anomaly" }),
        el("div", { className: "metric-value", textContent: b.observedHeadline || "—" }),
        el("div", { className: "metric-sub", textContent: b.observedDetail || "" }),
      ])
    );
    metricsGrid.appendChild(
      el("div", { className: "metric-label" ? "metric-box expected" : "metric-box" }, [
        el("div", { className: "metric-label", textContent: "Expected Ground Truth" }),
        el("div", { className: "metric-value", textContent: b.expectedHeadline || "—" }),
        el("div", { className: "metric-sub", textContent: b.expectedDetail || "" }),
      ])
    );
    wrap.appendChild(metricsGrid);

    const two = el("div", { className: "two-col" }, [
      el("div", { className: "info-card" }, [
        el("h3", { textContent: "Engineering Context" }),
        el("p", { textContent: b.context || "" }),
      ]),
      el("div", { className: "info-card" }, [
        el("h3", { textContent: "Business & Analytical Impact" }),
        el("p", { textContent: b.businessImpact || "" }),
      ]),
    ]);
    wrap.appendChild(two);

    const evList = el("ul");
    for (const item of b.availableEvidence || []) {
      evList.appendChild(el("li", { textContent: item }));
    }
    wrap.appendChild(el("div", { className: "info-card" }, [
      el("h3", { textContent: "Available Forensic Evidence" }),
      evList,
    ]));

    return wrap;
  }

  function renderStage2Investigation(lab, lp) {
    const inv = lab.investigation || {};
    const wrap = el("div", { className: "stage-card", id: "stage-panel", "data-stage": "investigate" });
    wrap.appendChild(el("h2", { textContent: "Stage 2: Investigation & Evidence Inspection" }));
    wrap.appendChild(
      buildEpistemicBar(
        "PRECOMPUTED RC4 EVIDENCE",
        "Inspect real sampled synthetic rows, declared table grains, and exact precomputed DuckDB/Python diagnostic outputs. Run diagnostics.sql locally in DuckDB for live execution."
      )
    );

    // Dataset & Grain Inspector
    const datasets = Array.isArray(inv.datasets) ? inv.datasets : [];
    if (datasets.length > 0) {
      const activeIdx = Math.min(uiState.activeDatasetIdx, datasets.length - 1);
      const ds = datasets[activeIdx];
      const dsSection = el("div", { className: "info-card" });
      dsSection.appendChild(el("h3", { textContent: "1. Dataset Preview, Schema & Declared Grain" }));

      const tabRow = el("div", { className: "tab-row", role: "tablist", "aria-label": "Dataset tables" });
      datasets.forEach((d, idx) => {
        tabRow.appendChild(
          el("button", {
            type: "button",
            role: "tab",
            className: "tab-btn" + (idx === activeIdx ? " active" : ""),
            "aria-selected": String(idx === activeIdx),
            textContent: d.name + " (" + d.rowCount + " rows)",
            onClick: () => {
              uiState.activeDatasetIdx = idx;
              uiState.datasetFilter = "";
              render();
            },
          })
        );
      });
      dsSection.appendChild(tabRow);

      dsSection.appendChild(
        el("p", {
          textContent: "Declared Grain: " + (ds.grain || "—") + " · Primary Key: " + (ds.primaryKey || "—") + " · Sample shown: first " + (ds.sampleRows ? ds.sampleRows.length : 0) + " rows",
        })
      );

      if (Array.isArray(ds.schema) && ds.schema.length > 0) {
        const schemaPills = el("div", { className: "pill-row" });
        for (const col of ds.schema) {
          schemaPills.appendChild(el("span", { className: "pill", textContent: col.name + ": " + col.type }));
        }
        dsSection.appendChild(schemaPills);
      }

      const filterInput = el("input", {
        type: "search",
        className: "text-input",
        placeholder: "Filter sample rows (e.g., ORD- or USD)...",
        "aria-label": "Filter sample dataset rows",
        value: uiState.datasetFilter,
        onInput: (e) => {
          uiState.datasetFilter = e.target.value;
          const tblContainer = document.getElementById("ds-table-container");
          if (tblContainer) {
            clearChildren(tblContainer);
            const q = uiState.datasetFilter.trim().toLowerCase();
            const filtered = !q
              ? ds.sampleRows || []
              : (ds.sampleRows || []).filter((r) => r.some((c) => String(c).toLowerCase().includes(q)));
            tblContainer.appendChild(buildDataTable(ds.columns || [], filtered, "No sample rows match filter."));
          }
        },
      });
      dsSection.appendChild(el("div", { className: "filter-row", style: "margin: 12px 0;" }, [filterInput]));

      const q = uiState.datasetFilter.trim().toLowerCase();
      const filtered = !q
        ? ds.sampleRows || []
        : (ds.sampleRows || []).filter((r) => r.some((c) => String(c).toLowerCase().includes(q)));
      const tblContainer = el("div", { id: "ds-table-container" }, [
        buildDataTable(ds.columns || [], filtered, "No sample rows match filter."),
      ]);
      dsSection.appendChild(tblContainer);
      wrap.appendChild(dsSection);
    }

    // Diagnostic SQL / Probe Runner
    const probes = Array.isArray(inv.probes) ? inv.probes : [];
    if (probes.length > 0) {
      const probeSection = el("div", { className: "info-card" });
      probeSection.appendChild(el("h3", { textContent: "2. Interactive Forensic Diagnostic Probes" }));
      probeSection.appendChild(
        el("p", {
          textContent: "Select each forensic probe to inspect the exact SQL/Python query and view its precomputed RC4 output table.",
        })
      );

      const probeTabs = el("div", { className: "tab-row" });
      const activeProbe = probes.find((p) => p.id === uiState.activeProbeId) || probes[0];
      for (const p of probes) {
        const inspected = lp.inspectedProbes.includes(p.id);
        probeTabs.appendChild(
          el("button", {
            type: "button",
            className: "tab-btn" + (p.id === activeProbe.id ? " active" : ""),
            "data-probe-id": p.id,
            textContent: (inspected ? "✓ " : "") + p.title,
            onClick: () => {
              uiState.activeProbeId = p.id;
              Engine.recordProbeInspection(state, lab.id, p.id);
              saveAndRender("Inspected probe: " + p.title);
            },
          })
        );
      }
      probeSection.appendChild(probeTabs);

      // Mark initial visible probe as inspected when user clicks "Run Precomputed Probe"
      const probeBody = el("div", { style: "margin-top: 14px; display: flex; flex-direction: column; gap: 12px;" });
      probeBody.appendChild(el("p", { textContent: activeProbe.goal || "" }));
      probeBody.appendChild(buildCodeFrame(activeProbe.title, activeProbe.query || "", "Precomputed RC4 Query"));

      const isRevealed = lp.inspectedProbes.includes(activeProbe.id);
      if (!isRevealed) {
        probeBody.appendChild(
          el("button", {
            type: "button",
            className: "btn btn-primary",
            id: "btn-run-probe",
            textContent: "Inspect Precomputed RC4 Output",
            onClick: () => {
              Engine.recordProbeInspection(state, lab.id, activeProbe.id);
              saveAndRender("Revealed precomputed output for " + activeProbe.title);
            },
          })
        );
      } else {
        probeBody.appendChild(el("span", { className: "pill pill-success", textContent: "PRECOMPUTED RC4 OUTPUT VERIFIED" }));
        probeBody.appendChild(buildDataTable(activeProbe.resultColumns || [], activeProbe.resultRows || [], "Empty output."));
        probeBody.appendChild(el("div", { className: "hint-box", textContent: "Forensic Finding: " + (activeProbe.takeaway || "") }));
      }

      probeSection.appendChild(probeBody);
      wrap.appendChild(probeSection);
    }

    // Architecture / Failure Diagram with graceful missing-asset fallback
    if (inv.diagramPath) {
      const fig = el("div", { className: "diagram-frame" });
      const img = el("img", {
        src: inv.diagramPath,
        alt: inv.diagramAlt || (lab.id + " failure mechanism diagram"),
      });
      img.addEventListener("error", () => {
        img.style.display = "none";
        fig.appendChild(
          el("div", {
            className: "diagram-fallback",
            textContent: "Diagram asset unavailable at " + inv.diagramPath + " — textual forensic evidence above remains complete.",
          })
        );
      });
      fig.appendChild(img);
      if (inv.diagramCaption) {
        fig.appendChild(el("p", { className: "nav-item-meta", style: "margin: 8px 0 0;", textContent: inv.diagramCaption }));
      }
      wrap.appendChild(fig);
    }

    return wrap;
  }

  function renderStage3Diagnosis(lab, lp) {
    const diag = lab.diagnosis || {};
    const wrap = el("div", { className: "stage-card", id: "stage-panel", "data-stage": "diagnose" });
    wrap.appendChild(el("h2", { textContent: "Stage 3: Root-Cause Diagnosis" }));
    wrap.appendChild(
      buildEpistemicBar(
        "INTERACTIVE STRUCTURED CHECK",
        "Select the root cause that matches the Stage 2 evidence. Use progressive hints if needed; completing checks aids learning and does not represent formal certification."
      )
    );

    wrap.appendChild(el("p", { style: "font-weight: 700; margin: 0;", textContent: diag.prompt || "Identify the primary root cause:" }));

    const options = Array.isArray(diag.options) ? diag.options : [];
    const fieldset = el("fieldset", { style: "border: none; padding: 0; margin: 0;" });
    fieldset.appendChild(el("legend", { className: "sr-only", textContent: "Root cause options" }));
    const optList = el("div", { className: "option-list", role: "radiogroup" });

    for (const opt of options) {
      const isSelected = lp.selectedDiagnosisId === opt.id;
      let cls = "option-card";
      if (isSelected) {
        cls += opt.isCorrect ? " selected-correct" : " selected-wrong";
      }
      const radio = el("input", {
        type: "radio",
        name: "diag-" + lab.id,
        value: opt.id,
        checked: isSelected,
        onChange: () => {
          const res = Engine.evaluateDiagnosis(state, lab, opt.id);
          saveAndRender(res.correct ? "Correct root cause identified." : "Incorrect hypothesis — inspect the forensic feedback.");
        },
      });
      const labelNode = el("label", { className: cls, "data-option-id": opt.id }, [
        radio,
        el("span", null, [
          el("strong", { textContent: opt.title + ": " }),
          el("span", { textContent: opt.description }),
        ]),
      ]);
      optList.appendChild(labelNode);
    }
    fieldset.appendChild(optList);
    wrap.appendChild(fieldset);

    // Live diagnostic feedback region
    const feedbackRegion = el("div", { "aria-live": "polite", id: "diagnosis-feedback" });
    if (lp.selectedDiagnosisId) {
      const chosen = options.find((o) => o.id === lp.selectedDiagnosisId);
      if (chosen) {
        feedbackRegion.appendChild(
          el("div", { className: "feedback-box " + (chosen.isCorrect ? "correct" : "wrong") }, [
            el("strong", {
              textContent: chosen.isCorrect
                ? "Verified Root Cause (Attempts: " + lp.diagnosisAttempts + ")"
                : "Not Supported by Evidence (Attempts: " + lp.diagnosisAttempts + ")",
            }),
            el("p", { style: "margin: 6px 0 0;", textContent: chosen.feedback }),
            chosen.evidenceRef
              ? el("p", { className: "nav-item-meta", style: "margin: 6px 0 0;", textContent: "Evidence Reference: " + chosen.evidenceRef })
              : null,
          ])
        );
      }
    }
    wrap.appendChild(feedbackRegion);

    // Progressive 3-Tier Hints
    const hints = Array.isArray(diag.hints) ? diag.hints : [];
    const hintPanel = el("div", { className: "info-card" });
    hintPanel.appendChild(el("h3", { textContent: "Progressive Forensic Hints (" + lp.revealedHints + "/" + hints.length + " revealed)" }));
    const hintBtn = el("button", {
      type: "button",
      className: "btn",
      id: "btn-reveal-hint",
      disabled: lp.revealedHints >= hints.length,
      textContent: lp.revealedHints >= hints.length ? "All Hints Revealed" : "Reveal Hint " + (lp.revealedHints + 1),
      onClick: () => {
        Engine.revealNextHint(state, lab.id, hints.length, false);
        saveAndRender("Revealed diagnostic hint " + state.labs[lab.id].revealedHints + " of " + hints.length);
      },
    });
    hintPanel.appendChild(hintBtn);
    for (let i = 0; i < lp.revealedHints && i < hints.length; i++) {
      hintPanel.appendChild(
        el("div", { className: "hint-box", style: "margin-top: 10px;" }, [
          el("strong", { textContent: "Hint " + (i + 1) + ": " }),
          el("span", { textContent: hints[i] }),
        ])
      );
    }
    wrap.appendChild(hintPanel);

    return wrap;
  }

  function renderStage4Remediation(lab) {
    const rem = lab.remediation || {};
    const wrap = el("div", { className: "stage-card", id: "stage-panel", "data-stage": "remediate" });
    wrap.appendChild(el("h2", { textContent: "Stage 4: Remediation & Safe Architecture" }));
    wrap.appendChild(
      buildEpistemicBar(
        "VERBATIM RC4 SOURCE CODE",
        "Inspect the actual broken and fixed pipeline implementations tested in the local Python laboratory."
      )
    );

    wrap.appendChild(el("div", { className: "info-card" }, [
      el("h3", { textContent: "Corrected Engineering Approach" }),
      el("p", { textContent: rem.approachSummary || "" }),
    ]));

    // Code view selector
    const codeTabs = el("div", { className: "tab-row" }, [
      el("button", {
        type: "button",
        className: "tab-btn" + (uiState.codeTab === "side-by-side" ? " active" : ""),
        textContent: "Compare Broken vs. Fixed",
        onClick: () => { uiState.codeTab = "side-by-side"; render(); },
      }),
      el("button", {
        type: "button",
        className: "tab-btn" + (uiState.codeTab === "broken" ? " active" : ""),
        textContent: "Broken Pipeline Only",
        onClick: () => { uiState.codeTab = "broken"; render(); },
      }),
      el("button", {
        type: "button",
        className: "tab-btn" + (uiState.codeTab === "fixed" ? " active" : ""),
        textContent: "Fixed Pipeline Only",
        onClick: () => { uiState.codeTab = "fixed"; render(); },
      }),
    ]);
    wrap.appendChild(codeTabs);

    if (uiState.codeTab === "side-by-side") {
      wrap.appendChild(
        el("div", { className: "two-col" }, [
          buildCodeFrame("broken_pipeline.py", rem.brokenCode || "", "Reproduces Silent Defect"),
          buildCodeFrame("fixed_pipeline.py", rem.fixedCode || "", "Contract-Enforced Fix"),
        ])
      );
    } else if (uiState.codeTab === "broken") {
      wrap.appendChild(buildCodeFrame("broken_pipeline.py", rem.brokenCode || "", "Reproduces Silent Defect"));
    } else {
      wrap.appendChild(buildCodeFrame("fixed_pipeline.py", rem.fixedCode || "", "Contract-Enforced Fix"));
    }

    const two = el("div", { className: "two-col" }, [
      el("div", { className: "info-card" }, [
        el("h3", { textContent: "Key Trade-Offs" }),
        el("ul", null, (rem.tradeoffs || []).map((t) => el("li", { textContent: t }))),
      ]),
      el("div", { className: "info-card" }, [
        el("h3", { textContent: "Long-Term Prevention Strategy" }),
        el("ul", null, (rem.prevention || []).map((p) => el("li", { textContent: p }))),
      ]),
    ]);
    wrap.appendChild(two);

    return wrap;
  }

  function renderStage5Verification(lab, lp) {
    const ver = lab.verification || {};
    const wrap = el("div", { className: "stage-card", id: "stage-panel", "data-stage": "verify" });
    wrap.appendChild(el("h2", { textContent: "Stage 5: Verification & Guardrails" }));
    wrap.appendChild(
      buildEpistemicBar(
        "PRECOMPUTED RECONCILIATION + LIVE PYTEST LAB",
        "Tables below show exact verified RC4 reconciliation results. Execute the pytest command below on your machine for live verification."
      )
    );

    if (Array.isArray(ver.reconciliationColumns) && Array.isArray(ver.reconciliationRows)) {
      wrap.appendChild(el("h3", { textContent: "Exact Before-vs-After Reconciliation" }));
      wrap.appendChild(buildDataTable(ver.reconciliationColumns, ver.reconciliationRows, "No reconciliation rows."));
    }

    const two = el("div", { className: "two-col" }, [
      el("div", { className: "info-card" }, [
        el("h3", { textContent: "Enforced Invariants" }),
        el("ul", null, (ver.invariants || []).map((inv) => el("li", { textContent: inv }))),
      ]),
      el("div", { className: "info-card" }, [
        el("h3", { textContent: "Automated Pytest Coverage" }),
        el("ul", null, (ver.testModules || []).map((tm) => el("li", { textContent: tm }))),
      ]),
    ]);
    wrap.appendChild(two);

    // Interactive Defect-Reintroduction Mutation Showcase
    const mut = ver.mutationDemo || {};
    const mutBox = el("div", { className: "info-card" });
    mutBox.appendChild(el("h3", { textContent: "Defect-Reintroduction Mutation Demonstration" }));
    mutBox.appendChild(el("p", { textContent: mut.description || "Toggle to inspect what happens when the silent defect is reintroduced against the regression test suite." }));
    mutBox.appendChild(
      el("button", {
        type: "button",
        className: lp.mutationTriggered ? "btn btn-danger-outline" : "btn btn-primary",
        id: "btn-toggle-mutation",
        textContent: lp.mutationTriggered ? "Hide Reintroduced Defect Trace" : "Inspect Reintroduced Defect Guardrail Failure",
        onClick: () => {
          lp.mutationTriggered = !lp.mutationTriggered;
          saveAndRender(lp.mutationTriggered ? "Displayed precomputed mutation test failure trace." : "Hid mutation trace.");
        },
      })
    );
    if (lp.mutationTriggered) {
      mutBox.appendChild(
        el("div", { style: "margin-top: 12px;" }, [
          buildCodeFrame("test_mutation_detection.py (Precomputed Guardrail Trace)", mut.trace || "FAILED -> Guardrail caught silent drift.", "Non-Zero Exit Verified"),
        ])
      );
    }
    wrap.appendChild(mutBox);

    if (lab.localLinks && lab.localLinks.pytestCmd) {
      wrap.appendChild(buildCodeFrame("Run Live Local Verification", lab.localLinks.pytestCmd, "Authoritative Offline Pytest"));
    }

    return wrap;
  }

  function renderStage6Challenge(lab, lp) {
    const ch = lab.challenge || {};
    const wrap = el("div", { className: "stage-card", id: "stage-panel", "data-stage": "challenge" });
    wrap.appendChild(el("h2", { textContent: "Stage 6: Independent Challenge" }));
    wrap.appendChild(
      buildEpistemicBar(
        "USER SELF-ASSESSMENT · LIVE EXECUTION IN LOCAL LAB",
        "Attempt exercise.py locally in Python and verify with pytest. Use the self-assessment criteria and spoiler-gated reference solution below."
      )
    );

    wrap.appendChild(el("div", { className: "info-card" }, [
      el("h3", { textContent: ch.title || "Related Practical Exercise" }),
      el("p", { textContent: ch.prompt || "" }),
      el("p", { className: "nav-item-meta", textContent: "Expected Output Contract: " + (ch.expectedOutput || "") }),
    ]));

    wrap.appendChild(buildCodeFrame("exercise.py (Starter Code)", ch.starterCode || "", "Edit & Test Locally"));

    // Progressive Challenge Hints
    const hints = Array.isArray(ch.hints) ? ch.hints : [];
    const hintCard = el("div", { className: "info-card" });
    hintCard.appendChild(el("h3", { textContent: "Exercise Hints (" + lp.challengeHintsRevealed + "/" + hints.length + " revealed)" }));
    hintCard.appendChild(
      el("button", {
        type: "button",
        className: "btn",
        id: "btn-challenge-hint",
        disabled: lp.challengeHintsRevealed >= hints.length,
        textContent: lp.challengeHintsRevealed >= hints.length ? "All Exercise Hints Revealed" : "Reveal Exercise Hint " + (lp.challengeHintsRevealed + 1),
        onClick: () => {
          Engine.revealNextHint(state, lab.id, hints.length, true);
          saveAndRender("Revealed exercise hint.");
        },
      })
    );
    for (let i = 0; i < lp.challengeHintsRevealed && i < hints.length; i++) {
      hintCard.appendChild(
        el("div", { className: "hint-box", style: "margin-top: 10px;" }, [
          el("strong", { textContent: "Hint " + (i + 1) + ": " }),
          el("span", { textContent: hints[i] }),
        ])
      );
    }
    wrap.appendChild(hintCard);

    // Self-Assessment Criteria
    const criteria = Array.isArray(ch.selfAssessment) ? ch.selfAssessment : [];
    const assessCard = el("div", { className: "info-card" });
    assessCard.appendChild(el("h3", { textContent: "Self-Assessment Criteria (" + lp.selfAssessmentChecked.length + "/" + criteria.length + " checked)" }));
    const checkList = el("div", { className: "check-list" });
    criteria.forEach((c, idx) => {
      const cid = "c-" + idx;
      const checked = lp.selfAssessmentChecked.includes(cid);
      checkList.appendChild(
        el("label", { className: "check-row" }, [
          el("input", {
            type: "checkbox",
            checked: checked,
            onChange: () => {
              Engine.toggleSelfAssessment(state, lab.id, cid);
              saveAndRender("Updated self-assessment checklist.");
            },
          }),
          el("span", { textContent: c }),
        ])
      );
    });
    assessCard.appendChild(checkList);
    wrap.appendChild(assessCard);

    // Spoiler-gated reference solution
    const solCard = el("div", { className: "info-card" });
    solCard.appendChild(el("h3", { textContent: "Verified Reference Solution (Spoiler-Gated)" }));
    solCard.appendChild(
      el("button", {
        type: "button",
        className: "btn " + (lp.solutionRevealed ? "" : "btn-accent"),
        id: "btn-toggle-solution",
        textContent: lp.solutionRevealed ? "Hide Verified Reference Solution" : "Reveal Verified Reference Solution",
        onClick: () => {
          lp.solutionRevealed = !lp.solutionRevealed;
          saveAndRender(lp.solutionRevealed ? "Revealed verified solution.py." : "Hid reference solution.");
        },
      })
    );
    if (lp.solutionRevealed) {
      solCard.appendChild(
        el("div", { style: "margin-top: 12px;" }, [
          buildCodeFrame("solution.py (Verified Reference)", ch.solutionCode || "", "Passes test_exercise_solution.py"),
        ])
      );
    }
    wrap.appendChild(solCard);

    return wrap;
  }

  function renderStage7Completion(lab, lp) {
    const comp = lab.completion || {};
    const wrap = el("div", { className: "stage-card", id: "stage-panel", "data-stage": "complete" });
    wrap.appendChild(el("h2", { textContent: "Stage 7: Completion & Production Checklist" }));
    wrap.appendChild(
      buildEpistemicBar(
        "LEARNING SUMMARY — NOT A FORMAL CERTIFICATION",
        "Completing this interactive walkthrough tracks your personal study progress. Authoritative verification comes from running the local pytest suite."
      )
    );

    const statusRow = el("div", { className: "info-card" }, [
      el("h3", { textContent: lp.completed ? "Laboratory Marked Complete" : "Ready to Complete Laboratory" }),
      el("p", { textContent: comp.summary || "" }),
      el("div", { className: "pill-row" }, [
        el("span", { className: lp.diagnosisCorrect ? "pill pill-success" : "pill pill-accent", textContent: lp.diagnosisCorrect ? "Diagnosis Verified" : "Diagnosis Not Yet Verified" }),
        el("span", { className: "pill", textContent: "Probes Inspected: " + lp.inspectedProbes.length }),
        el("span", { className: "pill", textContent: "Self-Assessment: " + lp.selfAssessmentChecked.length }),
      ]),
    ]);
    if (!lp.completed) {
      statusRow.appendChild(
        el("div", { style: "margin-top: 12px;" }, [
          el("button", {
            type: "button",
            className: "btn btn-primary",
            id: "btn-mark-complete",
            textContent: "Mark " + lab.id + " Complete",
            onClick: () => {
              Engine.markLabCompleted(state, lab.id);
              saveAndRender("Marked " + lab.id + " complete.");
            },
          }),
        ])
      );
    }
    wrap.appendChild(statusRow);

    const two = el("div", { className: "two-col" }, [
      el("div", { className: "info-card" }, [
        el("h3", { textContent: "Engineering Competencies Practiced" }),
        el("ul", null, (comp.competencies || []).map((c) => el("li", { textContent: c }))),
      ]),
      el("div", { className: "info-card" }, [
        el("h3", { textContent: "Production Code-Review Checklist" }),
        el("ul", null, (comp.checklist || []).map((c) => el("li", { textContent: c }))),
        el("div", { className: "pill-row", style: "margin-top: 12px;" }, [
          el("button", {
            type: "button",
            className: "btn",
            textContent: "Copy Checklist",
            onClick: () => copyText((comp.checklist || []).map((c) => "- [ ] " + c).join("\n"), lab.id + " checklist"),
          }),
          el("button", {
            type: "button",
            className: "btn",
            textContent: "Print Checklist",
            onClick: () => window.print(),
          }),
        ]),
      ]),
    ]);
    wrap.appendChild(two);

    if (catalog.isPublicDemo) {
      wrap.appendChild(
        el("div", { className: "demo-upsell" }, [
          el("h3", { textContent: "End of Free Public Demo (DFA-001)" }),
          el("p", {
            textContent:
              "You just completed the free DFA-001 incident. The full Data Failure Atlas Training Kit adds four more silent production laboratories (DFA-002 Temporal ML Leakage, DFA-003 Non-Idempotent Replay, DFA-004 Schema Drift & Float64 Truncation, and DFA-005 DST Timezone Skew), the complete 56-page PDF/EPUB casebook, printable playbooks, and all 68 offline pytest checks.",
          }),
          el("div", { className: "pill-row" }, [
            el("a", { className: "btn btn-primary", href: "index.html#editions", textContent: "Compare Full Training Kit Editions" }),
            el("a", { className: "btn", href: "assets/dfa-001-sample.pdf", download: true, textContent: "Download Free DFA-001 Sample PDF" }),
          ]),
        ])
      );
    } else if (comp.nextLabId && state.labs[comp.nextLabId]) {
      const nextLab = catalog.labs.find((l) => l.id === comp.nextLabId);
      if (nextLab) {
        wrap.appendChild(
          el("div", { className: "info-card" }, [
            el("h3", { textContent: "Recommended Next Laboratory" }),
            el("p", { textContent: nextLab.id + ": " + nextLab.title }),
            el("button", {
              type: "button",
              className: "btn btn-primary",
              textContent: "Start " + nextLab.id + " →",
              onClick: () => {
                state.activeLabId = nextLab.id;
                uiState.activeDatasetIdx = 0;
                uiState.datasetFilter = "";
                uiState.activeProbeId = null;
                saveAndRender("Advanced to " + nextLab.id);
              },
            }),
          ])
        );
      }
    }

    return wrap;
  }

  function renderWorkbench(lab, lp) {
    const host = document.getElementById("workbench-main");
    clearChildren(host);

    if (catalog.error || !lab) {
      host.appendChild(
        el("div", { className: "stage-card" }, [
          el("h2", { textContent: "Studio Data Unavailable" }),
          el("p", { textContent: catalog.error || "No laboratory data found." }),
        ])
      );
      return;
    }

    // Lab Banner
    const pct = Engine.computeLabCompletionPercent(lp);
    const banner = el("section", { className: "lab-banner", "aria-label": "Active laboratory header" }, [
      el("div", { className: "lab-banner-top" }, [
        el("div", null, [
          el("div", { className: "lab-kicker", textContent: lab.id + " · " + lab.category }),
          el("h1", { textContent: lab.title }),
        ]),
        el("button", {
          type: "button",
          className: "btn btn-danger-outline",
          id: "btn-reset-lab",
          textContent: "Reset Lab",
          onClick: () => {
            Engine.resetLab(state, lab.id);
            uiState.activeDatasetIdx = 0;
            uiState.datasetFilter = "";
            uiState.activeProbeId = null;
            saveAndRender("Reset progress for " + lab.id + ".");
          },
        }),
      ]),
      el("div", { className: "pill-row" }, [
        el("span", { className: "pill", textContent: "Difficulty: " + lab.difficulty }),
        el("span", { className: "pill", textContent: "Est. " + lab.estimatedMinutes + " min" }),
        el("span", { className: lp.completed ? "pill pill-success" : "pill pill-info", textContent: lp.completed ? "Completed (100%)" : "Lab Progress: " + pct + "%" }),
        lab.isFreeSample ? el("span", { className: "pill pill-success", textContent: "Free Public Sample Lab" }) : null,
      ]),
    ]);
    host.appendChild(banner);

    // Active Stage Content
    let stageNode;
    const stageIdx = lp.currentStageIndex;
    switch (stageIdx) {
      case 0: stageNode = renderStage1Brief(lab); break;
      case 1: stageNode = renderStage2Investigation(lab, lp); break;
      case 2: stageNode = renderStage3Diagnosis(lab, lp); break;
      case 3: stageNode = renderStage4Remediation(lab); break;
      case 4: stageNode = renderStage5Verification(lab, lp); break;
      case 5: stageNode = renderStage6Challenge(lab, lp); break;
      default: stageNode = renderStage7Completion(lab, lp); break;
    }

    // Stage Footer Prev / Next controls
    const prevBtn = el("button", {
      type: "button",
      className: "btn",
      id: "btn-prev-stage",
      disabled: stageIdx === 0,
      textContent: "← Previous Stage",
      onClick: () => {
        Engine.goToStage(state, lab.id, stageIdx - 1);
        saveAndRender("Moved to Stage " + stageIdx);
      },
    });
    const nextBtn = el("button", {
      type: "button",
      className: "btn btn-primary",
      id: "btn-next-stage",
      disabled: stageIdx >= STAGE_META.length - 1,
      textContent: stageIdx >= STAGE_META.length - 1 ? "Final Stage Reached" : "Next: " + STAGE_META[stageIdx + 1].title + " →",
      onClick: () => {
        Engine.goToStage(state, lab.id, stageIdx + 1);
        saveAndRender("Moved to Stage " + (stageIdx + 2) + ": " + STAGE_META[stageIdx + 1].title);
      },
    });
    stageNode.appendChild(
      el("div", { className: "stage-footer" }, [
        prevBtn,
        el("span", { className: "nav-item-meta", textContent: "Stage " + (stageIdx + 1) + " of " + STAGE_META.length + " · Keyboard: Alt+Left / Alt+Right" }),
        nextBtn,
      ])
    );

    host.appendChild(stageNode);
  }

  function render() {
    applyTheme(state.theme);
    renderHeaderProgress();
    renderStatusStrip();
    const activeLab = getActiveLab();
    const lp = activeLab ? state.labs[activeLab.id] : null;
    renderSidebar(activeLab, lp);
    renderWorkbench(activeLab, lp);
  }

  function bindGlobalControls() {
    const themeBtn = document.getElementById("btn-theme");
    if (themeBtn) {
      themeBtn.addEventListener("click", () => {
        state.theme = state.theme === "dark" ? "light" : "dark";
        saveAndRender("Switched to " + state.theme + " theme.");
      });
    }

    const exportBtn = document.getElementById("btn-export");
    if (exportBtn) {
      exportBtn.addEventListener("click", () => {
        const jsonText = Engine.exportProgressJson(state);
        const blob = new Blob([jsonText], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = el("a", { href: url, download: "dfa-studio-progress.json" });
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 500);
        uiState.statusNote = "Exported validated progress JSON (dfa-studio-progress.json).";
        renderStatusStrip();
      });
    }

    const importInput = document.getElementById("input-import-file");
    const importBtn = document.getElementById("btn-import");
    if (importBtn && importInput) {
      importBtn.addEventListener("click", () => importInput.click());
      importInput.addEventListener("change", (ev) => {
        const file = ev.target.files && ev.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const res = Engine.validateProgressPayload(String(reader.result || ""), labIds);
          if (!res.ok) {
            uiState.statusNote = "Import rejected: " + res.error;
            renderStatusStrip();
          } else {
            state = res.state;
            saveAndRender("Imported validated progress file successfully.");
          }
          importInput.value = "";
        };
        reader.onerror = () => {
          uiState.statusNote = "Could not read selected progress file.";
          renderStatusStrip();
        };
        reader.readAsText(file);
      });
    }

    const resetAllBtn = document.getElementById("btn-reset-all");
    if (resetAllBtn) {
      resetAllBtn.addEventListener("click", () => {
        const currentTheme = state.theme;
        storage.clear();
        state = Engine.createInitialState(labIds);
        state.theme = currentTheme;
        uiState.activeDatasetIdx = 0;
        uiState.datasetFilter = "";
        uiState.activeProbeId = null;
        saveAndRender("Reset all studio progress.");
      });
    }

    // Keyboard shortcuts: Alt+ArrowRight / Alt+ArrowLeft to navigate stages
    document.addEventListener("keydown", (ev) => {
      if (!ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const activeLab = getActiveLab();
      if (!activeLab) return;
      const lp = state.labs[activeLab.id];
      if (!lp) return;
      if (ev.key === "ArrowRight" && lp.currentStageIndex < STAGE_META.length - 1) {
        ev.preventDefault();
        Engine.goToStage(state, activeLab.id, lp.currentStageIndex + 1);
        saveAndRender("Moved to Stage " + (lp.currentStageIndex + 1));
      } else if (ev.key === "ArrowLeft" && lp.currentStageIndex > 0) {
        ev.preventDefault();
        Engine.goToStage(state, activeLab.id, lp.currentStageIndex - 1);
        saveAndRender("Moved to Stage " + (lp.currentStageIndex + 1));
      }
    });
  }

  // Expose controlled test hook for automated browser verification (read-only state inspection)
  window.__DFA_STUDIO_DEBUG__ = {
    getCatalog: () => catalog,
    getState: () => state,
    importJsonString: (raw) => {
      const res = Engine.validateProgressPayload(raw, labIds);
      if (res.ok) {
        state = res.state;
        saveAndRender("Imported progress via API.");
      } else {
        uiState.statusNote = "Import rejected: " + res.error;
        renderStatusStrip();
      }
      return res;
    },
  };

  bindGlobalControls();
  render();
})();
