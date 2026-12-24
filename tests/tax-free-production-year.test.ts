// 생산직 비과세의 직전연도 총급여·누적 비과세액은 지급 연도별로 따로 쓴다 (소득세법 시행령 제17조 제1항·제2항).
// 기대 금액은 "240만원 − 그해 이미 적용받은 금액"과 요건 금액으로 손계산한 값이다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, uiHarness } from './render-support.mjs';

const { default: TaxFreeIncomeClient } = load('src/app/tax-free-income-calculator/TaxFreeIncomeClient.tsx');
type Node = { type: unknown; props: Record<string, unknown> };

function open(initialDate = '2026-12-31') {
    const ui = uiHarness(TaxFreeIncomeClient, { initialDate });
    const nodes = () => ui.nodes() as Node[];
    const text = () => ui.html().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    return {
        change: ui.change,
        text,
        value: (id: string) => nodes().find((n) => n.props.id === id)!.props.value,
        year: (y: number) => (nodes().find((n) => n.type === 'button' && [n.props.children].flat().join('') === `${y}년`)!.props.onClick as () => void)(),
        // 체크박스 순서: 자동 설정, 식대, 자가운전 3개, 연구보조비, 생산직, 기타
        production: (checked: boolean) =>
            (nodes().filter((n) => n.type === 'input' && n.props.type === 'checkbox')[6].props.onChange as (e: unknown) => void)({ target: { checked } }),
        /** 월 비과세 금액. 결과가 없으면 null */
        free: () => text().match(/월 비과세 금액 ([\d,]+) ?원/)?.[1] ?? null,
        perYear(prev: string, ytd: string) { ui.change('prod-prev-salary', prev); ui.change('prod-ytd-free', ytd); },
    };
}

function start(year: number) {
    const ui = open();
    ui.year(year);
    ui.change('base', '2000000');
    ui.change('production', '300000');
    ui.production(true);
    ui.change('prod-fixed-pay', '2200000');
    return ui;
}

test('2026년 누적액과 총급여를 2027년 계산에 쓰지 않는다', () => {
    const ui = start(2026);
    ui.perYear('32000000', '2400000');
    assert.equal(ui.free(), '0');

    ui.year(2027);
    assert.equal(ui.value('prod-prev-salary'), '');
    assert.equal(ui.value('prod-ytd-free'), '');
    assert.equal(ui.free(), null, '2027년 값을 넣기 전에는 결과가 없어야 한다');
    assert.match(ui.text(), /2027 ?년 지급분을 계산하려면 직전연도\(2026년\) 총급여, 2027년 누적 비과세액 입력이 필요합니다/);
    assert.deepEqual(['base', 'production', 'prod-fixed-pay'].map(ui.value), ['2,000,000', '300,000', '2,200,000']);

    ui.change('prod-prev-salary', '32000000');
    assert.equal(ui.free(), null, '누적액이 빈칸이면 0원으로 보지 않는다');
    ui.change('prod-ytd-free', '0');
    assert.equal(ui.free(), '300,000');
});

test('연도를 되풀이해 바꿔도 각 해의 값과 결과가 그대로 돌아온다', () => {
    const ui = start(2026);
    ui.perYear('37000000', '2399999');
    ui.year(2027);
    ui.perYear('37000001', '0');
    for (let i = 0; i < 20; i++) {
        ui.year(2026);
        assert.deepEqual([ui.value('prod-prev-salary'), ui.value('prod-ytd-free'), ui.free()], ['37,000,000', '2,399,999', '1']);
        ui.year(2027);
        assert.deepEqual([ui.value('prod-prev-salary'), ui.value('prod-ytd-free'), ui.free()], ['37,000,001', '0', '0']);
    }
    // 한 해의 값을 고치거나 지워도 다른 해에는 닿지 않는다.
    ui.perYear('32000000', '');
    ui.year(2026);
    assert.equal(ui.free(), '1');
    ui.year(2027);
    assert.equal(ui.free(), null);
});

test('경계: 두 해 모두 같은 요건과 새로 시작하는 연 240만원 한도를 쓴다', () => {
    for (const year of [2026, 2027]) {
        const ui = start(year);
        for (const [ytd, expected] of [['0', '300,000'], ['2100000', '300,000'], ['2399999', '1'], ['2400000', '0'], ['2400001', '0']]) {
            ui.perYear('32000000', ytd);
            assert.equal(ui.free(), expected, `${year} 누적 ${ytd}`);
        }
        for (const [prev, expected] of [['0', '300,000'], ['36999999', '300,000'], ['37000000', '300,000'], ['37000001', '0']]) {
            ui.perYear(prev, '0');
            assert.equal(ui.free(), expected, `${year} 총급여 ${prev}`);
        }
    }
});

test('빈칸·잘못된 입력은 결과를 보류하고, 생산직을 쓰지 않으면 막지 않는다', () => {
    const ui = start(2027);
    for (const id of ['prod-prev-salary', 'prod-ytd-free']) {
        ui.perYear('32000000', '0');
        for (const bad of ['', '-1', '1.5']) {
            ui.change(id, bad);
            assert.equal(ui.free(), null, `${id} ${bad}`);
        }
        ui.change(id, '0');
        assert.equal(ui.free(), '300,000');
    }
    ui.year(2026);
    assert.equal(ui.free(), null);
    ui.production(false);
    assert.equal(ui.free(), '0');
    assert.doesNotMatch(ui.text(), /입력이 필요합니다/);
    ui.production(true);
    assert.equal(ui.free(), null);
    ui.year(2027);
    assert.equal(ui.free(), '300,000');
});

test('안내: 고른 지급 연도와 그 전해를 적고, 옮겨 쓰라고 하지 않는다', () => {
    for (const year of [2026, 2027]) {
        const ui = start(year);
        const t = ui.text().replace(/(\d) (?=년)/g, '$1');
        assert.match(t, new RegExp(`직전연도\\( ?${year - 1}년\\) 총급여`));
        assert.match(t, new RegExp(`${year - 1}년 총급여가 없으면 0을 입력하세요`));
        assert.match(t, new RegExp(`연 240만원 한도 중 ${year}년에 이미 사용한 금액`));
        assert.match(t, /연도별로 따로 입력합니다/);
        assert.match(t, /한도는 해마다 새로 시작/);
        assert.doesNotMatch(t, /연도를 바꿔도 입력한 금액은 그대로 둡니다/);
    }
});
