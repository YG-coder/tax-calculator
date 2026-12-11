/**
 * 종합부동산세(개인 주택분) 계산 로직 — UI와 분리된 순수 함수 모듈
 *
 * 근거 법령 (2026-09-01 국가법령정보센터 원문 확인)
 * - 「종합부동산세법」 [시행 2026. 1. 1.] [법률 제21224호, 2025. 12. 23., 일부개정]
 *   · 제8조 제1항 — 과세표준. 공시가격 합계 − 공제금액(1세대 1주택자 12억원 / 그 밖 9억원) × 공정시장가액비율
 *   · 제9조 제1항 — 주택분 세율 (2주택 이하 / 3주택 이상)
 *   · 제9조 제3항 — 주택분 재산세로 부과된 세액의 공제
 *   · 제9조 제5항~제9항 — 1세대 1주택자 세액공제 (연령별·보유기간별, 합계 100분의 80 한도)
 *   · 제10조 — 세부담의 상한 100분의 150
 *   · 제10조의2 — 공동명의 1주택자의 납세의무 등에 관한 특례
 *   · 제16조 — 납부기간 12월 1일 ~ 12월 15일
 * - 「종합부동산세법 시행령」 [시행 2026. 2. 27.] [대통령령 제36132호, 2026. 2. 27., 일부개정]
 *   · 제2조의4 제1항 — 주택분 공정시장가액비율 100분의 60
 *   · 제4조의3 제1항 — 주택분 종합부동산세액에서 공제되는 재산세액의 계산식
 * - 「종합부동산세법 시행규칙」 별지 제35호서식(세부담 상한 초과세액 계산명세서) <개정 2025. 3. 21.>
 *   (2026-12-11 국가법령정보센터 서식 원문 확인)
 *   · 작성방법 ⑧ — 계산식의 분자. 주택은
 *     (감면 후 공시가격 − 공제금액) × 종부세 공정시장가액비율 × 재산세 공정시장가액비율 × 0.4%
 *   · 작성방법 ⑨ — 계산식의 분모. (감면 후 공시가격 × 재산세 공정시장가액비율) × 세율 − 누진공제액
 *   · ⑩ 공제할 재산세액 = ⑦ 재산세 부과세액 × ⑧ ÷ ⑨
 * - 「지방세법 시행령」 제109조 제1항 제2호·제110조의2 — 재산세 공정시장가액비율과 1세대 1주택의 범위.
 *   같은 세대가 한 채를 공동소유하면 재산세에서는 1개의 주택으로 본다(제110조의2 제4항 단서).
 *   종부세의 1세대 1주택자 판정(공동명의 특례 신청 여부)과는 별개다.
 * - 「농어촌특별세법」 제5조 제1항 제8호 — 종합부동산세액의 100분의 20
 *
 * 최근 점검일: 2026-12-11
 *
 * 변경 이력
 * - 2026-12-11: 재산세 중복분 공제 계산식의 분자를 고쳤다. 분자에도 재산세 누진세율을 적용해
 *   공제액이 실제 고지보다 작게, 납부 예상액이 크게 나오고 있었다. 분자는 누진공제 없이 0.4%를 곱한다.
 *   (docs/2026-12-11-cret-property-tax-credit.md)
 * - 2026-12-11: 공동명의 지분 과세(특례 미신청)에서 재산세 공정시장가액비율을 60%로 고정하던 것을 고쳤다.
 *   재산세의 1세대 1주택 여부를 종부세 판정과 따로 받아 비율(43·44·45% 또는 60%)을 정한다.
 *   재산세 추정액도 주택 전체에 세율을 적용한 뒤 지분만큼 나누도록 바꿨다.
 * - 2026-12-11: 공동명의 특례 비교(compareJointOneHouseSpecial)를 추가했다. 화면이 본인 세액에 2를 곱해
 *   세대 합계로 보여 주던 것을, 배우자 몫을 지분대로 따로 계산해 더하도록 바꿨다.
 */

import {
  propertyFairMarketRatio,
  propertyStandardTax,
  propertySpecialTax,
  usesSpecialRate,
} from "./property-tax.ts";

export const CRET_TAX_YEAR = 2026;
export const CRET_LAST_REVIEWED = "2026-12-11";

/** 세율·공제표를 법령 원문으로 확인한 마지막 과세연도 */
export const LAST_VERIFIED_CRET_YEAR = 2026;

/** 「종합부동산세법 시행령」 제2조의4 제1항 — 주택분 공정시장가액비율 */
export const CRET_FAIR_MARKET_RATIO = 0.6;

/** 「종합부동산세법」 제8조 제1항 — 기본공제 */
export const BASIC_DEDUCTION_ONE_HOUSE = 1_200_000_000;
export const BASIC_DEDUCTION_GENERAL = 900_000_000;

/** 「종합부동산세법」 제9조 제5항 — 세액공제 합계 한도 */
export const TAX_CREDIT_CAP = 0.8;

/** 「종합부동산세법」 제10조 — 세부담 상한 */
export const TAX_BURDEN_CAP_RATE = 1.5;

/**
 * 재산세 중복분 공제 계산식의 분자에 곱하는 세율 (1천분율)
 * — 「종합부동산세법 시행규칙」 별지 제35호서식 작성방법 ⑧, 주택 0.4%.
 *
 * 분모(⑨)와 달리 분자에는 재산세 누진세율표를 다시 적용하지 않고 누진공제액도 빼지 않는다.
 * 종부세 과세표준은 공제금액을 넘는 윗부분이어서, 재산세 표준세율의 맨 위 구간
 * (과세표준 3억원 초과, 1천분의 4)에 놓이는 금액이기 때문이다.
 * 이 값이 재산세 표준세율표의 최고 구간 세율과 같은지는 테스트가 확인한다.
 */
