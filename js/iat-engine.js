(function (root) {
  'use strict';

  const NeuroStudy = (root.NeuroStudy = root.NeuroStudy || {});

  /**
   * High-precision 7-Block Implicit Association Test (IAT) Engine.
   *
   * Phases:
   *  - 'idle'
   *  - 'instructions' (awaiting SPACE to begin current block)
   *  - 'iti'          (250ms fixation cross '+')
   *  - 'stimulus'     (stimulus word visible, awaiting 'E' or 'I')
   *  - 'finished'
   */
  function IATEngine(elements, options) {
    this.el = elements;
    this.initialPairing = options.initialPairing || 'me_hopeless_first';
    this.demoMode = Boolean(options.demoMode);
    this.onComplete = options.onComplete || function () {};
    this.onAbort = options.onAbort || function () {};

    this.blocks = NeuroStudy.Config.buildIATBlocks(this.initialPairing, this.demoMode);
    this.recordedTrials = [];

    this.phase = 'idle';
    this.pausedFromPhase = null;
    this.currentBlockIndex = 0;
    this.currentBlockTrials = [];
    this.currentTrialIndex = 0;
    this.overallTrialCounter = 0;

    this.stimulusOnsetMs = 0;
    this.trialState = null;

    this.itiTimerId = null;
    this.rafId = null;

    this._boundKeyDown = this._handleKeyDown.bind(this);
    this._boundStartClick = this._handleStartButtonClick.bind(this);
    this._boundResumeClick = this.resume.bind(this);
    this._boundAbortClick = this._handleAbortClick.bind(this);
  }

  IATEngine.prototype.start = function () {
    this.recordedTrials = [];
    this.currentBlockIndex = 0;
    this.overallTrialCounter = 0;
    this.pausedFromPhase = null;

    if (this.el.pauseModal) {
      this.el.pauseModal.classList.add('hidden');
    }

    window.addEventListener('keydown', this._boundKeyDown, { passive: false });
    if (this.el.startBlockBtn) {
      this.el.startBlockBtn.addEventListener('click', this._boundStartClick);
    }
    if (this.el.resumeBtn) {
      this.el.resumeBtn.addEventListener('click', this._boundResumeClick);
    }
    if (this.el.abortBtn) {
      this.el.abortBtn.addEventListener('click', this._boundAbortClick);
    }

    this._showBlockInstructions(0);
  };

  IATEngine.prototype.destroy = function () {
    this.phase = 'idle';
    this.pausedFromPhase = null;
    if (this.itiTimerId !== null) {
      clearTimeout(this.itiTimerId);
      this.itiTimerId = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.el.pauseModal) {
      this.el.pauseModal.classList.add('hidden');
    }
    window.removeEventListener('keydown', this._boundKeyDown);
    if (this.el.startBlockBtn) {
      this.el.startBlockBtn.removeEventListener('click', this._boundStartClick);
    }
    if (this.el.resumeBtn) {
      this.el.resumeBtn.removeEventListener('click', this._boundResumeClick);
    }
    if (this.el.abortBtn) {
      this.el.abortBtn.removeEventListener('click', this._boundAbortClick);
    }
  };

  IATEngine.prototype.pause = function () {
    if (
      this.phase !== 'instructions' &&
      this.phase !== 'iti' &&
      this.phase !== 'stimulus'
    ) {
      return;
    }
    this.pausedFromPhase = this.phase;
    this.phase = 'paused';
    this.trialState = null;

    if (this.itiTimerId !== null) {
      clearTimeout(this.itiTimerId);
      this.itiTimerId = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.el.pauseModal) {
      this.el.pauseModal.classList.remove('hidden');
    }
  };

  IATEngine.prototype.resume = function () {
    if (this.phase !== 'paused') return;
    if (document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
    if (this.el.pauseModal) {
      this.el.pauseModal.classList.add('hidden');
    }
    const prev = this.pausedFromPhase;
    this.pausedFromPhase = null;

    if (prev === 'instructions') {
      this.phase = 'instructions';
    } else {
      // Restart the current trial cleanly with a fresh 250ms fixation cross
      // so pause duration never contaminates reaction time measurements.
      this._runInterTrialInterval();
    }
  };

  IATEngine.prototype._handleAbortClick = function () {
    this.destroy();
    this.onAbort();
  };

  IATEngine.prototype._formatCornerHtml = function (categoryIds) {
    const categories = NeuroStudy.Config.CATEGORIES;
    return categoryIds
      .map(function (id) {
        const cat = categories[id];
        const colorClass = cat.domain === 'target' ? 'iat-cat-target' : 'iat-cat-attribute';
        return '<span class="iat-corner-cat ' + colorClass + '">' + cat.label + '</span>';
      })
      .join('<span class="iat-corner-or">or</span>');
  };

  IATEngine.prototype._formatCornerPlain = function (categoryIds) {
    const categories = NeuroStudy.Config.CATEGORIES;
    return categoryIds
      .map(function (id) {
        return categories[id].label;
      })
      .join(' / ');
  };

  IATEngine.prototype._renderCornerLabels = function (block) {
    const leftHtml = this._formatCornerHtml(block.leftCategories);
    const rightHtml = this._formatCornerHtml(block.rightCategories);
    this.el.leftLabels.innerHTML = leftHtml;
    this.el.rightLabels.innerHTML = rightHtml;
    if (this.el.keymapLeft) this.el.keymapLeft.innerHTML = leftHtml;
    if (this.el.keymapRight) this.el.keymapRight.innerHTML = rightHtml;
  };

  IATEngine.prototype._buildWordReferenceHtml = function (block) {
    const categories = NeuroStudy.Config.CATEGORIES;
    const catIds = block.leftCategories.concat(block.rightCategories);
    return catIds
      .map(function (id) {
        const cat = categories[id];
        const colorClass = cat.domain === 'target' ? 'iat-cat-target' : 'iat-cat-attribute';
        return (
          '<div class="iat-word-ref-row">' +
          '<span class="iat-word-ref-label ' +
          colorClass +
          '">' +
          cat.label +
          ':</span> ' +
          '<span class="iat-word-ref-list">' +
          cat.words.join(', ') +
          '</span>' +
          '</div>'
        );
      })
      .join('');
  };

  IATEngine.prototype._showBlockInstructions = function (blockIdx) {
    const block = this.blocks[blockIdx];
    this.currentBlockIndex = blockIdx;
    this.currentBlockTrials = NeuroStudy.Config.generateBlockTrials(block);
    this.currentTrialIndex = 0;
    this.phase = 'instructions';

    this._renderCornerLabels(block);

    // Hide trial stimulus area, show instruction overlay
    this.el.stimulusArea.classList.add('hidden');
    this.el.fixationCross.classList.add('hidden');
    this.el.stimulusWord.classList.add('hidden');
    this.el.errorMark.classList.add('hidden');

    this.el.blockTitle.textContent = block.title;
    this.el.blockTrialMeta.textContent =
      block.trialCount + ' trials' + (this.demoMode ? ' (Demo Mode)' : '');
    this.el.blockInstructionText.textContent = block.instruction;

    if (this.el.speedBanner) {
      if (block.blockNumber === 1) {
        this.el.speedBanner.classList.remove('hidden');
      } else {
        this.el.speedBanner.classList.add('hidden');
      }
    }

    if (block.highlightSwitch) {
      this.el.switchBanner.classList.remove('hidden');
    } else {
      this.el.switchBanner.classList.add('hidden');
    }

    if (block.showWordReference) {
      this.el.wordReference.innerHTML = this._buildWordReferenceHtml(block);
      this.el.wordReference.classList.remove('hidden');
    } else {
      this.el.wordReference.innerHTML = '';
      this.el.wordReference.classList.add('hidden');
    }

    this.el.blockFooterStatus.textContent = 'Part ' + block.blockNumber + ' of 7';
    this.el.instructionOverlay.classList.remove('hidden');
  };

  IATEngine.prototype._beginCurrentBlock = function () {
    if (this.phase !== 'instructions') return;
    this.el.instructionOverlay.classList.add('hidden');
    this.el.stimulusArea.classList.remove('hidden');
    this._runInterTrialInterval();
  };

  IATEngine.prototype._runInterTrialInterval = function () {
    const self = this;
    this.phase = 'iti';

    this.el.stimulusWord.textContent = '';
    this.el.stimulusWord.classList.add('hidden');
    this.el.errorMark.classList.add('hidden');
    this.el.fixationCross.classList.remove('hidden');

    this.itiTimerId = setTimeout(function () {
      self.itiTimerId = null;
      self._presentNextTrial();
    }, NeuroStudy.Config.IAT_TIMING.ITI_MS);
  };

  IATEngine.prototype._presentNextTrial = function () {
    const self = this;
    const trial = this.currentBlockTrials[this.currentTrialIndex];
    if (!trial) {
      this._finishCurrentBlock();
      return;
    }

    this.el.fixationCross.classList.add('hidden');
    this.el.errorMark.classList.add('hidden');

    this.el.stimulusWord.textContent = trial.word;
    // Always display stimulus words in neutral white so color cannot cue category sorting
    this.el.stimulusWord.className = 'iat-stimulus-word';

    // Align onset timestamp with the exact animation frame the word paints
    this.rafId = requestAnimationFrame(function () {
      self.rafId = null;
      self.stimulusOnsetMs = performance.now();
      self.phase = 'stimulus';
      self.trialState = {
        trial: trial,
        firstKeyPressed: null,
        firstResponseRtMs: null,
        hadError: false,
        errorCount: 0
      };
    });
  };

  IATEngine.prototype._handleStartButtonClick = function () {
    if (this.phase === 'instructions') {
      // Blur button so pressing Space later never accidentally re-triggers click
      if (document.activeElement && document.activeElement.blur) {
        document.activeElement.blur();
      }
      this._beginCurrentBlock();
    }
  };

  IATEngine.prototype._handleKeyDown = function (event) {
    // Prevent accidental scrolling during the IAT
    if (
      event.code === 'Space' ||
      event.key === ' ' ||
      event.key === 'ArrowUp' ||
      event.key === 'ArrowDown' ||
      event.key === 'PageUp' ||
      event.key === 'PageDown'
    ) {
      event.preventDefault();
    }

    // Ignore held-down key repeats and modifier combinations
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    // Voluntary pause / exit via Escape key
    if (event.key === 'Escape' || event.code === 'Escape') {
      event.preventDefault();
      if (this.phase === 'paused') {
        this.resume();
      } else {
        this.pause();
      }
      return;
    }

    if (this.phase === 'paused') {
      return;
    }

    if (this.phase === 'instructions') {
      if (event.code === 'Space' || event.key === ' ') {
        this._beginCurrentBlock();
      }
      return;
    }

    if (this.phase !== 'stimulus' || !this.trialState) {
      return;
    }

    const keyLower = event.key ? event.key.toLowerCase() : '';
    if (keyLower !== 'e' && keyLower !== 'i') {
      return;
    }

    event.preventDefault();

    const now = performance.now();
    const elapsedMs = Math.max(0, now - this.stimulusOnsetMs);
    const state = this.trialState;

    if (state.firstKeyPressed === null) {
      state.firstKeyPressed = keyLower;
      state.firstResponseRtMs = elapsedMs;
    }

    if (keyLower === state.trial.correctKey) {
      // Valid correct keypress: record total latency (built-in error penalty)
      const block = this.blocks[this.currentBlockIndex];
      this.overallTrialCounter += 1;

      this.recordedTrials.push({
        blockNumber: block.blockNumber,
        blockType: block.blockType,
        blockPairing: block.pairing,
        trialInBlock: this.currentTrialIndex + 1,
        trialOverall: this.overallTrialCounter,
        leftLabel: this._formatCornerPlain(block.leftCategories),
        rightLabel: this._formatCornerPlain(block.rightCategories),
        stimulusWord: state.trial.word,
        stimulusCategory: state.trial.categoryLabel,
        stimulusDomain: state.trial.domain,
        correctSide: state.trial.correctSide,
        correctKey: state.trial.correctKey,
        firstKeyPressed: state.firstKeyPressed,
        hadError: state.hadError,
        errorCount: state.errorCount,
        firstResponseRtMs: state.firstResponseRtMs,
        latencyMs: elapsedMs
      });

      this.trialState = null;
      this.currentTrialIndex += 1;

      if (this.currentTrialIndex < this.currentBlockTrials.length) {
        this._runInterTrialInterval();
      } else {
        this._finishCurrentBlock();
      }
    } else {
      // Wrong key: show red X and require correct key before advancing
      state.hadError = true;
      state.errorCount += 1;
      this.el.errorMark.classList.remove('hidden');
    }
  };

  IATEngine.prototype._finishCurrentBlock = function () {
    const nextIdx = this.currentBlockIndex + 1;
    if (nextIdx < this.blocks.length) {
      this._showBlockInstructions(nextIdx);
    } else {
      this.phase = 'finished';
      const trialsCopy = this.recordedTrials.slice();
      this.destroy();
      this.onComplete(trialsCopy);
    }
  };

  NeuroStudy.IATEngine = IATEngine;
})(typeof window !== 'undefined' ? window : globalThis);
