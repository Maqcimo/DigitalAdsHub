// ═══════════════════════════════════════
// RECØ.AI — DETERMINISTIC RECOMMENDATION ENGINE
// Pure functions only: no DOM access, no network calls, no globals beyond
// what's exported. Every number the UI shows comes from here, never from
// the AI — the AI only explains the plan (networks, formats, rationale).
// ═══════════════════════════════════════

(function (root) {
  'use strict';

  // ─── CONFIG — edit these to tune the engine ───
  var CONFIG = {
    // ± range applied around every estimated volume (0.20 = ±20%)
    rangePercent: 0.20,

    // Below this daily budget (€), a network gets a low-budget warning
    // suggesting a shorter flight or fewer networks.
    minDailyBudgetByNetwork: {
      facebook: 5, instagram: 5, meta: 8, youtube: 10, linkedin: 15,
      tiktok: 10, reddit: 5, pinterest: 5, snapchat: 5
    },

    // Fallback budget split per objective, used only when the AI is
    // unavailable or returns no usable split. Keys are network names as
    // they appear in benchmarks.json, plus the synthetic "meta" network
    // (average of facebook + instagram). Values are weights (normalized
    // to 100% at use time, so they don't need to sum to 1 themselves).
    defaultSplitByObjective: {
      notoriete: { meta: 0.40, youtube: 0.30, tiktok: 0.20, snapchat: 0.10 },
      vues_video: { youtube: 0.40, tiktok: 0.35, meta: 0.25 },
      trafic: { meta: 0.45, pinterest: 0.20, reddit: 0.20, linkedin: 0.15 },
      engagement: { meta: 0.45, tiktok: 0.35, reddit: 0.20 },
      followers: { meta: 0.55, tiktok: 0.30, pinterest: 0.15 }
    }
  };

  var CPV_FIELDS = [
    { field: 'cpV15', label: '15s' },
    { field: 'cpV30', label: '30s' },
    { field: 'cpV2', label: '2s' }
  ];

  function round2(n) { return Math.round(n * 100) / 100; }

  // ─── Date helpers ───
  function daysBetween(startDate, endDate) {
    var start = new Date(startDate + 'T00:00:00Z');
    var end = new Date(endDate + 'T00:00:00Z');
    var ms = end.getTime() - start.getTime();
    var days = Math.round(ms / 86400000) + 1; // inclusive of both ends
    return days > 0 ? days : 1;
  }

  // ─── Benchmark lookup (handles the synthetic "meta" network) ───
  function averageField(a, b, field) {
    var va = a ? a[field] : null;
    var vb = b ? b[field] : null;
    if (va != null && vb != null) return round2((va + vb) / 2);
    if (va != null) return va;
    if (vb != null) return vb;
    return null;
  }

  function getNetworkBenchmark(benchmarks, sector, networkName) {
    var sectorData = benchmarks && benchmarks[sector];
    if (!sectorData) return null;
    var platforms = sectorData.platforms || [];
    function find(name) {
      var lower = name.toLowerCase();
      for (var i = 0; i < platforms.length; i++) {
        if ((platforms[i].name || '').toLowerCase() === lower) return platforms[i];
      }
      return null;
    }
    if (networkName.toLowerCase() === 'meta') {
      var fb = find('facebook');
      var ig = find('instagram');
      if (!fb && !ig) return null;
      var merged = { name: 'Meta', color: (fb && fb.color) || (ig && ig.color) || '#1877F2' };
      ['cpm', 'cpInt', 'cpFoll', 'cpc', 'cpV15', 'cpV30', 'cpV2'].forEach(function (f) {
        merged[f] = averageField(fb, ig, f);
      });
      return merged;
    }
    return find(networkName);
  }

  function networkLabel(name) {
    if (name.toLowerCase() === 'meta') return 'Meta';
    return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
  }

  // ─── Volume estimate with ± range ───
  function withRange(value, rangePercent) {
    if (value == null) return null;
    var pct = rangePercent == null ? CONFIG.rangePercent : rangePercent;
    return {
      central: round2(value),
      low: round2(value * (1 - pct)),
      high: round2(value * (1 + pct))
    };
  }

  function pickCpv(bm) {
    for (var i = 0; i < CPV_FIELDS.length; i++) {
      var f = CPV_FIELDS[i];
      if (bm[f.field] != null) return { value: bm[f.field], label: f.label };
    }
    return null;
  }

  // ─── Split normalization ───
  function normalizeSplit(weights) {
    var entries = Object.keys(weights).filter(function (k) { return weights[k] > 0; });
    var total = entries.reduce(function (sum, k) { return sum + weights[k]; }, 0);
    if (total <= 0) return [];
    return entries.map(function (k) {
      return { name: k, sharePercent: round2((weights[k] / total) * 100) };
    });
  }

  // Merge the default splits of every selected objective (equal weight),
  // used only as a fallback when no explicit network split is provided.
  function defaultNetworksFromObjectives(objectives) {
    var merged = {};
    var list = (objectives && objectives.length ? objectives : ['notoriete']);
    list.forEach(function (obj) {
      var split = CONFIG.defaultSplitByObjective[obj];
      if (!split) return;
      Object.keys(split).forEach(function (net) {
        merged[net] = (merged[net] || 0) + split[net] / list.length;
      });
    });
    return normalizeSplit(merged);
  }

  // ─── Per-network metrics ───
  function computeNetworkMetrics(bm, networkInput, budget, dailyBudget, objectives) {
    var hasObjective = function (o) { return objectives && objectives.indexOf(o) !== -1; };
    var metrics = {
      name: networkInput.name,
      label: networkLabel(networkInput.name),
      sharePercent: networkInput.sharePercent,
      budget: round2(budget),
      dailyBudget: round2(dailyBudget),
      color: bm.color || null,
      cpm: bm.cpm != null ? bm.cpm : null,
      impressions: null,
      clicks: null,
      views: null,
      interactions: null,
      followers: null,
      lowBudgetWarning: false
    };

    if (bm.cpm != null && bm.cpm > 0) {
      metrics.impressions = withRange((budget / bm.cpm) * 1000);
    }
    if (bm.cpc != null && bm.cpc > 0) {
      metrics.clicks = withRange(budget / bm.cpc);
    }
    var cpv = pickCpv(bm);
    if (cpv) {
      var views = withRange(budget / cpv.value);
      if (views) views.label = cpv.label;
      metrics.views = views;
    }
    if (hasObjective('engagement') && bm.cpInt != null && bm.cpInt > 0) {
      metrics.interactions = withRange(budget / bm.cpInt);
    }
    if (hasObjective('followers') && bm.cpFoll != null && bm.cpFoll > 0) {
      metrics.followers = withRange(budget / bm.cpFoll);
    }

    var minDaily = CONFIG.minDailyBudgetByNetwork[networkInput.name.toLowerCase()];
    if (minDaily != null && dailyBudget < minDaily) {
      metrics.lowBudgetWarning = true;
    }

    return metrics;
  }

  // ─── Main entry point ───
  // input: { sector, benchmarks, budgetHT, startDate, endDate, objectives, networks }
  // - sector: 'culturel' | 'grandpublic'
  // - benchmarks: the parsed content of benchmarks.json
  // - networks (optional): [{ name, sharePercent }] — if omitted, derived
  //   from defaultSplitByObjective using `objectives`.
  function computeReco(input) {
    input = input || {};
    var sector = input.sector;
    var benchmarks = input.benchmarks;
    var budgetHT = Number(input.budgetHT) || 0;
    var objectives = input.objectives || [];
    var days = daysBetween(input.startDate, input.endDate);
    var dailyTotalBudget = budgetHT / days;

    var networkInputs = (input.networks && input.networks.length)
      ? normalizeSplit(input.networks.reduce(function (acc, n) {
          acc[n.name] = n.sharePercent;
          return acc;
        }, {}))
      : defaultNetworksFromObjectives(objectives);

    var warnings = [];
    var networks = [];

    networkInputs.forEach(function (n) {
      var bm = getNetworkBenchmark(benchmarks, sector, n.name);
      if (!bm) {
        warnings.push('Réseau "' + n.name + '" introuvable dans les benchmarks ' + sector + '.');
        return;
      }
      var networkBudget = budgetHT * (n.sharePercent / 100);
      var networkDailyBudget = networkBudget / days;
      var metrics = computeNetworkMetrics(bm, n, networkBudget, networkDailyBudget, objectives);
      if (metrics.lowBudgetWarning) {
        warnings.push(
          'Budget quotidien trop faible pour ' + metrics.label + ' (' +
          metrics.dailyBudget.toFixed(2) + '€/j). Raccourcir la période ou retirer ce réseau.'
        );
      }
      networks.push(metrics);
    });

    var totalImpressions = networks.reduce(function (sum, n) {
      return sum + (n.impressions ? n.impressions.central : 0);
    }, 0);
    var totalViews = networks.reduce(function (sum, n) {
      return sum + (n.views ? n.views.central : 0);
    }, 0);

    return {
      sector: sector,
      budgetHT: round2(budgetHT),
      startDate: input.startDate,
      endDate: input.endDate,
      days: days,
      objectives: objectives,
      networks: networks,
      totals: {
        budget: round2(budgetHT),
        dailyBudget: round2(dailyTotalBudget),
        days: days,
        impressions: withRange(totalImpressions),
        views: totalViews > 0 ? withRange(totalViews) : null
      },
      warnings: warnings
    };
  }

  var RecoEngine = {
    CONFIG: CONFIG,
    computeReco: computeReco,
    daysBetween: daysBetween,
    getNetworkBenchmark: getNetworkBenchmark,
    withRange: withRange,
    defaultNetworksFromObjectives: defaultNetworksFromObjectives
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RecoEngine;
  } else {
    root.RecoEngine = RecoEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