export const PROPERTY_TAX_CREDIT_NUMERATOR_PERMILLE = 4;

/** 「농어촌특별세법」 제5조 제1항 제8호 */
export const RURAL_TAX_RATE = 0.2;

// 조세특례제한법 제104조의8⑤·⑥, 같은 법 시행령 제104조의5⑦, 국세기본법 시행령 제65조의3.
const ELECTRONIC_NOTICE_CREDIT_2026 = 1_000;
const MIN_NOTICE_AMOUNT = 10_000;

/** 「종합부동산세법」 제16조 제1항 */
export const CRET_PAYMENT_PERIOD = "12월 1일 ~ 12월 15일";

/* ------------------------------------------------------------------ */
/* 세율표 — 법 제9조 제1항                                              */
/* ------------------------------------------------------------------ */

export interface CretRateBracket {
  /** 이 구간의 상한 (이하). 마지막 구간은 Infinity */
  upTo: number;
  /** 누진 기초세액 */
  base: number;
  /** 초과분에 곱하는 세율 (1천분율을 소수로) */
  rate: number;
  /** 구간 하한 */
  from: number;
}

function brackets(rows: [number, number, number, number][]): CretRateBracket[] {
  return rows.map(([from, upTo, base, permille]) => ({ from, upTo, base, rate: permille / 1000 }));
}

/** 법 제9조 제1항 제1호 — 2주택 이하 */
const RATE_UP_TO_2_HOUSES = brackets([
  [0, 300_000_000, 0, 5],
  [300_000_000, 600_000_000, 1_500_000, 7],
  [600_000_000, 1_200_000_000, 3_600_000, 10],
  [1_200_000_000, 2_500_000_000, 9_600_000, 13],
  [2_500_000_000, 5_000_000_000, 26_500_000, 15],
  [5_000_000_000, 9_400_000_000, 64_000_000, 20],
  [9_400_000_000, Infinity, 152_000_000, 27],
]);

/** 법 제9조 제1항 제2호 — 3주택 이상 */
const RATE_3_HOUSES_OR_MORE = brackets([
  [0, 300_000_000, 0, 5],
  [300_000_000, 600_000_000, 1_500_000, 7],
  [600_000_000, 1_200_000_000, 3_600_000, 10],
  [1_200_000_000, 2_500_000_000, 9_600_000, 20],
  [2_500_000_000, 5_000_000_000, 35_600_000, 30],
  [5_000_000_000, 9_400_000_000, 110_600_000, 40],
  [9_400_000_000, Infinity, 286_600_000, 50],
]);

export function cretRateTable(houseCount: number): CretRateBracket[] {
  return houseCount >= 3 ? RATE_3_HOUSES_OR_MORE : RATE_UP_TO_2_HOUSES;
}

export function cretTaxByTable(taxBase: number, table: CretRateBracket[]): number {
  if (taxBase <= 0) return 0;
  for (const b of table) {
    if (taxBase <= b.upTo) return b.base + (taxBase - b.from) * b.rate;
  }
  const last = table[table.length - 1];
  return last.base + (taxBase - last.from) * last.rate;
}

/** 적용된 한계세율 (표시용) */
export function cretMarginalRate(taxBase: number, table: CretRateBracket[]): number {
  for (const b of table) {
    if (taxBase <= b.upTo) return b.rate;
  }
  return table[table.length - 1].rate;
}

/* ------------------------------------------------------------------ */
/* 세액공제표 — 법 제9조 제6항·제8항                                     */
/* ------------------------------------------------------------------ */

export interface CreditRow {
  from: number;
  /** 백분율 정수 (부동소수점 오차 방지) */
  percent: number;
  label: string;
}

/** 법 제9조 제6항 — 연령별 공제율 */
export const AGE_CREDIT_TABLE: CreditRow[] = [
  { from: 60, percent: 20, label: "만 60세 이상 만 65세 미만" },
  { from: 65, percent: 30, label: "만 65세 이상 만 70세 미만" },
  { from: 70, percent: 40, label: "만 70세 이상" },
];

/** 법 제9조 제8항 — 보유기간별 공제율 */
export const HOLDING_CREDIT_TABLE: CreditRow[] = [
  { from: 5, percent: 20, label: "5년 이상 10년 미만" },
  { from: 10, percent: 40, label: "10년 이상 15년 미만" },
  { from: 15, percent: 50, label: "15년 이상" },
];

export function lookupCreditPercent(table: CreditRow[], value: number): { percent: number; label: string } {
  let hit = { percent: 0, label: "해당 없음" };
  for (const row of table) {
    if (value >= row.from) hit = { percent: row.percent, label: row.label };
  }
  return hit;
}

/* ------------------------------------------------------------------ */
/* 입출력                                                               */
/* ------------------------------------------------------------------ */

/** 소유 형태 */
export type OwnershipType =
  /** 단독 소유 */
  | "sole"
  /** 배우자와 공동명의 1주택 */
  | "spouseJoint";

