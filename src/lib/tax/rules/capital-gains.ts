import { withParticle } from "../../korean.ts";
/**
 * 양도소득세 계산 로직 — UI와 분리된 순수 함수 모듈
 *
 * 근거 법령 (2026-12-24 국가법령정보센터 원문 확인)
 * - 「소득세법」 [시행 2027. 1. 1.] [법률 제22151호, 2026. 12. 22., 일부개정]
 *   · 제55조 제1항 — 기본세율 6~45% (개정 없음)
 *   · 제89조 제1항 제3호 — 1세대 1주택 비과세, 고가주택 12억원 기준 (개정 없음)
 *   · 제95조 — 장기보유특별공제 표 1·표 2. 개정규정은 2028. 1. 1. 이후 양도분부터 (부칙 제1조 제1호, 제11조)
 *   · 제103조 제1항 단서·제4항·제5항 — 장기거주 1주택 기본공제 2,500만원. 2027. 1. 1. 이후 양도분부터 (부칙 제13조)
 *   · 제105조 제1항 제1호 — 예정신고 기한. 휴일이면 「국세기본법」 제5조 제1항에 따라 다음 날
 *   · 제104조 제1항·제7항 — 단기 보유 세율, 조정대상지역 다주택 중과 (+20%p / +30%p)
 *   · 제104조 제8항 — 대통령령으로 정하는 주택의 중과 완화. 2027년 양도 +5%p / +10%p (부칙 제14조 제1항)
 *   · 제104조 제9항 — 보유 2년 미만이면 중과세액과 단기 세액 중 큰 세액 (종전 제7항 후단)
 *   · 부칙 제14조 제2항 — 2026. 5. 10.~12. 31. 양도분을 2027. 1. 1. 이후 예정신고·확정신고하는 경우의 완화
 * - 「소득세법 시행령」 [시행 2026. 12. 3.] [대통령령 제36878호, 2026. 12. 1., 타법개정]
 *   · 제154조·제156조·제159조의4·제160조 — 1세대 1주택 요건, 고가주택, 표 2 요건, 안분 계산
 *   · 제167조의3·제167조의10 — 중과 대상 주택의 범위와 제외 주택, 한시 배제 (2026. 5. 9.까지)
 *   · 제103조 제1항 단서와 제104조 제8항의 위임 규정은 아직 공포되지 않았다
 * - 「지방세법」 [시행 2026. 7. 1.] [법률 제21308호, 2025. 12. 31., 일부개정]
 *   · 제103조 제2항 — 과세표준은 양도소득세와 같다
 *   · 제103조의3 제10항 — 다주택 중과 +2%p / +3%p. 국세 완화에 맞춘 개정은 아직 시행되지 않았다
 *
 * 판단 근거와 다음 확인 항목: docs/2026-12-24-capital-gains-2027.md
 */

import { extendTaxDeadline, type TaxDeadline } from "./national-tax-deadline.ts";
import { basicIncomeTaxFloor, localIncomeTax } from "./rates.ts";

export const CAPITAL_GAINS_LAST_REVIEWED = "2026-12-24";

/** 세율·공제표를 법령 원문으로 확인한 마지막 양도 연도. 이 연도를 넘으면 계산하지 않는다. */
export const LAST_VERIFIED_CG_YEAR = 2027;

/** 고가주택 기준 — 법 제89조 제1항 제3호, 영 제156조 */
export const HIGH_PRICE_HOUSE_THRESHOLD = 1_200_000_000;

/** 양도소득 기본공제 — 법 제103조 제1항 */
export const BASIC_DEDUCTION = 2_500_000;

/** 장기거주주택 기본공제 — 법 제103조 제1항 단서 (2027년 이후 양도분) */
export const LONG_RESIDENCE_DEDUCTION = 25_000_000;
/** 장기거주주택의 양도가액 상한 (이하) */
export const LONG_RESIDENCE_PRICE_LIMIT = 3_000_000_000;
/** 장기거주주택의 보유기간 중 거주기간 (개월, 이상) */
export const LONG_RESIDENCE_MONTHS = 120;

/** 다주택 중과 한시 배제의 마지막 양도일 — 영 제167조의3 제1항 제12호의2 가목 */
export const HEAVY_TAX_GRACE_LAST_DATE = "2026-05-09";

/** 신고 시점에 따라 완화세율이 적용되는 2026년 양도분의 기간 — 법률 제22151호 부칙 제14조 제2항 */
export const RELIEF_2026_FIRST_DATE = "2026-05-10";
export const RELIEF_2026_LAST_DATE = "2026-12-31";

/* ------------------------------------------------------------------ */
/* 자산 구분                                                            */
/* ------------------------------------------------------------------ */

export type CgAssetType =
  /** 주택 (이에 딸린 토지 포함) */
  | "house"
  /** 그 밖의 토지·건물 */
  | "land"
  /** 조합원입주권 */
  | "residencyRight"
  /** 분양권 */
  | "salesRight";

export const CG_ASSET_LABELS: Record<CgAssetType, string> = {
  house: "주택 (이에 딸린 토지 포함)",
  land: "그 밖의 토지·건물",
  residencyRight: "조합원입주권",
  salesRight: "분양권",
};

/** 1세대가 보유한 주택 수. 3 은 "3주택 이상"을 뜻한다. */
export type HouseCount = 1 | 2 | 3;

/* ------------------------------------------------------------------ */
/* 연도별 규칙                                                          */
/* ------------------------------------------------------------------ */

export interface LongTermRow {
  /** 이 행이 적용되는 최소 연수 (이상) */
  years: number;
  /** 공제율 백분율 (정수). 부동소수점 오차를 피하려고 정수로 보관한다. */
  percent: number;
  /** 공제율 (0~1) */
  rate: number;
}

export interface CgRules {
  /** 법 제95조 제2항 표 1 — 일반 장기보유특별공제 */
  table1: LongTermRow[];
  /** 법 제95조 제2항 표 2 — 1세대 1주택 보유기간별 */
  table2Holding: LongTermRow[];
  /** 법 제95조 제2항 표 2 — 1세대 1주택 거주기간별 */
  table2Residence: LongTermRow[];
  /** 법 제104조 제7항 — 조정대상지역 다주택 중과 가산세율 (주택 수 → %p) */
  heavySurcharge: Record<2 | 3, number>;
  /** 법 제103조 제1항 단서 — 장기거주주택 기본공제. 규정이 없는 연도는 null */
  longResidenceDeduction: number | null;
  /** 법 제104조 제1항 제3호 — 보유 1년 미만 세율 */
  shortTermUnder1Year: Record<CgAssetType, number>;
  /** 법 제104조 제1항 제2호 — 보유 1년 이상 2년 미만 세율 */
  shortTermUnder2Years: Record<CgAssetType, number>;
  /** 법 제104조 제1항 제1호 — 보유 2년 이상. null 이면 기본세율 */
  longTermFlatRate: Record<CgAssetType, number | null>;
  basicDeduction: number;
  highPriceThreshold: number;
}

/** 백분율 정수를 표 행으로 만든다. 부동소수점 오차를 피하려고 정수에서 파생한다. */
function rows(entries: [number, number][]): LongTermRow[] {
  return entries.map(([years, percent]) => ({ years, percent, rate: percent / 100 }));
}

