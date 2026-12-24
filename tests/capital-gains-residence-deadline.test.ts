// 거주기간 상한과 예정신고 기한. 기대값은 계산 코드를 쓰지 않고 달력과 법령 문구에서 따로 정했다.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateCapitalGains,
  capitalGainsQuestions,
  maxResidenceMonths,
  preliminaryFilingDeadline,
  preliminaryFilingDue,
  preliminaryFilingText,
  type CapitalGainsInput,
} from "../src/lib/tax/rules/capital-gains.ts";
import { extendTaxDeadline } from "../src/lib/tax/rules/national-tax-deadline.ts";

const home: CapitalGainsInput = {
  assetType: "house",
  transferPrice: 2_000_000_000,
  acquisitionPrice: 1_000_000_000,
  expenses: 0,
  acquisitionDate: "2023-01-01",
  transferDate: "2027-02-15",
  oneHouseOneHousehold: true,
  residenceMonths: 48,
  housesOwned: 1,
  basicDeductionUsed: 0,
};
const run = (over: Partial<CapitalGainsInput>) => calculateCapitalGains({ ...home, ...over });

describe("거주기간은 보유기간을 넘을 수 없다 — 법 제95조 제4항, 영 제154조 제6항, 민법 제160조", () => {
  it("보유 4년에 거주 10년을 넣으면 계산하지 않고 최대 개월 수를 알려 준다", () => {
    for (const residenceMonths of [48, 49]) {
      const r = run({ residenceMonths });
      assert.ok(r.ok);
      assert.equal(r.longTerm.totalRate, 0.32);
      assert.equal(r.totalTax, 90_717_000);
    }
    for (const residenceMonths of [50, 120, 1200, Number.MAX_SAFE_INTEGER]) {
      const r = run({ residenceMonths });
      assert.ok(!r.ok);
      assert.match(r.errors.join(" "), /거주기간이 보유기간보다 깁니다.*최대 49개월/);
    }
  });

  it("음수·소수·숫자가 아닌 값·너무 큰 값은 고쳐 쓰지 않고 거부한다", () => {
    for (const residenceMonths of [-1, 24.5, 0.1, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, "24" as unknown as number]) {
      const r = run({ residenceMonths });
      assert.ok(!r.ok, String(residenceMonths));
      assert.match(r.errors.join(" "), /0 이상의 정수/);
    }
  });

  it("최대 개월 수: 잔여 개월, 월말, 윤년, 하루 차이", () => {
    const cases: [string, string, number][] = [
      ["2023-01-01", "2027-02-15", 49],
      ["2023-01-01", "2023-01-30", 0],
      ["2023-01-01", "2023-01-31", 1],
      ["2023-01-31", "2023-02-27", 0],
      ["2023-01-31", "2023-02-28", 1],
      ["2024-01-31", "2024-02-28", 0],
      ["2024-01-31", "2024-02-29", 1],
      ["2023-01-31", "2023-03-29", 1],
      ["2023-01-31", "2023-03-30", 2],
      ["2026-08-31", "2027-02-27", 5],
      ["2026-08-31", "2027-02-28", 6],
      ["2024-02-29", "2027-02-27", 35],
      ["2024-02-29", "2027-02-28", 36],
      ["2020-02-29", "2024-02-27", 47],
      ["2020-02-29", "2024-02-28", 48],
      ["2024-05-02", "2026-04-30", 23], // 2년 경계
      ["2024-05-02", "2026-05-01", 24],
      ["2024-05-02", "2027-04-30", 35], // 3년 경계
      ["2024-05-02", "2027-05-01", 36],
      ["2017-05-02", "2027-04-30", 119], // 10년 경계
      ["2017-05-02", "2027-05-01", 120],
      ["2026-11-16", "2026-11-16", 0],
    ];
    for (const [acquisitionDate, transferDate, max] of cases) {
      const label = `${acquisitionDate}~${transferDate}`;
      assert.equal(maxResidenceMonths(acquisitionDate, transferDate), max, label);
      for (const [residenceMonths, accepted] of [[0, true], [Math.max(0, max - 1), true], [max, true], [max + 1, false]] as [number, boolean][]) {
        assert.equal(run({ acquisitionDate, transferDate, residenceMonths }).ok, accepted, `${label} ${residenceMonths}`);
      }
    }
    assert.equal(maxResidenceMonths("", "2027-01-01"), null);
    assert.equal(maxResidenceMonths("2027-01-02", "2027-01-01"), null);
  });

  it("장기거주 기본공제는 실제로 10년을 채운 경우에만 묻는다", () => {
    const ten = { transferPrice: 2_000_000_000, transferDate: "2027-05-01", residenceMonths: 120, relatedPartySale: "no", ownership: "sole" } as const;
    const met = run({ ...ten, acquisitionDate: "2017-05-02" });
    assert.ok(met.ok);
    assert.equal(met.basicDeduction, 25_000_000);
    assert.equal(run({ ...ten, acquisitionDate: "2017-05-03" }).ok, false);
    assert.equal(run({ ...ten, acquisitionDate: "2023-01-01" }).ok, false);
  });

  it("거주기간을 쓰지 않는 조건에서는 남아 있는 값이 결과를 바꾸거나 막지 않는다", () => {
    for (const over of [{ oneHouseOneHousehold: false }, { assetType: "land" }, { assetType: "salesRight" }] as Partial<CapitalGainsInput>[]) {
      const clean = run({ ...over, residenceMonths: 0 });
      assert.ok(clean.ok);
      for (const residenceMonths of [120, 99_999, -1, NaN]) assert.deepEqual(run({ ...over, residenceMonths }), clean);
    }
  });
});

