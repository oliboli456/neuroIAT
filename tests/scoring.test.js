'use strict';

const assert = require('assert');
const Config = require('../js/config.js');
const Scoring = require('../js/scoring.js');
const Storage = require('../js/storage.js');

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

runTest('Stimuli match balanced 8 words per category (no External or attribute header repeats)', () => {
  assert.deepStrictEqual(Config.CATEGORIES.ME.words, [
    'I', 'Me', 'My', 'Mine', 'Myself', 'Self', 'Own', 'Personal'
  ]);
  assert.deepStrictEqual(Config.CATEGORIES.NOT_ME.words, [
    'They', 'Them', 'Their', 'Theirs', 'Themselves', 'Others', 'People', 'Someone'
  ]);
  assert.deepStrictEqual(Config.CATEGORIES.HOPELESS.words, [
    'Helpless', 'Worthless', 'Sad', 'Empty', 'Trapped', 'Defeated', 'Miserable', 'Discouraged'
  ]);
  assert.deepStrictEqual(Config.CATEGORIES.HOPEFUL.words, [
    'Capable', 'Valuable', 'Happy', 'Fulfilled', 'Free', 'Confident', 'Optimistic', 'Cheerful'
  ]);
  assert.strictEqual(Config.EXPLICIT_RATING_OPTIONS.length, 7);
});

runTest('7-block structure trial counts in standard vs demo mode', () => {
  const stdBlocks = Config.buildIATBlocks('me_hopeless_first', false);
  assert.strictEqual(stdBlocks.length, 7);
  assert.deepStrictEqual(
    stdBlocks.map((b) => b.trialCount),
    [20, 20, 20, 40, 40, 20, 40]
  );

  const demoBlocks = Config.buildIATBlocks('me_hopeless_first', true);
  assert.deepStrictEqual(
    demoBlocks.map((b) => b.trialCount),
    [4, 4, 4, 4, 4, 4, 4]
  );
});

runTest('Counterbalancing swaps target placement across blocks properly', () => {
  const condA = Config.buildIATBlocks('me_hopeless_first', false);
  assert.deepStrictEqual(condA[0].leftCategories, ['ME']);
  assert.deepStrictEqual(condA[2].leftCategories, ['ME', 'HOPELESS']);
  assert.deepStrictEqual(condA[4].leftCategories, ['NOT_ME']);
  assert.deepStrictEqual(condA[5].leftCategories, ['NOT_ME', 'HOPELESS']);

  const condB = Config.buildIATBlocks('me_hopeful_first', false);
  assert.deepStrictEqual(condB[0].leftCategories, ['NOT_ME']);
  assert.deepStrictEqual(condB[2].leftCategories, ['NOT_ME', 'HOPELESS']);
  assert.deepStrictEqual(condB[2].rightCategories, ['ME', 'HOPEFUL']);
  assert.deepStrictEqual(condB[4].leftCategories, ['ME']);
  assert.deepStrictEqual(condB[5].leftCategories, ['ME', 'HOPELESS']);
});

runTest('Combined blocks strictly alternate target and attribute trials', () => {
  const blocks = Config.buildIATBlocks('me_hopeless_first', false);
  [2, 3, 5, 6].forEach((idx) => {
    const seq = Config.generateBlockTrials(blocks[idx]);
    assert.strictEqual(seq.length, blocks[idx].trialCount);
    for (let i = 1; i < seq.length; i++) {
      assert.notStrictEqual(
        seq[i].domain,
        seq[i - 1].domain,
        `Block ${idx + 1} failed strict alternation at index ${i}`
      );
    }
  });
});