const RULES_2021_ONWARD: CgRules = {
  // 법 제95조 제2항 표 1 — 3년 6% 부터 15년 이상 30% 까지 매년 2%p
  table1: rows([
    [3, 6], [4, 8], [5, 10], [6, 12], [7, 14], [8, 16], [9, 18],
    [10, 20], [11, 22], [12, 24], [13, 26], [14, 28], [15, 30],
  ]),
  // 표 2 보유기간별 — 3년 12% 부터 10년 이상 40% 까지 매년 4%p
  table2Holding: rows([
    [3, 12], [4, 16], [5, 20], [6, 24], [7, 28], [8, 32], [9, 36], [10, 40],
  ]),
  // 표 2 거주기간별 — 2년 이상 3년 미만 8% (보유 3년 이상에 한정), 3년부터 12%~40%
  table2Residence: rows([
    [2, 8], [3, 12], [4, 16], [5, 20], [6, 24], [7, 28], [8, 32], [9, 36], [10, 40],
  ]),
  heavySurcharge: { 2: 20, 3: 30 },
  longResidenceDeduction: null,
  shortTermUnder1Year: { house: 0.7, residencyRight: 0.7, salesRight: 0.7, land: 0.5 },
  shortTermUnder2Years: { house: 0.6, residencyRight: 0.6, salesRight: 0.6, land: 0.4 },
  longTermFlatRate: { house: null, residencyRight: null, salesRight: 0.6, land: null },
  basicDeduction: BASIC_DEDUCTION,
  highPriceThreshold: HIGH_PRICE_HOUSE_THRESHOLD,
};

const RULES_2027: CgRules = {
  ...RULES_2021_ONWARD,
  longResidenceDeduction: LONG_RESIDENCE_DEDUCTION,
};

/** 완화된 중과 가산세율 (%p) — 법 제104조 제8항 제1호, 부칙 제14조 제2항. 2028년 세율은 다르므로 여기 넣지 않는다. */
const RELIEF_SURCHARGE_2027: Record<2 | 3, number> = { 2: 5, 3: 10 };

/** 개인지방소득세 중과 가산세율 — 「지방세법」 제103조의3 제10항 (천분율 20 / 30) */
const LOCAL_HEAVY_SURCHARGE_PERMILLE: Record<2 | 3, number> = { 2: 20, 3: 30 };

const CG_RULES_BY_YEAR: { from: number; to: number; rules: CgRules; basis: string }[] = [
  {
    from: 2023,
    to: 2026,
    rules: RULES_2021_ONWARD,
    basis:
      "법 제55조 제1항 기본세율(2023년 이후 과세표준 구간), 법 제95조 제2항 표 1·표 2(2021년 이후 양도분), " +
      "법 제104조 제1항·제7항, 법률 제22151호 부칙 제14조 제2항 (2026-12-24 국가법령정보센터 원문 확인)",
  },
  {
    from: 2027,
    to: 2027,
    rules: RULES_2027,
    basis:
      "「소득세법」 법률 제22151호(2026-12-22 공포, 2027-01-01 시행) 제55조·제95조·제103조·제104조와 부칙 제11조·제13조·제14조 " +
      "(2026-12-24 국가법령정보센터 원문 확인)",
  },
];

export function cgRulesFor(year: number): { rules: CgRules; basis: string } | null {
  const row = CG_RULES_BY_YEAR.find((r) => year >= r.from && year <= r.to);
  return row ? { rules: row.rules, basis: row.basis } : null;
}

