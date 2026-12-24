import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inspectCopy } from '../scripts/ui-copy-checks.mjs';
import { load, uiHarness } from './render-support.mjs';
import { calculateCret2027, cret2027Tax, lowerOption2027, type Cret2027Input, type Taxpayer2027 } from '../src/lib/tax/rules/comprehensive-real-estate-2027.ts';
import { EMPTY_CRET_2027_FORM, cret2027Errors, cret2027FormFrom2026, cret2027Scenarios, type Cret2027Form } from '../src/lib/tax/rules/cret-2027-scenarios.ts';
import { CRET_2027_PENDING, FAIR_MARKET_2027, RATES_2027_3_OR_MORE, RATES_2027_UP_TO_2 } from '../src/lib/tax/config/verified/cret-2027.ts';

const EOK = 100_000_000;
const ok = (input: Cret2027Input) => { const r = calculateCret2027(input); assert.ok(r.ok, JSON.stringify(r)); return r; };
const one = (publishedPrice: number, resident: boolean, more: Partial<Cret2027Input> = {}) => ok({ ownership: 'oneHouse', publishedPrice, self: { resident }, ...more }).self;
const joint = (publishedPrice: number, ownershipPercent: number, a: boolean, b: boolean, more: Partial<Cret2027Input> = {}) =>
  ok({ ownership: 'spouseJoint', publishedPrice, ownershipPercent, self: { resident: a }, spouse: { resident: b }, ...more });

/* ── 독립 기대값 ── */

type Row = Record<string, unknown> & { own: string; price: number; exp: Record<string, (number | boolean)[]> };
const expected = JSON.parse(readFileSync(new URL('./cret-2027-expected.json', import.meta.url), 'utf8')) as { 열: string[]; 사례: Row[] };
const stages = (p: Taxpayer2027): Record<string, number | boolean> => ({
  price: p.publishedPrice, liable: p.liable, deduction: p.basicDeduction, base: p.taxBase, gross: p.grossTax, levied: p.propertyTax.levied,
  propertyCredit: p.propertyTax.credit, appliedPct: p.credit.appliedPercent, creditRaw: p.credit.beforeAmountCap, credit: p.credit.amount,
  excluded: p.burdenCap.excluded, cret: p.comprehensiveTax, rural: p.ruralTax, total: p.total,
});

test('2027년 종부세가 독립 검산 도구의 단계별 금액과 모두 같다', () => {
  assert.equal(expected.사례.length, 272);
  const n = (v: unknown) => (typeof v === 'number' ? v : null);
  for (const c of expected.사례) {
    const r = ok({
      ownership: c.own === 'joint' ? 'spouseJoint' : c.one ? 'oneHouse' : 'general', publishedPrice: c.price,
      ownershipPercent: typeof c.bp === 'number' ? c.bp / 10_000 : undefined, householdSingleHome: c.single !== false,
      houseCount: n(c.hc) ?? 1, residenceHousePrice: n(c.resval) ?? 0,
      self: { resident: c.res !== false, age: n(c.age), holdingYears: n(c.hold), residenceYears: n(c.resy), prevYearTotalTax: n(c.prev) },
      spouse: c.own === 'joint' ? { resident: c.sres !== false, age: n(c.sage), holdingYears: n(c.shold), residenceYears: n(c.sresy), prevYearTotalTax: n(c.sprev) } : undefined,
      propertyTaxPaid: n(c.ptax), prevYearTotalTaxSpecial: n(c.prevspecial), fairMarketPercent: n(c.fmv) ?? 70, assumeSingleHomePropertyRatio: c.pmode === 'ext',
    });
    const people: [string, Taxpayer2027 | undefined, boolean][] = [
      ['self', r.self, false], ['spouse', r.spouse ?? undefined, false],
      ['specialSelf', r.special?.self.result, r.special?.self.thresholdUnclear === true], ['specialSpouse', r.special?.spouse.result, r.special?.spouse.thresholdUnclear === true],
    ];
    const label = JSON.stringify({ ...c, exp: undefined });
    for (const [who, person, unclear] of people) {
      const want = c.exp[who];
      assert.equal(person === undefined, want === undefined, `${label} ${who}`);
      if (!person || !want) continue;
      if (unclear) { assert.equal(want[expected.열.indexOf('liable')], false, label); assert.equal(person.total, want[expected.열.length], `${label} ${who}`); continue; }
      const got = stages(person);
      expected.열.forEach((key, i) => {
        if (!person.liable && ['levied', 'appliedPct'].includes(key)) return;
        assert.equal(got[key], want[i], `${label} ${who} ${key}`);
      });
    }
  }
});

