import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  AGE_CREDIT_TABLE,
  BASIC_DEDUCTION_GENERAL,
  BASIC_DEDUCTION_ONE_HOUSE,
  CRET_FAIR_MARKET_RATIO,
  HOLDING_CREDIT_TABLE,
  LAST_VERIFIED_CRET_YEAR,
  PROPERTY_TAX_CREDIT_NUMERATOR_PERMILLE,
  RURAL_TAX_RATE,
  TAX_BURDEN_CAP_RATE,
  calculateComprehensiveRealEstateTax,
  compareJointOneHouseSpecial,
  cretRateTable,
  cretTaxByTable,
  lookupCreditPercent,
  type CretInput,
  type CretSuccess,
} from "../src/lib/tax/rules/comprehensive-real-estate.ts";
import { propertyStandardTax } from "../src/lib/tax/rules/property-tax.ts";

const ok = (input: CretInput): CretSuccess => {
  const r = calculateComprehensiveRealEstateTax(input);
  if (!r.ok) throw new Error(`계산 실패: ${r.errors.join(" / ")}`);
  return r;
};

const base: CretInput = {
  year: 2026,
  publishedPriceTotal: 2_000_000_000,
  ownershipType: "sole",
  isOneHouseOneHousehold: true,
  houseCount: 1,
  age: null,
  holdingYears: null,
};

/* ------------------------------------------------------------------ */
/* 세율표 경계 — 법 제9조 제1항                                          */
/* ------------------------------------------------------------------ */

describe("주택분 세율표 경계", () => {
  const t2 = cretRateTable(2);
  const t3 = cretRateTable(3);

  it("2주택 이하 세율표의 각 구간 경계값", () => {
    assert.equal(cretTaxByTable(0, t2), 0);
    assert.equal(cretTaxByTable(300_000_000, t2), 1_500_000);
    assert.equal(cretTaxByTable(600_000_000, t2), 3_600_000);
    assert.equal(cretTaxByTable(1_200_000_000, t2), 9_600_000);
    assert.equal(cretTaxByTable(2_500_000_000, t2), 26_500_000);
    assert.equal(cretTaxByTable(5_000_000_000, t2), 64_000_000);
    assert.equal(cretTaxByTable(9_400_000_000, t2), 152_000_000);
    assert.equal(cretTaxByTable(10_000_000_000, t2), 168_200_000);
  });

  it("3주택 이상 세율표의 각 구간 경계값", () => {
    assert.equal(cretTaxByTable(300_000_000, t3), 1_500_000);
    assert.equal(cretTaxByTable(600_000_000, t3), 3_600_000);
    assert.equal(cretTaxByTable(1_200_000_000, t3), 9_600_000);
    assert.equal(cretTaxByTable(2_500_000_000, t3), 35_600_000);
    assert.equal(cretTaxByTable(5_000_000_000, t3), 110_600_000);
    assert.equal(cretTaxByTable(9_400_000_000, t3), 286_600_000);
    assert.equal(cretTaxByTable(10_000_000_000, t3), 316_600_000);
  });

  it("12억원 이하 구간은 두 표가 같다", () => {
    for (const tb of [1, 300_000_000, 600_000_000, 900_000_000, 1_200_000_000]) {
      assert.equal(cretTaxByTable(tb, t2), cretTaxByTable(tb, t3));
    }
  });

  it("12억원을 넘으면 3주택 이상 세율이 더 무겁다", () => {
    assert.ok(cretTaxByTable(1_200_000_001, t3) > cretTaxByTable(1_200_000_001, t2));
  });

  it("주택 수 2와 3의 경계에서 표가 바뀐다", () => {
    assert.equal(cretRateTable(2), cretRateTable(1));
    assert.notEqual(cretRateTable(3), cretRateTable(2));
    assert.equal(cretRateTable(10), cretRateTable(3));
  });
});

/* ------------------------------------------------------------------ */
/* 기본공제와 과세표준 — 법 제8조 제1항, 영 제2조의4                      */
/* ------------------------------------------------------------------ */

describe("기본공제와 과세표준", () => {
  it("1세대 1주택자는 12억원, 그 밖은 9억원을 공제한다", () => {
    assert.equal(ok(base).basicDeduction, BASIC_DEDUCTION_ONE_HOUSE);
    assert.equal(ok({ ...base, isOneHouseOneHousehold: false }).basicDeduction, BASIC_DEDUCTION_GENERAL);
  });

  it("공시가격이 공제금액 이하이면 세액이 0이다", () => {
    const r = ok({ ...base, publishedPriceTotal: BASIC_DEDUCTION_ONE_HOUSE });
    assert.equal(r.taxBase, 0);
    assert.equal(r.totalPayable, 0);
    assert.equal(r.notes.some((n) => n.includes("납세의무가 없습니다")), true);
  });

  it("공제금액을 1원 넘으면 과세표준이 생긴다", () => {
    const r = ok({ ...base, publishedPriceTotal: BASIC_DEDUCTION_ONE_HOUSE + 1_000_000 });
    assert.equal(r.afterDeduction, 1_000_000);
    assert.equal(r.taxBase, 600_000);
  });

  it("과세표준 = (공시가격 − 공제) × 공정시장가액비율 60%", () => {
    const r = ok(base); // 20억 − 12억 = 8억
    assert.equal(r.fairMarketRatio, CRET_FAIR_MARKET_RATIO);
    assert.equal(r.afterDeduction, 800_000_000);
    assert.equal(r.taxBase, 480_000_000);
  });
});

