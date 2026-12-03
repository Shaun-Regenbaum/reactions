export function parseTranscript(raw, filename = '') {
  if (filename.endsWith('.json')) {
    const data = JSON.parse(raw);
    const segments = Array.isArray(data) ? data : data.segments;
    if (!Array.isArray(segments) || !segments.length) throw new Error('JSON must contain a nonempty segments array.');
    return segments.map((s, i) => {
      if (typeof s.text !== 'string' || !s.text.trim()) throw new Error(`Segment ${i + 1} needs text.`);
      const start = s.start ?? null, end = s.end ?? null;
      if ((start !== null && (!Number.isFinite(start) || start < 0)) || (end !== null && (!Number.isFinite(end) || end < (start ?? 0)))) throw new Error(`Segment ${i + 1} has invalid timestamps.`);
      return { id: String(i), text: s.text, start, end, speaker: typeof s.speaker === 'string' ? s.speaker : null };
    });
  }
  if (/\.(vtt|srt)$/i.test(filename)) {
    const segments = [];
    for (const block of raw.replace(/\r/g, '').split(/\n\s*\n/)) {
      const lines = block.split('\n');
      const index = lines.findIndex(line => line.includes('-->'));
      if (index < 0) continue;
      const match = lines[index].match(/([\d:]+[.,]\d+)\s*-->\s*([\d:]+[.,]\d+)/);
      if (!match) throw new Error('Invalid subtitle timestamp.');
      const seconds = value => value.replace(',', '.').split(':').reduce((n, part) => n * 60 + Number(part), 0);
      const text = lines.slice(index + 1).join('\n').replace(/<[^>]*>/g, '').trim();
      if (text) segments.push({ id: String(segments.length), text, start: seconds(match[1]), end: seconds(match[2]), speaker: null });
    }
    if (!segments.length) throw new Error('No subtitle cues found.');
    return segments;
  }
  return raw.split(/\n\s*\n/).filter(s => s.trim()).map((text, i) => ({ id: String(i), text: text.trim(), start: null, end: null, speaker: null }));
}

export function combineSegments(segments) {
  let text = '';
  const spans = segments.map(segment => {
    const start = text.length;
    text += segment.text;
    const span = { ...segment, offset: start, limit: text.length };
    text += '\n\n';
    return span;
  });
  return { text: text.trimEnd(), spans };
}

export function normalizeMatches(text, result) {
  const points = Array.from(text);
  return (result?.body?.results || []).map(match => {
    let start = match.startChar, end = match.endChar;
    if (text.slice(start, end) !== match.text && points.slice(start, end).join('') === match.text) {
      start = points.slice(0, start).join('').length;
      end = start + match.text.length;
    }
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || text.slice(start, end) !== match.text) return null;
    return { start, end, text: match.text, refs: Array.isArray(match.refs) ? match.refs.filter(r => typeof r === 'string') : [], failed: Boolean(match.linkFailed) };
  }).filter(Boolean).sort((a, b) => a.start - b.start);
}

export function timestamp(seconds) {
  if (seconds == null) return '';
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}
