const upstream = 'https://www.sefaria.org';
const files: Record<string, string> = { '/': 'index.html', '/app.js': 'app.js', '/core.js': 'core.js', '/styles.css': 'styles.css' };
const port = Number(process.env.PORT || 3210);

async function proxy(path: string, init?: RequestInit) {
  const response = await fetch(upstream + path, { ...init, signal: AbortSignal.timeout(30_000) });
  const text = await response.text();
  try { JSON.parse(text); } catch { return Response.json({ error: 'Sefaria returned an unreadable response. Try again shortly.' }, { status: 502 }); }
  return new Response(text, { status: response.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

Bun.serve({
  hostname: '127.0.0.1', port,
  async fetch(request) {
    const url = new URL(request.url);
    try {
      if (request.method === 'GET' && files[url.pathname]) {
        return new Response(Bun.file(new URL('./public/' + files[url.pathname], import.meta.url)), { headers: { 'X-Content-Type-Options': 'nosniff' } });
      }
      if (request.method === 'POST' && url.pathname === '/api/find-refs') {
        if (request.headers.get('origin') && request.headers.get('origin') !== url.origin) return new Response('Forbidden', { status: 403 });
        if (Number(request.headers.get('content-length') || 0) > 100_000) return new Response('Transcript too large', { status: 413 });
        const raw = await request.text();
        if (raw.length > 100_000) return new Response('Transcript too large', { status: 413 });
        const body = JSON.parse(raw);
        if (typeof body.text !== 'string' || body.text.length > 20_000 || !body.text.trim() || !['en', 'he'].includes(body.lang)) return Response.json({ error: 'Send 1–20,000 characters and an en/he language.' }, { status: 400 });
        return await proxy('/api/find-refs?with_text=0', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: { title: '', body: body.text }, lang: body.lang }) });
      }
      if (request.method === 'GET' && url.pathname === '/api/task') {
        const id = url.searchParams.get('id') || '';
        if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) return Response.json({ error: 'Invalid task ID' }, { status: 400 });
        return await proxy('/api/async/' + id);
      }
      if (request.method === 'GET' && url.pathname === '/api/text') {
        const ref = url.searchParams.get('ref') || '';
        if (!ref || ref.length > 300) return Response.json({ error: 'Invalid reference' }, { status: 400 });
        return await proxy('/api/v3/texts/' + encodeURIComponent(ref) + '?version=english&version=hebrew&return_format=text_only');
      }
      return new Response('Not found', { status: 404 });
    } catch (error) {
      if (error instanceof SyntaxError) return Response.json({ error: 'Invalid JSON' }, { status: 400 });
      return Response.json({ error: 'Could not reach Sefaria. Check your connection and retry.' }, { status: 502 });
    }
  },
});
console.log(`Reactions is ready at http://localhost:${port}`);
