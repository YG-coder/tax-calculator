// src/app/tax-free-income-calculator/TaxFreeIncomeClient.tsx
'use client'

import { useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import RelatedCalculators from '@/components/RelatedCalculators'
import SourceNote from '@/components/SourceNote'
import Won from '@/components/Won'
import {
  TAX_FREE_YEARS,
  calculateProductionExemption,
  childcareBirthFrom,
  childcareExemption,
  isProductionEligible,
  isTaxFreeYear,
} from '@/lib/tax/rules/tax-free-income'
import { todayInSeoul } from '@/lib/tax/rules/freelancer'
import {
  PRODUCTION_RULES_VERIFIED_AT,
  PRODUCTION_AMENDMENT_URL,
  productionRulesForYear,
} from '@/lib/tax/config/verified/production-exemption'
import { requiredAmountError, amountError, amountValue, formatAmount } from '@/lib/utils/amount'
import { subscribeSeoulDay } from '@/lib/utils/seoul-day'

function fmt(n: number) { return Math.round(n).toLocaleString('ko-KR') }

// 휴대폰에서 글자를 150~200%로 키운 화면(폭 19em 이하)에만 여백과 글자를 줄인다. em 기준이라 글자 100%에서는 적용되지 않는다.
const pageClass = '[@media(max-width:19em)]:px-2'
const cardClass = '[@media(max-width:19em)]:px-2'
const inputClass = 'calc-input pr-8 [@media(max-width:19em)]:px-1.5 [@media(max-width:19em)]:text-[min(1rem,7vw)]'
const unitClass =
  'pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 [@media(max-width:19em)]:static [@media(max-width:19em)]:block [@media(max-width:19em)]:translate-y-0 [@media(max-width:19em)]:text-right'
const choiceClass = 'min-w-0 flex-1 py-2 rounded-xl text-sm font-semibold border transition-all [@media(max-width:19em)]:text-[min(0.875rem,7vw)]'

/** "2027-01-01" → "2027년 1월 1일" */
function fmtDate(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return `${y}년 ${m}월 ${d}일`
}

/* ────────────────────────────────────────────────────────────
   2026년·2027년 근로소득 비과세 한도 (국가법령정보센터 기준, 2026-12-24 확인)
   · 식대                    : 월 20만원 (소득세법 §12 제3호러목)
   · 자가운전보조금          : 월 20만원 (소득령 §12)
   · 출산·보육수당(6세 이하) : 자녀 1인당 월 20만원, 2027년 지급분부터 위탁아동 포함 (소득세법 §12 제3호머목)
   · 연구보조비·연구활동비   : 월 20만원 (소득령 §12)
   · 국외근로소득            : 일반 월 100만원 / 원양어업·외항선박·해외건설현장 월 500만원 (소득령 §16)
   · 생산직 연장·야간·휴일   : 연 240만원, 월정액급여 260만원 이하 + 직전연도 총급여 3,700만원 이하 (소득령 §17)
   ──────────────────────────────────────────────────────────── */
const CAP = {
  MEAL: 200_000,
  CAR: 200_000,
  RESEARCH: 200_000,
  OVERSEAS_GENERAL: 1_000_000,
  OVERSEAS_SPECIAL: 5_000_000,
} as const

type Row = {
  key: string
  label: string
  paid: number        // 월 지급액
  free: number        // 월 비과세 인정액
  eligible: boolean   // 요건 충족 여부
  note: string        // 요건/상태 설명
}

/** 지급 연도마다 달라지는 생산직 입력값. 다른 해의 값을 대신 쓰지 않도록 연도별로 따로 둔다. */
type ProductionYearInput = {
  prevSalary: string // 직전연도 총급여
  ytdFree: string    // 그해 이번 달 직전까지 적용받은 비과세 초과근로수당
}
const EMPTY_PRODUCTION_YEAR: ProductionYearInput = { prevSalary: '', ytdFree: '' }

/** @param initialDate 서버가 정한 한국시간 오늘. 정적 HTML과 첫 렌더가 같은 값을 쓴다. */
export default function TaxFreeIncomeCalculatorPage({ initialDate = todayInSeoul() }: { initialDate?: string } = {}) {
  // 지급 연도. null 이면 자동(한국시간 올해를 따라감), 값이 있으면 직접 고른 연도를 유지한다.
  const today = useSyncExternalStore(subscribeSeoulDay, () => todayInSeoul(), () => initialDate)
  const thisYear = Number(today.slice(0, 4))
  const [chosenYear, setChosenYear] = useState<number | null>(null)
  const year = chosenYear ?? thisYear
  // 확인하지 않은 연도에는 다른 해의 기준을 대신 적용하지 않는다.
  const supported = isTaxFreeYear(year)
  // 결과를 내지 않는 연도에서도 본문 설명은 마지막으로 확인한 연도를 보여 준다.
  const shownYear = supported ? year : TAX_FREE_YEARS[TAX_FREE_YEARS.length - 1]
  const productionRules = productionRulesForYear(shownYear)
  const fosterIncluded = shownYear >= 2027

  // 과세 기본급
  const [base, setBase] = useState('')

  // 식대
  const [meal, setMeal] = useState('')
  const [mealNoMeals, setMealNoMeals] = useState(false)

  // 자가운전보조금
  const [car, setCar] = useState('')
  const [carOwn, setCarOwn] = useState(false)
  const [carWork, setCarWork] = useState(false)
  const [carNoTravel, setCarNoTravel] = useState(false)

  // 출산·보육수당
  const [childcare, setChildcare] = useState('')
  const [childCount, setChildCount] = useState('0')
  const [fosterCount, setFosterCount] = useState('0')

  // 연구보조비
  const [research, setResearch] = useState('')
  const [researchEligible, setResearchEligible] = useState(false)

  // 국외근로소득
  const [overseas, setOverseas] = useState('')
  const [overseasType, setOverseasType] = useState<'none' | 'general' | 'special'>('none')

  // 생산직 초과근로수당
  const [production, setProduction] = useState('')
  const [prodIsProduction, setProdIsProduction] = useState(false)
  const [prodFixedPay, setProdFixedPay] = useState('')
  const [prodByYear, setProdByYear] = useState<Record<number, ProductionYearInput>>({})
  const { prevSalary: prodPrevSalary, ytdFree: prodYtdFree } = prodByYear[shownYear] ?? EMPTY_PRODUCTION_YEAR
  const setProdThisYear = (patch: Partial<ProductionYearInput>) =>
    setProdByYear((all) => ({ ...all, [shownYear]: { ...(all[shownYear] ?? EMPTY_PRODUCTION_YEAR), ...patch } }))

  // 기타 비과세
  const [other, setOther] = useState('')
  const [otherConfirm, setOtherConfirm] = useState(false)

  // ── 숫자 변환
  const baseN = amountValue(base)
  const mealN = amountValue(meal)
  const carN = amountValue(car)
  const childcareN = amountValue(childcare)
  const childN = Math.max(0, Number(childCount) || 0)
  const fosterN = fosterIncluded ? Math.max(0, Number(fosterCount) || 0) : 0
  const researchN = amountValue(research)
  const overseasN = amountValue(overseas)
  const productionN = amountValue(production)
  const prodFixedN = amountValue(prodFixedPay)
  const prodPrevN = amountValue(prodPrevSalary)
  const prodYtdFreeN = prodIsProduction ? amountValue(prodYtdFree) : 0
  const otherN = amountValue(other)

  // ── 항목별 비과세 판정 (월 기준)
  const carOk = carOwn && carWork && carNoTravel
  const overseasCap =
    overseasType === 'general' ? CAP.OVERSEAS_GENERAL
      : overseasType === 'special' ? CAP.OVERSEAS_SPECIAL
        : 0
  const prodFixedProvided = prodFixedPay.trim() !== '' && amountError(prodFixedPay) === null
  const prodPrevProvided = prodPrevSalary.trim() !== '' && amountError(prodPrevSalary) === null
  const prodOk = isProductionEligible({
    year,
    relevantOccupation: prodIsProduction,
    fixedMonthlyPay: prodFixedProvided ? prodFixedN : null,
    previousYearSalary: prodPrevProvided ? prodPrevN : null,
  })

  const {
    remainingAnnualLimit: prodRemainingCap,
    monthlyExemption: prodMonthlyFree,
    annualExemption: annualProdFree,
  } = calculateProductionExemption({
    monthlyPaid: productionN,
    eligible: prodOk,
    usedThisYear: prodYtdFreeN,
  })

  const childcareResult = childcareExemption({ year, monthlyPaid: childcareN, children: childN, fosterChildren: fosterN })
  const childcareWho = [childN > 0 && `자녀 ${childN}명`, fosterN > 0 && `위탁아동 ${fosterN}명`].filter(Boolean).join('·')

  const rows: Row[] = [
    {
      key: 'meal',
      label: '식대',
      paid: mealN,
      free: mealNoMeals ? Math.min(mealN, CAP.MEAL) : 0,
      eligible: mealNoMeals,
      note: !mealNoMeals
        ? '현물 식사 미제공 요건 미확인 → 전액 과세'
        : mealN > CAP.MEAL ? `월 20만원 초과분 ${fmt(mealN - CAP.MEAL)}원 과세` : '월 20만원 한도 내 비과세',
    },
    {
      key: 'car',
      label: '자가운전보조금',
      paid: carN,
      free: carOk ? Math.min(carN, CAP.CAR) : 0,
      eligible: carOk,
      note: !carOk
        ? '본인 차량·업무용·여비 미수령 요건 미충족 → 전액 과세'
        : carN > CAP.CAR ? `월 20만원 초과분 ${fmt(carN - CAP.CAR)}원 과세` : '월 20만원 한도 내 비과세',
    },
    {
      key: 'childcare',
      label: '출산·보육수당',
      paid: childcareN,
      free: childcareResult.monthlyExemption,
      eligible: childcareResult.eligibleChildren > 0,
      note: childcareResult.eligibleChildren === 0
        ? `6세 이하 자녀${fosterIncluded ? '·위탁아동' : ''} 0명 → 비과세 불가`
        : childcareN > childcareResult.monthlyLimit
          ? fosterN > 0
            ? `${childcareWho} 기준 월 ${fmt(childcareResult.monthlyLimit)}원 한도 초과분 과세`
            : `자녀 ${childN}명 × 월 20만원 초과분 과세`
          : `${childcareWho} 기준 월 ${fmt(childcareResult.monthlyLimit)}원 한도 내 비과세`,
    },
    {
      key: 'research',
      label: '연구보조비·연구활동비',
      paid: researchN,
      free: researchEligible ? Math.min(researchN, CAP.RESEARCH) : 0,
      eligible: researchEligible,
      note: !researchEligible
        ? '교원·연구원 등 대상 요건 미확인 → 전액 과세'
        : researchN > CAP.RESEARCH ? `월 20만원 초과분 ${fmt(researchN - CAP.RESEARCH)}원 과세` : '월 20만원 한도 내 비과세',
    },
    {
      key: 'overseas',
      label: '국외근로소득',
      paid: overseasN,
      free: Math.min(overseasN, overseasCap),
      eligible: overseasType !== 'none',
      note: overseasType === 'none'
        ? '국외근무 아님 → 과세'
        : overseasN > overseasCap
          ? `한도(월 ${fmt(overseasCap)}원) 초과분 과세`
          : `${overseasType === 'special' ? '건설·해운 등 월 500만원' : '일반 월 100만원'} 한도 내 비과세`,
    },
    {
      key: 'production',
      label: '생산직 초과근로수당',
      paid: productionN,
      free: prodMonthlyFree,
      eligible: prodOk,
      note: !prodIsProduction
        ? '생산직 아님 → 과세'
        : !prodFixedProvided
          ? '월정액급여 입력 필요 → 과세 처리'
          : productionRules && prodFixedN > productionRules.fixedMonthlyPayLimit
            ? '월정액급여 260만원 이하 요건 미충족 → 과세'
            : !prodPrevProvided
              ? '직전연도 총급여 입력 필요 → 과세 처리'
              : productionRules && prodPrevN > productionRules.previousYearSalaryLimit
                ? '직전연도 총급여 3,700만원 이하 요건 미충족 → 과세'
                : prodRemainingCap === 0
                  ? `${shownYear}년 연 한도 240만원 소진 → 이번 달 전액 과세`
                  : productionN > prodRemainingCap
                    ? `잔여 연한도 ${fmt(prodRemainingCap)}원까지 비과세, 초과분 ${fmt(productionN - prodRemainingCap)}원 과세`
                    : `연 240만원 한도 내 비과세 (적용 후 잔여 ${fmt(prodRemainingCap - prodMonthlyFree)}원)`,
    },
    {
      key: 'other',
      label: '기타 비과세 급여',
      paid: otherN,
      free: otherConfirm ? otherN : 0,
      eligible: otherConfirm,
      note: !otherConfirm
        ? '비과세 요건 충족 확인 필요 → 과세 처리'
        : '요건 충족 확인됨 (사용자 입력 기준)',
    },
  ]

  // ── 합계
  const monthlyGross = baseN + rows.reduce((s, r) => s + r.paid, 0)
  const monthlyFree = rows.reduce((s, r) => s + r.free, 0)
  const monthlyTaxable = monthlyGross - monthlyFree

  const annualGross = monthlyGross * 12
  // 연간 지급총액과 같은 월×12 가정. 생산직 수당에는 별도로 연간 한도를 적용한다.
  const annualFree = (monthlyFree - prodMonthlyFree) * 12 + annualProdFree
  const annualTaxable = annualGross - annualFree

  const missingYearInputs = [
    prodPrevSalary.trim() === '' && `직전연도(${shownYear - 1}년) 총급여`,
    prodYtdFree.trim() === '' && `${shownYear}년 누적 비과세액`,
  ].filter(Boolean).join(', ')
  const missingProduction = prodIsProduction && [prodFixedPay, prodPrevSalary, prodYtdFree].some((value) => value.trim() === '')
  const hasError = (prodIsProduction && [prodFixedPay, prodPrevSalary, prodYtdFree].some(value => requiredAmountError(value) !== null)) || [base, meal, car, childcare, research, overseas, production, other,
    ...(prodIsProduction ? [prodFixedPay, prodPrevSalary, prodYtdFree] : []),
  ].some((value) => amountError(value) !== null)
  const hasValue = supported && monthlyGross > 0 && !hasError

  return (
    <main className={`w-full min-w-0 max-w-3xl mx-auto px-4 py-10 ${pageClass}`}>
      <h1 className="text-3xl font-bold mb-2">근로소득 비과세 계산기</h1>
      <p className="text-slate-500 mb-6">
        식대·자가운전보조금·출산·보육수당 등 비과세 급여를 반영해 월·연 과세대상 급여를 계산합니다 · {shownYear}년 지급분 기준 · 참고용
      </p>

      {/* ── 입력 ─────────────────────────────────────────── */}
      <div className={`calc-card p-6 space-y-6 ${cardClass}`}>
        <div role="group" aria-labelledby="pay-year-label">
          <p id="pay-year-label" className="calc-label">급여를 받는 해</p>
          <div className="flex gap-2 [@media(max-width:19em)]:gap-0.5">
            {TAX_FREE_YEARS.map((y) => (
              <button key={y} type="button" aria-pressed={year === y} onClick={() => setChosenYear(y)}
                className={`${choiceClass} ${
                  year === y
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300'
                }`}>{y}년</button>
            ))}
          </div>
          <label className="mt-1 flex w-fit items-center gap-2 py-1 text-xs font-medium text-slate-700">
            <input type="checkbox" id="autoYear" checked={chosenYear === null}
              onChange={(e) => setChosenYear(e.target.checked ? null : year)}
              className="h-4 w-4 shrink-0 accent-blue-600" />
            올해로 자동 설정
          </label>
          {!supported && (
            <p id="pay-year-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">
              {year}년 비과세 기준은 아직 확인하지 않아 계산하지 않습니다. {TAX_FREE_YEARS.join('년이나 ')}년을 선택하면 그해 기준으로 계산합니다.
            </p>
          )}
          <p className="calc-hint">생산직 항목의 직전연도 총급여와 누적 비과세액은 연도별로 따로 입력합니다. 나머지 금액은 연도를 바꿔도 그대로 둡니다. 2026년에 일하고 2027년에 받는 급여는 자녀 나이와 생산직 요건을 일한 해로 따질 수 있으니 회사에 확인하세요.</p>
        </div>

        <div className="border-t border-slate-100 pt-5">
          <label htmlFor="base" className="calc-label">월 기본급 및 과세 수당 <span className="text-red-400">*</span></label>
          <div className="relative">
            <input type="text" inputMode="numeric" pattern="[0-9,]*" id="base" value={formatAmount(base)}
              onChange={(e) => setBase(e.target.value)}
              aria-invalid={amountError(base) !== null}
              aria-describedby={amountError(base) ? 'base-error' : undefined}
              placeholder="예: 3,000,000" className={inputClass} />
            <span className={`${unitClass} text-sm`}>원</span>
          </div>
          {amountError(base) && (
            <p id="base-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">{amountError(base)}</p>
          )}
          <p className="calc-hint">비과세 항목을 뺀, 과세되는 급여(기본급·직책수당 등)를 입력하세요</p>
        </div>

        {/* 식대 */}
        <div className="border-t border-slate-100 pt-5">
          <label htmlFor="meal" className="calc-label">식대 <span className="text-slate-500 font-normal">(월 20만원 한도)</span></label>
          <div className="relative">
            <input type="text" inputMode="numeric" pattern="[0-9,]*" id="meal" value={formatAmount(meal)}
              onChange={(e) => setMeal(e.target.value)}
              aria-invalid={amountError(meal) !== null}
              aria-describedby={amountError(meal) ? 'meal-error' : undefined}
              placeholder="예: 200,000" className={inputClass} />
            <span className={`${unitClass} text-sm`}>원</span>
          </div>
          {amountError(meal) && (
            <p id="meal-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">{amountError(meal)}</p>
          )}
          <label className="flex items-start gap-2 mt-2 cursor-pointer">
            <input type="checkbox" checked={mealNoMeals} onChange={(e) => setMealNoMeals(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
            <span className="text-xs text-slate-500">회사에서 현물 식사(구내식당 등)를 제공받지 않습니다</span>
          </label>
        </div>

        {/* 자가운전보조금 */}
        <div className="border-t border-slate-100 pt-5">
          <label htmlFor="car" className="calc-label">자가운전보조금 <span className="text-slate-500 font-normal">(월 20만원 한도)</span></label>
          <div className="relative">
            <input type="text" inputMode="numeric" pattern="[0-9,]*" id="car" value={formatAmount(car)}
              onChange={(e) => setCar(e.target.value)}
              aria-invalid={amountError(car) !== null}
              aria-describedby={amountError(car) ? 'car-error' : undefined}
              placeholder="예: 200,000" className={inputClass} />
            <span className={`${unitClass} text-sm`}>원</span>
          </div>
          {amountError(car) && (
            <p id="car-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">{amountError(car)}</p>
          )}
          <div className="mt-2 space-y-1.5">
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" checked={carOwn} onChange={(e) => setCarOwn(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
              <span className="text-xs text-slate-500">세법상 비과세 대상이 되는 본인 소유 또는 본인 명의 임차 차량입니다</span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" checked={carWork} onChange={(e) => setCarWork(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
              <span className="text-xs text-slate-500">회사 업무 수행에 차량을 사용합니다</span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" checked={carNoTravel} onChange={(e) => setCarNoTravel(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
              <span className="text-xs text-slate-500">별도의 실제 여비(출장비)를 받지 않습니다</span>
            </label>
          </div>
        </div>

        {/* 출산·보육수당 */}
        <div className="border-t border-slate-100 pt-5">
          <label htmlFor="childcare" className="calc-label">출산·보육수당 <span className="text-slate-500 font-normal">({fosterIncluded ? '6세 이하 자녀·위탁아동' : '6세 이하 자녀'} 1인당 월 20만원)</span></label>
          <div className="relative">
            <input type="text" inputMode="numeric" pattern="[0-9,]*" id="childcare" value={formatAmount(childcare)}
              onChange={(e) => setChildcare(e.target.value)}
              aria-invalid={amountError(childcare) !== null}
              aria-describedby={amountError(childcare) ? 'childcare-error' : undefined}
              placeholder="예: 200,000" className={inputClass} />
            <span className={`${unitClass} text-sm`}>원</span>
          </div>
          {amountError(childcare) && (
            <p id="childcare-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">{amountError(childcare)}</p>
          )}
          <p id="child-count-label" className="calc-hint mb-1.5">6세 이하(만 6세가 되는 날이 속하는 과세기간까지) 자녀 수 · {shownYear}년은 {childcareBirthFrom(shownYear).slice(0, 4)}년 1월 1일 이후 출생</p>
          <div role="group" aria-labelledby="child-count-label" className="flex gap-2 [@media(max-width:19em)]:gap-0.5">
            {[0, 1, 2, 3, 4].map((n) => (
              <button key={n} type="button" aria-pressed={childCount === String(n)} onClick={() => setChildCount(String(n))}
                className={`${choiceClass} ${
                  childCount === String(n)
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300'
                }`}>{n}명</button>
            ))}
          </div>
          {fosterIncluded ? (
            <div className="mt-3">
              <p id="foster-count-label" className="calc-hint mb-1.5">6세 이하 위탁아동 수 · 위와 같은 나이 기준</p>
              <div role="group" aria-labelledby="foster-count-label" className="flex gap-2 [@media(max-width:19em)]:gap-0.5">
                {[0, 1, 2, 3, 4].map((n) => (
                  <button key={n} type="button" aria-pressed={fosterCount === String(n)} onClick={() => setFosterCount(String(n))}
                    className={`${choiceClass} ${
                      fosterCount === String(n)
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300'
                    }`}>{n}명</button>
                ))}
              </div>
              <p className="calc-hint">
                「아동복지법」에 따른 가정위탁 아동 중 그해 6개월 이상 직접 기른 아동만 넣으세요. 지난해 소득공제를 받지 못했다면 지난해 위탁기간도 합칩니다.
              </p>
            </div>
          ) : (
            <p className="calc-hint">위탁아동 보육수당은 2027년 1월 1일 이후에 받는 것부터 비과세됩니다.</p>
          )}
        </div>

        {/* 연구보조비 */}
        <div className="border-t border-slate-100 pt-5">
          <label htmlFor="research" className="calc-label">연구보조비·연구활동비 <span className="text-slate-500 font-normal">(월 20만원 한도)</span></label>
          <div className="relative">
            <input type="text" inputMode="numeric" pattern="[0-9,]*" id="research" value={formatAmount(research)}
              onChange={(e) => setResearch(e.target.value)}
              aria-invalid={amountError(research) !== null}
              aria-describedby={amountError(research) ? 'research-error' : undefined}
              placeholder="예: 200,000" className={inputClass} />
            <span className={`${unitClass} text-sm`}>원</span>
          </div>
          {amountError(research) && (
            <p id="research-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">{amountError(research)}</p>
          )}
          <label className="flex items-start gap-2 mt-2 cursor-pointer">
            <input type="checkbox" checked={researchEligible} onChange={(e) => setResearchEligible(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
            <span className="text-xs text-slate-500">교원·연구원 등 연구보조비 비과세 대상 직종입니다</span>
          </label>
        </div>

        {/* 국외근로소득 */}
        <div className="border-t border-slate-100 pt-5">
          <label htmlFor="overseas" className="calc-label">국외근로소득</label>
          <div className="relative">
            <input type="text" inputMode="numeric" pattern="[0-9,]*" id="overseas" value={formatAmount(overseas)}
              onChange={(e) => setOverseas(e.target.value)}
              aria-invalid={amountError(overseas) !== null}
              aria-describedby={amountError(overseas) ? 'overseas-error' : undefined}
              placeholder="예: 1,000,000" className={inputClass} />
            <span className={`${unitClass} text-sm`}>원</span>
          </div>
          {amountError(overseas) && (
            <p id="overseas-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">{amountError(overseas)}</p>
          )}
          <p className="calc-hint mb-1.5">근무 유형을 선택하세요 (한도가 달라집니다)</p>
          <div className="grid grid-cols-3 gap-2 [@media(max-width:19em)]:grid-cols-1">
            {([
              ['none', '해당 없음'],
              ['general', '일반 (월 100만)'],
              ['special', '건설·해운 (월 500만)'],
            ] as const).map(([v, l]) => (
              <button key={v} type="button" aria-pressed={overseasType === v} onClick={() => setOverseasType(v)}
                className={`py-2 rounded-xl text-xs font-semibold border transition-all ${
                  overseasType === v
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300'
                }`}>{l}</button>
            ))}
          </div>
        </div>

        {/* 생산직 초과근로수당 */}
        <div className="border-t border-slate-100 pt-5">
          <label htmlFor="production" className="calc-label">생산직 연장·야간·휴일근로수당 <span className="text-slate-500 font-normal">(연 240만원 누적 한도)</span></label>
          <div className="relative">
            <input type="text" inputMode="numeric" pattern="[0-9,]*" id="production" value={formatAmount(production)}
              onChange={(e) => setProduction(e.target.value)}
              aria-invalid={amountError(production) !== null}
              aria-describedby={amountError(production) ? 'production-error' : undefined}
              placeholder="예: 500,000" className={inputClass} />
            <span className={`${unitClass} text-sm`}>원</span>
          </div>
          {amountError(production) && (
            <p id="production-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">{amountError(production)}</p>
          )}
          <p className="calc-hint">기본급을 제외한 이번 달 연장·야간·휴일근로 가산 급여만 입력하세요. 연 240만원 누적 한도를 적용합니다.</p>
          <div className="mt-2 rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs leading-relaxed text-slate-600">
            <p>{fosterIncluded ? '2027년에도' : '2026년 1월부터 지급받는 급여에는'} 월정액급여 260만원·직전연도 총급여 3,700만원 기준을 적용합니다.</p>
            <p className="mt-1">일반 생산직 근로자의 수당을 지원합니다. 광산근로자·일용근로자는 연 240만원 한도 대신 해당 수당 전액에 관한 별도 규정이 적용되므로 이 항목의 지원 범위에서 제외합니다.</p>
            <p className="mt-1">생산직 기준 확인일: <time dateTime={PRODUCTION_RULES_VERIFIED_AT}>{PRODUCTION_RULES_VERIFIED_AT}</time> · <a href={PRODUCTION_AMENDMENT_URL} className="font-semibold text-blue-700 underline">2026년 개정문·부칙 제3조</a></p>
          </div>
          <label className="flex items-start gap-2 mt-2 cursor-pointer">
            <input type="checkbox" checked={prodIsProduction} onChange={(e) => setProdIsProduction(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
            <span className="text-xs text-slate-500">공장·운전·운송 등 일반 생산 및 그 관련직 근로자입니다 (광산·일용 제외)</span>
          </label>
          {prodIsProduction && (
            <div className="mt-3 space-y-3 animate-fade-in">
              <div className="grid grid-cols-1 [@media(min-width:40em)]:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="prod-fixed-pay" className="text-xs font-semibold text-slate-600 mb-1 block">월정액급여 (초과근로수당 제외)</label>
                  <div className="relative">
                    <input type="text" inputMode="numeric" pattern="[0-9,]*" id="prod-fixed-pay" value={formatAmount(prodFixedPay)}
                      onChange={(e) => setProdFixedPay(e.target.value)}
                      aria-invalid={amountError(prodFixedPay) !== null}
                      aria-describedby={amountError(prodFixedPay) ? 'prod-fixed-pay-error' : undefined}
                      placeholder="예: 2,000,000" className={`${inputClass} text-sm`} />
                    <span className={`${unitClass} text-xs`}>원</span>
                  </div>
                  {amountError(prodFixedPay) && (
                    <p id="prod-fixed-pay-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">{amountError(prodFixedPay)}</p>
                  )}
                  <p className="calc-hint">법령상 제외되는 상여·실비변상·복리후생 급여 및 연장·야간·휴일 가산 급여를 뺀 월정액급여입니다. 해당 월에 260만원을 넘으면 그 달 수당은 전액 과세합니다.</p>
                </div>
                <div>
                  <label htmlFor="prod-prev-salary" className="text-xs font-semibold text-slate-600 mb-1 block">직전연도({shownYear - 1}년) 총급여</label>
                  <div className="relative">
                    <input key={shownYear} type="text" inputMode="numeric" pattern="[0-9,]*" id="prod-prev-salary" value={formatAmount(prodPrevSalary)}
                      onChange={(e) => setProdThisYear({ prevSalary: e.target.value })}
                      aria-invalid={amountError(prodPrevSalary) !== null}
                      aria-describedby={amountError(prodPrevSalary) ? 'prod-prev-salary-error' : undefined}
                      placeholder="예: 28,000,000" className={`${inputClass} text-sm`} />
                    <span className={`${unitClass} text-xs`}>원</span>
                  </div>
                  {amountError(prodPrevSalary) && (
                    <p id="prod-prev-salary-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">{amountError(prodPrevSalary)}</p>
                  )}
                  <p className="calc-hint">직전 과세기간 총급여 3,700만원 이하 요건입니다. 지급 연도마다 따로 입력하며, {shownYear - 1}년 총급여가 없으면 0을 입력하세요.</p>
                </div>
              </div>
              <div>
                <label htmlFor="prod-ytd-free" className="text-xs font-semibold text-slate-600 mb-1 block">{shownYear}년 들어 이번 달 직전까지 적용받은 비과세 초과근로수당</label>
                <div className="relative">
                  <input key={shownYear} type="text" inputMode="numeric" pattern="[0-9,]*" id="prod-ytd-free" value={formatAmount(prodYtdFree)}
                    onChange={(e) => setProdThisYear({ ytdFree: e.target.value })}
                    aria-invalid={amountError(prodYtdFree) !== null}
                    aria-describedby={amountError(prodYtdFree) ? 'prod-ytd-free-error' : undefined}
                    placeholder="예: 0" className={`${inputClass} text-sm`} />
                  <span className={`${unitClass} text-xs`}>원</span>
                </div>
                {amountError(prodYtdFree) && (
                  <p id="prod-ytd-free-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">{amountError(prodYtdFree)}</p>
                )}
                <p className="calc-hint">연 240만원 한도 중 {shownYear}년에 이미 사용한 금액입니다. 잔여 한도 내에서 이번 달 지급액이 비과세됩니다. 한도는 해마다 새로 시작하므로 지급 연도마다 따로 입력하고, 사용한 금액이 없으면 0을 입력하세요.</p>
              </div>
              {missingYearInputs && (
                <p id="prod-year-missing" role="status" className="text-xs font-semibold leading-relaxed text-amber-800">
                  {shownYear}년 지급분을 계산하려면 {missingYearInputs} 입력이 필요합니다. 다른 해에 넣은 금액은 쓰지 않습니다.
                </p>
              )}
            </div>
          )}
        </div>

        {/* 기타 비과세 */}
        <div className="border-t border-slate-100 pt-5">
          <label htmlFor="other" className="calc-label">기타 비과세 급여</label>
          <div className="relative">
            <input type="text" inputMode="numeric" pattern="[0-9,]*" id="other" value={formatAmount(other)}
              onChange={(e) => setOther(e.target.value)}
              aria-invalid={amountError(other) !== null}
              aria-describedby={amountError(other) ? 'other-error' : undefined}
              placeholder="예: 0" className={inputClass} />
            <span className={`${unitClass} text-sm`}>원</span>
          </div>
          {amountError(other) && (
            <p id="other-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">{amountError(other)}</p>
          )}
          <label className="flex items-start gap-2 mt-2 cursor-pointer">
            <input type="checkbox" checked={otherConfirm} onChange={(e) => setOtherConfirm(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
            <span className="text-xs text-slate-500">위 금액이 소득세법상 비과세 요건을 충족함을 확인합니다 (미확인 시 과세로 처리)</span>
          </label>
        </div>
      </div>

      {/* ── 결과 ─────────────────────────────────────────── */}
      {hasValue ? (
        <div className="mt-6 space-y-4 animate-slide-up" aria-live="polite">
          <div className={`rounded-2xl p-6 text-white ${cardClass}`} style={{ background: 'linear-gradient(135deg, #1d4ed8 0%, #1e40af 100%)' }}>
            <p className="text-blue-100 text-xs font-semibold uppercase tracking-widest mb-1">월 비과세 금액</p>
            <p className="text-4xl font-black tabular-nums [@media(max-width:19em)]:text-[min(2.25rem,13vw)]"><Won n={monthlyFree} unitClass="text-2xl font-bold ml-1 [@media(max-width:19em)]:text-[min(1.5rem,8vw)]" breakable /></p>
            <div className="mt-3 pt-3 border-t border-white/20 flex flex-wrap gap-x-4 gap-y-1 text-sm text-blue-100">
              <span>{year}년 지급분 기준</span>
              <span className="break-keep">월 지급총액 {fmt(monthlyGross)}원</span>
              <span className="break-keep">월 과세대상 급여 {fmt(monthlyTaxable)}원</span>
            </div>
          </div>

          {/* 항목별 내역 */}
          <div className={`calc-card p-5 ${cardClass}`}>
            <h3 className="text-sm font-bold text-slate-700 mb-4">항목별 비과세 인정 내역 (월 기준)</h3>
            <ul className="space-y-3">
              {rows.filter((r) => r.paid > 0).map((r) => (
                <li key={r.key} className="text-sm">
                  <div className="flex flex-wrap justify-between items-center gap-x-3">
                    <span className="text-slate-700 font-medium">{r.label}</span>
                    <span className="ml-auto break-keep text-right tabular-nums">
                      <span className={r.free > 0 ? 'font-bold text-blue-600' : 'text-slate-500'}>비과세 {fmt(r.free)}원</span>
                      {r.paid - r.free > 0 && (
                        <span className="text-slate-600"> · 과세 {fmt(r.paid - r.free)}원</span>
                      )}
                    </span>
                  </div>
                  <p className={`text-xs mt-0.5 break-keep ${r.eligible ? 'text-slate-500' : 'text-amber-600'}`}>{r.note}</p>
                </li>
              ))}
              {rows.every((r) => r.paid === 0) && (
                <li className="text-sm text-slate-500">입력한 비과세 항목이 없습니다.</li>
              )}
            </ul>
            {childcareN > 0 && fosterN > 0 && (
              <p className="mt-3 text-xs leading-relaxed text-amber-800">
                위탁아동 {fosterN}명은 6개월 이상 직접 기른 아동으로 보고 계산한 조건부 금액입니다. 6개월이 되기 전 달에 받은 수당의
                처리 방법을 정한 안내는 {fmtDate(PRODUCTION_RULES_VERIFIED_AT)}까지 찾지 못했습니다. 회사나 국세청에 확인하세요.
              </p>
            )}
            <p className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
              ※ 각 항목은 <strong>입력하신 요건(체크박스·자녀 수·근무유형 등)을 충족한다고 가정한 참고값</strong>입니다.
              실제 비과세 인정 여부는 회사 급여규정·지급 명목·증빙에 따라 달라질 수 있습니다.
            </p>
          </div>

          {/* 연간 요약 */}
          <div className={`calc-card p-5 ${cardClass}`}>
            <h3 className="text-sm font-bold text-slate-700 mb-4">연간 예상 요약</h3>
            <ul className="space-y-2.5">
              <li className="flex flex-wrap justify-between gap-x-3 text-sm"><span className="text-slate-600">연간 지급총액</span><span className="ml-auto text-right font-semibold text-slate-700 tabular-nums"><Won n={annualGross} /></span></li>
              <li className="flex flex-wrap justify-between gap-x-3 text-sm"><span className="text-slate-600">연간 비과세 금액</span><span className="ml-auto text-right font-bold text-blue-600 tabular-nums"><Won n={annualFree} /></span></li>
              <li className="flex flex-wrap justify-between gap-x-3 text-sm pt-2.5 border-t border-slate-100">
                <span className="font-bold text-slate-800">연간 과세대상 급여</span>
                <span className="ml-auto text-right font-bold text-slate-800 tabular-nums"><Won n={annualTaxable} /></span>
              </li>
            </ul>
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              이번 달 지급액이 12개월 동안 같고, 월정액급여 등 비과세 요건을 매달 충족한다고 가정한 예상액입니다.
              생산직 초과근로수당은 월 지급액의 12배에 연 240만원 한도를 적용합니다.
              {year}년 누적 비과세액 입력은 이번 달의 잔여 한도 계산에만 사용합니다.
            </p>
          </div>

          {/* 비과세 적용 전후 차이 */}
          <div className={`calc-card p-5 ${cardClass}`}>
            <h3 className="text-sm font-bold text-slate-700 mb-4">비과세 적용 전후 (연간 과세대상 급여 기준)</h3>
            <div className="grid grid-cols-1 gap-2 [@media(min-width:40em)]:grid-cols-3">
              <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3 [@media(min-width:40em)]:block [@media(min-width:40em)]:text-center">
                <p className="text-xs text-slate-500 mb-1">적용 전</p>
                <p className="text-sm font-bold text-slate-700 tabular-nums"><Won n={annualGross} unit="" /></p>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3 [@media(min-width:40em)]:block [@media(min-width:40em)]:text-center">
                <p className="text-xs text-slate-500 mb-1">적용 후</p>
                <p className="text-sm font-bold text-slate-700 tabular-nums"><Won n={annualTaxable} unit="" /></p>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-blue-50 p-3 [@media(min-width:40em)]:block [@media(min-width:40em)]:text-center">
                <p className="text-xs text-blue-600 mb-1">과세대상 감소</p>
                <p className="text-sm font-bold text-blue-700 tabular-nums"><Won n={annualFree} sign="−" unit="" /></p>
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              ※ 위 금액은 <strong>과세대상 급여의 감소분</strong>이며, 실제 줄어드는 소득세·4대보험료는 개인의 한계세율·공제 구조에 따라 달라집니다.
              월별 예상 세액은 <Link href="/withholding-calculator" className="text-blue-600 underline">원천징수세액 계산기</Link>로 확인하세요.
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-6 h-36 border-2 border-dashed border-slate-200 rounded-2xl flex items-center justify-center text-slate-500 text-sm text-center px-4">
          {!supported ? '지급 연도를 선택하면 계산 결과를 확인할 수 있습니다'
            : missingProduction ? '생산직 항목의 월정액급여·직전연도 총급여·누적 비과세액을 모두 입력하세요. 없으면 0을 입력합니다'
            : hasError ? '입력 오류를 수정하면 계산 결과를 확인할 수 있습니다' : '월 기본급과 비과세 항목을 입력하면 과세대상 급여가 계산됩니다'}
        </div>
      )}

      {/* 가이드 CTA */}
      <div className="mt-6 rounded-2xl border border-blue-100 bg-blue-50/60 p-5">
        <p className="text-sm font-bold text-slate-800 mb-1">비과세 항목별 조건이 헷갈리시나요?</p>
        <p className="text-sm text-slate-600 mb-3">각 항목의 적용 요건·한도·자주 틀리는 사례를 정리한 가이드를 참고하세요.</p>
        <Link href="/guide/tax-free-income" className="text-sm text-blue-700 font-semibold underline">
          → 근로소득 비과세 판정 방법 가이드
        </Link>
      </div>

      {/* ── SEO 본문 ─────────────────────────────────────── */}
      <section className="mt-12 space-y-8 text-sm text-slate-600 leading-relaxed">
        <div>
          <h2 className="text-lg font-bold text-slate-800 mb-3">근로소득 비과세란?</h2>
          <p>
            비과세 근로소득은 회사에서 받는 급여 중 <strong>일정한 법정 요건과 한도를 충족하면 소득세 과세 대상에서 제외</strong>되는
            금액입니다. 비과세분은 처음부터 과세표준에 들어가지 않으므로, 같은 연봉이라도 비과세 항목이 많으면
            원천징수세액과 연말정산 세액이 줄어듭니다. 다만 금액을 받았다고 무조건 비과세가 되는 것은 아니며,
            항목마다 요건(현물 식사 제공 여부, 차량 명의, 자녀 연령, 직종 등)을 충족해야 합니다.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-800 mb-3">이 계산기의 사용법</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>급여명세서에서 <strong>과세 급여</strong>(기본급·직책수당 등)를 먼저 입력합니다.</li>
            <li>식대·자가운전보조금 등 각 <strong>비과세 항목의 지급액</strong>을 입력합니다.</li>
            <li>항목마다 <strong>적용 요건 체크박스</strong>를 확인합니다. 요건을 만족하지 않으면 과세로 처리됩니다.</li>
            <li>한도를 넘는 금액은 <strong>초과분만 과세</strong>되며 한도까지는 비과세로 인정됩니다.</li>
          </ul>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-800 mb-3">{shownYear}년 항목별 비과세 한도</h2>
          <div className="overflow-x-auto" tabIndex={0}>
            <table className="w-full text-xs border-collapse min-w-[360px]">
              <thead><tr className="bg-slate-50">
                <th className="px-3 py-2 text-left font-semibold text-slate-600">항목</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-600">한도</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-600">핵심 요건</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {[
                  ['식대', '월 20만원', '현물 식사 미제공'],
                  ['자가운전보조금', '월 20만원', '본인 차량·업무용·여비 미수령'],
                  ['출산·보육수당', '자녀 1인당 월 20만원', fosterIncluded ? '6세 이하 자녀·위탁아동' : '6세 이하 자녀'],
                  ['연구보조비', '월 20만원', '교원·연구원 등'],
                  ['국외근로소득', '월 100만 / 500만원', '국외 근무지·업종'],
                  ['생산직 초과근로수당', '연 240만원', '월정액급여 260만원·총급여 3,700만원 이하'],
                ].map(([k, v, c]) => (
                  <tr key={k} className="bg-white">
                    <td className="px-3 py-2 text-slate-600">{k}</td>
                    <td className="px-3 py-2 font-bold text-blue-600">{v}</td>
                    <td className="px-3 py-2 text-slate-500">{c}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-800 mb-3">회사 출산지원금은 언제 받아야 비과세인가</h2>
          <p>
            회사가 주는 <strong>출산지원금</strong>은 최대 두 차례까지 한도 없이 전액 비과세됩니다. 이 계산기의 &lsquo;출산·보육수당&rsquo;
            항목(6세 이하 1인당 월 20만원)과는 별개이니 그 칸에 넣지 마세요. 임신하거나 출산한 해가 아니라 <strong>돈을 받은 날</strong>로 기준이 갈립니다.
          </p>
          <ul className="mt-2 list-disc pl-5 space-y-1">
            <li><strong>2026년 12월 31일까지 받은 돈:</strong> 자녀가 태어난 날부터 2년 안에 받은 것만 해당합니다. 임신 중에 받은 것은 해당하지 않습니다.</li>
            <li><strong>2027년 1월 1일부터 받는 돈:</strong> 태어난 날부터 2년 안에 받은 것에 더해 출산 전 임신기간에 받은 것도 해당합니다. 2026년에 임신했거나 출산했어도 같습니다.</li>
            <li>개인 사업주의 친족, 법인의 지배주주와 그 친족 등은 제외됩니다. 두 차례는 회사별로 셉니다.</li>
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            임신 중에 받은 것을 두 차례에 어떻게 넣어 세는지는 시행령에서 정합니다. {fmtDate(PRODUCTION_RULES_VERIFIED_AT)}까지 그 시행령이 고쳐지지 않았으니,
            임신 중에 받는다면 지급 전에 회사나 국세청에 확인하세요.
          </p>
        </div>

        <div className="rounded-xl border border-amber-100 bg-amber-50 p-4 text-xs text-slate-600">
          <p className="font-semibold text-slate-800 mb-1">⚠️ 참고용 안내</p>
          <p>
            본 계산기는 국세청·국가법령정보센터의 비과세 근로소득 기준을 반영한 <strong>참고용 도구</strong>입니다.
            실제 비과세 인정 여부는 회사의 급여 규정, 지급 명목, 증빙에 따라 달라질 수 있으며, 4대보험 산정 기준과
            세법상 비과세 기준이 항목별로 다를 수 있습니다. 정확한 적용은 국세청 또는 세무 전문가의 안내를 함께 확인하세요.
          </p>
        </div>

        <SourceNote calculator="tax-free-income-calculator" />
      </section>

      <RelatedCalculators current="tax-free-income-calculator" />
    </main>
  )
}