/* ------------------------------------------------------------------ */
/* 재산세 중복분 공제 — 법 제9조 제3항, 영 제4조의3                       */
/* ------------------------------------------------------------------ */

describe("재산세 중복분 공제", () => {
  /*
   * 계산식 — 시행규칙 별지 제35호서식 ⑩ = ⑦ × ⑧ ÷ ⑨
   *   분자 ⑧ = 종부세 과세표준 × 재산세 공정시장가액비율 × 0.4% (누진공제 없음)
   *   분모 ⑨ = (공시가격 × 재산세 공정시장가액비율)에 재산세 누진세율 적용
   * 아래 기대값은 모두 이 식으로 손계산한 값이다.
   */

  it("1세대 1주택 20억 주택의 공제액", () => {
    const r = ok(base);
    // 재산세 공정시장가액비율 45% (1세대 1주택, 6억 초과)
    assert.equal(r.propertyTaxCredit.fmvRatio, 0.45);
    assert.equal(r.propertyTaxCredit.propertyTaxBase, 900_000_000);
    // 분모: 9억에 누진세율 = 570,000 + 6억 × 0.4% = 2,970,000
    assert.equal(r.propertyTaxCredit.denominator, 2_970_000);
    // 분자: 과세표준 4.8억 × 45% × 0.4% = 864,000
    assert.equal(r.propertyTaxCredit.numerator, 864_000);
    // 재산세 추정액이 분모와 같으므로 공제액 = 분자
    assert.equal(r.propertyTaxCredit.amount, 864_000);
    assert.equal(r.grossTax, 2_760_000);
    assert.equal(r.calculatedTax, 1_896_000);
  });

  it("1세대 1주택이 아니면 재산세 공정시장가액비율이 60%다", () => {
    const r = ok({ ...base, isOneHouseOneHousehold: false, houseCount: 2 });
    assert.equal(r.propertyTaxCredit.fmvRatio, 0.6);
    assert.equal(r.propertyTaxCredit.propertyTaxBase, 1_200_000_000);
    // 분모: 12억에 누진세율 = 570,000 + 9억 × 0.4% = 4,170,000
    assert.equal(r.propertyTaxCredit.denominator, 4_170_000);
    // 분자: 과세표준 6.6억 × 60% × 0.4% = 1,584,000
    assert.equal(r.propertyTaxCredit.numerator, 1_584_000);
    assert.equal(r.grossTax, 4_200_000);
    assert.equal(r.calculatedTax, 2_616_000);
  });

  it("실제 재산세를 입력하면 그 금액으로 안분한다", () => {
    const estimated = ok(base);
    const given = ok({ ...base, propertyTaxPaid: 1_485_000 }); // 추정치의 절반
    assert.equal(estimated.propertyTaxCredit.estimated, true);
    assert.equal(given.propertyTaxCredit.estimated, false);
    // 1,485,000 × 864,000 ÷ 2,970,000 = 432,000
    assert.equal(given.propertyTaxCredit.amount, 432_000);
  });

  it("공제액은 세율 적용액을 넘지 않는다", () => {
    const r = ok({ ...base, publishedPriceTotal: 1_210_000_000, propertyTaxPaid: 999_999_999 });
    assert.equal(r.propertyTaxCredit.amount, r.grossTax);
    assert.equal(r.calculatedTax, 0);
  });

  it("재산세를 입력하지 않으면 추정 안내가 붙는다", () => {
    assert.equal(ok(base).notes.some((n) => n.includes("실제 재산세 본세를 입력")), true);
  });

  it("분자 세율 0.4%는 재산세 표준세율표의 최고 구간 세율과 같다", () => {
    // 3억원 초과 구간에서 과세표준 100만원이 늘 때 늘어나는 세액 = 4,000원
    const marginal = propertyStandardTax(301_000_000) - propertyStandardTax(300_000_000);
    assert.equal(marginal, 4_000);
    assert.equal(PROPERTY_TAX_CREDIT_NUMERATOR_PERMILLE, 4);
  });
});

/* ------------------------------------------------------------------ */
/* 재산세 중복분 공제 — 분자 산식 회귀 검사                               */
/* ------------------------------------------------------------------ */

/*
 * 2026-12-11 이전에는 분자에도 재산세 누진세율을 적용했다. 재산세가 0원이거나 추정값뿐인 사례는
 * 그 오류를 가려내지 못하므로, 재산세가 실제로 부과됐고 두 산식의 결과가 달라지는 가상 사례를 둔다.
 * 금액은 모두 지어낸 것이고, 기대값은 서식 ⑧·⑨ 산식으로 손계산했다.
 */
