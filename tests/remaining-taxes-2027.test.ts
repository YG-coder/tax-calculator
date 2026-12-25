import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { CALCULATOR_META } from '../src/lib/content-registry.ts';
import { CALENDAR_YEARS, MONTH_LABELS, TAX_SCHEDULE, currentYearInSeoul, isNextMonth, lastDayInYear, withholdingDue } from '../src/lib/tax-calendar.ts';
import { calcInheritanceTax, lumpSumDeduction, spouseDeduction, spouseDeductionLimit } from '../src/lib/tax/rules/inheritance.ts';
import { load, uiHarness } from './render-support.mjs';

// 기대값은 관공서의 공휴일에 관한 규정과 달력으로 손으로 계산했다.
// 국세 일정은 국세청 세무일정(2026·2027년)과도 대조했다.
const LAST_DAYS: Record<string, [string, string]> = {
    '자동차세 연납 신청·납부': ['2월 2일(월)', '2월 1일(월)'],
    '부가가치세 제2기 확정신고·납부': ['1월 26일(월)', '1월 25일(월)'],
    '자동차세 연납 신청·납부 (분할납부기간)': ['3월 31일(화)', '3월 31일(수)'],
    '부가가치세 제1기 예정신고·납부 (법인)': ['4월 27일(월)', '4월 26일(월)'],
    '연말정산분 원천세 신고·납부와 지급명세서 제출 (회사)': ['3월 10일(화)', '3월 10일(수)'],
    '종합소득세 확정신고·납부': ['6월 1일(월)', '5월 31일(월)'],
    '자동차세 제1기분 납부': ['6월 30일(화)', '6월 30일(수)'],
    '종합소득세 확정신고·납부 (성실신고확인서 제출자)': ['6월 30일(화)', '6월 30일(수)'],
    '재산세 납부 (주택 1/2·건축물)': ['7월 31일(금)', '8월 2일(월)'],
    '부가가치세 제1기 확정신고·납부': ['7월 27일(월)', '7월 26일(월)'],
    '재산세 납부 (주택 나머지 1/2·토지)': ['9월 30일(수)', '9월 30일(목)'],
    '자동차세 연납 신청·납부 (제2기분)': ['9월 30일(수)', '9월 30일(목)'],
    '종합부동산세 합산배제·특례 신청': ['9월 30일(수)', '9월 30일(목)'],
    '부가가치세 제2기 예정신고·납부 (법인)': ['10월 26일(월)', '10월 25일(월)'],
    '종합소득세 중간예납': ['11월 30일(월)', '11월 30일(화)'],
    '종합부동산세 납부': ['12월 15일(화)', '12월 15일(수)'],
    '자동차세 제2기분 납부': ['12월 31일(목)', '12월 31일(금)'],
};

test('납부 달력: 2026년과 2027년의 실제 마지막 날이 휴일을 반영한다', () => {
    const items = TAX_SCHEDULE.filter((item) => item.lastDay);
    assert.deepEqual(items.map((item) => item.title).sort(), Object.keys(LAST_DAYS).sort());
    for (const item of items) {
        assert.deepEqual(CALENDAR_YEARS.map((year) => lastDayInYear(item, year)), LAST_DAYS[item.title], item.title);
        const [month, day] = item.lastDay!.split('-').map(Number);
        assert.ok(item.period.endsWith(`${month}월 ${day}일`), item.title);
    }
    // 근로자 연말정산은 회사마다 날짜가 다르고, 과세기준일은 기한이 아니므로 마지막 날을 적지 않는다. 공휴일 표가 없는 해는 날짜를 지어내지 않는다.
    assert.deepEqual(TAX_SCHEDULE.filter((item) => !item.lastDay).map((item) => item.period), ['2월분 급여를 받기 전까지', '6월 1일']);
    assert.equal(lastDayInYear(items[0], 2030), null);
});

test('납부 달력 화면: 두 해의 날짜를 모두 적고 한 해로 고정하지 않는다', () => {
    const { default: Page } = load('src/app/tax-calendar/page.tsx');
    const html = uiHarness(Page).html();
    assert.match(html.replace(/<!-- -->/g, ''), />2026·2027년 기준<\/p>/);
    for (const days of Object.values(LAST_DAYS)) for (const day of days) assert.ok(html.includes(day), day);
    assert.doesNotMatch(html, /근로자의 날/);
});