export interface CretInput {
  /** 2026년 정기 고지서 한 건에 전자고지 세액공제를 적용하는 경우 */
  electronicNotice?: boolean;
  year?: number;
  /** 주택 전체의 공시가격 합계 (지분 반영 전) */
  publishedPriceTotal: number;
  ownershipType: OwnershipType;
  /** 공동명의일 때 본인 지분율 (0 초과 1 이하) */
  ownershipRatio?: number;
  /** 「종합부동산세법」 제10조의2 공동명의 1주택자 특례를 신청했는지 */
  applyJointOneHouseSpecial?: boolean;
  /** 1세대 1주택자인지 (단독 소유 기준) */
  isOneHouseOneHousehold?: boolean;
  /** 납세의무자가 소유한 주택 수 — 세율표 선택 (2주택 이하 / 3주택 이상) */
  houseCount?: number;
  /** 과세기준일(6월 1일) 현재 만 나이 */
  age?: number | null;
  /** 과세기준일 현재 보유기간 (년) */
  holdingYears?: number | null;
  /**
   * 재산세에서 1세대 1주택으로 인정되는 주택인지 — 공동명의 지분 과세(특례 미신청)에서만 쓴다.
   * 같은 세대가 이 주택 한 채만 갖고 있으면 true. 종부세 공동명의 특례 신청 여부와는 별개다.
   * 미입력이면 납세의무자의 주택 수가 1일 때 true로 본다. 주택 수가 2 이상이면 항상 false.
   */
  householdSingleHome?: boolean;
  /** 실제 부과된 주택분 재산세 본세. 미입력이면 표준·특례세율로 계산한 값을 쓴다. */
  propertyTaxPaid?: number | null;
  /** 직전년도 주택에 대한 총세액상당액 (재산세 + 종부세). 미입력이면 세부담 상한을 검토하지 않는다. */
  prevYearTotalTax?: number | null;
  /** 확인된 마지막 연도 이후 과세연도에 같은 규칙을 가정하고 계산할지 */
  assumeLatestRules?: boolean;
}

export interface CretStep {
  label: string;
  expression: string;
  value: string;
}

export interface CretSuccess {
  ok: true;
  status: "confirmed" | "verificationRequired";
  verificationNotes: string[];
  year: number;

  /** 실제로 1세대 1주택자로 보아 계산했는지 */
  treatedAsOneHouse: boolean;
  /** 납세의무자에게 귀속되는 공시가격 */
  publishedPrice: number;
  ownershipRatio: number;
  basicDeduction: number;
  /** 공시가격 − 공제 (0 미만이면 0) */
  afterDeduction: number;
  fairMarketRatio: number;
  taxBase: number;
  marginalRate: number;
  rateTableLabel: string;
  /** 세율 적용 결과 */
  grossTax: number;
  /** 재산세 중복분 공제 */
  propertyTaxCredit: {
    /** 재산세 공정시장가액비율 */
    fmvRatio: number;
    /** 재산세에서 1세대 1주택으로 보아 비율을 정했는지 (종부세 1세대 1주택자 판정과 다를 수 있다) */
    singleHomeForPropertyTax: boolean;
    /** 납세의무자 몫 공시가격 × 재산세 공정시장가액비율 */
    propertyTaxBase: number;
    /** 실제(또는 추정) 부과 재산세 본세 */
    leviedPropertyTax: number;
    /** 추정값인지 */
    estimated: boolean;
    /** 계산식의 분자 — 종부세 과세표준 × 재산세 공정시장가액비율 × 0.4% (누진공제 없음) */
    numerator: number;
    /** 계산식의 분모 — 주택 합산 공시가격 × 재산세 공정시장가액비율에 재산세 누진세율을 적용한 세액 */
    denominator: number;
    amount: number;
  };
  /** 재산세 공제 후 산출세액 */
  calculatedTax: number;
  taxCredits: {
    ageYears: number | null;
    agePercent: number;
    ageLabel: string;
    holdingYears: number | null;
    holdingPercent: number;
    holdingLabel: string;
    /** 합계 공제율 (80% 한도 적용 후) */
    appliedPercent: number;
    capped: boolean;
    amount: number;
  };
  /** 세액공제 후 세액 */
  afterCredits: number;
  burdenCap: {
    checked: boolean;
    applied: boolean;
    /** 직전년도 총세액상당액 */
    prevYearTotalTax: number | null;
    /** 한도 = 직전년도 총세액상당액 × 150% */
    limit: number | null;
    /** 당해 총세액상당액 (재산세 + 종부세) */
    currentTotal: number;
    /** 상한 초과로 제외된 세액 */
    excluded: number;
  };
  /** 납부할 종합부동산세 */
  comprehensiveTax: number;
  ruralTax: number;
  electronicNoticeCredit: number;
  belowNoticeMinimum: boolean;
  totalPayable: number;
  steps: CretStep[];
  notes: string[];
  unsupported: string[];
}

export interface CretFailure {
  ok: false;
  errors: string[];
}

export type CretResult = CretSuccess | CretFailure;

/* ------------------------------------------------------------------ */
/* 계산                                                                 */
/* ------------------------------------------------------------------ */

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;

/** 국고금 관리 관행에 따라 10원 미만을 절사한다. */
export function floorTo10(value: number): number {
  return Math.floor(value / 10) * 10;
}