describe("재산세 중복분 공제 — 분자에는 누진세율을 적용하지 않는다", () => {
  it("1세대 1주택 17.5억 · 재산세 2,131,400원 — 단계별 금액", () => {
    const r = ok({
      ...base,
      publishedPriceTotal: 1_750_000_000,
      age: 62,
      holdingYears: 11,
      propertyTaxPaid: 2_131_400,
      prevYearTotalTax: 2_400_000,
    });
    // (17.5억 − 12억) × 60% = 3.3억
    assert.equal(r.taxBase, 330_000_000);
    // 150만 + 3천만 × 0.7% = 1,710,000
    assert.equal(r.grossTax, 1_710_000);
    assert.equal(r.propertyTaxCredit.fmvRatio, 0.45);
    // 분자: 3.3억 × 45% × 0.4% = 594,000
    assert.equal(r.propertyTaxCredit.numerator, 594_000);
    // 분모: 17.5억 × 45% = 7.875억 → 570,000 + 4.875억 × 0.4% = 2,520,000
    assert.equal(r.propertyTaxCredit.denominator, 2_520_000);
    assert.equal(r.propertyTaxCredit.leviedPropertyTax, 2_131_400);
    // 2,131,400 × 594,000 ÷ 2,520,000 = 502,401.42… → 502,401
    assert.equal(r.propertyTaxCredit.amount, 502_401);
    assert.equal(r.calculatedTax, 1_207_599);
    // 연령 20% + 보유 40% = 60% → 1,207,599 × 60% = 724,559.4 → 724,559
    assert.equal(r.taxCredits.appliedPercent, 60);
    assert.equal(r.taxCredits.amount, 724_559);
    assert.equal(r.afterCredits, 483_040);
    // 재산세 2,131,400 + 종부세 483,040 = 2,614,440 ≤ 2,400,000 × 150% = 3,600,000
    assert.equal(r.burdenCap.applied, false);
    assert.equal(r.comprehensiveTax, 483_040);
    // 483,040 × 20% = 96,608 → 96,600
    assert.equal(r.ruralTax, 96_600);
    assert.equal(r.totalPayable, 579_640);
  });

  it("분자에 누진세율을 적용한 값(192,750원)과 다르다", () => {
    const r = ok({ ...base, publishedPriceTotal: 1_750_000_000, propertyTaxPaid: 2_131_400 });
    // 예전 산식: 3.3억 × 45% = 1.485억에 누진세율 = 60,000 + 8,850만 × 0.15% = 192,750
    const progressive = propertyStandardTax(330_000_000 * 0.45);
    assert.equal(Math.round(progressive), 192_750);
    assert.notEqual(r.propertyTaxCredit.numerator, Math.round(progressive));
    // 예전 산식의 공제액은 2,131,400 × 192,750 ÷ 2,520,000 = 163,026원이었다
    assert.notEqual(r.propertyTaxCredit.amount, 163_026);
    assert.equal(r.propertyTaxCredit.amount, 502_401);
  });

  it("일반 소유자 2주택 합산 14.3억 · 재산세 2,345,600원 — 비율 60%로 계산한다", () => {
    const r = ok({
      ...base,
      publishedPriceTotal: 1_430_000_000,
      isOneHouseOneHousehold: false,
      houseCount: 2,
      propertyTaxPaid: 2_345_600,
    });
    // (14.3억 − 9억) × 60% = 3.18억
    assert.equal(r.taxBase, 318_000_000);
    // 150만 + 1,800만 × 0.7% = 1,626,000
    assert.equal(r.grossTax, 1_626_000);
    assert.equal(r.propertyTaxCredit.fmvRatio, 0.6);
    // 분자: 3.18억 × 60% × 0.4% = 763,200
    assert.equal(r.propertyTaxCredit.numerator, 763_200);
    // 분모: 14.3억 × 60% = 8.58억 → 570,000 + 5.58억 × 0.4% = 2,802,000
    assert.equal(r.propertyTaxCredit.denominator, 2_802_000);
    // 2,345,600 × 763,200 ÷ 2,802,000 = 638,887.19… → 638,887
    assert.equal(r.propertyTaxCredit.amount, 638_887);
    assert.equal(r.calculatedTax, 987_113);
  });

  it("공동명의 지분 과세에도 같은 분자 산식을 쓴다", () => {
    const r = ok({
      ...base,
      publishedPriceTotal: 2_300_000_000,
      ownershipType: "spouseJoint",
      ownershipRatio: 0.5,
      isOneHouseOneHousehold: false,
      propertyTaxPaid: 1_712_300,
    });
    // 23억 × 50% = 11.5억, (11.5억 − 9억) × 60% = 1.5억
    assert.equal(r.publishedPrice, 1_150_000_000);
    assert.equal(r.taxBase, 150_000_000);
    assert.equal(r.grossTax, 750_000);
    // 종부세에서는 1세대 1주택자가 아니지만 재산세에서는 1세대 1주택 → 45%
    assert.equal(r.treatedAsOneHouse, false);
    assert.equal(r.propertyTaxCredit.singleHomeForPropertyTax, true);
    assert.equal(r.propertyTaxCredit.fmvRatio, 0.45);
    // 분자: 1.5억 × 45% × 0.4% = 270,000
    assert.equal(r.propertyTaxCredit.numerator, 270_000);
    // 분모: 11.5억 × 45% = 5.175억 → 570,000 + 2.175억 × 0.4% = 1,440,000
    assert.equal(r.propertyTaxCredit.denominator, 1_440_000);
    // 1,712,300 × 270,000 ÷ 1,440,000 = 321,056.25 → 321,056
    assert.equal(r.propertyTaxCredit.amount, 321_056);
    assert.equal(r.calculatedTax, 428_944);
  });

  it("공동명의 1주택자 특례에는 1세대 1주택 비율 45%를 쓴다", () => {
    const r = ok({
      ...base,
      publishedPriceTotal: 1_750_000_000,
      ownershipType: "spouseJoint",
      ownershipRatio: 0.5,
      isOneHouseOneHousehold: false,
      applyJointOneHouseSpecial: true,
      propertyTaxPaid: 2_131_400,
    });
    assert.equal(r.propertyTaxCredit.fmvRatio, 0.45);
    assert.equal(r.propertyTaxCredit.numerator, 594_000);
    assert.equal(r.propertyTaxCredit.denominator, 2_520_000);
    assert.equal(r.propertyTaxCredit.amount, 502_401);
  });

  it("계산 과정에 분자·분모와 적용 비율이 표시된다", () => {
    const r = ok({ ...base, publishedPriceTotal: 1_750_000_000, propertyTaxPaid: 2_131_400 });
    const step = r.steps.find((s) => s.label.includes("재산세"));
    assert.ok(step);
    assert.ok(step.expression.includes("분자 594,000원"));
    assert.ok(step.expression.includes("분모 2,520,000원"));
    assert.ok(step.expression.includes("45% × 0.4%"));
    assert.equal(step.value, "−502,401원");
  });
});

