import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcPropertyTax, calcPropertyTax2027 } from '../src/app/property-tax-calculator/calc.ts';
import { propertyTax2027 } from '../src/app/property-tax-calculator/calc2027.ts';
import { calculateCret2027 } from '../src/lib/tax/rules/comprehensive-real-estate-2027.ts';
import { TAX_SCHEDULE } from '../src/lib/tax-calendar.ts';
import { inspectCopy } from '../scripts/ui-copy-checks.mjs';
import { load, uiHarness } from './render-support.mjs';

// 기대값은 조문에서 손으로 계산했다.
//   5억 × 60% = 3억 → 표준 195,000 + 1.5억 × 0.25% = 570,000 / 특례 120,000 + 1.5억 × 0.2% = 420,000
//   도시지역분 3억 × 0.14% = 420,000, 지방교육세 = 본세 × 20%
const EOK = 100_000_000;
const whole = { isSingleHome: true, applyUrbanArea: true };
const total = (n: { annualTotal: number }) => Math.round(n.annualTotal);
const near = (actual: number, expected: number) => assert.equal(Math.round(actual), expected);

test('2027년 1세대 1주택: 공포된 법령은 60%·표준세율, 특례가 이어질 때를 따로 계산한다', () => {
    const r = propertyTax2027({ ...whole, publishedPrice: 5 * EOK });
    assert.equal(r.result.fmvRatio, 0.6);
    assert.equal(r.result.rateType, '일반세율');
    near(r.result.baseTax, 570_000); near(r.result.urbanTax, 420_000); near(r.result.eduTax, 114_000);
    assert.equal(total(r.result), 1_104_000);
    assert.deepEqual(r.ifExtended.map((s) => [s.label, total(s.result)]), [
        ['특례세율만 이어지면', 924_000],
        ['특례세율과 43~45% 비율이 모두 이어지면', 620_000],
    ]);
    // 두 특례가 모두 이어지면 2026년과 같은 금액이다
    assert.equal(total(calcPropertyTax({ ...whole, publishedPrice: 5 * EOK })), 620_000);
});

test('2027년 경계: 9억원까지는 두 특례, 9억원을 넘으면 비율 특례만 미확정이다', () => {
    const at = propertyTax2027({ ...whole, publishedPrice: 9 * EOK });
    assert.deepEqual(at.pending, ['specialRate', 'singleHomeRatio']);
    assert.deepEqual([total(at.result), ...at.ifExtended.map((s) => total(s.result))], [2_592_000, 2_268_000, 1_512_000]);
    const over = propertyTax2027({ ...whole, publishedPrice: 9 * EOK + 1 });
    assert.deepEqual(over.pending, ['singleHomeRatio']);
    assert.deepEqual(over.ifExtended.map((s) => s.label), ['43~45% 비율이 이어지면']);
    const twelve = propertyTax2027({ ...whole, publishedPrice: 12 * EOK });
    assert.deepEqual([total(twelve.result), total(twelve.ifExtended[0].result)], [3_708_000, 2_592_000]);
});

test('2027년 다주택은 조건부가 아니고 2026년과 같은 금액이다', () => {
    for (const eok of [1, 3, 5, 6, 9, 12, 30, 100]) {
        const input = { publishedPrice: eok * EOK, isSingleHome: false, applyUrbanArea: true };
        const r = propertyTax2027(input);
        assert.deepEqual(r.ifExtended, []);
        assert.deepEqual(r.pending, []);
        assert.deepEqual(r.result, calcPropertyTax(input));
    }
});

test('2027년 세부담상한: 특례세율이 없으면 전년도 과세표준에 표준세율을 적용해 비교한다 (영 제118조 제3호)', () => {
    // 2026년: 5억 × 44% = 2.2억 → 고지 본세 260,000(특례세율), 표준세율로는 195,000 + 7천만 × 0.25% = 370,000
    const prev = { prevYearBaseTax: 260_000, prevYearUrbanTax: 308_000, prevYearTaxBase: 220_000_000 };
    const r = propertyTax2027({ ...whole, publishedPrice: 5 * EOK, ...prev });
    near(r.result.baseTax, 407_000); // 370,000 × 110%
    near(r.result.urbanTax, 338_800);
    assert.equal(total(r.result), 827_200);
    assert.deepEqual(r.ifExtended.map((s) => total(s.result)), [682_000, 620_000]);
    // 고지 본세 260,000 × 110% = 286,000 을 상한으로 쓰면 안 된다. 과세표준을 모르면 본세 상한을 검토하지 않는다.
    const unknown = propertyTax2027({ ...whole, publishedPrice: 5 * EOK, ...prev, prevYearTaxBase: null });
    near(unknown.result.baseTax, 570_000);
    assert.equal(unknown.needsPrevTaxBase, true);
    // 전년도에 특례세율이었다가 9억원을 넘은 주택은 고지된 세액으로 비교한다 (영 제118조 제4호)
    const over = propertyTax2027({ ...whole, publishedPrice: 950_000_000, prevYearBaseTax: 1_000_000 });
    assert.equal(over.needsPrevTaxBase, false);
    near(over.result.baseTax, 1_300_000);
});

