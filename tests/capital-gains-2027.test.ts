// 소득세법 법률 제22151호(2026-12-22 공포, 2027-01-01 시행)의 양도소득세 개정과 경과규정.
// 기대값은 계산 코드를 쓰지 않고 공포문에서 따로 계산해 고정한 금액이다.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateCapitalGains,
  capitalGainsQuestions,
  preliminaryFilingDue,
  type CapitalGainsInput,
  type CapitalGainsSuccess,
} from "../src/lib/tax/rules/capital-gains.ts";
import { basicIncomeTax, basicIncomeTaxFloor } from "../src/lib/tax/rules/rates.ts";

const ok = (input: CapitalGainsInput): CapitalGainsSuccess => {
  const r = calculateCapitalGains(input);
  if (!r.ok) throw new Error(r.errors.join(" / "));
  return r;
};

const multi: CapitalGainsInput = {
  assetType: "house",
  transferPrice: 1_000_000_000,
  acquisitionPrice: 600_000_000,
  expenses: 0,
  acquisitionDate: "2020-03-02",
  transferDate: "2026-11-16",
  housesOwned: 2,
  adjustedAreaAtTransfer: true,
  basicDeductionUsed: 0,
};

describe("다주택 중과 완화 — 법 제104조 제8항, 부칙 제14조", () => {
  it("대표 사례 A~F: 국세 산출세액을 단계별로 맞춘다", () => {
    const cases: [string, Partial<CapitalGainsInput>, number, number, number | null][] = [
      ["A", { housesOwned: 2, filingTiming: "in2026" }, 0.2, 212_560_000, 21_256_000],
      ["B", { housesOwned: 3, filingTiming: "in2026" }, 0.3, 252_310_000, 25_231_000],
      ["C", { housesOwned: 2, filingTiming: "from2027", reliefTarget: "yes" }, 0.05, 152_935_000, null],
      ["D", { housesOwned: 3, filingTiming: "from2027", reliefTarget: "yes" }, 0.1, 172_810_000, null],
      ["E", { housesOwned: 2, transferDate: "2027-02-15", reliefTarget: "yes" }, 0.05, 152_935_000, null],
      ["F", { housesOwned: 3, transferDate: "2027-02-15", reliefTarget: "yes" }, 0.1, 172_810_000, null],
    ];
    for (const [id, over, surcharge, incomeTax, localTax] of cases) {
      const r = ok({ ...multi, ...over });
      assert.equal(r.longTerm.amount, 0, id);
      assert.equal(r.basicDeduction, 2_500_000, id);
      assert.equal(r.taxBase, 397_500_000, id);
      assert.equal(r.rate.surcharge, surcharge, id);
      assert.equal(r.incomeTax, incomeTax, id);
      assert.equal(r.localTax, localTax, id);
      assert.equal(r.totalTax, localTax === null ? null : incomeTax + localTax, id);
      assert.equal(r.settlement, localTax === null ? "conditional" : "confirmed", id);
    }
  });

  it("국세만 완화된 경우 지방소득세와 합계를 확정하지 않고 현행 지방세법 금액을 참고로 준다", () => {
    const r = ok({ ...multi, transferDate: "2027-02-15", reliefTarget: "yes" });
    assert.equal(r.netProceeds, null);
    assert.equal(r.scenarios[0].localTaxUnderCurrentLaw, 21_256_000); // 국세의 10%(15,293,500원)가 아니다
    assert.equal(r.scenarios[1].totalTax, 233_816_000);
    assert.equal(r.steps.filter((s) => s.value === "미확정").length, 2);
  });

  it("양도일과 신고 시점의 경계", () => {
    const settle = (transferDate: string, filingTiming: CapitalGainsInput["filingTiming"], reliefTarget: CapitalGainsInput["reliefTarget"] = "yes") => {
      const r = ok({ ...multi, transferDate, filingTiming, reliefTarget });
      return `${r.settlement}/${r.rate.surcharge}`;
    };
    for (const filing of ["in2026", "from2027", "other", "unknown"] as const) assert.equal(settle("2026-05-09", filing), "confirmed/0", filing);
    for (const date of ["2026-05-10", "2026-11-16", "2026-12-31"]) {
      assert.equal(settle(date, "in2026"), "confirmed/0.2", date);
      assert.equal(settle(date, "from2027"), "conditional/0.05", date);
      assert.equal(settle(date, "from2027", "unknown"), "open/0.2", date);
      assert.equal(settle(date, "from2027", "no"), "confirmed/0.2", date);
      assert.equal(settle(date, "other"), "open/0.2", date);
      assert.equal(settle(date, "unknown"), "open/0.2", date);
    }
    // 2027년 양도분은 신고 시점과 관계없다
    for (const date of ["2027-01-01", "2027-12-31"]) {
      assert.equal(settle(date, "in2026"), "conditional/0.05", date);
      assert.equal(settle(date, "unknown", "unknown"), "open/0.2", date);
    }
  });

  it("정해지지 않은 조건에서는 두 세액을 모두 주고 하나를 고르지 않는다", () => {
    const r = ok({ ...multi, transferDate: "2027-02-15" });
    assert.equal(r.settlement, "open");
    assert.deepEqual(r.scenarios.map((s) => [s.surcharge, s.incomeTax, s.totalTax]), [[5, 152_935_000, null], [20, 212_560_000, 233_816_000]]);
    assert.ok(r.settlementReasons.some((n) => n.includes("시행령이 아직 공포되지 않았습니다")));
    assert.equal(r.steps.some((s) => s.label.includes("총 부담세액")), false);
  });

  it("중과 대상이 아니면 완화 여부를 묻지 않고 신고 시점도 결과를 바꾸지 않는다", () => {
    for (const over of [{ housesOwned: 1 as const }, { adjustedAreaAtTransfer: false }, { heavyTaxExcluded: true }, { assetType: "land" as const }]) {
      const input = { ...multi, ...over };
      assert.deepEqual(capitalGainsQuestions(input), { heavy: false, filingTiming: false, reliefTarget: false, longResidence: false });
      const plain = ok(input);
      const noisy = ok({ ...input, filingTiming: "from2027", reliefTarget: "yes", relatedPartySale: "no", ownership: "sole" });
      assert.deepEqual(noisy, plain);
      assert.equal(plain.settlement, "confirmed");
    }
  });

  it("보유 2년 미만은 단기 세액과 비교하고, 완화 대상이라고 골라도 확정하지 않는다", () => {
    const short = { ...multi, acquisitionDate: "2025-06-01", reliefTarget: "yes" as const };
    // 1년 이상 2년 미만 60% 가 두 중과세액보다 크면 완화 여부와 관계없이 같다
    const small = ok({ ...short, transferDate: "2027-05-30" });
    assert.equal(small.settlement, "confirmed");
    assert.equal(small.incomeTax, 238_500_000); // 397,500,000 × 60%
    // 과세표준이 커서 중과세액(+30%p)이 60% 를 넘으면 완화 여부에 따라 갈린다
    const large = ok({ ...short, transferDate: "2027-05-30", housesOwned: 3, transferPrice: 3_600_000_000 });
    assert.equal(large.settlement, "open");
    assert.deepEqual(large.scenarios.map((s) => s.incomeTax), [1_798_500_000, 2_182_185_000]);
    assert.match(large.settlementReasons.join(" "), /2년 미만/);
    // 하루 뒤(보유 2년)에는 단기 세율이 사라지고 선택한 대로 조건부가 된다
    const held = ok({ ...short, transferDate: "2027-05-31", housesOwned: 3, transferPrice: 3_600_000_000 });
    assert.equal(held.settlement, "conditional");
    assert.equal(held.rate.kind, "heavy");
  });

  it("1세대 1주택으로 보아 비과세 요건을 갖춘 고가주택은 중과하지 않는다 (영 제167조의10 제1항 제15호)", () => {
    const r = ok({ ...multi, transferPrice: 1_500_000_000, oneHouseOneHousehold: true, residenceMonths: 60, filingTiming: "in2026" });
    assert.equal(r.rate.surcharge, 0);
    assert.equal(r.longTerm.table, "표2");
  });

  // 기대값 정정(2026-12-24): 처음에는 11월 양도 2027-01-31(일요일), 12월 양도 2027-02-28(일요일)로 적었다.
  // 「국세기본법」 제5조 제1항의 휴일 연장을 빠뜨린 값이라 2027-02-01, 2027-03-02(3월 1일 삼일절 다음 날)로 고쳤다.
  it("예정신고 기한은 양도일이 속하는 달의 말일부터 2개월이고, 휴일이면 다음 평일이다", () => {
    assert.equal(preliminaryFilingDue({ y: 2026, m: 5 }), "2026-07-31");
    assert.equal(preliminaryFilingDue({ y: 2026, m: 10 }), "2026-12-31");
    assert.equal(preliminaryFilingDue({ y: 2026, m: 11 }), "2027-02-01");
    assert.equal(preliminaryFilingDue({ y: 2026, m: 12 }), "2027-03-02");
    const may = ok({ ...multi, transferDate: "2026-05-10", filingTiming: "from2027", reliefTarget: "yes" });
    assert.ok(may.notes.some((n) => n.includes("2026-07-31") && n.includes("가산세")));
  });
});

