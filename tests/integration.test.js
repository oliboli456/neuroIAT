'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function runTest(name, fn) {
  try {
    fn();
    console.log('PASS:', name);
  } catch (err) {
    console.error('FAIL:', name);
    console.error(err);
    process.exitCode = 1;
  }
}

runTest('Every DOM ID referenced in app.js exists in index.html', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

  const idSet = new Set();
  const htmlIdRegex = /\bid="([^"]+)"/g;
  let match;
  while ((match = htmlIdRegex.exec(html)) !== null) {
    idSet.add(match[1]);
  }

  const refRegex = /\$\(\s*'([^']+)'\s*\)/g;
  const missing = [];
  while ((match = refRegex.exec(appJs)) !== null) {
    const refId = match[1];
    // Ignore dynamic fieldset IDs created by buildPHQ9Form
    if (refId.startsWith('fieldset-phq9_q')) continue;
    if (!idSet.has(refId)) {
      missing.push(refId);
    }
  }

  assert.deepStrictEqual(missing, [], 'Missing IDs in index.html: ' + missing.join(', '));
});

runTest('Full 7-block IATEngine simulation: repeat ignore, red X error penalty, timing, scoring & CSV export', () => {
  // Minimal mock DOM & browser timers inside a VM sandbox
  let nowMs = 1000.0;
  let nextTimerId = 1;
  const timers = new Map();
  let nextRafId = 1;
  const rafs = new Map();
  const windowListeners = new Map();

  function makeClassList(initial) {
    const set = new Set(initial || []);
    return {
      add: (...cls) => cls.forEach((c) => set.add(c)),
      remove: (...cls) => cls.forEach((c) => set.delete(c)),
      contains: (c) => set.has(c)
    };
  }

  function makeEl(initialClasses) {
    return {
      textContent: '',
      innerHTML: '',
      className: '',
      classList: makeClassList(initialClasses),
      addEventListener: () => {},
      removeEventListener: () => {}
    };
  }

  const sandbox = {
    console,
    Math,
    Date,
    Number,
    String,
    Boolean,
    Array,
    Object,
    JSON,
    performance: { now: () => nowMs },
    setTimeout: (fn, delay) => {
      const id = nextTimerId++;
      timers.set(id, { fn, runAt: nowMs + delay });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    requestAnimationFrame: (fn) => {
      const id = nextRafId++;
      rafs.set(id, fn);
      return id;
    },
    cancelAnimationFrame: (id) => rafs.delete(id),
    document: { activeElement: null },
    localStorage: (() => {
      const store = new Map();
      return {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k)
      };
    })()
  };

  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.window.addEventListener = (type, fn) => {
    if (!windowListeners.has(type)) windowListeners.set(type, new Set());
    windowListeners.get(type).add(fn);
  };
  sandbox.window.removeEventListener = (type, fn) => {
    if (windowListeners.has(type)) windowListeners.get(type).delete(fn);
  };

  vm.createContext(sandbox);

  ['js/config.js', 'js/scoring.js', 'js/storage.js', 'js/iat-engine.js'].forEach((file) => {
    const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
    vm.runInContext(code, sandbox, { filename: file });
  });

  function dispatchKey(key, opts) {
    const event = Object.assign(
      {
        key,
        code: key === ' ' ? 'Space' : 'Key' + key.toUpperCase(),
        repeat: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        preventDefault: () => {}
      },
      opts || {}
    );
    const set = windowListeners.get('keydown');
    if (set) {
      Array.from(set).forEach((fn) => fn(event));
    }
  }

  function flushTimersAndRaf() {
    // Advance clock to fire pending ITI timer
    if (timers.size > 0) {
      const entries = Array.from(timers.entries());
      timers.clear();
      entries.forEach(([, t]) => {
        nowMs = Math.max(nowMs, t.runAt);
        t.fn();
      });
    }
    if (rafs.size > 0) {
      const entries = Array.from(rafs.entries());
      rafs.clear();
      nowMs += 16.67;
      entries.forEach(([, fn]) => fn(nowMs));
    }
  }

  const els = {
    leftLabels: makeEl(),
    rightLabels: makeEl(),
    keymapLeft: makeEl(),
    keymapRight: makeEl(),
    instructionOverlay: makeEl(),
    blockTitle: makeEl(),
    blockTrialMeta: makeEl(),
    blockInstructionText: makeEl(),
    switchBanner: makeEl(['hidden']),
    wordReference: makeEl(['hidden']),
    startBlockBtn: makeEl(),
    stimulusArea: makeEl(['hidden']),
    fixationCross: makeEl(['hidden']),
    stimulusWord: makeEl(['hidden']),
    errorMark: makeEl(['hidden']),
    blockFooterStatus: makeEl(),
    pauseModal: makeEl(['hidden']),
    resumeBtn: makeEl(),
    abortBtn: makeEl()
  };

  let completedTrials = null;
  const engine = new sandbox.NeuroStudy.IATEngine(els, {
    initialPairing: 'me_hopeless_first',
    demoMode: true,
    onComplete: (trials) => {
      completedTrials = trials;
    }
  });

  engine.start();

  // Walk through all 7 blocks (4 trials each = 28 trials)
  for (let b = 0; b < 7; b++) {
    assert.strictEqual(engine.phase, 'instructions', `Expected instructions at block ${b + 1}`);
    if (b === 4) {
      assert.strictEqual(els.switchBanner.classList.contains('hidden'), false, 'Block 5 should show switch banner');
    }

    // Held-down Space repeat should be ignored
    dispatchKey(' ', { repeat: true });
    assert.strictEqual(engine.phase, 'instructions');

    // Fresh Space begins block -> enters 250ms ITI
    dispatchKey(' ');
    assert.strictEqual(engine.phase, 'iti');
    assert.strictEqual(els.fixationCross.classList.contains('hidden'), false);

    for (let t = 0; t < 4; t++) {
      flushTimersAndRaf();
      assert.strictEqual(engine.phase, 'stimulus');
      assert.strictEqual(
        els.stimulusWord.className,
        'iat-stimulus-word',
        'Stimulus word must remain neutral white without category/attribute color classes'
      );

      // Test Esc pause & resume on Block 2 trial 0: 15s pause must NOT leak into RT!
      if (b === 1 && t === 0) {
        nowMs += 200;
        dispatchKey('Escape', { code: 'Escape' });
        assert.strictEqual(engine.phase, 'paused');
        assert.strictEqual(els.pauseModal.classList.contains('hidden'), false);
        nowMs += 15000; // Wait 15 seconds while paused
        dispatchKey('Escape', { code: 'Escape' }); // Resume cleanly -> fresh ITI
        assert.strictEqual(engine.phase, 'iti');
        assert.strictEqual(els.pauseModal.classList.contains('hidden'), true);
        flushTimersAndRaf();
        assert.strictEqual(engine.phase, 'stimulus');
      }

      const correctKey = engine.trialState.trial.correctKey;
      const wrongKey = correctKey === 'e' ? 'i' : 'e';

      // Verify key repeat is ignored during stimulus
      nowMs += 100;
      dispatchKey(correctKey, { repeat: true });
      assert.strictEqual(engine.phase, 'stimulus');

      // Intentionally make an error on Block 3 trial 0 to test built-in error penalty
      if (b === 2 && t === 0) {
        nowMs += 300; // 400ms since onset
        dispatchKey(wrongKey);
        assert.strictEqual(engine.phase, 'stimulus', 'Must NOT advance on wrong key');
        assert.strictEqual(els.errorMark.classList.contains('hidden'), false, 'Red X must appear');
        nowMs += 450; // Total latency = 850ms
        dispatchKey(correctKey);
      } else {
        // Faster on Blocks 3-4 (Me+Hopeless: ~500ms) than Blocks 6-7 (Me+Hopeful: ~900ms)
        const targetRt = b === 5 || b === 6 ? 800 : 400;
        nowMs += targetRt;
        dispatchKey(correctKey);
      }
    }
  }

  assert.ok(Array.isArray(completedTrials), 'Engine should call onComplete');
  assert.strictEqual(completedTrials.length, 28, 'Demo mode should record 7 * 4 = 28 trials');

  // Verify Block 2 trial 1 latency was NOT contaminated by the 15s Esc pause (~500ms, not 15500ms!)
  const resumedTrial = completedTrials.find((tr) => tr.blockNumber === 2 && tr.trialInBlock === 1);
  assert.ok(resumedTrial.latencyMs >= 499 && resumedTrial.latencyMs <= 501, `Pause leaked into RT: ${resumedTrial.latencyMs}`);

  // Verify Block 3 trial 1 recorded error & full built-in penalty latency (~850ms)
  const errTrial = completedTrials.find((tr) => tr.blockNumber === 3 && tr.trialInBlock === 1);
  assert.strictEqual(errTrial.hadError, true);
  assert.strictEqual(errTrial.errorCount, 1);
  assert.ok(errTrial.firstResponseRtMs >= 399 && errTrial.firstResponseRtMs <= 401);
  assert.ok(errTrial.latencyMs >= 849 && errTrial.latencyMs <= 851);

  // Score IAT & PHQ-9 and persist to localStorage
  const iatScore = sandbox.NeuroStudy.Scoring.scoreIAT(completedTrials, 'me_hopeless_first');
  assert.ok(iatScore.dScore > 0, `Expected positive D-score (faster on Me+Hopeless), got ${iatScore.dScore}`);
  assert.strictEqual(iatScore.fastResponseFlag, false);

  const phq9Score = sandbox.NeuroStudy.Scoring.scorePHQ9([1, 2, 1, 2, 0, 1, 1, 0, 0], 42.5);
  assert.strictEqual(phq9Score.total, 8);
  assert.strictEqual(phq9Score.severity, 'Mild');

  const participant = {
    participantId: 'P01',
    groupCondition: 'Experimental',
    age: '16',
    grade: '11th',
    taskOrder: 'IAT_first',
    iatInitialPairing: 'me_hopeless_first',
    explicitHopelessness: 5,
    demoMode: true,
    completedAtIso: '2026-12-07T16:30:00.000Z'
  };

  const summary = sandbox.NeuroStudy.Storage.buildSummaryRecord(participant, iatScore, phq9Score);
  assert.strictEqual(summary.explicit_hopelessness_1to7, 5);
  sandbox.NeuroStudy.Storage.addSession(summary);
  const loaded = sandbox.NeuroStudy.Storage.loadSessions();
  assert.strictEqual(loaded.length, 1);
  assert.strictEqual(loaded[0].participant_id, 'P01');

  // Verify multi-laptop JSON backup & deduplicating merge
  const backupJson = sandbox.NeuroStudy.Storage.buildBackupJson([
    summary,
    Object.assign({}, summary, { participant_id: 'P02', timestamp_iso: '2026-12-07T17:00:00.000Z' })
  ]);
  const mergeRes = sandbox.NeuroStudy.Storage.mergeImportedSessions(backupJson);
  assert.strictEqual(mergeRes.added, 1);
  assert.strictEqual(mergeRes.skipped, 1);
  assert.strictEqual(mergeRes.total, 2);

  const summaryCsv = sandbox.NeuroStudy.Storage.buildSummaryCsv(sandbox.NeuroStudy.Storage.loadSessions());
  assert.strictEqual(summaryCsv.trim().split('\r\n').length, 3); // header + P01 + P02

  const rawCsv = sandbox.NeuroStudy.Storage.buildRawTrialsCsv(participant, completedTrials);
  assert.strictEqual(rawCsv.trim().split('\r\n').length, 29); // header + 28 trials

  // Verify default facilitator password (1103) and password change persistence
  assert.strictEqual(sandbox.NeuroStudy.Storage.getFacilitatorPassword(), '1103');
  assert.strictEqual(sandbox.NeuroStudy.Storage.verifyFacilitatorPassword('1103'), true);
  assert.strictEqual(sandbox.NeuroStudy.Storage.verifyFacilitatorPassword('9999'), false);
  sandbox.NeuroStudy.Storage.setFacilitatorPassword('2468');
  assert.strictEqual(sandbox.NeuroStudy.Storage.verifyFacilitatorPassword('1103'), false);
  assert.strictEqual(sandbox.NeuroStudy.Storage.verifyFacilitatorPassword('2468'), true);

  // Verify Google Sheets Cloud Sync URL is configured by default & generates collision-free IDs
  assert.strictEqual(sandbox.NeuroStudy.Storage.isCloudSyncConfigured(), true);
  assert.strictEqual(sandbox.NeuroStudy.Storage.getIdPrefix(), 'P');
  const defaultCloudId = sandbox.NeuroStudy.Storage.getNextAutoParticipantId('P');
  assert.ok(/^P-\d{4}$/.test(defaultCloudId), `Expected collision-free ID like P-1234, got ${defaultCloudId}`);

  sandbox.NeuroStudy.Storage.setIdPrefix('b');
  assert.strictEqual(sandbox.NeuroStudy.Storage.getIdPrefix(), 'B');
  const prefixCloudId = sandbox.NeuroStudy.Storage.getNextAutoParticipantId();
  assert.ok(/^B-\d{4}$/.test(prefixCloudId), `Expected collision-free ID like B-1234, got ${prefixCloudId}`);

  // Verify sequential fallback when Cloud Sync endpoint is unset
  sandbox.NeuroStudy.Config.CLOUD_SYNC.ENDPOINT_URL = '';
  sandbox.NeuroStudy.Storage.setCloudSyncUrl('');
  assert.strictEqual(sandbox.NeuroStudy.Storage.isCloudSyncConfigured(), false);
  assert.strictEqual(sandbox.NeuroStudy.Storage.getNextAutoParticipantId('P'), 'P03'); // P01 & P02 already saved
  assert.strictEqual(sandbox.NeuroStudy.Storage.getNextAutoParticipantId(), 'B01');

  // Verify Apps Script headers match js/storage.js headers 100%
  const gsCode = fs.readFileSync(path.join(ROOT, 'google-apps-script/Code.gs'), 'utf8');
  sandbox.NeuroStudy.Storage.SUMMARY_CSV_HEADERS.forEach((col) => {
    assert.ok(gsCode.includes("'" + col + "'"), `Missing summary column in Code.gs: ${col}`);
  });
  sandbox.NeuroStudy.Storage.RAW_TRIAL_CSV_HEADERS.forEach((col) => {
    assert.ok(gsCode.includes("'" + col + "'"), `Missing raw trial column in Code.gs: ${col}`);
  });
});