test('개정이 공포되면 플래그만으로 기준 금액과 미확정 목록이 함께 바뀐다', () => {
    const input = { ...whole, publishedPrice: 5 * EOK };
    const rate = propertyTax2027(input, { specialRate: true, singleHomeRatio: false });
    assert.equal(total(rate.result), 924_000);
    assert.deepEqual(rate.pending, ['singleHomeRatio']);
    assert.deepEqual(rate.ifExtended.map((s) => total(s.result)), [620_000]);
    const both = propertyTax2027(input, { specialRate: true, singleHomeRatio: true });
    assert.equal(total(both.result), 620_000);
    assert.deepEqual([both.ifExtended, both.pending], [[], []]);
});

test('종합부동산세 2027년 추정 재산세 본세는 재산세 계산기의 본세와 같다 (도시지역분·지방교육세 제외)', () => {
    for (const price of [15 * EOK, 20 * EOK, 30 * EOK, 100 * EOK]) {
        const rules = { specialRate: false, singleHomeRatio: false };
        const tax = calcPropertyTax2027({ ...whole, publishedPrice: price }, rules);
        const r = calculateCret2027({ ownership: 'oneHouse', publishedPrice: price, houseCount: 1, fairMarketPercent: 70, self: { resident: true } } as never);
        assert.ok(r.ok);
        assert.equal(r.self.propertyTax.levied, Math.round(tax.baseTax));
        assert.ok(tax.annualTotal > tax.baseTax);
    }
});

test('세금 달력: 7월 재산세에 2027년 토요일 기한을 안내한다', () => {
    assert.equal(new Date('2027-07-31T00:00:00Z').getUTCDay(), 6);
    assert.equal(new Date('2027-08-02T00:00:00Z').getUTCDay(), 1);
    assert.equal(new Date('2027-09-30T00:00:00Z').getUTCDay(), 4);
    const july = TAX_SCHEDULE.find((s) => s.title.startsWith('재산세 납부 (주택 1/2'))!;
    assert.match(july.summary, /2027년은 7월 31일이 토요일이어서 8월 2일\(월\)까지/);
});

function screen(initialDate: string) {
    const { default: C } = load('src/app/property-tax-calculator/PropertyTaxCalculatorClient.tsx');
    const view = uiHarness(C, { initialDate });
    type N = { type: unknown; props: Record<string, never> & { onClick: () => void; onChange: (e: unknown) => void } };
    const nodes = () => view.nodes() as N[];
    const label = (n: N) => renderText(n.props.children);
    const renderText = (c: unknown): string => Array.isArray(c) ? c.map(renderText).join('') : typeof c === 'object' && c ? renderText((c as { props?: { children?: unknown } }).props?.children) : c === null || c === undefined || typeof c === 'boolean' ? '' : String(c);
    return {
        view,
        // 맨 아래 근거 표시에는 두 해의 적용 기준이 함께 적혀 있어 결과 화면만 본다
        text: () => view.html().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').split('최근 점검일')[0],
        button: (name: string) => nodes().find((n) => n.type === 'button' && label(n).includes(name)),
        price: (v: string) => nodes().find((n) => String(n.props.placeholder ?? '').startsWith('예)'))!.props.onChange({ target: { value: v } }),
        priceValue: () => String(nodes().find((n) => String(n.props.placeholder ?? '').startsWith('예)'))!.props.value),
        check: (id: string, v: boolean) => nodes().find((n) => n.props.id === id)!.props.onChange({ target: { checked: v } }),
        prev: (index: number, v: string) => nodes().filter((n) => n.props.placeholder === '원' as never)[index].props.onChange({ target: { value: v } }),
        ceiling: () => nodes().find((n) => n.type === 'input' && (n.props as { type?: string }).type === 'checkbox' && n.props.id !== 'autoYear')!.props.onChange({ target: { checked: true } }),
    };
}

