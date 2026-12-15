(function (root) {
  'use strict';

  const NeuroStudy = (root.NeuroStudy = root.NeuroStudy || {});

  const state = {
    participant: null,
    consentAgreed: false,
    consentAtIso: null,
    taskSequence: [],
    currentTaskIndex: 0,
    iatTrials: [],
    iatResult: null,
    phq9Responses: null,
    phq9StartTimeMs: null,
    phq9DurationSec: null,
    phq9Result: null,
    qualityResult: null,
    currentSummaryRecord: null,
    currentRawTrialRows: null,
    activeEngine: null,
    studyInProgress: false,
    duplicateConfirmedId: null
  };

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showScreen(screenId) {
    const screens = document.querySelectorAll('.screen');
    for (let i = 0; i < screens.length; i++) {
      screens[i].classList.add('hidden');
    }
    const target = $(screenId);
    if (target) {
      target.classList.remove('hidden');
    }

    if (screenId === 'screen-iat') {
      document.body.classList.add('iat-active');
    } else {
      document.body.classList.remove('iat-active');
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  /* =========================================================================
   * Welcome Screen & Saved Sessions Management
   * ========================================================================= */

  function getRadioValue(name, fallback) {
    const checked = document.querySelector('input[name="' + name + '"]:checked');
    return checked ? checked.value : fallback;
  }

  function getActiveParticipantId() {
    const overrideInput = $('input-participant-id-override');
    const overrideVal = overrideInput ? overrideInput.value.trim() : '';
    if (overrideVal) {
      return overrideVal;
    }
    const prefixInput = $('input-id-prefix');
    const prefix = prefixInput ? prefixInput.value : NeuroStudy.Storage.getIdPrefix();
    return NeuroStudy.Storage.getNextAutoParticipantId(prefix);
  }

  function updateAssignedIdDisplay() {
    const displayEl = $('display-assigned-id');
    if (!displayEl) return;
    displayEl.textContent = getActiveParticipantId();
  }

  function syncAgeChips(valueStr) {
    const val = String(valueStr || '').trim();
    const chips = document.querySelectorAll('[data-age-chip]');
    for (let i = 0; i < chips.length; i++) {
      const chipVal = chips[i].getAttribute('data-age-chip');
      if (chipVal === val) {
        chips[i].classList.add('is-active');
      } else {
        chips[i].classList.remove('is-active');
      }
    }
    const ageInput = $('input-age');
    if (ageInput) {
      const isCustom = val !== '' && ['14', '15', '16', '17', '18'].indexOf(val) === -1;
      if (isCustom) {
        ageInput.classList.add('is-custom-filled');
      } else {
        ageInput.classList.remove('is-custom-filled');
      }
    }
  }

  function updateWelcomeReadiness() {
    const gradeVal = getRadioValue('grade_choice', '');
    const ageStr = $('input-age') ? $('input-age').value.trim() : '';
    const ageNum = Number(ageStr);
    const hasGrade = Boolean(gradeVal);
    const hasValidAge = Boolean(ageStr) && Number.isInteger(ageNum) && ageNum >= 10 && ageNum <= 99;

    const gradeBlock = $('welcome-step-grade');
    const ageBlock = $('welcome-step-age');
    if (gradeBlock) gradeBlock.classList.toggle('is-step-done', hasGrade);
    if (ageBlock) ageBlock.classList.toggle('is-step-done', hasValidAge);

    const hintEl = $('welcome-ready-hint');
    const beginBtn = $('btn-begin-study');
    if (hintEl) {
      if (hasGrade && hasValidAge) {
        hintEl.textContent = '✓ Ready to start! (Uses E and I keys on your keyboard)';
        hintEl.classList.add('welcome-ready-ok');
      } else if (hasGrade && !hasValidAge) {
        hintEl.textContent = 'Step 1 done — now pick your age.';
        hintEl.classList.remove('welcome-ready-ok');
      } else if (!hasGrade && hasValidAge) {
        hintEl.textContent = 'Almost ready — select your grade above.';
        hintEl.classList.remove('welcome-ready-ok');
      } else {
        hintEl.textContent = 'Select your grade and age to begin.';
        hintEl.classList.remove('welcome-ready-ok');
      }
    }
    if (beginBtn) {
      beginBtn.classList.toggle('btn-ready-pulse', hasGrade && hasValidAge);
    }
  }

  function updateFacilitatorSettingsSummary() {
    const demoMode = $('toggle-demo-mode') ? $('toggle-demo-mode').checked : false;
    const demoPills = [$('welcome-demo-active-pill'), $('consent-demo-active-pill')];
    for (let i = 0; i < demoPills.length; i++) {
      if (!demoPills[i]) continue;
      if (demoMode) {
        demoPills[i].classList.remove('hidden');
      } else {
        demoPills[i].classList.add('hidden');
      }
    }

    const summaryEl = $('welcome-settings-summary');
    if (summaryEl) {
      summaryEl.textContent = '';
    }
  }

  function showConsentScreen() {
    state.consentAgreed = false;
    state.consentAtIso = null;

    const cb = $('checkbox-consent-agree');
    if (cb) cb.checked = false;
    const err = $('consent-error');
    if (err) err.classList.add('hidden');
    const mainCard = $('consent-main-card');
    if (mainCard) mainCard.classList.remove('hidden');
    const declinedCard = $('consent-declined-card');
    if (declinedCard) declinedCard.classList.add('hidden');

    lockWelcomeFacilitatorPanel();
    updateFacilitatorSettingsSummary();
    showScreen('screen-consent');
  }

  function lockWelcomeFacilitatorPanel() {
    const lockedBar = $('welcome-facilitator-locked');
    const authForm = $('form-welcome-fac-auth');
    const panel = $('welcome-facilitator-panel');
    const pwdInput = $('input-welcome-fac-pwd');
    const authErr = $('welcome-fac-auth-error');

    if (panel) panel.classList.add('hidden');
    if (authForm) authForm.classList.add('hidden');
    if (lockedBar) lockedBar.classList.remove('hidden');
    if (pwdInput) pwdInput.value = '';
    if (authErr) authErr.classList.add('hidden');
  }

  function refreshCloudSyncUI() {
    const configured = NeuroStudy.Storage.isCloudSyncConfigured();
    const pending = NeuroStudy.Storage.getUnsyncedRealSessions();
    const badge = $('cloud-sync-badge');
    const syncBtn = $('btn-sync-pending-rows');

    if (badge) {
      if (!configured) {
        badge.textContent = 'Local Only';
        badge.className = 'badge badge-neutral';
      } else if (pending.length > 0) {
        badge.textContent = pending.length + ' Pending Sync';
        badge.className = 'badge badge-warn';
      } else {
        badge.textContent = 'Connected';
        badge.className = 'badge badge-ok';
      }
    }

    if (syncBtn) {
      syncBtn.textContent = 'Sync Pending Rows (' + pending.length + ')';
      syncBtn.disabled = !configured || pending.length === 0;
    }
  }

  function refreshSavedSessionsUI() {
    const sessions = NeuroStudy.Storage.loadSessions();
    const count = sessions.length;

    updateAssignedIdDisplay();
    refreshCloudSyncUI();

    const welcomeCount = $('welcome-saved-count');
    if (welcomeCount) {
      welcomeCount.textContent =
        count === 1 ? '1 participant saved locally' : count + ' participants saved locally';
    }

    const welcomeExportBtn = $('btn-welcome-export-summary');
    if (welcomeExportBtn) {
      welcomeExportBtn.disabled = count === 0;
    }

    const welcomeBackupBtn = $('btn-welcome-backup-json');
    if (welcomeBackupBtn) {
      welcomeBackupBtn.disabled = count === 0;
    }

    const welcomeClearBtn = $('btn-welcome-clear-sessions');
    if (welcomeClearBtn) {
      welcomeClearBtn.disabled = count === 0;
    }

    const resultsExportCount = $('results-saved-count');
    if (resultsExportCount) {
      resultsExportCount.textContent =
        count === 1 ? '1 participant row' : count + ' participant rows';
    }

    renderWelcomeAnalytics(sessions);
    renderSavedSessionsTable('welcome-sessions-tbody', sessions);
    renderSavedSessionsTable('results-sessions-tbody', sessions);
  }

  function renderWelcomeAnalytics(sessions) {
    const body = $('welcome-analytics-body');
    if (!body) return;

    const stats = NeuroStudy.Scoring.computeStudyAnalytics(sessions);

    if (stats.totalReal === 0) {
      body.innerHTML =
        '<p class="muted-cell" style="margin: 0; padding: 10px 0;">No real (non-demo) participants collected yet.' +
        (stats.demoCount > 0 ? ' (' + stats.demoCount + ' demo session(s) excluded from study stats.)' : '') +
        '</p>';
      return;
    }

    const rPhqText =
      stats.rIatPhq9 !== null
        ? 'r = ' + formatSigned(stats.rIatPhq9, 3) + ' (n=' + stats.cleanN + ')'
        : 'Needs ≥3 clean rows';
    const rExpText =
      stats.rIatExplicit !== null
        ? 'r = ' + formatSigned(stats.rIatExplicit, 3) + ' (n=' + stats.explicitN + ')'
        : 'Needs ≥3 clean rows';
    const rRelText =
      stats.splitHalfSpearmanBrown !== null
        ? 'r_sb = ' + formatSigned(stats.splitHalfSpearmanBrown, 3) + ' (n=' + stats.splitHalfN + ')'
        : 'Needs ≥3 clean rows';

    body.innerHTML =
      '<div class="analytics-grid">' +
      '<div class="analytics-box">' +
      '<div class="analytics-title">Sample Quality (Non-Demo)</div>' +
      '<div class="analytics-chips">' +
      '<span class="badge badge-neutral">Real Total: ' + stats.totalReal + '</span>' +
      '<span class="badge badge-ok">Pass: ' + stats.byQuality.Pass + '</span>' +
      '<span class="badge badge-warn">Review: ' + stats.byQuality.Review + '</span>' +
      '<span class="badge badge-danger">Flagged: ' + stats.byQuality.Flagged + '</span>' +
      (stats.demoCount > 0 ? '<span class="badge badge-demo">Demo (ignored): ' + stats.demoCount + '</span>' : '') +
      '</div></div>' +
      '<div class="analytics-box">' +
      '<div class="analytics-title">By Grade</div>' +
      '<div class="analytics-chips">' +
      '<span class="badge badge-neutral">9th: ' + stats.byGrade['9th'] + '</span>' +
      '<span class="badge badge-neutral">10th: ' + stats.byGrade['10th'] + '</span>' +
      '<span class="badge badge-neutral">11th: ' + stats.byGrade['11th'] + '</span>' +
      '<span class="badge badge-neutral">12th: ' + stats.byGrade['12th'] + '</span>' +
      (stats.byGrade.Other > 0 ? '<span class="badge badge-neutral">Other: ' + stats.byGrade.Other + '</span>' : '') +
      '</div></div>' +
      '<div class="analytics-box">' +
      '<div class="analytics-title">By Group / Condition</div>' +
      '<div class="analytics-chips">' +
      '<span class="badge badge-neutral">Standard: ' + stats.byGroup.Standard + '</span>' +
      '<span class="badge badge-neutral">Control: ' + stats.byGroup.Control + '</span>' +
      '<span class="badge badge-neutral">Experimental: ' + stats.byGroup.Experimental + '</span>' +
      '</div></div>' +
      '<div class="analytics-box">' +
      '<div class="analytics-title">2&times;2 Counterbalancing Cells</div>' +
      '<div class="analytics-chips mono">' +
      '<span class="badge badge-neutral">IAT / Me+Hpless: ' + stats.byCell.IAT_first__me_hopeless_first + '</span>' +
      '<span class="badge badge-neutral">IAT / Me+Hpful: ' + stats.byCell.IAT_first__me_hopeful_first + '</span>' +
      '<span class="badge badge-neutral">PHQ9 / Me+Hpless: ' + stats.byCell.PHQ9_first__me_hopeless_first + '</span>' +
      '<span class="badge badge-neutral">PHQ9 / Me+Hpful: ' + stats.byCell.PHQ9_first__me_hopeful_first + '</span>' +
      '</div></div>' +
      '<div class="analytics-box analytics-box-wide">' +
      '<div class="analytics-title">Preliminary Stats (Clean "Pass" Non-Demo Participants)</div>' +
      '<div class="analytics-stats-row mono">' +
      '<div><strong>IAT &harr; PHQ-9:</strong> ' + escapeHtml(rPhqText) + '</div>' +
      '<div><strong>IAT &harr; Explicit (1–7):</strong> ' + escapeHtml(rExpText) + '</div>' +
      '<div><strong>IAT Split-Half Reliability:</strong> ' + escapeHtml(rRelText) + '</div>' +
      '</div></div>' +
      '</div>';
  }

  function renderSavedSessionsTable(tbodyId, sessions) {
    const tbody = $(tbodyId);
    if (!tbody) return;

    if (!sessions || sessions.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="10" class="muted-cell">No completed participants stored in this browser yet.</td></tr>';
      return;
    }

    tbody.innerHTML = sessions
      .map(function (s, idx) {
        const dStr =
          s.iat_d_score !== '' && s.iat_d_score !== null && s.iat_d_score !== undefined
            ? (Number(s.iat_d_score) >= 0 ? '+' : '') + Number(s.iat_d_score).toFixed(3)
            : 'N/A';
        const qualityStatus =
          s.quality_status ||
          (s.fast_response_flag || s.high_error_rate_flag || s.high_block_error_flag
            ? 'Flagged'
            : 'Pass');
        let flagBadge = '<span class="badge badge-ok">Pass</span>';
        if (qualityStatus === 'Flagged') {
          flagBadge = '<span class="badge badge-danger">Flagged</span>';
        } else if (qualityStatus === 'Review') {
          flagBadge = '<span class="badge badge-warn">Review</span>';
        }
        const demoBadge = s.demo_mode ? ' <span class="badge badge-demo">Demo</span>' : '';
        return (
          '<tr>' +
          '<td><strong>' +
          escapeHtml(s.participant_id) +
          '</strong>' +
          demoBadge +
          '</td>' +
          '<td>' +
          escapeHtml(s.grade || '—') +
          '</td>' +
          '<td>' +
          escapeHtml(s.group_condition || 'Standard') +
          '</td>' +
          '<td>' +
          escapeHtml(s.task_order) +
          '</td>' +
          '<td>' +
          escapeHtml(s.iat_initial_pairing) +
          '</td>' +
          '<td class="mono">' +
          dStr +
          '</td>' +
          '<td class="mono">' +
          escapeHtml(s.phq9_total) +
          ' (' +
          escapeHtml(s.phq9_severity) +
          ')</td>' +
          '<td class="mono">' +
          escapeHtml(s.error_rate_combined_pct) +
          '%</td>' +
          '<td>' +
          flagBadge +
          '</td>' +
          '<td><button type="button" class="btn-link-danger" data-delete-session="' +
          idx +
          '">Delete</button></td>' +
          '</tr>'
        );
      })
      .join('');
  }

  function handleSessionDeleteClick(event) {
    const btn = event.target.closest('[data-delete-session]');
    if (!btn) return;
    const idx = Number(btn.getAttribute('data-delete-session'));
    if (Number.isInteger(idx)) {
      NeuroStudy.Storage.deleteSessionByIndex(idx);
      refreshSavedSessionsUI();
    }
  }

  function handleWelcomeSubmit(event) {
    event.preventDefault();

    const idError = $('participant-id-error');
    const dupWarning = $('participant-id-warning');

    const participantId = getActiveParticipantId();
    const gradeVal = getRadioValue('grade_choice', '');
    const ageVal = $('input-age').value.trim();
    const ageNum = Number(ageVal);
    idError.classList.add('hidden');

    if (!gradeVal) {
      idError.textContent = 'Please select your Grade before starting.';
      idError.classList.remove('hidden');
      return;
    }

    if (!ageVal || !Number.isInteger(ageNum) || ageNum < 10 || ageNum > 99) {
      idError.textContent = 'Please select or enter a valid Age (10–99) before starting.';
      idError.classList.remove('hidden');
      $('input-age').focus();
      return;
    }

    // Warn once if a facilitator custom override ID already exists in localStorage
    if (
      NeuroStudy.Storage.hasParticipantId(participantId) &&
      state.duplicateConfirmedId !== participantId.toLowerCase()
    ) {
      state.duplicateConfirmedId = participantId.toLowerCase();
      dupWarning.textContent =
        'Participant ID "' +
        participantId +
        '" already exists in saved local data. Change the override in Facilitator Options or click "Begin Study" again to continue anyway.';
      dupWarning.classList.remove('hidden');
      return;
    }

    dupWarning.classList.add('hidden');
    state.duplicateConfirmedId = null;

    // Clear one-time custom ID override once consumed
    const overrideInput = $('input-participant-id-override');
    if (overrideInput) overrideInput.value = '';

    const groupCondition = getRadioValue('group_condition', 'Standard');
    const taskOrderSetting = getRadioValue('task_order', 'auto');
    const iatPairingSetting = getRadioValue('iat_pairing', 'auto');
    const demoMode = $('toggle-demo-mode').checked;

    // Balanced 2x2 counterbalancing across (task_order x iat_initial_pairing)
    const balanced = NeuroStudy.Storage.pickBalancedCondition(
      NeuroStudy.Storage.loadSessions(),
      taskOrderSetting,
      iatPairingSetting,
      demoMode
    );
    const taskOrder = balanced.taskOrder;
    const iatInitialPairing = balanced.iatInitialPairing;

    state.participant = {
      participantId: participantId,
      consentAgreed: Boolean(state.consentAgreed),
      consentAtIso: state.consentAtIso,
      groupCondition: groupCondition,
      age: ageVal,
      grade: gradeVal,
      taskOrder: taskOrder,
      iatInitialPairing: iatInitialPairing,
      explicitHopelessness: null,
      demoMode: demoMode,
      startedAtIso: new Date().toISOString(),
      completedAtIso: null
    };

    state.taskSequence = taskOrder === 'IAT_first' ? ['IAT', 'PHQ9'] : ['PHQ9', 'IAT'];
    state.currentTaskIndex = 0;
    state.iatTrials = [];
    state.iatResult = null;
    state.phq9Responses = null;
    state.phq9StartTimeMs = null;
    state.phq9DurationSec = null;
    state.phq9Result = null;
    state.qualityResult = null;
    state.studyInProgress = true;
    lockWelcomeFacilitatorPanel();

    launchCurrentTask();
  }

  /* =========================================================================
   * Task Flow & Transition Controller
   * ========================================================================= */

  function launchCurrentTask() {
    const task = state.taskSequence[state.currentTaskIndex];
    if (task === 'IAT') {
      startIATTask();
    } else if (task === 'PHQ9') {
      startPHQ9Task();
    } else {
      completeStudyAndShowResults();
    }
  }

  function advanceAfterTask() {
    state.currentTaskIndex += 1;
    if (state.currentTaskIndex < state.taskSequence.length) {
      showTransitionScreen(state.taskSequence[state.currentTaskIndex]);
    } else {
      completeStudyAndShowResults();
    }
  }

  function showTransitionScreen(nextTask) {
    const titleEl = $('transition-title');
    const descEl = $('transition-description');
    const btnEl = $('btn-transition-continue');

    if (nextTask === 'PHQ9') {
      titleEl.textContent = 'Part 1 Complete — Next: Brief Questionnaire (PHQ-9)';
      descEl.textContent =
        'Thank you for completing the word sorting task. Next, you will answer 9 brief questions about how you have been feeling over the past two weeks.';
      btnEl.textContent = 'Continue to Questionnaire';
    } else {
      titleEl.textContent = 'Part 1 Complete — Next: Word Sorting Task (IAT)';
      descEl.textContent =
        'Thank you for completing the questionnaire. Next, you will complete a 7-part keyboard word sorting task using the E and I keys. Go as fast as you can using your first instinct — don\'t overthink each word!';
      btnEl.textContent = 'Continue to Word Sorting Task';
    }

    showScreen('screen-transition');
  }

  /* =========================================================================
   * IAT Task Integration
   * ========================================================================= */

  function startIATTask() {
    if (state.activeEngine) {
      state.activeEngine.destroy();
      state.activeEngine = null;
    }

    showScreen('screen-iat');

    const demoTag = $('iat-demo-badge');
    if (demoTag) {
      if (state.participant.demoMode) {
        demoTag.classList.remove('hidden');
      } else {
        demoTag.classList.add('hidden');
      }
    }

    const elements = {
      leftLabels: $('iat-left-labels'),
      rightLabels: $('iat-right-labels'),
      keymapLeft: $('iat-keymap-left'),
      keymapRight: $('iat-keymap-right'),
      instructionOverlay: $('iat-instruction-overlay'),
      blockTitle: $('iat-block-title'),
      blockTrialMeta: $('iat-block-trial-meta'),
      blockInstructionText: $('iat-block-instruction-text'),
      speedBanner: $('iat-speed-banner'),
      switchBanner: $('iat-switch-banner'),
      wordReference: $('iat-word-reference'),
      startBlockBtn: $('btn-iat-start-block'),
      stimulusArea: $('iat-stimulus-area'),
      fixationCross: $('iat-fixation-cross'),
      stimulusWord: $('iat-stimulus-word'),
      errorMark: $('iat-error-mark'),
      blockFooterStatus: $('iat-block-footer-status'),
      pauseModal: $('iat-pause-modal'),
      resumeBtn: $('btn-iat-resume'),
      abortBtn: $('btn-iat-abort')
    };

    state.activeEngine = new NeuroStudy.IATEngine(elements, {
      initialPairing: state.participant.iatInitialPairing,
      demoMode: state.participant.demoMode,
      onComplete: function (trials) {
        state.iatTrials = trials;
        state.activeEngine = null;
        advanceAfterTask();
      },
      onAbort: function () {
        state.activeEngine = null;
        withdrawFromStudy();
      }
    });

    state.activeEngine.start();
  }

  function withdrawFromStudy() {
    state.studyInProgress = false;
    resetForNextParticipant();
    showToast('Study ended — no incomplete data was saved.');
  }

  /* =========================================================================
   * PHQ-9 Questionnaire Screen (+ 1-Item Explicit Self-Rating)
   * ========================================================================= */

  function buildPHQ9Form() {
    const container = $('phq9-items-container');
    if (container) {
      const items = NeuroStudy.Config.PHQ9_ITEMS;
      const options = NeuroStudy.Config.PHQ9_OPTIONS;

      container.innerHTML = items
        .map(function (item) {
          const name = 'phq9_q' + item.number;
          const optionsHtml = options
            .map(function (opt) {
              const inputId = name + '_' + opt.value;
              return (
                '<label class="phq9-option" for="' +
                inputId +
                '">' +
                '<input type="radio" id="' +
                inputId +
                '" name="' +
                name +
                '" value="' +
                opt.value +
                '" />' +
                '<span class="phq9-freq-dot phq9-freq-' +
                opt.value +
                '" aria-hidden="true"></span>' +
                '<span class="phq9-option-text">' +
                escapeHtml(opt.label) +
                '</span>' +
                '</label>'
              );
            })
            .join('');

          return (
            '<fieldset class="phq9-item" id="fieldset-' +
            name +
            '">' +
            '<legend class="phq9-question">' +
            '<span class="phq9-num">' +
            item.number +
            '</span>' +
            '<span class="phq9-question-text">' +
            escapeHtml(item.text) +
            '</span>' +
            '<span class="phq9-done-check" aria-hidden="true">&#10003;</span>' +
            '</legend>' +
            '<div class="phq9-options-grid">' +
            optionsHtml +
            '</div>' +
            '</fieldset>'
          );
        })
        .join('');
    }

    const explicitContainer = $('explicit-rating-options');
    if (explicitContainer) {
      const expOptions = NeuroStudy.Config.EXPLICIT_RATING_OPTIONS;
      explicitContainer.innerHTML = expOptions
        .map(function (opt) {
          const inputId = 'explicit_rating_' + opt.value;
          const toneClass =
            opt.value <= 3
              ? 'explicit-opt-hopeful'
              : opt.value === 4
                ? 'explicit-opt-neutral'
                : 'explicit-opt-hopeless';
          return (
            '<label class="explicit-option ' +
            toneClass +
            '" for="' +
            inputId +
            '" title="' +
            escapeHtml(opt.shortLabel) +
            '">' +
            '<input type="radio" id="' +
            inputId +
            '" name="explicit_rating" value="' +
            opt.value +
            '" />' +
            '<span class="explicit-option-num">' +
            opt.value +
            '</span>' +
            '<span class="explicit-option-label">' +
            escapeHtml(opt.shortLabel) +
            '</span>' +
            '</label>'
          );
        })
        .join('');
    }
  }

  function updatePHQ9Progress(changeEvent) {
    let answered = 0;
    let firstUnansweredEl = null;

    for (let i = 1; i <= 9; i++) {
      const checked = document.querySelector('input[name="phq9_q' + i + '"]:checked');
      const fieldset = $('fieldset-phq9_q' + i);
      if (checked) {
        answered += 1;
        if (fieldset) {
          fieldset.classList.remove('phq9-item-missing', 'phq9-item-active');
          fieldset.classList.add('phq9-item-answered');
        }
      } else if (fieldset) {
        fieldset.classList.remove('phq9-item-answered', 'phq9-item-active');
        if (!firstUnansweredEl) firstUnansweredEl = fieldset;
      }
    }

    const explicitChecked = document.querySelector('input[name="explicit_rating"]:checked');
    const explicitFieldset = $('fieldset-explicit-rating');
    if (explicitChecked) {
      answered += 1;
      if (explicitFieldset) {
        explicitFieldset.classList.remove('phq9-item-missing', 'phq9-item-active');
        explicitFieldset.classList.add('phq9-item-answered');
      }
    } else if (explicitFieldset) {
      explicitFieldset.classList.remove('phq9-item-answered', 'phq9-item-active');
      if (!firstUnansweredEl) firstUnansweredEl = explicitFieldset;
    }

    if (firstUnansweredEl) {
      firstUnansweredEl.classList.add('phq9-item-active');
    }

    const totalItems = 10;
    const badge = $('phq9-progress-badge');
    if (badge) {
      badge.textContent = answered + ' / ' + totalItems;
      badge.className = answered === totalItems ? 'badge badge-ok' : 'badge badge-neutral';
    }
    const fill = $('phq9-progress-fill');
    if (fill) {
      fill.style.width = ((answered / totalItems) * 100).toFixed(1) + '%';
    }
    const remainingHint = $('phq9-remaining-hint');
    if (remainingHint) {
      const left = totalItems - answered;
      if (left === 0) {
        remainingHint.textContent = '✓ All 10 answered — ready to finish!';
        remainingHint.classList.add('phq9-ready-hint');
      } else {
        remainingHint.textContent =
          left === 1 ? '1 question remaining' : left + ' questions remaining';
        remainingHint.classList.remove('phq9-ready-hint');
      }
    }

    // Gently guide the next unanswered question into comfortable view after an answer click
    if (changeEvent && changeEvent.target && firstUnansweredEl) {
      const rect = firstUnansweredEl.getBoundingClientRect();
      const viewportH = window.innerHeight || document.documentElement.clientHeight;
      if (rect.bottom > viewportH - 36 || rect.top < 88) {
        firstUnansweredEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } else if (changeEvent && changeEvent.target && !firstUnansweredEl) {
      const submitBtn = $('btn-phq9-submit');
      if (submitBtn) {
        submitBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }

  function startPHQ9Task() {
    const form = $('form-phq9');
    if (form) form.reset();

    const errEl = $('phq9-error');
    if (errEl) errEl.classList.add('hidden');

    const missingFields = document.querySelectorAll('.phq9-item-missing');
    for (let i = 0; i < missingFields.length; i++) {
      missingFields[i].classList.remove('phq9-item-missing');
    }

    const pidBadge = $('phq9-participant-badge');
    if (pidBadge) {
      pidBadge.textContent = 'Participant: ' + state.participant.participantId;
    }

    updatePHQ9Progress();
    state.phq9StartTimeMs = performance.now();
    showScreen('screen-phq9');
  }

  function handlePHQ9Submit(event) {
    event.preventDefault();
    const responses = [];
    let firstMissingEl = null;

    for (let i = 1; i <= 9; i++) {
      const checked = document.querySelector('input[name="phq9_q' + i + '"]:checked');
      const fieldset = $('fieldset-phq9_q' + i);
      if (!checked) {
        if (fieldset) {
          fieldset.classList.add('phq9-item-missing');
          if (!firstMissingEl) firstMissingEl = fieldset;
        }
      } else {
        if (fieldset) fieldset.classList.remove('phq9-item-missing');
        responses.push(Number(checked.value));
      }
    }

    const explicitChecked = document.querySelector('input[name="explicit_rating"]:checked');
    const explicitFieldset = $('fieldset-explicit-rating');
    if (!explicitChecked) {
      if (explicitFieldset) {
        explicitFieldset.classList.add('phq9-item-missing');
        if (!firstMissingEl) firstMissingEl = explicitFieldset;
      }
    } else if (explicitFieldset) {
      explicitFieldset.classList.remove('phq9-item-missing');
    }

    const errEl = $('phq9-error');
    if (responses.length !== 9 || !explicitChecked) {
      errEl.textContent =
        'Please answer all 10 questions before continuing. Highlighted items still need a response.';
      errEl.classList.remove('hidden');
      if (firstMissingEl) {
        firstMissingEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    errEl.classList.add('hidden');
    state.phq9Responses = responses;
    state.participant.explicitHopelessness = Number(explicitChecked.value);
    state.phq9DurationSec =
      state.phq9StartTimeMs !== null
        ? Math.max(0, (performance.now() - state.phq9StartTimeMs) / 1000)
        : null;
    advanceAfterTask();
  }

  /* =========================================================================
   * Results & CSV Export Screen
   * ========================================================================= */

  function formatNumber(val, decimals, suffix) {
    if (val === null || val === undefined || Number.isNaN(val)) return 'N/A';
    return Number(val).toFixed(decimals) + (suffix || '');
  }

  function formatSigned(val, decimals) {
    if (val === null || val === undefined || Number.isNaN(val)) return 'N/A';
    const num = Number(val);
    return (num >= 0 ? '+' : '') + num.toFixed(decimals);
  }

  function setResultsSyncBanner(kind, text, showRetry) {
    const banner = $('results-cloud-sync-banner');
    const textEl = $('results-cloud-sync-text');
    const retryBtn = $('btn-retry-current-sync');
    if (!banner || !textEl) return;

    banner.className = 'cloud-sync-banner cloud-sync-' + kind;
    textEl.textContent = text;
    if (retryBtn) {
      if (showRetry) {
        retryBtn.classList.remove('hidden');
      } else {
        retryBtn.classList.add('hidden');
      }
    }
  }

  function syncCurrentSessionToCloud() {
    if (!state.currentSummaryRecord) return;

    const skipDemo =
      !NeuroStudy.Config ||
      !NeuroStudy.Config.CLOUD_SYNC ||
      NeuroStudy.Config.CLOUD_SYNC.SKIP_DEMO_RUNS !== false;

    if (state.participant && state.participant.demoMode && skipDemo) {
      setResultsSyncBanner(
        'info',
        'Demo Mode session — saved locally only (not sent to central Google Sheet).',
        false
      );
      return;
    }

    if (!NeuroStudy.Storage.isCloudSyncConfigured()) {
      setResultsSyncBanner(
        'info',
        'Local-only mode — add your Google Apps Script URL in Facilitator Options to auto-sync across laptops.',
        false
      );
      return;
    }

    setResultsSyncBanner('pending', 'Syncing results to central Google Sheet…', false);

    NeuroStudy.Storage.syncRecordToCloud(
      state.currentSummaryRecord,
      state.currentRawTrialRows
    ).then(function (res) {
      if (res && res.ok) {
        setResultsSyncBanner(
          'ok',
          '✓ Synced automatically to central Google Sheet (Summary' +
            (res.trialsWritten > 0 ? ' + ' + res.trialsWritten + ' raw trials' : '') +
            ').',
          false
        );
        refreshCloudSyncUI();
      } else {
        setResultsSyncBanner(
          'warn',
          'Could not sync to Google Sheets (' +
            (res && res.error ? res.error : 'offline') +
            '). Data is safely stored in this browser.',
          true
        );
        refreshCloudSyncUI();
      }
    });
  }

  function completeStudyAndShowResults() {
    state.studyInProgress = false;
    state.participant.completedAtIso = new Date().toISOString();
    state.iatResult = NeuroStudy.Scoring.scoreIAT(
      state.iatTrials,
      state.participant.iatInitialPairing
    );
    state.phq9Result = NeuroStudy.Scoring.scorePHQ9(
      state.phq9Responses,
      state.phq9DurationSec
    );
    state.qualityResult = NeuroStudy.Scoring.evaluateOverallQuality(
      state.iatResult,
      state.phq9Result
    );

    const summaryRecord = NeuroStudy.Storage.buildSummaryRecord(
      state.participant,
      state.iatResult,
      state.phq9Result,
      state.qualityResult
    );
    state.currentSummaryRecord = summaryRecord;
    state.currentRawTrialRows = NeuroStudy.Storage.buildRawTrialRows(
      state.participant,
      state.iatTrials
    );
    NeuroStudy.Storage.addSession(summaryRecord);

    // Pre-render facilitator results in background, sync to Google Sheets, and show Thank-You screen
    renderResultsScreen();
    refreshSavedSessionsUI();
    syncCurrentSessionToCloud();
    showParticipantCompleteScreen();
  }

  function showParticipantCompleteScreen() {
    const pidEl = $('complete-participant-id');
    if (pidEl && state.participant) {
      pidEl.textContent = state.participant.participantId;
    }
    const authForm = $('form-complete-fac-auth');
    const unlockBtn = $('btn-facilitator-unlock');
    const pwdInput = $('input-complete-fac-pwd');
    const authErr = $('complete-fac-auth-error');
    if (authForm) authForm.classList.add('hidden');
    if (unlockBtn) unlockBtn.classList.remove('hidden');
    if (pwdInput) pwdInput.value = '';
    if (authErr) authErr.classList.add('hidden');

    showScreen('screen-complete');
  }

  function renderResultsScreen() {
    const p = state.participant;
    const iat = state.iatResult;
    const phq = state.phq9Result;

    // Supportive crisis callout if PHQ-9 >= 10 or Item 9 > 0
    const supportBanner = $('results-support-banner');
    if (supportBanner) {
      if (phq.item9Endorsed || phq.total >= 10) {
        supportBanner.classList.remove('hidden');
      } else {
        supportBanner.classList.add('hidden');
      }
    }

    // Top-level demo notice
    const demoNotice = $('results-demo-notice');
    if (demoNotice) {
      if (p.demoMode) {
        demoNotice.classList.remove('hidden');
      } else {
        demoNotice.classList.add('hidden');
      }
    }

    // Metric highlight cards
    $('res-dscore-value').textContent = formatSigned(iat.dScore, 3);
    $('res-dscore-interp').textContent = iat.interpretation;

    // Position marker on -2.0 to +2.0 D-score spectrum bar
    const marker = $('dscore-bar-marker');
    if (marker) {
      if (iat.dScore !== null && !Number.isNaN(iat.dScore)) {
        const clamped = Math.max(-2, Math.min(2, iat.dScore));
        const pct = ((clamped + 2) / 4) * 100;
        marker.style.left = pct.toFixed(1) + '%';
        marker.classList.remove('hidden');
      } else {
        marker.classList.add('hidden');
      }
    }

    $('res-phq9-value').textContent = phq.total + ' / 27';
    $('res-phq9-severity').textContent = phq.severity;

    const quality =
      state.qualityResult || NeuroStudy.Scoring.evaluateOverallQuality(iat, phq);

    $('res-congruent-rt').textContent = formatNumber(iat.meanCongruentRtMs, 1, ' ms');
    $('res-incongruent-rt').textContent = formatNumber(iat.meanIncongruentRtMs, 1, ' ms');
    $('res-error-rate').textContent = formatNumber(iat.errorRateCombinedPct, 1, '%');
    $('res-error-rate-sub').textContent =
      'Cutoff: ≤30% combined (max single block: ' +
      formatNumber(iat.maxCombinedBlockErrorPct, 1, '%') +
      ', cutoff ≤40%)';

    // Automated literature-backed data quality badge
    const qualityEl = $('res-quality-badge');
    const qualitySub = $('res-quality-sub');
    if (quality.status === 'Flagged') {
      qualityEl.innerHTML = '<span class="badge badge-danger">Flagged (Exclude)</span>';
    } else if (quality.status === 'Review') {
      qualityEl.innerHTML = '<span class="badge badge-warn">Review (PHQ-9)</span>';
    } else {
      qualityEl.innerHTML = '<span class="badge badge-ok">Pass</span>';
    }

    if (quality.descriptions.length > 0) {
      qualitySub.textContent = quality.descriptions.join(' · ');
    } else {
      qualitySub.textContent =
        formatNumber(iat.pctFastLt300Ms, 1, '% fast (<300ms, cutoff ≤10%)') +
        ' · PHQ-9: ' +
        (phq.durationSec !== null ? formatNumber(phq.durationSec, 1, 's') : '—') +
        ' · ' +
        iat.excludedGt10000Combined +
        ' >10s trial(s) excluded';
    }

    // Summary key-value table
    const summaryTbody = $('results-summary-tbody');
    const rows = [
      ['Participant ID', p.participantId],
      ['Group / Condition', p.groupCondition || 'Standard'],
      ['Age / Grade', (p.age || '—') + ' / ' + (p.grade || '—')],
      ['Task Order', p.taskOrder === 'IAT_first' ? 'IAT First → PHQ-9' : 'PHQ-9 First → IAT'],
      [
        'IAT Starting Pairing (Blocks 3–4)',
        p.iatInitialPairing === 'me_hopeless_first'
          ? 'Me + Hopeless (sign = +1)'
          : 'Me + Hopeful (sign = -1)'
      ],
      ['Demo Mode', p.demoMode ? 'Yes (4 trials/block)' : 'No (172 trials; scored 20/40)'],
      ['Automated Quality Decision', quality.status + ' (' + quality.flagsJoined + ')'],
      ['IAT D-Score (Greenwald et al., 2003)', formatSigned(iat.dScore, 4)],
      ['Mean Congruent RT (Me + Hopeless)', formatNumber(iat.meanCongruentRtMs, 2, ' ms')],
      ['Mean Incongruent RT (Me + Hopeful)', formatNumber(iat.meanIncongruentRtMs, 2, ' ms')],
      [
        'IAT Combined Blocks Error Rate (Cutoff ≤30%)',
        formatNumber(iat.errorRateCombinedPct, 2, '%') +
          (iat.highErrorRateFlag ? ' — FLAGGED (>30%)' : ' — OK')
      ],
      [
        'IAT Max Single Combined Block Error (Cutoff ≤40%)',
        formatNumber(iat.maxCombinedBlockErrorPct, 2, '%') +
          (iat.highBlockErrorFlag ? ' — FLAGGED (>40%)' : ' — OK')
      ],
      ['IAT Overall Error Rate (All 7 Blocks)', formatNumber(iat.errorRateAllPct, 2, '%')],
      [
        'IAT Fast Trials (<300 ms, Cutoff ≤10%)',
        formatNumber(iat.pctFastLt300Ms, 2, '%') +
          (iat.fastResponseFlag ? ' — FLAGGED (>10%)' : ' — OK')
      ],
      ['Trials Excluded (>10,000 ms in Combined Blocks)', String(iat.excludedGt10000Combined)],
      ['PHQ-9 Total Score (0–27)', phq.total + ' (' + phq.severity + ')'],
      [
        'Explicit Self-Rating (1=Very Hopeful … 7=Very Hopeless)',
        p.explicitHopelessness !== null && p.explicitHopelessness !== undefined
          ? p.explicitHopelessness +
            ' / 7 (' +
            (NeuroStudy.Config.EXPLICIT_RATING_OPTIONS[p.explicitHopelessness - 1]
              ? NeuroStudy.Config.EXPLICIT_RATING_OPTIONS[p.explicitHopelessness - 1].shortLabel
              : '') +
            ')'
          : 'N/A'
      ],
      [
        'PHQ-9 Completion Time (Cutoff ≥10s)',
        (phq.durationSec !== null ? formatNumber(phq.durationSec, 1, ' s') : 'N/A') +
          (phq.speedingFlag ? ' — REVIEW (<10s)' : ' — OK')
      ]
    ];

    summaryTbody.innerHTML = rows
      .map(function (r) {
        return (
          '<tr><th>' +
          escapeHtml(r[0]) +
          '</th><td class="mono">' +
          escapeHtml(r[1]) +
          '</td></tr>'
        );
      })
      .join('');

    // Individual PHQ-9 items table
    const phqTbody = $('results-phq9-tbody');
    const phqItems = NeuroStudy.Config.PHQ9_ITEMS;
    const phqOptions = NeuroStudy.Config.PHQ9_OPTIONS;
    phqTbody.innerHTML = phqItems
      .map(function (item, idx) {
        const val = phq.items[idx];
        const optLabel = phqOptions[val] ? phqOptions[val].label : '';
        return (
          '<tr>' +
          '<td class="mono">Q' +
          item.number +
          '</td>' +
          '<td>' +
          escapeHtml(item.shortLabel) +
          '</td>' +
          '<td class="mono"><strong>' +
          val +
          '</strong> — ' +
          escapeHtml(optLabel) +
          '</td>' +
          '</tr>'
        );
      })
      .join('');

    // Block-by-block breakdown & D-score math audit
    const blocksTbody = $('results-blocks-tbody');
    blocksTbody.innerHTML = iat.blockSummaries
      .map(function (b) {
        return (
          '<tr>' +
          '<td class="mono">Block ' +
          b.blockNumber +
          '</td>' +
          '<td>' +
          escapeHtml(b.blockType) +
          '</td>' +
          '<td>' +
          escapeHtml(b.pairing) +
          '</td>' +
          '<td class="mono">' +
          b.validTrials +
          ' / ' +
          b.totalTrials +
          '</td>' +
          '<td class="mono">' +
          formatNumber(b.meanRtMs, 1, ' ms') +
          '</td>' +
          '<td class="mono">' +
          b.errorCount +
          ' (' +
          formatNumber(b.errorRatePct, 1, '%') +
          ')</td>' +
          '</tr>'
        );
      })
      .join('');

    const formulaBox = $('results-dscore-formula');
    formulaBox.innerHTML =
      '<div><strong>Blocks 3 &amp; 6:</strong> Mean(B3) = ' +
      formatNumber(iat.meanB3Ms, 2, ' ms') +
      ', Mean(B6) = ' +
      formatNumber(iat.meanB6Ms, 2, ' ms') +
      ', Inclusive SD(B3+B6) = ' +
      formatNumber(iat.sdB3B6Ms, 2, ' ms') +
      ' → <strong>D1 = ' +
      formatSigned(iat.d1, 4) +
      '</strong></div>' +
      '<div><strong>Blocks 4 &amp; 7:</strong> Mean(B4) = ' +
      formatNumber(iat.meanB4Ms, 2, ' ms') +
      ', Mean(B7) = ' +
      formatNumber(iat.meanB7Ms, 2, ' ms') +
      ', Inclusive SD(B4+B7) = ' +
      formatNumber(iat.sdB4B7Ms, 2, ' ms') +
      ' → <strong>D2 = ' +
      formatSigned(iat.d2, 4) +
      '</strong></div>' +
      '<div><strong>Final D-Score:</strong> (D1 + D2) / 2 = <strong>' +
      formatSigned(iat.dScore, 4) +
      '</strong></div>' +
      '<div><strong>Split-Half Reliability Inputs:</strong> Odd-trial D = ' +
      formatSigned(iat.dScoreOdd, 4) +
      ', Even-trial D = ' +
      formatSigned(iat.dScoreEven, 4) +
      ' (correlate across participants for Spearman-Brown r_sb)</div>';

    // Update trial CSV filename hint
    const safeId = NeuroStudy.Storage.sanitizeFilenameSegment(p.participantId);
    $('raw-csv-filename').textContent = 'raw_trials_' + safeId + '.csv (' + state.iatTrials.length + ' trials)';
  }

  let toastTimerId = null;

  function showToast(message) {
    const toast = $('app-toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    if (toastTimerId !== null) {
      clearTimeout(toastTimerId);
    }
    toastTimerId = setTimeout(function () {
      toast.classList.remove('is-visible');
      toastTimerId = null;
    }, 2600);
  }

  function exportSummaryCsv() {
    const sessions = NeuroStudy.Storage.loadSessions();
    if (sessions.length === 0) return;
    const csv = NeuroStudy.Storage.buildSummaryCsv(sessions);
    NeuroStudy.Storage.downloadCsvFile('summary_all_participants.csv', csv);
    showToast('Downloaded summary_all_participants.csv (' + sessions.length + ' row' + (sessions.length === 1 ? '' : 's') + ')');
  }

  function exportRawTrialsCsv() {
    if (!state.participant || !state.iatTrials) return;
    const safeId = NeuroStudy.Storage.sanitizeFilenameSegment(state.participant.participantId);
    const filename = 'raw_trials_' + safeId + '.csv';
    const csv = NeuroStudy.Storage.buildRawTrialsCsv(state.participant, state.iatTrials);
    NeuroStudy.Storage.downloadCsvFile(filename, csv);
    showToast('Downloaded ' + filename + ' (' + state.iatTrials.length + ' trials)');
  }

  function exportBackupJson() {
    const sessions = NeuroStudy.Storage.loadSessions();
    if (sessions.length === 0) return;
    const today = new Date().toISOString().slice(0, 10);
    const filename = 'neuro_study_backup_' + today + '.json';
    const json = NeuroStudy.Storage.buildBackupJson(sessions);
    NeuroStudy.Storage.downloadJsonFile(filename, json);
    showToast('Backed up ' + sessions.length + ' participant(s) to ' + filename);
  }

  function handleImportJsonFile(event) {
    const input = event.target;
    const file = input && input.files && input.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function () {
      try {
        const result = NeuroStudy.Storage.mergeImportedSessions(reader.result);
        refreshSavedSessionsUI();
        showToast(
          'Merged ' +
            result.added +
            ' new participant(s)' +
            (result.skipped > 0 ? ' (' + result.skipped + ' duplicate/invalid skipped)' : '') +
            ' — Total: ' +
            result.total
        );
      } catch (err) {
        window.alert('Could not import backup file: ' + (err && err.message ? err.message : err));
      } finally {
        input.value = '';
      }
    };
    reader.readAsText(file);
  }

  function resetForNextParticipant() {
    if (state.activeEngine) {
      state.activeEngine.destroy();
      state.activeEngine = null;
    }

    state.studyInProgress = false;
    state.participant = null;
    state.taskSequence = [];
    state.currentTaskIndex = 0;
    state.iatTrials = [];
    state.iatResult = null;
    state.phq9Responses = null;
    state.phq9StartTimeMs = null;
    state.phq9DurationSec = null;
    state.phq9Result = null;
    state.qualityResult = null;
    state.currentSummaryRecord = null;
    state.currentRawTrialRows = null;
    state.duplicateConfirmedId = null;

    // Clear participant-specific fields while keeping facilitator settings (prefix, group, demo toggle, task order) intact
    const overrideInput = $('input-participant-id-override');
    if (overrideInput) overrideInput.value = '';
    $('input-age').value = '';
    syncAgeChips('');
    const gradeRadios = document.querySelectorAll('input[name="grade_choice"]');
    for (let i = 0; i < gradeRadios.length; i++) {
      gradeRadios[i].checked = false;
    }
    $('participant-id-error').classList.add('hidden');
    $('participant-id-warning').classList.add('hidden');

    refreshSavedSessionsUI();
    updateFacilitatorSettingsSummary();
    updateWelcomeReadiness();
    showConsentScreen();
  }

  /* =========================================================================
   * Initialization
   * ========================================================================= */

  function init() {
    // Load persisted multi-laptop ID prefix (default 'P')
    const prefixInput = $('input-id-prefix');
    if (prefixInput) {
      prefixInput.value = NeuroStudy.Storage.getIdPrefix();
    }

    buildPHQ9Form();
    refreshSavedSessionsUI();
    updateFacilitatorSettingsSummary();
    updateWelcomeReadiness();

    $('form-welcome').addEventListener('submit', handleWelcomeSubmit);

    // Facilitator ID Prefix & Custom Override listeners
    if (prefixInput) {
      prefixInput.addEventListener('input', function () {
        const clean = NeuroStudy.Storage.setIdPrefix(this.value);
        state.duplicateConfirmedId = null;
        $('participant-id-warning').classList.add('hidden');
        updateAssignedIdDisplay();
        if (this.value.trim() && clean !== this.value.trim().toUpperCase()) {
          this.value = clean;
        }
      });
      prefixInput.addEventListener('blur', function () {
        this.value = NeuroStudy.Storage.getIdPrefix();
        updateAssignedIdDisplay();
      });
    }

    const overrideInput = $('input-participant-id-override');
    if (overrideInput) {
      overrideInput.addEventListener('input', function () {
        state.duplicateConfirmedId = null;
        $('participant-id-warning').classList.add('hidden');
        updateAssignedIdDisplay();
      });
    }

    // Clear validation banner and update readiness when Grade is picked
    const gradeInputs = document.querySelectorAll('input[name="grade_choice"]');
    for (let i = 0; i < gradeInputs.length; i++) {
      gradeInputs[i].addEventListener('change', function () {
        $('participant-id-error').classList.add('hidden');
        updateWelcomeReadiness();
      });
    }

    // Quick Age chips (14-18) synced with custom age input
    const ageChips = document.querySelectorAll('[data-age-chip]');
    for (let i = 0; i < ageChips.length; i++) {
      ageChips[i].addEventListener('click', function () {
        const clickedVal = this.getAttribute('data-age-chip');
        $('input-age').value = clickedVal;
        syncAgeChips(clickedVal);
        $('participant-id-error').classList.add('hidden');
        updateWelcomeReadiness();
      });
    }

    $('input-age').addEventListener('input', function () {
      syncAgeChips(this.value);
      $('participant-id-error').classList.add('hidden');
      updateWelcomeReadiness();
    });

    // Live facilitator settings summary badge
    const settingsContainer = $('facilitator-settings-details');
    if (settingsContainer) {
      settingsContainer.addEventListener('change', updateFacilitatorSettingsSummary);
    }

    $('btn-transition-continue').addEventListener('click', function () {
      launchCurrentTask();
    });

    $('form-phq9').addEventListener('submit', handlePHQ9Submit);
    $('form-phq9').addEventListener('change', updatePHQ9Progress);

    // Voluntary withdraw during questionnaire
    $('btn-phq9-withdraw').addEventListener('click', function () {
      const ok = window.confirm(
        'Stop the study and return to the start screen? Your incomplete responses will not be saved.'
      );
      if (ok) {
        withdrawFromStudy();
      }
    });

    // Guard against accidental page refresh / trackpad swipe-back during an active study
    window.addEventListener('beforeunload', function (event) {
      if (!state.studyInProgress) return;
      event.preventDefault();
      event.returnValue = '';
    });

    // Password-locked Facilitator Panel on Welcome Screen
    $('btn-welcome-fac-open-auth').addEventListener('click', function () {
      $('welcome-facilitator-locked').classList.add('hidden');
      $('form-welcome-fac-auth').classList.remove('hidden');
      $('welcome-fac-auth-error').classList.add('hidden');
      $('input-welcome-fac-pwd').value = '';
      $('input-welcome-fac-pwd').focus();
    });

    $('btn-welcome-fac-auth-cancel').addEventListener('click', lockWelcomeFacilitatorPanel);
    $('btn-welcome-fac-lock').addEventListener('click', lockWelcomeFacilitatorPanel);

    $('form-welcome-fac-auth').addEventListener('submit', function (event) {
      event.preventDefault();
      const attempt = $('input-welcome-fac-pwd').value;
      const errEl = $('welcome-fac-auth-error');
      if (!NeuroStudy.Storage.verifyFacilitatorPassword(attempt)) {
        errEl.textContent = 'Incorrect facilitator password.';
        errEl.classList.remove('hidden');
        $('input-welcome-fac-pwd').select();
        return;
      }
      errEl.classList.add('hidden');
      $('input-welcome-fac-pwd').value = '';
      $('form-welcome-fac-auth').classList.add('hidden');
      $('welcome-facilitator-panel').classList.remove('hidden');
    });

    $('input-welcome-fac-pwd').addEventListener('input', function () {
      $('welcome-fac-auth-error').classList.add('hidden');
    });

    // Change Facilitator Password form inside unlocked panel
    $('form-change-password').addEventListener('submit', function (event) {
      event.preventDefault();
      const newPwd = $('input-new-fac-pwd').value.trim();
      const confirmPwd = $('input-confirm-fac-pwd').value.trim();
      const errEl = $('change-pwd-error');
      errEl.classList.add('hidden');

      if (!newPwd) {
        errEl.textContent = 'Please enter a new password.';
        errEl.classList.remove('hidden');
        $('input-new-fac-pwd').focus();
        return;
      }
      if (newPwd !== confirmPwd) {
        errEl.textContent = 'Passwords do not match.';
        errEl.classList.remove('hidden');
        $('input-confirm-fac-pwd').focus();
        return;
      }

      NeuroStudy.Storage.setFacilitatorPassword(newPwd);
      $('input-new-fac-pwd').value = '';
      $('input-confirm-fac-pwd').value = '';
      showToast('Facilitator password updated.');
    });

    // Password-locked Facilitator Access on Participant Thank-You Screen
    $('btn-facilitator-unlock').addEventListener('click', function () {
      $('btn-facilitator-unlock').classList.add('hidden');
      $('form-complete-fac-auth').classList.remove('hidden');
      $('complete-fac-auth-error').classList.add('hidden');
      $('input-complete-fac-pwd').value = '';
      $('input-complete-fac-pwd').focus();
    });

    $('btn-facilitator-cancel').addEventListener('click', function () {
      $('form-complete-fac-auth').classList.add('hidden');
      $('btn-facilitator-unlock').classList.remove('hidden');
      $('input-complete-fac-pwd').value = '';
      $('complete-fac-auth-error').classList.add('hidden');
    });

    $('input-complete-fac-pwd').addEventListener('input', function () {
      $('complete-fac-auth-error').classList.add('hidden');
    });

    function openFacilitatorResultsWithGlide() {
      const marker = $('dscore-bar-marker');
      const targetLeft = marker ? marker.style.left : '';
      if (marker && targetLeft) {
        marker.style.left = '50%';
      }
      showScreen('screen-results');
      if (marker && targetLeft) {
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            marker.style.left = targetLeft;
          });
        });
      }
    }

    $('form-complete-fac-auth').addEventListener('submit', function (event) {
      event.preventDefault();
      const attempt = $('input-complete-fac-pwd').value;
      const errEl = $('complete-fac-auth-error');
      if (!NeuroStudy.Storage.verifyFacilitatorPassword(attempt)) {
        errEl.textContent = 'Incorrect facilitator password.';
        errEl.classList.remove('hidden');
        $('input-complete-fac-pwd').select();
        return;
      }
      errEl.classList.add('hidden');
      $('input-complete-fac-pwd').value = '';
      openFacilitatorResultsWithGlide();
    });

    $('btn-facilitator-skip-next').addEventListener('click', function () {
      const attempt = $('input-complete-fac-pwd').value;
      const errEl = $('complete-fac-auth-error');
      if (!NeuroStudy.Storage.verifyFacilitatorPassword(attempt)) {
        errEl.textContent = 'Enter the facilitator password first.';
        errEl.classList.remove('hidden');
        $('input-complete-fac-pwd').focus();
        return;
      }
      errEl.classList.add('hidden');
      $('input-complete-fac-pwd').value = '';
      resetForNextParticipant();
    });

    $('btn-export-summary').addEventListener('click', exportSummaryCsv);
    $('btn-export-raw').addEventListener('click', exportRawTrialsCsv);
    $('btn-next-participant').addEventListener('click', resetForNextParticipant);
    $('btn-next-participant-top').addEventListener('click', resetForNextParticipant);
    $('btn-next-participant-bottom').addEventListener('click', resetForNextParticipant);

    $('btn-welcome-export-summary').addEventListener('click', exportSummaryCsv);
    $('btn-welcome-backup-json').addEventListener('click', exportBackupJson);
    $('btn-welcome-import-json').addEventListener('click', function () {
      $('input-import-json').click();
    });
    $('input-import-json').addEventListener('change', handleImportJsonFile);
    $('btn-welcome-clear-sessions').addEventListener('click', function () {
      const sessions = NeuroStudy.Storage.loadSessions();
      if (sessions.length === 0) return;
      const ok = window.confirm(
        'Clear all ' +
          sessions.length +
          ' saved participant record(s) from this browser? Make sure you have downloaded summary_all_participants.csv or a JSON backup first.'
      );
      if (ok) {
        NeuroStudy.Storage.clearAllSessions();
        refreshSavedSessionsUI();
        showToast('Cleared all saved local sessions.');
      }
    });

    $('welcome-sessions-tbody').addEventListener('click', handleSessionDeleteClick);
    $('results-sessions-tbody').addEventListener('click', handleSessionDeleteClick);

    // Informed Consent Screen controls
    $('checkbox-consent-agree').addEventListener('change', function () {
      $('consent-error').classList.add('hidden');
    });

    $('btn-consent-agree').addEventListener('click', function () {
      const cb = $('checkbox-consent-agree');
      const err = $('consent-error');
      if (!cb || !cb.checked) {
        err.textContent = 'Please check the box above to confirm your consent before continuing.';
        err.classList.remove('hidden');
        return;
      }
      err.classList.add('hidden');
      state.consentAgreed = true;
      state.consentAtIso = new Date().toISOString();
      updateAssignedIdDisplay();
      updateWelcomeReadiness();
      showScreen('screen-welcome');
    });

    $('btn-consent-decline').addEventListener('click', function () {
      $('consent-main-card').classList.add('hidden');
      $('consent-declined-card').classList.remove('hidden');
    });

    $('btn-consent-return').addEventListener('click', showConsentScreen);

    $('btn-consent-fac-jump').addEventListener('click', function () {
      showScreen('screen-welcome');
      $('welcome-facilitator-locked').classList.add('hidden');
      $('form-welcome-fac-auth').classList.remove('hidden');
      $('welcome-fac-auth-error').classList.add('hidden');
      $('input-welcome-fac-pwd').value = '';
      $('input-welcome-fac-pwd').focus();
    });

    $('btn-welcome-back-consent').addEventListener('click', showConsentScreen);

    // Central Google Sheets Sync settings & retry buttons
    const cloudUrlInput = $('input-cloud-sync-url');
    const cloudFeedback = $('cloud-sync-feedback');
    if (cloudUrlInput) {
      cloudUrlInput.value = NeuroStudy.Storage.getCloudSyncUrl();
    }

    function showCloudFeedback(kind, message) {
      if (!cloudFeedback) return;
      cloudFeedback.className = 'alert ' + (kind === 'error' ? 'alert-error' : 'alert-support');
      cloudFeedback.textContent = message;
      cloudFeedback.classList.remove('hidden');
    }

    $('btn-save-cloud-url').addEventListener('click', function () {
      const val = cloudUrlInput ? cloudUrlInput.value.trim() : '';
      if (val && !/^https:\/\/.+/i.test(val)) {
        showCloudFeedback('error', 'URL must start with https:// (e.g., https://script.google.com/macros/s/.../exec).');
        return;
      }
      NeuroStudy.Storage.setCloudSyncUrl(val);
      refreshCloudSyncUI();
      updateAssignedIdDisplay();
      if (val) {
        showCloudFeedback('ok', 'Google Sheets Web App URL saved in this browser.');
        showToast('Google Sheets Sync enabled.');
      } else {
        showCloudFeedback('ok', 'Cleared browser override URL.');
      }
    });

    $('btn-test-cloud-sync').addEventListener('click', function () {
      const val = cloudUrlInput ? cloudUrlInput.value.trim() : NeuroStudy.Storage.getCloudSyncUrl();
      showCloudFeedback('ok', 'Testing connection to Google Apps Script…');
      NeuroStudy.Storage.testCloudSyncConnection(val).then(function (res) {
        if (res && res.ok) {
          showCloudFeedback('ok', '✓ Connection succeeded! Your Google Sheet collector is live and ready.');
          showToast('Google Sheets connection verified!');
        } else {
          showCloudFeedback(
            'error',
            'Connection failed: ' + (res && res.error ? res.error : 'Unknown error') + '. Make sure deployment is set to "Anyone".'
          );
        }
      });
    });

    $('btn-sync-pending-rows').addEventListener('click', function () {
      const pending = NeuroStudy.Storage.getUnsyncedRealSessions();
      if (pending.length === 0) return;
      showCloudFeedback('ok', 'Syncing ' + pending.length + ' pending participant(s)…');

      let synced = 0;
      let failed = 0;
      let chain = Promise.resolve();
      pending.forEach(function (rec) {
        chain = chain.then(function () {
          return NeuroStudy.Storage.syncRecordToCloud(rec, []).then(function (res) {
            if (res && res.ok) {
              synced += 1;
            } else {
              failed += 1;
            }
          });
        });
      });

      chain.then(function () {
        refreshCloudSyncUI();
        if (failed === 0) {
          showCloudFeedback('ok', '✓ Synced all ' + synced + ' pending participant(s) to Google Sheets.');
          showToast('Synced ' + synced + ' participant(s) to Google Sheets.');
        } else {
          showCloudFeedback(
            'error',
            'Synced ' + synced + ' row(s), but ' + failed + ' failed. Check your connection and retry.'
          );
        }
      });
    });

    $('btn-retry-current-sync').addEventListener('click', syncCurrentSessionToCloud);

    showConsentScreen();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
