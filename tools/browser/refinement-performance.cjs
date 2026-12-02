const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || '../../tmp/browser/node_modules/playwright'
);
const fs = require('node:fs');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const { execFileSync } = require('node:child_process');
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH,
  });
  try {
    const page = await browser.newPage();
    await page.route('**/runtime-probe.html', (r) =>
      r.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Local interpreter measurement</title>',
      })
    );
    await page.goto('http://127.0.0.1:5173/runtime-probe.html');
    const browserMeasurement = await page.evaluate(async () => {
      const heapBefore = performance.memory?.usedJSHeapSize;
      const start = performance.now();
      const { evaluateHybridReportSync: evaluate } =
        await import('/src/shared/evaluation/hybridDeductionEvaluator.ts');
      const { ANOMALY_KNOWLEDGE_BASE: kb } =
        await import('/src/shared/evaluation/anomalyKnowledgeBase.ts');
      const importMs = performance.now() - start;
      const times = [];
      for (let i = 0; i < 200; i++) {
        const k = kb[i % kb.length];
        const t = performance.now();
        evaluate({
          objectId: k.primaryObjectIds[0],
          text: k.positiveExamples[i % k.positiveExamples.length],
          evidence: {
            isAnomalousReality: true,
            activeAnomalies: [
              {
                anomalyId: k.anomalyId,
                deductionId: k.matchRules[0].canonicalDeductionId,
                observable: true,
              },
            ],
          },
        });
        times.push(performance.now() - t);
      }
      times.sort((a, b) => a - b);
      return {
        importMs,
        medianMs: times[100],
        p95Ms: times[190],
        maxMs: times.at(-1),
        heapDeltaBytes:
          heapBefore === undefined
            ? null
            : performance.memory.usedJSHeapSize - heapBefore,
      };
    });
    const nodeMeasurement = JSON.parse(
      execFileSync(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          "const h=process.memoryUsage().heapUsed;const t=performance.now();await import('./src/shared/evaluation/hybridDeductionEvaluator.ts');console.log(JSON.stringify({importMs:performance.now()-t,heapDeltaBytes:process.memoryUsage().heapUsed-h}))",
        ],
        { encoding: 'utf8' }
      )
    );
    const bundles = [];
    for (const root of ['dist/client', 'dist/server'])
      for (const file of fs.readdirSync(root, { recursive: true })) {
        const full = path.join(root, file);
        if (/\.(js|cjs)$/.test(file)) {
          const b = fs.readFileSync(full);
          bundles.push({
            file: full.replaceAll('\\', '/'),
            bytes: b.length,
            gzipBytes: gzipSync(b, { level: 9 }).length,
          });
        }
      }
    const result = {
      gzipMethod: 'gzip level 9; raw byte counts are authoritative.',
      method:
        'Node24 fresh-process import; fresh Chromium page Vite module import and 200 authored reports, no Phaser. Heap deltas are noisy, not retained-size or mobile guarantees. Production Vite bundle bytes measured separately.',
      nodeMeasurement,
      browserMeasurement,
      bundles,
    };
    fs.writeFileSync(
      'docs/benchmarks/refinement/runtime-final.json',
      JSON.stringify(result, null, 2) + '\n'
    );
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