runTest('Greenwald et al. (2003) D-score exact math and counterbalancing sign orientation', () => {
  // Synthetic latencies where Me+Hopeless = [500, 600, 700, 800] (mean 650)
  // and Me+Hopeful = [900, 1000, 1100, 1200] (mean 1050)
  // Diff = 1050 - 650 = +400 ms (faster on Me+Hopeless => positive D-score!)
  // Inclusive pool = [500, 600, 700, 800, 900, 1000, 1100, 1200]
  // Mean(pool) = 850; sumSq = 2*(350^2 + 250^2 + 150^2 + 50^2) = 2*(122500+62500+22500+2500) = 420000
  // Sample SD = sqrt(420000 / 7) = sqrt(60000) = 244.94897427831782
  // D1 = D2 = 400 / 244.94897427831782 = 1.632993161855452
  const expectedSD = Math.sqrt(60000);
  const expectedD = 400 / expectedSD;

  function makeTrials(b3, b4, b6, b7) {
    const out = [];
    const map = { 3: b3, 4: b4, 6: b6, 7: b7 };
    [3, 4, 6, 7].forEach((b) => {
      map[b].forEach((rt) => {
        out.push({
          blockNumber: b,
          blockType: 'test',
          blockPairing: 'test',
          latencyMs: rt,
          hadError: false
        });
      });
    });
    return out;
  }

  const fastMeHopeless = [500, 600, 700, 800];
  const slowMeHopeful = [900, 1000, 1100, 1200];

  // Condition A: Blocks 3,4 = Me+Hopeless; Blocks 6,7 = Me+Hopeful
  const resA = Scoring.scoreIAT(
    makeTrials(fastMeHopeless, fastMeHopeless, slowMeHopeful, slowMeHopeful),
    'me_hopeless_first'
  );
  assert.ok(Math.abs(resA.dScore - expectedD) < 0.001, `Expected ${expectedD}, got ${resA.dScore}`);
  assert.strictEqual(resA.meanCongruentRtMs, 650);
  assert.strictEqual(resA.meanIncongruentRtMs, 1050);

  // Condition B: Blocks 3,4 = Me+Hopeful; Blocks 6,7 = Me+Hopeless
  // Should produce the EXACT SAME positive D-score!
  const resB = Scoring.scoreIAT(
    makeTrials(slowMeHopeful, slowMeHopeful, fastMeHopeless, fastMeHopeless),
    'me_hopeful_first'
  );
  assert.ok(Math.abs(resB.dScore - expectedD) < 0.001, `Expected ${expectedD}, got ${resB.dScore}`);
  assert.strictEqual(resB.meanCongruentRtMs, 650);
  assert.strictEqual(resB.meanIncongruentRtMs, 1050);

  // Opposite association (faster on Me+Hopeful than Me+Hopeless) => negative D-score
  const resNeg = Scoring.scoreIAT(
    makeTrials(slowMeHopeful, slowMeHopeful, fastMeHopeless, fastMeHopeless),
    'me_hopeless_first'
  );
  assert.ok(Math.abs(resNeg.dScore + expectedD) < 0.001);
});

runTest('Excludes >10,000 ms trials and flags >10% <300 ms participants', () => {
  const trials = [];
  // Create 10 valid trials per combined block (40 total) + 1 outlier > 10000ms
  // Put 5 trials < 300ms (5/40 = 12.5% > 10% => flagged!)
  [3, 4, 6, 7].forEach((b) => {
    for (let i = 0; i < 10; i++) {
      const isFast = b === 3 && i < 5;
      trials.push({
        blockNumber: b,
        blockType: 'test',
        blockPairing: 'test',
        latencyMs: isFast ? 250 : 700,
        hadError: i === 0
      });
    }
  });
  // Add boundary 10000 (kept) and 10000.5 (excluded)
  trials.push({ blockNumber: 4, blockType: 'test', blockPairing: 'test', latencyMs: 10000, hadError: false });
  trials.push({ blockNumber: 4, blockType: 'test', blockPairing: 'test', latencyMs: 10000.5, hadError: false });

  const res = Scoring.scoreIAT(trials, 'me_hopeless_first');
  assert.strictEqual(res.excludedGt10000Combined, 1);
  // 5 fast out of 41 valid combined trials = 12.20% > 10%
  assert.strictEqual(res.fastResponseFlag, true);
  assert.ok(res.pctFastLt300Ms > 12 && res.pctFastLt300Ms < 12.5);
});

