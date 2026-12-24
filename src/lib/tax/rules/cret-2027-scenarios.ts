// 2027년 종합부동산세: 화면 입력(문자열)을 읽고, 거주 여부를 모르면 경우를 나눠 계산한다.
import { amountError, amountValue } from '../../utils/amount.ts'
import { FAIR_MARKET_2027, PROPERTY_SINGLE_HOME_RATIO_2027_ENACTED } from '../config/verified/cret-2027.ts'
import {
  calculateCret2027,
  periodError2027,
  type Cret2027Input,
  type Cret2027Success,
  type Ownership2027,
  type Person2027,
} from './comprehensive-real-estate-2027.ts'

export type ResidenceAnswer = 'unknown' | 'yes' | 'no'

export interface Cret2027Form {
  ownership: Ownership2027
  publishedPrice: string
  ownershipPercent: string
  householdSingleHome: boolean
  houseCount: string
  residence: ResidenceAnswer
  spouseResidence: ResidenceAnswer
  residenceHousePrice: string
  age: string
  holdingYears: string
  residenceYears: string
  spouseAge: string
  spouseHoldingYears: string
  spouseResidenceYears: string
  propertyTaxPaid: string
  prevYearTotalTax: string
  spousePrevYearTotalTax: string
  prevYearTotalTaxSpecial: string
  fairMarketPercent: string
}

export const EMPTY_CRET_2027_FORM: Cret2027Form = {
  ownership: 'oneHouse',
  publishedPrice: '',
  ownershipPercent: '50',
  householdSingleHome: true,
  houseCount: '2',
  residence: 'unknown',
  spouseResidence: 'unknown',
  residenceHousePrice: '',
  age: '',
  holdingYears: '',
  residenceYears: '',
  spouseAge: '',
  spouseHoldingYears: '',
  spouseResidenceYears: '',
  propertyTaxPaid: '',
  prevYearTotalTax: '',
  spousePrevYearTotalTax: '',
  prevYearTotalTaxSpecial: '',
  fairMarketPercent: String(FAIR_MARKET_2027.assumedPercent),
}

const AMOUNT_FIELDS = ['publishedPrice', 'residenceHousePrice', 'propertyTaxPaid', 'prevYearTotalTax', 'spousePrevYearTotalTax', 'prevYearTotalTaxSpecial'] as const
export type Cret2027Errors = Partial<Record<keyof Cret2027Form, string>>

function yearsError(text: string): string | null {
  const raw = text.trim()
  if (raw === '') return null
  if (!/^\d+$/.test(raw)) return '채운 햇수를 0 이상의 정수로 입력해 주세요'
  return Number(raw) > 130 ? '130 이하로 입력해 주세요' : null
}
const whole = (text: string) => (text.trim() === '' ? null : Number(text))
const amount = (text: string) => (text.trim() === '' ? null : amountValue(text))

/** 화면에 보이는 입력칸만 검사한다. 숨은 칸의 값은 계산에도 쓰지 않는다. */
export function cret2027Errors(f: Cret2027Form): Cret2027Errors {
  const e: Cret2027Errors = {}
  const joint = f.ownership === 'spouseJoint'
  const general = f.ownership === 'general'
  const special = joint && f.householdSingleHome
  const visible: Record<(typeof AMOUNT_FIELDS)[number], boolean> = {
    publishedPrice: true,
    residenceHousePrice: general && f.residence !== 'no',
    propertyTaxPaid: true,
    prevYearTotalTax: true,
    spousePrevYearTotalTax: joint,
    prevYearTotalTaxSpecial: special,
  }
  for (const key of AMOUNT_FIELDS) {
    const message = visible[key] ? amountError(f[key]) : null
    if (message) e[key] = message
  }
  if (joint) {
    const raw = f.ownershipPercent.trim()
    if (!/^\d+(\.\d{1,4})?$/.test(raw)) e.ownershipPercent = '지분율을 숫자로 입력해 주세요 (소수 넷째 자리까지)'
    else if (Number(raw) <= 0 || Number(raw) >= 100) e.ownershipPercent = '지분율은 0보다 크고 100보다 작아야 합니다'
  }
  if (general) {
    if (!/^\d+$/.test(f.houseCount.trim()) || Number(f.houseCount) < 1 || Number(f.houseCount) > 100) e.houseCount = '주택 수는 1부터 100까지의 정수로 입력해 주세요'
    if (!e.residenceHousePrice && !e.publishedPrice && f.residence !== 'no' && amountValue(f.residenceHousePrice) > amountValue(f.publishedPrice) && f.publishedPrice !== '') {
      e.residenceHousePrice = '공시가격 합계보다 클 수 없습니다'
    }
  }
  if (FAIR_MARKET_2027.decreedPercent === null) {
    const raw = f.fairMarketPercent.trim()
    const n = Number(raw)
    if (!/^\d+$/.test(raw) || n < FAIR_MARKET_2027.legalMinPercent || n > FAIR_MARKET_2027.legalMaxPercent) {
      e.fairMarketPercent = `법률이 정한 ${FAIR_MARKET_2027.legalMinPercent}~${FAIR_MARKET_2027.legalMaxPercent} 사이의 정수로 입력해 주세요`
    }
  }
  const people: [keyof Cret2027Form, keyof Cret2027Form, keyof Cret2027Form][] = []
  if (f.ownership === 'oneHouse' || special) people.push(['age', 'holdingYears', 'residenceYears'])
  if (special) people.push(['spouseAge', 'spouseHoldingYears', 'spouseResidenceYears'])
  for (const [ageKey, holdKey, liveKey] of people) {
    for (const key of [ageKey, holdKey, liveKey]) {
      const message = yearsError(f[key] as string)
      if (message) e[key] = message
    }
    if (!e[holdKey] && !e[liveKey]) {
      const message = periodError2027(whole(f[holdKey] as string), whole(f[liveKey] as string))
      if (message) e[liveKey] = message
    }
  }
  return e
}