// 매월 10일. 2026·2027년 월력요항으로 손으로 옮기고 국세청 세무일정 24건과 대조했다.
const WITHHOLDING: Record<number, string[]> = {
    2026: ['1월 12일(월)', '2월 10일(화)', '3월 10일(화)', '4월 10일(금)', '5월 11일(월)', '6월 10일(수)', '7월 10일(금)', '8월 10일(월)', '9월 10일(목)', '10월 12일(월)', '11월 10일(화)', '12월 10일(목)'],
    2027: ['1월 11일(월)', '2월 10일(수)', '3월 10일(수)', '4월 12일(월)', '5월 10일(월)', '6월 10일(목)', '7월 12일(월)', '8월 10일(화)', '9월 10일(금)', '10월 12일(화)', '11월 10일(수)', '12월 10일(금)'],
};

test('원천세: 24개월의 실제 기한과 지급월, 반기별 납부 달이 맞는다', () => {
    for (const year of CALENDAR_YEARS) {
        const months = Array.from({ length: 12 }, (_, i) => i + 1);
        assert.deepEqual(months.map((m) => withholdingDue(m, year).lastDay), WITHHOLDING[year]);
        assert.deepEqual(months.filter((m) => withholdingDue(m, year).halfYear), [1, 7]);
    }
    assert.deepEqual([withholdingDue(1, 2027).paidIn, withholdingDue(1, 2027).halfYear], ['2026년 12월', '2026년 7~12월']);
    assert.deepEqual([withholdingDue(7, 2027).paidIn, withholdingDue(7, 2027).halfYear], ['2027년 6월', '2027년 1~6월']);
    assert.equal(withholdingDue(1, 2028).lastDay, null); // 2028년 공휴일 표가 없으면 날짜를 지어내지 않는다
});

const plain = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('납부 달력 화면: 원천세는 한 묶음이고 연말정산·성실신고확인·중간예납의 대상을 밝힌다', () => {
    const { default: Page } = load('src/app/tax-calendar/page.tsx');
    const text = plain(uiHarness(Page).html());
    assert.equal(text.split('매월 반복되는 일정').length, 2);
    for (const day of Object.values(WITHHOLDING).flat()) assert.ok(text.includes(day), day);
    for (const phrase of ['전년도 12월', '반기별 납부:', '지급명세서:', '지방소득세:', '회사마다 다르므로', '성실신고확인서를 함께 내면', '고지서를 받은 사람이 냅니다', '50만원 미만이면 걷지 않습니다', '제외되는 사람:', '추계액', '2027년 2월 1일(월)']) {
        assert.ok(text.includes(phrase), phrase);
    }
    // 간소화 개통일은 국세청 발표 전이므로 날짜를 적지 않는다
    assert.doesNotMatch(text, /1월 15일/);
    assert.match(text, /여는 날은 법에 정해져 있지 않으므로/);
});

test('홈: 열두 달 모두 원천세 한 건과 그 달의 일정을 함께 보여준다', () => {
    const { default: Home } = load('src/app/page.tsx');
    const RealDate = Date;
    try {
        for (const year of CALENDAR_YEARS) for (let month = 1; month <= 12; month += 1) {
            const now = RealDate.parse(`${year}-${String(month).padStart(2, '0')}-15T03:00:00Z`);
            globalThis.Date = class extends RealDate {
                constructor(...args: []) { super(...(args.length ? args : [now] as unknown as [])); }
                static now() { return now; }
            } as DateConstructor;
            const text = plain(uiHarness(Home).html());
            assert.equal(text.split('매월 반복 · 매월 10일').length, 2, `${year}-${month}`);
            assert.ok(text.includes(`${year}년 ${MONTH_LABELS[month]} 기한 ${WITHHOLDING[year][month - 1]}`), `${year}-${month}`);
            for (const item of TAX_SCHEDULE) if (item.month === month) assert.ok(text.includes(item.title), item.title);
        }
    } finally { globalThis.Date = RealDate; }
});