runTest('PHQ-9 scoring and severity tiers', () => {
  assert.strictEqual(Scoring.scorePHQ9([0, 0, 0, 0, 0, 0, 0, 0, 0]).severity, 'Minimal');
  assert.strictEqual(Scoring.scorePHQ9([1, 1, 1, 1, 0, 0, 0, 0, 0]).severity, 'Minimal'); // 4
  assert.strictEqual(Scoring.scorePHQ9([1, 1, 1, 1, 1, 0, 0, 0, 0]).severity, 'Mild');    // 5
  assert.strictEqual(Scoring.scorePHQ9([1, 1, 1, 1, 1, 1, 1, 1, 1]).severity, 'Mild');    // 9
  assert.strictEqual(Scoring.scorePHQ9([2, 1, 1, 1, 1, 1, 1, 1, 1]).severity, 'Moderate'); // 10
  assert.strictEqual(Scoring.scorePHQ9([2, 2, 2, 2, 2, 2, 1, 1, 0]).severity, 'Moderate'); // 14
  assert.strictEqual(Scoring.scorePHQ9([2, 2, 2, 2, 2, 2, 2, 1, 0]).severity, 'Moderately Severe'); // 15
  assert.strictEqual(Scoring.scorePHQ9([3, 3, 2, 2, 2, 2, 2, 2, 1]).severity, 'Moderately Severe'); // 19
  assert.strictEqual(Scoring.scorePHQ9([3, 3, 3, 2, 2, 2, 2, 2, 1]).severity, 'Severe'); // 20
  assert.strictEqual(Scoring.scorePHQ9([3, 3, 3, 3, 3, 3, 3, 3, 3]).total, 27);
  assert.strictEqual(Scoring.scorePHQ9([0, 0, 0, 0, 0, 0, 0, 0, 1]).item9Endorsed, true);
  assert.strictEqual(Scoring.scorePHQ9([1, 1, 1, 1, 1, 1, 1, 1, 0]).item9Endorsed, false);
});

runTest('Fixed IAT error-rate cutoffs (>30% combined, >40% single combined block) and PHQ-9 quality checks', () => {
  // Helper to build 10 trials per combined block (40 combined trials total)
  function buildWithErrors(errCountsByBlock) {
    const out = [];
    [3, 4, 6, 7].forEach((b) => {
      const errN = errCountsByBlock[b] || 0;
      for (let i = 0; i < 10; i++) {
        out.push({
          blockNumber: b,
          blockType: 'test',
          blockPairing: 'test',
          latencyMs: 650 + i * 10,
          hadError: i < errN
        });
      }
    });
    return out;
  }

  // Case 1: Normal 10% errors across blocks => Pass
  const normalIat = Scoring.scoreIAT(buildWithErrors({ 3: 1, 4: 1, 6: 1, 7: 1 }), 'me_hopeless_first');
  const normalPhq = Scoring.scorePHQ9([0, 0, 0, 0, 0, 0, 0, 0, 0], 35.2);
  assert.strictEqual(normalIat.highErrorRateFlag, false);
  assert.strictEqual(normalIat.highBlockErrorFlag, false);
  assert.strictEqual(normalPhq.speedingFlag, false);
  assert.strictEqual(normalPhq.straightlineNonZeroFlag, false); // all 0s is normal baseline!
  assert.strictEqual(Scoring.evaluateOverallQuality(normalIat, normalPhq).status, 'Pass');

  // Case 2: Combined error rate 32.5% (13/40 > 30%) with no single block > 40% => Flagged
  const highCombIat = Scoring.scoreIAT(buildWithErrors({ 3: 4, 4: 3, 6: 3, 7: 3 }), 'me_hopeless_first');
  assert.strictEqual(highCombIat.highErrorRateFlag, true);
  assert.strictEqual(highCombIat.highBlockErrorFlag, false);
  const qComb = Scoring.evaluateOverallQuality(highCombIat, normalPhq);
  assert.strictEqual(qComb.status, 'Flagged');
  assert.ok(qComb.flags.includes('IAT_ERR_GT30PCT'));

  // Case 3: Combined error rate 12.5% (5/40 <= 30%), but Block 7 has 50% (> 40%) => Flagged
  const highBlockIat = Scoring.scoreIAT(buildWithErrors({ 3: 0, 4: 0, 6: 0, 7: 5 }), 'me_hopeless_first');
  assert.strictEqual(highBlockIat.highErrorRateFlag, false);
  assert.strictEqual(highBlockIat.highBlockErrorFlag, true);
  assert.deepStrictEqual(highBlockIat.highErrorBlockNumbers, [7]);
  const qBlock = Scoring.evaluateOverallQuality(highBlockIat, normalPhq);
  assert.strictEqual(qBlock.status, 'Flagged');
  assert.ok(qBlock.flags.includes('IAT_BLOCK_ERR_GT40PCT'));

  // Case 4: IAT passes, PHQ-9 completed in 6.5s (< 10s) and all 3s => Review
  const fastStraightPhq = Scoring.scorePHQ9([3, 3, 3, 3, 3, 3, 3, 3, 3], 6.5);
  assert.strictEqual(fastStraightPhq.speedingFlag, true);
  assert.strictEqual(fastStraightPhq.straightlineNonZeroFlag, true);
  const qRev = Scoring.evaluateOverallQuality(normalIat, fastStraightPhq);
  assert.strictEqual(qRev.status, 'Review');
  assert.ok(qRev.flags.includes('PHQ9_FAST_LT10S'));
  assert.ok(qRev.flags.includes('PHQ9_STRAIGHTLINE_NONZERO'));
});

