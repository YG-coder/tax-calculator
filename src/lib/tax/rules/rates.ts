// src/lib/tax/rules/rates.ts
//
// 세율표는 여러 계산기가 공유한다. 한 곳에만 둬서 표가 어긋나지 않게 한다.

/**
 * 소득세 기본세율 (소득세법 §55) — 6~45%.
 * 종합소득세·양도소득세(기본세율)와 원천징수 회귀 비교용 계산이 이 표를 쓴다.
 * 원 단위 절사는 호출하는 쪽에서 한다.
 */
export function basicIncomeTax(taxBase: number): number {
    if (taxBase <= 0) return 0;
    if (taxBase <= 14_000_000) return taxBase * 0.06;
    if (taxBase <= 50_000_000) return 840_000 + (taxBase - 14_000_000) * 0.15;
    if (taxBase <= 88_000_000) return 6_240_000 + (taxBase - 50_000_000) * 0.24;
    if (taxBase <= 150_000_000) return 15_360_000 + (taxBase - 88_000_000) * 0.35;
    if (taxBase <= 300_000_000) return 37_060_000 + (taxBase - 150_000_000) * 0.38;
    if (taxBase <= 500_000_000) return 94_060_000 + (taxBase - 300_000_000) * 0.4;
    if (taxBase <= 1_000_000_000) return 174_060_000 + (taxBase - 500_000_000) * 0.42;
    return 384_060_000 + (taxBase - 1_000_000_000) * 0.45;
}

/**
 * 상속세·증여세 과세최저한 (상증법 §25②, §55②).
 * 과세표준이 이 금액 "미만"이면 세금을 부과하지 않는다. 정확히 50만원이면 부과한다.
 */
export const INHERITANCE_GIFT_MINIMUM_TAX_BASE = 500_000;

/** 과세표준이 0원보다 크지만 과세최저한에 못 미쳐 세금이 부과되지 않는 구간인지 */
export function isBelowInheritanceGiftMinimum(taxBase: number): boolean {
    return taxBase > 0 && taxBase < INHERITANCE_GIFT_MINIMUM_TAX_BASE;
}

/**
 * 상속세·증여세 누진세율 (상증법 §26, §56) — 10~50%.
 * 두 세목의 세율표는 동일하다. 과세최저한(50만원 미만 0원)도 함께 적용한다.
 */
export function inheritanceGiftTax(taxBase: number): number {
    if (taxBase <= 0) return 0;
    if (taxBase < INHERITANCE_GIFT_MINIMUM_TAX_BASE) return 0;
    if (taxBase <= 100_000_000) return taxBase * 0.1;
    if (taxBase <= 500_000_000) return 10_000_000 + (taxBase - 100_000_000) * 0.2;
    if (taxBase <= 1_000_000_000) return 90_000_000 + (taxBase - 500_000_000) * 0.3;
    if (taxBase <= 3_000_000_000) return 240_000_000 + (taxBase - 1_000_000_000) * 0.4;
    return 1_040_000_000 + (taxBase - 3_000_000_000) * 0.5;
}

/** 지방소득세(소득분) = 소득세 × 10%. 상속세·증여세에는 부과되지 않는다. */
export function localIncomeTax(incomeTax: number): number {
    return Math.floor(incomeTax * 0.1);
}

/** 기본세율 구간별 [구간 상한, 세율(%), 누진공제액]. basicIncomeTax 와 같은 표다. */
const BASIC_RATE_QUICK_TABLE: readonly (readonly [number, number, number])[] = [
    [14_000_000, 6, 0],
    [50_000_000, 15, 1_260_000],
    [88_000_000, 24, 5_760_000],
    [150_000_000, 35, 15_440_000],
    [300_000_000, 38, 19_940_000],
    [500_000_000, 40, 25_940_000],
    [1_000_000_000, 42, 35_940_000],
    [Infinity, 45, 65_940_000],
];

/**
 * (기본세율 + 가산세율) 산출세액을 scale 로 나눈 값의 원 미만 내림. 정수로만 계산한다.
 * 0.06·0.35 같은 세율은 이진수로 정확히 표현되지 않아 세액이 딱 떨어지는 과세표준에서 1원이 어긋날 수 있다.
 * 개인지방소득세(지방세법 §92①)는 기본세율의 10분의 1이므로 scale 10 으로 구한다.
 */
export function basicIncomeTaxFloor(taxBase: number, surchargePercent = 0, scale: 1 | 10 = 1): number {
    if (taxBase <= 0) return 0;
    const [, percent, quickDeduction] = BASIC_RATE_QUICK_TABLE.find(([limit]) => taxBase <= limit)!;
    const hundredfold = BigInt(taxBase) * BigInt(percent + surchargePercent) - BigInt(quickDeduction) * BigInt(100);
    return Number(hundredfold / BigInt(100 * scale));
}