/* ── 세율표 ── */

test('2027년 세율표는 누진공제 방식·구간별 합산 방식과 같고 경계에서 이어진다', () => {
  for (const [houses, table] of [[2, RATES_2027_UP_TO_2], [3, RATES_2027_3_OR_MORE]] as const) {
    table.forEach(([from, base, rate], i) => {
      let sum = 0;
      for (let k = 0; k < i; k++) sum += ((table[k + 1][0] - table[k][0]) * table[k][2]) / 1000;
      assert.equal(base, sum, `${houses}주택 ${from} 기초세액`);
      for (const b of [from - 1, from, from + 1, from + 1000]) {
        if (b < 0) continue;
        let slices = BigInt(0);
        table.forEach(([lo, , r], k) => { const hi = table[k + 1]?.[0] ?? Infinity; if (b > lo) slices += BigInt(Math.min(b, hi) - lo) * BigInt(r); });
        assert.equal(cret2027Tax(b, houses), Number(slices / BigInt(1000)), `${houses}주택 ${b} 구간별 합산`);
      }
      const deduction = (from * rate) / 1000 - base;
      assert.equal(cret2027Tax(from + 1_000_000, houses), ((from + 1_000_000) * rate) / 1000 - deduction, '누진공제');
    });
  }
  assert.deepEqual(RATES_2027_UP_TO_2.map((r) => r[2]), [5, 7, 13, 15, 20, 27, 35]);
  assert.deepEqual(RATES_2027_3_OR_MORE.map((r) => r[2]), [5, 7, 13, 20, 30, 40, 50]);
});

/* ── 납세의무와 기본공제 ── */

test('거주하지 않는 1세대 1주택은 12억원을 넘어도 14억원까지 납세의무가 없고, 넘으면 12억원을 뺀 나머지에 과세한다', () => {
  for (const price of [12 * EOK, 12 * EOK + 1, 13 * EOK, 14 * EOK - 1, 14 * EOK]) {
    const p = one(price, false);
    assert.equal(p.liable, false); assert.equal(p.taxBase, 0); assert.equal(p.total, 0);
  }
  const p = one(14 * EOK + 1, false);
  assert.equal(p.liable, true); assert.equal(p.basicDeduction, 12 * EOK); assert.equal(p.taxBase, 140_000_000); assert.equal(p.grossTax, 700_000);
  const home = one(14 * EOK + 1, true);
  assert.equal(home.basicDeduction, 14 * EOK); assert.equal(home.total, 0);
});

test('공동명의는 각자 9억원을 넘는 사람만 납세의무가 있고 공제는 거주 여부로 따로 정한다', () => {
  assert.equal(joint(18 * EOK, 50, false, false).separateTotal, 0);
  const r = joint(20 * EOK, 60, true, false);
  assert.deepEqual([r.self.liable, r.self.basicDeduction, r.spouse!.liable], [true, 9 * EOK, false]);
  const s = joint(20 * EOK, 50, false, true);
  assert.deepEqual([s.self.basicDeduction, s.spouse!.basicDeduction], [6 * EOK, 9 * EOK]);
  assert.ok(s.self.total > s.spouse!.total);
  // 본인과 배우자를 바꿔 넣어도 합계와 가장 적은 금액이 같다
  for (const share of [50, 60, 70, 80, 90, 99]) for (const price of [18, 20, 24, 28, 30, 50]) {
    const a = joint(price * EOK, share, true, false); const b = joint(price * EOK, 100 - share, false, true);
    assert.equal(a.separateTotal, b.separateTotal); assert.equal(lowerOption2027(a)?.total, lowerOption2027(b)?.total);
  }
});

