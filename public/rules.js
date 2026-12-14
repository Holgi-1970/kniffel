// Kniffel-Regeln: wird vom Server UND vom Browser benutzt, damit beide gleich rechnen.
(function (root) {
  const CATS = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes',
    'three', 'four', 'full', 'small', 'large', 'kniffel', 'chance'];
  const UPPER = CATS.slice(0, 6);
  const LABEL = {
    ones: 'Einser', twos: 'Zweier', threes: 'Dreier', fours: 'Vierer', fives: 'Fünfer', sixes: 'Sechser',
    three: 'Dreierpasch', four: 'Viererpasch', full: 'Full House',
    small: 'Kleine Straße', large: 'Große Straße', kniffel: 'Kniffel', chance: 'Chance'
  };

  function calc(cat, dice) {
    const counts = [0, 0, 0, 0, 0, 0, 0];
    let sum = 0;
    for (const d of dice) { counts[d]++; sum += d; }
    const max = Math.max(...counts);
    const has = (a) => a.every((n) => counts[n] > 0);
    switch (cat) {
      case 'ones': return counts[1] * 1;
      case 'twos': return counts[2] * 2;
      case 'threes': return counts[3] * 3;
      case 'fours': return counts[4] * 4;
      case 'fives': return counts[5] * 5;
      case 'sixes': return counts[6] * 6;
      case 'three': return max >= 3 ? sum : 0;
      case 'four': return max >= 4 ? sum : 0;
      case 'full': return counts.includes(3) && counts.includes(2) ? 25 : 0;
      case 'small': return has([1, 2, 3, 4]) || has([2, 3, 4, 5]) || has([3, 4, 5, 6]) ? 30 : 0;
      case 'large': return has([1, 2, 3, 4, 5]) || has([2, 3, 4, 5, 6]) ? 40 : 0;
      case 'kniffel': return max === 5 ? 50 : 0;
      case 'chance': return sum;
    }
    return 0;
  }

  function totals(scores) {
    let upper = 0, lower = 0;
    for (const c of CATS) {
      if (scores[c] === undefined) continue;
      if (UPPER.includes(c)) upper += scores[c]; else lower += scores[c];
    }
    const bonus = upper >= 63 ? 35 : 0;
    return { upper, bonus, lower, total: upper + bonus + lower };
  }

  const R = { CATS, UPPER, LABEL, calc, totals };
  if (typeof module !== 'undefined' && module.exports) module.exports = R; else root.R = R;
})(typeof self !== 'undefined' ? self : this);
