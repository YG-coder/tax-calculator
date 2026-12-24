/**
 * 2027년에 납세의무가 성립하는 종합부동산세(개인 주택분) 계산.
 *
 * 2026년 계산(comprehensive-real-estate.ts)과 코드·상수를 나눈다. 납세의무 기준과 기본공제가 서로 다른 금액이 되었고
 * 세액공제와 공동명의 비교 방식도 바뀌어, 한 함수에 섞으면 두 해의 기준이 서로 새기 때문이다.
 *
 * 모든 금액은 정수(BigInt)로 계산하고 각 단계에서 원 미만을 버린다. 지분과 비율은 나눗셈을 마지막에 한 번만 한다.
 */

import {
  AGE_CREDIT_2027,
  BURDEN_CAP_PERCENT_2027,
  CREDIT_AMOUNT_CAP_2027,
  CREDIT_PERCENT_CAP_2027,
  DEDUCTION_2027,
  FAIR_MARKET_2027,
  HOLDING_CREDIT_2027,
  LIABILITY_THRESHOLD_2027,
  PROPERTY_SINGLE_HOME_RATIO_2027_ENACTED,
  RATES_2027_3_OR_MORE,
  RATES_2027_UP_TO_2,
  RESIDENCE_CREDIT_2027,
} from '../config/verified/cret-2027.ts'

export type Ownership2027 = 'oneHouse' | 'spouseJoint' | 'general'

/** 한 사람의 조건. 공동명의에서는 본인과 배우자를 따로 넣는다. */
export interface Person2027 {
  /** 과세기준일(6월 1일) 현재 이 주택에 거주하는지 */
  resident: boolean
  age?: number | null
  holdingYears?: number | null
  residenceYears?: number | null
  /** 직전년도(2026년) 총세액상당액. 공동명의에서는 본인 지분 기준 */
  prevYearTotalTax?: number | null
}

export interface Cret2027Input {
  ownership: Ownership2027
  /** 공시가격 합계. 공동명의는 지분을 나누기 전 주택 전체 */
  publishedPrice: number
  /** 공동명의에서 본인 지분율(%), 소수 넷째 자리까지 */
  ownershipPercent?: number
  /** 공동명의: 세대가 이 주택 한 채만 갖고 있는지 (공동명의 1주택) */
  householdSingleHome?: boolean
  /** 그 밖의 소유자: 주택 수 */
  houseCount?: number
  /** 그 밖의 소유자: 거주하는 주택의 공시가격 (본인 몫) */
  residenceHousePrice?: number
  self: Person2027
  spouse?: Person2027
  /** 부과된 주택분 재산세 본세. 공동명의는 주택 전체 금액 */
  propertyTaxPaid?: number | null
  /** 공동명의 1주택 특례(한 사람이 주택 전체를 납세) 기준의 직전년도 총세액상당액 */
  prevYearTotalTaxSpecial?: number | null
  /** 가정한 종합부동산세 공정시장가액비율(%) */
  fairMarketPercent?: number
  /** 재산세 1주택 비율 43~45%가 2027년에도 이어진다고 볼지 */
  assumeSingleHomePropertyRatio?: boolean
}

export interface Step2027 { label: string; value: string; note: string }

export interface Taxpayer2027 {
  /** 이 사람에게 귀속되는 공시가격 (원 미만 버림) */
  publishedPrice: number
  threshold: number
  liable: boolean
  basicDeduction: number
  afterDeduction: number
  fairMarketPercent: number
  taxBase: number
  grossTax: number
  propertyTax: { ratioPercent: number; levied: number; estimated: boolean; credit: number }
  calculatedTax: number
  credit: {
    agePercent: number
    residencePercent: number
    holdingPercent: number
    /** 거주기간·보유기간 가운데 쓴 쪽 */
    used: 'residence' | 'holding' | 'same' | 'none'
    appliedPercent: number
    percentCapped: boolean
    beforeAmountCap: number
    amountCapped: boolean
    amount: number
  }
  afterCredits: number
  burdenCap: { checked: boolean; limit: number | null; excluded: number }
  comprehensiveTax: number
  ruralTax: number
  belowNoticeMinimum: boolean
  total: number
  steps: Step2027[]
}