test('그 밖의 소유자는 9억원 기준으로 납세의무를, 거주주택 비중으로 공제를 정한다', () => {
  const g = (publishedPrice: number, residenceHousePrice: number, houseCount = 2) => ok({ ownership: 'general', publishedPrice, residenceHousePrice, houseCount, self: { resident: residenceHousePrice > 0 } }).self;
  assert.equal(g(9 * EOK, 0).liable, false);
  assert.equal(g(9 * EOK + 1, 0).basicDeduction, 4 * EOK);
  assert.equal(g(9 * EOK + 1, 0).taxBase, 350_000_000);
  assert.equal(g(20 * EOK, 10 * EOK).basicDeduction, 650_000_000);
  assert.equal(g(20 * EOK, 20 * EOK).basicDeduction, 9 * EOK);
  assert.ok(g(40 * EOK, 0, 3).grossTax > g(40 * EOK, 0, 2).grossTax);
});

test('특례에 14억원 기준이 적용되는지 불분명한 경우를 0원으로 확정하지 않는다', () => {
  const r = joint(13 * EOK, 99, false, false);
  assert.equal(r.special!.self.thresholdUnclear, true); assert.ok(r.special!.self.result.total > 0);
  assert.equal(lowerOption2027(r), null);
  // 각자 납세가 0원이면 특례 기준과 관계없이 가장 적은 금액은 0원이다
  assert.deepEqual(lowerOption2027(joint(13 * EOK, 50, false, false)), { total: 0, option: 'separate' });
  assert.equal(joint(13 * EOK, 99, true, true).special!.self.thresholdUnclear, false);
});

/* ── 세액공제 ── */

test('거주기간 공제와 보유기간 공제는 더하지 않고 큰 쪽 하나만 쓴다', () => {
  const credit = (age: number | null, holdingYears: number, residenceYears: number) => ok({ ownership: 'oneHouse', publishedPrice: 20 * EOK, self: { resident: true, age, holdingYears, residenceYears } }).self.credit;
  assert.deepEqual([credit(null, 20, 0).appliedPercent, credit(null, 20, 0).used], [25, 'holding']);
  assert.deepEqual([credit(null, 20, 5).appliedPercent, credit(null, 20, 5).used], [25, 'holding']);
  assert.deepEqual([credit(null, 14, 5).appliedPercent, credit(null, 14, 5).used], [20, 'same']);
  assert.deepEqual([credit(null, 20, 10).appliedPercent, credit(null, 20, 10).used], [40, 'residence']);
  assert.deepEqual([credit(69, 15, 15).appliedPercent, credit(69, 15, 15).percentCapped], [80, false]);
  assert.deepEqual([credit(70, 15, 15).appliedPercent, credit(70, 15, 15).percentCapped], [80, true]);
});

test('2027년 세액공제는 800만원까지다', () => {
  // 공정시장가액비율 100%, 재산세 0원, 공제율 80%로 산출세액을 9,999,999 / 10,000,000 / 10,000,002원에 맞춘다
  for (const [base, raw, amount] of [[1_092_307_692, 7_999_999, 7_999_999], [1_092_307_693, 8_000_000, 8_000_000], [1_092_307_847, 8_000_001, 8_000_000]] as const) {
    const p = ok({ ownership: 'oneHouse', publishedPrice: 14 * EOK + base, fairMarketPercent: 100, propertyTaxPaid: 0, self: { resident: true, age: 70, holdingYears: 15, residenceYears: 15 } }).self;
    assert.deepEqual([p.credit.beforeAmountCap, p.credit.amount, p.credit.amountCapped], [raw, amount, raw > amount]);
  }
});

test('거주기간이 보유기간보다 길거나 음수·소수이면 계산 함수와 화면 검사가 모두 막는다', () => {
  for (const [holdingYears, residenceYears] of [[5, 6], [null, 3], [-1, 0], [5, 1.5]] as const) {
    assert.equal(calculateCret2027({ ownership: 'oneHouse', publishedPrice: 20 * EOK, self: { resident: true, holdingYears, residenceYears } }).ok, false, `${holdingYears}/${residenceYears}`);
  }
  const f = (patch: Partial<Cret2027Form>): Cret2027Form => ({ ...EMPTY_CRET_2027_FORM, publishedPrice: '2000000000', residence: 'yes', ...patch });
  for (const patch of [{ holdingYears: '5', residenceYears: '6' }, { residenceYears: '3' }, { holdingYears: '-1' }, { holdingYears: '5', residenceYears: '1.5' }]) {
    assert.ok(Object.keys(cret2027Errors(f(patch))).length > 0); assert.equal(cret2027Scenarios(f(patch)), null);
  }
  assert.equal(cret2027Scenarios(f({ holdingYears: '5', residenceYears: '5' }))!.length, 1);
});