/* ------------------------------------------------------------------ */
/* 세액공제 — 법 제9조 제5항~제9항                                       */
/* ------------------------------------------------------------------ */

describe("고령자·장기보유 세액공제", () => {
  it("연령별 공제율 경계", () => {
    assert.equal(lookupCreditPercent(AGE_CREDIT_TABLE, 59).percent, 0);
    assert.equal(lookupCreditPercent(AGE_CREDIT_TABLE, 60).percent, 20);
    assert.equal(lookupCreditPercent(AGE_CREDIT_TABLE, 64).percent, 20);
    assert.equal(lookupCreditPercent(AGE_CREDIT_TABLE, 65).percent, 30);
    assert.equal(lookupCreditPercent(AGE_CREDIT_TABLE, 69).percent, 30);
    assert.equal(lookupCreditPercent(AGE_CREDIT_TABLE, 70).percent, 40);
    assert.equal(lookupCreditPercent(AGE_CREDIT_TABLE, 95).percent, 40);
  });

  it("보유기간별 공제율 경계", () => {
    assert.equal(lookupCreditPercent(HOLDING_CREDIT_TABLE, 4).percent, 0);
    assert.equal(lookupCreditPercent(HOLDING_CREDIT_TABLE, 5).percent, 20);
    assert.equal(lookupCreditPercent(HOLDING_CREDIT_TABLE, 9).percent, 20);
    assert.equal(lookupCreditPercent(HOLDING_CREDIT_TABLE, 10).percent, 40);
    assert.equal(lookupCreditPercent(HOLDING_CREDIT_TABLE, 14).percent, 40);
    assert.equal(lookupCreditPercent(HOLDING_CREDIT_TABLE, 15).percent, 50);
    assert.equal(lookupCreditPercent(HOLDING_CREDIT_TABLE, 40).percent, 50);
  });

  it("만 65세 · 보유 12년이면 70%를 공제한다", () => {
    const r = ok({ ...base, age: 65, holdingYears: 12 });
    assert.equal(r.taxCredits.agePercent, 30);
    assert.equal(r.taxCredits.holdingPercent, 40);
    assert.equal(r.taxCredits.appliedPercent, 70);
    assert.equal(r.taxCredits.capped, false);
    // 산출세액 1,896,000 × 70% = 1,327,200
    assert.equal(r.taxCredits.amount, 1_327_200);
    assert.equal(r.afterCredits, 568_800);
  });

  it("합계가 80%를 넘으면 80%로 제한된다", () => {
    const r = ok({ ...base, age: 70, holdingYears: 15 });
    assert.equal(r.taxCredits.agePercent, 40);
    assert.equal(r.taxCredits.holdingPercent, 50);
    assert.equal(r.taxCredits.appliedPercent, 80);
    assert.equal(r.taxCredits.capped, true);
    // 산출세액 1,896,000 × 80% = 1,516,800
    assert.equal(r.taxCredits.amount, 1_516_800);
    assert.equal(r.afterCredits, 379_200);
  });

  it("1세대 1주택자가 아니면 세액공제가 없다", () => {
    const r = ok({ ...base, isOneHouseOneHousehold: false, age: 75, holdingYears: 30 });
    assert.equal(r.taxCredits.appliedPercent, 0);
    assert.equal(r.taxCredits.amount, 0);
  });

  it("나이·보유기간을 입력하지 않으면 안내가 붙는다", () => {
    const r = ok(base);
    assert.equal(r.notes.some((n) => n.includes("만 나이")), true);
    assert.equal(r.notes.some((n) => n.includes("보유기간")), true);
  });
});

/* ------------------------------------------------------------------ */
/* 공동명의 — 법 제10조의2                                              */
/* ------------------------------------------------------------------ */