export function calculateComprehensiveRealEstateTax(input: CretInput): CretResult {
  const errors: string[] = [];
  const notes: string[] = [];
  const unsupported: string[] = [];
  const verificationNotes: string[] = [];

  const year = input.year ?? CRET_TAX_YEAR;
  if (!Number.isSafeInteger(year) || year < 2005 || year > 2100) {
    return { ok: false, errors: ["과세연도가 올바르지 않습니다."] };
  }
  if (year > LAST_VERIFIED_CRET_YEAR) {
    if (input.assumeLatestRules !== true) {
      return {
        ok: false,
        errors: [
          `${year}년 종합부동산세의 세율·공제액은 확인되지 않았습니다. 이 계산기가 법령 원문으로 확인한 마지막 과세연도는 ${LAST_VERIFIED_CRET_YEAR}년입니다. ` +
            `${LAST_VERIFIED_CRET_YEAR}년 기준을 가정한 계산을 원하면 가정 계산을 선택해 주세요.`,
        ],
      };
    }
    verificationNotes.push(
      `${year}년 세율·공제액은 사용자가 선택한 가정 계산입니다. ${LAST_VERIFIED_CRET_YEAR}년 기준을 그대로 적용했으며, 이후 개정 여부는 확인되지 않았습니다.`,
    );
  }
  if (year < LAST_VERIFIED_CRET_YEAR) {
    return {
      ok: false,
      errors: [
        `${year}년 종합부동산세는 이 계산기에 등록되어 있지 않습니다. 공제액·공정시장가액비율·세율이 해마다 달라 과거 연도는 지원하지 않습니다.`,
      ],
    };
  }

  const price = input.publishedPriceTotal;
  if (typeof price !== "number" || !Number.isFinite(price) || !Number.isSafeInteger(price) || price < 0) {
    errors.push("공시가격 합계를 0 이상의 정수로 입력해 주세요.");
  }

  const isJoint = input.ownershipType === "spouseJoint";
  const ratioRaw = isJoint ? (input.ownershipRatio ?? 0.5) : 1;
  if (typeof ratioRaw !== "number" || !Number.isFinite(ratioRaw) || ratioRaw <= 0 || ratioRaw > 1) {
    errors.push("지분율은 0을 초과하고 1 이하인 값이어야 합니다.");
  }

  const houseCount = input.houseCount ?? 1;
  if (!Number.isSafeInteger(houseCount) || houseCount < 1 || houseCount > 100) {
    errors.push("주택 수는 1 이상의 정수로 입력해 주세요.");
  }

  const age = input.age ?? null;
  if (age !== null && (!Number.isFinite(age) || age < 0 || age > 130)) {
    errors.push("나이는 0에서 130 사이여야 합니다.");
  }
  const holdingYears = input.holdingYears ?? null;
  if (holdingYears !== null && (!Number.isFinite(holdingYears) || holdingYears < 0 || holdingYears > 130)) {
    errors.push("보유기간은 0에서 130 사이여야 합니다.");
  }

  const prevYearTotalTax = input.prevYearTotalTax ?? null;
  if (prevYearTotalTax !== null && (!Number.isFinite(prevYearTotalTax) || prevYearTotalTax < 0)) {
    errors.push("직전년도 총세액상당액은 0 이상이어야 합니다.");
  }
  const propertyTaxPaid = input.propertyTaxPaid ?? null;
  if (propertyTaxPaid !== null && (!Number.isFinite(propertyTaxPaid) || propertyTaxPaid < 0)) {
    errors.push("납부한 재산세는 0 이상이어야 합니다.");
  }

  const jointSpecial = isJoint && input.applyJointOneHouseSpecial === true;
  if (jointSpecial && (houseCount > 1 || input.householdSingleHome === false)) {
    errors.push("공동명의 1주택자 특례는 1세대가 그 주택 외에 다른 주택을 소유하지 않은 경우에만 적용됩니다.");
  }

  if (errors.length > 0) return { ok: false, errors };

  const ratio = ratioRaw;

  /*
   * ① 공시가격
   *
   * 공동명의는 원칙적으로 각자 지분만큼 납세의무를 진다(법 제7조 제1항).
   * 다만 법 제10조의2 특례를 신청하면 한 사람이 주택 전체에 대해 1세대 1주택자로 계산한다.
   */
  const publishedPrice = jointSpecial ? price : Math.round(price * ratio);

  const treatedAsOneHouse = jointSpecial || (!isJoint && input.isOneHouseOneHousehold === true);
  const basicDeduction = treatedAsOneHouse ? BASIC_DEDUCTION_ONE_HOUSE : BASIC_DEDUCTION_GENERAL;

  /* ② 과세표준 — 법 제8조 제1항, 영 제2조의4 제1항 */
  const afterDeduction = Math.max(0, publishedPrice - basicDeduction);
  const taxBase = Math.floor(afterDeduction * CRET_FAIR_MARKET_RATIO);

  /* ③ 세율 — 법 제9조 제1항 */
  const table = cretRateTable(houseCount);
  const rateTableLabel = houseCount >= 3 ? "3주택 이상 세율 (법 제9조 제1항 제2호)" : "2주택 이하 세율 (법 제9조 제1항 제1호)";
  const grossTax = Math.floor(cretTaxByTable(taxBase, table));
  const marginalRate = cretMarginalRate(taxBase, table);

  /*
   * ④ 재산세 중복분 공제 — 법 제9조 제3항, 영 제4조의3 제1항
   *
   *  공제액 = 주택분 재산세로 부과된 세액의 합계액 × 분자 ÷ 분모   (시행규칙 별지 제35호서식 ⑦ × ⑧ ÷ ⑨)
   *
   *  분자(⑧) = 종부세 과세표준 × 재산세 공정시장가액비율 × 0.4%
   *            — 누진세율표를 다시 적용하지 않고 누진공제액도 빼지 않는다.
   *  분모(⑨) = (공시가격 합계 × 재산세 공정시장가액비율) 에 재산세 누진세율을 적용한 세액
   *
   *  재산세 공정시장가액비율은 고정값이 아니다. 1세대 1주택 특례(43·44·45%)인지 원칙(60%)인지를
   *  propertyFairMarketRatio 가 정하고, 분자와 분모에 같은 비율을 쓴다.
   *  분자는 원 단위 미만이 생기지 않도록 정수(백분율·천분율)로 계산한다.
   *
   *  재산세의 1세대 1주택 여부는 종부세의 1세대 1주택자 판정과 따로 정한다.
   *  공동명의 지분 과세(특례 미신청)는 종부세에서는 1세대 1주택자가 아니지만, 같은 세대가 그 한 채만
   *  갖고 있으면 재산세에서는 1세대 1주택이다(「지방세법 시행령」 제110조의2 제4항 단서).
   *  비율 구간(3억·6억)은 지분이 아니라 주택 전체 공시가격으로 판단한다.
   */
  const jointShare = isJoint && !jointSpecial;
  const singleHomeForPropertyTax = jointShare
    ? houseCount === 1 && (input.householdSingleHome ?? true)
    : treatedAsOneHouse;
  const housePrice = jointShare ? price : publishedPrice;
  const propertyFmv = propertyFairMarketRatio(singleHomeForPropertyTax, housePrice);
  const propertyFmvPercent = Math.round(propertyFmv * 100);
  const propertyTaxBase = (publishedPrice * propertyFmvPercent) / 100;
  const denominator = propertyStandardTax(propertyTaxBase);
  const numerator = (taxBase * propertyFmvPercent * PROPERTY_TAX_CREDIT_NUMERATOR_PERMILLE) / 100_000;

  /*
   * 재산세를 입력하지 않았을 때의 추정액.
   * 공동소유 주택의 재산세는 주택 전체 과세표준에 세율을 적용한 뒤 지분만큼 나눈다(「지방세법」 제113조 제3항).
   * 지분 가액에 누진세율을 따로 적용하면 실제보다 작게 나온다.
   */
  const houseTaxBase = (housePrice * propertyFmvPercent) / 100;
  const houseLevy = usesSpecialRate(singleHomeForPropertyTax, housePrice)
    ? propertySpecialTax(houseTaxBase)
    : propertyStandardTax(houseTaxBase);
  // 부동소수점 오차로 1원이 깎이지 않도록 소수 셋째 자리에서 반올림한 뒤 원 미만을 버린다.
  const estimatedLevy = jointShare ? Math.floor(Math.round(houseLevy * ratio * 1000) / 1000) : houseLevy;
  const leviedPropertyTax = propertyTaxPaid ?? estimatedLevy;

  const rawCredit = denominator > 0 ? (leviedPropertyTax * numerator) / denominator : 0;
  const propertyCreditAmount = Math.min(grossTax, Math.floor(rawCredit));

  const calculatedTax = Math.max(0, grossTax - propertyCreditAmount);

  /* ⑤ 1세대 1주택자 세액공제 — 법 제9조 제5항~제9항 */
  let agePercent = 0;
  let ageLabel = "해당 없음";
  let holdingPercent = 0;
  let holdingLabel = "해당 없음";

  if (treatedAsOneHouse) {
    if (age !== null) {
      const hit = lookupCreditPercent(AGE_CREDIT_TABLE, age);
      agePercent = hit.percent;
      ageLabel = hit.label;
    }
    if (holdingYears !== null) {
      const hit = lookupCreditPercent(HOLDING_CREDIT_TABLE, holdingYears);
      holdingPercent = hit.percent;
      holdingLabel = hit.label;
    }
  }

  const rawPercent = agePercent + holdingPercent;
  const capPercent = TAX_CREDIT_CAP * 100;
  const appliedPercent = Math.min(rawPercent, capPercent);
  const creditCapped = rawPercent > capPercent;
  const creditAmount = Math.floor((calculatedTax * appliedPercent) / 100);
  const afterCredits = Math.max(0, calculatedTax - creditAmount);

  /* ⑥ 세부담 상한 — 법 제10조 */
  const currentTotal = leviedPropertyTax + afterCredits;
  let burdenExcluded = 0;
  let burdenApplied = false;
  const burdenLimit = prevYearTotalTax !== null ? prevYearTotalTax * TAX_BURDEN_CAP_RATE : null;
  if (burdenLimit !== null && currentTotal > burdenLimit) {
    burdenExcluded = Math.min(afterCredits, Math.floor(currentTotal - burdenLimit));
    burdenApplied = burdenExcluded > 0;
  }

  const comprehensiveTax = floorTo10(Math.max(0, afterCredits - burdenExcluded));
  const ruralTax = floorTo10(comprehensiveTax * RURAL_TAX_RATE);
  const noticeSubtotal = comprehensiveTax + ruralTax;
  const belowNoticeMinimum = noticeSubtotal > 0 && noticeSubtotal < MIN_NOTICE_AMOUNT;
  const applyElectronicNotice = input.electronicNotice === true && year === 2026;
  const electronicNoticeCredit = applyElectronicNotice
    ? Math.min(ELECTRONIC_NOTICE_CREDIT_2026, Math.max(0, noticeSubtotal - MIN_NOTICE_AMOUNT))
    : 0;
  const totalPayable = belowNoticeMinimum ? 0 : noticeSubtotal - electronicNoticeCredit;

  /* 계산 과정 */
  const steps: CretStep[] = [
    {
      label: "① 공시가격 합계",
      expression: jointSpecial
        ? "공동명의 1주택자 특례 — 주택 전체 공시가격으로 계산 (법 제10조의2 제3항)"
        : isJoint
          ? `주택 전체 ${won(price)} × 본인 지분 ${(ratio * 100).toFixed(1)}%`
          : "납세의무자가 소유한 주택의 공시가격 합계",
      value: won(publishedPrice),
    },
    {
      label: "② 공제금액",
      expression: treatedAsOneHouse
        ? "1세대 1주택자 12억원 (법 제8조 제1항 제1호)"
        : "그 밖의 납세의무자 9억원 (법 제8조 제1항 제3호)",
      value: `−${won(basicDeduction)}`,
    },
    {
      label: "③ 과세표준",
      expression: `(공시가격 − 공제금액) × 공정시장가액비율 ${(CRET_FAIR_MARKET_RATIO * 100).toFixed(0)}% (영 제2조의4 제1항)`,
      value: won(taxBase),
    },
    {
      label: "④ 세율 적용",
      expression: `${rateTableLabel} — 한계세율 1천분의 ${(marginalRate * 1000).toFixed(0)}`,
      value: won(grossTax),
    },
    {
      label: "⑤ 재산세 중복분 공제",
      expression:
        `재산세 부과세액 ${won(leviedPropertyTax)} × 분자 ${won(numerator)} ÷ 분모 ${won(denominator)}` +
        ` · 분자 = 과세표준 × 재산세 공정시장가액비율 ${propertyFmvPercent}% × 0.4%` +
        ` · 분모 = 공시가격 × ${propertyFmvPercent}%에 재산세 누진세율 적용 (영 제4조의3 제1항)` +
        (propertyTaxPaid === null
          ? jointShare
            ? " · 재산세는 주택 전체 세액을 지분만큼 나눠 추정"
            : " · 재산세는 표준·특례세율로 추정"
          : ""),
      value: `−${won(propertyCreditAmount)}`,
    },
    {
      label: "⑥ 산출세액",
      expression: "세율 적용액 − 재산세 중복분",
      value: won(calculatedTax),
    },
    {
      label: "⑦ 세액공제",
      expression: treatedAsOneHouse
        ? `연령 ${agePercent}% (${ageLabel}) + 보유 ${holdingPercent}% (${holdingLabel}) = ${appliedPercent}%` +
          (creditCapped ? ` — 합계 80% 한도 적용 (법 제9조 제5항)` : "")
        : "1세대 1주택자만 적용됩니다 (법 제9조 제5항)",
      value: `−${won(creditAmount)}`,
    },
    {
      label: "⑧ 세부담 상한",
      expression:
        burdenLimit === null
          ? "직전년도 총세액상당액을 입력하지 않아 검토하지 않았습니다 (법 제10조)"
          : `직전년도 총세액상당액 ${won(prevYearTotalTax ?? 0)} × 150% = ${won(burdenLimit)} · 당해 총세액상당액 ${won(currentTotal)}`,
      value: burdenExcluded > 0 ? `−${won(burdenExcluded)}` : "해당 없음",
    },
    {
      label: "⑨ 종합부동산세",
      expression: "세액공제 후 세액 − 세부담 상한 초과분 (10원 미만 절사)",
      value: won(comprehensiveTax),
    },
    {
      label: "⑩ 농어촌특별세",
      expression: `종합부동산세 × 20% (「농어촌특별세법」 제5조 제1항 제8호)`,
      value: won(ruralTax),
    },
    {
      label: "⑪ 최종 예상 납부액",
      expression: belowNoticeMinimum
        ? `세액 합계 ${won(noticeSubtotal)} · 고지금액 최저한도 1만원 미만 (국세기본법 제83조)`
        : `종합부동산세 + 농어촌특별세${applyElectronicNotice ? ` − 전자고지 세액공제 ${won(electronicNoticeCredit)}` : ""} · 납부기간 ${CRET_PAYMENT_PERIOD} (법 제16조)`,
      value: won(totalPayable),
    },
  ];

  /* 안내 */
  notes.push(
    "과세기준일은 6월 1일이며, 종합부동산세는 12월 1일부터 12월 15일까지 부과·징수합니다. (법 제16조 제1항)",
  );
  if (isJoint && !jointSpecial) {
    notes.push(
      "공동명의는 원칙적으로 각자 지분만큼 납세의무를 집니다. 부부 각각 9억원씩 공제받는 대신 고령자·장기보유 세액공제는 받을 수 없습니다.",
    );
    notes.push(
      "「종합부동산세법」 제10조의2의 공동명의 1주택자 특례를 신청하면 한 사람이 12억원 공제와 세액공제를 함께 적용받습니다. 어느 쪽이 유리한지는 두 방식을 모두 계산해 비교하세요. 신청기간은 9월 16일부터 9월 30일까지입니다.",
    );
  }
  if (jointShare) {
    notes.push(
      singleHomeForPropertyTax
        ? `재산세 중복분 공제에는 재산세 공정시장가액비율 ${propertyFmvPercent}%를 썼습니다. 같은 세대가 한 채를 공동소유하면 종부세 특례를 신청하지 않아도 재산세에서는 1세대 1주택으로 보기 때문입니다. 세대원이 다른 주택(공유지분·부속토지 포함)을 갖고 있으면 '우리 세대는 이 주택 한 채만 갖고 있다'를 해제하세요. (「지방세법 시행령」 제109조·제110조의2)`
        : "재산세 중복분 공제에는 재산세 공정시장가액비율 60%를 썼습니다. 세대가 이 주택 한 채만 갖고 있다면 1세대 1주택 비율(43~45%)이 적용됩니다. (「지방세법 시행령」 제109조·제110조의2)",
    );
  }
  if (jointSpecial) {
    notes.push(
      "공동명의 1주택자 특례를 적용해 주택 전체 공시가격을 기준으로 1세대 1주택자로 계산했습니다. 연령·보유기간은 특례를 신청한 납세의무자를 기준으로 판단합니다. (법 제10조의2, 영 제5조의2)",
    );
  }
  if (treatedAsOneHouse && age === null) {
    notes.push("과세기준일 현재 만 나이를 입력하면 연령별 세액공제를 반영합니다. (법 제9조 제6항)");
  }
  if (treatedAsOneHouse && holdingYears === null) {
    notes.push("과세기준일 현재 보유기간을 입력하면 장기보유 세액공제를 반영합니다. (법 제9조 제8항)");
  }
  if (propertyTaxPaid === null) {
    notes.push(
      "재산세 중복분은 실제 고지된 재산세 대신 「지방세법」 제111조·제111조의2의 세율로 계산한 값을 썼습니다. 조례에 따른 가감조정 세율이나 재산세 세부담 상한이 적용된 경우에는 실제 재산세 본세를 입력해야 정확합니다.",
    );
  }
  if (burdenLimit === null) {
    notes.push(
      "직전년도에 부과된 재산세와 종합부동산세의 합계액을 입력하면 세부담 상한(150%) 초과분을 반영합니다. (법 제10조)",
    );
  }
  if (publishedPrice <= basicDeduction) {
    notes.push("공시가격이 공제금액 이하이므로 종합부동산세 납세의무가 없습니다.");
  }

  unsupported.push(
    "법인·법인으로 보는 단체의 주택분 (법 제9조 제2항의 27‰·50‰ 단일세율)",
    "종합합산토지분·별도합산토지분 (법 제13조·제14조)",
    "합산배제 임대주택·사원용 주택 등 (법 제8조 제2항)",
    "일시적 2주택·상속주택·지방 저가주택의 1세대 1주택자 판정 특례 (법 제8조 제4항) — 해당하면 1세대 1주택자로 선택해 계산하세요",
    "신탁주택, 부부 외 공동명의, 주택 수 계산 특례 (영 제4조의3 제3항)",
    "「지방세법」 제111조 제3항의 조례 가감조정 세율이 적용된 재산세",
  );

  const status: CretSuccess["status"] = verificationNotes.length > 0 ? "verificationRequired" : "confirmed";

  return {
    ok: true,
    status,
    verificationNotes,
    year,
    treatedAsOneHouse,
    publishedPrice,
    ownershipRatio: ratio,
    basicDeduction,
    afterDeduction,
    fairMarketRatio: CRET_FAIR_MARKET_RATIO,
    taxBase,
    marginalRate,
    rateTableLabel,
    grossTax,
    propertyTaxCredit: {
      fmvRatio: propertyFmv,
      singleHomeForPropertyTax,
      propertyTaxBase,
      leviedPropertyTax,
      estimated: propertyTaxPaid === null,
      numerator,
      denominator,
      amount: propertyCreditAmount,
    },
    calculatedTax,
    taxCredits: {
      ageYears: age,
      agePercent,
      ageLabel,
      holdingYears,
      holdingPercent,
      holdingLabel,
      appliedPercent,
      capped: creditCapped,
      amount: creditAmount,
    },
    afterCredits,
    burdenCap: {
      checked: burdenLimit !== null,
      applied: burdenApplied,
      prevYearTotalTax,
      limit: burdenLimit,
      currentTotal,
      excluded: burdenExcluded,
    },
    comprehensiveTax,
    ruralTax,
    electronicNoticeCredit,
    belowNoticeMinimum,
    totalPayable,
    steps,
    notes,
    unsupported,
  };
}

