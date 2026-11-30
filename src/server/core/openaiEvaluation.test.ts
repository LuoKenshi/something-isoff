import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  parseEvaluationRequest,
  containsPersonalInformation,
  requestOpenAiInterpretation,
  type EvaluationRequest,
} from './openaiEvaluation.ts';
import {
  createEvaluationApi,
  type EvaluationStore,
} from './evaluationEndpoint.ts';
import type { AiEvaluationResponse } from '../../shared/evaluation/naturalLanguageTypes.ts';

const report: EvaluationRequest = {
  objectId: 'room',
  additionalObjectIds: [],
  reportText: 'It moved to a different corner when I looked away.',
  completedSession: true,
};
const interpretation: AiEvaluationResponse = {
  candidateAnomalyId: 'A10',
  candidateDeductionId: 'chair:relocates-unobserved',
  semanticStatus: 'matched',
  contradiction: false,
  confidence: 0.95,
  briefExplanation: 'Internal provider text',
};
const config = {
  apiKey: 'test-placeholder',
  model: 'test-model',
  user: 'hashed-test-user',
};

void test('server request boundary rejects client criteria, identities, oversize text and personal details', () => {
  assert.deepEqual(parseEvaluationRequest(report), report);
  for (const invalid of [
    { ...report, relevantAnomalies: [] },
    { ...report, activeAnomalies: ['A10'] },
    { ...report, userId: 'fake' },
    { ...report, completedSession: false },
    { ...report, reportText: 'x'.repeat(301) },
    { ...report, objectId: 'secret' },
    { ...report, additionalObjectIds: ['chair', 42] },
  ])
    assert.equal(parseEvaluationRequest(invalid), null);
  for (const text of [
    'my email is me@example.test',
    'my school is Oak Lane',
    'call 1234567890',
    'https://example.test',
    'u/tester',
  ])
    assert.equal(containsPersonalInformation(text), true);
  assert.equal(
    containsPersonalInformation('there are 3 duplicate mugs'),
    false
  );
});

void test('Responses adapter constructs trusted scoped definitions and validates strict output without exposing generated text', async () => {
  let requests = 0;
  const fetcher: typeof fetch = async (url, init) => {
    requests++;
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.ok(init?.signal);
    assert.equal(typeof init?.body, 'string');
    const body: unknown = JSON.parse(String(init?.body));
    assert.ok(
      typeof body === 'object' &&
        body !== null &&
        'store' in body &&
        body.store === false
    );
    assert.ok('input' in body && typeof body.input === 'string');
    assert.match(body.input, /permittedInterpretations/);
    assert.doesNotMatch(
      body.input,
      /test-placeholder|hashed-test-user|activeAnomalies|elapsedSeconds/
    );
    return Response.json({
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [
            { type: 'output_text', text: JSON.stringify(interpretation) },
          ],
        },
      ],
    });
  };
  assert.equal(
    (await requestOpenAiInterpretation(report, config, fetcher))
      .briefExplanation,
    ''
  );
  assert.equal(requests, 1);
  await assert.rejects(
    requestOpenAiInterpretation(
      { ...report, reportText: 'my email is me@example.test' },
      config,
      fetcher
    ),
    /privacy/
  );
  assert.equal(requests, 1);
  for (const invalid of [
    { ...interpretation, candidateAnomalyId: 'A99' },
    { ...interpretation, candidateDeductionId: 'clock:running-backwards' },
    { ...interpretation, score: 1000 },
    { ...interpretation, confidence: 2 },
    { ...interpretation, contradiction: true },
  ]) {
    await assert.rejects(
      requestOpenAiInterpretation(report, config, async () =>
        Response.json({
          status: 'completed',
          output: [
            {
              type: 'message',
              content: [{ type: 'output_text', text: JSON.stringify(invalid) }],
            },
          ],
        })
      )
    );
  }
  await assert.rejects(
    requestOpenAiInterpretation(report, config, async () =>
      Response.json({ status: 'incomplete' })
    )
  );
  await assert.rejects(
    requestOpenAiInterpretation(
      report,
      config,
      async () => new Response('private provider details', { status: 429 })
    ),
    /provider_http_429/
  );
  await assert.rejects(
    requestOpenAiInterpretation(report, config, async () => {
      throw new DOMException('Timed out', 'TimeoutError');
    }),
    /Timed out/
  );
});

function fixture() {
  const values = new Map<string, string>();
  let calls = 0;
  let authorized = true;
  let available = true;
  const store: EvaluationStore = {
    get: async (key) => values.get(key),
    set: async (key, value, options) => {
      if (options.nx && values.has(key)) return '';
      values.set(key, value);
      return 'OK';
    },
    incrBy: async (key, amount) => {
      const next = Number(values.get(key) ?? 0) + amount;
      values.set(key, String(next));
      return next;
    },
    expire: async () => {},
  };
  const app = createEvaluationApi({
    configuration: async () => (authorized ? config : null),
    store,
    interpret: async () => {
      calls++;
      if (!available) throw new Error('SECRET MUST NEVER ESCAPE');
      return { ...interpretation, briefExplanation: '' };
    },
  });
  return {
    values,
    app,
    calls: () => calls,
    disable: () => {
      authorized = false;
    },
    outage: () => {
      available = false;
    },
    send: (body: unknown = report) =>
      app.request('/evaluate-deduction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
  };
}

void test('endpoint gates policy, authorization, deterministic reports, privacy and request size before paid work', async () => {
  const f = fixture();
  assert.equal(
    (
      await f.send({
        ...report,
        reportText: 'the chair moved to another spot while I was not looking',
      })
    ).status,
    422
  );
  assert.equal(
    (
      await f.send({
        ...report,
        reportText: 'my name is Alex and the chair moved',
      })
    ).status,
    422
  );
  assert.equal((await f.send({ ...report, score: 1000 })).status, 400);
  assert.equal(
    (await f.send({ ...report, reportText: 'x'.repeat(3000) })).status,
    413
  );
  f.disable();
  assert.deepEqual(await (await f.app.request('/evaluation-policy')).json(), {
    enabled: false,
  });
  assert.equal((await f.send()).status, 403);
  assert.equal(f.calls(), 0);
});

void test('endpoint caches successful interpretations, bounds budgets and concurrent requests, and redacts failures', async () => {
  const f = fixture();
  assert.equal((await f.send()).status, 200);
  assert.equal((await f.send()).status, 200);
  assert.equal(f.calls(), 1);
  const limited = fixture();
  limited.values.set(
    `ai:budget:${new Date().toISOString().slice(0, 10)}:${config.user}`,
    '15'
  );
  assert.equal((await limited.send()).status, 429);
  assert.equal(limited.calls(), 0);
  const global = fixture();
  global.values.set(
    `ai:budget:${new Date().toISOString().slice(0, 10)}:all`,
    '100'
  );
  assert.equal((await global.send()).status, 429);
  assert.equal(global.calls(), 0);
  const busy = fixture();
  for (let i = 0; i < 5; i++) busy.values.set(`ai:provider-lease:${i}`, '1');
  assert.equal((await busy.send()).status, 429);
  assert.equal(busy.calls(), 0);
  const down = fixture();
  down.outage();
  const failure = await down.send();
  assert.equal(failure.status, 503);
  assert.doesNotMatch(await failure.text(), /SECRET/);
  assert.equal((await down.send()).status, 429);
  assert.equal(down.calls(), 1);
});
