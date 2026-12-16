import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('index.html contains the required document metadata', async () => {
  const html = await read('index.html');
  assert.match(html, /<html lang="ru">/);
  assert.match(html, /<meta name="viewport"/);
  assert.match(html, /class="skip-link"/);
  assert.match(html, /id="catalog"/);
});

test('the catalog entry point is connected to the API module', async () => {
  const html = await read('index.html');
  assert.match(html, /src="\/src\/catalog\.js"/);
  const api = await read('src/api.js');
  assert.match(api, /\/v1/);
  assert.match(api, /fetch/);
});

test('the stylesheet defines the BookBox palette', async () => {
  const css = await read('src/catalog.css');
  for (const value of ['#F7F4EE', '#2F5D62', '#B08D57', '#1F2937']) {
    assert.ok(css.toUpperCase().includes(value.toUpperCase()), `missing ${value}`);
  }
});