test('홈: 12월에 만든 화면이 1월에 열리면 다음 달 내용을 고른다', () => {
    assert.equal(isNextMonth(12, 12), false);
    assert.equal(isNextMonth(12, 1), true);
    assert.equal(isNextMonth(1, 12), false);
    assert.equal(currentYearInSeoul(new Date('2026-12-31T14:59:59Z')), 2026);
    assert.equal(currentYearInSeoul(new Date('2026-12-31T15:00:00Z')), 2027);
});

test('상속세: 배우자공제 한도가 나누어떨어지지 않아도 과세표준은 원 단위다', () => {
    // 15억 × 3/7 = 642,857,142.857… → 과세표준 15억 − 5억 − 642,857,142.857… = 357,142,857.14… → 원 미만 버림
    const deduct = spouseDeduction(1_500_000_000, 2, 700_000_000);
    assert.equal(1_500_000_000 - 500_000_000 - deduct, 357_142_857);
    assert.equal(calcInheritanceTax(357_142_857), 61_428_571);
    // 나누어떨어지면 한 푼도 더하지 않는다. 자녀 1명 3/5, 3명 3/9
    assert.equal(spouseDeductionLimit(1_000_000_000, 1), 600_000_000);
    assert.equal(spouseDeductionLimit(3_000_000_000, 3), 1_000_000_000);
    assert.equal(spouseDeductionLimit(999_999_999_999_999, 4), 3_000_000_000);
});

function inheritance(estate: string, children: number, spouseShare = '') {
    const { default: Client } = load('src/app/inheritance-tax-calculator/InheritanceTaxClient.tsx');
    const ui = uiHarness(Client);
    type N = { props: { onClick?: () => void; children?: unknown; role?: string; 'aria-pressed'?: boolean } };
    const click = (match: (text: string) => boolean) => {
        const text = (c: unknown): string => Array.isArray(c) ? c.map(text).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : '';
        const node = (ui.nodes() as unknown as N[]).find((n) => n.props.onClick && match(text(n.props.children)));
        assert.ok(node); node.props.onClick!();
    };
    ui.change('estate', estate);
    click((t) => t === '배우자 없음');
    click((t) => t === `${children}명`);
    if (spouseShare) ui.change('spouse-share', spouseShare);
    return ui.html().replace(/<!-- -->/g, '').replace(/\u00a0/g, ' ');
}

test('상속세 화면: 과세표준에 소수점이 나타나지 않고 계산 내역 합이 맞는다', () => {
    const html = inheritance('1500000000', 2, '700000000');
    assert.doesNotMatch(html, /\d\.\d{3}원|\d\.\d{3} 원/);
    assert.match(html, /357,142,857 원/);
    assert.match(html, /642,857,143 원|642,857,143원/);
    assert.match(html, /61,428,571/);
});

test('상속세 화면: 배우자 혼자 상속하면 일괄공제 대신 기초공제 2억원을 뺀다', () => {
    assert.equal(lumpSumDeduction(true), 200_000_000);
    assert.equal(lumpSumDeduction(false), 500_000_000);
    // 10억 − 기초공제 2억 − 배우자공제 5억 = 3억 → 1,000만 + 2억 × 20% = 5,000만원
    const alone = inheritance('1000000000', 0);
    assert.match(alone, /50,000,000/);
    assert.match(alone, /제21조 제2항/);
    // 자녀가 한 명이라도 있으면 일괄공제 5억원: 10억 − 5억 − 5억 = 0
    const withChild = inheritance('1000000000', 1);
    assert.match(withChild, /상속세 없음/);
    assert.doesNotMatch(withChild, /제21조 제2항/);
});

