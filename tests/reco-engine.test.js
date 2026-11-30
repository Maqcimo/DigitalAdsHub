// Run with: node tests/reco-engine.test.js
// No framework — plain assertions, exits non-zero on failure.

const assert = require('assert');
const path = require('path');
const RecoEngine = require(path.join('..', 'assets', 'js', 'reco-engine.js'));
const benchmarks = require(path.join('..', 'assets', 'data', 'benchmarks.json'));

let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('ok   - ' + name);
  } catch (err) {
    failures.push({ name: name, err: err });
    console.log('FAIL - ' + name);
    console.log('       ' + err.message);
  }
}

// ─── Both sectors produce different numbers from the same inputs ───
test('culturel and grandpublic give different results for the same budget/network', () => {
  const base = {
    benchmarks,
    budgetHT: 10000,
    startDate: '2026-01-01',
    endDate: '2026-01-31',
    objectives: ['notoriete'],
    networks: [{ name: 'facebook', sharePercent: 100 }]
  };
  const culturel = RecoEngine.computeReco(Object.assign({}, base, { sector: 'culturel' }));
  const grandpublic = RecoEngine.computeReco(Object.assign({}, base, { sector: 'grandpublic' }));

  // Facebook CPM: culturel 1.00€, grandpublic 0.80€ → more impressions at the same budget.
  assert.notStrictEqual(
    culturel.networks[0].impressions.central,
    grandpublic.networks[0].impressions.central
  );
  assert.ok(grandpublic.networks[0].impressions.central > culturel.networks[0].impressions.central);
});

// ─── Tiny budget triggers a low-budget warning ───
test('a tiny budget over a long flight warns about low daily budget', () => {
  const result = RecoEngine.computeReco({
    sector: 'culturel',
    benchmarks,
    budgetHT: 50,
    startDate: '2026-01-01',
    endDate: '2026-01-31', // 31 days → ~1.6€/day, far under LinkedIn's 15€ minimum
    objectives: ['trafic'],
    networks: [{ name: 'linkedin', sharePercent: 100 }]
  });
  assert.strictEqual(result.networks[0].lowBudgetWarning, true);
  assert.ok(result.warnings.length > 0);
  assert.ok(result.warnings[0].indexOf('Linkedin') !== -1 || result.warnings[0].toLowerCase().indexOf('linkedin') !== -1);
});

// ─── A single network produces a single-network result whose totals match it ───
test('a single network produces totals equal to that network alone', () => {
  const result = RecoEngine.computeReco({
    sector: 'culturel',
    benchmarks,
    budgetHT: 5000,
    startDate: '2026-02-01',
    endDate: '2026-02-10', // 10 days
    objectives: ['vues_video'],
    networks: [{ name: 'youtube', sharePercent: 100 }]
  });
  assert.strictEqual(result.networks.length, 1);
  assert.strictEqual(result.networks[0].name, 'youtube');
  assert.strictEqual(result.networks[0].budget, 5000);
  assert.strictEqual(result.days, 10);
  assert.strictEqual(result.totals.budget, 5000);
  assert.strictEqual(result.totals.impressions.central, result.networks[0].impressions.central);
  // YouTube's video views come from cpV30 and must carry a "30s" label.
  assert.ok(result.networks[0].views);
  assert.strictEqual(result.networks[0].views.label, '30s');
});

// ─── A network missing a KPI never fabricates that metric ───
test('a network missing interactions/followers/views KPIs yields null for those fields', () => {
  // Reddit (culturel): cpm + cpc exist; cpInt, cpFoll, cpV15/30/2 are all null.
  const result = RecoEngine.computeReco({
    sector: 'culturel',
    benchmarks,
    budgetHT: 3000,
    startDate: '2026-03-01',
    endDate: '2026-03-15',
    objectives: ['engagement', 'followers', 'vues_video'],
    networks: [{ name: 'reddit', sharePercent: 100 }]
  });
  const reddit = result.networks[0];
  assert.ok(reddit.impressions, 'impressions should still be computed from CPM');
  assert.ok(reddit.clicks, 'clicks should still be computed from CPC');
  assert.strictEqual(reddit.interactions, null);
  assert.strictEqual(reddit.followers, null);
  assert.strictEqual(reddit.views, null);
});

// ─── Meta is the average of Facebook and Instagram ───
test('the "meta" network averages Facebook and Instagram benchmarks', () => {
  const bm = RecoEngine.getNetworkBenchmark(benchmarks, 'culturel', 'meta');
  const fb = benchmarks.culturel.platforms.find(p => p.name === 'Facebook');
  const ig = benchmarks.culturel.platforms.find(p => p.name === 'Instagram');
  assert.ok(bm);
  assert.strictEqual(bm.cpm, Math.round(((fb.cpm + ig.cpm) / 2) * 100) / 100);
});

console.log('\n' + passed + ' passed, ' + failures.length + ' failed');
if (failures.length > 0) process.exit(1);