runTest('CSV generation & RFC-4180 escaping', () => {
  assert.strictEqual(Storage.escapeCsvCell('P01'), 'P01');
  assert.strictEqual(Storage.escapeCsvCell('a,b'), '"a,b"');
  assert.strictEqual(Storage.escapeCsvCell('say "hi"'), '"say ""hi"""');
  assert.strictEqual(Storage.sanitizeFilenameSegment('P 01/test'), 'P_01_test');

  const csv = Storage.buildSummaryCsv([
    { participant_id: 'P01', iat_d_score: 0.412, phq9_total: 8, phq9_severity: 'Mild' }
  ]);
  const lines = csv.trim().split('\r\n');
  assert.strictEqual(lines.length, 2);
  assert.ok(lines[0].startsWith('participant_id,timestamp_iso,demo_mode,'));
  assert.ok(lines[0].includes('iat_d_odd,iat_d_even'));
  assert.ok(lines[0].includes('explicit_hopelessness_1to7'));
  assert.ok(lines[1].startsWith('P01,'));
});

runTest('Balanced 2x2 counterbalancing distributes participants evenly across all 4 cells', () => {
  const simulatedSessions = [
    // Add 5 demo runs that must be ignored when balancing real runs
    { demo_mode: true, task_order: 'IAT_first', iat_initial_pairing: 'me_hopeless_first' },
    { demo_mode: true, task_order: 'IAT_first', iat_initial_pairing: 'me_hopeless_first' }
  ];

  // Assign 8 real participants sequentially
  for (let i = 0; i < 8; i++) {
    const pick = Storage.pickBalancedCondition(simulatedSessions, 'auto', 'auto', false);
    simulatedSessions.push({
      demo_mode: false,
      task_order: pick.taskOrder,
      iat_initial_pairing: pick.iatInitialPairing
    });
  }

  const realOnly = simulatedSessions.filter((s) => !s.demo_mode);
  const cellCounts = {};
  realOnly.forEach((s) => {
    const key = s.task_order + '__' + s.iat_initial_pairing;
    cellCounts[key] = (cellCounts[key] || 0) + 1;
  });

  // Every single one of the 4 cells must have EXACTLY 2 participants out of 8!
  assert.strictEqual(Object.keys(cellCounts).length, 4);
  Object.values(cellCounts).forEach((count) => assert.strictEqual(count, 2));

  // Manual override respected
  const forced = Storage.pickBalancedCondition(simulatedSessions, 'PHQ9_first', 'me_hopeful_first', false);
  assert.strictEqual(forced.taskOrder, 'PHQ9_first');
  assert.strictEqual(forced.iatInitialPairing, 'me_hopeful_first');
});