/** 버튼을 차례로 누르며 화면에 적힌 공제와 실제로 뺀 공제를 읽는다 */
function inheritanceScreen() {
    const { default: Client } = load('src/app/inheritance-tax-calculator/InheritanceTaxClient.tsx');
    const ui = uiHarness(Client);
    type N = { props: { onClick?: () => void; children?: unknown; 'aria-pressed'?: boolean } };
    const text = (c: unknown): string => Array.isArray(c) ? c.map(text).join('')
        : typeof c === 'string' || typeof c === 'number' ? String(c)
        : c && typeof c === 'object' && 'props' in c ? text((c as N).props.children) : '';
    const buttons = () => (ui.nodes() as unknown as N[]).filter((n) => n.props.onClick)
        .map((n) => ({ label: text(n.props.children), pressed: n.props['aria-pressed'], click: n.props.onClick! }));
    const click = (label: string) => {
        const found = buttons().find((b) => b.label.startsWith(label));
        assert.ok(found, label); found.click();
    };
    const read = () => {
        const html = plain(ui.html()).replace(/\u00a0/g, ' ');
        const deductions = buttons().filter((b) => /공제/.test(b.label));
        const summary = html.match(/상속세 과세가액 [\d,]+ ?원(?: [\d,]+ ?원)? (\S.*?) [−-]? ?([\d,]+) ?원/);
        return { html, deductions, pressed: deductions.filter((b) => b.pressed).map((b) => b.label), summary: summary?.[1], deducted: summary?.[2] };
    };
    return { ui, click, read };
}

test('상속세 화면: 선택된 공제 버튼·입력 요약·실제로 뺀 금액이 언제나 같다', () => {
    const { ui, click, read } = inheritanceScreen();
    const lump = () => {
        const s = read();
        assert.deepEqual([s.pressed, s.deducted], [['일괄공제 5억대부분 이쪽이 유리'], '500,000,000']);
        assert.match(s.summary!, /^일괄공제/);
    };
    const sole = () => {
        const s = read();
        assert.equal(s.pressed.length, 1);
        assert.match(s.pressed[0], /^기초공제 2억/);
        assert.deepEqual([s.summary, s.deducted], ['기초공제', '200,000,000']);
        // 쓸 수 없는 일괄공제가 고를 수 있는 버튼으로 남지 않는다
        assert.ok(s.deductions.every((b) => !/일괄공제|대부분 이쪽이 유리|5억/.test(b.label)), s.deductions.map((b) => b.label).join());
        assert.match(s.html, /가정합니다/);
        assert.match(s.html, /비워 두면 최소 5억원만 공제합니다/);
        assert.match(s.html, /50,000,000/);
    };
    const custom = () => {
        const s = read();
        assert.match(s.pressed.join(), /^기초공제\+기타인적공제 직접 입력/);
        assert.deepEqual([s.summary, s.deducted], ['직접 입력한 공제', '300,000,000']);
    };
    ui.change('estate', '1000000000'); lump();
    click('배우자 없음'); sole();
    for (const n of [1, 0, 4, 0, 2, 0, 3, 0]) { click(`${n}명`); if (n === 0) sole(); else lump(); }
    click('배우자 있음'); lump();
    click('배우자 없음'); sole();
    // 직접 입력한 값과 선택은 배우자·자녀를 바꿔도 그대로다
    click('기초공제+기타인적공제 직접 입력'); ui.change('custom-deduct', '300000000'); custom();
    assert.match(read().html, /30,000,000/); // 10억 − 3억 − 5억 = 2억 → 3,000만원
    click('1명'); custom(); click('배우자 있음'); custom(); click('배우자 없음'); click('0명'); custom();
    click('기초공제 2억'); sole();
    click('기초공제+기타인적공제 직접 입력'); custom();
    click('기초공제 2억'); sole(); click('1명'); lump();
});

test('2027년 기준: 다섯 계산기의 적용 기준이 두 해를 함께 밝힌다', () => {
    for (const slug of ['income-tax-calculator', 'inheritance-tax-calculator', 'gift-tax-calculator', 'vat-calculator', 'vat-type-compare'] as const) {
        assert.match(CALCULATOR_META[slug].appliesTo, /^2026·2027년/, slug);
    }
    // 연말정산은 2026년 귀속 그대로다
    assert.match(CALCULATOR_META['year-end-tax-calculator'].appliesTo, /^2026년 귀속/);
    assert.doesNotMatch(fs.readFileSync('src/app/layout.tsx', 'utf8'), /2026년 적용 기준/);
});
