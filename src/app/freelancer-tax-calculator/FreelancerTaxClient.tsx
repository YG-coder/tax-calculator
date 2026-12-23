// src/app/freelancer-tax-calculator/FreelancerTaxClient.tsx
'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import RelatedCalculators from '@/components/RelatedCalculators'
import SourceNote from '@/components/SourceNote'
import {
  FIRST_PAYMENT_DATE,
  FREELANCER_INCOME_TYPES,
  FREELANCER_LAST_REVIEWED,
  LAST_PAYMENT_DATE,
  freelancerRate,
  freelancerWithholding,
  paymentDateError,
  rateLabels,
  todayInSeoul,
  waivedIncomeTax,
  type FreelancerIncomeType,
} from '@/lib/tax/rules/freelancer'
import { amountError, amountValue, formatAmount } from '@/lib/utils/amount'
import { subscribeSeoulDay } from '@/lib/utils/seoul-day'

function fmt(n: number) { return n.toLocaleString('ko-KR') }

// 글자를 키운 휴대폰에서 여백부터 양보한다. 글자 크기 100%·폭 320px 이상에서는 원래 여백(px-4·p-6·p-5)과 같다.
const PAGE_X = 'px-4 max-sm:px-[max(min(8px,2.5vw),min(1rem,calc(10vw_-_1rem)))]'
const BOX_X_6 = 'max-sm:px-[max(min(8px,2.5vw),min(1.5rem,calc(15vw_-_1.5rem)))]'
const BOX_X_5 = 'max-sm:px-[max(min(8px,2.5vw),min(1.25rem,calc(12.5vw_-_1.25rem)))]'
// 선택칸은 줄바꿈이 안 된다. 글자를 150% 이상 키운 휴대폰에서만 가장 긴 유형 이름이 잘리지 않을 만큼 글자 확대를 멈춘다.
const SELECT_TEXT = 'max-sm:text-[min(1rem,calc((100vw_-_100px)/9.8))]'

/** 한 줄에 안 들어가는 금액은 쉼표 뒤에서만 줄이 바뀐다. 화면 낭독기에는 끊기지 않은 금액을 준다. */
function BreakableWon({ n, unitClass, sign = '' }: { n: number; unitClass?: string; sign?: string }) {
  const groups = `${sign}${fmt(n)}`.split(',')
  const last = groups.pop()
  return (
    <>
      <span className="sr-only select-none">{sign}{fmt(n)}원</span>
      <span aria-hidden="true">
        {groups.map((g, i) => <span key={i}>{g},<wbr /></span>)}
        <span className="whitespace-nowrap">{last}<span className={unitClass}>{unitClass ? '' : '\u00a0'}원</span></span>
      </span>
    </>
  )
}

/** 공제 내역의 금액. 보통 금액은 한 덩어리로 두고, 100억 원 이상만 쉼표에서 접힐 수 있게 한다. */
function Won({ n, sign = '' }: { n: number; sign?: string }) {
  return n < 10_000_000_000 ? <>{`${sign}${fmt(n)}\u00a0원`}</> : <BreakableWon n={n} sign={sign} />
}

/** "2027-01-01" → "2027년 1월 1일" */
function fmtDate(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return `${y}년 ${m}월 ${d}일`
}

const DATE_ERRORS = {
  missing: '지급일을 선택해 주세요',
  invalid: '날짜를 다시 확인해 주세요',
  unsupported: `${FIRST_PAYMENT_DATE.slice(0, 4)}~${LAST_PAYMENT_DATE.slice(0, 4)}년 지급분만 계산할 수 있습니다. 다른 연도는 세율을 확인하지 않아 계산하지 않습니다`,
} as const

/** 본문 예시. 숫자를 따로 적지 않고 계산기와 같은 함수로 만든다. */
const EXAMPLE_RATES = [
  { year: '2026년 지급', rate: freelancerRate('2026-12-31', 'general') },
  { year: '2027년 지급 (일반 인적용역)', rate: freelancerRate('2027-01-01', 'general') },
].flatMap(({ year, rate }) => (rate ? [{ year, rate, label: rateLabels(rate) }] : []))