describe("공동명의 처리", () => {
  const joint: CretInput = {
    ...base,
    ownershipType: "spouseJoint",
    ownershipRatio: 0.5,
    isOneHouseOneHousehold: false,
  };

  it("특례를 신청하지 않으면 지분만큼만 과세하고 9억을 공제한다", () => {
    const r = ok(joint);
    assert.equal(r.publishedPrice, 1_000_000_000);
    assert.equal(r.basicDeduction, BASIC_DEDUCTION_GENERAL);
    assert.equal(r.taxBase, 60_000_000);
    assert.equal(r.grossTax, 300_000);
    assert.equal(r.treatedAsOneHouse, false);
    // 재산세에서는 같은 세대가 공동소유한 한 채가 1세대 1주택이므로 45% (주택 전체 20억 기준 6억 초과 구간)
    assert.equal(r.propertyTaxCredit.singleHomeForPropertyTax, true);
    assert.equal(r.propertyTaxCredit.fmvRatio, 0.45);
    // 분자: 6천만 × 45% × 0.4% = 108,000
    assert.equal(r.propertyTaxCredit.numerator, 108_000);
    // 분모: 10억 × 45% = 4.5억 → 570,000 + 1.5억 × 0.4% = 1,170,000
    assert.equal(r.propertyTaxCredit.denominator, 1_170_000);
    // 재산세 추정: 주택 전체 20억 × 45% = 9억 → 2,970,000, 지분 50% = 1,485,000
    assert.equal(r.propertyTaxCredit.leviedPropertyTax, 1_485_000);
    // 1,485,000 × 108,000 ÷ 1,170,000 = 137,076.92… → 137,076
    assert.equal(r.propertyTaxCredit.amount, 137_076);
    assert.equal(r.calculatedTax, 162_924);
  });

  it("재산세 1주택 판단은 종부세 특례 신청 여부와 따로 한다", () => {
    // 세대에 다른 주택이 있으면 재산세 비율은 60%
    const other = ok({ ...joint, publishedPriceTotal: 2_300_000_000, householdSingleHome: false });
    assert.equal(other.propertyTaxCredit.singleHomeForPropertyTax, false);
    assert.equal(other.propertyTaxCredit.fmvRatio, 0.6);
    // 분자: 1.5억 × 60% × 0.4% = 360,000
    assert.equal(other.propertyTaxCredit.numerator, 360_000);
    // 분모: 11.5억 × 60% = 6.9억 → 570,000 + 3.9억 × 0.4% = 2,130,000
    assert.equal(other.propertyTaxCredit.denominator, 2_130_000);
    // 재산세 추정: 주택 전체 23억 × 60% = 13.8억 → 570,000 + 10.8억 × 0.4% = 4,890,000, 지분 50% = 2,445,000
    assert.equal(other.propertyTaxCredit.leviedPropertyTax, 2_445_000);
    // 2,445,000 × 360,000 ÷ 2,130,000 = 413,239.43… → 413,239
    assert.equal(other.propertyTaxCredit.amount, 413_239);

    // 납세의무자가 다른 주택도 갖고 있으면 선택과 관계없이 60%
    const two = ok({ ...joint, houseCount: 2, householdSingleHome: true });
    assert.equal(two.propertyTaxCredit.singleHomeForPropertyTax, false);
    assert.equal(two.propertyTaxCredit.fmvRatio, 0.6);

    // 단독명의 판정에는 영향을 주지 않는다
    const sole = ok({ ...base, householdSingleHome: false });
    assert.equal(sole.propertyTaxCredit.fmvRatio, 0.45);
    const soleGeneral = ok({ ...base, isOneHouseOneHousehold: false, householdSingleHome: true });
    assert.equal(soleGeneral.propertyTaxCredit.fmvRatio, 0.6);
  });

  it("비율 구간은 지분이 아니라 주택 전체 공시가격으로 정한다", () => {
    // 가상의 경계 확인: 주택 전체 5억, 지분 50%(2.5억) → 3억 초과 6억 이하 구간 44%
    const r = ok({ ...joint, publishedPriceTotal: 500_000_000 });
    assert.equal(r.propertyTaxCredit.fmvRatio, 0.44);
    assert.equal(r.taxBase, 0);
  });

  it("비율을 고른 이유를 안내한다", () => {
    assert.equal(ok(joint).notes.some((n) => n.includes("재산세 공정시장가액비율 45%")), true);
    assert.equal(
      ok({ ...joint, householdSingleHome: false }).notes.some((n) => n.includes("재산세 공정시장가액비율 60%")),
      true,
    );
  });

  it("특례를 신청하면 주택 전체를 1세대 1주택자로 계산한다", () => {
    const r = ok({ ...joint, applyJointOneHouseSpecial: true, age: 70, holdingYears: 15 });
    assert.equal(r.treatedAsOneHouse, true);
    assert.equal(r.publishedPrice, 2_000_000_000);
    assert.equal(r.basicDeduction, BASIC_DEDUCTION_ONE_HOUSE);
    assert.equal(r.taxCredits.appliedPercent, 80);
    assert.equal(r.afterCredits, 379_200);
  });

  it("특례 신청 여부를 비교할 수 있게 안내한다", () => {
    assert.equal(ok(joint).notes.some((n) => n.includes("제10조의2")), true);
  });

  it("다른 주택이 있으면 특례를 적용할 수 없다", () => {
    const r = calculateComprehensiveRealEstateTax({
      ...joint,
      applyJointOneHouseSpecial: true,
      houseCount: 2,
    });
    assert.equal(r.ok, false);
  });

  it("지분율 경계값", () => {
    assert.equal(calculateComprehensiveRealEstateTax({ ...joint, ownershipRatio: 0 }).ok, false);
    assert.equal(calculateComprehensiveRealEstateTax({ ...joint, ownershipRatio: 1.01 }).ok, false);
    assert.equal(ok({ ...joint, ownershipRatio: 1 }).publishedPrice, 2_000_000_000);
  });
});

/* ------------------------------------------------------------------ */
/* 세부담 상한 — 법 제10조                                              */
/* ------------------------------------------------------------------ */

