// src/lib/tax/rules/inheritance.ts
//
// 상속세 관련 순수 계산 함수.

import { inheritanceGiftTax } from './rates.ts';

/** 상속세 산출세액 (상증법 §26) — 증여세와 세율표가 같다. 과세표준 50만원 미만은 0원(§25②) */
export function calcInheritanceTax(taxBase: number): number {
    return Math.floor(inheritanceGiftTax(taxBase));
}

/** 배우자 법정상속분 — 배우자 1.5 : 자녀 각 1 (민법 §1009) */
export function spouseStatutoryShare(childCount: number): number {
    return 1.5 / (1.5 + Math.max(0, childCount));
}

/**
 * 일괄공제를 골랐을 때 빼는 금액 (상증법 §21)
 *   원칙은 5억원. 배우자가 혼자 상속인이면 일괄공제를 쓸 수 없고(§21②) 기초공제 2억원(§18)만 뺀다.
 *   그 밖의 인적공제가 있으면 화면의 직접 입력을 쓴다.
 */
export function lumpSumDeduction(isSpouseSoleHeir: boolean): number {
    return isSpouseSoleHeir ? 200_000_000 : 500_000_000;
}

/**
 * 배우자 상속공제 한도 = min(상속세 과세가액 × 배우자 법정상속분, 30억원) (상증법 §19①)
 *
 * 법정상속분 1.5 : 1 을 3 / (3 + 2 × 자녀 수) 로 바꿔 정수로 나눈다. 나누어떨어지지 않으면 1원 올린 금액을 쓴다.
 * 그래야 과세가액에서 뺀 과세표준이 원 미만을 버린 금액과 같다(국고금 관리법 §47② — 과세표준의 1원 미만은 계산하지 않음).
 */
export function spouseDeductionLimit(taxableEstate: number, childCount: number): number {
    const CAP = 3_000_000_000;
    const divisor = 3 + 2 * Math.max(0, childCount);
    const tripled = Math.max(0, taxableEstate) * 3;   // 입력 15자리까지 안전 정수
    const rest = tripled % divisor;
    return Math.min((tripled - rest) / divisor + (rest > 0 ? 1 : 0), CAP);
}

/**
 * 배우자 상속공제 (상속세 및 증여세법 §19) — 원 단위 정수
 *   공제액 = min(배우자가 실제 상속받은 금액, 한도)
 *   단, 실제 상속받은 금액이 5억원에 못 미쳐도 5억원은 공제한다.
 *
 * "배우자가 있으면 무조건 10억 공제"가 아니다.
 */
export function spouseDeduction(
    taxableEstate: number,
    childCount: number,
    spouseActualInheritance: number,
): number {
    const MIN = 500_000_000;
    return Math.max(MIN, Math.min(spouseActualInheritance, spouseDeductionLimit(taxableEstate, childCount)));
}
