// 빌드된 계산기 HTML에서 공식 납부·조회 링크를 검사한다.
// 세목별 문구는 tests/official-links.test.ts 가, 실제 출력물의 존재·목적지·위치는 이 검사가 맡는다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildOutputFiles } from './build-output-files.mjs';

const registry = readFileSync('src/lib/content-registry.ts', 'utf8');
const sitesBlock = registry.match(/export const OFFICIAL_SITES = \{([\s\S]*?)\} as const;/)?.[1];
assert(sitesBlock, 'OFFICIAL_SITES 를 찾지 못했습니다.');
const sites = Object.fromEntries(
    [...sitesBlock.matchAll(/(\w+): \{ name: '[^']+', url: '([^']+)' \}/g)].map((m) => [m[1], m[2]]),
);
assert.deepEqual(Object.keys(sites).sort(), ['hometax', 'seoulEtax', 'wetax']);
for (const url of Object.values(sites)) {
    const parsed = new URL(url);
    assert.equal(parsed.protocol, 'https:', url);
    assert.equal(parsed.search + parsed.hash, '', `공식 주소에 질의·조각을 싣지 않습니다: ${url}`);
    assert(parsed.hostname.endsWith('.go.kr'), `공공기관 주소가 아닙니다: ${url}`);
}

const slugs = [...readFileSync('src/lib/calculators.ts', 'utf8').matchAll(/^\s+slug: '([^']+)',/gm)].map((m) => m[1]);
assert.equal(slugs.length, 13, `계산기 수가 달라졌습니다(${slugs.length}). 납부처 안내를 함께 점검하세요.`);

/** 고지서로 납부하는 세목 — 상단 한 줄 링크가 있어야 하는 페이지와 그 기관 */
const NOTICE = {
    'comprehensive-real-estate-tax-calculator': ['hometax'],
    'property-tax-calculator': ['wetax', 'seoulEtax'],
    'car-tax-calculator': ['wetax', 'seoulEtax'],
};

const anchors = (html) =>
    [...html.matchAll(/<a\b[^>]*data-official-site="(\w+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({
        tag: m[0],
        site: m[1],
        href: m[0].match(/href="([^"]+)"/)?.[1],
        text: m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(),
    }));

const output = buildOutputFiles();
let bottom = 0;
let top = 0;
for (const slug of slugs) {
    const html = readFileSync(output.file(`${slug}.html`), 'utf8');

    const list = html.match(/<ul[^>]*data-official-links[^>]*>([\s\S]*?)<\/ul>/)?.[1];
    assert(list, `${slug}: 하단 공식 링크 목록이 없습니다.`);
    const links = anchors(list);
    assert(links.length > 0, `${slug}: 하단 공식 링크가 비어 있습니다.`);
    for (const link of [...links, ...anchors(html)]) {
        assert.equal(link.href, sites[link.site], `${slug}: ${link.text} 의 목적지`);
        assert.match(link.tag, /target="_blank"/, `${slug}: ${link.text}`);
        assert.match(link.tag, /rel="noopener noreferrer"/, `${slug}: ${link.text}`);
        assert.match(link.text, /새 탭에서 열림/, `${slug}: 새 탭 안내가 없습니다.`);
    }
    bottom += links.length;

    const notice = html.match(/<p[^>]*data-notice-payment[^>]*>([\s\S]*?)<\/p>/);
    if (NOTICE[slug]) {
        assert(notice, `${slug}: 상단 고지 세액 링크가 없습니다.`);
        assert.deepEqual(anchors(notice[0]).map((a) => a.site), NOTICE[slug], `${slug}: 상단 링크 기관`);
        assert.match(anchors(notice[0])[0].text, /^고지 세액 확인·납부 · (홈택스|위택스)/, slug);
        const firstInput = html.search(/<(input|select)\b/);
        assert(firstInput === -1 || notice.index < firstInput, `${slug}: 상단 링크는 첫 입력칸보다 위에 있어야 합니다.`);
        top += 1;
    } else {
        assert.equal(notice, null, `${slug}: 고지 납부 세목이 아닌데 상단 링크가 있습니다.`);
    }
}
console.log(`[납부처 검사] 계산기 ${slugs.length}개 하단 공식 링크 ${bottom}개·상단 고지 링크 ${top}개 목적지 일치`);
