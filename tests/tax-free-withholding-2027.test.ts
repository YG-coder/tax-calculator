// 2027년 비과세 근로소득과 원천징수 안내 (소득세법 제12조 제3호 머목, 제50조, 법률 제22151호 부칙 제2조 제2항·제20조)
// 기대 금액은 법령 문언으로 손계산한 값이다. 서비스 함수의 결과를 옮겨 적지 않는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TAX_FREE_YEARS, childcareBirthFrom, childcareExemption, isTaxFreeYear } from '../src/lib/tax/rules/tax-free-income.ts';
import { lookupWithholdingTax } from '../src/lib/tax/rules/withholding.ts';
import { load, uiHarness } from './render-support.mjs';

const { default: TaxFreeIncomeClient } = load('src/app/tax-free-income-calculator/TaxFreeIncomeClient.tsx');
const { default: WithholdingClient } = load('src/app/withholding-calculator/WithholdingClient.tsx');
const { default: TaxFreeGuide } = load('src/app/guide/tax-free-income/page.tsx');
const { default: AllowanceGuide } = load('src/app/guide/non-taxable-allowance/page.tsx');

const text = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function open(initialDate: string) {
    const ui = uiHarness(TaxFreeIncomeClient, { initialDate });
    type Node = { type: unknown; props: Record<string, unknown> };
    const buttons = (label: string) => (ui.nodes() as Node[]).filter((n) => n.type === 'button' && [n.props.children].flat().join('') === label);
    return {
        ...ui,
        text: () => text(ui.html()),
        click: (label: string, nth = 0) => (buttons(label)[nth].props.onClick as () => void)(),
        pressed: (label: string) => buttons(label).map((n) => n.props['aria-pressed']),
        auto: (on: boolean) => ((ui.nodes() as Node[]).find((n) => n.props.id === 'autoYear')!.props.onChange as (e: unknown) => void)({ target: { checked: on } }),
    };
}
const monthlyFree = (t: string) => t.match(/월 비과세 금액 ([\d,]+) ?원/)?.[1] ?? null;

test('보육수당: 위탁아동은 2027년 지급분부터 자녀와 합쳐 1명당 월 20만원', () => {
    const cases: [number, number, number, number, number][] = [
        // 연도, 자녀, 위탁아동, 지급액, 비과세액
        [2026, 1, 0, 200_000, 200_000], [2026, 2, 0, 400_000, 400_000], [2026, 1, 1, 400_000, 200_000], [2026, 0, 1, 200_000, 0],
        [2027, 1, 0, 200_001, 200_000], [2027, 0, 1, 199_999, 199_999], [2027, 0, 1, 200_000, 200_000], [2027, 0, 1, 200_001, 200_000],
        [2027, 1, 1, 399_999, 399_999], [2027, 1, 1, 400_000, 400_000], [2027, 1, 1, 400_001, 400_000], [2027, 0, 2, 500_000, 400_000],
        [2027, 0, 0, 200_000, 0], [2028, 1, 1, 400_000, 0], [2025, 1, 0, 200_000, 0],
    ];
    for (const [year, children, fosterChildren, monthlyPaid, expected] of cases)
        assert.equal(childcareExemption({ year, children, fosterChildren, monthlyPaid }).monthlyExemption, expected, `${year} ${children}+${fosterChildren} ${monthlyPaid}`);
});

test('나이는 과세기간 개시일 기준이고 확인한 연도만 지원한다', () => {
    assert.equal(childcareBirthFrom(2026), '2020-01-01');
    assert.equal(childcareBirthFrom(2027), '2021-01-01');
    assert.deepEqual([...TAX_FREE_YEARS], [2026, 2027]);
    assert.equal(isTaxFreeYear(2025), false);
    assert.equal(isTaxFreeYear(2028), false);
});

