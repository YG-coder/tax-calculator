// app/property-tax-calculator/calc.ts
// 주택 재산세 계산 엔진 (주택분 전용). 2026년은 calcPropertyTax, 2027년은 calcPropertyTax2027 을 쓴다.
// 검증 완료: 공정시장가액비율 3분기 / 세율특례 9억 경계 / 세부담상한 항목별 처리 / null-vs-0
// 세부담상한은 2024년 전에 재산세가 과세된 주택에 2028년까지만 적용된다(법률 제19230호 부칙 제15조).

import {
  PROPERTY_SPECIAL_RATE_LIMIT,
  propertyFairMarketRatio,
  propertySpecialTax,
  propertyStandardTax,
} from "../../lib/tax/rules/property-tax.ts";

export const TAX_YEAR = 2026; // calcPropertyTax 가 계산하는 과세연도

/** 법령 원문으로 확인해 계산하는 과세연도. 확인하지 않은 해에 앞 해의 기준을 이어 쓰지 않는다. */
export const PROPERTY_TAX_YEARS = [2026, 2027] as const;

export interface PropertyTaxInput {
  publishedPrice: number;        // 공시가격 (원)
  isSingleHome: boolean;         // 1세대 1주택 여부
  ownershipRatio?: number;       // 소유지분율 (0~1), 기본 1
  applyUrbanArea: boolean;       // 도시지역분 적용 여부
  prevYearBaseTax?: number | null;   // 전년도 재산세 본세 (선택, 미입력 시 null)
  prevYearUrbanTax?: number | null;  // 전년도 도시지역분 (선택, 미입력 시 null)
}

/** none: 전년도 금액이 없어 검토하지 않음, notReached: 검토했지만 줄어들지 않음, applied: 상한으로 줄어듦 */
export type CeilingState = "none" | "notReached" | "applied";

export interface PropertyTaxResult {
  fmvRatio: number;
  taxBase: number;               // 주택 전체 과세표준 (지분 반영 전)
  rateType: "1주택 특례세율" | "일반세율";
  baseTax: number;               // 재산세 본세 (상한·지분 반영 후)
  urbanTax: number;              // 도시지역분 (상한·지분 반영 후)
  eduTax: number;                // 지방교육세 (지분 반영 후)
  annualTotal: number;
  july: number;
  sept: number;
  ceilingChecked: boolean;       // 전년도 세액을 입력해 상한을 검토했는가
  ceilingApplied: boolean;       // 실제로 상한에 걸려 제한됐는가
  baseCeiling: CeilingState;     // 본세 상한 상태
  urbanCeiling: CeilingState;    // 도시지역분 상한 상태
  ceilingRate: number;
  lumpSumEligible: boolean;      // 7월 일괄부과 가능(예상)
  ownershipRatio: number;
}

const ceilingRate = (price: number): number =>
  price <= 300_000_000 ? 1.05 : price <= 600_000_000 ? 1.1 : 1.3;

// 세율표와 공정시장가액비율은 종합부동산세 계산기와 공유한다.
// (종부세는 「종합부동산세법 시행령」 제4조의3에서 같은 표를 인용한다)
const fairMarketRatio = propertyFairMarketRatio;
const standardTax = propertyStandardTax;
const specialTax = propertySpecialTax;

/** 해마다 달라지는 값. 나머지 계산 순서는 두 해가 같다. */
interface YearRules {
  /** 공정시장가액비율 */
  ratio: number;
  /** 1세대 1주택 특례세율(「지방세법」 제111조의2) 적용 여부 */
  useSpecialRate: boolean;
}

/** 2026년 납세의무 성립분 */
export function calcPropertyTax(input: PropertyTaxInput): PropertyTaxResult {
  const { publishedPrice, isSingleHome } = input;
  return calculate(input, {
    ratio: fairMarketRatio(isSingleHome, publishedPrice),
    // 세율특례는 1주택 AND 공시가격 9억 이하만. 9억 초과 1주택은 45%비율 + 일반세율.
    useSpecialRate: isSingleHome && publishedPrice <= PROPERTY_SPECIAL_RATE_LIMIT,
  });
}

export interface PropertyTaxInput2027 extends PropertyTaxInput {
  /** 전년도(2026년) 과세표준. 1주택 특례세율이 없는 경우의 세부담상한에만 쓴다. */
  prevYearTaxBase?: number | null;
}

