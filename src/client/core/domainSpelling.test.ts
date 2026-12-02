import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDomainSpellingCorrector } from '../../shared/evaluation/domainSpelling.ts';
import { normalizeReportText } from '../../shared/evaluation/textNormalization.ts';

await test('SymSpell preserves meaning, refuses ties and corrects transpositions', () => {
  const correct = createDomainSpellingCorrector([
    'reflection',
    'wardrobe',
    'floating',
    'flooding',
    'closed',
    'close',
    'missing',
    'moving',
    'spilling',
    'glowing',
    'clothes',
    'clones',
  ]);
  assert.equal(correct('reflcetion'), 'reflection');
  assert.equal(correct('wardorbe'), 'wardrobe');
  assert.equal(correct('cloes'), 'cloes');
  for (const word of [
    'floating',
    'flooding',
    'flowing',
    'missing',
    'moving',
    'mixing',
    'closing',
    'closed',
    'close',
    'before',
    'after',
    'never',
    'not',
    'coping',
  ]) {
    assert.equal(correct(word), word);
  }
  const normalized = normalizeReportText("My reflcetion isn't missing");
  assert.equal(normalized.sanitizedText, "My reflcetion isn't missing");
  assert.equal(normalized.normalizedText, 'my reflection is not missing');
  assert.equal(
    normalizeReportText('constructor prototype').normalizedText,
    'constructor prototype'
  );
});
