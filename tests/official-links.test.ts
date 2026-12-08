import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CALCULATORS, type CalculatorSlug } from '../src/lib/calculators.ts';
import { CALCULATOR_META, OFFICIAL_SITES } from '../src/lib/content-registry.ts';
import { load } from './render-support.mjs';

const slugs = CALCULATORS.map((c) => c.slug);
const sitesOf = (slug: CalculatorSlug) => CALCULATOR_META[slug].confirmation.links.map((link) => link.site);
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('계산기 13개 모두 세목별 확인 문구와 공식 링크를 갖는다', () => {
  assert.equal(slugs.length, 13);
  for (const slug of slugs) {
    const { confirmation } = CALCULATOR_META[slug];
    assert.ok(confirmation.text.length > 0, slug);
    assert.ok(confirmation.links.length > 0, slug);
    assert.equal(new Set(confirmation.links.map((link) => link.label)).size, confirmation.links.length, slug);
  }
});

test('지방세 계산기는 홈택스로, 고지 국세는 위택스로 안내하지 않는다', () => {
  // 재산세가 공통 기본값 때문에 홈택스로 안내되던 문제의 회귀 검사
  for (const slug of ['property-tax-calculator', 'car-tax-calculator'] as const) {
    assert.deepEqual(sitesOf(slug), ['wetax', 'seoulEtax'], slug);
    assert.doesNotMatch(CALCULATOR_META[slug].confirmation.text, /홈택스/, slug);
    assert.match(CALCULATOR_META[slug].confirmation.text, /고지서의 금액/, slug);
  }
  // 종부세와 함께 고지되는 농어촌특별세도 국세다
  assert.deepEqual(sitesOf('comprehensive-real-estate-tax-calculator'), ['hometax']);
  assert.match(CALCULATOR_META['comprehensive-real-estate-tax-calculator'].confirmation.text, /농어촌특별세는 모두 국세/);
});

test('종합소득세·양도소득세는 국세와 개인지방소득세의 납부처를 구분한다', () => {
  for (const slug of ['income-tax-calculator', 'capital-gains-tax-calculator'] as const) {
    assert.deepEqual(sitesOf(slug), ['hometax', 'wetax'], slug);
    const [national, local] = CALCULATOR_META[slug].confirmation.links;
    assert.match(national.label, /소득세 신고·납부 · 홈택스$/, slug);
    assert.equal(local.label, '개인지방소득세 신고·납부 · 위택스', slug);
    assert.match(CALCULATOR_META[slug].confirmation.text, /신고서의 금액/, slug);
  }
});

test('근로자·프리랜서 화면은 납부가 아니라 확인 용도로 안내한다', () => {
  for (const slug of ['freelancer-tax-calculator', 'withholding-calculator', 'year-end-tax-calculator', 'tax-free-income-calculator'] as const) {
    for (const link of CALCULATOR_META[slug].confirmation.links) {
      assert.match(link.label, /확인/, `${slug}: ${link.label}`);
      assert.doesNotMatch(link.label, /납부/, `${slug}: ${link.label}`);
    }
  }
  assert.match(CALCULATOR_META['freelancer-tax-calculator'].confirmation.text, /다시 내는 세금이 아닙니다/);
  assert.match(CALCULATOR_META['withholding-calculator'].confirmation.text, /회사가 급여에서 원천징수해 대신 납부/);
});

test('상단 고지 세액 링크는 종부세·재산세·자동차세에만 있다', () => {
  const withNotice = slugs.filter((slug) => CALCULATOR_META[slug].noticePayment);
  assert.deepEqual([...withNotice].sort(), ['car-tax-calculator', 'comprehensive-real-estate-tax-calculator', 'property-tax-calculator']);
  assert.equal(CALCULATOR_META['comprehensive-real-estate-tax-calculator'].noticePayment?.link.label, '고지 세액 확인·납부 · 홈택스');
  assert.equal(CALCULATOR_META['comprehensive-real-estate-tax-calculator'].noticePayment?.seoul, undefined);
  for (const slug of ['property-tax-calculator', 'car-tax-calculator'] as const) {
    assert.equal(CALCULATOR_META[slug].noticePayment?.link.label, '고지 세액 확인·납부 · 위택스', slug);
    assert.equal(CALCULATOR_META[slug].noticePayment?.seoul?.site, 'seoulEtax', slug);
  }
});

test('공식 주소는 기관 대표 주소만 쓰고 입력값을 실을 자리가 없다', () => {
  for (const { url } of Object.values(OFFICIAL_SITES)) {
    const parsed = new URL(url);
    assert.equal(parsed.protocol, 'https:');
    assert.equal(parsed.pathname + parsed.search + parsed.hash, '/', url);
  }
});

test('하단 근거 표시가 13개 계산기의 문구와 링크를 실제로 렌더한다', () => {
  const { default: SourceNote } = load('src/components/SourceNote.tsx');
  for (const slug of slugs) {
    const html = renderToStaticMarkup(createElement(SourceNote, { calculator: slug }));
    assert.ok(text(html).includes(CALCULATOR_META[slug].confirmation.text), slug);
    for (const link of CALCULATOR_META[slug].confirmation.links) {
      const anchor = html.match(new RegExp(`<a[^>]*data-official-site="${link.site}"[^>]*>${link.label}`))?.[0];
      assert.ok(anchor, `${slug}: ${link.label}`);
      assert.ok(anchor.includes(`href="${OFFICIAL_SITES[link.site].url}"`), `${slug}: ${link.label}`);
      assert.ok(anchor.includes('target="_blank"'), `${slug}: ${link.label}`);
    }
    assert.match(html, /새 탭에서 열림/, slug);
  }
});

test('상단 링크는 한 줄 문단이고 없는 세목에서는 아무것도 렌더하지 않는다', () => {
  const { default: NoticePaymentLink } = load('src/components/NoticePaymentLink.tsx');
  const render = (slug: CalculatorSlug) => renderToStaticMarkup(createElement(NoticePaymentLink, { calculator: slug }));
  assert.equal(render('income-tax-calculator'), '');
  const cret = render('comprehensive-real-estate-tax-calculator');
  assert.match(cret, /^<p data-notice-payment/);
  assert.match(text(cret), /고지서를 받았다면 고지 세액 확인·납부 · 홈택스/);
  assert.doesNotMatch(cret, /이택스|위택스/);
  for (const slug of ['property-tax-calculator', 'car-tax-calculator'] as const) {
    assert.match(text(render(slug)), /고지 세액 확인·납부 · 위택스.*서울시가 부과한 지방세는 서울시 이택스/, slug);
  }
});