/* ------------------------------------------------------------------ */
/* 공동명의 1주택자 특례 비교                                           */
/* ------------------------------------------------------------------ */

export interface JointComparisonInput {
  year?: number;
  /** 지분을 나누기 전 주택 전체 공시가격 */
  publishedPriceTotal: number;
  /** 본인 지분율 (0 초과 1 이하) */
  ownershipRatio: number;
  age?: number | null;
  holdingYears?: number | null;
  /** 부과된 주택분 재산세 본세 — enteredForSpecial 에 따라 본인 지분 몫 또는 주택 전체 금액 */
  propertyTaxPaid?: number | null;
  /** 직전년도 총세액상당액 — enteredForSpecial 에 따라 본인 몫 또는 특례 기준 금액 */
  prevYearTotalTax?: number | null;
  /**
   * 입력한 재산세·직전년도 세액이 어느 계산 기준인지.
   * false(기본): 특례 미신청 — 본인 지분 기준. true: 특례 신청 — 주택 전체 기준.
   */
  enteredForSpecial?: boolean;
  assumeLatestRules?: boolean;
}

export interface JointComparison {
  /** 특례 미신청 — 본인 예상 납부액 */
  self: number;
  /** 배우자 지분율 (1 − 본인 지분율) */
  spouseRatio: number;
  /** 특례 미신청 — 배우자 예상 납부액. 계산할 수 없으면 null */
  spouse: number | null;
  /** 특례 미신청 — 부부 합계. 배우자 몫을 계산할 수 없으면 null */
  householdWithoutSpecial: number | null;
  /** 배우자 몫을 계산하지 못한 이유 */
  spouseUnavailableReason: string | null;
  /** 배우자 재산세로 쓴 금액 — 입력한 재산세를 지분 비율로 환산한 값. 추정에 맡겼으면 null */
  spousePropertyTaxPaid: number | null;
  /** 특례 신청 — 1세대 1주택자로 계산한 예상 납부액 (납세의무자 한 사람) */
  withSpecial: number;
  /** 특례 미신청 쪽에 세부담 상한을 반영하지 못했는지 (직전년도 세액이 특례 기준으로 입력된 경우) */
  capUncheckedWithoutSpecial: boolean;
  /** 특례 신청 쪽에 세부담 상한을 반영하지 못했는지 (직전년도 세액이 본인 지분 기준으로 입력된 경우) */
  capUncheckedWithSpecial: boolean;
}

