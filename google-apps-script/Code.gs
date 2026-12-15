/**
 * Google Apps Script Web App — Central Google Sheets Collector for neuroIAT
 *
 * Setup (takes ~2 minutes):
 * 1. Create a new Google Sheet (recommended: use a personal Google account
 *    so school domain policies don't restrict "Anyone" Web App access).
 * 2. In Google Sheets, click Extensions -> Apps Script.
 * 3. Delete any starter code in Code.gs and paste this entire file.
 * 4. Click Save (floppy disk icon).
 * 5. Click Deploy -> New deployment -> Select type: "Web app".
 *    - Description: neuroIAT Collector v1
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Click Deploy, authorize when prompted (Advanced -> Go to project -> Allow),
 *    and copy the Web app URL (ends in /exec).
 * 7. Paste that URL into js/config.js (CLOUD_SYNC.ENDPOINT_URL) and push to GitHub,
 *    or paste it inside Facilitator Options (password 1103) -> Google Sheets Sync.
 */

var SUMMARY_SHEET_NAME = 'IAT RESULTS';
var RAW_TRIALS_SHEET_NAME = 'Raw_Trials';
var WRITE_RAW_TRIALS_TAB = true; // Set to false if your teacher only wants the 'IAT RESULTS' tab touched

var SUMMARY_HEADERS = [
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

var RAW_TRIAL_HEADERS = [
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

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * Write-only health check — NEVER returns any spreadsheet data.
 */
function doGet() {
  return jsonResponse({ ok: true, status: 'ready', app: 'neuroIAT' });
}

function getOrCreateSheet(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function isDuplicateSummary(sheet, participantId, timestampIso) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  var existing = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  var targetId = String(participantId || '');
  var targetTs = String(timestampIso || '');
  for (var i = 0; i < existing.length; i++) {
    if (String(existing[i][0]) === targetId && String(existing[i][1]) === targetTs) {
      return true;
    }
  }
  return false;
}

/**
 * Receives POST requests from the neuroIAT web app (text/plain JSON payload).
 * Supports:
 *   - { action: 'ping' }   -> verifies connection without writing data
 *   - { action: 'submit', summary: {...}, rawTrials: [...] } -> appends to Summary & Raw_Trials
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var bodyText = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(bodyText);

    if (payload.action === 'ping') {
      return jsonResponse({ ok: true, status: 'connected' });
    }

    var summary = payload.summary;
    if (!summary || !summary.participant_id) {
      return jsonResponse({ ok: false, error: 'Missing summary.participant_id' });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var summarySheet = getOrCreateSheet(ss, SUMMARY_SHEET_NAME, SUMMARY_HEADERS);

    // Deduplicate retries by (participant_id, timestamp_iso)
    if (isDuplicateSummary(summarySheet, summary.participant_id, summary.timestamp_iso)) {
      return jsonResponse({
        ok: true,
        duplicate: true,
        participant_id: summary.participant_id
      });
    }

    var summaryRow = SUMMARY_HEADERS.map(function (key) {
      var val = summary[key];
      return val === undefined || val === null ? '' : val;
    });
    summarySheet.appendRow(summaryRow);

    var trialsWritten = 0;
    if (WRITE_RAW_TRIALS_TAB && Array.isArray(payload.rawTrials) && payload.rawTrials.length > 0) {
      var rawSheet = getOrCreateSheet(ss, RAW_TRIALS_SHEET_NAME, RAW_TRIAL_HEADERS);
      var trialRows = payload.rawTrials.map(function (t) {
        return RAW_TRIAL_HEADERS.map(function (key) {
          var val = t[key];
          return val === undefined || val === null ? '' : val;
        });
      });
      var startRow = rawSheet.getLastRow() + 1;
      rawSheet.getRange(startRow, 1, trialRows.length, RAW_TRIAL_HEADERS.length).setValues(trialRows);
      trialsWritten = trialRows.length;
    }

    return jsonResponse({
      ok: true,
      duplicate: false,
      participant_id: summary.participant_id,
      trials_written: trialsWritten
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    try {
      lock.releaseLock();
    } catch (ignore) {}
  }
}