/** 2027년에 1세대 1주택 특례가 이어지는지 */
export interface SingleHomeRules2027 {
  /** 특례세율 (법률 개정 필요) */
  specialRate: boolean;
  /** 공정시장가액비율 43·44·45% (시행령 개정 필요) */
  singleHomeRatio: boolean;
}

/** 2027년 납세의무 성립분. 특례 두 가지가 각각 이어지는지에 따라 계산한다. */
export function calcPropertyTax2027(input: PropertyTaxInput2027, rules: SingleHomeRules2027): PropertyTaxResult {
  const { publishedPrice, isSingleHome, prevYearTaxBase = null } = input;
  const specialRateTarget = isSingleHome && publishedPrice <= PROPERTY_SPECIAL_RATE_LIMIT;
  const useSpecialRate = specialRateTarget && rules.specialRate;
  // 그해에 특례세율이 적용되지 않으면 전년도에도 적용되지 않은 것으로 보고 상한을 비교한다(영 제118조 제3호).
  // 그래서 특례세율로 고지된 2026년 본세를 그대로 쓰지 않고, 2026년 과세표준에 표준세율을 적용한다.
  const prevYearBaseTax = specialRateTarget && !useSpecialRate
    ? prevYearTaxBase === null ? null : standardTax(prevYearTaxBase)
    : input.prevYearBaseTax;
  return calculate({ ...input, prevYearBaseTax }, {
    ratio: fairMarketRatio(isSingleHome && rules.singleHomeRatio, publishedPrice),
    useSpecialRate,
  });
}

function calculate(input: PropertyTaxInput, rules: YearRules): PropertyTaxResult {
  const {
    publishedPrice,
    ownershipRatio = 1,
    applyUrbanArea,
    prevYearBaseTax = null,
    prevYearUrbanTax = null,
  } = input;

  const { ratio, useSpecialRate } = rules;
  const taxBase = publishedPrice * ratio;

  const rawBaseTax = useSpecialRate ? specialTax(taxBase) : standardTax(taxBase);

  const cRate = ceilingRate(publishedPrice);

  // 세부담상한: 본세 / 도시지역분을 각각 독립적으로, 전년도 상당액 기준 처리.
  // 미입력(null)이면 상한 미검토. 0과 null을 구분하는 책임은 호출부에 있음.
  let baseTax = rawBaseTax;
  let baseCapped = false;
  if (prevYearBaseTax != null) {
    const cap = prevYearBaseTax * cRate;
    if (rawBaseTax > cap) {
      baseTax = cap;
      baseCapped = true;
    }
  }

  const rawUrban = applyUrbanArea ? taxBase * 0.0014 : 0;
  let urbanTax = rawUrban;
  let urbanCapped = false;
  if (applyUrbanArea && prevYearUrbanTax != null) {
    const cap = prevYearUrbanTax * cRate;
    if (rawUrban > cap) {
      urbanTax = cap;
      urbanCapped = true;
    }
  }

  // 지방교육세 = 확정(상한 적용 후) 본세 × 20%
  let eduTax = baseTax * 0.2;

  // 소유지분율: 전체 산정 후 최종 세액에 적용
  baseTax *= ownershipRatio;
  urbanTax *= ownershipRatio;
  eduTax *= ownershipRatio;

  const annualTotal = baseTax + urbanTax + eduTax;

  // 일괄부과 판정: 주택분 재산세(본세+도시지역분, 지방교육세 제외), 지분 반영 후
  const housingPropertyTax = baseTax + urbanTax;
  const lumpSumEligible = housingPropertyTax <= 200_000;

  const ceilingChecked =
    prevYearBaseTax != null || (applyUrbanArea && prevYearUrbanTax != null);

  return {
    fmvRatio: ratio,
    taxBase,
    rateType: useSpecialRate ? "1주택 특례세율" : "일반세율",
    baseTax,
    urbanTax,
    eduTax,
    annualTotal,
    july: lumpSumEligible ? annualTotal : annualTotal / 2,
    sept: lumpSumEligible ? 0 : annualTotal / 2,
    ceilingChecked,
    ceilingApplied: baseCapped || urbanCapped,
    baseCeiling: prevYearBaseTax == null ? "none" : baseCapped ? "applied" : "notReached",
    urbanCeiling: !applyUrbanArea || prevYearUrbanTax == null ? "none" : urbanCapped ? "applied" : "notReached",
    ceilingRate: cRate,
    lumpSumEligible,
    ownershipRatio,
  };
}
