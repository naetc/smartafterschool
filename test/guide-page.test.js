/* 사용 안내(사용안내.html) — 안내가 앱과 어긋나지 않게 지킨다 (2026-12-11).
   예전 사용설명서는 앱이 바뀐 뒤에도 없어진 기능(강제 마감 등)을 안내했다. 안내에 적은 버튼·칸 이름이 앱에 실제로 있는지 본다. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const guide = read('사용안내.html');
const squash = s => s.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/\s+/g, '');
// 공지(updates.js)·튜토리얼에는 없어진 이름도 남을 수 있어 뺀다. 코드의 설명(주석 줄)도 화면에 나오지 않으므로 뺀다.
const app = fs.readdirSync(root).filter(f => f === 'index.html' || (/^app-.*\.js$/.test(f) && f !== 'app-tutorial.js'))
    .map(f => squash(read(f).split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n'))).join('\n');

test('안내에 적은 버튼·칸 이름은 모두 앱에 있다', () => {
    const names = [...new Set([...guide.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<b class="ui">([^<]+)<\/b>/g)].map(m => m[1]))];
    assert.ok(names.length > 30);
    assert.deepEqual(names.filter(n => !app.includes(squash(n))), []);
});

test('안내에 적은 화면 이름은 앱 위쪽 탭과 같다', () => {
    const tabs = [...read('index.html').matchAll(/data-bs-target="#step\d">(\d\. [^<]+)</g)].map(m => m[1]);
    const shown = [...guide.matchAll(/화면: (\d\. [^<]+)</g)].map(m => m[1]);
    assert.deepEqual(shown, tabs.slice(0, 5));
});

test('안내 안의 링크는 모두 가는 곳이 있고, 앱은 새 안내만 가리킨다', () => {
    for (const [, id] of guide.matchAll(/href="#([^"]+)"/g)) assert.ok(guide.includes(`id="${id}"`), id);
    const html = read('index.html');
    assert.ok(html.includes('href="사용안내.html"'));
    assert.ok(!/사용설명서|사용시나리오/.test(html));
    assert.match(read('사용시나리오.html'), /url=사용안내\.html/);
});
