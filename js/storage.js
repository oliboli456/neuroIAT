(function (root) {
  'use strict';

  const NeuroStudy = (root.NeuroStudy = root.NeuroStudy || {});

  const SESSIONS_KEY = 'neuro_iat_phq9_sessions_v1';
  const FACILITATOR_PWD_KEY = 'neuro_iat_facilitator_pwd_v1';
  const ID_PREFIX_KEY = 'neuro_iat_id_prefix_v1';
  const CLOUD_URL_KEY = 'neuro_iat_cloud_sync_url_v1';

  const SUMMARY_CSV_HEADERS = [
    'participant_id',
    'timestamp_iso',
    'demo_mode',
    'consent_agreed',
    'group_condition',
    'age',
    'grade',
    'task_order',
    'iat_initial_pairing',
    'iat_d_score',
    'iat_d1',
    'iat_d2',
    'iat_d_odd',
    'iat_d_even',
    'mean_congruent_rt_ms',
    'mean_incongruent_rt_ms',
    'mean_b3_rt_ms',
    'mean_b4_rt_ms',
    'mean_b6_rt_ms',
    'mean_b7_rt_ms',
    'sd_b3_b6_ms',
    'sd_b4_b7_ms',
    'error_rate_combined_pct',
    'error_rate_all_pct',
    'max_combined_block_error_pct',
    'high_error_rate_flag',
    'high_block_error_flag',
    'pct_fast_lt_300ms',
    'fast_response_flag',
    'excluded_gt_10000ms',
    'phq9_total',
    'phq9_severity',
    'explicit_hopelessness_1to7',
    'phq9_duration_sec',
    'phq9_speeding_flag',
    'phq9_straightline_flag',
    'quality_status',
    'quality_flags',
    'phq9_q1',
    'phq9_q2',
    'phq9_q3',
    'phq9_q4',
    'phq9_q5',
    'phq9_q6',
    'phq9_q7',
    'phq9_q8',
    'phq9_q9'
  ];

  const RAW_TRIAL_CSV_HEADERS = [
    'participant_id',
    'demo_mode',
    'task_order',
    'iat_initial_pairing',
    'block_number',
    'block_type',
    'block_pairing',
    'trial_in_block',
    'trial_overall',
    'left_label',
    'right_label',
    'stimulus_word',
    'stimulus_category',
    'stimulus_domain',
    'correct_side',
    'correct_key',
    'first_key_pressed',
    'had_error',
    'error_count',
    'first_response_rt_ms',
    'latency_ms',
    'excluded_gt_10000ms',
    'fast_lt_300ms'
  ];

  /**
   * RFC-4180 compliant CSV cell escaping.
   */
  function escapeCsvCell(value) {
    if (value === null || value === undefined) return '';
    const str = String(value);
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function rowsToCsv(headers, rows) {
    const lines = [headers.map(escapeCsvCell).join(',')];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const cells = headers.map(function (h) {
        return escapeCsvCell(row[h]);
      });
      lines.push(cells.join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }

  function sanitizeFilenameSegment(str) {
    const cleaned = String(str || 'participant')
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return cleaned || 'participant';
  }

  function loadSessions() {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(SESSIONS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      console.warn('Could not read sessions from localStorage:', err);
      return [];
    }
  }

  function saveSessions(sessions) {
    try {
      if (typeof localStorage === 'undefined') return false;
      localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
      return true;
    } catch (err) {
      console.warn('Could not save sessions to localStorage:', err);
      return false;
    }
  }

  function addSession(summaryRecord) {
    const sessions = loadSessions();
    sessions.push(summaryRecord);
    saveSessions(sessions);
    return sessions;
  }

  function deleteSessionByIndex(index) {
    const sessions = loadSessions();
    if (index >= 0 && index < sessions.length) {
      sessions.splice(index, 1);
      saveSessions(sessions);
    }
    return sessions;
  }

  function clearAllSessions() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(SESSIONS_KEY);
      }
    } catch (err) {
      console.warn('Could not clear localStorage:', err);
    }
    return [];
  }

  function hasParticipantId(participantId) {
    const target = String(participantId || '').trim().toLowerCase();
    if (!target) return false;
    const sessions = loadSessions();
    return sessions.some(function (s) {
      return String(s.participant_id || '').trim().toLowerCase() === target;
    });
  }

  /**
   * Builds a flat summary record matching SUMMARY_CSV_HEADERS from study state.
   */
  function buildSummaryRecord(participant, iatResult, phq9Result, qualityResult) {
    const quality =
      qualityResult ||
      (NeuroStudy.Scoring && NeuroStudy.Scoring.evaluateOverallQuality
        ? NeuroStudy.Scoring.evaluateOverallQuality(iatResult, phq9Result)
        : { status: iatResult.fastResponseFlag ? 'Flagged' : 'Pass', flagsJoined: 'None' });

    return {
      participant_id: participant.participantId,
      timestamp_iso: participant.completedAtIso || new Date().toISOString(),
      demo_mode: Boolean(participant.demoMode),
      consent_agreed: participant.consentAgreed !== false,
      group_condition: participant.groupCondition || 'Standard',
      age: participant.age !== '' && participant.age !== null && participant.age !== undefined ? participant.age : '',
      grade: participant.grade || '',
      task_order: participant.taskOrder,
      iat_initial_pairing: participant.iatInitialPairing,
      iat_d_score: iatResult.dScore !== null ? iatResult.dScore : '',
      iat_d1: iatResult.d1 !== null ? iatResult.d1 : '',
      iat_d2: iatResult.d2 !== null ? iatResult.d2 : '',
      iat_d_odd:
        iatResult.dScoreOdd !== null && iatResult.dScoreOdd !== undefined ? iatResult.dScoreOdd : '',
      iat_d_even:
        iatResult.dScoreEven !== null && iatResult.dScoreEven !== undefined
          ? iatResult.dScoreEven
          : '',
      mean_congruent_rt_ms: iatResult.meanCongruentRtMs !== null ? iatResult.meanCongruentRtMs : '',
      mean_incongruent_rt_ms: iatResult.meanIncongruentRtMs !== null ? iatResult.meanIncongruentRtMs : '',
      mean_b3_rt_ms: iatResult.meanB3Ms !== null ? iatResult.meanB3Ms : '',
      mean_b4_rt_ms: iatResult.meanB4Ms !== null ? iatResult.meanB4Ms : '',
      mean_b6_rt_ms: iatResult.meanB6Ms !== null ? iatResult.meanB6Ms : '',
      mean_b7_rt_ms: iatResult.meanB7Ms !== null ? iatResult.meanB7Ms : '',
      sd_b3_b6_ms: iatResult.sdB3B6Ms !== null ? iatResult.sdB3B6Ms : '',
      sd_b4_b7_ms: iatResult.sdB4B7Ms !== null ? iatResult.sdB4B7Ms : '',
      error_rate_combined_pct: iatResult.errorRateCombinedPct,
      error_rate_all_pct: iatResult.errorRateAllPct,
      max_combined_block_error_pct:
        iatResult.maxCombinedBlockErrorPct !== undefined ? iatResult.maxCombinedBlockErrorPct : '',
      high_error_rate_flag: Boolean(iatResult.highErrorRateFlag),
      high_block_error_flag: Boolean(iatResult.highBlockErrorFlag),
      pct_fast_lt_300ms: iatResult.pctFastLt300Ms,
      fast_response_flag: Boolean(iatResult.fastResponseFlag),
      excluded_gt_10000ms: iatResult.excludedGt10000Combined,
      phq9_total: phq9Result.total,
      phq9_severity: phq9Result.severity,
      explicit_hopelessness_1to7:
        participant.explicitHopelessness !== null &&
        participant.explicitHopelessness !== undefined &&
        participant.explicitHopelessness !== ''
          ? Number(participant.explicitHopelessness)
          : '',
      phq9_duration_sec:
        phq9Result.durationSec !== null && phq9Result.durationSec !== undefined
          ? phq9Result.durationSec
          : '',
      phq9_speeding_flag: Boolean(phq9Result.speedingFlag),
      phq9_straightline_flag: Boolean(phq9Result.straightlineNonZeroFlag),
      quality_status: quality.status,
      quality_flags: quality.flagsJoined,
      phq9_q1: phq9Result.items[0],
      phq9_q2: phq9Result.items[1],
      phq9_q3: phq9Result.items[2],
      phq9_q4: phq9Result.items[3],
      phq9_q5: phq9Result.items[4],
      phq9_q6: phq9Result.items[5],
      phq9_q7: phq9Result.items[6],
      phq9_q8: phq9Result.items[7],
      phq9_q9: phq9Result.items[8]
    };
  }

  function buildSummaryCsv(sessions) {
    return rowsToCsv(SUMMARY_CSV_HEADERS, sessions || []);
  }

  function buildRawTrialRows(participant, trials) {
    return (trials || []).map(function (t) {
      return {
        participant_id: participant.participantId,
        demo_mode: Boolean(participant.demoMode),
        task_order: participant.taskOrder,
        iat_initial_pairing: participant.iatInitialPairing,
        block_number: t.blockNumber,
        block_type: t.blockType,
        block_pairing: t.blockPairing,
        trial_in_block: t.trialInBlock,
        trial_overall: t.trialOverall,
        left_label: t.leftLabel,
        right_label: t.rightLabel,
        stimulus_word: t.stimulusWord,
        stimulus_category: t.stimulusCategory,
        stimulus_domain: t.stimulusDomain,
        correct_side: t.correctSide,
        correct_key: t.correctKey.toUpperCase(),
        first_key_pressed: t.firstKeyPressed ? t.firstKeyPressed.toUpperCase() : '',
        had_error: Boolean(t.hadError),
        error_count: t.errorCount,
        first_response_rt_ms: t.firstResponseRtMs !== null ? t.firstResponseRtMs.toFixed(3) : '',
        latency_ms: t.latencyMs !== null ? t.latencyMs.toFixed(3) : '',
        excluded_gt_10000ms: Boolean(t.latencyMs > 10000),
        fast_lt_300ms: Boolean(t.latencyMs < 300)
      };
    });
  }

  function buildRawTrialsCsv(participant, trials) {
    return rowsToCsv(RAW_TRIAL_CSV_HEADERS, buildRawTrialRows(participant, trials));
  }

  function downloadCsvFile(filename, csvContent) {
    // Prefix UTF-8 BOM so Excel/Google Sheets preserve punctuation cleanly
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  /**
   * Balanced 2x2 counterbalancing across:
   *   task_order (IAT_first vs PHQ9_first) x iat_initial_pairing (me_hopeless_first vs me_hopeful_first)
   * Picks from the least-represented eligible cell(s) (ties broken randomly) so small samples
   * stay evenly balanced within +/- 1 participant across all 4 conditions.
   */
  function pickBalancedCondition(sessions, taskOrderSetting, iatPairingSetting, demoMode, rng) {
    const random = rng || Math.random;
    const allCells = [
      { taskOrder: 'IAT_first', iatInitialPairing: 'me_hopeless_first' },
      { taskOrder: 'IAT_first', iatInitialPairing: 'me_hopeful_first' },
      { taskOrder: 'PHQ9_first', iatInitialPairing: 'me_hopeless_first' },
      { taskOrder: 'PHQ9_first', iatInitialPairing: 'me_hopeful_first' }
    ];

    const eligible = allCells.filter(function (c) {
      const orderOk =
        taskOrderSetting === 'auto' || !taskOrderSetting || c.taskOrder === taskOrderSetting;
      const pairingOk =
        iatPairingSetting === 'auto' ||
        !iatPairingSetting ||
        c.iatInitialPairing === iatPairingSetting;
      return orderOk && pairingOk;
    });

    const pool = eligible.length > 0 ? eligible : allCells;
    if (pool.length === 1) {
      return {
        taskOrder: pool[0].taskOrder,
        iatInitialPairing: pool[0].iatInitialPairing
      };
    }

    // Balance real runs against real saved sessions only (ignore demo runs)
    const relevantSessions = (sessions || []).filter(function (s) {
      return Boolean(s.demo_mode) === Boolean(demoMode);
    });

    const counts = pool.map(function (cell) {
      let n = 0;
      for (let i = 0; i < relevantSessions.length; i++) {
        const s = relevantSessions[i];
        if (
          s.task_order === cell.taskOrder &&
          s.iat_initial_pairing === cell.iatInitialPairing
        ) {
          n += 1;
        }
      }
      return n;
    });

    let minCount = counts[0];
    for (let i = 1; i < counts.length; i++) {
      if (counts[i] < minCount) minCount = counts[i];
    }

    const tiedMin = [];
    for (let i = 0; i < pool.length; i++) {
      if (counts[i] === minCount) tiedMin.push(pool[i]);
    }

    const chosen = tiedMin[Math.floor(random() * tiedMin.length)];
    return {
      taskOrder: chosen.taskOrder,
      iatInitialPairing: chosen.iatInitialPairing
    };
  }

  function buildBackupJson(sessions) {
    return JSON.stringify(
      {
        schema: 'neuro_iat_phq9_backup_v1',
        exported_at_iso: new Date().toISOString(),
        sessions: sessions || []
      },
      null,
      2
    );
  }

  function downloadJsonFile(filename, jsonContent) {
    const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  /**
   * Merges sessions imported from a JSON backup file (e.g. from another testing laptop)
   * into localStorage, deduplicating exact (participant_id, timestamp_iso) records.
   */
  function mergeImportedSessions(rawJsonOrObj) {
    let parsed = rawJsonOrObj;
    if (typeof rawJsonOrObj === 'string') {
      parsed = JSON.parse(rawJsonOrObj);
    }

    const incoming = Array.isArray(parsed)
      ? parsed
      : parsed && Array.isArray(parsed.sessions)
        ? parsed.sessions
        : null;

    if (!incoming) {
      throw new Error('Invalid backup file format. Expected a JSON backup exported from this app.');
    }

    const existing = loadSessions();
    const seenKeys = new Set(
      existing.map(function (s) {
        return String(s.participant_id || '') + '|' + String(s.timestamp_iso || '');
      })
    );

    let added = 0;
    let skipped = 0;

    for (let i = 0; i < incoming.length; i++) {
      const rec = incoming[i];
      if (!rec || typeof rec !== 'object' || !rec.participant_id) {
        skipped += 1;
        continue;
      }
      const key = String(rec.participant_id) + '|' + String(rec.timestamp_iso || '');
      if (seenKeys.has(key)) {
        skipped += 1;
        continue;
      }
      seenKeys.add(key);
      existing.push(rec);
      added += 1;
    }

    saveSessions(existing);
    return {
      added: added,
      skipped: skipped,
      total: existing.length
    };
  }

  function getDefaultFacilitatorPassword() {
    if (NeuroStudy.Config && NeuroStudy.Config.DEFAULT_FACILITATOR_PASSWORD) {
      return String(NeuroStudy.Config.DEFAULT_FACILITATOR_PASSWORD);
    }
    return '1103';
  }

  function getFacilitatorPassword() {
    try {
      if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem(FACILITATOR_PWD_KEY);
        if (stored && stored.length > 0) {
          return stored;
        }
      }
    } catch (err) {
      console.warn('Could not read facilitator password from localStorage:', err);
    }
    return getDefaultFacilitatorPassword();
  }

  function setFacilitatorPassword(newPassword) {
    const trimmed = String(newPassword || '').trim();
    if (!trimmed) {
      throw new Error('Password cannot be empty.');
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(FACILITATOR_PWD_KEY, trimmed);
      }
    } catch (err) {
      console.warn('Could not save facilitator password to localStorage:', err);
      return false;
    }
    return true;
  }

  function verifyFacilitatorPassword(attempt) {
    return String(attempt || '').trim() === getFacilitatorPassword();
  }

  function sanitizeIdPrefix(raw) {
    const cleaned = String(raw || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    return cleaned || 'P';
  }

  function getIdPrefix() {
    try {
      if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem(ID_PREFIX_KEY);
        if (stored && stored.trim()) {
          return sanitizeIdPrefix(stored);
        }
      }
    } catch (err) {
      console.warn('Could not read ID prefix from localStorage:', err);
    }
    return 'P';
  }

  function setIdPrefix(prefix) {
    const clean = sanitizeIdPrefix(prefix);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(ID_PREFIX_KEY, clean);
      }
    } catch (err) {
      console.warn('Could not save ID prefix to localStorage:', err);
    }
    return clean;
  }

  function getDefaultCloudSyncUrl() {
    if (
      NeuroStudy.Config &&
      NeuroStudy.Config.CLOUD_SYNC &&
      typeof NeuroStudy.Config.CLOUD_SYNC.ENDPOINT_URL === 'string'
    ) {
      return NeuroStudy.Config.CLOUD_SYNC.ENDPOINT_URL.trim();
    }
    return '';
  }

  function getCloudSyncUrl() {
    try {
      if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem(CLOUD_URL_KEY);
        if (stored && stored.trim()) {
          return stored.trim();
        }
      }
    } catch (err) {
      console.warn('Could not read Cloud Sync URL from localStorage:', err);
    }
    return getDefaultCloudSyncUrl();
  }

  function setCloudSyncUrl(url) {
    const clean = String(url || '').trim();
    try {
      if (typeof localStorage !== 'undefined') {
        if (clean) {
          localStorage.setItem(CLOUD_URL_KEY, clean);
        } else {
          localStorage.removeItem(CLOUD_URL_KEY);
        }
      }
    } catch (err) {
      console.warn('Could not save Cloud Sync URL to localStorage:', err);
    }
    return clean;
  }

  function isCloudSyncConfigured() {
    const url = getCloudSyncUrl();
    return /^https:\/\/.+/i.test(url);
  }

  function getNextAutoParticipantId(prefix, sessions) {
    const cleanPrefix = sanitizeIdPrefix(prefix || getIdPrefix());
    const list = Array.isArray(sessions) ? sessions : loadSessions();
    const existing = new Set(
      list.map(function (s) {
        return String(s.participant_id || '').trim().toUpperCase();
      })
    );

    // When central Google Sheets sync is enabled, generate a collision-free
    // 4-digit anonymous code (e.g., P-4829) so borrowed school laptops never collide on P01.
    if (isCloudSyncConfigured()) {
      for (let attempt = 0; attempt < 100; attempt++) {
        const rand4 = Math.floor(1000 + Math.random() * 9000);
        const candidate = cleanPrefix + '-' + rand4;
        if (!existing.has(candidate)) {
          return candidate;
        }
      }
    }

    let num = 1;
    while (num < 9999) {
      const candidate = cleanPrefix + (num < 10 ? '0' + num : String(num));
      if (!existing.has(candidate)) {
        return candidate;
      }
      num += 1;
    }
    return cleanPrefix + '01';
  }

  function markSessionCloudSynced(participantId, timestampIso) {
    const sessions = loadSessions();
    let changed = false;
    for (let i = 0; i < sessions.length; i++) {
      if (
        String(sessions[i].participant_id || '') === String(participantId || '') &&
        String(sessions[i].timestamp_iso || '') === String(timestampIso || '')
      ) {
        sessions[i]._cloud_synced = true;
        changed = true;
      }
    }
    if (changed) {
      saveSessions(sessions);
    }
    return changed;
  }

  function getUnsyncedRealSessions() {
    return loadSessions().filter(function (s) {
      return !s.demo_mode && !s._cloud_synced;
    });
  }

  /**
   * Sends a completed session (Summary + optional Raw Trials) to the central
   * Google Apps Script Web App using text/plain to avoid CORS preflight failures.
   */
  function syncRecordToCloud(summaryRecord, rawTrialRows, explicitUrl) {
    const url = (explicitUrl || getCloudSyncUrl() || '').trim();
    if (!/^https:\/\/.+/i.test(url)) {
      return Promise.resolve({ ok: false, skipped: true, reason: 'not_configured' });
    }
    if (typeof fetch !== 'function') {
      return Promise.resolve({ ok: false, error: 'Fetch API unavailable' });
    }

    const includeTrials =
      !NeuroStudy.Config ||
      !NeuroStudy.Config.CLOUD_SYNC ||
      NeuroStudy.Config.CLOUD_SYNC.INCLUDE_RAW_TRIALS !== false;

    const payload = {
      action: 'submit',
      summary: summaryRecord,
      rawTrials: includeTrials && Array.isArray(rawTrialRows) ? rawTrialRows : []
    };

    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow'
    })
      .then(function (resp) {
        if (!resp.ok) {
          throw new Error('HTTP ' + resp.status);
        }
        return resp.text();
      })
      .then(function (text) {
        let data = {};
        try {
          data = JSON.parse(text);
        } catch (parseErr) {
          throw new Error('Unexpected response from Google Apps Script');
        }
        if (!data.ok) {
          throw new Error(data.error || 'Google Sheets sync rejected request');
        }
        markSessionCloudSynced(summaryRecord.participant_id, summaryRecord.timestamp_iso);
        return {
          ok: true,
          duplicate: Boolean(data.duplicate),
          trialsWritten: data.trials_written || 0
        };
      })
      .catch(function (err) {
        return {
          ok: false,
          error: err && err.message ? err.message : String(err)
        };
      });
  }

  function testCloudSyncConnection(explicitUrl) {
    const url = (explicitUrl || getCloudSyncUrl() || '').trim();
    if (!/^https:\/\/.+/i.test(url)) {
      return Promise.resolve({ ok: false, error: 'Please enter a valid https:// Google Apps Script URL.' });
    }
    if (typeof fetch !== 'function') {
      return Promise.resolve({ ok: false, error: 'Fetch API unavailable' });
    }
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'ping' }),
      redirect: 'follow'
    })
      .then(function (resp) {
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return resp.text();
      })
      .then(function (text) {
        const data = JSON.parse(text);
        if (!data.ok) throw new Error(data.error || 'Connection rejected');
        return { ok: true };
      })
      .catch(function (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      });
  }

  const exported = {
    SUMMARY_CSV_HEADERS: SUMMARY_CSV_HEADERS,
    RAW_TRIAL_CSV_HEADERS: RAW_TRIAL_CSV_HEADERS,
    escapeCsvCell: escapeCsvCell,
    sanitizeFilenameSegment: sanitizeFilenameSegment,
    loadSessions: loadSessions,
    saveSessions: saveSessions,
    addSession: addSession,
    deleteSessionByIndex: deleteSessionByIndex,
    clearAllSessions: clearAllSessions,
    hasParticipantId: hasParticipantId,
    pickBalancedCondition: pickBalancedCondition,
    buildSummaryRecord: buildSummaryRecord,
    buildSummaryCsv: buildSummaryCsv,
    buildRawTrialRows: buildRawTrialRows,
    buildRawTrialsCsv: buildRawTrialsCsv,
    buildBackupJson: buildBackupJson,
    downloadCsvFile: downloadCsvFile,
    downloadJsonFile: downloadJsonFile,
    mergeImportedSessions: mergeImportedSessions,
    getFacilitatorPassword: getFacilitatorPassword,
    setFacilitatorPassword: setFacilitatorPassword,
    verifyFacilitatorPassword: verifyFacilitatorPassword,
    getIdPrefix: getIdPrefix,
    setIdPrefix: setIdPrefix,
    getNextAutoParticipantId: getNextAutoParticipantId,
    getDefaultCloudSyncUrl: getDefaultCloudSyncUrl,
    getCloudSyncUrl: getCloudSyncUrl,
    setCloudSyncUrl: setCloudSyncUrl,
    isCloudSyncConfigured: isCloudSyncConfigured,
    markSessionCloudSynced: markSessionCloudSynced,
    getUnsyncedRealSessions: getUnsyncedRealSessions,
    syncRecordToCloud: syncRecordToCloud,
    testCloudSyncConnection: testCloudSyncConnection
  };

  NeuroStudy.Storage = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