/* ── 재산세·세부담 상한·미확정 비율 ── */

test('재산세 미입력(추정)과 0원 입력을 구분하고, 공제는 산출세액을 넘지 않는다', () => {
  const none = one(20 * EOK, true); const zero = one(20 * EOK, true, { propertyTaxPaid: 0 });
  assert.deepEqual([none.propertyTax.estimated, none.propertyTax.levied, zero.propertyTax.estimated, zero.propertyTax.credit], [true, 4_170_000, false, 0]);
  const huge = one(20 * EOK, true, { propertyTaxPaid: 900_000_000 });
  assert.equal(huge.propertyTax.credit, huge.grossTax); assert.equal(huge.total, 0);
});

test('법률이 정한 범위를 벗어난 공정시장가액비율은 쓰지 않는다 (2026년 60% 포함)', () => {
  assert.equal(FAIR_MARKET_2027.decreedPercent, null);
  for (const fairMarketPercent of [60, 69, 101, 70.5]) assert.equal(calculateCret2027({ ownership: 'oneHouse', publishedPrice: 20 * EOK, self: { resident: true }, fairMarketPercent }).ok, false);
  assert.equal(one(20 * EOK, true).taxBase, 420_000_000);
  assert.equal(one(20 * EOK, true, { fairMarketPercent: 100 }).taxBase, 600_000_000);
});

/* ── 화면 ── */

