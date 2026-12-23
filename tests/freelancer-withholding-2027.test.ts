// 2027년 지급분 원천징수세율 개정 (소득세법 제129조 제1항 제3호, 법률 제22151호 부칙 제16조)
// 기대값은 법령 문언을 별도 정수 산식(BigInt)과 손계산 표로 둔다. 서비스 함수의 결과를 옮겨 적지 않는다.
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    FREELANCER_INCOME_TYPES,
    freelancerRate,
    freelancerWithholding,
    paymentDateError,
    rateLabels,
    todayInSeoul,
    type FreelancerIncomeType,
} from '../src/lib/tax/rules/freelancer.ts';
import { MAX_AMOUNT } from '../src/lib/utils/amount.ts';
import { CALCULATORS } from '../src/lib/calculators.ts';
import { load, uiHarness } from './render-support.mjs';

const { default: FreelancerTaxClient } = load('src/app/freelancer-tax-calculator/FreelancerTaxClient.tsx');

const calc = (date: string, type: FreelancerIncomeType, amount: number) => {
    const rate = freelancerRate(date, type);
    assert.ok(rate, `${date} ${type}`);
    const r = freelancerWithholding(amount, rate);
    return [r.incomeTax, r.localTax, r.totalTax, r.net];
};
const TYPES = FREELANCER_INCOME_TYPES.map((t) => t.value);

test('대표 사례: 지급일·소득 유형별 원천징수액', () => {
    const cases: [string, FreelancerIncomeType, number, number[]][] = [
        ['2026-12-31', 'general', 1_000_000, [30_000, 3_000, 33_000, 967_000]],
        ['2027-01-01', 'general', 1_000_000, [20_000, 2_000, 22_000, 978_000]],
        ['2027-01-01', 'insurance', 1_000_000, [30_000, 3_000, 33_000, 967_000]],
        ['2026-12-31', 'general', 1_234_567, [37_037, 3_703, 40_740, 1_193_827]],
        ['2027-01-01', 'general', 1_234_567, [24_691, 2_469, 27_160, 1_207_407]],
        ['2027-01-01', 'general', 3_000_000, [60_000, 6_000, 66_000, 2_934_000]],
        ['2027-01-01', 'general', 5_000_000, [100_000, 10_000, 110_000, 4_890_000]],
    ];
    for (const [date, type, amount, expected] of cases) assert.deepEqual(calc(date, type, amount), expected, `${date} ${type} ${amount}`);
});

test('2026년 지급분: 2026-12-12 검산 8건의 끝수가 그대로다', () => {
    const cases: [number, number[]][] = [
        [1_234_567, [37_037, 3_703, 40_740, 1_193_827]],
        [1_000_000, [30_000, 3_000, 33_000, 967_000]],
        [1_234_499, [37_034, 3_703, 40_737, 1_193_762]],
        [1_234_500, [37_035, 3_703, 40_738, 1_193_762]],
        [1_234_501, [37_035, 3_703, 40_738, 1_193_763]],
        [1_232_999, [36_989, 3_698, 40_687, 1_192_312]],
        [1_233_000, [36_990, 3_699, 40_689, 1_192_311]],
        [1_233_001, [36_990, 3_699, 40_689, 1_192_312]],
    ];
    for (const [amount, expected] of cases) assert.deepEqual(calc('2026-12-23', 'general', amount), expected, String(amount));
});

test('유형별 세율: 2026년까지는 모두 3%, 2027년에는 일반만 2%', () => {
    for (const type of TYPES) {
        for (const date of ['2025-01-01', '2026-01-01', '2026-12-31']) assert.equal(freelancerRate(date, type)?.incomeTaxPercent, 3, `${date} ${type}`);
        for (const date of ['2027-01-01', '2027-12-31']) assert.equal(freelancerRate(date, type)?.incomeTaxPercent, type === 'general' ? 2 : 3, `${date} ${type}`);
    }
    assert.deepEqual(TYPES, ['general', 'medical', 'insurance', 'doorToDoor', 'beverage']);
    assert.deepEqual(rateLabels({ incomeTaxPercent: 2 }), { incomeTax: '2%', localTax: '0.2%', total: '2.2%' });
    assert.deepEqual(rateLabels({ incomeTaxPercent: 3 }), { incomeTax: '3%', localTax: '0.3%', total: '3.3%' });
});

