// 의료보건 용역 소액 부징수(소득세법 제86조 제1호, 시행령 제149조의3), 본문 세금 설명, 한국시간 자정 전환
// 기대값은 법령 문언을 별도 정수 산식(BigInt)과 손계산 표로 둔다. 서비스 함수의 결과를 옮겨 적지 않는다.
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    FREELANCER_INCOME_TYPES,
    freelancerRate,
    freelancerWithholding,
    todayInSeoul,
    waivedIncomeTax,
    type FreelancerIncomeType,
} from '../src/lib/tax/rules/freelancer.ts';
import { msUntilSeoulMidnight, subscribeSeoulDay } from '../src/lib/utils/seoul-day.ts';
import { load, uiHarness } from './render-support.mjs';

const { default: FreelancerTaxClient } = load('src/app/freelancer-tax-calculator/FreelancerTaxClient.tsx');
const DATES = ['2025-01-01', '2026-12-31', '2027-01-01', '2027-12-31'];
const calc = (date: string, type: FreelancerIncomeType, amount: number) => {
    const rate = freelancerRate(date, type);
    assert.ok(rate, `${date} ${type}`);
    const r = freelancerWithholding(amount, rate);
    return [r.incomeTax, r.localTax, r.totalTax, r.net];
};

test('의료보건 용역: 소득세 1,000원 미만이면 소득세·지방소득세를 모두 떼지 않는다', () => {
    const cases: [number, number, number[]][] = [
        // 지급액, 떼지 않는 소득세, [소득세, 지방소득세, 합계, 실수령]
        [30_000, 900, [0, 0, 0, 30_000]],
        [33_332, 999, [0, 0, 0, 33_332]],
        [33_333, 999, [0, 0, 0, 33_333]],
        [33_334, 0, [1_000, 100, 1_100, 32_234]],
        [33_335, 0, [1_000, 100, 1_100, 32_235]],
        [100_000, 0, [3_000, 300, 3_300, 96_700]],
    ];
    for (const date of DATES) for (const [amount, waived, expected] of cases) {
        assert.deepEqual(calc(date, 'medical', amount), expected, `${date} ${amount}`);
        assert.equal(waivedIncomeTax(amount, freelancerRate(date, 'medical')!), waived, `${date} ${amount}`);
    }
});

test('나머지 유형은 소득세가 1,000원 미만이어도 그대로 뗀다', () => {
    for (const { value: type } of FREELANCER_INCOME_TYPES) {
        if (type === 'medical') continue;
        for (const date of DATES) {
            const percent: bigint = BigInt(type === 'general' && date >= '2027' ? 2 : 3);
            for (let amount = 1; amount <= 60_000; amount += 7) {
                const income: bigint = (BigInt(amount) * percent) / BigInt(100);
                const local = income / BigInt(10);
                assert.deepEqual(calc(date, type, amount).map(BigInt), [income, local, income + local, BigInt(amount) - income - local], `${date} ${type} ${amount}`);
                assert.equal(waivedIncomeTax(amount, freelancerRate(date, type)!), 0);
            }
        }
    }
});

test('의료보건 용역: 소득세 1,000원부터는 소액 부징수가 없던 결과와 같다', () => {
    for (let amount = 1; amount <= 70_000; amount++) {
        const income = Math.floor((amount * 3) / 100);
        const taken = income < 1_000 ? 0 : income;
        assert.equal(calc('2026-12-31', 'medical', amount)[0], taken, String(amount));
    }
});

const textOf = (html: string) => html.split('mt-12 space-y-8')[0].replace(/<option.*?<\/option>/g, '').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ');