export interface Cret2027Scenario {
  /** 경우를 나누지 않았으면 null */
  label: string | null
  result: Cret2027Success
  /** 재산세 1주택 비율 43~45%가 2027년에도 이어질 때. 해당 없으면 null */
  extended: Cret2027Success | null
}

/** 무엇을 더 넣어야 하는지. 계산할 수 있으면 null */
export function cret2027Missing(f: Cret2027Form): string | null {
  if (amountValue(f.publishedPrice) <= 0) return '주택 공시가격을 입력하면 계산됩니다'
  if (f.ownership === 'general' && f.residence === 'yes' && f.residenceHousePrice.trim() === '') return '거주하는 주택의 공시가격을 입력하면 계산됩니다'
  return null
}

/** 입력이 유효할 때만 결과를 낸다. 오류나 빠진 값이 있으면 null 이라 이전 결과가 남지 않는다. */
export function cret2027Scenarios(f: Cret2027Form): Cret2027Scenario[] | null {
  if (Object.keys(cret2027Errors(f)).length > 0 || cret2027Missing(f) !== null) return null
  const joint = f.ownership === 'spouseJoint'
  const general = f.ownership === 'general'
  const credits = f.ownership === 'oneHouse' || (joint && f.householdSingleHome)
  const price = amountValue(f.publishedPrice)

  const person = (resident: boolean, spouse: boolean): Person2027 => ({
    resident,
    age: credits ? whole(spouse ? f.spouseAge : f.age) : null,
    holdingYears: credits ? whole(spouse ? f.spouseHoldingYears : f.holdingYears) : null,
    residenceYears: credits ? whole(spouse ? f.spouseResidenceYears : f.residenceYears) : null,
    prevYearTotalTax: amount(spouse ? f.spousePrevYearTotalTax : f.prevYearTotalTax),
  })
  const base = (self: boolean, spouse: boolean): Cret2027Input => ({
    ownership: f.ownership,
    publishedPrice: price,
    ownershipPercent: joint ? Number(f.ownershipPercent) : undefined,
    householdSingleHome: f.householdSingleHome,
    houseCount: general ? Number(f.houseCount) : 1,
    // 거주하는 주택이 있는지만 모를 때: 가액을 넣었으면 그 값으로, 아니면 공제가 가장 큰 경우로 본다.
    residenceHousePrice: general && self ? (amount(f.residenceHousePrice) ?? price) : 0,
    self: person(self, false),
    spouse: joint ? person(spouse, true) : undefined,
    propertyTaxPaid: amount(f.propertyTaxPaid),
    prevYearTotalTaxSpecial: joint && f.householdSingleHome ? amount(f.prevYearTotalTaxSpecial) : null,
    fairMarketPercent: Number(f.fairMarketPercent),
  })

  const answers = (a: ResidenceAnswer) => (a === 'unknown' ? [true, false] : [a === 'yes'])
  const out: Cret2027Scenario[] = []
  for (const self of answers(f.residence)) {
    for (const spouse of joint ? answers(f.spouseResidence) : [false]) {
      const input = base(self, spouse)
      const result = calculateCret2027(input)
      if (!result.ok) return null
      const extended = credits && !PROPERTY_SINGLE_HOME_RATIO_2027_ENACTED ? calculateCret2027({ ...input, assumeSingleHomePropertyRatio: true }) : null
      const parts: string[] = []
      if (general && f.residence === 'unknown') {
        parts.push(!self ? '거주하는 주택이 없는 경우 (공제 4억원)' : f.residenceHousePrice.trim() !== '' ? '입력한 주택에 거주하는 경우' : '합계 전부가 거주주택일 때 (공제가 가장 큰 9억원)')
      } else {
        if (f.residence === 'unknown') parts.push(`${joint ? '본인이 ' : ''}${self ? '거주하는 경우' : '거주하지 않는 경우'}`)
        if (joint && f.spouseResidence === 'unknown') parts.push(`배우자가 ${spouse ? '거주하는 경우' : '거주하지 않는 경우'}`)
      }
      out.push({ label: parts.length > 0 ? parts.join(' · ') : null, result, extended: extended && extended.ok ? extended : null })
    }
  }
  return out
}

/** 2026년 입력 가운데 2027년에도 뜻이 같은 것만 옮긴다. 재산세·직전년도 세액·거주 여부는 옮기지 않는다. */
export function cret2027FormFrom2026(v: {
  publishedPrice: string; ownershipType: 'sole' | 'spouseJoint'; ownershipPercent: string; householdSingleHome: boolean
  isOneHouse: boolean; houseCount: string; age: string; holdingYears: string
}): Cret2027Form {
  const next = (text: string) => (/^\d+$/.test(text.trim()) ? String(Number(text) + 1) : '')
  return {
    ...EMPTY_CRET_2027_FORM,
    ownership: v.ownershipType === 'spouseJoint' ? 'spouseJoint' : v.isOneHouse ? 'oneHouse' : 'general',
    publishedPrice: v.publishedPrice,
    ownershipPercent: v.ownershipPercent,
    householdSingleHome: v.householdSingleHome && Number(v.houseCount) === 1,
    houseCount: v.ownershipType === 'sole' && !v.isOneHouse ? v.houseCount : EMPTY_CRET_2027_FORM.houseCount,
    age: next(v.age),
    holdingYears: next(v.holdingYears),
  }
}