test('확인하지 않은 날짜는 최신 세율로 대신하지 않는다', () => {
    const cases: [string, ReturnType<typeof paymentDateError>][] = [
        ['', 'missing'], ['2026-13-01', 'invalid'], ['2026-00-10', 'invalid'], ['2026-02-29', 'invalid'], ['2027-04-31', 'invalid'],
        ['2027-1-1', 'invalid'], ['20270101', 'invalid'], ['날짜', 'invalid'],
        ['2024-02-29', 'unsupported'], ['2024-12-31', 'unsupported'], ['2028-01-01', 'unsupported'], ['0002-01-01', 'unsupported'],
        ['2025-01-01', null], ['2027-12-31', null],
    ];
    for (const [date, error] of cases) {
        assert.equal(paymentDateError(date), error, date);
        if (error) for (const type of TYPES) assert.equal(freelancerRate(date, type), null, date);
    }
});

test('한국시간 자정에 날짜와 세율이 함께 바뀐다', () => {
    assert.equal(todayInSeoul(new Date('2026-12-31T14:59:59.999Z')), '2026-12-31');
    assert.equal(todayInSeoul(new Date('2026-12-31T15:00:00.000Z')), '2027-01-01');
    assert.equal(todayInSeoul(new Date('2027-01-01T00:00:00+09:00')), '2027-01-01');
    assert.equal(freelancerRate(todayInSeoul(new Date('2026-12-31T23:59:59+09:00')), 'general')?.incomeTaxPercent, 3);
    assert.equal(freelancerRate(todayInSeoul(new Date('2027-01-01T00:00:00+09:00')), 'general')?.incomeTaxPercent, 2);
});

test('원 단위 경계와 입력 상한: 독립 정수 산식과 같다', () => {
    const check = (amount: number) => {
        for (const [date, percent] of [['2026-12-31', 3], ['2027-01-01', 2]] as const) {
            const income = (BigInt(amount) * BigInt(percent)) / BigInt(100);
            const local = income / BigInt(10);
            assert.deepEqual(calc(date, 'general', amount).map(BigInt), [income, local, income + local, BigInt(amount) - income - local], `${date} ${amount}`);
        }
    };
    for (let amount = 1; amount <= 20_000; amount++) check(amount);
    for (const base of [1_234_567, 999_999_999, 1_000_000_000_000, 99_999_999_999_999]) for (let d = -150; d <= 150; d++) check(base + d);
    for (let d = 0; d <= 300; d++) check(MAX_AMOUNT - d);
});

test('화면: 지급일·소득 유형에 따라 결과와 설명이 함께 바뀌고 되돌리면 복구된다', () => {
    const ui = uiHarness(FreelancerTaxClient, { initialDate: '2026-12-31' });
    // 본문(SEO 설명)을 뺀 입력·결과 영역만 본다
    const area = () => ui.html().split('mt-12 space-y-8')[0].replace(/<option.*?<\/option>/g, '').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ');
    assert.match(area(), /적용 원천징수율 3\.3% \(소득세 3% \+ 지방소득세 0\.3%\)/);
    assert.match(area(), /금액을 입력하면 계산됩니다/);

    ui.change('amount', '1234567');
    const before = area();
    for (const text of ['1,193,827 원', '−37,037 원', '−3,703 원', '−40,740 원', '2026년 12월 31일', '소득 유형 일반 프리랜서', '총 원천징수액 (3.3%)']) assert.ok(before.includes(text), text);

    ui.change('paymentDate', '2027-01-01');
    const after = area();
    for (const text of ['1,207,407 원', '−24,691 원', '−2,469 원', '−27,160 원', '2027년 1월 1일', '소득세 (2%)', '지방소득세 (0.2%)', '총 원천징수액 (2.2%)', '소득세 2%를 원천징수합니다']) assert.ok(after.includes(text), text);
    assert.equal(after.replace('요건을 갖추면 3.3%를 유지하고', '').includes('3.3%'), false, '2027년 일반 결과에 3.3% 고정 문구');

    ui.change('incomeType', 'insurance');
    assert.match(area(), /1,193,827 원/);
    assert.match(area(), /3%를 유지하는 소득 유형/);

    ui.change('incomeType', 'general');
    ui.change('paymentDate', '2026-12-31');
    assert.equal(area(), before);
});