/**
 * 부부 공동명의 1주택에서 특례를 신청하지 않은 경우(부부 각자 과세)와 신청한 경우를 비교한다.
 *
 * 특례 미신청의 세대 합계는 본인 세액의 2배가 아니다. 공제 9억원은 사람마다 따로 적용되므로
 * 지분이 다르면 세액도 다르다. 배우자 몫은 배우자 지분으로 따로 계산해 더한다.
 *
 * 두 계산은 기준이 다르다. 특례 미신청은 각자 지분, 특례 신청은 주택 전체다. 그래서 입력값을 그대로
 * 양쪽에 넣지 않는다.
 * - 재산세: 공동소유 주택의 재산세는 지분대로 나뉘므로 지분 비율로 환산한다
 *   (본인 몫 ↔ 주택 전체 ↔ 배우자 몫). 입력하지 않았으면 각 계산이 스스로 추정한다.
 * - 직전년도 총세액상당액: 환산할 수 없다. 입력 기준과 같은 쪽 계산에만 쓰고, 다른 쪽은 세부담 상한을
 *   검토하지 않은 채 그 사실을 알린다.
 *   본인 지분의 직전년도 세액으로 배우자의 금액을 알 수 없으므로, 배우자에게 세액이 나오는 경우에는 배우자 몫과 합계를 내지 않는다.
 *
 * 세대가 이 주택 한 채만 가진 경우에만 쓴다(특례 신청 요건). 계산할 수 없으면 null.
 */