/** @param initialDate 서버가 정한 한국시간 오늘. 정적 HTML과 첫 렌더가 같은 값을 쓴다. */
export default function FreelancerTaxClient({ initialDate = todayInSeoul() }: { initialDate?: string } = {}) {
  const [amount, setAmount] = useState('')
  // 그릴 때마다 현재 시각을 다시 읽으므로, 자정 직후 금액·유형을 바꿔도 지난 날짜로 계산하지 않는다.
  const today = useSyncExternalStore(subscribeSeoulDay, () => todayInSeoul(), () => initialDate)
  // null 이면 자동(오늘을 따라감), 값이 있으면 직접 지정. 빈 문자열은 사용자가 날짜를 지운 상태다.
  const [chosenDate, setChosenDate] = useState<string | null>(null)
  const dateInput = useRef<HTMLInputElement>(null)
  // 달력에서 방향키로 날짜를 옮겨 보는 동안에는 input 만 오고, 확정해야 change 가 온다. Escape 로 취소하면 처음 날짜로
  // 되돌리는 input 만 온다. 자동 상태에서 옮겨 보기 시작한 날짜를 기억해 두었다가 취소되면 자동 상태로 되돌린다.
  const previewFrom = useRef<string | null>(null)
  const previewDate = (value: string) => {
    if (chosenDate === null) previewFrom.current = today
    setChosenDate(value === previewFrom.current ? null : value)
  }
  useEffect(() => {
    const input = dateInput.current
    const commit = () => {
      previewFrom.current = null
      if (input) setChosenDate(input.value)
    }
    input?.addEventListener('change', commit)
    return () => input?.removeEventListener('change', commit)
  }, [])
  const [incomeType, setIncomeType] = useState<FreelancerIncomeType>('general')

  const paymentDate = chosenDate ?? today
  const dateError = paymentDateError(paymentDate)
  const rate = freelancerRate(paymentDate, incomeType)

  const parsed   = amountValue(amount)
  const hasValue = parsed > 0

  const typeLabel = FREELANCER_INCOME_TYPES.find((t) => t.value === incomeType)?.label
  const label = rate && rateLabels(rate)
  const result = rate && label && hasValue ? { ...freelancerWithholding(parsed, rate), label } : null
  const is2027 = dateError === null && paymentDate >= '2027-01-01'
  // 의료보건 용역의 소액 부징수: 계산한 소득세가 1,000원 미만이면 떼지 않는다.
  const waived = rate && result && rate.smallAmountExempt && result.incomeTax === 0 ? waivedIncomeTax(parsed, rate) : null
  const minus = waived === null ? '−' : ''
  // 2027년에 3% 유지 범위(시행령 위임)에 들지 않는 의료보건 용역이면 본문의 일반 세율을 쓴다. 범위가 공포되기 전까지 두 결과를 함께 보여 준다.
  const generalRate = is2027 && incomeType === 'medical' ? freelancerRate(paymentDate, 'general') : null
  const outOfScope = generalRate && hasValue
    ? { ...freelancerWithholding(parsed, { ...generalRate, smallAmountExempt: true }), label: rateLabels(generalRate) }
    : null

  return (
    <main className={`max-w-3xl mx-auto ${PAGE_X} py-10`}>
      <h1 className="text-3xl font-bold mb-2">프리랜서 원천징수 계산기</h1>
      <p className="text-slate-500 mb-6">지급일과 소득 유형에 맞는 세율로 원천징수액과 실수령액을 계산합니다</p>

      <div className={`calc-card p-6 ${BOX_X_6} space-y-4`}>
        <h2 className="text-base font-bold text-slate-800">계약 금액 입력</h2>
        <div>
          <label htmlFor="amount" className="calc-label">수입 금액 <span className="text-red-400">*</span></label>
          <div className="relative">
            <input type="text" inputMode="numeric" pattern="[0-9,]*" id="amount" value={formatAmount(amount)}
              onChange={(e) => setAmount(e.target.value)}
              aria-invalid={amountError(amount) !== null}
              aria-describedby={amountError(amount) ? 'amount-error' : undefined}
              placeholder="예: 1,000,000" className="calc-input pr-8" />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm pointer-events-none">원</span>
          </div>
          {amountError(amount) && (
            <p id="amount-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">{amountError(amount)}</p>
          )}
          <p className="calc-hint">계약금액(세전)을 입력하세요</p>
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-4">
          <div className="min-w-0">
            <label htmlFor="paymentDate" className="calc-label">지급일 <span className="text-red-400">*</span></label>
            <input type="date" id="paymentDate" ref={dateInput} value={paymentDate}
              min={FIRST_PAYMENT_DATE} max={LAST_PAYMENT_DATE}
              onChange={(e) => previewDate(e.target.value)}
              aria-invalid={dateError !== null}
              aria-describedby={dateError ? 'paymentDate-error paymentDate-hint' : 'paymentDate-hint'}
              className="calc-input min-w-0" />
            {dateError && (
              <p id="paymentDate-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">{DATE_ERRORS[dateError]}</p>
            )}
            {/* 달력에서 오늘을 다시 고른 것과 취소한 것은 브라우저가 같은 신호를 보내 구분할 수 없다. 그래서 상태를 보여 주고 직접 바꾸게 한다. */}
            <label className="mt-1 flex w-fit items-center gap-2 py-1 text-xs font-medium text-slate-700">
              <input type="checkbox" id="autoDate" checked={chosenDate === null}
                onChange={(e) => { previewFrom.current = null; setChosenDate(e.target.checked ? null : today) }}
                className="h-4 w-4 shrink-0 accent-blue-600" />
              오늘 날짜로 자동 설정
            </label>
            <p id="paymentDate-hint" className="calc-hint">일한 날이 아니라 돈을 받는 날입니다. 2026년에 일하고 2027년에 받으면 2027년 세율을 적용합니다.</p>
          </div>

          <div className="min-w-0">
            <label htmlFor="incomeType" className="calc-label">소득 유형</label>
            <select id="incomeType" value={incomeType}
              onChange={(e) => setIncomeType(e.target.value as FreelancerIncomeType)}
              aria-describedby="incomeType-hint" className={`calc-input min-w-0 ${SELECT_TEXT}`}>
              {FREELANCER_INCOME_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <p id="incomeType-hint" className="calc-hint">작가·강사·개발자·배달기사 등 일반 인적용역은 2027년 지급분부터 2.2%를 뗍니다. 보험모집인, 방문·후원방문판매원, 음료품 계약배달 판매원은 요건을 갖추면 3.3%를 유지하고, 의료보건 용역은 시행령으로 정하는 범위에 따라 달라집니다.</p>
          </div>
        </div>

        {label && (
          <p id="applied-rate" aria-live="polite" className="rounded-xl bg-blue-50 px-4 py-3 text-sm text-slate-700">
            적용 원천징수율 <strong className="text-blue-700">{label.total}</strong>
            <span className="text-slate-600"> (소득세 {label.incomeTax} + 지방소득세 {label.localTax}){generalRate && ' · 시행령 대상일 때'}</span>
          </p>
        )}
        {incomeType === 'medical' && (
          <p className="text-xs leading-relaxed text-slate-600">
            의료보건 용역은 의사·간호사·물리치료사 등이 제공하고 부가가치세가 면제되는 용역입니다. 미용 목적 시술이나 개인 간병처럼
            여기에 들지 않는 일은 결과가 다를 수 있습니다.
          </p>
        )}
        {is2027 && incomeType === 'medical' && (
          <p className="text-xs leading-relaxed text-amber-800">
            2027년 지급분에서 3.3%를 유지하는 의료보건 용역의 범위는 시행령으로 정합니다. {fmtDate(FREELANCER_LAST_REVIEWED)} 기준으로
            그 시행령이 공포되지 않았으니, 해당하는지는 지급하는 곳이나 국세청에 확인하세요.
          </p>
        )}
        <p className="text-xs leading-relaxed text-slate-500">
          프로스포츠구단과 계약한 외국인 선수(소득세 20%), 일시적인 강연료 같은 기타소득, 급여, 비거주자 소득은 이 계산기로 계산할 수 없습니다.
        </p>
      </div>

      {result ? (
        <div className="mt-6 space-y-4 animate-slide-up" aria-live="polite">
          <div className={`rounded-2xl p-6 ${BOX_X_6} text-white`} style={{ background: 'linear-gradient(135deg, #1d4ed8 0%, #1e40af 100%)' }}>
            <p className="text-blue-100 text-xs font-semibold uppercase tracking-widest mb-1">예상 실수령액</p>
            <p className="text-4xl font-black tabular-nums"><BreakableWon n={result.net} unitClass="text-2xl font-bold ml-1" /></p>
            <p className="mt-2 text-sm text-blue-100">{waived === null
              ? <>원천징수 <span className="break-keep">{`${fmt(result.totalTax)}원(${result.label.total})`}</span> 공제 후{outOfScope && <> <span className="whitespace-nowrap">(시행령 대상일 때)</span></>}</>
              : '소액 부징수로 원천징수하지 않음'}</p>
          </div>

          <div className={`calc-card p-5 ${BOX_X_5}`}>
            <h3 className="text-sm font-bold text-slate-700 mb-4">공제 내역</h3>
            <ul className="space-y-2.5">
              <li className="flex flex-wrap justify-between gap-x-3 text-sm"><span className="text-slate-600">지급 금액</span><span className="ml-auto text-right font-bold text-slate-800 tabular-nums"><Won n={parsed} /></span></li>
              <li className="flex flex-wrap justify-between gap-x-3 text-sm"><span className="text-slate-600">지급일</span><span className="ml-auto text-right font-bold text-slate-800 tabular-nums">{fmtDate(paymentDate)}</span></li>
              <li className="flex flex-wrap justify-between gap-x-3 text-sm"><span className="text-slate-600">소득 유형</span><span className="ml-auto text-right font-bold text-slate-800 tabular-nums">{typeLabel}</span></li>
              <li className="flex flex-wrap justify-between gap-x-3 text-sm"><span className="text-slate-600">적용 원천징수율</span><span className="ml-auto text-right font-bold text-slate-800 tabular-nums">{result.label.total}</span></li>
              <li className="flex flex-wrap justify-between gap-x-3 text-sm"><span className="text-slate-600">소득세 ({result.label.incomeTax})</span><span className="ml-auto text-right font-bold text-blue-600 tabular-nums"><Won n={result.incomeTax} sign={minus} /></span></li>
              <li className="flex flex-wrap justify-between gap-x-3 text-sm"><span className="text-slate-600">지방소득세 ({result.label.localTax})</span><span className="ml-auto text-right font-bold text-slate-600 tabular-nums"><Won n={result.localTax} sign={minus} /></span></li>
              <li className="flex flex-wrap justify-between gap-x-3 text-sm"><span className="text-slate-500">총 원천징수액 ({result.label.total})</span><span className="ml-auto text-right text-slate-500 tabular-nums"><Won n={result.totalTax} sign={minus} /></span></li>
              <li className="flex flex-wrap justify-between gap-x-3 text-sm pt-3 border-t border-slate-100">
                <span className="font-bold text-slate-800">예상 실수령액</span>
                <span className="ml-auto text-right font-bold text-emerald-600 tabular-nums"><Won n={result.net} /></span>
              </li>
            </ul>
            <p className="mt-4 text-xs leading-relaxed text-slate-600">
              {!is2027
                ? '2026년 12월 31일까지 지급하는 사업소득은 유형과 관계없이 소득세 3%를 원천징수합니다.'
                : incomeType === 'general'
                  ? '2027년 1월 1일 이후 지급하는 일반 인적용역 사업소득은 소득세 2%를 원천징수합니다.'
                  : incomeType === 'medical'
                    ? '시행령으로 정하는 의료보건 용역은 2027년 1월 1일 이후 지급분에도 소득세 3%를 유지합니다.'
                    : '2027년 1월 1일 이후 지급분에도 소득세 3%를 유지하는 소득 유형입니다.'}
              {' '}지방소득세는 원천징수하는 소득세의 10%입니다.
            </p>
            {waived !== null && (
              <p className="mt-2 text-xs leading-relaxed text-amber-800">
                계산한 소득세 <span className="whitespace-nowrap">{fmt(waived)}원</span>이 <span className="whitespace-nowrap">1,000원</span> 미만이라 떼지 않습니다(소액
                부징수, <span className="whitespace-nowrap">소득세법 제86조</span>). 소득세를 떼지 않으면 지방소득세도 떼지 않습니다. 같은 곳에서 같은 날 여러 건을 받으면 합계로 판단하므로 합친
                금액을 입력하세요.
              </p>
            )}
            {outOfScope && (
              <p className="mt-2 text-xs leading-relaxed text-amber-800">
                위 결과는 시행령으로 정할 3.3% 유지 대상이라고 본 금액입니다. 대상이 아니면({outOfScope.label.total})
                원천징수 <Won n={outOfScope.totalTax} />, 실수령 <Won n={outOfScope.net} />입니다{outOfScope.totalTax === 0 && '(소액 부징수)'}.
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            원천징수액은 확정된 세금이 아니라 미리 낸 세금입니다. 종합소득세 신고 시 실제 세액에 따라 환급 또는 추가 납부가 발생할 수 있습니다.
          </p>
        </div>
      ) : (
        <div className="mt-6 h-36 border-2 border-dashed border-slate-200 rounded-2xl flex items-center justify-center px-4 text-center text-slate-500 text-sm">
          {hasValue ? '지급일을 확인하면 계산됩니다' : '금액을 입력하면 계산됩니다'}
        </div>
      )}

      {/* ============================================================ */}
      {/*                    SEO 본문 (확장 풀버전)                      */}
      {/* ============================================================ */}
      <section className="mt-12 space-y-8 text-sm text-slate-600 leading-relaxed">

        <div>
          <h2 className="text-lg font-bold text-slate-800 mb-3">프리랜서 원천징수(3.3%·2.2%)란?</h2>
          <p>
            한국에서 프리랜서, 작가, 강사, 디자이너, 개발자, 모델 등 인적용역을 제공하는
            개인이 사업자로부터 대금을 받을 때, 사업자는 대금에서 소득세와 지방소득세를 미리 떼고
            나머지 금액만 지급합니다. 이를 「사업소득 원천징수」라고 부릅니다. 2026년까지 지급분은
            소득세 3%와 지방소득세 0.3%를 합한 <strong>3.3%</strong>라서 “프리랜서 3.3%”로 통칭됩니다.
          </p>
          <p className="mt-2">
            2027년 1월 1일 이후 지급분부터는 일반 인적용역의 소득세 원천징수세율이 2%로 내려가
            지방소득세 0.2%를 합해 <strong>2.2%</strong>를 뗍니다(소득세법 제129조, 법률 제22151호).
          </p>
          <p className="mt-2">
            중요한 점은 원천징수액이 <strong>최종 세금이 아닌 선납</strong>이라는 사실입니다.
            다음 해 5월 종합소득세를 신고할 때 1년치 소득과 경비로 세금을 다시 계산하고,
            미리 뗀 금액은 이미 낸 세금으로 빼서 <strong>환급 또는 추가 납부</strong>가 결정됩니다.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-800 mb-3">2027년 지급분부터 달라지는 점</h2>
          <div className="overflow-x-auto rounded-xl border border-slate-100">
            <table className="w-full min-w-[17rem] break-keep text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-700">
                <tr>
                  <th scope="col" className="px-3 py-2 font-semibold">소득 유형</th>
                  <th scope="col" className="px-3 py-2 font-semibold">2026년 지급</th>
                  <th scope="col" className="px-3 py-2 font-semibold">2027년 지급</th>
                </tr>
              </thead>
              <tbody>
                {FREELANCER_INCOME_TYPES.map((t) => {
                  const before = freelancerRate('2026-12-31', t.value)
                  const after = freelancerRate('2027-01-01', t.value)
                  return (
                    <tr key={t.value} className="border-t border-slate-100">
                      <th scope="row" className="px-3 py-2 font-medium text-slate-700">{t.label}</th>
                      <td className="px-3 py-2 tabular-nums">{before && rateLabels(before).total}</td>
                      <td className="px-3 py-2 font-semibold tabular-nums text-slate-800">{after && rateLabels(after).total}{t.value === 'medical' && ' (시행령 범위만)'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <ul className="mt-3 space-y-1 list-disc pl-5">
            <li>기준은 <strong>돈을 지급하는 날</strong>입니다. 2026년 12월에 끝낸 일이라도 2027년 1월에 받으면 새 세율을 적용합니다.</li>
            <li>의료보건 용역은 시행령으로 정하는 용역만 3.3%를 유지합니다. {fmtDate(FREELANCER_LAST_REVIEWED)} 기준으로 그 범위를 정한 시행령은 공포되지 않았습니다. 범위에 들지 않으면 2.2%입니다.</li>
            <li>미리 떼는 금액이 줄어드는 것이지 종합소득세가 줄어드는 것은 아닙니다. 2027년에 받은 소득을 신고하는 2028년 5월에는 환급이 줄거나 추가 납부가 늘 수 있습니다.</li>
          </ul>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-800 mb-3">언제 사용하나요?</h2>
          <ul className="space-y-2 list-disc pl-5">
            <li><strong>프리랜서 계약 협상 시:</strong> “세전 100만 원” 계약이면 실수령은 2026년 지급분 96만 7천 원, 2027년 지급분(일반 인적용역) 97만 8천 원입니다. 협상 시 세전/세후를 명확히 해야 합니다.</li>
            <li><strong>월 수입 정산 시:</strong> 통장 입금액에서 거꾸로 세전 금액을 추정할 때.</li>
            <li><strong>5월 종합소득세 신고 준비:</strong> 1년치 원천징수 합산액을 미리 파악해 환급/추납 규모를 가늠.</li>
            <li><strong>견적서·청구서 작성:</strong> 클라이언트가 “3.3% 떼고 입금” 또는 “2.2% 떼고 입금”한다는 조건일 때.</li>
            <li><strong>프리랜서 용역비 계산:</strong> 외주 개발·디자인 등 사업소득 용역비에서 원천징수액을 뺀 입금액을 확인할 때.</li>
          </ul>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-800 mb-3">계산 방법</h2>
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-4 space-y-2">
            <ul className="list-disc pl-5 space-y-1 text-slate-600">
              <li>소득세 = 수입금액 × <strong>3%</strong> (2027년 지급분부터 일반 인적용역은 <strong>2%</strong>)</li>
              <li>지방소득세 = 소득세 × <strong>10%</strong></li>
              <li>총 원천징수 = 소득세 + 지방소득세</li>
              <li>실수령액 = 수입금액 − 총 원천징수</li>
              <li>소득세가 1,000원 미만일 때: 의료보건 용역은 떼지 않고(소액 부징수), 나머지 유형은 그대로 뗍니다.</li>
            </ul>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            이 계산기는 소득세와 지방소득세의 원 미만을 각각 버립니다. 지급 건별 끝수를 어떻게 처리하는지 정한 공식 기준은
            확인하지 못했습니다. 지급하는 곳의 정산 방식에 따라 몇 원 다를 수 있으니 원천징수영수증 금액을 확인하세요.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-800 mb-3">실전 계산 예시</h2>

          <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-4 mb-3">
            <p className="font-semibold text-slate-800 mb-2">예시 1. 외주 디자인 100만 원 계약</p>
            {EXAMPLE_RATES.map(({ year, rate: r, label: l }) => {
              const e = freelancerWithholding(1_000_000, r)
              return (
                <ul key={year} className="mb-2 space-y-1 text-slate-600 last:mb-0">
                  <li className="font-semibold text-slate-700">{year}</li>
                  <li>소득세 = 1,000,000 × {l.incomeTax} = <strong>{fmt(e.incomeTax)}원</strong></li>
                  <li>지방소득세 = {fmt(e.incomeTax)} × 10% = <strong>{fmt(e.localTax)}원</strong></li>
                  <li>총 원천징수 = <strong>{fmt(e.totalTax)}원</strong></li>
                  <li>실수령액 = <strong>{fmt(e.net)}원</strong></li>
                </ul>
              )
            })}
          </div>

          <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-4 mb-3">
            <p className="font-semibold text-slate-800 mb-2">예시 2. 월 300만 원 정기 외주 (1년 3,600만 원)</p>
            {EXAMPLE_RATES.map(({ year, rate: r }) => {
              const e = freelancerWithholding(3_000_000, r)
              return (
                <ul key={year} className="mb-2 space-y-1 text-slate-600">
                  <li className="font-semibold text-slate-700">{year}</li>
                  <li>월 실수령 = 3,000,000 − {fmt(e.totalTax)} = <strong>{fmt(e.net)}원</strong></li>
                  <li>연 원천징수 누적 = <strong>{fmt(e.totalTax * 12)}원</strong></li>
                </ul>
              )
            })}
            <p className="text-xs text-slate-600">→ 환급인지 추가 납부인지는 5월 종합소득세 신고 때 경비·공제를 반영해 정해집니다</p>
          </div>

          <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-4">
            <p className="font-semibold text-slate-800 mb-2">예시 3. 외주 개발 용역비 50만 원</p>
            {EXAMPLE_RATES.map(({ year, rate: r }) => {
              const e = freelancerWithholding(500_000, r)
              return (
                <ul key={year} className="mb-2 space-y-1 text-slate-600 last:mb-0">
                  <li className="font-semibold text-slate-700">{year}</li>
                  <li>소득세 <strong>{fmt(e.incomeTax)}원</strong> + 지방소득세 <strong>{fmt(e.localTax)}원</strong></li>
                  <li>실수령 = <strong>{fmt(e.net)}원</strong></li>
                </ul>
              )
            })}
          </div>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-800 mb-3">자주 하는 실수</h2>
          <ul className="space-y-2 list-disc pl-5">
            <li><strong>원천징수로 세금이 끝났다고 생각하기:</strong> 원천징수는 미리 내는 세금입니다. 사업소득이 있으면 원칙적으로 다음 해 5월에 종합소득세를 신고해야 합니다.</li>
            <li><strong>원천징수영수증 미수령:</strong> 1년치 원천징수 내역은 종소세 신고 시 필수입니다. 발주처에 요청하거나 홈택스 「지급명세서 등 제출내역」에서 확인하세요.</li>
            <li><strong>경비 영수증 미보관:</strong> 통신비·교통비·노트북·소프트웨어 구입비 등 사업 관련 지출은 경비 처리 가능. 영수증·카드 내역을 모아두세요.</li>
            <li><strong>사업소득과 기타소득 혼동:</strong> 고용관계 없이 계속·반복해서 하는 일의 대가는 사업소득(3.3%, 2027년 지급분부터 일반 인적용역 2.2%), 일시적으로 한 강연·자문의 대가는 기타소득(보통 지급액의 8.8%)입니다. 계약서 이름이 아니라 실제로 일한 방식으로 나눕니다.</li>
            <li><strong>일한 날로 세율 정하기:</strong> 세율은 지급일로 정합니다. 해를 넘겨 받는 대금은 받는 해의 세율을 확인하세요.</li>
            <li><strong>퇴사 후 건강보험료를 계산에 넣지 않기:</strong> 회사를 그만두면 직장가입자 자격이 끝납니다. 가족의 피부양자가 되는 소득·재산 요건을 채우지 못하면 지역가입자로 보험료를 냅니다. 직장을 다니며 부업하는 동안에는 직장가입자가 유지되지만, 보수 외 소득이 기준을 넘으면 보험료가 추가됩니다.</li>
          </ul>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-800 mb-3">절세 팁 (참고용)</h2>
          <ul className="space-y-2 list-disc pl-5">
            <li><strong>사업용 신용카드 1장 분리:</strong> 업무용 지출만 모아 경비 증빙을 깔끔하게.</li>
            <li><strong>집을 작업실로 쓰는 비용:</strong> 생활비는 경비가 되지 않습니다. 임차료·통신비·전기료 중 업무에 쓴 부분만 나눠 넣을 수 있고, 면적·사용량처럼 나눈 근거를 남겨야 합니다.</li>
            <li><strong>노란우산공제 가입:</strong> 그해 낸 부금과 한도 중 적은 금액을 사업소득금액에서 뺍니다. 한도는 사업소득금액(수입에서 경비를 뺀 금액) 4천만 원 이하 600만 원, 6천만 원 이하 500만 원, 1억 원 이하 400만 원, 1억 원 초과 200만 원이며 2026년과 2027년이 같습니다. 사업자등록이 없는 프리랜서도 사업 사실을 확인할 수 있으면 가입할 수 있지만, 폐업을 이유로 공제금을 받을 수는 없습니다.</li>
            <li><strong>연금저축·IRP:</strong> 세액공제 연 최대 900만 원(IRP 합산). 환급 효과 큼.</li>
            <li><strong>홈택스 모두채움 신고서 활용:</strong> 단순경비율 적용 가능 사업자는 신고가 매우 간편.</li>
            <li><strong>장부 작성 검토:</strong> 실제 경비가 추정 경비율보다 크다면 간편장부·복식부기가 유리.</li>
          </ul>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-800 mb-3">신고 시기</h2>
          <p>
            <strong>원천징수한 세금은 지급하는 곳이 냅니다.</strong> 소득세는 지급한 달의 다음 달 10일까지 세무서에, 지방소득세는
            같은 날까지 관할 지방자치단체에 냅니다. 직전 연도 상시 고용 인원이 20명 이하(금융·보험업 제외)이고 세무서의 승인을 받은
            곳 등은 반기별로 7월 10일과 1월 10일까지 낼 수 있습니다. 받는 사람이 이 세금을 따로 낼 필요는 없습니다.
          </p>
          <p className="mt-2">
            <strong>받는 사람은 종합소득세를 신고합니다.</strong> 전년도 사업소득을 다음 해 5월 1일~31일에 신고하며, 마지막 날이
            휴일이면 다음 날까지, 성실신고확인서를 내는 사람은 6월 30일까지입니다. 이미 뗀 세금은 「기납부세액」으로 뺍니다.
          </p>
          <p className="mt-2">
            <strong>신고하지 않아도 되는 예외가 있습니다.</strong> 직전 연도 수입금액이 7,500만 원 미만인 보험모집인·방문판매원·음료품
            배달 판매원이 소속 회사에서 연말정산을 마쳤고 다른 소득이 없으면 신고하지 않아도 됩니다. 두 곳 이상에서 받았는데 합쳐서
            연말정산하지 않았다면 신고해야 합니다.
          </p>
          <p className="mt-2">
            기한을 넘기면 가산세가 붙을 수 있습니다. 무신고가산세는 신고해서 내야 할 세액의 20%가 기본이며, 부정행위나 복식부기
            의무자는 계산이 다릅니다. 내야 할 세금을 늦게 내면 납부지연가산세가 더해집니다. 기한이 지났어도 6개월 안에 스스로
            신고하면 시기에 따라 무신고가산세를 줄여 줍니다.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-800 mb-3">자주 묻는 질문 (FAQ)</h2>

          <div className="space-y-4">
            <div className="rounded-xl border border-slate-100 p-4">
              <p className="font-semibold text-slate-800 mb-1">Q. 미리 뗀 3.3%·2.2%는 환급받을 수 있나요?</p>
              <p>
                5월에 종합소득세를 신고해 계산한 세금이 이미 낸 원천징수액보다 적으면 차액을 환급받고, 많으면 더 냅니다.
                수입금액만으로는 알 수 없습니다. 필요경비, 소득공제와 세액공제, 다른 소득, 이미 낸 세금에 따라 달라집니다.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 p-4">
              <p className="font-semibold text-slate-800 mb-1">Q. 2026년에 일한 대금을 2027년에 받으면 몇 %를 떼나요?</p>
              <p>
                지급일이 2027년 1월 1일 이후이므로 일반 인적용역이면 2.2%를 뗍니다. 개정 세율은 시행 이후
                소득을 지급하는 경우부터 적용됩니다. 반대로 2026년 12월 31일까지 받으면 3.3%입니다.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 p-4">
              <p className="font-semibold text-slate-800 mb-1">Q. 2027년에도 3.3%를 떼는 사람은 누구인가요?</p>
              <p>
                보험모집인, 방문판매원과 후원방문판매원, 사업장 없이 음료품을 배달하는 계약배달 판매원, 그리고
                시행령으로 정하는 의료보건 용역입니다. 프로스포츠구단과 계약한 외국인 선수는 소득세 20%가 따로
                적용되며 이 계산기에서는 다루지 않습니다.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 p-4">
              <p className="font-semibold text-slate-800 mb-1">Q. 부업·아르바이트로 소액만 받아도 신고해야 하나요?</p>
              <p>
                네. 사업소득은 금액이 적어도 원칙적으로 신고 대상이고, 얼마 이하면 신고하지 않아도 된다는 금액 기준은 없습니다. 직장인이면
                근로소득과 합쳐 신고합니다. 연말정산을 마친 보험모집인 등의 예외는 위 「신고 시기」에 있습니다. 미리 뗀 세금이 실제
                세금보다 많았다면 신고해야 돌려받습니다.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 p-4">
              <p className="font-semibold text-slate-800 mb-1">Q. 직장인이 부업으로 프리랜서 일을 하면?</p>
              <p>
                근로소득(연말정산 완료) + 사업소득(원천징수분 포함)을 합산해 5월 종합소득세 신고를
                해야 합니다. 회사 연말정산만으로는 끝나지 않습니다.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 p-4">
              <p className="font-semibold text-slate-800 mb-1">Q. 사업자등록을 해야 하나요?</p>
              <p>
                3.3%나 2.2%를 뗀다고 해서 사업자등록 의무가 없어지는 것은 아닙니다. 세법은 새로 사업을 시작하면 등록하도록 정하고
                있습니다. 사업장 시설과 직원 없이 혼자 하는 인적용역은 부가가치세가 면제되지만, 작업실을 두거나 직원·외주 인력을 쓰면
                과세 사업자로 등록해야 할 수 있습니다. 본인에게 필요한지는 국세상담센터(126)나 세무서에 확인하세요.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 p-4">
              <p className="font-semibold text-slate-800 mb-1">Q. 강의료·강연료도 3.3%(2.2%)인가요?</p>
              <p>
                일시적·우발적 강연이라면 「기타소득」으로 분류되어 8.8%가 원천징수되는 경우가 많습니다.
                반복적·전문적 강의라면 「사업소득」으로 보아 지급일에 따라 3.3% 또는 2.2%가 적용됩니다. 사업자가 어느 코드로
                신고했는지 원천징수영수증으로 확인할 수 있습니다.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 p-4">
              <p className="font-semibold text-slate-800 mb-1">Q. 1년치 원천징수 내역은 어디서 확인하나요?</p>
              <p>
                홈택스 → 「지급명세서 등 제출내역」 메뉴에서 본인이 받은 사업소득 지급명세서를 조회할 수
                있습니다. 사업자가 제대로 신고했다면 모든 내역이 자동으로 집계됩니다. 매년 3월 이후
                전년도 자료가 조회 가능합니다.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 p-4">
              <p className="font-semibold text-slate-800 mb-1">Q. 4대보험은 어떻게 되나요?</p>
              <p>
                근로자가 아닌 프리랜서는 그 일로 직장가입자가 되지 않습니다. 다른 직장이 없으면 건강보험은 지역가입자이거나 가족의
                피부양자이고, 국민연금도 지역가입 대상인지 확인해야 합니다. 고용보험과 산재보험은 직종에 따라 의무 적용됩니다.
                보험설계사, 방문판매원, 택배·퀵서비스 기사, 대리운전기사, 방과후학교 강사, 소프트웨어기술자 등은 두 보험의 적용 직종이고,
                예술인은 고용보험 적용 대상입니다. 소득·나이 등 세부 요건은 근로복지공단에서 확인하세요.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-amber-100 bg-amber-50 p-4 text-xs text-slate-600">
          <p className="font-semibold text-slate-800 mb-1">⚠️ 참고용 안내</p>
          <p>
            본 계산기는 거주자의 사업소득 원천징수(3.3%·2.2%) 기준 도구입니다. 기타소득(8.8%·22%),
            인적용역 외 소득은 다른 세율이 적용되며, 5월 종합소득세 신고 시 실제 세액은
            본 계산 결과와 다를 수 있습니다. 정확한 신고는 국세청 홈택스 또는 세무사를 통해
            확인하시기 바랍니다.
          </p>
        </div>

        <SourceNote calculator="freelancer-tax-calculator" />
      </section>

      <RelatedCalculators current="freelancer-tax-calculator" />
    </main>
  )
}
