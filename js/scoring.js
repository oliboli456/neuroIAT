(function (root) {
  'use strict';

  const NeuroStudy = (root.NeuroStudy = root.NeuroStudy || {});

  const MAX_VALID_RT_MS = 10000;
  const FAST_RT_THRESHOLD_MS = 300;
  const FAST_RT_PCT_FLAG = 10;
  const MAX_COMBINED_ERROR_PCT = 30;
  const MAX_SINGLE_BLOCK_ERROR_PCT = 40;
  const PHQ9_MIN_COMPLETION_SEC = 10;

  function mean(values) {
    if (!values || values.length === 0) return null;
    let sum = 0;
    for (let i = 0; i < values.length; i++) {
      sum += values[i];
    }
    return sum / values.length;
  }

  /**
   * Sample standard deviation (N - 1 denominator), matching R sd(), SPSS,
   * and standard Project Implicit / Greenwald et al. (2003) scripts.
   */
  function sampleSD(values) {
    if (!values || values.length < 2) return null;
    const m = mean(values);
    let sumSq = 0;
    for (let i = 0; i < values.length; i++) {
      const diff = values[i] - m;
      sumSq += diff * diff;
    }
    return Math.sqrt(sumSq / (values.length - 1));
  }

  function roundTo(val, decimals) {
    if (val === null || val === undefined || Number.isNaN(val)) return null;
    const factor = Math.pow(10, decimals);
    return Math.round(val * factor) / factor;
  }

  /**
   * Computes IAT D-score and comprehensive metrics using the improved
   * Greenwald, Nosek, & Banaji (2003) algorithm with built-in error penalty.
   *
   * Positive D-score ALWAYS indicates a stronger implicit association
   * between "Me (Self)" and "Hopeless / Depressed" (i.e., faster responses
   * on Me+Hopeless blocks than on Me+Hopeful blocks).
   *
   * @param {Array<Object>} trials - Recorded trial objects across Blocks 1-7
   * @param {'me_hopeless_first' | 'me_hopeful_first'} initialPairing
   * @returns {Object} Full IAT scoring breakdown
   */
  function scoreIAT(trials, initialPairing) {
    const allTrials = Array.isArray(trials) ? trials : [];
    const sign = initialPairing === 'me_hopeful_first' ? -1 : 1;

    // Group trials by block number (1..7)
    const byBlock = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
    for (let i = 0; i < allTrials.length; i++) {
      const t = allTrials[i];
      if (byBlock[t.blockNumber]) {
        byBlock[t.blockNumber].push(t);
      }
    }

    // Combined blocks used for D-score: 3, 4, 6, 7
    const combinedRaw = byBlock[3].concat(byBlock[4], byBlock[6], byBlock[7]);

    // Step 1: Exclude trials with latency > 10,000 ms
    let excludedGt10000Combined = 0;
    let excludedGt10000All = 0;

    for (let i = 0; i < allTrials.length; i++) {
      if (allTrials[i].latencyMs > MAX_VALID_RT_MS) {
        excludedGt10000All++;
      }
    }

    function validLatencies(blockTrials) {
      const result = [];
      for (let i = 0; i < blockTrials.length; i++) {
        const rt = blockTrials[i].latencyMs;
        if (typeof rt === 'number' && !Number.isNaN(rt) && rt <= MAX_VALID_RT_MS) {
          result.push(rt);
        }
      }
      return result;
    }

    const b3 = validLatencies(byBlock[3]);
    const b4 = validLatencies(byBlock[4]);
    const b6 = validLatencies(byBlock[6]);
    const b7 = validLatencies(byBlock[7]);

    excludedGt10000Combined = combinedRaw.length - (b3.length + b4.length + b6.length + b7.length);

    // Step 2: Fast-response participant check (>10% of valid combined-block trials < 300 ms)
    const combinedValidLatencies = b3.concat(b4, b6, b7);
    let fastCountCombined = 0;
    for (let i = 0; i < combinedValidLatencies.length; i++) {
      if (combinedValidLatencies[i] < FAST_RT_THRESHOLD_MS) {
        fastCountCombined++;
      }
    }
    const pctFastLt300Combined =
      combinedValidLatencies.length > 0
        ? (fastCountCombined / combinedValidLatencies.length) * 100
        : 0;
    const fastResponseFlag = pctFastLt300Combined > FAST_RT_PCT_FLAG;

    // Step 3-7: Reusable Greenwald et al. (2003) D-score computation
    function computeDParts(arr3, arr4, arr6, arr7) {
      const m3 = mean(arr3);
      const m4 = mean(arr4);
      const m6 = mean(arr6);
      const m7 = mean(arr7);
      const s36 = sampleSD(arr3.concat(arr6));
      const s47 = sampleSD(arr4.concat(arr7));
      const df1 = m6 !== null && m3 !== null ? (m6 - m3) * sign : null;
      const df2 = m7 !== null && m4 !== null ? (m7 - m4) * sign : null;
      const q1 = df1 !== null && s36 && s36 > 0 ? df1 / s36 : null;
      const q2 = df2 !== null && s47 && s47 > 0 ? df2 / s47 : null;
      let d = null;
      if (q1 !== null && q2 !== null) {
        d = (q1 + q2) / 2;
      } else if (q1 !== null) {
        d = q1;
      } else if (q2 !== null) {
        d = q2;
      }
      return {
        meanB3: m3,
        meanB4: m4,
        meanB6: m6,
        meanB7: m7,
        sdB3B6: s36,
        sdB4B7: s47,
        diff1: df1,
        diff2: df2,
        d1: q1,
        d2: q2,
        dScore: d
      };
    }

    const fullD = computeDParts(b3, b4, b6, b7);
    const meanB3 = fullD.meanB3;
    const meanB4 = fullD.meanB4;
    const meanB6 = fullD.meanB6;
    const meanB7 = fullD.meanB7;
    const sdB3B6 = fullD.sdB3B6;
    const sdB4B7 = fullD.sdB4B7;
    const diff1 = fullD.diff1;
    const diff2 = fullD.diff2;
    const d1 = fullD.d1;
    const d2 = fullD.d2;
    const dScore = fullD.dScore;

    // Odd/Even split-half D-scores for internal consistency (Spearman-Brown reliability)
    function validLatenciesByParity(blockTrials, wantOdd) {
      const result = [];
      for (let i = 0; i < blockTrials.length; i++) {
        const trial = blockTrials[i];
        const rt = trial.latencyMs;
        if (typeof rt !== 'number' || Number.isNaN(rt) || rt > MAX_VALID_RT_MS) continue;
        const idx = typeof trial.trialInBlock === 'number' ? trial.trialInBlock : i + 1;
        const isOdd = idx % 2 === 1;
        if (isOdd === wantOdd) {
          result.push(rt);
        }
      }
      return result;
    }

    const oddD = computeDParts(
      validLatenciesByParity(byBlock[3], true),
      validLatenciesByParity(byBlock[4], true),
      validLatenciesByParity(byBlock[6], true),
      validLatenciesByParity(byBlock[7], true)
    );
    const evenD = computeDParts(
      validLatenciesByParity(byBlock[3], false),
      validLatenciesByParity(byBlock[4], false),
      validLatenciesByParity(byBlock[6], false),
      validLatenciesByParity(byBlock[7], false)
    );

    // Congruent (Me + Hopeless) vs Incongruent (Me + Hopeful) combined mean RTs
    const congruentLatencies = initialPairing === 'me_hopeful_first' ? b6.concat(b7) : b3.concat(b4);
    const incongruentLatencies = initialPairing === 'me_hopeful_first' ? b3.concat(b4) : b6.concat(b7);

    const meanCongruentRt = mean(congruentLatencies);
    const meanIncongruentRt = mean(incongruentLatencies);

    // Error rates (combined blocks and all 7 blocks)
    let errorsCombined = 0;
    for (let i = 0; i < combinedRaw.length; i++) {
      if (combinedRaw[i].hadError) errorsCombined++;
    }
    let errorsAll = 0;
    for (let i = 0; i < allTrials.length; i++) {
      if (allTrials[i].hadError) errorsAll++;
    }

    const errorRateCombinedPct =
      combinedRaw.length > 0 ? (errorsCombined / combinedRaw.length) * 100 : 0;
    const errorRateAllPct = allTrials.length > 0 ? (errorsAll / allTrials.length) * 100 : 0;

    // Block-by-block breakdown (Blocks 1-7) & single-block error ceiling check
    const blockSummaries = [];
    let maxCombinedBlockErrorPct = 0;
    const highErrorBlockNumbers = [];

    for (let b = 1; b <= 7; b++) {
      const list = byBlock[b];
      const valid = validLatencies(list);
      let bErrors = 0;
      for (let i = 0; i < list.length; i++) {
        if (list[i].hadError) bErrors++;
      }
      const bErrorRatePct = list.length > 0 ? (bErrors / list.length) * 100 : 0;

      if (b === 3 || b === 4 || b === 6 || b === 7) {
        if (bErrorRatePct > maxCombinedBlockErrorPct) {
          maxCombinedBlockErrorPct = bErrorRatePct;
        }
        if (bErrorRatePct > MAX_SINGLE_BLOCK_ERROR_PCT) {
          highErrorBlockNumbers.push(b);
        }
      }

      blockSummaries.push({
        blockNumber: b,
        blockType: list.length > 0 ? list[0].blockType : '',
        pairing: list.length > 0 ? list[0].blockPairing : '',
        totalTrials: list.length,
        validTrials: valid.length,
        excludedTrials: list.length - valid.length,
        meanRtMs: roundTo(mean(valid), 1),
        errorCount: bErrors,
        errorRatePct: roundTo(bErrorRatePct, 1)
      });
    }

    // Fixed literature-backed IAT error-rate flags:
    // - >30% combined-block error rate (Nock et al., 2010; Nosek et al., 2007)
    // - >40% error rate in any single combined block (3, 4, 6, or 7)
    const highErrorRateFlag = errorRateCombinedPct > MAX_COMBINED_ERROR_PCT;
    const highBlockErrorFlag = maxCombinedBlockErrorPct > MAX_SINGLE_BLOCK_ERROR_PCT;

    const iatQualityFlags = [];
    if (fastResponseFlag) iatQualityFlags.push('IAT_FAST_LT300MS');
    if (highErrorRateFlag) iatQualityFlags.push('IAT_ERR_GT30PCT');
    if (highBlockErrorFlag) iatQualityFlags.push('IAT_BLOCK_ERR_GT40PCT');

    return {
      dScore: roundTo(dScore, 4),
      d1: roundTo(d1, 4),
      d2: roundTo(d2, 4),
      dScoreOdd: roundTo(oddD.dScore, 4),
      dScoreEven: roundTo(evenD.dScore, 4),
      diff1Ms: roundTo(diff1, 2),
      diff2Ms: roundTo(diff2, 2),
      meanB3Ms: roundTo(meanB3, 2),
      meanB4Ms: roundTo(meanB4, 2),
      meanB6Ms: roundTo(meanB6, 2),
      meanB7Ms: roundTo(meanB7, 2),
      sdB3B6Ms: roundTo(sdB3B6, 2),
      sdB4B7Ms: roundTo(sdB4B7, 2),
      meanCongruentRtMs: roundTo(meanCongruentRt, 2),
      meanIncongruentRtMs: roundTo(meanIncongruentRt, 2),
      errorRateCombinedPct: roundTo(errorRateCombinedPct, 2),
      errorRateAllPct: roundTo(errorRateAllPct, 2),
      maxCombinedBlockErrorPct: roundTo(maxCombinedBlockErrorPct, 2),
      highErrorBlockNumbers: highErrorBlockNumbers,
      highErrorRateFlag: highErrorRateFlag,
      highBlockErrorFlag: highBlockErrorFlag,
      pctFastLt300Ms: roundTo(pctFastLt300Combined, 2),
      fastResponseFlag: fastResponseFlag,
      iatQualityFlags: iatQualityFlags,
      iatQualityPass: iatQualityFlags.length === 0,
      excludedGt10000Combined: excludedGt10000Combined,
      excludedGt10000All: excludedGt10000All,
      totalTrialsRecorded: allTrials.length,
      interpretation: interpretDScore(dScore),
      blockSummaries: blockSummaries
    };
  }

  /**
   * Standard qualitative convention for IAT D-score magnitude (educational display only).
   */
  function interpretDScore(dScore) {
    if (dScore === null || dScore === undefined || Number.isNaN(dScore)) {
      return 'Unable to compute (insufficient valid trials)';
    }
    const absD = Math.abs(dScore);
    if (absD < 0.15) {
      return 'Little to no automatic association difference';
    }
    let strength = 'Slight';
    if (absD >= 0.65) {
      strength = 'Strong';
    } else if (absD >= 0.35) {
      strength = 'Moderate';
    }
    const direction =
      dScore > 0 ? 'Me + Hopeless / Depressed' : 'Me + Hopeful / Content';
    return strength + ' implicit association toward ' + direction;
  }

  /**
   * Scores the 9-item PHQ-9 questionnaire (Kroenke, Spitzer, & Williams, 2001)
   * and evaluates objective survey quality indicators (completion time & non-zero straightlining).
   *
   * @param {Array<number>} responses - Array of 9 integers (0-3)
   * @param {number|null} [durationSec] - Elapsed time on the PHQ-9 screen in seconds
   * @returns {Object} Total score, severity tier, item scores, and quality flags
   */
  function scorePHQ9(responses, durationSec) {
    if (!Array.isArray(responses) || responses.length !== 9) {
      throw new Error('PHQ-9 requires exactly 9 item responses.');
    }
    let total = 0;
    const items = [];
    for (let i = 0; i < 9; i++) {
      const val = Number(responses[i]);
      if (!Number.isInteger(val) || val < 0 || val > 3) {
        throw new Error('Invalid PHQ-9 response at item ' + (i + 1) + ': ' + responses[i]);
      }
      total += val;
      items.push(val);
    }

    let severity = 'Minimal';
    if (total >= 20) {
      severity = 'Severe';
    } else if (total >= 15) {
      severity = 'Moderately Severe';
    } else if (total >= 10) {
      severity = 'Moderate';
    } else if (total >= 5) {
      severity = 'Mild';
    }

    const validDuration =
      typeof durationSec === 'number' && !Number.isNaN(durationSec) && durationSec >= 0
        ? roundTo(durationSec, 1)
        : null;
    const speedingFlag =
      validDuration !== null && validDuration < PHQ9_MIN_COMPLETION_SEC;

    // Non-zero straightlining: every item identical and > 0 (all 0s is a normal healthy baseline)
    const allSame = items.every(function (v) {
      return v === items[0];
    });
    const straightlineNonZeroFlag = allSame && items[0] > 0;

    return {
      total: total,
      severity: severity,
      items: items,
      item9Endorsed: items[8] > 0,
      durationSec: validDuration,
      speedingFlag: speedingFlag,
      straightlineNonZeroFlag: straightlineNonZeroFlag
    };
  }

  /**
   * Combines pre-set IAT and PHQ-9 data-quality criteria into a single
   * objective decision so facilitators do not have to judge error cutoffs subjectively.
   *
   * Statuses:
   *  - 'Pass'    : All IAT and PHQ-9 quality checks passed.
   *  - 'Review'  : IAT passed, but PHQ-9 speeding (<10s) or non-zero straightlining occurred.
   *  - 'Flagged' : One or more IAT exclusion thresholds triggered (>10% <300ms, >30% combined
   *                errors, or >40% errors in any single combined block).
   */
  function evaluateOverallQuality(iatResult, phq9Result) {
    const flags = [];
    const descriptions = [];

    if (iatResult) {
      if (iatResult.fastResponseFlag) {
        flags.push('IAT_FAST_LT300MS');
        descriptions.push(
          'IAT fast responses: ' +
            iatResult.pctFastLt300Ms +
            '% < 300 ms (cutoff > ' +
            FAST_RT_PCT_FLAG +
            '%)'
        );
      }
      if (iatResult.highErrorRateFlag) {
        flags.push('IAT_ERR_GT30PCT');
        descriptions.push(
          'IAT combined error rate: ' +
            iatResult.errorRateCombinedPct +
            '% (cutoff > ' +
            MAX_COMBINED_ERROR_PCT +
            '%)'
        );
      }
      if (iatResult.highBlockErrorFlag) {
        flags.push('IAT_BLOCK_ERR_GT40PCT');
        const blockList =
          iatResult.highErrorBlockNumbers && iatResult.highErrorBlockNumbers.length > 0
            ? ' [Block ' + iatResult.highErrorBlockNumbers.join(', ') + ']'
            : '';
        descriptions.push(
          'IAT single combined block error rate: ' +
            iatResult.maxCombinedBlockErrorPct +
            '%' +
            blockList +
            ' (cutoff > ' +
            MAX_SINGLE_BLOCK_ERROR_PCT +
            '%)'
        );
      }
    }

    if (phq9Result) {
      if (phq9Result.speedingFlag) {
        flags.push('PHQ9_FAST_LT10S');
        descriptions.push(
          'PHQ-9 completed rapidly: ' +
            phq9Result.durationSec +
            's (cutoff < ' +
            PHQ9_MIN_COMPLETION_SEC +
            's)'
        );
      }
      if (phq9Result.straightlineNonZeroFlag) {
        flags.push('PHQ9_STRAIGHTLINE_NONZERO');
        descriptions.push(
          'PHQ-9 identical non-zero responses across all 9 items (all ' +
            phq9Result.items[0] +
            's)'
        );
      }
    }

    const iatFailed =
      iatResult &&
      (iatResult.fastResponseFlag ||
        iatResult.highErrorRateFlag ||
        iatResult.highBlockErrorFlag);
    const phq9NeedsReview =
      phq9Result && (phq9Result.speedingFlag || phq9Result.straightlineNonZeroFlag);

    let status = 'Pass';
    if (iatFailed) {
      status = 'Flagged';
    } else if (phq9NeedsReview) {
      status = 'Review';
    }

    return {
      status: status,
      flags: flags,
      flagsJoined: flags.length > 0 ? flags.join('; ') : 'None',
      descriptions: descriptions
    };
  }

  /**
   * Computes Pearson product-moment correlation coefficient r between two numeric arrays.
   */
  function pearsonR(xs, ys) {
    if (!Array.isArray(xs) || !Array.isArray(ys) || xs.length !== ys.length || xs.length < 3) {
      return null;
    }
    const n = xs.length;
    const mx = mean(xs);
    const my = mean(ys);
    let num = 0;
    let denX = 0;
    let denY = 0;
    for (let i = 0; i < n; i++) {
      const dx = xs[i] - mx;
      const dy = ys[i] - my;
      num += dx * dy;
      denX += dx * dx;
      denY += dy * dy;
    }
    const denom = Math.sqrt(denX * denY);
    if (!denom || denom === 0) return null;
    return num / denom;
  }

  /**
   * Computes live facilitator sample-balance counts and preliminary correlations
   * across saved real (non-demo) participant sessions.
   */
  function computeStudyAnalytics(sessions) {
    const all = Array.isArray(sessions) ? sessions : [];
    const realSessions = all.filter(function (s) {
      return !s.demo_mode;
    });
    const demoCount = all.length - realSessions.length;

    const byGrade = { '9th': 0, '10th': 0, '11th': 0, '12th': 0, Other: 0, Unspecified: 0 };
    const byGroup = { Standard: 0, Control: 0, Experimental: 0 };
    const byCell = {
      IAT_first__me_hopeless_first: 0,
      IAT_first__me_hopeful_first: 0,
      PHQ9_first__me_hopeless_first: 0,
      PHQ9_first__me_hopeful_first: 0
    };
    const byQuality = { Pass: 0, Review: 0, Flagged: 0 };

    const cleanD = [];
    const cleanPhq = [];
    const expD = [];
    const expRating = [];
    const oddList = [];
    const evenList = [];

    for (let i = 0; i < realSessions.length; i++) {
      const s = realSessions[i];

      const status =
        s.quality_status ||
        (s.fast_response_flag || s.high_error_rate_flag || s.high_block_error_flag
          ? 'Flagged'
          : 'Pass');
      if (byQuality[status] !== undefined) byQuality[status] += 1;

      const g = s.grade ? String(s.grade) : 'Unspecified';
      if (byGrade[g] !== undefined) {
        byGrade[g] += 1;
      } else {
        byGrade.Other += 1;
      }

      const grp = s.group_condition || 'Standard';
      if (byGroup[grp] !== undefined) byGroup[grp] += 1;

      const cellKey = s.task_order + '__' + s.iat_initial_pairing;
      if (byCell[cellKey] !== undefined) byCell[cellKey] += 1;

      // Preliminary correlations use clean (Pass) non-demo sessions
      if (status === 'Pass') {
        const dVal = Number(s.iat_d_score);
        const phqVal = Number(s.phq9_total);
        if (s.iat_d_score !== '' && !Number.isNaN(dVal) && s.phq9_total !== '' && !Number.isNaN(phqVal)) {
          cleanD.push(dVal);
          cleanPhq.push(phqVal);
        }
        const expVal = Number(s.explicit_hopelessness_1to7);
        if (
          s.iat_d_score !== '' &&
          !Number.isNaN(dVal) &&
          s.explicit_hopelessness_1to7 !== '' &&
          s.explicit_hopelessness_1to7 !== undefined &&
          !Number.isNaN(expVal)
        ) {
          expD.push(dVal);
          expRating.push(expVal);
        }
        const dOdd = Number(s.iat_d_odd);
        const dEven = Number(s.iat_d_even);
        if (
          s.iat_d_odd !== '' &&
          s.iat_d_odd !== undefined &&
          !Number.isNaN(dOdd) &&
          s.iat_d_even !== '' &&
          s.iat_d_even !== undefined &&
          !Number.isNaN(dEven)
        ) {
          oddList.push(dOdd);
          evenList.push(dEven);
        }
      }
    }

    const rIatPhq9 = pearsonR(cleanD, cleanPhq);
    const rIatExplicit = pearsonR(expD, expRating);
    const rOddEven = pearsonR(oddList, evenList);
    const splitHalfSpearmanBrown =
      rOddEven !== null && 1 + rOddEven !== 0 ? (2 * rOddEven) / (1 + rOddEven) : null;

    return {
      totalAll: all.length,
      totalReal: realSessions.length,
      demoCount: demoCount,
      byQuality: byQuality,
      byGrade: byGrade,
      byGroup: byGroup,
      byCell: byCell,
      cleanN: cleanD.length,
      rIatPhq9: roundTo(rIatPhq9, 3),
      rIatExplicit: roundTo(rIatExplicit, 3),
      explicitN: expD.length,
      splitHalfRawR: roundTo(rOddEven, 3),
      splitHalfSpearmanBrown: roundTo(splitHalfSpearmanBrown, 3),
      splitHalfN: oddList.length
    };
  }

  const exported = {
    scoreIAT: scoreIAT,
    interpretDScore: interpretDScore,
    scorePHQ9: scorePHQ9,
    evaluateOverallQuality: evaluateOverallQuality,
    pearsonR: pearsonR,
    computeStudyAnalytics: computeStudyAnalytics,
    mean: mean,
    sampleSD: sampleSD
  };

  NeuroStudy.Scoring = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