describe("2월 29일 취득의 보유 연수 — 민법 제160조 제3항", () => {
  const leap = { transferPrice: 1_000_000_000, acquisitionPrice: 600_000_000, acquisitionDate: "2024-02-29", residenceMonths: 0 };
  const total = (over: Partial<CapitalGainsInput>) => {
    const r = run({ ...leap, ...over });
    assert.ok(r.ok);
    return [r.holdingYears, r.totalTax];
  };

  it("1세대 1주택 비과세 2년은 평년 2월 28일 양도부터 충족한다", () => {
    assert.deepEqual(total({ transferDate: "2026-02-26" }), [1, 262_350_000]);
    assert.deepEqual(total({ transferDate: "2026-02-27" }), [1, 262_350_000]);
    assert.deepEqual(total({ transferDate: "2026-02-28" }), [2, 0]);
    assert.deepEqual(total({ transferDate: "2026-03-01" }), [2, 0]);
  });

  it("1·3·10·15년 경계도 2월 28일에 바뀌고, 윤년에는 2월 28일에 그대로 찬다", () => {
    for (const [acquisitionDate, year, before] of [
      ["2024-02-29", 2025, 0],
      ["2024-02-29", 2027, 2],
      ["2016-02-29", 2026, 9],
      ["2012-02-29", 2027, 14],
      ["2020-02-29", 2024, 3],
    ] as [string, number, number][]) {
      for (const [day, years] of [["27", before], ["28", before + 1]] as [string, number][]) {
        assert.equal(total({ acquisitionDate, transferDate: `${year}-02-${day}` })[0], years, `${acquisitionDate} ${year}-02-${day}`);
      }
    }
  });

  it("보유 연수와 채운 개월 수가 어긋나지 않는다", () => {
    for (let ms = Date.parse("2024-02-29T00:00:00Z"); ms <= Date.parse("2027-12-31T00:00:00Z"); ms += 86_400_000) {
      const transferDate = new Date(ms).toISOString().slice(0, 10);
      assert.equal(total({ transferDate })[0], Math.floor(maxResidenceMonths("2024-02-29", transferDate)! / 12), transferDate);
    }
  });
});

