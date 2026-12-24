import { PRODUCTION_ANNUAL_LIMIT, productionRulesForYear } from '../config/verified/production-exemption.ts'
export { PRODUCTION_ANNUAL_LIMIT } from '../config/verified/production-exemption.ts'

/** 일반 생산직 대상 판정. 광산근로자·일용근로자 별도 규정은 계산기 지원 범위 밖이다. */
export function isProductionEligible({
  year,
  relevantOccupation,
  fixedMonthlyPay,
  previousYearSalary,
}: {
  year: number
  relevantOccupation: boolean
  fixedMonthlyPay: number | null
  previousYearSalary: number | null
}): boolean {
  const rules = productionRulesForYear(year)
  return rules !== null && relevantOccupation &&
    typeof fixedMonthlyPay === 'number' && Number.isSafeInteger(fixedMonthlyPay) &&
    fixedMonthlyPay >= 0 && fixedMonthlyPay <= rules.fixedMonthlyPayLimit &&
    typeof previousYearSalary === 'number' && Number.isSafeInteger(previousYearSalary) &&
    previousYearSalary >= 0 && previousYearSalary <= rules.previousYearSalaryLimit
}

/** 이번 달 실제 잔여 한도와, 동일 급여가 12개월 지급된다는 연간 가정을 구분한다. */
export function calculateProductionExemption({
  monthlyPaid,
  eligible,
  usedThisYear,
}: {
  monthlyPaid: number
  eligible: boolean
  usedThisYear: number
}) {
  const remainingAnnualLimit = Math.max(0, PRODUCTION_ANNUAL_LIMIT - usedThisYear)
  return {
    remainingAnnualLimit,
    monthlyExemption: eligible ? Math.min(monthlyPaid, remainingAnnualLimit) : 0,
    annualExemption: eligible ? Math.min(monthlyPaid * 12, PRODUCTION_ANNUAL_LIMIT) : 0,
  }
}

/**
 * 6세 이하 자녀·위탁아동 보육수당 (소득세법 제12조제3호머목2)).
 * - 한도: 대상 아동 1명당 월 20만원 (2026-01-01 이후 지급분부터 1명당)
 * - 위탁아동(제50조제1항제3호마목): 법률 제22151호 부칙 제2조제2항에 따라 2027-01-01 이후 지급받는 급여부터
 * - 나이: 과세기간 개시일에 6세가 되는 날과 그 이전 → 그해 1월 1일이 여섯 번째 생일인 아동까지
 * 확인하지 않은 연도의 기준은 적지 않는다. 근거와 미확정 사항: docs/2026-12-24-tax-free-withholding-2027.md
 */
const CHILDCARE_RULES = [
  { year: 2026, perChildMonthly: 200_000, includesFosterChildren: false },
  { year: 2027, perChildMonthly: 200_000, includesFosterChildren: true },
] as const

/** 비과세 계산기가 지원하는 지급 연도 */
export const TAX_FREE_YEARS = CHILDCARE_RULES.map((rule) => rule.year)
export type TaxFreeYear = (typeof TAX_FREE_YEARS)[number]

export function isTaxFreeYear(year: number): year is TaxFreeYear {
  return CHILDCARE_RULES.some((rule) => rule.year === year)
}

/** 그해 보육수당 비과세 대상이 되는 가장 이른 출생일 (YYYY-MM-DD) */
export function childcareBirthFrom(year: number): string {
  return `${year - 6}-01-01`
}

/** 월 보육수당 비과세. 지원하지 않는 연도는 0명으로 보아 비과세를 만들지 않는다. */
export function childcareExemption({ year, monthlyPaid, children, fosterChildren }: {
  year: number
  monthlyPaid: number
  children: number
  fosterChildren: number
}) {
  const rule = CHILDCARE_RULES.find((r) => r.year === year)
  const eligibleChildren = rule ? children + (rule.includesFosterChildren ? fosterChildren : 0) : 0
  const monthlyLimit = (rule?.perChildMonthly ?? 0) * eligibleChildren
  return { eligibleChildren, monthlyLimit, monthlyExemption: Math.min(monthlyPaid, monthlyLimit) }
}
