import { test, expect } from 'bun:test';
import { parseTranscript, combineSegments, normalizeMatches, timestamp } from '../public/core.js';
// Actual title and observed linker response from https://www.yutorah.org/lectures/1164575/.
const title = 'Who Pays for the Get (Even HaEzer 120:1)';
const observed = { body: { results: [{ startChar: 22, endChar: 39, text: 'Even HaEzer 120:1', refs: ['Shulchan Arukh, Even HaEzer 120:1'], linkFailed: false }] } };
test('preserves real source title and reference offsets', () => {
  const combined = combineSegments(parseTranscript(title));
  expect(combined.text).toBe(title);
  const [match] = normalizeMatches(title, observed);
  expect(title.slice(match.start, match.end)).toBe('Even HaEzer 120:1');
  expect(match.refs).toEqual(['Shulchan Arukh, Even HaEzer 120:1']);
});
test('does not apply citation offsets to a different transcript', () => {
  expect(normalizeMatches(title.slice(5), observed)).toEqual([]);
});
test('empty transcript has no segments', () => expect(parseTranscript(' \n\n')).toEqual([]));
test('rejects invalid JSON imports', () => {
  expect(() => parseTranscript('{}', 'transcript.json')).toThrow();
  expect(() => parseTranscript('{', 'transcript.json')).toThrow();
});
test('timestamps preserve minutes beyond an hour', () => {
  expect(timestamp(3605)).toBe('60:05');
  expect(timestamp(null)).toBe('');
});