runTest('Odd/Even split-half D-scores, Pearson r, Spearman-Brown reliability, and study analytics', () => {
  const trials = [];
  // 8 trials per combined block: fast on Me+Hopeless (B3/B4), slow on Me+Hopeful (B6/B7)
  [3, 4, 6, 7].forEach((b) => {
    const base = b === 3 || b === 4 ? 520 : 880;
    for (let i = 1; i <= 8; i++) {
      trials.push({
        blockNumber: b,
        blockType: 'test',
        blockPairing: 'test',
        trialInBlock: i,
        latencyMs: base + i * 15,
        hadError: false
      });
    }
  });
  const res = Scoring.scoreIAT(trials, 'me_hopeless_first');
  assert.ok(res.dScoreOdd > 0 && res.dScoreEven > 0, 'Both odd and even D-scores should be positive');
  assert.ok(Math.abs(res.dScoreOdd - res.dScoreEven) < 0.1);

  // Study analytics across 4 synthetic real clean sessions + 1 demo session
  const sessions = [
    {
      participant_id: 'P01', demo_mode: false, grade: '9th', group_condition: 'Standard',
      task_order: 'IAT_first', iat_initial_pairing: 'me_hopeless_first', quality_status: 'Pass',
      iat_d_score: -0.4, iat_d_odd: -0.35, iat_d_even: -0.45, phq9_total: 2, explicit_hopelessness_1to7: 2
    },
    {
      participant_id: 'P02', demo_mode: false, grade: '10th', group_condition: 'Control',
      task_order: 'IAT_first', iat_initial_pairing: 'me_hopeful_first', quality_status: 'Pass',
      iat_d_score: 0.1, iat_d_odd: 0.08, iat_d_even: 0.12, phq9_total: 7, explicit_hopelessness_1to7: 4
    },
    {
      participant_id: 'P03', demo_mode: false, grade: '11th', group_condition: 'Experimental',
      task_order: 'PHQ9_first', iat_initial_pairing: 'me_hopeless_first', quality_status: 'Pass',
      iat_d_score: 0.5, iat_d_odd: 0.48, iat_d_even: 0.52, phq9_total: 14, explicit_hopelessness_1to7: 5
    },
    {
      participant_id: 'P04', demo_mode: false, grade: '12th', group_condition: 'Experimental',
      task_order: 'PHQ9_first', iat_initial_pairing: 'me_hopeful_first', quality_status: 'Pass',
      iat_d_score: 0.9, iat_d_odd: 0.85, iat_d_even: 0.95, phq9_total: 21, explicit_hopelessness_1to7: 7
    },
    {
      participant_id: 'DEMO', demo_mode: true, grade: '12th', group_condition: 'Standard',
      task_order: 'IAT_first', iat_initial_pairing: 'me_hopeless_first', quality_status: 'Pass',
      iat_d_score: -1.5, iat_d_odd: -1.5, iat_d_even: -1.5, phq9_total: 27, explicit_hopelessness_1to7: 7
    }
  ];

  const stats = Scoring.computeStudyAnalytics(sessions);
  assert.strictEqual(stats.totalReal, 4);
  assert.strictEqual(stats.demoCount, 1);
  assert.strictEqual(stats.byGrade['9th'], 1);
  assert.strictEqual(stats.byGrade['12th'], 1); // Demo row ignored!
  assert.ok(stats.rIatPhq9 > 0.98, `Expected strong positive r, got ${stats.rIatPhq9}`);
  assert.ok(stats.rIatExplicit > 0.95, `Expected strong positive explicit r, got ${stats.rIatExplicit}`);
  assert.ok(stats.splitHalfSpearmanBrown > 0.98, `Expected strong reliability, got ${stats.splitHalfSpearmanBrown}`);
});
