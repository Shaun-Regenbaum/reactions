import { parseTranscript, combineSegments, normalizeMatches, timestamp } from '/core.js';
const $ = id => document.getElementById(id);
let segments = [], matches = [], spans = [], analyzedText = '', importedText = '', busy = false, sourceRequest = 0, recognition = null, listening = false, timer, audioUrl;
function element(tag, text, className) { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (className) el.className = className; return el; }
function status(text, error = false) { $('status').textContent = text; $('status').classList.toggle('error', error); }
async function json(url, options) { const response = await fetch(url, options); const data = await response.json(); if (!response.ok || data.error) throw new Error(data.error || `Request failed (${response.status}).`); return data; }
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function findRefs(text) {
  let data = await json('/api/find-refs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, lang: $('language').value.startsWith('he') ? 'he' : 'en' }) });
  if (data.task_id) {
    const id = data.task_id;
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      await delay(1500);
      data = await json('/api/task?id=' + encodeURIComponent(id));
      if (data.state === 'FAILURE') throw new Error('Sefaria could not process this transcript. Try again.');
      if (data.ready || data.state === 'SUCCESS') return data.result;
    }
    throw new Error('Sefaria is still processing. Try again shortly.');
  }
  return data;
}
function renderTranscript() {
  $('transcript').replaceChildren();
  for (const segment of spans) {
    const row = element('div', undefined, 'segment'); row.dataset.id = segment.id;
    const meta = element('div', undefined, 'segment-meta');
    if (segment.start !== null) { const seek = element('button', timestamp(segment.start), 'time'); seek.title = 'Jump to audio'; seek.onclick = () => { if (audioUrl) { $('audio').currentTime = segment.start; $('audio').play().catch(() => {}); } }; meta.append(seek); }
    meta.append(element('span', segment.speaker || 'Speaker not identified')); row.append(meta);
    const words = element('div', undefined, 'words'); words.dir = 'auto'; let cursor = segment.offset;
    for (const match of matches.filter(m => m.start >= segment.offset && m.end <= segment.limit)) {
      if (match.start < cursor) continue;
      words.append(document.createTextNode(analyzedText.slice(cursor, match.start)));
      const anchor = element('button', match.text, 'anchor');
      anchor.title = match.failed || !match.refs.length ? 'Reference unresolved' : match.refs.length > 1 ? 'Several possible sources' : 'Open linked reference';
      anchor.onclick = () => selectMatch(match); words.append(anchor); cursor = match.end;
    }
    words.append(document.createTextNode(analyzedText.slice(cursor, segment.limit))); row.append(words); $('transcript').append(row);
  }
  $('count').textContent = `${matches.length} reference${matches.length === 1 ? '' : 's'}`;
}
function selectMatch(match) {
  sourceRequest++;
  $('source').replaceChildren();
  if (match.failed || !match.refs.length) { $('source').append(element('p', 'This reference could not be resolved. Check the wording or add the book and chapter.', 'source-body')); return; }
  if (match.refs.length === 1) return openSource(match.refs[0]);
  const box = element('div', undefined, 'source-body'); box.append(element('h3', 'Which passage?'), element('p', 'Sefaria found several possible references.'));
  for (const ref of match.refs) { const button = element('button', ref); button.onclick = () => openSource(ref); box.append(button); }
  $('source').append(box);
}
async function openSource(ref) {
  const request = ++sourceRequest;
  $('source').replaceChildren(element('p', 'Loading source…', 'source-body'));
  try {
    const data = await json('/api/text?ref=' + encodeURIComponent(ref));
    if (request !== sourceRequest) return;
    const box = element('div', undefined, 'source-body'); box.append(element('h3', data.ref || ref));
    const link = element('a', 'Read in context on Sefaria', 'source-link'); link.href = 'https://www.sefaria.org/' + encodeURIComponent(data.ref || ref); link.target = '_blank'; link.rel = 'noreferrer'; box.append(link);
    box.append(element('p', 'Linked reference · Verify that this is the passage the speaker meant.', 'source-note'));
    if (!data.versions?.length) box.append(element('p', 'No text is available for this reference.'));
    for (const version of data.versions || []) {
      const section = element('div', undefined, 'passage');
      section.append(element('p', `${version.versionTitle || version.language} · ${version.license || 'License not supplied'}`, 'source-note'));
      const text = Array.isArray(version.text) ? version.text.flat(Infinity).join('\n\n') : version.text;
      const paragraph = element('div', text || 'No translation available.', version.language === 'he' ? 'hebrew' : 'english'); paragraph.dir = version.direction || (version.language === 'he' ? 'rtl' : 'ltr'); section.append(paragraph); box.append(section);
    }
    $('source').replaceChildren(box);
  } catch (error) { if (request === sourceRequest) $('source').replaceChildren(element('p', error.message, 'source-body')); }
}
async function analyze() {
  if (busy) return;
  const draft = $('draft').value;
  if (!draft.trim()) return status('Paste or import a transcript first.', true);
  if (draft.length > 20_000) return status('This prototype accepts up to 20,000 characters at a time. Split this shiur into shorter sections.', true);
  busy = true; $('analyze').disabled = true; status('Finding references on Sefaria…');
  try {
    if (draft !== importedText) segments = parseTranscript(draft);
    const combined = combineSegments(segments);
    const result = await findRefs(combined.text);
    if ($('draft').value !== draft) { status('Transcript changed while matching. Find sources again to update it.'); return; }
    analyzedText = combined.text; spans = combined.spans; matches = normalizeMatches(analyzedText, result);
    renderTranscript(); $('export').disabled = false;
    status(matches.length ? `Found ${matches.length} reference${matches.length === 1 ? '' : 's'}. Select one to read the source.` : 'No explicit references found. Unnamed quotes and paraphrases are not matched yet.');
  } catch (error) { status(error.message, true); }
  finally { busy = false; $('analyze').disabled = false; if (listening && $('draft').value !== draft) timer = setTimeout(analyze, 3000); }
}
$('analyze').onclick = analyze;
$('draft').oninput = () => { $('export').disabled = true; status('Transcript changed. Find sources again to update the reader.'); };
$('import').onchange = async event => {
  const file = event.target.files[0]; if (!file) return;
  try {
    if (file.size > 2_000_000) throw new Error('Transcript files must be smaller than 2 MB.');
    const parsed = parseTranscript(await file.text(), file.name);
    const combined = combineSegments(parsed);
    if (combined.text.length > 20_000) throw new Error('Split this transcript into sections under 20,000 characters.');
    segments = parsed; importedText = combined.text; $('draft').value = importedText; $('export').disabled = true; status('Transcript imported. Select Find sources.');
  } catch (error) { status(error.message, true); }
  event.target.value = '';
};
$('audio-file').onchange = event => { const file = event.target.files[0]; if (!file) return; if (audioUrl) URL.revokeObjectURL(audioUrl); audioUrl = URL.createObjectURL(file); $('audio').src = audioUrl; $('audio').hidden = false; status('Audio attached locally. Import its timestamped transcript to follow playback.'); };
$('audio').ontimeupdate = () => { const t = $('audio').currentTime; for (const row of document.querySelectorAll('.segment')) { const s = spans.find(s => s.id === row.dataset.id); row.classList.toggle('active', s.start !== null && t >= s.start && s.end !== null && t < s.end); } };
$('export').onclick = () => { const blob = new Blob([JSON.stringify({ segments: spans.map(({ offset, limit, ...s }) => s), references: matches, source: 'Sefaria', exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const link = element('a'); link.href = url; link.download = 'shiur-session.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
$('theme').onclick = () => { const dark = document.documentElement.dataset.theme !== 'dark'; document.documentElement.dataset.theme = dark ? 'dark' : 'light'; $('theme').textContent = dark ? 'Light theme' : 'Dark theme'; };
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (!SpeechRecognition) { $('live').disabled = true; $('live').title = 'This browser does not support speech recognition. Import a transcript instead.'; }
$('live').onclick = () => {
  if (listening) { listening = false; recognition.stop(); clearTimeout(timer); $('live').textContent = 'Start microphone'; return; }
  recognition = new SpeechRecognition(); recognition.lang = $('language').value; recognition.continuous = true; recognition.interimResults = false;
  recognition.onresult = event => { for (let i = event.resultIndex; i < event.results.length; i++) if (event.results[i].isFinal) $('draft').value += ($('draft').value ? '\n\n' : '') + event.results[i][0].transcript; clearTimeout(timer); timer = setTimeout(analyze, 3000); };
  recognition.onerror = event => { status(`Microphone: ${event.error}. You can still import a transcript.`, true); listening = false; clearTimeout(timer); $('live').textContent = 'Start microphone'; };
  recognition.onend = () => { listening = false; $('live').textContent = 'Start microphone'; };
  try { recognition.start(); listening = true; $('live').textContent = 'Stop microphone'; status('Listening. Final phrases will be sent to Sefaria after a short pause.'); } catch (error) { status(error.message, true); }
};
