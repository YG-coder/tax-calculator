// 세부담상한 적용 상태를 본세와 도시지역분으로 나누어 설명한다. 세액은 계산하지 않는다.
import { amountValue } from '../../lib/utils/amount.ts'
import type { PropertyTaxResult } from './calc.ts'

export interface PrevYearTexts {
  base: string
  urban: string
  /** 2027년 화면에서만 쓴다 */
  taxBase: string
}

type Field = keyof PrevYearTexts
const FIELD: Record<Field, string> = {
  base: '전년도 재산세 본세',
  urban: '전년도 도시지역분',
  taxBase: '전년도(2026년) 과세표준',
}

export interface CeilingStatus {
  base: string
  /** 도시지역분을 적용하지 않으면 null */
  urban: string | null
  /** 본세 상한을 검토했는지. 조건끼리 비교할 수 있는지 판단하는 데 쓴다. */
  baseChecked: boolean
}

/** 빈칸과 직접 입력한 0원을 구분한다. 둘 다 상한 계산에는 쓰지 않는다. */
const missing = (texts: PrevYearTexts, field: Field) =>
  texts[field].trim() === '' ? 'blank' : amountValue(texts[field]) === 0 ? 'zero' : null

export const hasZeroInput = (texts: PrevYearTexts, fields: Field[]) => fields.some((f) => missing(texts, f) === 'zero')

/** @param usesPrevTaxBase 본세 상한을 전년도 본세가 아니라 전년도 과세표준으로 비교하는 조건인지 (영 제118조 제3호) */
export function ceilingStatus(
  result: PropertyTaxResult, texts: PrevYearTexts, applyUrbanArea: boolean, usesPrevTaxBase: boolean,
): CeilingStatus {
  const describe = (state: PropertyTaxResult['baseCeiling'], field: Field) => {
    if (state === 'applied') return `적용됨 (${Math.round(result.ceilingRate * 100)}% 한도로 줄어듦)`
    if (state === 'notReached') return '검토함 (한도 이내라 줄어들지 않음)'
    return missing(texts, field) === 'zero'
      ? `적용하지 못함 (${FIELD[field]} 값이 0으로 입력됨)`
      : `적용하지 못함 (${FIELD[field]} 미입력)`
  }
  return {
    base: describe(result.baseCeiling, usesPrevTaxBase ? 'taxBase' : 'base'),
    urban: applyUrbanArea ? describe(result.urbanCeiling, 'urban') : null,
    baseChecked: result.baseCeiling !== 'none',
  }
}

/** 조건별 금액 아래에 붙는 비교 안내. 어느 쪽이 유리한지는 말하지 않는다. */
export function comparisonNotes(
  statuses: CeilingStatus[], texts: PrevYearTexts, needsPrevTaxBase: boolean,
): { comparable: boolean; notes: string[] } {
  const checked = statuses.filter((s) => s.baseChecked).length
  const needed = (needsPrevTaxBase ? (['taxBase', 'base'] as const) : (['base'] as const)).filter((f) => missing(texts, f))
  // 마지막 항목의 받침에 맞춰 조사를 붙인다 (과세표준을 / 본세를)
  const names = needed.map((f) => `‘${FIELD[f]}’`).join(', ') + (needed.at(-1) === 'taxBase' ? '을' : '를')
  const notes: string[] = []
  const comparable = checked === 0 || checked === statuses.length
  if (!comparable) {
    notes.push(`본세에 세부담상한을 검토한 금액과 검토하지 못한 금액이 섞여 있어, 위 금액을 그대로 비교할 수 없습니다. ${names} 입력하면 모든 조건에서 본세 상한을 검토합니다.`)
  } else if (checked === 0) {
    notes.push(`모든 조건에서 본세에는 세부담상한을 적용하지 않았습니다. 검토하려면 ${names} 입력하세요.`)
  }
  if (needsPrevTaxBase) {
    notes.push('본세 상한은 조건에 따라 비교하는 전년도 금액이 다릅니다. 공포된 법령 기준은 2026년 과세표준에 표준세율을 적용한 금액, 특례세율이 이어질 때는 2026년에 고지된 본세를 씁니다. (지방세법 시행령 제118조 제2호·제3호)')
  }
  return { comparable, notes }
}
