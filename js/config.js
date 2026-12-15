(function (root) {
  'use strict';

  const NeuroStudy = (root.NeuroStudy = root.NeuroStudy || {});

  /**
   * Standard 8-word stimulus sets per category for the
   * Self vs. Others x Hopeless/Depressed vs. Hopeful/Content IAT.
   * Words are balanced for everyday familiarity and word length, avoiding
   * exact attribute header repeats ("Hopeless", "Hopeful", "Content").
   */
  const CATEGORIES = {
    ME: {
      id: 'ME',
      label: 'Me',
      sublabel: 'Self',
      domain: 'target',
      words: ['I', 'Me', 'My', 'Mine', 'Myself', 'Self', 'Own', 'Personal']
    },
    NOT_ME: {
      id: 'NOT_ME',
      label: 'Not Me',
      sublabel: 'Others',
      domain: 'target',
      words: ['They', 'Them', 'Their', 'Theirs', 'Themselves', 'Others', 'People', 'Someone']
    },
    HOPELESS: {
      id: 'HOPELESS',
      label: 'Hopeless / Depressed',
      shortLabel: 'Hopeless',
      domain: 'attribute',
      words: ['Helpless', 'Worthless', 'Sad', 'Empty', 'Trapped', 'Defeated', 'Miserable', 'Discouraged']
    },
    HOPEFUL: {
      id: 'HOPEFUL',
      label: 'Hopeful / Content',
      shortLabel: 'Hopeful',
      domain: 'attribute',
      words: ['Capable', 'Valuable', 'Happy', 'Fulfilled', 'Free', 'Confident', 'Optimistic', 'Cheerful']
    }
  };

  /**
   * 1-item explicit self-rating scale (1-7) oriented in the same direction as
   * PHQ-9 and IAT D-score (higher = more hopeless/helpless) so researchers can
   * compare implicit (IAT) vs. explicit self-rating vs. clinical symptoms (PHQ-9).
   */
  const EXPLICIT_RATING_OPTIONS = [
    { value: 1, shortLabel: 'Very Hopeful' },
    { value: 2, shortLabel: 'Mostly Hopeful' },
    { value: 3, shortLabel: 'Slightly Hopeful' },
    { value: 4, shortLabel: 'Neutral' },
    { value: 5, shortLabel: 'Slightly Hopeless' },
    { value: 6, shortLabel: 'Mostly Hopeless' },
    { value: 7, shortLabel: 'Very Hopeless' }
  ];

  /**
   * Standard 9-item Patient Health Questionnaire (PHQ-9).
   */
  const PHQ9_ITEMS = [
    {
      number: 1,
      shortLabel: 'Anhedonia (little interest/pleasure)',
      text: 'Little interest or pleasure in doing things'
    },
    {
      number: 2,
      shortLabel: 'Depressed mood (down/hopeless)',
      text: 'Feeling down, depressed, or hopeless'
    },
    {
      number: 3,
      shortLabel: 'Sleep disturbance',
      text: 'Trouble falling or staying asleep, or sleeping too much'
    },
    {
      number: 4,
      shortLabel: 'Fatigue / low energy',
      text: 'Feeling tired or having little energy'
    },
    {
      number: 5,
      shortLabel: 'Appetite changes',
      text: 'Poor appetite or overeating'
    },
    {
      number: 6,
      shortLabel: 'Negative self-appraisal',
      text: 'Feeling bad about yourself — or that you are a failure or have let yourself or your family down'
    },
    {
      number: 7,
      shortLabel: 'Concentration difficulties',
      text: 'Trouble concentrating on things, such as reading the newspaper or watching television'
    },
    {
      number: 8,
      shortLabel: 'Psychomotor changes',
      text: 'Moving or speaking so slowly that other people could have noticed? Or the opposite — being so fidgety or restless that you have been moving around a lot more than usual'
    },
    {
      number: 9,
      shortLabel: 'Thoughts of death / self-harm',
      text: 'Thoughts that you would be better off dead, or of hurting yourself in some way'
    }
  ];

  const PHQ9_OPTIONS = [
    { value: 0, label: 'Not at all' },
    { value: 1, label: 'Several days' },
    { value: 2, label: 'More than half the days' },
    { value: 3, label: 'Nearly every day' }
  ];

  const IAT_TIMING = {
    ITI_MS: 250,
    MAX_VALID_RT_MS: 10000,
    FAST_RT_THRESHOLD_MS: 300,
    FAST_RT_PCT_FLAG: 10,
    DEMO_TRIALS_PER_BLOCK: 4
  };

  /**
   * Literature-backed fixed data quality & exclusion thresholds:
   * - IAT fast-response cutoff: >10% of combined-block trials <300 ms
   *   (Greenwald, Nosek, & Banaji, 2003).
   * - IAT error-rate cutoffs: >30% combined-block error rate OR >40% in any
   *   single combined block (Nock et al., 2010; Nosek et al., 2007).
   *   (Typical IAT error rates average ~5-10%.)
   * - PHQ-9 speeding cutoff: <10 seconds total completion time (~1.1s/item).
   */
  const QUALITY_THRESHOLDS = {
    IAT_FAST_RT_MS: 300,
    IAT_MAX_FAST_PCT: 10,
    IAT_MAX_COMBINED_ERROR_PCT: 30,
    IAT_MAX_SINGLE_BLOCK_ERROR_PCT: 40,
    PHQ9_MIN_COMPLETION_SEC: 10
  };

  /**
   * Default password protecting Facilitator Options, Data Export, and Results.
   * Can be changed anytime inside the Facilitator Panel (stored in localStorage)
   * or updated right here.
   */
  const DEFAULT_FACILITATOR_PASSWORD = '1103';

  /**
   * Central Google Sheets Sync configuration (Google Apps Script Web App).
   * Paste your deployed Web App URL (ending in /exec) into ENDPOINT_URL so
   * every borrowed laptop automatically syncs results to one central Google Sheet.
   */
  const CLOUD_SYNC = {
    ENDPOINT_URL:
      'https://script.google.com/macros/s/AKfycbzN841VRUIq5kB_Bi-5o4XZH2IymBT9Sxj8G5O877pVmuikS5NpJBTOhxttxEICXy9-Qg/exec',
    INCLUDE_RAW_TRIALS: true,
    SKIP_DEMO_RUNS: true
  };

  /**
   * Builds the 7-block IAT specification for a given initial pairing condition.
   *
   * @param {'me_hopeless_first' | 'me_hopeful_first'} initialPairing
   * @param {boolean} demoMode - When true, every block uses 4 trials.
   * @returns {Array<Object>} Ordered list of 7 block definitions.
   */
  function buildIATBlocks(initialPairing, demoMode) {
    const isMeHopelessFirst = initialPairing === 'me_hopeless_first';
    const nPractice = demoMode ? IAT_TIMING.DEMO_TRIALS_PER_BLOCK : 12;
    const nSwitchPractice = demoMode ? IAT_TIMING.DEMO_TRIALS_PER_BLOCK : 28;
    const n20 = demoMode ? IAT_TIMING.DEMO_TRIALS_PER_BLOCK : 20;
    const n40 = demoMode ? IAT_TIMING.DEMO_TRIALS_PER_BLOCK : 40;

    // Initial target side placement
    const firstLeftTarget = isMeHopelessFirst ? 'ME' : 'NOT_ME';
    const firstRightTarget = isMeHopelessFirst ? 'NOT_ME' : 'ME';
    const reversedLeftTarget = isMeHopelessFirst ? 'NOT_ME' : 'ME';
    const reversedRightTarget = isMeHopelessFirst ? 'ME' : 'NOT_ME';

    const combined1Pairing = isMeHopelessFirst ? 'me_hopeless' : 'me_hopeful';
    const combined2Pairing = isMeHopelessFirst ? 'me_hopeful' : 'me_hopeless';

    return [
      {
        blockNumber: 1,
        title: 'Part 1 of 7 — Practice',
        blockType: 'practice_target',
        pairing: 'target_only',
        isCombined: false,
        isCritical: false,
        trialCount: nPractice,
        leftCategories: [firstLeftTarget],
        rightCategories: [firstRightTarget],
        instruction:
          'Place your left index finger on the E key and your right index finger on the I key. Words will appear one at a time in the center of the screen. Sort each word into the correct category as quickly and accurately as you can.',
        showWordReference: true
      },
      {
        blockNumber: 2,
        title: 'Part 2 of 7 — Practice',
        blockType: 'practice_attribute',
        pairing: 'attribute_only',
        isCombined: false,
        isCritical: false,
        trialCount: nPractice,
        leftCategories: ['HOPELESS'],
        rightCategories: ['HOPEFUL'],
        instruction:
          'Now sort words related to mood and outlook. Notice the category labels in the top corners have changed. Respond as quickly and accurately as possible.',
        showWordReference: true
      },
      {
        blockNumber: 3,
        title: 'Part 3 of 7 — Combined Practice',
        blockType: 'practice_combined_1',
        pairing: combined1Pairing,
        isCombined: true,
        isCritical: false,
        trialCount: n20,
        leftCategories: [firstLeftTarget, 'HOPELESS'],
        rightCategories: [firstRightTarget, 'HOPEFUL'],
        instruction:
          'Now all four categories appear together. Use the E key for either category on the left, and the I key for either category on the right. Sort each word based on its meaning as quickly and accurately as you can.',
        showWordReference: false
      },
      {
        blockNumber: 4,
        title: 'Part 4 of 7 — Combined Task',
        blockType: 'critical_combined_1',
        pairing: combined1Pairing,
        isCombined: true,
        isCritical: true,
        trialCount: n40,
        leftCategories: [firstLeftTarget, 'HOPELESS'],
        rightCategories: [firstRightTarget, 'HOPEFUL'],
        instruction:
          'This part uses the exact same categories as the last part. Go as fast as you can while making as few mistakes as possible.',
        showWordReference: false
      },
      {
        blockNumber: 5,
        title: 'Part 5 of 7 — Switched Sides Practice',
        blockType: 'practice_reversed_target',
        pairing: 'target_reversed',
        isCombined: false,
        isCritical: false,
        trialCount: nSwitchPractice,
        leftCategories: [reversedLeftTarget],
        rightCategories: [reversedRightTarget],
        instruction:
          'Watch out — the categories have SWITCHED sides! Take a moment to check the top-left (E) and top-right (I) labels before continuing.',
        showWordReference: false,
        highlightSwitch: true
      },
      {
        blockNumber: 6,
        title: 'Part 6 of 7 — New Combined Practice',
        blockType: 'practice_combined_2',
        pairing: combined2Pairing,
        isCombined: true,
        isCritical: false,
        trialCount: n20,
        leftCategories: [reversedLeftTarget, 'HOPELESS'],
        rightCategories: [reversedRightTarget, 'HOPEFUL'],
        instruction:
          'Now all four categories appear together in their NEW pairing. Check the top-left (E) and top-right (I) labels carefully before you start.',
        showWordReference: false,
        highlightSwitch: true
      },
      {
        blockNumber: 7,
        title: 'Part 7 of 7 — New Combined Task',
        blockType: 'critical_combined_2',
        pairing: combined2Pairing,
        isCombined: true,
        isCritical: true,
        trialCount: n40,
        leftCategories: [reversedLeftTarget, 'HOPELESS'],
        rightCategories: [reversedRightTarget, 'HOPEFUL'],
        instruction:
          'Final part! This uses the exact same categories as the last part. Respond as quickly and accurately as you can.',
        showWordReference: false
      }
    ];
  }

  /**
   * Generates a balanced, randomized trial sequence for a given block.
   * - Single-domain blocks: 50/50 split between left and right categories.
   * - Combined blocks: strict alternation between target and attribute trials
   *   (standard IAT procedure), balanced across all 4 categories.
   * - Prevents consecutive identical words.
   */
  function generateBlockTrials(block, rng) {
    const random = rng || Math.random;

    function shuffle(arr) {
      const copy = arr.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        const tmp = copy[i];
        copy[i] = copy[j];
        copy[j] = tmp;
      }
      return copy;
    }

    // Builds a pool of `count` words drawn evenly from a category's word list
    function drawWordsFromCategory(categoryId, count) {
      const baseWords = CATEGORIES[categoryId].words;
      const result = [];
      while (result.length < count) {
        let bag = shuffle(baseWords);
        // Avoid boundary duplicate across consecutive shuffled bags
        if (result.length > 0 && bag[0] === result[result.length - 1] && bag.length > 1) {
          const swapIdx = 1 + Math.floor(random() * (bag.length - 1));
          const tmp = bag[0];
          bag[0] = bag[swapIdx];
          bag[swapIdx] = tmp;
        }
        for (let i = 0; i < bag.length && result.length < count; i++) {
          result.push(bag[i]);
        }
      }
      return result;
    }

    function makeTrial(categoryId, word) {
      const cat = CATEGORIES[categoryId];
      const isLeft = block.leftCategories.indexOf(categoryId) !== -1;
      return {
        categoryId: categoryId,
        categoryLabel: cat.label,
        domain: cat.domain,
        word: word,
        correctSide: isLeft ? 'left' : 'right',
        correctKey: isLeft ? 'e' : 'i'
      };
    }

    let sequence = [];

    if (!block.isCombined) {
      const leftCat = block.leftCategories[0];
      const rightCat = block.rightCategories[0];
      const halfLeft = Math.floor(block.trialCount / 2);
      const halfRight = block.trialCount - halfLeft;

      const leftWords = drawWordsFromCategory(leftCat, halfLeft).map(function (w) {
        return makeTrial(leftCat, w);
      });
      const rightWords = drawWordsFromCategory(rightCat, halfRight).map(function (w) {
        return makeTrial(rightCat, w);
      });

      sequence = shuffle(leftWords.concat(rightWords));
    } else {
      // Combined block: strict alternation between target and attribute trials
      const targetCats = block.leftCategories
        .concat(block.rightCategories)
        .filter(function (c) {
          return CATEGORIES[c].domain === 'target';
        });
      const attrCats = block.leftCategories
        .concat(block.rightCategories)
        .filter(function (c) {
          return CATEGORIES[c].domain === 'attribute';
        });

      const targetTotal = Math.ceil(block.trialCount / 2);
      const attrTotal = block.trialCount - targetTotal;

      const tCount0 = Math.floor(targetTotal / 2);
      const tCount1 = targetTotal - tCount0;
      const aCount0 = Math.floor(attrTotal / 2);
      const aCount1 = attrTotal - aCount0;

      const targetTrials = shuffle(
        drawWordsFromCategory(targetCats[0], tCount0)
          .map(function (w) {
            return makeTrial(targetCats[0], w);
          })
          .concat(
            drawWordsFromCategory(targetCats[1], tCount1).map(function (w) {
              return makeTrial(targetCats[1], w);
            })
          )
      );

      const attrTrials = shuffle(
        drawWordsFromCategory(attrCats[0], aCount0)
          .map(function (w) {
            return makeTrial(attrCats[0], w);
          })
          .concat(
            drawWordsFromCategory(attrCats[1], aCount1).map(function (w) {
              return makeTrial(attrCats[1], w);
            })
          )
      );

      const startWithTarget = random() < 0.5;
      let tIdx = 0;
      let aIdx = 0;
      for (let i = 0; i < block.trialCount; i++) {
        const pickTarget = startWithTarget ? i % 2 === 0 : i % 2 === 1;
        if (pickTarget && tIdx < targetTrials.length) {
          sequence.push(targetTrials[tIdx++]);
        } else if (aIdx < attrTrials.length) {
          sequence.push(attrTrials[aIdx++]);
        } else if (tIdx < targetTrials.length) {
          sequence.push(targetTrials[tIdx++]);
        }
      }
    }

    // Final pass to eliminate any immediate back-to-back word duplicate
    for (let i = 1; i < sequence.length; i++) {
      if (sequence[i].word === sequence[i - 1].word) {
        for (let j = i + 1; j < sequence.length; j++) {
          if (
            sequence[j].domain === sequence[i].domain &&
            sequence[j].word !== sequence[i - 1].word &&
            (j + 1 >= sequence.length || sequence[i].word !== sequence[j + 1].word)
          ) {
            const tmp = sequence[i];
            sequence[i] = sequence[j];
            sequence[j] = tmp;
            break;
          }
        }
      }
    }

    return sequence;
  }

  const exported = {
    CATEGORIES: CATEGORIES,
    EXPLICIT_RATING_OPTIONS: EXPLICIT_RATING_OPTIONS,
    PHQ9_ITEMS: PHQ9_ITEMS,
    PHQ9_OPTIONS: PHQ9_OPTIONS,
    IAT_TIMING: IAT_TIMING,
    QUALITY_THRESHOLDS: QUALITY_THRESHOLDS,
    DEFAULT_FACILITATOR_PASSWORD: DEFAULT_FACILITATOR_PASSWORD,
    CLOUD_SYNC: CLOUD_SYNC,
    buildIATBlocks: buildIATBlocks,
    generateBlockTrials: generateBlockTrials
  };

  NeuroStudy.Config = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