test('화면: 날짜가 비었거나 지원 범위를 벗어나면 결과를 내지 않는다', () => {
    const ui = uiHarness(FreelancerTaxClient, { initialDate: '2027-01-01' });
    ui.change('amount', '1000000');
    assert.match(ui.html(), /978,000/);
    for (const [date, message] of [['', '지급일을 선택해 주세요'], ['2028-01-01', '2025~2027년 지급분만'], ['2024-12-31', '2025~2027년 지급분만']]) {
        ui.change('paymentDate', date);
        const html = ui.html();
        assert.ok(html.includes(message), date);
        assert.ok(html.includes('지급일을 확인하면 계산됩니다'), date);
        assert.equal(html.includes('공제 내역'), false, date);
        assert.equal(html.includes('id="applied-rate"'), false, date);
    }
});

// 2026-12-24 정정: 처음에는 의료보건 용역의 소액 부징수를 안내만 하고 계산에는 넣지 않았다. 소득세법 제86조 제1호와
// 시행령 제149조의3을 다시 확인해 계산에 반영했다. 근거 링크에 조문 이름이 들어가므로 입력·결과 영역만 본다.
test('화면: 의료보건 용역은 시행령 미확정과 소액부징수를 알리고, 범위 밖 소득을 안내한다', () => {
    const ui = uiHarness(FreelancerTaxClient, { initialDate: '2027-01-01' });
    const area = () => ui.html().split('mt-12 space-y-8')[0];
    ui.change('amount', '30000');
    assert.equal(area().includes('소득세법 제86조'), false);
    assert.equal(area().includes('소액 부징수'), false);
    assert.match(area(), /29,340/);
    assert.match(area(), /외국인 선수\(소득세 20%\)/);
    ui.change('incomeType', 'medical');
    assert.match(area(), /의료보건 용역의 범위는 시행령으로 정합니다/);
    assert.match(area(), /소득세법 제86조/);
    assert.match(area(), /30,000/);
    ui.change('paymentDate', '2026-12-31');
    assert.equal(area().includes('의료보건 용역의 범위는 시행령으로 정합니다'), false);
    assert.match(area(), /소득세법 제86조/);
});

test('본문 예시는 두 해의 금액을 모두 보여 준다', () => {
    const html = uiHarness(FreelancerTaxClient, { initialDate: '2026-12-23' }).html().replace(/<[^>]+>/g, '');
    for (const text of ['967,000원', '978,000원', '2,901,000원', '2,934,000원', '1,188,000원', '792,000원', '483,500원', '489,000원']) assert.ok(html.includes(text), text);
});

test('계산기 명칭에 세율을 고정하지 않고, 주소와 3.3%·2.2% 검색어는 유지한다', () => {
    const entry = CALCULATORS.find((c) => c.slug === 'freelancer-tax-calculator');
    assert.equal(entry?.title, '프리랜서 원천징수 계산기');
    assert.match(entry.description, /3\.3%·2\.2%/);
    const page = readFileSync('src/app/freelancer-tax-calculator/page.tsx', 'utf8');
    assert.match(page, /const path = '\/freelancer-tax-calculator'/);
    assert.match(page, /const title = '[^']*3\.3%·2\.2%[^']*'/);
    const files = (readdirSync('src', { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
    for (const file of files) assert.equal(readFileSync(`src/${file}`, 'utf8').includes('3.3% 계산기'), false, file);
});
