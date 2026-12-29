import assert from 'node:assert/strict';
import test from 'node:test';
import { advance, createDemoDeck, isValidDeck, parseLines, reconcileQueue } from '../src/lib/study.ts';
import { parseMeaningsPayload, validateEndpointUrl } from '../src/lib/byok.ts';
import { createGamepadReader, selectStudyGamepad } from '../src/lib/gamepad.ts';

test('study queue advance removes known and recycles next after 2 cards', () => {
  assert.deepEqual(advance(['a', 'b', 'c', 'd'], 'known'), ['b', 'c', 'd']);
  assert.deepEqual(advance(['a', 'b', 'c', 'd'], 'next'), ['b', 'c', 'a', 'd']);
  assert.deepEqual(advance(['a', 'b'], 'next'), ['b', 'a']);
  assert.deepEqual(advance([], 'known'), []);
});

test('reconcileQueue keeps existing progress and enqueues new or renamed cards', () => {
  const prev = [
    { id: '1', en: 'apple', zh: '苹果' },
    { id: '2', en: 'book', zh: '书' },
  ];
  const next = [
    { id: '1', en: 'apple', zh: '苹果；树果' },
    { id: '2', en: 'bookshelf', zh: '书架' },
    { id: '3', en: 'calm', zh: '平静' },
  ];
  assert.deepEqual(reconcileQueue(prev, next, []), ['2', '3']);
});

test('parseLines handles TSV, CSV, quoted commas, header skip, and deduplication', () => {
  const rows = parseLines('English\tChinese\ntake your time\t慢慢来\n"remarkable", "非凡的, 出色的"\nTAKE YOUR TIME\t重复');
  assert.deepEqual(rows, [
    { en: 'take your time', zh: '慢慢来' },
    { en: 'remarkable', zh: '非凡的, 出色的' },
  ]);
});

test('isValidDeck accepts valid demo deck and rejects malformed payloads', () => {
  assert.equal(isValidDeck(createDemoDeck()), true);
  assert.equal(isValidDeck({ id: 'x', name: 'bad', cards: [], queue: [], rounds: 0, started: false }), false);
});

test('validateEndpointUrl enforces HTTPS for remote endpoints and allows local Ollama', () => {
  assert.deepEqual(validateEndpointUrl('https://api.openai.com/v1/'), {
    ok: true,
    endpoint: 'https://api.openai.com/v1/chat/completions',
  });
  assert.deepEqual(validateEndpointUrl('http://localhost:11434/v1'), {
    ok: true,
    endpoint: 'http://localhost:11434/v1/chat/completions',
  });
  assert.equal(validateEndpointUrl('http://evil.example.com/v1').ok, false);
  assert.equal(validateEndpointUrl('javascript:alert(1)').ok, false);
  assert.equal(validateEndpointUrl('https://user:pass@api.openai.com/v1').ok, false);
});

test('parseMeaningsPayload extracts strict JSON and fenced JSON safely', () => {
  assert.deepEqual(parseMeaningsPayload('{"meanings":["非凡的","慢慢来"]}', 2), ['非凡的', '慢慢来']);
  assert.deepEqual(parseMeaningsPayload('```json\n{"meanings":["非凡的"]}\n```', 1), ['非凡的']);
  assert.throws(() => parseMeaningsPayload('{"meanings":["only-one"]}', 2));
});

test('gamepad reader requires initial release and emits single edge events', () => {
  const reader = createGamepadReader();
  const makePad = (a = 0, l2 = 0, r2 = 0) => ({
    connected: true,
    mapping: 'standard',
    id: 'Flydigi Vader',
    index: 0,
    buttons: Array.from({ length: 8 }, (_, idx) => {
      const value = idx === 0 ? a : idx === 6 ? l2 : idx === 7 ? r2 : 0;
      return { value, pressed: value > 0.5 };
    }),
  });
  assert.equal(selectStudyGamepad([makePad()])?.id, 'Flydigi Vader');
  // First read arms only when all controls are released
  assert.equal(reader.read(makePad(0, 0, 1)), null);
  assert.equal(reader.read(makePad(0, 0, 0)), null);
  assert.equal(reader.read(makePad(0, 0, 1)), 'known');
  // Holding does not repeat
  assert.equal(reader.read(makePad(0, 0, 1)), null);
  assert.equal(reader.read(makePad(0, 0, 0)), null);
  assert.equal(reader.read(makePad(0, 1, 0)), 'unknown');
});