export function compareJointOneHouseSpecial(input: JointComparisonInput): JointComparison | null {
  const ratio = input.ownershipRatio;
  if (typeof ratio !== "number" || !Number.isFinite(ratio) || ratio <= 0 || ratio > 1) return null;
  const spouseRatio = Math.round((1 - ratio) * 1e8) / 1e8;
  const forSpecial = input.enteredForSpecial === true;

  // 부동소수점 오차로 1원이 깎이지 않도록 소수 셋째 자리에서 반올림한 뒤 원 미만을 버린다.
  const scale = (amount: number, factor: number) => Math.floor(Math.round(amount * factor * 1000) / 1000);

  const paid = input.propertyTaxPaid ?? null;
  const prev = input.prevYearTotalTax ?? null;
  const selfPaid = paid === null ? null : forSpecial ? scale(paid, ratio) : paid;
  const wholePaid = paid === null ? null : forSpecial ? paid : scale(paid, 1 / ratio);
  const spousePaid = paid === null ? null : forSpecial ? scale(paid, spouseRatio) : scale(paid, spouseRatio / ratio);
  const prevForShare = forSpecial ? null : prev;
  const prevForSpecial = forSpecial ? prev : null;

  const common: CretInput = {
    year: input.year,
    publishedPriceTotal: input.publishedPriceTotal,
    ownershipType: "spouseJoint",
    houseCount: 1,
    householdSingleHome: true,
    assumeLatestRules: input.assumeLatestRules,
  };

  const self = calculateComprehensiveRealEstateTax({
    ...common,
    ownershipRatio: ratio,
    applyJointOneHouseSpecial: false,
    propertyTaxPaid: selfPaid,
    prevYearTotalTax: prevForShare,
  });
  const special = calculateComprehensiveRealEstateTax({
    ...common,
    ownershipRatio: ratio,
    applyJointOneHouseSpecial: true,
    age: input.age,
    holdingYears: input.holdingYears,
    propertyTaxPaid: wholePaid,
    prevYearTotalTax: prevForSpecial,
  });
  if (!self.ok || !special.ok) return null;

  const base = {
    self: self.totalPayable,
    spouseRatio,
    withSpecial: special.totalPayable,
    capUncheckedWithoutSpecial: prev !== null && forSpecial,
    capUncheckedWithSpecial: prev !== null && !forSpecial,
  };

  if (spouseRatio <= 0) {
    return { ...base, spouse: 0, householdWithoutSpecial: self.totalPayable, spouseUnavailableReason: null, spousePropertyTaxPaid: null };
  }

  const spouse = calculateComprehensiveRealEstateTax({
    ...common,
    ownershipRatio: spouseRatio,
    applyJointOneHouseSpecial: false,
    propertyTaxPaid: spousePaid,
  });
  if (!spouse.ok) return null;

  // 본인의 직전년도 세액만 아는 경우: 배우자에게 세액이 나오면 세부담 상한을 판단할 수 없다.
  if (prevForShare !== null && spouse.totalPayable > 0) {
    return {
      ...base,
      spouse: null,
      householdWithoutSpecial: null,
      spouseUnavailableReason:
        "배우자의 직전년도 총세액상당액을 알 수 없어 배우자 몫의 세부담 상한을 판단할 수 없습니다. 배우자 지분으로 따로 계산해 더하세요.",
      spousePropertyTaxPaid: spousePaid,
    };
  }

  return {
    ...base,
    spouse: spouse.totalPayable,
    householdWithoutSpecial: self.totalPayable + spouse.totalPayable,
    spouseUnavailableReason: null,
    spousePropertyTaxPaid: spousePaid,
  };
}
