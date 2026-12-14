import { rewriteHtmlForProxyFrame } from './proxyEngine';

export interface StaticSearchItem {
  title: string;
  url: string;
  snippet: string;
  source: 'Web' | 'Wikipedia' | 'GitHub' | 'Archive';
}

export interface StaticSearchInstantAnswer {
  heading: string;
  abstract: string;
  url: string;
  sourceName: string;
}

export interface StaticSearchPayload {
  instantAnswer: StaticSearchInstantAnswer | null;
  items: StaticSearchItem[];
}

export interface YouTubeTarget {
  kind: 'watch' | 'search' | 'home';
  videoId?: string;
  query?: string;
}

export interface WikipediaTarget {
  lang: string;
  title: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractSearchQueryFromUrl(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    const path = u.pathname.toLowerCase();

    if (
      host.includes('duckduckgo.com') ||
      host.includes('google.') ||
      host.includes('search.brave.com') ||
      host.includes('bing.com') ||
      host.includes('ecosia.org') ||
      host.includes('startpage.com')
    ) {
      const q = (u.searchParams.get('q') || '').trim();
      return q || null;
    }

    if (host.endsWith('wikipedia.org') && (path.includes('special:search') || u.searchParams.has('search'))) {
      const q = (u.searchParams.get('search') || '').trim();
      return q || null;
    }

    return null;
  } catch {
    return null;
  }
}

export function extractYouTubeTarget(rawUrl: string): YouTubeTarget | null {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0] || '';
      if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return { kind: 'watch', videoId: id };
      }
      return { kind: 'home' };
    }

    if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') {
      return null;
    }

    const vParam = (u.searchParams.get('v') || '').trim();
    if (/^[a-zA-Z0-9_-]{6,20}$/.test(vParam)) {
      return { kind: 'watch', videoId: vParam };
    }

    const embedMatch = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{6,20})/i);
    if (embedMatch?.[1]) {
      return { kind: 'watch', videoId: embedMatch[1] };
    }

    const searchQ = (u.searchParams.get('search_query') || '').trim();
    if (searchQ) {
      return { kind: 'search', query: searchQ };
    }

    return { kind: 'home' };
  } catch {
    return null;
  }
}

export function extractWikipediaTarget(rawUrl: string): WikipediaTarget | null {
  try {
    const u = new URL(rawUrl);
    const match = u.hostname.toLowerCase().match(/^([a-z]{2,8})\.m?\.?wikipedia\.org$/i);
    if (!match?.[1]) return null;
    if (!u.pathname.startsWith('/wiki/')) return null;
    const rawTitle = decodeURIComponent(u.pathname.slice('/wiki/'.length)).trim();
    if (!rawTitle || /^special:search$/i.test(rawTitle)) return null;
    return {
      lang: match[1].toLowerCase(),
      title: rawTitle,
    };
  } catch {
    return null;
  }
}

function renderLuxProxyNavBridge(targetUrl: string): string {
  return `<script>
(function() {
  var BASE_URL = ${JSON.stringify(targetUrl)};
  document.addEventListener('click', function(ev) {
    var el = ev.target;
    while (el && el.tagName !== 'A') el = el.parentElement;
    if (!el) return;
    if (el.hasAttribute('data-lux-external')) return;
    var href = el.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
    ev.preventDefault();
    try {
      var resolved = new URL(href, BASE_URL).toString();
      window.parent.postMessage({ type: 'lux-proxy-navigate', url: resolved }, '*');
    } catch (e) {}
  }, true);

  document.addEventListener('submit', function(ev) {
    var form = ev.target;
    if (!form || form.tagName !== 'FORM') return;
    ev.preventDefault();
    var input = form.querySelector('input[name="q"]');
    var q = input ? String(input.value || '').trim() : '';
    if (!q) return;
    var nextUrl = /^https?:\\/\\//i.test(q)
      ? q
      : (/^[^\\s]+\\.[a-z]{2,}(\\/.*)?$/i.test(q) && q.indexOf(' ') === -1)
        ? 'https://' + q
        : 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q);
    window.parent.postMessage({ type: 'lux-proxy-navigate', url: nextUrl }, '*');
  }, true);
})();
</script>`;
}