test('화면: 한국시간 올해로 시작하고, 연도마다 입력을 따로 두며, 가져올 때 전년도 세액은 빼고 옮긴다', () => {
    const s = screen('2026-12-31');
    assert.equal(s.button('2026년')!.props['aria-pressed'], true);
    s.price('500000000');
    assert.match(s.text(), /연간 예상 세액 620,000원/);
    assert.match(s.text(), /2026년 7월 예상 납부액/);
    assert.doesNotMatch(s.text(), /조건부/);
    s.button('2027년')!.props.onClick();
    assert.equal(s.priceValue(), '');
    s.button('2026년 입력 가져오기')!.props.onClick();
    const t = s.text();
    assert.match(t, /연간 예상 세액 1,104,000원/);
    assert.match(t, /2027년 7월 예상 납부액 552,000원/);
    assert.match(t, /2027년 조건부 예상액/);
    assert.match(t, /특례세율만 이어지면 연간 924,000원/);
    assert.match(t, /모두 이어지면 연간 620,000원/);
    assert.match(t, /7월 16일 ~ 8월 2일/);
    inspectCopy(s.view.html(), '재산세 2027년 결과');
    s.price('700000000');
    s.button('2026년')!.props.onClick();
    assert.equal(s.priceValue(), '500,000,000');
    assert.match(s.text(), /연간 예상 세액 620,000원/);
});

test('화면: 2027년에 다주택이면 조건부 안내가 없고, 상한 입력에서는 1주택 9억원 이하일 때만 전년도 과세표준을 묻는다', () => {
    const s = screen('2027-01-01');
    assert.equal(s.button('2027년')!.props['aria-pressed'], true);
    s.price('500000000');
    s.ceiling();
    assert.match(s.text(), /전년도\(2026년\) 과세표준/);
    assert.match(s.text(), /본세에는 세부담상한을 적용하지 않았습니다/);
    s.price('900000001');
    assert.doesNotMatch(s.text(), /전년도\(2026년\) 과세표준/);
    s.price('500000000');
    s.button('1세대 1주택')!.props.onClick();
    assert.doesNotMatch(s.text(), /조건부|전년도\(2026년\) 과세표준/);
    assert.match(s.text(), /연간 예상 세액 1,104,000원/);
});

test('화면: 확인하지 않은 2028년에는 결과를 내지 않고, 연도를 고르면 계산한다', () => {
    const s = screen('2028-01-01');
    s.price('500000000');
    assert.match(s.text(), /2028년 재산세 기준은 아직 확인하지 않아 계산하지 않습니다/);
    assert.doesNotMatch(s.text(), /연간 예상 세액/);
    s.button('2027년')!.props.onClick();
    s.price('500000000');
    assert.match(s.text(), /연간 예상 세액 1,104,000원/);
});

test('종합부동산세 2026년 화면은 재산세 본세만 넣도록 안내한다', () => {
    const { default: C } = load('src/app/comprehensive-real-estate-tax-calculator/ComprehensiveRealEstateTaxClient.tsx');
    assert.match(uiHarness(C, { initialDate: '2026-12-25' }).html(), /고지서의 본세를 입력하세요\. 도시지역분과 지방교육세는 빼고 넣습니다/);
});

// 전년도 칸의 순서: 0 본세, 1 도시지역분, 2 과세표준
const BASE = 0, URBAN = 1, TAX_BASE = 2;
const LAW = '공포된 법령 기준', RATE = '특례세율만 이어지면', BOTH = '특례세율과 43~45% 비율이 모두 이어지면';
/** 조건별 예상액 상자에서 한 조건의 연간 금액과 상한 상태를 읽는다 */
function scenario(text: string, label: string) {
    const m = text.split('조건별 예상액')[1].match(new RegExp(`${label} 연간 ([\\d,]+)원 .*?본세 상한: (.*?\\)) 도시지역분 상한: (.*?\\))`));
    return m && [m[1], m[2], m[3]];
}