describe("세부담 상한", () => {
  it("직전년도 총세액을 입력하지 않으면 검토하지 않는다", () => {
    const r = ok({ ...base, age: 65, holdingYears: 12 });
    assert.equal(r.burdenCap.checked, false);
    assert.equal(r.burdenCap.excluded, 0);
    assert.equal(r.notes.some((n) => n.includes("세부담 상한")), true);
  });

  it("직전년도 총세액의 150%를 넘으면 초과분을 제외한다", () => {
    // 당해 총세액상당액 = 재산세 2,970,000 + 종부세 568,800 = 3,538,800
    // 직전년도 2,000,000 × 150% = 3,000,000 → 초과 538,800
    const r = ok({ ...base, age: 65, holdingYears: 12, prevYearTotalTax: 2_000_000 });
    assert.equal(r.burdenCap.checked, true);
    assert.equal(r.burdenCap.limit, 3_000_000);
    assert.equal(r.burdenCap.currentTotal, 3_538_800);
    assert.equal(r.burdenCap.applied, true);
    assert.equal(r.burdenCap.excluded, 538_800);
    assert.equal(r.comprehensiveTax, 30_000);
  });

  it("상한에 걸리지 않으면 그대로 부과된다", () => {
    const r = ok({ ...base, age: 65, holdingYears: 12, prevYearTotalTax: 10_000_000 });
    assert.equal(r.burdenCap.applied, false);
    assert.equal(r.comprehensiveTax, 568_800);
  });

  it("상한 초과분은 종합부동산세액을 넘어 차감되지 않는다", () => {
    const r = ok({ ...base, age: 65, holdingYears: 12, prevYearTotalTax: 0 });
    assert.equal(r.comprehensiveTax, 0);
    assert.equal(r.totalPayable, 0);
  });

  it("세부담 상한율은 150%다", () => {
    assert.equal(TAX_BURDEN_CAP_RATE, 1.5);
  });
});

/* ------------------------------------------------------------------ */
/* 농어촌특별세와 최종 납부액                                             */
/* ------------------------------------------------------------------ */

describe("농어촌특별세와 최종 납부액", () => {
  it("농어촌특별세는 종합부동산세의 20%다", () => {
    const r = ok({ ...base, age: 65, holdingYears: 12 });
    assert.equal(RURAL_TAX_RATE, 0.2);
    assert.equal(r.comprehensiveTax, 568_800);
    // 568,800 × 20% = 113,760
    assert.equal(r.ruralTax, 113_760);
    assert.equal(r.totalPayable, 682_560);
  });

  it("종합부동산세가 0이면 농어촌특별세도 0이다", () => {
    const r = ok({ ...base, publishedPriceTotal: 1_000_000_000 });
    assert.equal(r.comprehensiveTax, 0);
    assert.equal(r.ruralTax, 0);
    assert.equal(r.totalPayable, 0);
  });

  it("10원 미만은 절사한다", () => {
    const r = ok({ ...base, publishedPriceTotal: 1_200_000_100 });
    assert.equal(r.comprehensiveTax % 10, 0);
    assert.equal(r.ruralTax % 10, 0);
  });

  it("계산 과정이 요구된 11단계로 나온다", () => {
    const r = ok({ ...base, age: 65, holdingYears: 12, prevYearTotalTax: 2_000_000 });
    assert.equal(r.steps.length, 11);
    const labels = r.steps.map((s) => s.label);
    assert.ok(labels[0].includes("공시가격"));
    assert.ok(labels[1].includes("공제"));
    assert.ok(labels[2].includes("과세표준"));
    assert.ok(labels[3].includes("세율"));
    assert.ok(labels[4].includes("재산세"));
    assert.ok(labels[5].includes("산출세액"));
    assert.ok(labels[6].includes("세액공제"));
    assert.ok(labels[7].includes("세부담 상한"));
    assert.ok(labels[8].includes("종합부동산세"));
    assert.ok(labels[9].includes("농어촌특별세"));
    assert.ok(labels[10].includes("최종"));
  });
});

/* ------------------------------------------------------------------ */
/* 연도 관리와 입력 검증                                                 */
/* ------------------------------------------------------------------ */

describe("연도 관리와 입력 검증", () => {
  it("확인한 마지막 연도 이후는 가정 계산을 선택해야 계산된다", () => {
    const next = LAST_VERIFIED_CRET_YEAR + 1;
    assert.equal(calculateComprehensiveRealEstateTax({ ...base, year: next }).ok, false);
    const r = ok({ ...base, year: next, assumeLatestRules: true });
    assert.equal(r.status, "verificationRequired");
  });

  it("과거 연도는 조용히 같은 값을 쓰지 않고 거부한다", () => {
    const r = calculateComprehensiveRealEstateTax({ ...base, year: LAST_VERIFIED_CRET_YEAR - 1 });
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.errors.some((e) => e.includes("등록되어 있지 않습니다")), true);
  });

  it("2026년은 확정 상태다", () => {
    assert.equal(ok(base).status, "confirmed");
  });

  it("음수·소수 공시가격을 거부한다", () => {
    assert.equal(calculateComprehensiveRealEstateTax({ ...base, publishedPriceTotal: -1 }).ok, false);
    assert.equal(calculateComprehensiveRealEstateTax({ ...base, publishedPriceTotal: 1.5 }).ok, false);
  });

  it("나이·보유기간 범위를 검증한다", () => {
    assert.equal(calculateComprehensiveRealEstateTax({ ...base, age: -1 }).ok, false);
    assert.equal(calculateComprehensiveRealEstateTax({ ...base, holdingYears: 200 }).ok, false);
  });

  it("법인·토지분을 미지원으로 명시한다", () => {
    const r = ok(base);
    assert.equal(r.unsupported.some((u) => u.includes("법인")), true);
    assert.equal(r.unsupported.some((u) => u.includes("토지")), true);
    assert.equal(r.unsupported.some((u) => u.includes("합산배제")), true);
  });
});