export function buildStaticSearchResultsHtml(
  query: string,
  payload: StaticSearchPayload,
  options?: {
    sourceUrl?: string;
    engineLabel?: string;
  },
): string {
  const safeQuery = escapeHtml(query);
  const engineLabel = escapeHtml(options?.engineLabel || 'Lux CDN Search');
  const sourceUrl = options?.sourceUrl || `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;

  const instantCard = payload.instantAnswer
    ? `<section class="instant-card">
        <div class="instant-tag">${escapeHtml(payload.instantAnswer.sourceName || 'Instant Answer')}</div>
        <h2>${escapeHtml(payload.instantAnswer.heading)}</h2>
        <p>${escapeHtml(payload.instantAnswer.abstract)}</p>
        ${
          payload.instantAnswer.url
            ? `<a class="result-link" href="${escapeHtml(payload.instantAnswer.url)}">Open Reference &rarr;</a>`
            : ''
        }
      </section>`
    : '';

  const resultCards =
    payload.items.length > 0
      ? payload.items
          .map((item) => {
            let domain = item.url;
            try {
              domain = new URL(item.url).hostname;
            } catch {
              // keep raw
            }
            return `<article class="result-card">
              <div class="result-meta">
                <span class="source-tag">${escapeHtml(item.source)}</span>
                <span class="domain-text">${escapeHtml(domain)}</span>
              </div>
              <h3><a class="result-link" href="${escapeHtml(item.url)}">${escapeHtml(item.title)}</a></h3>
              ${item.snippet ? `<p class="snippet">${escapeHtml(item.snippet)}</p>` : ''}
              <div class="result-actions">
                <a class="action-link" href="${escapeHtml(item.url)}">Open in Lux</a>
                <a class="action-link secondary" data-lux-external="1" target="_blank" rel="noopener noreferrer" href="${escapeHtml(item.url)}">New Tab</a>
              </div>
            </article>`;
          })
          .join('\n')
      : !query.trim()
        ? `<section class="instant-card">
            <div class="instant-tag">Lux Search</div>
            <h2>What would you like to find?</h2>
            <p>Search Wikipedia, GitHub, Hacker News, Internet Archive and DuckDuckGo. Google results are unavailable in static mode.</p>
          </section>`
      : `<div class="empty-card">
          <p>No direct indexed results were returned for <strong>${safeQuery}</strong>.</p>
          <p class="muted">Try another query above or launch directly in a new tab.</p>
        </div>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="referrer" content="no-referrer" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeQuery} — ${engineLabel}</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: radial-gradient(circle at top, #151228 0%, #07070d 55%, #040407 100%);
      color: #f4f4fb;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      padding: 20px 18px 40px;
    }
    .shell { max-width: 880px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
    .topbar {
      display: flex; flex-wrap: wrap; align-items: center; gap: 10px;
      padding: 12px 14px; border-radius: 14px;
      background: rgba(14, 14, 24, 0.85); border: 1px solid rgba(255,255,255,0.09);
    }
    .brand { font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #c084fc; }
    .search-form { flex: 1; min-width: 220px; display: flex; gap: 8px; }
    .search-input {
      flex: 1; height: 38px; border-radius: 10px; padding: 0 12px;
      background: rgba(0,0,0,0.55); border: 1px solid rgba(255,255,255,0.12);
      color: #fff; font-size: 14px; outline: none;
    }
    .search-input:focus { border-color: rgba(192,132,252,0.7); }
    .search-btn {
      height: 38px; padding: 0 16px; border-radius: 10px; border: 0; cursor: pointer;
      background: linear-gradient(135deg, #9333ea, #7e22ce); color: #fff; font-weight: 600; font-size: 13px;
    }
    .quick-links { display: flex; flex-wrap: wrap; gap: 8px; font-size: 12px; }
    .quick-chip {
      padding: 5px 10px; border-radius: 9px; text-decoration: none;
      color: #d8d4ee; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.09);
    }
    .quick-chip:hover { background: rgba(168,85,247,0.18); color: #fff; }
    .instant-card, .result-card, .empty-card {
      padding: 16px 18px; border-radius: 14px;
      background: rgba(15, 15, 25, 0.78); border: 1px solid rgba(255,255,255,0.085);
    }
    .instant-card { border-color: rgba(192,132,252,0.32); background: rgba(34, 21, 56, 0.35); }
    .instant-tag, .source-tag {
      display: inline-block; font-size: 10.5px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;
      padding: 2px 7px; border-radius: 6px; background: rgba(168,85,247,0.2); color: #e9d5ff;
    }
    .instant-card h2 { margin: 8px 0 6px; font-size: 18px; }
    .instant-card p { margin: 0 0 10px; font-size: 13.5px; line-height: 1.55; color: #d5d2e6; }
    .result-meta { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
    .domain-text { font-size: 11.5px; color: #9c96b8; font-family: ui-monospace, monospace; }
    .result-card h3 { margin: 0 0 6px; font-size: 16px; line-height: 1.35; }
    .result-link { color: #d8b4fe; text-decoration: none; }
    .result-link:hover { text-decoration: underline; color: #f3e8ff; }
    .snippet { margin: 0 0 10px; font-size: 13px; line-height: 1.5; color: #bbb5d4; }
    .result-actions { display: flex; gap: 10px; font-size: 12px; }
    .action-link { color: #c084fc; text-decoration: none; font-weight: 600; }
    .action-link.secondary { color: #9c96b8; font-weight: 500; }
    .muted { color: #9c96b8; font-size: 13px; }
  </style>
</head>
<body>
  <main class="shell">
    <div class="topbar">
      <span class="brand">${engineLabel}</span>
      <form class="search-form" action="${escapeHtml(sourceUrl)}">
        <input class="search-input" type="text" name="q" value="${safeQuery}" placeholder="Search web or enter URL..." />
        <button class="search-btn" type="submit">Search</button>
      </form>
    </div>
    <div class="quick-links" style="display:${query.trim() ? 'flex' : 'none'}">
      <a class="quick-chip" href="https://en.wikipedia.org/wiki/${encodeURIComponent(query.replace(/\s+/g, '_'))}">Wikipedia Article</a>
      <a class="quick-chip" data-lux-external="1" target="_blank" rel="noopener noreferrer" href="https://duckduckgo.com/?q=${encodeURIComponent(query)}">DuckDuckGo External</a>
      <a class="quick-chip" data-lux-external="1" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q=${encodeURIComponent(query)}">Google External</a>
    </div>
    ${instantCard}
    ${resultCards}
  </main>
  ${renderLuxProxyNavBridge(sourceUrl)}
</body>
</html>`;
}

export function buildYouTubeStaticHtml(
  target: YouTubeTarget,
  items: StaticSearchItem[] = [],
): string {
  const safeQuery = escapeHtml(target.query || '');
  const embedPlayer = target.videoId
    ? `<div class="player-wrap">
        <iframe
          src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(target.videoId)}?autoplay=1&rel=0&modestbranding=1"
          title="YouTube Player"
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
          allowfullscreen
          referrerpolicy="strict-origin-when-cross-origin"
        ></iframe>
      </div>
      <div class="meta-bar">
        <span>Playing YouTube ID: <code>${escapeHtml(target.videoId)}</code> (No-Cookie CDN Embed)</span>
        <a data-lux-external="1" target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/watch?v=${encodeURIComponent(target.videoId)}">Open on YouTube &rarr;</a>
      </div>`
    : '';

  const listHtml =
    items.length > 0
      ? items
          .map(
            (item) => `<article class="card">
              <div class="tag">${escapeHtml(item.source)}</div>
              <h3><a href="${escapeHtml(item.url)}">${escapeHtml(item.title)}</a></h3>
              ${item.snippet ? `<p>${escapeHtml(item.snippet)}</p>` : ''}
            </article>`,
          )
          .join('\n')
      : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>YouTube CDN Player${safeQuery ? ` — ${safeQuery}` : ''}</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh;
      background: #07070c; color: #f5f5fa;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      padding: 18px;
    }
    .shell { max-width: 960px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
    .bar {
      display: flex; flex-wrap: wrap; align-items: center; gap: 10px;
      padding: 12px 14px; border-radius: 14px;
      background: rgba(18, 16, 26, 0.9); border: 1px solid rgba(255,255,255,0.1);
    }
    .badge { color: #f87171; font-weight: 800; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; }
    form { flex: 1; min-width: 220px; display: flex; gap: 8px; }
    input {
      flex: 1; height: 36px; border-radius: 9px; padding: 0 12px;
      background: #040407; border: 1px solid rgba(255,255,255,0.14); color: #fff; font-size: 13px;
    }
    button {
      height: 36px; padding: 0 14px; border-radius: 9px; border: 0; cursor: pointer;
      background: #e11d48; color: #fff; font-weight: 600; font-size: 12.5px;
    }
    .player-wrap {
      position: relative; width: 100%; aspect-ratio: 16 / 9; border-radius: 16px; overflow: hidden;
      border: 1px solid rgba(255,255,255,0.12); background: #000;
    }
    .player-wrap iframe { width: 100%; height: 100%; border: 0; display: block; }
    .meta-bar {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px;
      font-size: 12.5px; color: #b8b3d1; padding: 4px 2px;
    }
    .meta-bar a, .card a { color: #f9a8d4; text-decoration: none; font-weight: 600; }
    .meta-bar a:hover, .card a:hover { text-decoration: underline; }
    .card {
      padding: 14px 16px; border-radius: 12px;
      background: rgba(16, 16, 24, 0.85); border: 1px solid rgba(255,255,255,0.08);
    }
    .tag { font-size: 10.5px; text-transform: uppercase; color: #fca5a5; font-weight: 700; margin-bottom: 4px; }
    .card h3 { margin: 0 0 4px; font-size: 15px; }
    .card p { margin: 0; font-size: 13px; color: #b6b1cf; }
  </style>
</head>
<body>
  <main class="shell">
    <div class="bar">
      <span class="badge">YouTube Direct CDN</span>
      <form>
        <input type="text" name="q" value="${safeQuery}" placeholder="Paste YouTube watch URL or search topics..." />
        <button type="submit">Go</button>
      </form>
      <a class="badge" style="text-decoration:none;color:#d8d4ee;" data-lux-external="1" target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/${target.query ? `results?search_query=${encodeURIComponent(target.query)}` : ''}">Open Full YouTube &rarr;</a>
    </div>
    ${embedPlayer}
    ${
      !embedPlayer
        ? `<div class="card">
            <h3>${safeQuery ? `Archive & Web Video Results for "${safeQuery}"` : 'Paste any YouTube video URL above to stream directly in CDN mode'}</h3>
            <p>Or click any open-archive film / web result below, or open full YouTube in a new tab.</p>
          </div>`
        : ''
    }
    ${listHtml}
  </main>
  <script>
  (function() {
    document.addEventListener('click', function(ev) {
      var el = ev.target;
      while (el && el.tagName !== 'A') el = el.parentElement;
      if (!el || el.hasAttribute('data-lux-external')) return;
      var href = el.getAttribute('href');
      if (!href || href.startsWith('#')) return;
      ev.preventDefault();
      window.parent.postMessage({ type: 'lux-proxy-navigate', url: href }, '*');
    }, true);
    document.addEventListener('submit', function(ev) {
      ev.preventDefault();
      var form = ev.target;
      var input = form && form.querySelector('input[name="q"]');
      var q = input ? String(input.value || '').trim() : '';
      if (!q) return;
      var nextUrl = /^https?:\\/\\//i.test(q)
        ? q
        : 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
      window.parent.postMessage({ type: 'lux-proxy-navigate', url: nextUrl }, '*');
    }, true);
  })();
  </script>
</body>
</html>`;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 3500, signal?: AbortSignal): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: signal ? AbortSignal.any([signal, ctrl.signal]) : ctrl.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function queryCorsNativeSearch(query: string, signal?: AbortSignal): Promise<StaticSearchPayload> {
  const trimmed = query.trim();
  if (!trimmed) return { instantAnswer: null, items: [] };

  const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(trimmed)}&srlimit=6&format=json&origin=*`;
  const hnUrl = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(trimmed)}&hitsPerPage=6`;
  const ghUrl = `https://api.github.com/search/repositories?q=${encodeURIComponent(trimmed)}&per_page=4`;
  const archiveUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(trimmed)}&fl[]=identifier,title,description,mediatype&rows=4&output=json`;
  const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(trimmed)}&format=json&no_html=1&skip_disambig=1`;

  const [wikiData, hnData, ghData, archiveData, ddgData] = await Promise.all([
    fetchJsonWithTimeout<{
      query?: { search?: Array<{ title?: string; snippet?: string }> };
    }>(wikiUrl, 1800, signal),
    fetchJsonWithTimeout<{
      hits?: Array<{ title?: string; url?: string; objectID?: string; author?: string; num_comments?: number }>;
    }>(hnUrl, 1800, signal),
    fetchJsonWithTimeout<{
      items?: Array<{ full_name?: string; html_url?: string; description?: string }>;
    }>(ghUrl, 1800, signal),
    fetchJsonWithTimeout<{
      response?: { docs?: Array<{ identifier?: string; title?: string; description?: string | string[] }> };
    }>(archiveUrl, 1800, signal),
    fetchJsonWithTimeout<{
      Heading?: string;
      AbstractText?: string;
      AbstractURL?: string;
      AbstractSource?: string;
    }>(ddgUrl, 1800, signal),
  ]);

  const instantAnswer: StaticSearchInstantAnswer | null =
    ddgData?.AbstractText && ddgData.Heading
      ? {
          heading: ddgData.Heading,
          abstract: ddgData.AbstractText,
          url: ddgData.AbstractURL || '',
          sourceName: ddgData.AbstractSource || 'Instant Answer',
        }
      : null;

  const items: StaticSearchItem[] = [];
  const seen = new Set<string>();
  const pushUnique = (item: StaticSearchItem) => {
    if (!item.url || seen.has(item.url)) return;
    seen.add(item.url);
    items.push(item);
  };

  const wikiItems: StaticSearchItem[] = [];
  for (const w of wikiData?.query?.search ?? []) {
    if (!w.title) continue;
    wikiItems.push({
      title: w.title,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(w.title.replace(/ /g, '_'))}`,
      snippet: stripHtmlTags(w.snippet || ''),
      source: 'Wikipedia',
    });
  }

  const webItems: StaticSearchItem[] = [];
  for (const h of hnData?.hits ?? []) {
    if (!h.title || !h.url || !/^https?:\/\//i.test(h.url)) continue;
    webItems.push({
      title: h.title,
      url: h.url,
      snippet: `Web article${h.author ? ` · shared by ${h.author}` : ''}`,
      source: 'Web',
    });
  }

  const ghItems: StaticSearchItem[] = [];
  for (const g of ghData?.items ?? []) {
    if (!g.full_name || !g.html_url) continue;
    ghItems.push({
      title: g.full_name,
      url: g.html_url,
      snippet: g.description || 'GitHub repository',
      source: 'GitHub',
    });
  }

  const archiveItems: StaticSearchItem[] = [];
  for (const a of archiveData?.response?.docs ?? []) {
    if (!a.identifier) continue;
    const rawDesc = Array.isArray(a.description) ? a.description[0] : a.description;
    archiveItems.push({
      title: String(a.title || a.identifier),
      url: `https://archive.org/details/${encodeURIComponent(a.identifier)}`,
      snippet: stripHtmlTags(String(rawDesc || 'Internet Archive collection item')).slice(0, 220),
      source: 'Archive',
    });
  }

  const interleaved = [
    ...wikiItems.slice(0, 2),
    ...webItems.slice(0, 3),
    ...ghItems.slice(0, 2),
    ...archiveItems.slice(0, 2),
    ...wikiItems.slice(2),
    ...webItems.slice(3),
    ...ghItems.slice(2),
    ...archiveItems.slice(2),
  ];
  for (const item of interleaved) {
    pushUnique(item);
  }

  return { instantAnswer, items };
}

export async function fetchStaticWebSearchHtml(query: string, sourceUrl: string, signal?: AbortSignal): Promise<string> {
  const payload = await queryCorsNativeSearch(query, signal);
  return buildStaticSearchResultsHtml(query, payload, {
    sourceUrl,
    engineLabel: 'Lux CDN Search',
  });
}

export async function fetchStaticWikipediaHtml(
  lang: string,
  title: string,
  originalUrl: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3800);
  try {
    const apiUrl = `https://${encodeURIComponent(lang)}.wikipedia.org/api/rest_v1/page/html/${encodeURIComponent(title)}`;
    const res = await fetch(apiUrl, { signal: signal ? AbortSignal.any([signal, ctrl.signal]) : ctrl.signal });
    if (!res.ok) return null;
    const rawHtml = await res.text();
    if (!rawHtml.trim()) return null;

    const styled = rawHtml.includes('</head>')
      ? rawHtml.replace(
          '</head>',
          `<style>body{background:#0b0b12!important;color:#eef0f8!important;max-width:920px;margin:0 auto;padding:20px 24px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;line-height:1.6;} a{color:#c084fc!important;} table,infobox{background:#141420!important;color:#eef0f8!important;border-color:rgba(255,255,255,0.14)!important;}</style></head>`,
        )
      : rawHtml;

    return rewriteHtmlForProxyFrame(styled, originalUrl);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
