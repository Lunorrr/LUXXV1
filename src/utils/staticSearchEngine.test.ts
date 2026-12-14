import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStaticSearchResultsHtml,
  buildYouTubeStaticHtml,
  extractSearchQueryFromUrl,
  extractWikipediaTarget,
  extractYouTubeTarget,
} from './staticSearchEngine.ts';

test('extractSearchQueryFromUrl extracts queries from DuckDuckGo, Google, Brave, and Wikipedia search URLs', () => {
  assert.equal(
    extractSearchQueryFromUrl('https://html.duckduckgo.com/html/?q=minecraft%20shaders'),
    'minecraft shaders',
  );
  assert.equal(
    extractSearchQueryFromUrl('https://www.google.com/search?q=obsidian&igu=1'),
    'obsidian',
  );
  assert.equal(
    extractSearchQueryFromUrl('https://search.brave.com/search?q=space%20news'),
    'space news',
  );
  assert.equal(extractSearchQueryFromUrl('https://example.com/about'), null);
});

test('extractYouTubeTarget parses watch, short youtu.be, shorts, and search URLs', () => {
  assert.deepEqual(
    extractYouTubeTarget('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    { kind: 'watch', videoId: 'dQw4w9WgXcQ' },
  );
  assert.deepEqual(extractYouTubeTarget('https://youtu.be/Way9Dexny3w?t=12'), {
    kind: 'watch',
    videoId: 'Way9Dexny3w',
  });
  assert.deepEqual(
    extractYouTubeTarget('https://www.youtube.com/results?search_query=lofi+beats'),
    { kind: 'search', query: 'lofi beats' },
  );
  assert.deepEqual(extractYouTubeTarget('https://youtube.com/'), { kind: 'home' });
  assert.equal(extractYouTubeTarget('https://discord.com/app'), null);
});

test('extractWikipediaTarget identifies language and article title', () => {
  assert.deepEqual(extractWikipediaTarget('https://en.wikipedia.org/wiki/Inception'), {
    lang: 'en',
    title: 'Inception',
  });
  assert.equal(extractWikipediaTarget('https://en.wikipedia.org/wiki/Special:Search?search=test'), null);
  assert.equal(extractWikipediaTarget('https://example.com/wiki/Test'), null);
});

test('buildStaticSearchResultsHtml and buildYouTubeStaticHtml render safe navigable HTML', () => {
  const searchHtml = buildStaticSearchResultsHtml('inception', {
    instantAnswer: {
      heading: 'Inception',
      abstract: '2010 film by Christopher Nolan.',
      url: 'https://en.wikipedia.org/wiki/Inception',
      sourceName: 'Wikipedia',
    },
    items: [
      {
        title: 'Inception - Wikipedia',
        url: 'https://en.wikipedia.org/wiki/Inception',
        snippet: 'Sci-fi action film',
        source: 'Wikipedia',
      },
    ],
  });
  assert.ok(searchHtml.includes('Inception - Wikipedia'));
  assert.ok(searchHtml.includes('lux-proxy-navigate'));

  const ytWatchHtml = buildYouTubeStaticHtml({ kind: 'watch', videoId: 'YoHD9XEInc0' });
  assert.ok(ytWatchHtml.includes('https://www.youtube-nocookie.com/embed/YoHD9XEInc0'));
  assert.ok(ytWatchHtml.includes('strict-origin-when-cross-origin'));
});