export interface Special2027 {
  result: Taxpayer2027
  /**
   * 주택 전체 공시가격이 14억원 이하인데 과세표준은 생기는 경우(거주하지 않는 납세의무자).
   * 제10조의2는 제8조·제9조만 1세대 1주택자로 계산한다고 정해, 제7조의 14억원 기준도 적용되는지 법문만으로 정해지지 않는다.
   * true 이면 result.total 은 14억원 기준이 적용되지 않을 때의 금액이다.
   */
  thresholdUnclear: boolean
}

export interface Cret2027Success {
  ok: true
  self: Taxpayer2027
  spouse: Taxpayer2027 | null
  /** 각자 납세할 때의 합계 (단독 소유는 본인 세액) */
  separateTotal: number
  special: { self: Special2027; spouse: Special2027 } | null
}
export type Cret2027Result = Cret2027Success | { ok: false; errors: string[] }

const B = (n: number) => BigInt(n)
const N = (n: bigint) => Number(n)
const ZERO = BigInt(0)
const MILLION = 1_000_000
const min = (a: bigint, b: bigint) => (a < b ? a : b)
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`
const minus = (n: number) => (n > 0 ? `−${won(n)}` : won(0))

function percentFor(table: readonly (readonly [number, number])[], years: number | null | undefined): number {
  let percent = 0
  if (years !== null && years !== undefined) for (const [from, p] of table) if (years >= from) percent = p
  return percent
}

/** 세율 적용. 과세표준은 정수, 결과는 원 미만 버림 */
export function cret2027Tax(taxBase: number, houseCount: number): number {
  const table = houseCount >= 3 ? RATES_2027_3_OR_MORE : RATES_2027_UP_TO_2
  let row = table[0]
  for (const r of table) if (taxBase > r[0]) row = r
  return row[1] + N(((B(taxBase) - B(row[0])) * B(row[2])) / B(1000))
}

/** 주택분 재산세 표준세율 — 「지방세법」 제111조 제1항 제3호 나목. [구간 하한, 기초세액, 1만분율] */
const PROPERTY_RATES = [[0, 0, 10], [60_000_000, 60_000, 15], [150_000_000, 195_000, 25], [300_000_000, 570_000, 40]] as const
/** 재산세 과세표준을 1억분의 1원 단위로 받아 세액을 1조분의 1원 단위로 돌려준다. */
function propertyTaxScaled(base: bigint): bigint {
  const unit = B(100_000_000)
  let row: (typeof PROPERTY_RATES)[number] = PROPERTY_RATES[0]
  for (const r of PROPERTY_RATES) if (base > B(r[0]) * unit) row = r
  return B(row[1]) * B(1_000_000_000_000) + (base - B(row[0]) * unit) * B(row[2])
}

interface PersonArgs {
  /** 이 사람 몫의 공시가격 × 100만 */
  shareScaled: bigint
  housePrice: number
  /** 지분 × 100만 */
  perMillion: number
  kind: 'oneHouse' | 'joint' | 'general'
  resident: boolean
  /** 거주하는 주택 가운데 이 사람 몫의 공시가격 × 100만 (그 밖의 소유자만) */
  residenceScaled: bigint
  houseCount: number
  fairMarketPercent: number
  propertyPercent: number
  person: Person2027
  propertyTaxPaid: number | null
  prevYearTotalTax: number | null
  /** 납세의무 기준을 보지 않고 과세표준부터 계산 (특례의 기준 적용 여부가 불분명할 때) */
  ignoreThreshold?: boolean
  wholeHouse?: boolean
}

function calculatePerson(a: PersonArgs): Taxpayer2027 {
  const M = B(MILLION)
  const price = N(a.shareScaled / M)
  const threshold = a.kind === 'oneHouse' ? LIABILITY_THRESHOLD_2027.oneHouse : LIABILITY_THRESHOLD_2027.others
  const liable = a.ignoreThreshold === true || a.shareScaled > B(threshold) * M

  /* 기본공제: 그 밖의 소유자는 분수가 되므로 분모(주택가액합계액)를 곱한 채로 둔다. */
  const D = DEDUCTION_2027
  let deductionNumerator: bigint
  let denominatorScaled = M
  if (a.kind === 'oneHouse') deductionNumerator = B(a.resident ? D.oneHouseResident : D.oneHouseNonResident) * M
  else if (a.kind === 'joint') deductionNumerator = B(a.resident ? D.jointResident : D.jointNonResident) * M
  else {
    denominatorScaled = a.shareScaled
    deductionNumerator = B(D.generalBase) * a.shareScaled + B(D.generalResidencePart) * a.residenceScaled
  }
  const basicDeduction = N(deductionNumerator / denominatorScaled)
  // (몫 − 공제) = afterNumerator ÷ (denominatorScaled × M) — 일반은 분모가 하나 더 있다.
  const afterNumerator = a.shareScaled * denominatorScaled - deductionNumerator * M
  const afterDenominator = denominatorScaled * M
  const after = afterNumerator > ZERO ? afterNumerator : ZERO
  const afterDeduction = N(after / afterDenominator)

  const taxBase = liable ? N((after * B(a.fairMarketPercent)) / (afterDenominator * B(100))) : 0
  const grossTax = cret2027Tax(taxBase, a.houseCount)

  /* 재산세 중복분: 부과세액 × (과세표준 × 재산세 비율 × 0.4%) ÷ (공시가격 × 재산세 비율에 표준세율) */
  const denominator = propertyTaxScaled(a.shareScaled * B(a.propertyPercent))
  const houseTax = propertyTaxScaled(B(a.housePrice) * M * B(a.propertyPercent))
  const estimated = a.propertyTaxPaid === null
  const levied = estimated
    ? N((houseTax * B(a.perMillion)) / (B(1_000_000_000_000) * M))
    : N((B(a.propertyTaxPaid as number) * B(a.perMillion)) / M)
  const numerator = B(taxBase) * B(a.propertyPercent) * B(4) // ÷ 100,000
  const propertyCredit = denominator > ZERO
    ? N(min(B(grossTax), (B(levied) * numerator * B(10_000_000)) / denominator))
    : 0
  const calculatedTax = grossTax - propertyCredit

  /* 1세대 1주택자 세액공제 */
  const one = a.kind === 'oneHouse'
  const agePercent = one ? percentFor(AGE_CREDIT_2027, a.person.age) : 0
  const residencePercent = one ? percentFor(RESIDENCE_CREDIT_2027, a.person.residenceYears) : 0
  const holdingPercent = one ? percentFor(HOLDING_CREDIT_2027, a.person.holdingYears) : 0
  const longer = Math.max(residencePercent, holdingPercent)
  const appliedPercent = Math.min(CREDIT_PERCENT_CAP_2027, agePercent + longer)
  const beforeAmountCap = N((B(calculatedTax) * B(appliedPercent)) / B(100))
  const credit = Math.min(beforeAmountCap, CREDIT_AMOUNT_CAP_2027)
  const afterCredits = calculatedTax - credit

  /* 세부담 상한 */
  let excluded = 0
  let limit: number | null = null
  if (a.prevYearTotalTax !== null) {
    const limit100 = B(a.prevYearTotalTax) * B(BURDEN_CAP_PERCENT_2027)
    limit = N(limit100 / B(100))
    const over = B(levied + afterCredits) * B(100) - limit100
    if (over > ZERO) excluded = N(min(B(afterCredits), over / B(100)))
  }

  const comprehensiveTax = Math.floor((afterCredits - excluded) / 10) * 10
  const ruralTax = Math.floor((comprehensiveTax * 2) / 100) * 10
  const subtotal = comprehensiveTax + ruralTax
  const belowNoticeMinimum = subtotal > 0 && subtotal < 10_000
  const total = belowNoticeMinimum ? 0 : subtotal

  const used = longer === 0 ? 'none' : residencePercent === holdingPercent ? 'same' : residencePercent > holdingPercent ? 'residence' : 'holding'
  const deductionNote = a.kind === 'oneHouse'
    ? `1세대 1주택자 · ${a.resident ? '거주 14억원 (법 제8조 제1항 제1호 가목)' : '거주하지 않음 12억원 (같은 호 나목)'}`
    : a.kind === 'joint'
      ? `공동명의 1주택 · ${a.resident ? '거주 9억원 (법 제8조 제1항 제2호 가목)' : '거주하지 않음 6억원 (같은 호 나목)'}`
      : `4억원 + 5억원 × 거주주택가액 ${won(N(a.residenceScaled / M))} ÷ 주택가액합계액 ${won(price)} (법 제8조 제1항 제4호, 원 미만은 표시하지 않음)`

  const steps: Step2027[] = [
    {
      label: '① 공시가격',
      value: won(price),
      note: a.wholeHouse ? '한 사람이 주택 전체를 납세 (법 제10조의2 제1항)' : a.perMillion < MILLION ? `주택 전체 ${won(a.housePrice)} × 지분 ${a.perMillion / 10_000}%` : '본인이 소유한 주택의 공시가격 합계',
    },
    {
      label: '② 납세의무',
      value: a.ignoreThreshold ? '확인 필요' : liable ? '있음' : '없음',
      note: a.ignoreThreshold
        ? '특례에 14억원 기준이 적용되는지 확인되지 않아, 적용되지 않는다고 보고 계산한 금액입니다'
        : `공시가격이 ${threshold / 100_000_000}억원을 넘어야 납세의무가 있습니다 (법 제7조 제1항 제${a.kind === 'oneHouse' ? 1 : 3}호)`,
    },
  ]
  if (liable) {
    steps.push(
      { label: '③ 기본공제', value: minus(basicDeduction), note: deductionNote },
      { label: '④ 공제 후 금액', value: won(afterDeduction), note: '공시가격 − 기본공제' },
      { label: '⑤ 과세표준', value: won(taxBase), note: `공제 후 금액 × 공정시장가액비율 ${a.fairMarketPercent}%${FAIR_MARKET_2027.decreedPercent === null ? ' (가정, 시행령 미확정)' : ' (영 제2조의4)'}` },
      { label: '⑥ 세율 적용', value: won(grossTax), note: `${a.houseCount >= 3 ? '3주택 이상' : '2주택 이하'} 2027년 세율 (법 제9조 제1항 제1호 ${a.houseCount >= 3 ? '나목' : '가목'})` },
      {
        label: '⑦ 재산세 중복분 공제',
        value: minus(propertyCredit),
        note: `재산세 ${won(levied)}(${estimated ? '표준세율로 추정' : '입력한 금액'}) × (과세표준 × ${a.propertyPercent}% × 0.4%) ÷ (공시가격 × ${a.propertyPercent}%에 재산세 표준세율을 적용한 세액)`,
      },
      {
        label: '⑧ 세액공제율',
        value: `${appliedPercent}%`,
        note: one
          ? `연령 ${agePercent}% + ${used === 'holding' ? `보유기간 ${holdingPercent}% (거주기간 ${residencePercent}%보다 큼)` : used === 'residence' ? `거주기간 ${residencePercent}% (보유기간 ${holdingPercent}%보다 큼)` : used === 'same' ? `거주·보유기간 ${longer}%` : '거주·보유기간 0%'}${agePercent + longer > CREDIT_PERCENT_CAP_2027 ? ' · 합계 80%까지만 적용' : ''}`
          : '1세대 1주택자에게만 적용합니다 (법 제9조 제5항)',
      },
      {
        label: '⑨ 세액공제액',
        value: minus(credit),
        note: beforeAmountCap > credit ? `계산한 공제액 ${won(beforeAmountCap)} 중 2027년 한도 800만원까지만 공제 (법 제9조 제5항 단서)` : '재산세 공제 후 세액 × 세액공제율 · 2027년 한도 800만원',
      },
      {
        label: '⑩ 세부담 상한 초과액',
        value: excluded > 0 ? `−${won(excluded)}` : limit === null ? '검토 안 함' : '없음',
        note: limit === null ? '직전년도 총세액상당액을 입력하지 않았습니다 (법 제10조)' : `직전년도 총세액상당액의 150%(${won(limit)})와 올해 재산세·종부세 합계(${won(levied + afterCredits)})를 비교`,
      },
      { label: '⑪ 전자고지 세액공제', value: '없음', note: '2027년 1월 1일부터 폐지되었습니다 (조세특례제한법 제104조의8 제5항·제6항 삭제)' },
      { label: '⑫ 종합부동산세', value: won(comprehensiveTax), note: '10원 미만 버림' },
      { label: '⑬ 농어촌특별세', value: won(ruralTax), note: '종합부동산세 × 20%, 10원 미만 버림 (농어촌특별세법 제5조 제1항 제8호)' },
      { label: '⑭ 합계', value: won(total), note: belowNoticeMinimum ? `세액 합계(${won(subtotal)})가 1만원 미만이어서 고지하지 않습니다 (국세기본법 제83조)` : '종합부동산세 + 농어촌특별세' },
    )
  }

  return {
    publishedPrice: price, threshold, liable, basicDeduction, afterDeduction, fairMarketPercent: a.fairMarketPercent, taxBase, grossTax,
    propertyTax: { ratioPercent: a.propertyPercent, levied, estimated, credit: propertyCredit },
    calculatedTax,
    credit: { agePercent, residencePercent, holdingPercent, used, appliedPercent, percentCapped: agePercent + longer > CREDIT_PERCENT_CAP_2027, beforeAmountCap, amountCapped: beforeAmountCap > credit, amount: credit },
    afterCredits,
    burdenCap: { checked: a.prevYearTotalTax !== null, limit, excluded },
    comprehensiveTax, ruralTax, belowNoticeMinimum, total, steps,
  }
}

/** 보유기간·거주기간 오류. 화면과 계산 함수가 같은 규칙을 쓴다. */
export function periodError2027(holdingYears: number | null | undefined, residenceYears: number | null | undefined): string | null {
  if (residenceYears === null || residenceYears === undefined) return null
  if (holdingYears === null || holdingYears === undefined) return residenceYears === 0 ? null : '거주기간을 넣으려면 보유기간도 입력해 주세요'
  return residenceYears > holdingYears ? `거주기간은 보유기간(${holdingYears}년)보다 길 수 없습니다` : null
}

const isWholeAmount = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0

function personErrors(p: Person2027, who: string): string[] {
  const errors: string[] = []
  if (typeof p.resident !== 'boolean') errors.push(`${who} 거주 여부를 선택해 주세요.`)
  for (const [label, v] of [['나이는', p.age], ['보유기간은', p.holdingYears], ['거주기간은', p.residenceYears]] as const) {
    if (v !== null && v !== undefined && (!Number.isSafeInteger(v) || v < 0 || v > 130)) errors.push(`${who} ${label} 0부터 130까지의 정수여야 합니다.`)
  }
  if (errors.length === 0) {
    const period = periodError2027(p.holdingYears, p.residenceYears)
    if (period) errors.push(`${who} ${period}.`)
  }
  if (p.prevYearTotalTax !== null && p.prevYearTotalTax !== undefined && !isWholeAmount(p.prevYearTotalTax)) errors.push(`${who} 직전년도 총세액상당액은 0 이상의 정수여야 합니다.`)
  return errors
}

/** 재산세 공정시장가액비율(%). 특례 구간은 지분이 아니라 주택 전체 공시가격으로 정한다. */
export function propertyPercent2027(singleHome: boolean, housePrice: number, assumeExtended: boolean): number {
  if (!singleHome || !(assumeExtended || PROPERTY_SINGLE_HOME_RATIO_2027_ENACTED)) return 60
  return housePrice <= 300_000_000 ? 43 : housePrice <= 600_000_000 ? 44 : 45
}

export function calculateCret2027(input: Cret2027Input): Cret2027Result {
  const errors: string[] = []
  const price = input.publishedPrice
  if (!isWholeAmount(price)) errors.push('공시가격 합계를 0 이상의 정수로 입력해 주세요.')

  const joint = input.ownership === 'spouseJoint'
  const general = input.ownership === 'general'
  const perMillion = joint ? Math.round((input.ownershipPercent ?? 50) * 10_000) : MILLION
  if (joint && !(perMillion > 0 && perMillion < MILLION)) errors.push('지분율은 0보다 크고 100보다 작아야 합니다.')

  const houseCount = general ? (input.houseCount ?? 2) : 1
  if (!Number.isSafeInteger(houseCount) || houseCount < 1 || houseCount > 100) errors.push('주택 수는 1부터 100까지의 정수여야 합니다.')

  const residenceHousePrice = general ? (input.residenceHousePrice ?? 0) : 0
  if (general && (!isWholeAmount(residenceHousePrice) || (isWholeAmount(price) && residenceHousePrice > price))) {
    errors.push('거주하는 주택의 공시가격은 공시가격 합계보다 클 수 없습니다.')
  }

  const decreed = FAIR_MARKET_2027.decreedPercent
  const fairMarketPercent = decreed ?? input.fairMarketPercent ?? FAIR_MARKET_2027.assumedPercent
  if (!Number.isSafeInteger(fairMarketPercent) || fairMarketPercent < FAIR_MARKET_2027.legalMinPercent || fairMarketPercent > FAIR_MARKET_2027.legalMaxPercent) {
    errors.push(`공정시장가액비율은 법률이 정한 ${FAIR_MARKET_2027.legalMinPercent}%부터 ${FAIR_MARKET_2027.legalMaxPercent}%까지의 정수여야 합니다.`)
  }

  const paid = input.propertyTaxPaid ?? null
  if (paid !== null && !isWholeAmount(paid)) errors.push('부과된 재산세는 0 이상의 정수여야 합니다.')
  const prevSpecial = input.prevYearTotalTaxSpecial ?? null
  if (prevSpecial !== null && !isWholeAmount(prevSpecial)) errors.push('특례 기준 직전년도 총세액상당액은 0 이상의 정수여야 합니다.')

  const spouse = input.spouse ?? null
  errors.push(...personErrors(input.self, '본인'))
  if (joint) {
    if (spouse) errors.push(...personErrors(spouse, '배우자'))
    else errors.push('배우자의 거주 여부를 선택해 주세요.')
  }
  if (errors.length > 0) return { ok: false, errors }

  const singleHome = input.ownership === 'oneHouse' || (joint && input.householdSingleHome !== false)
  const common = {
    housePrice: price,
    houseCount,
    fairMarketPercent,
    propertyPercent: propertyPercent2027(singleHome, price, input.assumeSingleHomePropertyRatio === true),
    propertyTaxPaid: paid,
  }

  if (!joint) {
    const self = calculatePerson({
      ...common, shareScaled: B(price) * B(MILLION), perMillion: MILLION, kind: general ? 'general' : 'oneHouse',
      resident: input.self.resident, residenceScaled: B(residenceHousePrice) * B(MILLION), person: input.self, prevYearTotalTax: input.self.prevYearTotalTax ?? null,
    })
    return { ok: true, self, spouse: null, separateTotal: self.total, special: null }
  }

  const mate = spouse as Person2027
  const each = (person: Person2027, share: number): Taxpayer2027 => {
    const shareScaled = B(price) * B(share)
    return calculatePerson({
      ...common, shareScaled, perMillion: share, kind: singleHome ? 'joint' : 'general', resident: person.resident,
      // 세대원이 다른 주택을 가진 공동명의는 제4호를 쓴다. 이 사람 몫은 이 주택뿐이므로 거주하면 전액이 거주주택가액이다.
      residenceScaled: person.resident ? shareScaled : ZERO, person, prevYearTotalTax: person.prevYearTotalTax ?? null,
    })
  }
  const self = each(input.self, perMillion)
  const other = each(mate, MILLION - perMillion)

  const whole = (person: Person2027): Special2027 => {
    const args: PersonArgs = {
      ...common, shareScaled: B(price) * B(MILLION), perMillion: MILLION, kind: 'oneHouse', resident: person.resident,
      residenceScaled: ZERO, person, prevYearTotalTax: prevSpecial, wholeHouse: true,
    }
    const result = calculatePerson(args)
    if (result.liable) return { result, thresholdUnclear: false }
    const open = calculatePerson({ ...args, ignoreThreshold: true })
    return open.total > 0 ? { result: open, thresholdUnclear: true } : { result, thresholdUnclear: false }
  }

  return {
    ok: true,
    self,
    spouse: other,
    separateTotal: self.total + other.total,
    special: singleHome ? { self: whole(input.self), spouse: whole(mate) } : null,
  }
}

/**
 * 공동명의 1주택에서 신청했을 때 비교 대상이 되는 가장 적은 세액.
 * 법 제10조의2 제2항은 세무서장이 적은 금액으로 결정해 "부과할 수 있다"고 정하므로 자동으로 적용되는 금액이 아니다.
 * 특례의 납세의무 기준이 불분명해 비교할 수 없으면 null.
 */
export function lowerOption2027(r: Cret2027Success): { total: number; option: 'separate' | 'self' | 'spouse' } | null {
  if (!r.special) return null
  if (r.separateTotal === 0) return { total: 0, option: 'separate' }
  if (r.special.self.thresholdUnclear || r.special.spouse.thresholdUnclear) return null
  let best: { total: number; option: 'separate' | 'self' | 'spouse' } = { total: r.separateTotal, option: 'separate' }
  if (r.special.self.result.total < best.total) best = { total: r.special.self.result.total, option: 'self' }
  if (r.special.spouse.result.total < best.total) best = { total: r.special.spouse.result.total, option: 'spouse' }
  return best
}