test('화면: 연도를 바꿔도 입력은 남고 결과와 문구는 고른 해로 다시 계산한다', () => {
    const ui = open('2026-12-31');
    assert.deepEqual(ui.pressed('2026년'), [true]);
    ui.change('base', '3000000');
    ui.change('childcare', '400000');
    ui.click('1명');
    assert.equal(monthlyFree(ui.text()), '200,000');
    assert.doesNotMatch(ui.text(), /6세 이하 위탁아동 수/);

    ui.click('2027년');
    assert.equal(monthlyFree(ui.text()), '200,000');
    ui.click('1명', 1);
    assert.equal(monthlyFree(ui.text()), '400,000');
    assert.match(ui.text(), /자녀 1명·위탁아동 1명 기준 월 400,000 ?원 한도 내 비과세/);
    assert.match(ui.text(), /조건부 금액/);
    assert.match(ui.text(), /2021 ?년 1월 1일 이후 출생/);

    // 2026년으로 돌아가면 위탁아동 몫이 남아 있으면 안 된다.
    ui.click('2026년');
    assert.equal(monthlyFree(ui.text()), '200,000');
    assert.doesNotMatch(ui.text(), /조건부 금액|위탁아동 1명/);
    assert.match(ui.text(), /2020 ?년 1월 1일 이후 출생/);
});

test('화면: 자동 연도는 한국시간 날짜를 따르고 확인하지 않은 해는 계산하지 않는다', () => {
    assert.deepEqual(open('2027-01-01').pressed('2027년'), [true]);

    const ui = open('2028-01-01');
    ui.change('base', '3000000');
    assert.equal(monthlyFree(ui.text()), null);
    assert.match(ui.text(), /2028 ?년 비과세 기준은 아직 확인하지 않아 계산하지 않습니다/);
    assert.deepEqual([ui.pressed('2026년'), ui.pressed('2027년')], [[false], [false]]);
    ui.click('2027년');
    assert.equal(monthlyFree(ui.text()), '0');
    ui.auto(true);
    assert.equal(monthlyFree(ui.text()), null);
});

test('화면: 생산직 필수 칸이 비면 무엇을 넣어야 하는지 알린다', () => {
    const ui = open('2027-01-01');
    ui.change('base', '2000000');
    ui.change('production', '300000');
    const box = (ui.nodes() as { type: unknown; props: Record<string, unknown> }[]).filter((n) => n.type === 'input' && n.props.type === 'checkbox');
    // 자동 설정, 식대, 자가운전 3개, 연구보조비, 생산직, 기타
    (box[6].props.onChange as (e: unknown) => void)({ target: { checked: true } });
    assert.match(ui.text(), /월정액급여·직전연도 총급여·누적 비과세액을 모두 입력하세요/);
    assert.match(ui.text(), /직전연도\( ?2026 ?년\) 총급여/);
    ui.change('prod-fixed-pay', '2600000');
    ui.change('prod-prev-salary', '37000000');
    ui.change('prod-ytd-free', '2200000');
    assert.equal(monthlyFree(ui.text()), '200,000');
    ui.change('prod-prev-salary', '37000001');
    assert.equal(monthlyFree(ui.text()), '0');
});

test('안내: 출산지원금은 지급일로 가르고 정해지지 않은 횟수 계산을 단정하지 않는다', () => {
    for (const html of [open('2026-12-31').html(), uiHarness(TaxFreeGuide).html()]) {
        const t = text(html);
        assert.match(t, /2026년 12월 31일까지 받은 돈/);
        assert.match(t, /2027년 1월 1일(부터| 이후)/);
        assert.match(t, /출산 전 임신기간/);
        assert.match(t, /지배주주와 그 친족/);
        assert.match(t, /시행령이 고쳐지지 않(았|아)/);
        assert.doesNotMatch(t, /출생(일 이후| 후) 2년 이내/);
    }
    assert.match(text(uiHarness(AllowanceGuide).html()), /2027년 1월 1일 이후 지급분부터는 6세 이하 위탁아동/);
});

test('원천징수 안내: 기본공제 소득 요건은 귀속연도로 나누고 간이세액표는 그대로 둔다', () => {
    const t = text(uiHarness(WithholdingClient).html());
    assert.match(t, /2026년 귀속까지: 연간 소득금액 100만 원 이하\. 근로소득만 있으면 총급여 500만 원 이하/);
    assert.match(t, /2027년 귀속부터: 연간 소득금액 300만 원 이하\. 근로소득만 있으면 총급여 750만 원 이하/);
    assert.match(t, /2026년 12월 24일까지 새로 공포된 간이세액표는 없습니다/);
    assert.doesNotMatch(t, /2027년 (공식 )?간이세액표/);
    // 별표 2 원문의 대표 칸: 월 300만원 가족 1명·2명, 1,000만원 가족 1명
    assert.deepEqual([[3_000_000, 1], [3_000_000, 2], [10_000_000, 1]].map(([m, f]) => lookupWithholdingTax(m, f)), [74_350, 56_850, 1_507_400]);
});