describe("예정신고 기한 — 소득세법 제105조 제1항 제1호, 국세기본법 제5조 제1항", () => {
  // 양도월 → 기한. 2023년부터 2027년까지 60개월 전부
  const DUE: Record<number, string> = {
    2023: "2023-03-31 2023-05-02 2023-05-31 2023-06-30 2023-07-31 2023-08-31 2023-10-04 2023-10-31 2023-11-30 2024-01-02 2024-01-31 2024-02-29",
    2024: "2024-04-01 2024-04-30 2024-05-31 2024-07-01 2024-07-31 2024-09-02 2024-09-30 2024-10-31 2024-12-02 2024-12-31 2025-01-31 2025-02-28",
    2025: "2025-03-31 2025-04-30 2025-06-02 2025-06-30 2025-07-31 2025-09-01 2025-09-30 2025-10-31 2025-12-01 2025-12-31 2026-02-02 2026-03-03",
    2026: "2026-03-31 2026-04-30 2026-06-01 2026-06-30 2026-07-31 2026-08-31 2026-09-30 2026-11-02 2026-11-30 2026-12-31 2027-02-01 2027-03-02",
    2027: "2027-03-31 2027-04-30 2027-05-31 2027-06-30 2027-08-02 2027-08-31 2027-09-30 2027-11-01 2027-11-30 2027-12-31 2028-01-31 2028-02-29",
  };

  it("지원하는 양도연도의 모든 달", () => {
    for (const [year, list] of Object.entries(DUE)) {
      list.split(" ").forEach((date, i) => assert.equal(preliminaryFilingDue({ y: Number(year), m: i + 1 }), date, `${year}-${i + 1}`));
    }
  });

  it("공휴일을 확인하지 못한 2028년 기한은 확정 날짜로 말하지 않는다", () => {
    for (const m of [11, 12]) {
      assert.equal(preliminaryFilingDeadline({ y: 2027, m }).confirmed, false);
      assert.match(preliminaryFilingText({ y: 2027, m }), /원칙적으로 2028-.*2028년 공휴일을 아직 확인하지 못해/);
    }
    assert.equal(preliminaryFilingDeadline({ y: 2027, m: 10 }).confirmed, true);
  });

  it("연휴·대체공휴일·임시공휴일·선거일·노동절이 이어지면 끝까지 넘긴다", () => {
    const next = (date: string) => extendTaxDeadline(Date.parse(`${date}T00:00:00Z`)).date;
    for (const [from, to] of [
      ["2023-04-30", "2023-05-02"], // 일요일 → 근로자의 날
      ["2023-09-28", "2023-10-04"], // 추석 → 임시공휴일 → 개천절
      ["2024-10-01", "2024-10-02"], // 임시공휴일
      ["2025-01-25", "2025-01-31"], // 토요일 → 임시공휴일 → 설 연휴
      ["2025-10-03", "2025-10-10"], // 개천절 → 추석 → 대체공휴일 → 한글날
      ["2026-05-01", "2026-05-04"], // 노동절
      ["2026-06-03", "2026-06-04"], // 지방선거일
      ["2026-07-17", "2026-07-20"], // 제헌절(2026년부터 공휴일)
      ["2025-07-17", "2025-07-17"], // 2025년 제헌절은 공휴일이 아니다
      ["2027-05-01", "2027-05-04"], // 노동절 대체공휴일
      ["2027-05-31", "2027-05-31"], // 2026년 양도분 확정신고 기한
      ["2027-02-06", "2027-02-10"], // 설 연휴 → 대체공휴일
    ]) assert.equal(next(from), to, from);
  });

  it("신고 유형을 나누어 안내하고, 확인되지 않은 유형은 확정하지 않는다", () => {
    const multi: CapitalGainsInput = { ...home, transferPrice: 1_000_000_000, acquisitionPrice: 600_000_000, acquisitionDate: "2020-03-02", oneHouseOneHousehold: false, housesOwned: 2, adjustedAreaAtTransfer: true, reliefTarget: "yes" };
    const note = (transferDate: string) => {
      const r = calculateCapitalGains({ ...multi, transferDate, filingTiming: "from2027" });
      assert.ok(r.ok);
      return r.notes.find((n) => n.includes("예정신고 기한은"))!;
    };
    assert.match(note("2026-08-16"), /2026-11-02.*처음 하는 신고는 5월 1일부터 31일까지 하는 확정신고/);
    assert.match(note("2026-12-16"), /2027-03-02까지 하면 예정신고이고, 5월 1일부터 31일까지 하면 확정신고/);
    for (const date of ["2026-08-16", "2026-12-16"]) {
      assert.match(note(date), /기한 후 신고.*수정신고·경정청구는 이와 다릅니다.*가산세/);
      assert.match(note(date), /토지거래허가/);
      assert.doesNotMatch(note(date), /2027년에 하는 신고는 다음 해 5월/);
      const other = calculateCapitalGains({ ...multi, transferDate: date, filingTiming: "other" });
      assert.ok(other.ok);
      assert.equal(other.settlement, "open");
    }
    assert.equal(capitalGainsQuestions({ ...multi, transferDate: "2027-01-01" }).filingTiming, false);
  });
});