const CLIENT = 'src/app/comprehensive-real-estate-tax-calculator/ComprehensiveRealEstateTaxClient.tsx';
type N = { type: unknown; props: Record<string, unknown> };
function screen(initialDate: string) {
  const { default: Client } = load(CLIENT);
  const view = uiHarness(Client, { initialDate });
  const nodes = () => view.nodes() as N[];
  const text = () => view.html().replace(/<span class="sr-only[^>]*>[^<]*<\/span>/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;| /g, ' ').replace(/\s+/g, ' ');
  const pressed = () => nodes().filter((n) => n.type === 'button' && n.props['aria-pressed'] === true).map((n) => (n.props.children as unknown[])[0]);
  const pick = (year: number) => (nodes().find((n) => n.type === 'button' && Array.isArray(n.props.children) && n.props.children[0] === year)!.props.onClick as () => void)();
  const set = (patch: Partial<Cret2027Form>) => (view.props('Cret2027Form')!.onChange as (p: Partial<Cret2027Form>) => void)(patch);
  const auto = () => nodes().find((n) => n.props.id === 'autoYear')!.props;
  return { view, text, pressed, pick, set, auto, form: () => view.props('Cret2027Form') };
}

test('과세연도는 한국시간 올해가 기본이고, 2027년 화면은 2026년 기준으로 계산하지 않는다', () => {
  assert.deepEqual(screen('2026-12-31').pressed(), [2026]);
  const s = screen('2027-01-01');
  assert.deepEqual(s.pressed(), [2027]);
  s.set({ publishedPrice: '1300000000', residence: 'no' });
  assert.match(s.text(), /납세의무 없음/); assert.doesNotMatch(s.text(), /2026년 최종 예상 납부액/);
  s.set({ publishedPrice: '2000000000', residence: 'yes' });
  assert.match(s.text(), /2027년 조건부 예상액 · 공정시장가액비율 70% 가정/); assert.match(s.text(), /1,598,400 ?원/);
  assert.match(s.text(), /확정 세액이 아닙니다/); assert.doesNotMatch(s.text(), /최종 예상 납부액/);
  inspectCopy(s.view.html(), '종부세 2027');
});

test('연도별 입력값은 섞이지 않고 되돌아오면 복구된다', () => {
  const s = screen('2026-12-24');
  s.view.change('publishedPrice', '1750000000'); s.view.change('age', '62'); s.view.change('holdingYears', '11'); s.view.change('propertyTaxPaid', '2131400'); s.view.change('prevYearTotalTax', '2400000');
  assert.match(s.text(), /579,640원/);
  s.pick(2027);
  assert.deepEqual((s.form()!.value as Cret2027Form), EMPTY_CRET_2027_FORM);
  assert.match(s.text(), /주택 공시가격을 입력하면 계산됩니다/); assert.doesNotMatch(s.text(), /579,640/);
  s.set({ publishedPrice: '3000000000', residence: 'yes', propertyTaxPaid: '1000000' });
  const in2027 = s.text();
  s.pick(2026); assert.match(s.text(), /579,640원/);
  s.pick(2027); assert.equal(s.text(), in2027);
  // 가져오기는 직접 눌렀을 때만, 뜻이 같은 값만 옮긴다
  (s.form()!.onCopyFrom2026 as () => void)();
  const v = s.form()!.value as Cret2027Form;
  assert.deepEqual([v.publishedPrice, v.age, v.holdingYears, v.propertyTaxPaid, v.prevYearTotalTax, v.residence], ['1750000000', '63', '12', '', '', 'unknown']);
  assert.equal(screen('2027-02-01').form()!.onCopyFrom2026, undefined);
});

test('거주 여부를 모르면 하나로 정하지 않고 두 경우를 모두 보여 준다', () => {
  const s = screen('2027-03-02');
  s.set({ publishedPrice: '2000000000' });
  let t = s.text();
  assert.match(t, /거주 여부에 따라 세액이 달라집니다/); assert.match(t, /1,598,400 ?원/); assert.match(t, /2,371,200 ?원/); assert.doesNotMatch(t, /조건부 예상액 ·/);
  s.set({ ownership: 'spouseJoint' });
  assert.equal(cret2027Scenarios(s.form()!.value as Cret2027Form)!.length, 4);
  s.set({ residence: 'yes', spouseResidence: 'no' }); t = s.text();
  assert.match(t, /부부가 각자 낼 때의 합계/); assert.match(t, /자동으로 적용된다는 뜻은 아닙니다/);
  s.set({ ownership: 'general', residence: 'yes' }); assert.match(s.text(), /거주하는 주택의 공시가격을 입력하면 계산됩니다/); assert.equal(s.view.props('Cret2027Result'), undefined);
});

test('오류가 있으면 이전 결과를 지우고, 고치면 다시 계산한다', () => {
  const s = screen('2027-03-02');
  s.set({ publishedPrice: '2000000000', residence: 'yes', holdingYears: '10', residenceYears: '10' });
  assert.ok(s.view.props('Cret2027Result'));
  for (const bad of [{ residenceYears: '11' }, { publishedPrice: '-5' }, { fairMarketPercent: '60' }]) {
    const before = s.form()!.value as Cret2027Form;
    s.set(bad); assert.equal(s.view.props('Cret2027Result'), undefined); assert.match(s.text(), /입력값을 고치면 계산됩니다/);
    s.set(before); assert.ok(s.view.props('Cret2027Result'));
  }
});

test('2028년은 계산하지도 입력받지도 않아 2027년 값을 덮어쓰지 않는다', () => {
  const s = screen('2028-01-01');
  assert.deepEqual(s.pressed(), []); assert.match(s.text(), /2028년 종합부동산세 기준은 아직 확인하지 않아 계산하지 않습니다/);
  assert.equal(s.form(), undefined); assert.equal(s.view.props('Cret2027Result'), undefined);
  s.pick(2027); s.set({ publishedPrice: '2000000000', residence: 'yes' }); assert.match(s.text(), /1,598,400 ?원/);
  (s.auto().onChange as (e: unknown) => void)({ target: { checked: true } }); assert.equal(s.form(), undefined);
  s.pick(2027); assert.match(s.text(), /1,598,400 ?원/);
});

test('전자고지 세액공제는 2026년 화면에만 있다', () => {
  const s = screen('2026-12-24');
  assert.match(s.text(), /전자고지 세액공제 적용/);
  s.pick(2027); s.set({ publishedPrice: '2000000000', residence: 'yes' });
  assert.doesNotMatch(s.text(), /전자고지 세액공제 적용/); assert.match(s.text(), /⑪ 전자고지 세액공제 없음/);
});

test('2026년 값에서 옮길 때 1세대 1주택이 아니면 그 밖의 소유자로 옮긴다', () => {
  const v = cret2027FormFrom2026({ publishedPrice: '3000000000', ownershipType: 'sole', ownershipPercent: '50', householdSingleHome: true, isOneHouse: false, houseCount: '3', age: '', holdingYears: 'x' });
  assert.deepEqual([v.ownership, v.houseCount, v.age, v.holdingYears], ['general', '3', '', '']);
  assert.ok(CRET_2027_PENDING.length >= 4);
});