/* ------------------------------------------------------------------ */
/* 날짜·기간                                                            */
/* ------------------------------------------------------------------ */

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseCgDate(value: string): { y: number; m: number; d: number; ms: number } | null {
  const match = DATE_RE.exec(value.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return { y, m, d, ms: dt.getTime() };
}

const DAY_MS = 86_400_000;

/**
 * 보유기간 n년 요건을 충족하는 첫 양도일.
 *
 * 「국세기본법」 제4조는 기간 계산을 「민법」에 따르도록 하되 세법에 특별한 규정이 있으면 그에 따른다.
 * 「소득세법」 제95조 제4항·제104조 제2항은 보유기간을 "취득일부터 양도일까지"로 정하므로 초일을 산입하고,
 * 「민법」 제160조에 따라 기간은 최후의 해에서 기산일에 해당하는 날의 전날에 만료한다.
 * 따라서 취득일 2024-01-01 자산의 2년 보유 요건은 2025-12-31 양도부터 충족된다.
 *
 * 2월 29일 취득처럼 마지막 해에 기산일과 같은 날이 없으면 그 달의 말일에 만료한다(같은 조 제3항).
 * 말일 자체가 만료일이므로 하루를 더 빼지 않는다. 예) 2024-02-29 취득 → 2년은 2026-02-28 양도부터 충족된다.
 */
export function yearThresholdDate(acquired: { y: number; m: number; d: number }, years: number): number {
  const targetYear = acquired.y + years;
  const lastDayOfMonth = new Date(Date.UTC(targetYear, acquired.m, 0)).getUTCDate();
  if (acquired.d > lastDayOfMonth) return Date.UTC(targetYear, acquired.m - 1, lastDayOfMonth);
  return Date.UTC(targetYear, acquired.m - 1, acquired.d) - DAY_MS;
}

/** 취득일부터 양도일까지 만 몇 년인지 (초일 산입, 민법 제160조 기준) */
export function completedYears(acquired: { y: number; m: number; d: number }, transferMs: number): number {
  let years = 0;
  // 실무상 필요한 범위(최대 60년)까지만 센다.
  while (years < 60 && transferMs >= yearThresholdDate(acquired, years + 1)) years += 1;
  return years;
}

/**
 * 취득일부터 양도일까지 채운 개월 수. 보유기간 중 거주기간으로 입력할 수 있는 가장 큰 값이다.
 *
 * 보유기간은 취득일부터 양도일까지이므로 초일을 산입하고(「소득세법」 제95조 제4항), n개월은 마지막 달에서
 * 취득일과 같은 날의 전날에 찬다(「민법」 제160조 제2항). 마지막 달에 그 날이 없으면 말일에 찬다(같은 조 제3항).
 * 예) 1월 31일 취득 → 1개월은 2월 말일, 2개월은 3월 30일에 찬다.
 */
export function completedMonths(acquired: { y: number; m: number; d: number }, transferMs: number): number {
  // 양도일 다음 날이 취득일과 같은 날에 이르면 한 달이 찬다. 같은 날이 없는 달은 다음 달 1일이 되면서 찬다.
  const next = new Date(transferMs + DAY_MS);
  const months = (next.getUTCFullYear() - acquired.y) * 12 + next.getUTCMonth() + 1 - acquired.m;
  return Math.max(0, next.getUTCDate() >= acquired.d ? months : months - 1);
}

/** 두 날짜로 입력할 수 있는 거주기간의 최대 개월 수. 날짜가 없거나 순서가 맞지 않으면 null */
export function maxResidenceMonths(acquisitionDate: string, transferDate: string): number | null {
  const acq = parseCgDate(acquisitionDate);
  const trn = parseCgDate(transferDate);
  return acq && trn && trn.ms >= acq.ms ? completedMonths(acq, trn.ms) : null;
}

/** 거주기간(개월)이 잘못된 이유. 문제가 없으면 null. 화면과 계산 함수가 함께 쓴다. 값을 줄이거나 반올림하지 않는다. */
export function residenceMonthsProblem(months: unknown, acquisitionDate: string, transferDate: string): string | null {
  if (typeof months !== "number" || !Number.isSafeInteger(months) || months < 0) {
    return "거주기간(개월)은 0 이상의 정수여야 합니다.";
  }
  const max = maxResidenceMonths(acquisitionDate, transferDate);
  if (max === null || months <= max) return null;
  return `거주기간이 보유기간보다 깁니다. 이 취득일과 양도일에는 최대 ${max.toLocaleString("ko-KR")}개월까지 입력할 수 있습니다. 취득하기 전에 산 기간과 한 달을 채우지 못한 날은 빼 주세요.`;
}

/** 취득일부터 양도일까지의 일수 (초일 산입) */
export function holdingDays(acquiredMs: number, transferMs: number): number {
  if (transferMs < acquiredMs) return 0;
  return Math.round((transferMs - acquiredMs) / DAY_MS) + 1;
}

function isoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** 표에서 해당 연수의 공제율 백분율(정수)을 찾는다. 표에 미치지 못하면 0. */
export function lookupPercent(table: LongTermRow[], years: number): number {
  let percent = 0;
  for (const row of table) {
    if (years >= row.years) percent = row.percent;
  }
  return percent;
}

/** 표에서 해당 연수의 공제율(0~1)을 찾는다. 표에 미치지 못하면 0. */
export function lookupRate(table: LongTermRow[], years: number): number {
  return lookupPercent(table, years) / 100;
}

/* ------------------------------------------------------------------ */
/* 입출력 타입                                                          */
/* ------------------------------------------------------------------ */

export interface CapitalGainsInput {
  assetType: CgAssetType;
  /** 양도가액 (실지거래가액) */
  transferPrice: number;
  /** 취득가액 (실지거래가액) */
  acquisitionPrice: number;
  /** 필요경비 */
  expenses?: number;
  /** 취득일 YYYY-MM-DD — 「소득세법」 제98조의 취득시기(원칙: 대금청산일) */
  acquisitionDate: string;
  /** 양도일 YYYY-MM-DD */
  transferDate: string;

  /** 주택: 양도일 현재 1세대 1주택인지 */
  oneHouseOneHousehold?: boolean;
  /** 주택: 취득 당시 조정대상지역이었는지 (영 제154조 제1항의 거주요건) */
  adjustedAreaAtAcquisition?: boolean;
  /** 주택: 보유기간 중 거주기간 (채운 개월 수). 1세대 1주택일 때만 쓰고, 그때는 보유 개월 수를 넘을 수 없다. */
  residenceMonths?: number | null;

  /** 주택: 1세대가 보유한 주택 수 (조합원입주권·분양권 포함). 3 은 3주택 이상 */
  housesOwned?: HouseCount;
  /** 주택: 양도 당시 조정대상지역인지 (법 제104조 제7항) */
  adjustedAreaAtTransfer?: boolean;
  /** 중과 배제 대상(장기임대주택·상속주택·지방 저가주택·경과조치 등)에 해당하는지 */
  heavyTaxExcluded?: boolean;

  /** 같은 과세기간에 이미 사용한 양도소득 기본공제액 */
  basicDeductionUsed?: number;

  /** 중과 완화 대상 주택인지 (법 제104조 제8항의 대통령령으로 정하는 주택) */
  reliefTarget?: ReliefTarget;
  /** 2026-05-10 ~ 2026-12-31 양도분의 신고 시점 (부칙 제14조 제2항) */
  filingTiming?: FilingTiming;
  /** 장기거주주택: 대통령령으로 정하는 특수관계인에게 양도하는지 (법 제103조 제1항 단서) */
  relatedPartySale?: RelatedPartySale;
  /** 장기거주주택: 소유·양도 형태 (법 제103조 제4항) */
  ownership?: CgOwnership;
}

export type ReliefTarget = "unknown" | "yes" | "no";
export type FilingTiming =
  | "unknown"
  /** 2026년에 예정신고를 마치고 2027년에 확정신고하지 않음 */
  | "in2026"
  /** 2027-01-01 이후 예정신고 또는 확정신고로 처음 신고 */
  | "from2027"
  /** 2026년 예정신고 뒤 2027년 확정신고, 기한 후 신고, 수정신고, 경정청구 */
  | "other";
export type RelatedPartySale = "unknown" | "no" | "yes";
export type CgOwnership =
  | "unknown"
  /** 단독 소유이고 한 번에 전부 양도 */
  | "sole"
  /** 부부 공동 소유 */
  | "couple"
  /** 그 밖의 공동 소유 또는 분할 양도 */
  | "shared";

export interface CgStep {
  label: string;
  expression: string;
  value: string;
}

export interface LongTermDeductionInfo {
  /** 적용한 표 */
  table: "표1" | "표2" | "없음";
  holdingYears: number;
  holdingRate: number;
  residenceYears: number;
  residenceRate: number;
  totalRate: number;
  amount: number;
  /** 배제 사유 (배제된 경우) */
  excludedReason: string | null;
}

export interface CgRateInfo {
  /** 적용한 세율 방식 */
  kind: "basic" | "flat" | "heavy" | "heavyVsShort";
  label: string;
  /** 단일세율일 때의 세율 (기본세율이면 null) */
  flatRate: number | null;
  /** 중과 가산세율 (0~1, 없으면 0) */
  surcharge: number;
  /** 경합 비교에 쓰인 세액들 */
  compared: { label: string; tax: number }[];
}

/** 확정되지 않은 조건에 따라 갈리는 세액 한 줄 */
export interface CgScenario {
  key: "relief" | "standard" | "longResidence" | "basicOnly";
  /** 이 세액이 적용되는 조건 */
  condition: string;
  basicDeduction: number;
  taxBase: number;
  /** 중과 가산세율 (%p) */
  surcharge: number;
  /** 양도소득세(국세) 산출세액 */
  incomeTax: number;
  /** 지방소득세. 지방세법 개정이 확정되지 않았으면 null */
  localTax: number | null;
  /** 합계. 지방소득세가 확정되지 않았으면 null */
  totalTax: number | null;
  /** 지방소득세가 확정되지 않았을 때, 현행 지방세법을 그대로 적용한 참고액 */
  localTaxUnderCurrentLaw: number | null;
}

/**
 * confirmed   — 시행 중인 법령만으로 세액이 정해진다.
 * conditional — 사용자가 고른 조건이 맞으면 이 세액이다. 요건을 정할 시행령이 아직 공포되지 않았다.
 * open        — 조건이 정해지지 않아 세액을 하나로 정할 수 없다. scenarios 만 보여 준다.
 */
export type CgSettlement = "confirmed" | "conditional" | "open";

export interface CapitalGainsSuccess {
  ok: true;
  settlement: CgSettlement;
  /** settlement 가 confirmed 가 아닐 때 조건별 세액. 첫 줄이 개정규정을 적용한 세액이다. */
  scenarios: CgScenario[];
  /** 세액이 하나로 정해지지 않은 이유 또는 전제한 조건 */
  settlementReasons: string[];
  status: "confirmed" | "verificationRequired";
  verificationNotes: string[];
  year: number;
  rulesBasis: string;

  holdingYears: number;
  holdingDays: number;
  /** 다음 보유기간 기준(2년/3년 등)을 충족하는 날 */
  thresholds: { years: number; date: string; met: boolean }[];
  residenceYears: number;

  /** 양도차익 = 양도가액 − 취득가액 − 필요경비 */
  grossGain: number;
  /** 1세대 1주택 비과세 판정 */
  exemption: {
    eligible: boolean;
    /** 전액 비과세인지 */
    fullyExempt: boolean;
    /** 고가주택으로 과세되는 비율 (0~1) */
    taxableRatio: number;
    reasons: string[];
  } | null;
  /** 과세 대상 양도차익 */
  taxableGain: number;
  longTerm: LongTermDeductionInfo;
  /** 양도소득금액 = 과세 양도차익 − 장기보유특별공제 */
  gainAmount: number;
  basicDeduction: number;
  taxBase: number;
  rate: CgRateInfo;
  /** 양도소득 산출세액. settlement 가 open 이면 개정규정을 적용하지 않은 세액이다. */
  incomeTax: number;
  /** 지방소득세 (양도소득분). 확정되지 않았으면 null */
  localTax: number | null;
  totalTax: number | null;
  /** 세후 실수령 예상액 = 양도가액 − 취득가액 − 필요경비 − 총세액 */
  netProceeds: number | null;
  steps: CgStep[];
  notes: string[];
  unsupported: string[];
}

export interface CapitalGainsFailure {
  ok: false;
  errors: string[];
}

export type CapitalGainsResult = CapitalGainsSuccess | CapitalGainsFailure;

/* ------------------------------------------------------------------ */
/* 추가로 물어야 하는 조건                                              */
/* ------------------------------------------------------------------ */

type CgSituation = Pick<
  CapitalGainsInput,
  | "assetType"
  | "acquisitionDate"
  | "transferDate"
  | "transferPrice"
  | "oneHouseOneHousehold"
  | "adjustedAreaAtAcquisition"
  | "residenceMonths"
  | "housesOwned"
  | "adjustedAreaAtTransfer"
  | "heavyTaxExcluded"
  | "filingTiming"
>;

export interface CgQuestions {
  /** 조정대상지역 다주택 중과 대상인지 (법 제104조 제7항) */
  heavy: boolean;
  /** 신고 시점을 물어야 하는지 (부칙 제14조 제2항) */
  filingTiming: boolean;
  /** 중과 완화 대상 주택인지 물어야 하는지 (법 제104조 제8항) */
  reliefTarget: boolean;
  /** 장기거주주택 기본공제 조건을 물어야 하는지 (법 제103조 제1항 단서) */
  longResidence: boolean;
}

/** 1세대 1주택 비과세의 보유·거주 요건을 갖췄는지 (영 제154조 제1항) */
function meetsOneHouseTerms(input: CgSituation, years: number): boolean {
  if (input.assetType !== "house" || input.oneHouseOneHousehold !== true || years < 2) return false;
  return input.adjustedAreaAtAcquisition !== true || (input.residenceMonths ?? 0) >= 24;
}

/**
 * 입력한 조건에서 세액을 정하려면 더 물어야 하는 항목.
 * 화면은 여기서 true 인 항목만 보여 주고, 계산도 true 인 항목의 답만 쓴다. 숨은 답이 결과를 바꾸지 않는다.
 */
export function capitalGainsQuestions(input: CgSituation): CgQuestions {
  const none: CgQuestions = { heavy: false, filingTiming: false, reliefTarget: false, longResidence: false };
  const acq = parseCgDate(input.acquisitionDate ?? "");
  const trn = parseCgDate(input.transferDate ?? "");
  if (!acq || !trn || trn.ms < acq.ms || input.assetType !== "house") return none;
  const rules = cgRulesFor(trn.y)?.rules;
  if (!rules) return none;

  const years = completedYears(acq, trn.ms);
  const oneHouse = meetsOneHouseTerms(input, years);
  const date = isoDate(trn.ms);
  const heavy =
    (input.housesOwned ?? 1) >= 2 &&
    input.adjustedAreaAtTransfer === true &&
    input.heavyTaxExcluded !== true &&
    // 1세대 1주택으로 보아 비과세 요건을 모두 갖춘 주택은 중과 대상이 아니다 (영 제167조의3 제1항 제13호, 제167조의10 제1항 제15호)
    !oneHouse &&
    // 2026-05-09 까지 양도한 보유 2년 이상 주택은 중과 대상이 아니다 (영 제167조의3 제1항 제12호의2 가목, 제167조의10 제1항 제12호의2 가목)
    !(date <= HEAVY_TAX_GRACE_LAST_DATE && years >= 2);
  const filingTiming = heavy && date >= RELIEF_2026_FIRST_DATE && date <= RELIEF_2026_LAST_DATE;
  return {
    heavy,
    filingTiming,
    reliefTarget: heavy && (trn.y === 2027 || (filingTiming && input.filingTiming !== "in2026")),
    longResidence:
      rules.longResidenceDeduction !== null &&
      oneHouse &&
      years >= 10 &&
      (input.residenceMonths ?? 0) >= LONG_RESIDENCE_MONTHS &&
      input.transferPrice > rules.highPriceThreshold &&
      input.transferPrice <= LONG_RESIDENCE_PRICE_LIMIT,
  };
}

/**
 * 예정신고 기한 — 양도일이 속하는 달의 말일부터 2개월 (법 제105조 제1항 제1호).
 * 그 날이 휴일이면 다음 평일로 넘어간다 (「국세기본법」 제5조 제1항).
 */
export function preliminaryFilingDeadline(transfer: { y: number; m: number }): TaxDeadline {
  return extendTaxDeadline(Date.UTC(transfer.y, transfer.m + 2, 0));
}

export function preliminaryFilingDue(transfer: { y: number; m: number }): string {
  return preliminaryFilingDeadline(transfer).date;
}

/** 예정신고 기한 안내 문장. 공휴일을 확인하지 못한 해의 날짜는 확정해서 말하지 않는다. */
export function preliminaryFilingText(transfer: { y: number; m: number }): string {
  const { base, date, confirmed } = preliminaryFilingDeadline(transfer);
  if (!confirmed) {
    return `이 양도일의 예정신고 기한은 원칙적으로 ${base}입니다. ${date.slice(0, 4)}년 공휴일을 아직 확인하지 못해 날짜가 늦춰질 수 있습니다.`;
  }
  return `이 양도일의 예정신고 기한은 ${date}입니다.${base === date ? "" : ` 휴일 때문에 ${base}에서 늦춰진 날짜입니다.`}`;
}

/** 2026년 양도분을 2027년에 신고할 때의 신고 유형 안내 (부칙 제14조 제2항이 정한 유형과 그 밖의 유형) */
export function filingTypeText(transfer: { y: number; m: number }): string {
  const due = preliminaryFilingDue(transfer);
  return (
    (due < "2027-01-01"
      ? "2027년에 기한 안에 처음 하는 신고는 5월 1일부터 31일까지 하는 확정신고입니다. "
      : `2027년에 하더라도 ${due}까지 하면 예정신고이고, 5월 1일부터 31일까지 하면 확정신고입니다. `) +
    "기한이 지난 뒤 하는 기한 후 신고, 이미 한 신고를 고치는 수정신고·경정청구는 이와 다릅니다."
  );
}

/* ------------------------------------------------------------------ */
/* 계산                                                                 */
/* ------------------------------------------------------------------ */

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const pct = (r: number) => {
  const v = Math.round(r * 10_000) / 100;
  return `${Number.isInteger(v) ? v : v.toFixed(2)}%`;
};

/**
 * 과세표준 × 단일세율(70%·60%·50%·40%)의 원 미만 내림.
 * 0.7 같은 세율은 이진수로 정확히 표현되지 않아 과세표준이 10원 단위면 산출세액이 1원 적게 나온다.
 * 세율을 천분율 정수로 바꿔 정수로 계산한다.
 */
function floorByFlatRate(taxBase: number, rate: number): number {
  const permille = Math.round(rate * 1000);
  if (!Number.isSafeInteger(taxBase) || Math.abs(rate * 1000 - permille) > 1e-9) return Math.floor(taxBase * rate);
  return Number((BigInt(taxBase) * BigInt(permille)) / BigInt(1000));
}

export function calculateCapitalGains(input: CapitalGainsInput): CapitalGainsResult {
  const errors: string[] = [];
  const notes: string[] = [];
  const unsupported: string[] = [];
  const verificationNotes: string[] = [];

  /* 입력 검증 */
  const acq = parseCgDate(input.acquisitionDate ?? "");
  const trn = parseCgDate(input.transferDate ?? "");
  if (!acq) errors.push("취득일을 YYYY-MM-DD 형식으로 입력해 주세요.");
  if (!trn) errors.push("양도일을 YYYY-MM-DD 형식으로 입력해 주세요.");
  if (acq && trn && trn.ms < acq.ms) errors.push("양도일은 취득일보다 빠를 수 없습니다.");

  for (const [label, value] of [
    ["양도가액", input.transferPrice],
    ["취득가액", input.acquisitionPrice],
    ["필요경비", input.expenses ?? 0],
    ["이미 사용한 기본공제", input.basicDeductionUsed ?? 0],
  ] as [string, number][]) {
    if (typeof value !== "number" || !Number.isFinite(value)) errors.push(`${withParticle(label, "은/는")} 숫자여야 합니다.`);
    else if (value < 0) errors.push(`${withParticle(label, "은/는")} 0 이상이어야 합니다.`);
    else if (!Number.isSafeInteger(value)) errors.push(`${withParticle(label, "은/는")} 정수여야 합니다.`);
  }
  if (input.transferPrice <= 0) errors.push("양도가액을 입력해 주세요.");

  // 거주기간은 1세대 1주택 판정에만 쓴다. 그 밖의 조건에서는 남아 있는 값을 보지 않는다.
  const usesResidence = input.assetType === "house" && input.oneHouseOneHousehold === true;
  const residenceMonths = usesResidence ? (input.residenceMonths ?? 0) : 0;
  const residenceProblem = residenceMonthsProblem(residenceMonths, input.acquisitionDate ?? "", input.transferDate ?? "");
  if (residenceProblem) errors.push(residenceProblem);

  if (errors.length > 0 || !acq || !trn) return { ok: false, errors };

  const year = trn.y;
  const ruleInfo = cgRulesFor(year);
  if (!ruleInfo) {
    return {
      ok: false,
      errors: [
        year > LAST_VERIFIED_CG_YEAR
          ? `${year}년 양도분은 아직 계산하지 않습니다. 2028년 1월 1일 이후 양도분부터 장기보유특별공제가 장기거주·장기보유 소득공제로 바뀌고 다주택 중과세율도 달라집니다. 이 계산기는 ${LAST_VERIFIED_CG_YEAR}년 12월 31일 양도분까지 지원합니다.`
          : `${year}년 양도분의 세율·공제표는 이 계산기에 등록되어 있지 않습니다.`,
      ],
    };
  }
  const rules = ruleInfo.rules;
  const questions = capitalGainsQuestions(input);

  const isHouse = input.assetType === "house";
  const expenses = input.expenses ?? 0;

  /* 보유기간 — 법 제95조 제4항·제104조 제2항 */
  const years = completedYears(acq, trn.ms);
  const days = holdingDays(acq.ms, trn.ms);
  const thresholdYears = [1, 2, 3, 10, 15];
  const thresholds = thresholdYears.map((n) => {
    const ms = yearThresholdDate(acq, n);
    return { years: n, date: isoDate(ms), met: trn.ms >= ms };
  });
  // 경계 하루 차이는 취득·양도시기 판정(법 제98조)에 따라 결과가 뒤집힌다.
  const nearBoundary = thresholds.some((t) => {
    const ms = Date.parse(`${t.date}T00:00:00Z`);
    return Math.abs(trn.ms - ms) <= DAY_MS;
  });
  if (nearBoundary) {
    verificationNotes.push(
      "양도일이 보유기간 요건의 경계(하루 차이)에 있습니다. 취득·양도시기는 「소득세법」 제98조에 따라 원칙적으로 대금청산일로 판단하므로, 등기일·잔금일에 따라 결과가 달라질 수 있습니다. 국세청 홈택스 모의계산으로 대조하세요.",
    );
  }
  const residenceYears = Math.floor(residenceMonths / 12);

  /* ① 양도차익 */
  const grossGain = input.transferPrice - input.acquisitionPrice - expenses;
  if (grossGain <= 0) {
    notes.push("양도차익이 0 이하입니다. 양도소득세는 발생하지 않으며, 같은 과세기간의 다른 양도소득과 통산할 수 있습니다.");
  }
  const positiveGain = Math.max(0, grossGain);

  /* ② 1세대 1주택 비과세 — 법 제89조 제1항 제3호, 영 제154조 제1항 */
  let exemption: CapitalGainsSuccess["exemption"] = null;
  let taxableRatio = 1;
  // 고가주택 과세비율을 분자·분모 정수로도 보관해 내림을 정확히 계산한다.
  let taxableRatioParts: [number, number] | null = null;

  if (isHouse && input.oneHouseOneHousehold) {
    const reasons: string[] = [];
    const holdOk = years >= 2;
    const needResidence = input.adjustedAreaAtAcquisition === true;
    const residenceOk = !needResidence || residenceMonths >= 24;

    if (!holdOk) reasons.push("보유기간이 2년 미만이어서 1세대 1주택 비과세 요건을 갖추지 못했습니다.");
    if (needResidence && !residenceOk) {
      reasons.push("취득 당시 조정대상지역 주택은 보유 2년에 더해 거주 2년 이상이 필요합니다.");
    }

    const eligible = holdOk && residenceOk;
    const isHighPrice = input.transferPrice > rules.highPriceThreshold;

    if (eligible && !isHighPrice) {
      taxableRatio = 0;
      reasons.push(`양도가액이 ${won(rules.highPriceThreshold)} 이하이므로 전액 비과세입니다.`);
    } else if (eligible && isHighPrice) {
      taxableRatio = (input.transferPrice - rules.highPriceThreshold) / input.transferPrice;
      taxableRatioParts = [input.transferPrice - rules.highPriceThreshold, input.transferPrice];
      reasons.push(
        `양도가액이 ${withParticle(won(rules.highPriceThreshold), "을/를")} 초과하는 고가주택이므로 초과분만 과세합니다. (영 제160조)`,
      );
    }

    exemption = {
      eligible,
      fullyExempt: eligible && !isHighPrice,
      taxableRatio,
      reasons,
    };
  }

  // 양도차익 × (양도가액 − 12억) ÷ 양도가액. 이진 부동소수로 곱하면 정확히 정수인 과세 양도차익에서 1원이 빠진다.
  const taxableGain =
    taxableRatioParts && [positiveGain, ...taxableRatioParts].every(Number.isSafeInteger) && taxableRatioParts[1] > 0
      ? Number((BigInt(positiveGain) * BigInt(taxableRatioParts[0])) / BigInt(taxableRatioParts[1]))
      : Math.floor(positiveGain * taxableRatio);

  /* ③ 중과 판정 — 법 제104조 제7항·제8항, 법률 제22151호 부칙 제14조 */
  const housesOwned: HouseCount = input.housesOwned ?? 1;
  const heavyEligible = questions.heavy;
  const heavyKey: 2 | 3 = housesOwned === 3 ? 3 : 2;
  const settlementReasons: string[] = [];

  if (isHouse && housesOwned >= 2 && input.adjustedAreaAtTransfer === true && exemption?.fullyExempt !== true) {
    const graceMs = Date.parse(`${HEAVY_TAX_GRACE_LAST_DATE}T00:00:00Z`);
    if (trn.ms <= graceMs) {
      notes.push(
        years >= 2
          ? `양도일이 ${HEAVY_TAX_GRACE_LAST_DATE} 이전이고 보유기간이 2년 이상이어서 다주택 중과를 적용하지 않았습니다. (「소득세법 시행령」 제167조의3 제1항 제12호의2 가목, 제167조의10 제1항 제12호의2 가목)`
          : `${HEAVY_TAX_GRACE_LAST_DATE}까지의 다주택 중과 한시 배제는 보유기간 2년 이상 주택에만 적용됩니다. 이 주택은 보유 2년 미만이어서 배제하지 않았습니다. (영 제167조의3 제1항 제12호의2)`,
      );
    } else if (exemption?.eligible) {
      notes.push(
        "1세대 1주택으로 보아 비과세 요건을 모두 갖춘 주택은 다주택 중과 대상에서 제외됩니다. 일시적 2주택 등 특례에 해당하는지는 이 계산기가 판정하지 않습니다. (영 제167조의3 제1항 제13호, 제167조의10 제1항 제15호)",
      );
    } else {
      notes.push(
        `다주택 중과 한시 배제는 ${HEAVY_TAX_GRACE_LAST_DATE} 양도분까지였습니다. 다만 ${HEAVY_TAX_GRACE_LAST_DATE}까지 토지거래허가를 신청했거나 매매계약을 체결하고 계약금을 받은 주택에는 경과조치가 있고, 장기임대주택·상속주택·지방 저가주택(기준시가 3억원 이하) 등도 중과에서 제외됩니다. 해당하면 ‘중과 배제 대상’을 선택해 주세요.`,
      );
    }
  }

  /** 완화 규정: none 적용 안 함 · applied 선택한 조건대로 적용 · open 적용 여부가 정해지지 않음 */
  let relief: "none" | "applied" | "open" = "none";
  if (questions.reliefTarget && (input.reliefTarget ?? "unknown") !== "no") {
    const target = input.reliefTarget ?? "unknown";
    const filing = questions.filingTiming ? (input.filingTiming ?? "unknown") : "from2027";
    relief = target === "yes" && filing === "from2027" && years >= 2 ? "applied" : "open";
    if (filing === "unknown") {
      settlementReasons.push(
        `${RELIEF_2026_FIRST_DATE}부터 ${RELIEF_2026_LAST_DATE}까지 양도한 주택은 신고 시점에 따라 세율이 달라집니다. 신고 시점을 선택해 주세요. (법률 제22151호 부칙 제14조 제2항)`,
      );
    } else if (filing === "other") {
      settlementReasons.push(
        "부칙 제14조 제2항은 2027년 1월 1일 이후의 예정신고와 확정신고를 정하고 있습니다. 2026년에 예정신고를 마친 뒤 다시 확정신고하는 경우와 기한 후 신고·수정신고·경정청구에도 적용되는지는 국세청 안내를 확인하지 못했습니다. 관할 세무서나 국세상담센터(126)에 확인해 주세요.",
      );
    }
    if (years < 2) {
      settlementReasons.push(
        "보유기간이 2년 미만입니다. 정부 세제개편안은 완화 대상을 2년 이상 보유한 주택으로 설명했지만, 대상 주택을 정할 시행령이 아직 공포되지 않았습니다. (법 제104조 제8항)",
      );
    } else if (target === "unknown") {
      settlementReasons.push(
        "완화 대상 주택을 정할 시행령이 아직 공포되지 않았습니다. 정부 세제개편안은 2년 이상 보유한 주택으로 설명했습니다. (법 제104조 제8항)",
      );
    } else if (relief === "applied") {
      settlementReasons.push(
        "선택하신 대로 중과 완화 대상 주택으로 보고 계산했습니다. 대상 주택을 정할 시행령이 아직 공포되지 않아, 시행령이 나오면 결과가 달라질 수 있습니다. (법 제104조 제8항)",
      );
    }
  }
  if (questions.filingTiming) {
    notes.push(
      `${preliminaryFilingText(trn)} (법 제105조 제1항 제1호, 「국세기본법」 제5조 제1항. 토지거래허가 전 대금 청산 등은 다를 수 있음) ` +
        `${filingTypeText(trn)} ` +
        "예정신고 기한을 넘기면 가산세가 붙을 수 있으며, 이 계산에는 가산세가 들어 있지 않습니다.",
    );
  }

  /* ④ 장기보유특별공제 — 법 제95조 제2항, 영 제159조의4, 제160조 */
  let longTerm: LongTermDeductionInfo = {
    table: "없음",
    holdingYears: years,
    holdingRate: 0,
    residenceYears,
    residenceRate: 0,
    totalRate: 0,
    amount: 0,
    excludedReason: null,
  };

  if (taxableGain > 0) {
    if (input.assetType === "salesRight") {
      longTerm.excludedReason = "분양권은 장기보유특별공제 대상이 아닙니다. (법 제95조 제2항)";
    } else if (input.assetType === "residencyRight") {
      longTerm.excludedReason =
        "조합원입주권의 장기보유특별공제는 원조합원이 관리처분계획 인가 전 토지·건물분 양도차익에 대해서만 적용됩니다. 이 계산기는 그 안분을 지원하지 않아 공제를 적용하지 않았습니다. (법 제95조 제2항)";
      unsupported.push("조합원입주권의 관리처분계획 인가 전·후 양도차익 안분");
    } else if (heavyEligible) {
      longTerm.excludedReason =
        "조정대상지역 다주택 중과 대상 주택은 장기보유특별공제에서 제외됩니다. (법 제95조 제2항 괄호, 법 제104조 제7항)";
    } else if (years < 3) {
      longTerm.excludedReason = "보유기간이 3년 미만이면 장기보유특별공제가 적용되지 않습니다. (법 제95조 제2항)";
    } else {
      // 표 2 요건: 양도일 현재 1세대 1주택 + 보유기간 중 거주기간 2년 이상 (영 제159조의4)
      const useTable2 = isHouse && input.oneHouseOneHousehold === true && residenceMonths >= 24;
      if (useTable2) {
        // 백분율 정수로 더한 뒤 100으로 나눈다. 0.4 + 0.08 은 0.48000000000000004 이 된다.
        const holdingPercent = lookupPercent(rules.table2Holding, years);
        const residencePercent = lookupPercent(rules.table2Residence, residenceYears);
        const totalPercent = holdingPercent + residencePercent;
        longTerm = {
          table: "표2",
          holdingYears: years,
          holdingRate: holdingPercent / 100,
          residenceYears,
          residenceRate: residencePercent / 100,
          totalRate: totalPercent / 100,
          amount: Math.floor((taxableGain * totalPercent) / 100),
          excludedReason: null,
        };
      } else {
        const holdingPercent = lookupPercent(rules.table1, years);
        longTerm = {
          table: "표1",
          holdingYears: years,
          holdingRate: holdingPercent / 100,
          residenceYears,
          residenceRate: 0,
          totalRate: holdingPercent / 100,
          amount: Math.floor((taxableGain * holdingPercent) / 100),
          excludedReason: null,
        };
        if (isHouse && input.oneHouseOneHousehold === true && residenceMonths < 24) {
          notes.push(
            "1세대 1주택이라도 보유기간 중 거주기간이 2년 미만이면 표 2(최대 80%)가 아니라 표 1(최대 30%)이 적용됩니다. (영 제159조의4)",
          );
        }
      }
    }
  }

  /* ⑤ 양도소득금액 · 기본공제 한도 — 법 제103조 */
  const gainAmount = Math.max(0, taxableGain - longTerm.amount);
  const used = input.basicDeductionUsed ?? 0;

  let longResidence: "none" | "applied" | "open" = "none";
  if (questions.longResidence && gainAmount > 0 && (input.relatedPartySale ?? "unknown") !== "yes") {
    const related = input.relatedPartySale ?? "unknown";
    const ownership = input.ownership ?? "unknown";
    longResidence = related === "no" && ownership === "sole" && housesOwned === 1 ? "applied" : "open";
    if (related === "unknown") {
      settlementReasons.push("특수관계인에게 양도하면 장기거주 1주택 기본공제를 받을 수 없습니다. 해당 여부를 선택해 주세요. (법 제103조 제1항 단서)");
    }
    if (ownership === "unknown") {
      settlementReasons.push("공동 소유나 분할 양도이면 장기거주 1주택 기본공제를 나누는 방법이 다릅니다. 소유 형태를 선택해 주세요. (법 제103조 제4항)");
    } else if (ownership === "couple") {
      settlementReasons.push("부부 공동 소유 주택은 지분에 따른 공제 안분 대상에서 빠져 있지만, 부부가 각각 얼마를 공제하는지 정할 시행령이 아직 공포되지 않았습니다. (법 제103조 제4항·제5항)");
    } else if (ownership === "shared") {
      settlementReasons.push("공동 소유나 분할 양도는 지분·양도 비율에 따라 공제액을 나눕니다. 나누는 방법을 정할 시행령이 아직 공포되지 않아 2,500만원 전액 기준만 보여 드립니다. (법 제103조 제4항)");
    }
    if (housesOwned > 1) {
      settlementReasons.push("일시적 2주택 등 1세대 1주택 특례 주택도 장기거주 1주택 기본공제 대상인지 정할 시행령이 아직 공포되지 않았습니다. (법 제103조 제1항 단서)");
    }
    if (longResidence === "applied") {
      settlementReasons.push("거주기간 10년 이상, 양도가액 30억원 이하인 1세대 1주택으로 보고 기본공제 2,500만원을 적용했습니다. 1세대 1주택의 범위와 특수관계인을 정할 시행령이 아직 공포되지 않아, 시행령이 나오면 결과가 달라질 수 있습니다. (법 제103조 제1항 단서)");
    }
  }

  /* ⑥ 세율 — 법 제104조 제1항·제7항·제8항·제9항 */
  const flatShort =
    years < 1
      ? rules.shortTermUnder1Year[input.assetType]
      : years < 2
        ? rules.shortTermUnder2Years[input.assetType]
        : null;
  const flatLong = rules.longTermFlatRate[input.assetType];
  const compareBasis = year >= 2027 ? "법 제104조 제9항" : "법 제104조 제7항 후단";

  /** 기본공제 한도와 중과 가산세율(%p, 0이면 중과 아님)이 정해졌을 때의 세액 */
  function settle(deductionLimit: number, surchargePercent: number) {
    const basicDeduction = Math.min(Math.max(0, deductionLimit - used), gainAmount);
    const taxBase = gainAmount - basicDeduction;
    const compared: { label: string; tax: number }[] = [];
    let rate: CgRateInfo;
    let incomeTax = 0;
    if (taxBase === 0) {
      rate = { kind: "basic", label: "과세표준 0원", flatRate: null, surcharge: 0, compared: [] };
    } else if (surchargePercent > 0) {
      compared.push({
        label: `기본세율 + ${surchargePercent}%p (중과)`,
        tax: basicIncomeTaxFloor(taxBase, surchargePercent),
      });
      if (flatShort !== null) {
        compared.push({ label: `단기 보유 ${pct(flatShort)}`, tax: floorByFlatRate(taxBase, flatShort) });
      }
      incomeTax = Math.max(...compared.map((c) => c.tax));
      const winner = compared.find((c) => c.tax === incomeTax)!;
      rate = {
        kind: compared.length > 1 ? "heavyVsShort" : "heavy",
        label: compared.length > 1 ? `${winner.label} — ${compareBasis}에 따라 두 산출세액 중 큰 세액` : winner.label,
        flatRate: null,
        surcharge: surchargePercent / 100,
        compared,
      };
    } else if (flatShort !== null) {
      incomeTax = floorByFlatRate(taxBase, flatShort);
      compared.push({ label: `단기 보유 ${pct(flatShort)}`, tax: incomeTax });
      rate = {
        kind: "flat",
        label: `보유기간 ${years < 1 ? "1년 미만" : "1년 이상 2년 미만"} 단일세율 ${pct(flatShort)}`,
        flatRate: flatShort,
        surcharge: 0,
        compared,
      };
    } else if (flatLong !== null) {
      incomeTax = floorByFlatRate(taxBase, flatLong);
      compared.push({ label: `단일세율 ${pct(flatLong)}`, tax: incomeTax });
      rate = {
        kind: "flat",
        label: `${CG_ASSET_LABELS[input.assetType]} 단일세율 ${pct(flatLong)} (법 제104조 제1항 제1호)`,
        flatRate: flatLong,
        surcharge: 0,
        compared,
      };
    } else {
      incomeTax = basicIncomeTaxFloor(taxBase);
      compared.push({ label: "기본세율 6~45%", tax: incomeTax });
      rate = { kind: "basic", label: "기본세율 6~45% (법 제55조 제1항)", flatRate: null, surcharge: 0, compared };
    }

    // 국세만 완화되면 "국세의 10%"가 성립하지 않는다. 지방세법 제103조의3 제10항은 아직 +2%p / +3%p 다.
    const localSettled = surchargePercent === 0 || surchargePercent === rules.heavySurcharge[heavyKey] || taxBase === 0;
    let localTaxUnderCurrentLaw: number | null = null;
    if (!localSettled) {
      const heavyLocal = basicIncomeTaxFloor(taxBase, LOCAL_HEAVY_SURCHARGE_PERMILLE[heavyKey], 10);
      const shortLocal = flatShort === null ? 0 : floorByFlatRate(taxBase, flatShort / 10);
      localTaxUnderCurrentLaw = Math.max(heavyLocal, shortLocal);
    }
    const localTax = localSettled ? localIncomeTax(incomeTax) : null;
    return {
      deductionLimit,
      basicDeduction,
      taxBase,
      surcharge: surchargePercent,
      rate,
      incomeTax,
      localTax,
      totalTax: localTax === null ? null : incomeTax + localTax,
      localTaxUnderCurrentLaw,
    };
  }

  const standardSurcharge = heavyEligible ? rules.heavySurcharge[heavyKey] : 0;
  const standard = settle(rules.basicDeduction, standardSurcharge);
  let settled = standard;
  let settlement: CgSettlement = "confirmed";
  let scenarios: CgScenario[] = [];
  const scenario = (key: CgScenario["key"], condition: string, v: ReturnType<typeof settle>): CgScenario => ({
    key,
    condition,
    basicDeduction: v.basicDeduction,
    taxBase: v.taxBase,
    surcharge: v.surcharge,
    incomeTax: v.incomeTax,
    localTax: v.localTax,
    totalTax: v.totalTax,
    localTaxUnderCurrentLaw: v.localTaxUnderCurrentLaw,
  });

  // 중과 대상과 장기거주주택은 겹치지 않는다. 비과세 요건을 갖춘 1주택은 위에서 중과 대상이 아니라고 판정했다.
  if (relief !== "none") {
    const relieved = settle(rules.basicDeduction, RELIEF_SURCHARGE_2027[heavyKey]);
    // 보유 2년 미만에서 단기 세액이 더 크면 완화 여부와 관계없이 세액이 같다.
    if (relieved.incomeTax !== standard.incomeTax) {
      settlement = relief === "applied" ? "conditional" : "open";
      if (relief === "applied") settled = relieved;
      const filingClause = questions.filingTiming ? "이고 2027년 이후 신고에 부칙 제14조 제2항이 적용되면" : "이면";
      scenarios = [
        scenario("relief", `중과 완화 대상 주택${filingClause} (기본세율 +${relieved.surcharge}%p)`, relieved),
        scenario("standard", `그 밖의 경우 (기본세율 +${standard.surcharge}%p)`, standard),
      ];
    }
  } else if (longResidence !== "none" && rules.longResidenceDeduction !== null) {
    const extended = settle(rules.longResidenceDeduction, standardSurcharge);
    if (extended.incomeTax !== standard.incomeTax) {
      settlement = longResidence === "applied" ? "conditional" : "open";
      if (longResidence === "applied") settled = extended;
      scenarios = [
        scenario(
          "longResidence",
          `장기거주 1주택 기본공제 대상이면 (연 2,500만원${input.ownership === "couple" || input.ownership === "shared" ? ", 나누기 전 전액 기준" : ""})`,
          extended,
        ),
        scenario("basicOnly", "대상이 아니면 (연 250만원)", standard),
      ];
    }
  }
  if (settlement === "confirmed") settlementReasons.length = 0;

  const { deductionLimit, basicDeduction, taxBase, rate: rateInfo, incomeTax, localTax, totalTax, localTaxUnderCurrentLaw } = settled;
  const usedDeduction = Math.min(used, deductionLimit);
  const netProceeds = totalTax === null ? null : grossGain - totalTax;

  /* 계산 과정 */
  const steps: CgStep[] = [];
  steps.push({
    label: "① 양도차익",
    expression: `양도가액 ${won(input.transferPrice)} − 취득가액 ${won(input.acquisitionPrice)}${expenses > 0 ? ` − 필요경비 ${won(expenses)}` : ""}`,
    value: won(grossGain),
  });
  if (exemption) {
    steps.push({
      label: "② 1세대 1주택 비과세",
      expression: exemption.fullyExempt
        ? `양도가액 ${won(input.transferPrice)} ≤ ${won(rules.highPriceThreshold)} — 전액 비과세`
        : exemption.eligible
          ? `과세 비율 = (양도가액 − ${won(rules.highPriceThreshold)}) ÷ 양도가액 = ${(taxableRatio * 100).toFixed(2)}%`
          : "비과세 요건 미충족 — 전액 과세",
      value: won(taxableGain),
    });
  }
  steps.push({
    label: `${exemption ? "③" : "②"} 장기보유특별공제`,
    expression: longTerm.excludedReason
      ? longTerm.excludedReason
      : longTerm.table === "표2"
        ? `${longTerm.table} — 보유 ${longTerm.holdingYears}년 ${pct(longTerm.holdingRate)} + 거주 ${longTerm.residenceYears}년 ${pct(longTerm.residenceRate)} = ${pct(longTerm.totalRate)}`
        : longTerm.table === "표1"
          ? `${longTerm.table} — 보유 ${longTerm.holdingYears}년 ${pct(longTerm.holdingRate)}`
          : "적용 없음",
    value: `−${won(longTerm.amount)}`,
  });
  steps.push({
    label: `${exemption ? "④" : "③"} 양도소득금액`,
    expression: "과세 양도차익 − 장기보유특별공제",
    value: won(gainAmount),
  });
  if (settlement === "open") {
    for (const c of scenarios) {
      steps.push({
        label: c.condition,
        expression:
          `기본공제 ${won(c.basicDeduction)} → 과세표준 ${won(c.taxBase)} → 양도소득세(국세) ${won(c.incomeTax)} · 지방소득세 ` +
          (c.localTax === null ? `미확정(현행 지방세법 그대로면 ${won(c.localTaxUnderCurrentLaw ?? 0)})` : won(c.localTax)),
        value: c.totalTax === null ? `국세 ${won(c.incomeTax)}` : won(c.totalTax),
      });
    }
  } else {
    const basis = deductionLimit === LONG_RESIDENCE_DEDUCTION ? "법 제103조 제1항 단서" : "법 제103조";
    steps.push({
      label: `${exemption ? "⑤" : "④"} 양도소득 기본공제`,
      expression: usedDeduction > 0
        ? `연 ${won(deductionLimit)} 중 이미 사용 ${won(usedDeduction)} 차감 (${basis})`
        : `연 ${won(deductionLimit)} (${basis})`,
      value: `−${won(basicDeduction)}`,
    });
    steps.push({
      label: `${exemption ? "⑥" : "⑤"} 과세표준`,
      expression: "양도소득금액 − 기본공제",
      value: won(taxBase),
    });
    steps.push({
      label: `${exemption ? "⑦" : "⑥"} 산출세액`,
      expression: rateInfo.label,
      value: won(incomeTax),
    });
    steps.push({
      label: `${exemption ? "⑧" : "⑦"} 지방소득세`,
      expression:
        localTax === null
          ? `「지방세법」 제103조의3 제10항의 중과세율(+${LOCAL_HEAVY_SURCHARGE_PERMILLE[heavyKey] / 10}%p)은 아직 완화되지 않았습니다. 현행 규정을 그대로 적용하면 ${won(localTaxUnderCurrentLaw ?? 0)}입니다.`
          : "양도소득 산출세액 × 10% (「지방세법」 제103조의3)",
      value: localTax === null ? "미확정" : won(localTax),
    });
    steps.push({
      label: `${exemption ? "⑨" : "⑧"} 총 부담세액`,
      expression: totalTax === null ? "지방소득세가 확정되지 않아 합계를 표시하지 않습니다." : "양도소득세 + 지방소득세",
      value: totalTax === null ? "미확정" : won(totalTax),
    });
  }

  /* 안내 */
  notes.push(
    `보유기간은 「소득세법」 제95조 제4항에 따라 취득일부터 양도일까지로 계산했습니다. 초일을 산입하므로 ${isoDate(yearThresholdDate(acq, 2))}부터 보유 2년을 충족합니다.`,
  );
  if (isHouse && input.oneHouseOneHousehold && input.adjustedAreaAtAcquisition) {
    notes.push("취득 당시 조정대상지역 주택은 보유 2년에 더해 거주 2년 이상을 갖춰야 비과세됩니다. (영 제154조 제1항)");
  }
  if (input.assetType === "salesRight") {
    notes.push("분양권은 보유기간과 무관하게 60%(1년 미만 70%)의 단일세율이 적용되고 장기보유특별공제가 없습니다.");
  }

  unsupported.push(
    "일시적 2주택·상속주택·동거봉양·혼인 등 1세대 1주택 특례 (영 제155조)",
    "장기임대주택·거주주택 특례와 「조세특례제한법」상 감면",
    "배우자·직계존비속 증여 후 양도 시 취득가액 이월과세 (법 제97조의2)",
    "비사업용 토지 가산세율(기본세율 +10%p)과 미등기양도자산 70% 세율",
    "주식·파생상품·기타자산, 부담부증여, 국외자산 양도",
    "취득가액을 환산가액·기준시가로 계산하는 경우",
  );

  const status: CapitalGainsSuccess["status"] = verificationNotes.length > 0 || settlement !== "confirmed" ? "verificationRequired" : "confirmed";

  return {
    ok: true,
    status,
    verificationNotes,
    year,
    rulesBasis: ruleInfo.basis,
    holdingYears: years,
    holdingDays: days,
    thresholds,
    residenceYears,
    grossGain,
    exemption,
    taxableGain,
    settlement,
    scenarios,
    settlementReasons,
    longTerm,
    gainAmount,
    basicDeduction,
    taxBase,
    rate: rateInfo,
    incomeTax,
    localTax,
    totalTax,
    netProceeds,
    steps,
    notes,
    unsupported,
  };
}
