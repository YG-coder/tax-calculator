// 2027년 주택 재산세: 공포된 법령으로 계산한 금액과, 1세대 1주택 특례가 이어질 때의 금액을 함께 만든다.
import {
  PROPERTY_SINGLE_HOME_RATIO_2027_ENACTED,
  PROPERTY_SPECIAL_RATE_2027_ENACTED,
} from '../../lib/tax/config/verified/property-tax-2027.ts'
import { PROPERTY_SPECIAL_RATE_LIMIT } from '../../lib/tax/rules/property-tax.ts'
import { calcPropertyTax2027, type PropertyTaxInput2027, type PropertyTaxResult, type SingleHomeRules2027 } from './calc.ts'

const ENACTED: SingleHomeRules2027 = {
  specialRate: PROPERTY_SPECIAL_RATE_2027_ENACTED,
  singleHomeRatio: PROPERTY_SINGLE_HOME_RATIO_2027_ENACTED,
}

export interface PropertyTax2027 {
  /** 공포된 법령 기준 */
  result: PropertyTaxResult
  /** 공포되지 않은 특례가 이어질 때. 해당 없으면 빈 배열 */
  ifExtended: { label: string; result: PropertyTaxResult }[]
  /** 이 주택의 결과를 조건부로 만드는 미확정 항목 */
  pending: (keyof SingleHomeRules2027)[]
  /** 특례세율이 끝나 전년도 과세표준이 있어야 본세 상한을 검토할 수 있는지 */
  needsPrevTaxBase: boolean
}

/** @param enacted 공포된 특례. 시험에서만 바꾼다. */
export function propertyTax2027(input: PropertyTaxInput2027, enacted: SingleHomeRules2027 = ENACTED): PropertyTax2027 {
  const rateTarget = input.isSingleHome && input.publishedPrice <= PROPERTY_SPECIAL_RATE_LIMIT
  const ratePending = rateTarget && !enacted.specialRate
  const ratioPending = input.isSingleHome && !enacted.singleHomeRatio
  const ifExtended: PropertyTax2027['ifExtended'] = []
  const add = (label: string, rules: SingleHomeRules2027) => ifExtended.push({ label, result: calcPropertyTax2027(input, rules) })
  if (ratePending) add('특례세율만 이어지면', { ...enacted, specialRate: true })
  if (ratioPending) {
    add(ratePending ? '특례세율과 43~45% 비율이 모두 이어지면' : '43~45% 비율이 이어지면', { specialRate: true, singleHomeRatio: true })
  }
  const pending: PropertyTax2027['pending'] = []
  if (ratePending) pending.push('specialRate')
  if (ratioPending) pending.push('singleHomeRatio')
  return { result: calcPropertyTax2027(input, enacted), ifExtended, pending, needsPrevTaxBase: ratePending }
}