test('화면: 소액 부징수 결과와 이유, 2027년 시행령 범위에 들지 않을 때의 금액을 보여 준다', () => {
    const ui = uiHarness(FreelancerTaxClient, { initialDate: '2026-12-31' });
    ui.change('incomeType', 'medical');
    ui.change('amount', '33333');
    let text = textOf(ui.html());
    for (const part of ['소액 부징수로 원천징수하지 않음', '계산한 소득세 999원 이 1,000원 미만이라 떼지 않습니다', '합계로 판단', '33,333 원']) assert.ok(text.includes(part), `${part}\n${text}`);
    assert.equal(text.includes('대상이 아니면'), false, '2026년에는 범위 조건이 없다');

    ui.change('amount', '33334');
    text = textOf(ui.html());
    assert.ok(text.includes('원천징수 1,100원(3.3%) 공제 후'));
    assert.equal(text.includes('소액 부징수'), false);

    ui.change('paymentDate', '2027-01-01');
    text = textOf(ui.html());
    // 2%면 소득세 666원 → 역시 소액 부징수
    assert.ok(text.includes('대상이 아니면(2.2%) 원천징수 0 원, 실수령 33,334 원입니다(소액 부징수)'), text);
    ui.change('amount', '1000000');
    text = textOf(ui.html());
    assert.ok(text.includes('원천징수 33,000원(3.3%) 공제 후'));
    assert.ok(text.includes('원천징수 22,000 원, 실수령 978,000 원'), text);
    ui.change('incomeType', 'insurance');
    assert.equal(textOf(ui.html()).includes('대상이 아니면'), false);
});