/* ------------------------------------------------------------------ */
/* 공동명의 1주택자 특례 비교 — 배우자 몫은 지분대로 따로 계산            */
/* ------------------------------------------------------------------ */

/*
 * 예전 화면은 본인 세액에 2를 곱해 세대 합계로 보여 줬다. 지분이 다르면 틀린다.
 * 기대값은 본인·배우자를 각각 손계산해 더한 값이다. 금액은 모두 가상이다.
 */
describe("공동명의 특례 비교", () => {
  const cmp = (input: Parameters<typeof compareJointOneHouseSpecial>[0]) => {
    const r = compareJointOneHouseSpecial(input);
    assert.ok(r);
    return r;
  };

  it("지분이 절반이면 부부 합계는 한 사람 세액의 2배", () => {
    const r = cmp({ publishedPriceTotal: 2_000_000_000, ownershipRatio: 0.5 });
    // 한 사람: 산출세액 162,924 → 종부세 162,920 + 농특세 32,580 = 195,500
    assert.equal(r.self, 195_500);
    assert.equal(r.spouse, 195_500);
    assert.equal(r.householdWithoutSpecial, 391_000);
    // 특례: 산출세액 1,896,000 + 농특세 379,200
    assert.equal(r.withSpecial, 2_275_200);
  });

  it("20억 · 지분 80:20 — 배우자 몫은 0원이고 합계는 본인 세액과 같다", () => {
    const r = cmp({ publishedPriceTotal: 2_000_000_000, ownershipRatio: 0.8 });
    // 본인 16억: (16억 − 9억) × 60% = 4.2억 → 150만 + 1.2억 × 0.7% = 2,340,000
    // 분자 4.2억 × 45% × 0.4% = 756,000 · 분모 7.2억 → 2,250,000 · 재산세 2,970,000 × 80% = 2,376,000
    // 공제 2,376,000 × 756,000 ÷ 2,250,000 = 798,336 → 산출세액 1,541,664
    // 종부세 1,541,660 + 농특세 308,330 = 1,849,990
    assert.equal(r.self, 1_849_990);
    // 배우자 4억은 공제 9억 이하
    assert.equal(r.spouseRatio, 0.2);
    assert.equal(r.spouse, 0);
    assert.equal(r.householdWithoutSpecial, 1_849_990);
    // 본인 세액의 2배(3,699,980)가 아니다
    assert.notEqual(r.householdWithoutSpecial, r.self * 2);
  });

  it("30억 · 지분 60:40 — 두 사람 모두 세액이 나오면 각각 계산해 더한다", () => {
    const r = cmp({ publishedPriceTotal: 3_000_000_000, ownershipRatio: 0.6 });
    // 주택 전체 재산세: 30억 × 45% = 13.5억 → 570,000 + 10.5억 × 0.4% = 4,770,000
    // 본인 18억: 과세표준 5.4억 → 3,180,000 · 분자 972,000 · 분모 8.1억 → 2,610,000 · 재산세 2,862,000
    //   공제 2,862,000 × 972,000 ÷ 2,610,000 = 1,065,848.27… → 1,065,848 · 산출세액 2,114,152
    //   종부세 2,114,150 + 농특세 422,830 = 2,536,980
    assert.equal(r.self, 2_536_980);
    // 배우자 12억: 과세표준 1.8억 → 900,000 · 분자 324,000 · 분모 5.4억 → 1,530,000 · 재산세 1,908,000
    //   공제 1,908,000 × 324,000 ÷ 1,530,000 = 404,047.05… → 404,047 · 산출세액 495,953
    //   종부세 495,950 + 농특세 99,190 = 595,140
    assert.equal(r.spouse, 595_140);
    assert.equal(r.householdWithoutSpecial, 3_132_120);
    assert.notEqual(r.householdWithoutSpecial, r.self * 2);
  });

  it("본인 재산세를 입력하면 배우자 재산세는 지분 비율로 환산한다", () => {
    const r = cmp({ publishedPriceTotal: 3_000_000_000, ownershipRatio: 0.6, propertyTaxPaid: 2_800_000 });
    // 2,800,000 × 40 ÷ 60 = 1,866,666.66… → 1,866,666
    assert.equal(r.spousePropertyTaxPaid, 1_866_666);
    // 본인: 2,800,000 × 972,000 ÷ 2,610,000 = 1,042,758.62… → 1,042,758 · 산출세액 2,137,242
    //   종부세 2,137,240 + 농특세 427,440 = 2,564,680
    assert.equal(r.self, 2_564_680);
    // 배우자: 1,866,666 × 324,000 ÷ 1,530,000 = 395,293.97… → 395,293 · 산출세액 504,707
    //   종부세 504,700 + 농특세 100,940 = 605,640
    assert.equal(r.spouse, 605_640);
    assert.equal(r.householdWithoutSpecial, 3_170_320);
  });

  it("지분이 다르고 직전년도 세액을 입력했는데 배우자에게 세액이 나오면 합계를 내지 않는다", () => {
    const r = cmp({ publishedPriceTotal: 3_000_000_000, ownershipRatio: 0.6, prevYearTotalTax: 3_000_000 });
    assert.equal(r.spouse, null);
    assert.equal(r.householdWithoutSpecial, null);
    assert.ok(r.spouseUnavailableReason);
  });

  it("배우자 몫이 0원이면 직전년도 세액을 입력해도 합계를 낸다", () => {
    const r = cmp({ publishedPriceTotal: 2_000_000_000, ownershipRatio: 0.8, prevYearTotalTax: 9_000_000 });
    assert.equal(r.spouse, 0);
    assert.equal(r.householdWithoutSpecial, r.self);
  });

  it("지분이 같아도 본인의 직전년도 총세액상당액은 배우자에게 적용하지 않는다", () => {
    const r = cmp({ publishedPriceTotal: 3_000_000_000, ownershipRatio: 0.5, prevYearTotalTax: 1_000_000 });
    // 본인 재산세 2,385,000원이 상한 1,500,000원을 넘어 본인 종부세는 0원.
    assert.equal(r.self, 0);
    assert.equal(r.spouse, null);
    assert.equal(r.householdWithoutSpecial, null);
    assert.match(r.spouseUnavailableReason ?? "", /배우자의 직전년도/);
  });

  it("본인 소유는 한 채여도 세대가 다른 주택을 보유하면 특례 계산을 거부한다", () => {
    const result = calculateComprehensiveRealEstateTax({
      publishedPriceTotal: 2_000_000_000, ownershipType: "spouseJoint", ownershipRatio: 0.5,
      houseCount: 1, householdSingleHome: false, applyJointOneHouseSpecial: true,
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.errors.join(" "), /다른 주택/);
  });

  it("본인 지분 기준으로 입력한 값은 특례 신청 계산에 그대로 쓰지 않는다", () => {
    const r = cmp({ publishedPriceTotal: 3_000_000_000, ownershipRatio: 0.6, propertyTaxPaid: 2_862_000, prevYearTotalTax: 3_000_000 });
    // 특례 신청: 재산세는 주택 전체로 환산 2,862,000 ÷ 60% = 4,770,000, 세부담 상한은 검토하지 않는다.
    // (30억 − 12억) × 60% = 10.8억 → 360만 + 4.8억 × 1.0% = 8,400,000
    // 분자 10.8억 × 45% × 0.4% = 1,944,000 · 분모 13.5억 → 4,770,000 · 공제 1,944,000
    // 산출세액 6,456,000 + 농특세 1,291,200 = 7,747,200
    assert.equal(r.withSpecial, 7_747_200);
    assert.equal(r.capUncheckedWithSpecial, true);
    assert.equal(r.capUncheckedWithoutSpecial, false);
  });

  it("특례 기준으로 입력한 값은 지분 비율로 나눠 특례 미신청 계산에 쓴다", () => {
    const r = cmp({
      publishedPriceTotal: 3_000_000_000,
      ownershipRatio: 0.6,
      propertyTaxPaid: 4_770_000,
      prevYearTotalTax: 5_000_000,
      enteredForSpecial: true,
    });
    // 재산세 4,770,000 → 본인 2,862,000 · 배우자 1,908,000 (재산세 미입력 추정과 같은 금액)
    assert.equal(r.spousePropertyTaxPaid, 1_908_000);
    assert.equal(r.self, 2_536_980);
    assert.equal(r.spouse, 595_140);
    assert.equal(r.householdWithoutSpecial, 3_132_120);
    assert.equal(r.capUncheckedWithoutSpecial, true);
    assert.equal(r.capUncheckedWithSpecial, false);
    // 특례 신청: 재산세 4,770,000 + 종부세 6,456,000 = 11,226,000 · 상한 5,000,000 × 150% = 7,500,000
    // 초과 3,726,000 → 종부세 2,730,000 + 농특세 546,000 = 3,276,000
    assert.equal(r.withSpecial, 3_276_000);
  });

  it("지분율이 잘못되면 비교하지 않는다", () => {
    assert.equal(compareJointOneHouseSpecial({ publishedPriceTotal: 2_000_000_000, ownershipRatio: 0 }), null);
    assert.equal(compareJointOneHouseSpecial({ publishedPriceTotal: 2_000_000_000, ownershipRatio: 1.2 }), null);
  });
});

describe("2026년 정기분 전자고지 공제", () => {
  // 재산세 공제 0, 기본공제 초과액 × 60% × 0.5%, 농어촌특별세는 본세의 20%.
  for (const [excess, before, credit, after] of [
    [0, 0, 0, 0],
    [2_700_000, 0, 0, 0],
    [2_780_000, 10_000, 0, 10_000],
    [3_000_000, 10_800, 800, 10_000],
    [3_058_000, 11_000, 1_000, 10_000],
    [4_000_000, 14_400, 1_000, 13_400],
  ]) {
    it(`기본공제 초과액 ${excess}원일 때 공제 ${credit}원`, () => {
      const input = { ...base, publishedPriceTotal: 1_200_000_000 + excess, propertyTaxPaid: 0 };
      const off = ok(input);
      const on = ok({ ...input, electronicNotice: true });
      assert.equal(off.totalPayable, before);
      assert.equal(on.electronicNoticeCredit, credit);
      assert.equal(on.totalPayable, after);
      assert.deepEqual([on.comprehensiveTax, on.ruralTax], [off.comprehensiveTax, off.ruralTax]);
    });
  }
});