test('화면: 과세표준만 넣으면 조건마다 상한 상태가 다르다고 알리고, 특례가 이어지면 줄어든다고 단정하지 않는다', () => {
    const s = screen('2027-01-01');
    s.price('500000000'); s.ceiling(); s.prev(TAX_BASE, '120000000');
    const t = s.text();
    // 표준 1.2억 = 150,000 → ×110% = 165,000 / 특례 두 조건은 전년도 본세가 없어 상한을 검토하지 못한다
    const noUrban = '적용하지 못함 (전년도 도시지역분 미입력)', noBase = '적용하지 못함 (전년도 재산세 본세 미입력)';
    assert.deepEqual(scenario(t, LAW), ['618,000', '적용됨 (110% 한도로 줄어듦)', noUrban]);
    assert.deepEqual(scenario(t, RATE), ['924,000', noBase, noUrban]);
    assert.deepEqual(scenario(t, BOTH), ['620,000', noBase, noUrban]);
    assert.doesNotMatch(t, /이어지면 줄어|절세|유리|불리/);
    assert.match(t, /그대로 비교할 수 없습니다\. ‘전년도 재산세 본세’를 입력하면/);
    assert.match(t, /본세 세부담상한: 적용됨 .*도시지역분 세부담상한: 적용하지 못함/);
    inspectCopy(s.view.html(), '재산세 상한 상태가 섞인 결과');

    s.prev(BASE, '90000');
    const u = s.text();
    assert.deepEqual([LAW, RATE, BOTH].map((l) => scenario(u, l)!.slice(0, 2)), [
        ['618,000', '적용됨 (110% 한도로 줄어듦)'], ['538,800', '적용됨 (110% 한도로 줄어듦)'], ['426,800', '적용됨 (110% 한도로 줄어듦)'],
    ]);
    assert.doesNotMatch(u, /그대로 비교할 수 없습니다|이어지면 줄어|절세/);
    assert.match(u, /비교하는 전년도 금액이 다릅니다/);
});

test('화면: 본세만 넣으면 전년도 과세표준을, 아무것도 넣지 않으면 두 값을 모두 넣으라고 안내한다', () => {
    const s = screen('2027-01-01');
    s.price('500000000'); s.ceiling();
    assert.match(s.text(), /모든 조건에서 본세에는 세부담상한을 적용하지 않았습니다\. 검토하려면 ‘전년도\(2026년\) 과세표준’, ‘전년도 재산세 본세’를 입력하세요/);
    s.prev(BASE, '260000');
    const t = s.text();
    assert.deepEqual([LAW, RATE, BOTH].map((l) => scenario(t, l)!.slice(0, 2)), [
        ['1,104,000', '적용하지 못함 (전년도(2026년) 과세표준 미입력)'],
        ['763,200', '적용됨 (110% 한도로 줄어듦)'],
        ['620,000', '검토함 (한도 이내라 줄어들지 않음)'],
    ]);
    assert.match(t, /그대로 비교할 수 없습니다\. ‘전년도\(2026년\) 과세표준’을 입력하면/);
});

test('화면: 빈칸과 0원을 구분해 알리되 둘 다 상한에 쓰지 않아 세액은 같다', () => {
    for (const [initial, tax] of [['2026-12-31', '620,000'], ['2027-01-01', '1,104,000']]) {
        const s = screen(initial);
        s.price('500000000'); s.ceiling();
        assert.match(s.text(), /본세 세부담상한: 적용하지 못함 \(전년도.*? 미입력\)/);
        assert.doesNotMatch(s.text(), /0으로 입력됨|0원 은 상한 계산에 쓰지 않습니다/);
        s.prev(BASE, '0'); s.prev(URBAN, '0');
        if (initial.startsWith('2027')) s.prev(TAX_BASE, '0');
        const t = s.text();
        assert.match(t, new RegExp(`연간 예상 세액 ${tax}원`));
        assert.match(t, /본세 세부담상한: 적용하지 못함 \(전년도.*? 값이 0으로 입력됨\) 도시지역분 세부담상한: 적용하지 못함 \(전년도 도시지역분 값이 0으로 입력됨\)/);
        assert.match(t, /0원 은 상한 계산에 쓰지 않습니다/);
        s.prev(BASE, '');
        if (initial.startsWith('2026')) assert.match(s.text(), /본세 세부담상한: 적용하지 못함 \(전년도 재산세 본세 미입력\)/);
    }
});

test('화면: 2026년과 9억원 초과·다주택은 본세만으로 상한을 검토하고 비교 주의를 붙이지 않는다', () => {
    const s = screen('2026-12-31');
    s.price('500000000');
    assert.match(s.text(), /세부담상한: 선택하지 않음/);
    s.ceiling(); s.prev(BASE, '200000'); s.prev(URBAN, '300000');
    assert.match(s.text(), /본세 세부담상한: 적용됨 \(110% 한도로 줄어듦\) 도시지역분 세부담상한: 검토함 \(한도 이내라 줄어들지 않음\)/);
    const over = screen('2027-01-01');
    over.price('1500000000'); over.ceiling(); over.prev(BASE, '1000000');
    assert.match(over.text(), /조건별 예상액/);
    assert.doesNotMatch(over.text(), /그대로 비교할 수 없습니다|비교하는 전년도 금액이 다릅니다/);
    over.button('1세대 1주택')!.props.onClick();
    assert.doesNotMatch(over.text(), /조건별 예상액|비교/);
});