test('본문: 공식 근거와 다른 세금 설명이 사이트에 남아 있지 않다', () => {
    const files = (readdirSync('src', { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
    const wrong = ['매월 또는 분기별로', '연 최대 500만 원)', '연 200만~500만 원', '대다수 프리랜서는 환급', '대부분 환급받지만', '왜 대부분은 환급', '통상 5,000만 원', '4,000만~5,000만 원', '신고 의무가 면제될', '받아도 합법입니다', '가입 의무가 없습니다(특고'];
    for (const file of files) for (const text of wrong) assert.equal(readFileSync(`src/${file}`, 'utf8').includes(text), false, `${file}: ${text}`);

    const html = uiHarness(FreelancerTaxClient, { initialDate: '2026-12-24' }).html().replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
    for (const text of ['다음 달 10일까지 세무서에', '반기별로 7월 10일과 1월 10일', '4천만 원 이하 600만 원, 6천만 원 이하 500만 원, 1억 원 이하 400만 원, 1억 원 초과 200만 원', '7,500만 원 미만인 보험모집인', '얼마 이하면 신고하지 않아도 된다는 금액 기준은 없습니다', '세액의 20%가 기본']) assert.ok(html.includes(text), text);
});

test('환급 가이드 예시 금액: 본인 기본공제 150만 원·표준세액공제 7만 원으로 따로 계산한 값과 같다', () => {
    // 만 원 단위. [수입, 경비, 과세표준, 지방소득세 포함 세금, 떼인 3.3%, 차이]
    const rows: [number, number, number, string, string][] = [
        [1_200, 700, 350, '약 15.4만 원', '약 24.2만 원'],
        [1_200, 200, 850, '약 48.4만 원', '약 8.8만 원'],
        [3_000, 800, 2_050, '약 192만 원', '약 93만 원'],
        [8_000, 1_500, 6_350, '약 1,035만 원', '약 771만 원'],
    ];
    const html = readFileSync('src/app/guide/freelancer-refund/page.tsx', 'utf8');
    for (const [income, cost, base, tax, diff] of rows) {
        assert.equal(income - cost - 150, base);
        const gross = base <= 1_400 ? base * 0.06 : base <= 5_000 ? base * 0.15 - 126 : base * 0.24 - 576;
        const total = (gross - 7) * 1.1;
        const digits = tax.includes('.') ? 1 : 0;
        const show = (n: number) => `약 ${Number(n.toFixed(digits)).toLocaleString('ko-KR')}만 원`;
        assert.equal(show(total), tax);
        assert.equal(show(Math.abs(total - income * 0.033)), diff);
        assert.ok(html.includes(tax) && html.includes(diff), `${tax} ${diff}`);
    }
});

test('다음 한국시간 자정까지 남은 시간', () => {
    const at = (iso: string) => msUntilSeoulMidnight(Date.parse(iso));
    assert.equal(at('2026-12-31T23:59:58+09:00'), 2_000);
    assert.equal(at('2026-12-31T23:59:59.999+09:00'), 1);
    assert.equal(at('2027-01-01T00:00:00+09:00'), 86_400_000);
    assert.equal(at('2027-01-01T00:00:00.001+09:00'), 86_399_999);
    // 한국 자정은 UTC 15시다
    assert.equal(at('2026-12-31T14:59:00Z'), 60_000);
});

// 2026-12-24 정정: 처음에는 날짜 칸을 누르기만 해도 그 날짜를 고정했다. 달력을 열었다가 취소해도 자동 전환이 풀려 잘못된 동작이었다.
test('화면: 지급일은 직접 정했을 때만 고정되고, 누르거나 취소해서는 자동 상태가 풀리지 않는다', () => {
    type Props = Record<string, unknown> & { value: string; checked: boolean; onChange: (e: unknown) => void };
    // 자정 넘김은 서버가 준 오늘 날짜를 바꿔 재현한다
    const open = () => {
        const props = { initialDate: '2026-12-31' };
        const ui = uiHarness(FreelancerTaxClient, props);
        const field = (id: string) => ui.nodes().find((n: { props: Record<string, unknown> }) => n.props.id === id)!.props as Props;
        ui.change('amount', '1000000');
        return {
            input: (value: string) => ui.change('paymentDate', value),
            auto: (checked: boolean) => field('autoDate').onChange({ target: { checked } }),
            midnight: () => { props.initialDate = '2027-01-01'; },
            state: () => [field('paymentDate').value, field('autoDate').checked, ui.html().match(/sr-only select-none">([\d,]+원)/)?.[1] ?? '없음'],
            field, ui,
        };
    };
    const after = (act: (s: ReturnType<typeof open>) => void) => { const s = open(); act(s); s.midnight(); return s.state(); };

    assert.deepEqual(after(() => {}), ['2027-01-01', true, '978,000원'], '손대지 않음');
    for (const handler of ['onClick', 'onFocus', 'onBlur', 'onPointerDown', 'onMouseDown', 'onKeyDown']) assert.equal(open().field('paymentDate')[handler], undefined, `${handler}: 누르거나 초점만 옮긴 것에 반응하지 않는다`);
    assert.deepEqual(after((s) => { s.input('2026-12-30'); s.input('2026-12-31'); }), ['2027-01-01', true, '978,000원'], '달력에서 옮겨 보다가 Escape');
    assert.deepEqual(after((s) => s.input('2026-12-30')), ['2026-12-30', false, '967,000원'], '다른 날짜 지정');
    assert.deepEqual(after((s) => s.input('2027-01-05')), ['2027-01-05', false, '978,000원'], '미래 날짜 지정');
    assert.deepEqual(after((s) => s.input('')), ['', false, '없음'], '지운 날짜를 오늘로 되살리지 않는다');
    // 같은 날짜 재선택은 취소와 신호가 같아 자동으로 두고, 고정은 체크를 풀어 직접 정한다
    assert.deepEqual(after((s) => s.auto(false)), ['2026-12-31', false, '967,000원'], '자동 해제로 오늘 고정');
    assert.deepEqual(after((s) => { s.input('2026-12-30'); s.auto(true); }), ['2027-01-01', true, '978,000원'], '자동으로 복귀');
    assert.deepEqual(after((s) => { s.input(''); s.auto(true); }), ['2027-01-01', true, '978,000원'], '지운 뒤 자동으로 복귀');

    const insured = open();
    insured.ui.change('incomeType', 'insurance');
    insured.midnight();
    assert.deepEqual(insured.state(), ['2027-01-01', true, '967,000원']);
    assert.equal(insured.field('incomeType').value, 'insurance');
    assert.equal(insured.field('amount').value, '1,000,000');
});

test('화면: 의료보건 용역의 2027년 세율을 확정된 것처럼 말하지 않는다', () => {
    const ui = uiHarness(FreelancerTaxClient, { initialDate: '2027-01-01' });
    const html = () => ui.html().replace(/<[^>]+>/g, '').replace(/[\s\u00a0]+/g, ' ');
    assert.equal(html().includes('나머지 네 유형'), false);
    assert.ok(html().includes('의료보건 용역은 시행령으로 정하는 범위에 따라 달라집니다'));
    assert.ok(html().includes('3.3% (시행령 범위만)'), '비교표');
    ui.change('amount', '1000000');
    ui.change('incomeType', 'medical');
    for (const text of ['지방소득세 0.3%) · 시행령 대상일 때', '원천징수 33,000원(3.3%) 공제 후 (시행령 대상일 때)', '대상이 아니면(2.2%) 원천징수 22,000 원, 실수령 978,000 원']) assert.ok(html().includes(text), text);
    ui.change('incomeType', 'insurance');
    assert.equal(html().includes('시행령 대상일 때'), false);
    ui.change('incomeType', 'medical');
    ui.change('paymentDate', '2026-12-31');
    assert.equal(html().includes('시행령 대상일 때'), false, '2026년에는 조건이 없다');
});

/** 가짜 시계·창. 타이머는 넣은 순서가 아니라 시각 순서로 울린다. */
function fakeBrowser(iso: string) {
    let now = Date.parse(iso);
    let id = 0;
    const timers = new Map<number, { at: number; fn: () => void }>();
    const listeners = new Map<string, Set<() => void>>();
    const target = (prefix: string) => ({
        addEventListener: (type: string, fn: () => void) => { const k = prefix + type; if (!listeners.has(k)) listeners.set(k, new Set()); listeners.get(k)!.add(fn); },
        removeEventListener: (type: string, fn: () => void) => { listeners.get(prefix + type)?.delete(fn); },
    });
    const realNow = Date.now;
    Date.now = () => now;
    const g = globalThis as unknown as Record<string, unknown>;
    const before = { window: g.window, document: g.document };
    g.window = { ...target('window:'), setTimeout: (fn: () => void, ms: number) => { timers.set(++id, { at: now + ms, fn }); return id; }, clearTimeout: (n: number) => { timers.delete(n); } };
    g.document = target('document:');
    return {
        today: () => todayInSeoul(new Date(now)),
        now: () => now,
        timers,
        listenerCount: () => Array.from(listeners.values()).reduce((n, s) => n + s.size, 0),
        fire: (k: string) => { for (const fn of Array.from(listeners.get(k) ?? [])) fn(); },
        run(ms: number) {
            const end = now + ms;
            for (;;) {
                const next = Array.from(timers).sort((a, b) => a[1].at - b[1].at)[0];
                if (!next || next[1].at > end) break;
                timers.delete(next[0]);
                now = Math.max(now, next[1].at);
                next[1].fn();
            }
            now = end;
        },
        /** 잠들기: 시각만 흐르고 타이머는 그만큼 밀린다 */
        sleep(ms: number) { now += ms; timers.forEach((t) => { t.at += ms; }); },
        restore() { Date.now = realNow; g.window = before.window; g.document = before.document; },
    };
}

test('자정 전환: 언제 열어 두었든 자정에 바로 바뀌고, 다음 자정에도 다시 바뀐다', () => {
    for (const lead of [1, 999, 1_000, 7_000, 15_000, 29_000, 3_600_000]) {
        const b = fakeBrowser(new Date(Date.parse('2027-01-01T00:00:00+09:00') - lead).toISOString());
        try {
            let shown = b.today();
            const changes: [string, number][] = [];
            const stop = subscribeSeoulDay(() => { const d = b.today(); if (d !== shown) { shown = d; changes.push([d, b.now()]); } });
            b.run(lead + 86_400_000);
            assert.deepEqual(changes, [['2027-01-01', Date.parse('2027-01-01T00:00:00+09:00')], ['2027-01-02', Date.parse('2027-01-02T00:00:00+09:00')]], `${lead}ms 전`);
            assert.equal(b.timers.size, 1, '타이머는 하나만 예약한다');
            stop();
            assert.equal(b.timers.size, 0);
            assert.equal(b.listenerCount(), 0, '이벤트를 모두 떼어 낸다');
        } finally { b.restore(); }
    }
});

test('자정 전환: 잠들었다 깨면 복귀 이벤트로 즉시, 이벤트가 없어도 5초 안에 바뀐다', () => {
    for (const event of ['document:visibilitychange', 'document:resume', 'window:focus', 'window:pageshow', null]) {
        const b = fakeBrowser('2026-12-31T23:50:00+09:00');
        try {
            let changedAt = 0;
            const stop = subscribeSeoulDay(() => { if (!changedAt && b.today() === '2027-01-01') changedAt = b.now(); });
            b.run(60_000);
            b.sleep(8 * 3_600_000);
            const woke = b.now();
            if (event) for (let i = 0; i < 50; i++) b.fire(event);
            assert.equal(b.timers.size, 1, '복귀 이벤트가 몰려도 타이머는 하나다');
            b.run(5_000);
            assert.ok(changedAt >= woke && changedAt - woke <= (event ? 0 : 5_000), `${event} ${changedAt - woke}`);
            stop();
        } finally { b.restore(); }
    }
});