describe("장기거주 1주택 기본공제 — 법 제103조 제1항 단서", () => {
  const home: CapitalGainsInput = {
    assetType: "house",
    transferPrice: 2_000_000_000,
    acquisitionPrice: 700_000_000,
    expenses: 0,
    acquisitionDate: "2010-03-02",
    transferDate: "2027-05-01",
    oneHouseOneHousehold: true,
    residenceMonths: 130,
    housesOwned: 1,
    basicDeductionUsed: 0,
    relatedPartySale: "no",
    ownership: "sole",
  };

  it("요건을 갖추면 250만원에 더하지 않고 2,500만원을 공제한다", () => {
    const r = ok(home);
    // 차익 13억 × (20억 − 12억) ÷ 20억 = 5.2억, 장기보유특별공제 80% → 양도소득금액 1.04억
    assert.equal(r.gainAmount, 104_000_000);
    assert.equal(r.basicDeduction, 25_000_000);
    assert.equal(r.taxBase, 79_000_000);
    assert.equal(r.incomeTax, 13_200_000);
    assert.equal(r.localTax, 1_320_000);
    assert.equal(r.settlement, "conditional");
    assert.equal(r.scenarios[1].incomeTax, 20_085_000); // 연 250만원만 공제한 세액
  });

  it("거주기간·양도가액·양도일·보유기간 경계", () => {
    const deduction = (over: Partial<CapitalGainsInput>) => ok({ ...home, ...over }).basicDeduction;
    assert.equal(deduction({ residenceMonths: 119 }), 2_500_000);
    assert.equal(deduction({ residenceMonths: 120 }), 25_000_000);
    assert.equal(deduction({ residenceMonths: 121 }), 25_000_000);
    assert.equal(deduction({ transferPrice: 2_999_999_999 }), 25_000_000);
    assert.equal(deduction({ transferPrice: 3_000_000_000 }), 25_000_000);
    assert.equal(deduction({ transferPrice: 3_000_000_001 }), 2_500_000);
    assert.equal(deduction({ transferDate: "2026-12-31" }), 2_500_000);
    assert.equal(deduction({ transferDate: "2027-01-01" }), 25_000_000);
    // 입력 정정(2026-12-24): 처음에는 두 줄 모두 거주 130개월로 계산했다. 보유기간(120개월·119개월)보다 길어
    // 이제 거부하는 입력이므로 가능한 가장 긴 거주기간으로 바꿨다. 기대 금액은 그대로다.
    assert.equal(deduction({ acquisitionDate: "2017-05-02", residenceMonths: 120 }), 25_000_000); // 보유 10년을 채우는 날
    assert.equal(deduction({ acquisitionDate: "2017-05-03", residenceMonths: 119 }), 2_500_000);
    assert.equal(calculateCapitalGains({ ...home, acquisitionDate: "2017-05-02" }).ok, false);
    assert.equal(calculateCapitalGains({ ...home, acquisitionDate: "2017-05-03" }).ok, false);
    assert.equal(deduction({ oneHouseOneHousehold: false }), 2_500_000);
    assert.equal(ok({ ...home, transferPrice: 1_200_000_000 }).totalTax, 0);
    assert.equal(ok({ ...home, transferPrice: 1_200_000_000 }).settlement, "confirmed");
  });

  it("특수관계인에게 양도하면 250만원이고, 답하지 않았거나 공동·분할이면 확정하지 않는다", () => {
    const related = ok({ ...home, relatedPartySale: "yes" });
    assert.equal(related.basicDeduction, 2_500_000);
    assert.equal(related.settlement, "confirmed");
    for (const over of [{ relatedPartySale: "unknown" }, { ownership: "unknown" }, { ownership: "couple" }, { ownership: "shared" }, { housesOwned: 2 }] as Partial<CapitalGainsInput>[]) {
      const r = ok({ ...home, ...over });
      assert.equal(r.settlement, "open", JSON.stringify(over));
      assert.deepEqual(r.scenarios.map((s) => s.basicDeduction), [25_000_000, 2_500_000]);
    }
  });

  it("이미 사용한 공제와 양도소득금액을 넘지 않는다", () => {
    assert.equal(ok({ ...home, basicDeductionUsed: 2_500_000 }).basicDeduction, 22_500_000);
    assert.equal(ok({ ...home, basicDeductionUsed: 25_000_000 }).basicDeduction, 0);
    const small = ok({ ...home, acquisitionPrice: 1_950_000_000 }); // 과세 차익 2,000만 → 소득금액 400만
    assert.equal(small.gainAmount, 4_000_000);
    assert.equal(small.basicDeduction, 4_000_000);
    assert.equal(small.totalTax, 0);
    for (const acquisitionPrice of [2_000_000_000, 2_000_000_001]) {
      const r = ok({ ...home, acquisitionPrice });
      assert.equal(r.totalTax, 0);
      assert.equal(r.settlement, "confirmed");
    }
  });
});

describe("원 단위 정밀도", () => {
  it("기본세율 정수 계산은 공용 누진세율표와 같고, 가산세율을 더해도 1원이 빠지지 않는다", () => {
    for (const edge of [14e6, 50e6, 88e6, 150e6, 300e6, 500e6, 1e9]) {
      for (const d of [-1, 0, 1, 7, 10]) assert.equal(basicIncomeTaxFloor(edge + d), Math.floor(basicIncomeTax(edge + d)), `${edge}${d}`);
    }
    // 38,443,208 × 25% − 1,260,000 = 8,350,802 (정수). 이진 부동소수로 더하면 8,350,801 이 된다.
    assert.equal(basicIncomeTaxFloor(38_443_208, 10), 8_350_802);
    assert.equal(basicIncomeTaxFloor(397_500_000, 20, 10), 21_256_000);
  });
});
