'use client'

// src/app/property-tax-calculator/PropertyTaxCalculatorClient.tsx
// 계산 로직은 calc.ts에 격리(검증 완료). 레이아웃·컬러는 기존 계산기 컨벤션(slate)에 맞춤.

import { useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { calcPropertyTax, PROPERTY_TAX_YEARS, type PropertyTaxResult } from './calc'
import { propertyTax2027 } from './calc2027'
import { ceilingStatus, comparisonNotes, hasZeroInput } from './ceiling'
import PropertyTax2027Notes from './PropertyTax2027Notes'
import AmountText from '@/app/comprehensive-real-estate-tax-calculator/AmountText'
import RelatedCalculators from '@/components/RelatedCalculators'
import ResultActions from '@/components/ResultActions'
import SourceNote from '@/components/SourceNote'
import NoticePaymentLink from '@/components/NoticePaymentLink'
import { PROPERTY_2027_PAYMENT } from '@/lib/tax/config/verified/property-tax-2027'
import { todayInSeoul } from '@/lib/tax/rules/freelancer'
import { amountError, amountValue, formatAmount, readPercent } from '@/lib/utils/amount'
import { subscribeSeoulDay } from '@/lib/utils/seoul-day'

const won = (n: number) => Math.round(n).toLocaleString('ko-KR') + '원'

const eokMan = (amount: number) => {
  if (!amount) return ''
  const eok = Math.floor(amount / 100_000_000)
  const man = Math.floor((amount % 100_000_000) / 10_000)
  return (
    [eok ? `${eok}억` : '', man ? `${man.toLocaleString('ko-KR')}만` : '']
      .filter(Boolean)
      .join(' ')
  )
}

// 금액·비율은 입력 문자열 그대로 보관하고 공용 파서로 검증한다.
// (숫자 아닌 문자를 조용히 지우면 -100 -> 100 처럼 의도하지 않은 값으로 계산된다)
const EMPTY_FORM = {
  publishedPriceText: '',
  isSingleHome: true,
  ownershipText: '100',
  applyUrbanArea: true,
  useCeiling: false,
  prevBaseText: '',
  prevUrbanText: '',
  /** 2027년 화면에서만 쓴다 */
  prevTaxBaseText: '',
}
type Form = typeof EMPTY_FORM

/** @param initialDate 서버가 정한 한국시간 오늘. 정적 HTML과 첫 렌더가 같은 값을 쓴다. */
export default function PropertyTaxCalculatorClient({ initialDate = todayInSeoul() }: { initialDate?: string } = {}) {
  // 과세연도. null 이면 자동(한국시간 올해), 값이 있으면 직접 고른 해를 유지한다.
  const today = useSyncExternalStore(subscribeSeoulDay, () => todayInSeoul(), () => initialDate)
  const [chosenYear, setChosenYear] = useState<number | null>(null)
  const year = chosenYear ?? Number(today.slice(0, 4))
  const supported = PROPERTY_TAX_YEARS.some((y) => y === year)
  const is2027 = year === 2027

  // 공시가격과 전년도 세액은 해마다 뜻이 달라지므로 과세연도마다 따로 보관한다.
  const [forms, setForms] = useState<Record<number, Form>>({})
  const form = forms[year] ?? EMPTY_FORM
  const update = (patch: Partial<Form>) => setForms((all) => ({ ...all, [year]: { ...(all[year] ?? EMPTY_FORM), ...patch } }))
  const { publishedPriceText, isSingleHome, ownershipText, applyUrbanArea, useCeiling, prevBaseText, prevUrbanText, prevTaxBaseText } = form
  const form2026 = forms[2026]
  const canCopy2026 = is2027 && amountValue(form2026?.publishedPriceText) > 0

  const publishedPrice = amountValue(publishedPriceText)
  const prevBase = amountValue(prevBaseText)
  const prevUrban = amountValue(prevUrbanText)
  const prevTaxBase = amountValue(prevTaxBaseText)

  const ownership = readPercent(ownershipText)
  const ownershipPct = ownership.value
  const ownershipError =
    ownership.error ?? (ownershipPct > 0 ? null : '소유지분율은 1% 이상 100% 이하로 입력하세요.')
  const ownershipValid = ownershipError === null

  const input = {
    publishedPrice,
    isSingleHome,
    ownershipRatio: ownershipPct / 100,
    applyUrbanArea,
    // 빈 입력(0)은 null로 전달 — 0을 유효 전년세액으로 처리해 세액이 0원으로 눌리는 버그 방지.
    prevYearBaseTax: useCeiling && prevBase > 0 ? prevBase : null,
    prevYearUrbanTax: useCeiling && applyUrbanArea && prevUrban > 0 ? prevUrban : null,
  }
  const plan2027 = is2027
    ? propertyTax2027({ ...input, prevYearTaxBase: useCeiling && prevTaxBase > 0 ? prevTaxBase : null })
    : null
  // 특례세율이 끝난 해에만 쓰는 칸. 보일 때만 검사하고 계산에 넣는다.
  const showPrevTaxBase = useCeiling && plan2027?.needsPrevTaxBase === true

  const hasError = !ownershipValid || amountError(publishedPriceText) !== null ||
    (useCeiling && (amountError(prevBaseText) !== null ||
      (showPrevTaxBase && amountError(prevTaxBaseText) !== null) ||
      (applyUrbanArea && amountError(prevUrbanText) !== null)))

  const ready = supported && publishedPrice > 0 && !hasError
  const result = !ready ? null : plan2027 ? plan2027.result : calcPropertyTax(input)
  const ifExtended = ready && plan2027 ? plan2027.ifExtended : []

  // 상한은 본세와 도시지역분에 따로 적용되고, 2027년에는 조건마다 쓰는 전년도 금액도 다르다.
  const prevTexts = { base: prevBaseText, urban: prevUrbanText, taxBase: prevTaxBaseText }
  const statusOf = (r: PropertyTaxResult) =>
    ceilingStatus(r, prevTexts, applyUrbanArea, showPrevTaxBase && r.rateType === '일반세율')
  const ceiling = result && useCeiling ? statusOf(result) : null
  const zeroInput = useCeiling && hasZeroInput(prevTexts, [
    'base', ...(applyUrbanArea ? ['urban' as const] : []), ...(showPrevTaxBase ? ['taxBase' as const] : []),
  ])
  const scenarios = result && ifExtended.length > 0
    ? [{ label: '공포된 법령 기준', result }, ...ifExtended].map((s) => ({ ...s, ceiling: useCeiling ? statusOf(s.result) : null }))
    : []
  const comparison = useCeiling && scenarios.length > 0
    ? comparisonNotes(scenarios.flatMap((s) => s.ceiling ?? []), prevTexts, showPrevTaxBase)
    : null

  return (
    <main className="max-w-3xl mx-auto px-4 py-10">
      <div className="mb-8">
        <div className="flex items-center gap-2 mb-3">
          <span className="inline-block px-2 py-0.5 text-xs font-semibold rounded-md bg-blue-50 text-blue-700">재산세</span>
        </div>
        <h1 className="text-3xl font-bold text-slate-900 mb-3 leading-tight">재산세 계산기</h1>
        <p className="text-slate-500">
          주택 공시가격으로 {PROPERTY_TAX_YEARS.join('년·')}년 연간 재산세와 7월·9월 납부액을 계산합니다.
          1세대 1주택 특례세율과 공정시장가액비율, 도시지역분, 지방교육세, 세부담상한을 반영합니다.
        </p>
        <NoticePaymentLink calculator="property-tax-calculator" />
      </div>

      <div className="space-y-6">
        {/* ── 입력 ── */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 [@media(max-width:19em)]:px-2 space-y-5">
          <h2 className="text-lg font-bold text-slate-800">기본 정보</h2>

          <div role="group" aria-labelledby="tax-year-label">
            <p id="tax-year-label" className="text-sm font-medium text-slate-700">과세연도 (6월 1일 기준)</p>
            <div className="mt-1 flex gap-2">
              {PROPERTY_TAX_YEARS.map((y) => (
                <button
                  key={y}
                  type="button"
                  aria-pressed={year === y}
                  onClick={() => setChosenYear(y)}
                  className={`min-w-0 flex-1 rounded-xl border py-2 text-sm font-semibold [@media(max-width:19em)]:text-[min(0.875rem,7vw)] transition-colors ${
                    year === y ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                  }`}
                >
                  {y}년
                </button>
              ))}
            </div>
            <label className="mt-1 flex w-fit items-center gap-2 py-1 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                id="autoYear"
                checked={chosenYear === null}
                onChange={(e) => setChosenYear(e.target.checked ? null : year)}
                className="h-4 w-4 shrink-0"
              />
              올해로 자동 설정
            </label>
            {supported ? (
              <p className="text-xs text-slate-500">
                입력값은 과세연도마다 따로 보관합니다. 2026년 고지서를 확인하려면 2026년을 고르세요.
              </p>
            ) : (
              <p id="tax-year-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">
                {year}년 재산세 기준은 아직 확인하지 않아 계산하지 않습니다. {PROPERTY_TAX_YEARS.join('년이나 ')}년을 선택하면 그해 기준으로 계산합니다.
              </p>
            )}
            {canCopy2026 && (
              <button
                type="button"
                onClick={() => update({
                  publishedPriceText: form2026.publishedPriceText,
                  isSingleHome: form2026.isSingleHome,
                  ownershipText: form2026.ownershipText,
                  applyUrbanArea: form2026.applyUrbanArea,
                })}
                className="mt-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-left text-sm font-medium text-slate-700 hover:border-slate-500"
              >
                2026년 입력 가져오기 (전년도 세액 제외)
              </button>
            )}
          </div>

          <label className="block">
            <span className="text-sm font-medium text-slate-700">주택 공시가격</span>
            <div className="mt-1 flex items-center gap-2">
              <input
                inputMode="numeric"
                pattern="[0-9,]*"
                value={formatAmount(publishedPriceText)}
                onChange={(e) => update({ publishedPriceText: e.target.value })}
                aria-invalid={amountError(publishedPriceText) !== null}
                placeholder="예) 500000000 (5억원)"
                className="w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-right [@media(max-width:19em)]:px-1.5 [@media(max-width:19em)]:text-[min(1rem,5vw)]"
              />
              <span className="shrink-0 text-sm text-slate-500">원</span>
            </div>
            {amountError(publishedPriceText) && (
              <span role="alert" className="mt-1 block text-xs font-semibold text-red-600">
                {amountError(publishedPriceText)}
              </span>
            )}
            {publishedPrice > 0 && (
              <span className="mt-1 block text-xs text-slate-500">{eokMan(publishedPrice)}</span>
            )}
          </label>

          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700">1세대 1주택 여부</span>
            <button
              type="button"
              aria-pressed={isSingleHome}
              onClick={() => update({ isSingleHome: !isSingleHome })}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${
                isSingleHome ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {isSingleHome ? '1세대 1주택' : '그 외(다주택 등)'}
            </button>
          </div>

          <label className="block">
            <span className="text-sm font-medium text-slate-700">소유지분율</span>
            <div className="mt-1 flex items-center gap-2">
              <input
                inputMode="numeric"
                pattern="[0-9,]*"
                value={ownershipText}
                onChange={(e) => update({ ownershipText: e.target.value })}
                aria-invalid={!ownershipValid}
                className="w-24 min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-right"
              />
              <span className="text-sm text-slate-500">%</span>
            </div>
            {ownershipError && (
              <span role="alert" className="mt-1 block text-xs font-semibold text-red-600">
                {ownershipError}
              </span>
            )}
          </label>

          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700">도시지역분 적용</span>
            <button
              type="button"
              aria-pressed={applyUrbanArea}
              onClick={() => update({ applyUrbanArea: !applyUrbanArea })}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${
                applyUrbanArea ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {applyUrbanArea ? '적용' : '미적용'}
            </button>
          </div>

          {/* ── 선택: 세부담상한 ── */}
          <div className="rounded-xl bg-slate-50 p-4 [@media(max-width:19em)]:px-2">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={useCeiling} onChange={(e) => update({ useCeiling: e.target.checked })} />
              <span className="text-sm font-medium text-slate-700">세부담상한 적용 (전년도 세액 입력)</span>
            </label>

            {useCeiling && (
              <div className="mt-3 space-y-3">
                <label className="block">
                  <span className="text-xs text-slate-600">전년도 재산세 본세</span>
                  <input
                    inputMode="numeric"
                    pattern="[0-9,]*"
                    value={formatAmount(prevBaseText)}
                    onChange={(e) => update({ prevBaseText: e.target.value })}
                    aria-invalid={amountError(prevBaseText) !== null}
                    placeholder="원"
                    className="mt-1 w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-right [@media(max-width:19em)]:px-1.5 [@media(max-width:19em)]:text-[min(1rem,5vw)]"
                  />
                  {amountError(prevBaseText) && (
                    <span role="alert" className="mt-1 block text-xs font-semibold text-red-600">
                      {amountError(prevBaseText)}
                    </span>
                  )}
                  {showPrevTaxBase && (
                    <span className="mt-1 block text-xs text-slate-500">
                      2026년에 고지된 금액입니다. 특례세율이 이어질 때의 본세 상한에만 씁니다.
                    </span>
                  )}
                </label>
                {applyUrbanArea && (
                  <label className="block">
                    <span className="text-xs text-slate-600">전년도 도시지역분</span>
                    <input
                      inputMode="numeric"
                      pattern="[0-9,]*"
                      value={formatAmount(prevUrbanText)}
                      onChange={(e) => update({ prevUrbanText: e.target.value })}
                      aria-invalid={amountError(prevUrbanText) !== null}
                      placeholder="원"
                      className="mt-1 w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-right [@media(max-width:19em)]:px-1.5 [@media(max-width:19em)]:text-[min(1rem,5vw)]"
                    />
                    {amountError(prevUrbanText) && (
                      <span role="alert" className="mt-1 block text-xs font-semibold text-red-600">
                        {amountError(prevUrbanText)}
                      </span>
                    )}
                  </label>
                )}
                {showPrevTaxBase && (
                  <label className="block">
                    <span className="text-xs text-slate-600">전년도(2026년) 과세표준</span>
                    <input
                      inputMode="numeric"
                      pattern="[0-9,]*"
                      value={formatAmount(prevTaxBaseText)}
                      onChange={(e) => update({ prevTaxBaseText: e.target.value })}
                      aria-invalid={amountError(prevTaxBaseText) !== null}
                      aria-describedby="prev-tax-base-hint"
                      placeholder="원"
                      className="mt-1 w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-right [@media(max-width:19em)]:px-1.5 [@media(max-width:19em)]:text-[min(1rem,5vw)]"
                    />
                    {amountError(prevTaxBaseText) && (
                      <span role="alert" className="mt-1 block text-xs font-semibold text-red-600">
                        {amountError(prevTaxBaseText)}
                      </span>
                    )}
                    <span id="prev-tax-base-hint" className="mt-1 block text-xs text-slate-500">
                      2026년 재산세 고지서의 과세표준입니다. 공포된 법령 기준의 본세 상한에만 씁니다. 2027년에 특례세율이 적용되지 않으면 2026년에도
                      적용되지 않은 것으로 보고 상한을 비교하므로(지방세법 시행령 제118조 제3호), 고지된 본세
                      대신 과세표준에 표준세율을 적용한 금액을 씁니다.
                    </span>
                  </label>
                )}
                {zeroInput && (
                  <p className="text-xs font-semibold text-slate-700">
                    <span className="whitespace-nowrap">0원</span>은 상한 계산에 쓰지 않습니다. 전년도에
                    비과세·감면을 받았고 올해는 받지 않는다면, 전년도에도 받지 않은 것으로 보고 계산한 금액을
                    입력하세요. (지방세법 시행령 제118조 제3호)
                  </p>
                )}
                <p className="text-xs text-slate-500">
                  입력하지 않은 항목은 세부담상한을 적용하지 않습니다. 본세와 도시지역분은 각각
                  전년도 상당액을 기준으로 독립적으로 상한이 적용됩니다.
                </p>
                <p className="text-xs text-slate-500">
                  2024년 전에 재산세가 과세된 적이 있는 주택에만 2028년까지 적용됩니다. 2024년 이후 처음
                  과세된 주택이라면 선택하지 마세요. (지방세법 법률 제19230호 부칙 제15조)
                </p>
                {!isSingleHome && (
                  <p className="text-xs text-slate-500">
                    전년도에 1세대 1주택 특례세율로 고지됐다면 고지된 본세 대신 표준세율로 다시 계산한 금액을
                    입력하세요. 고지된 본세를 그대로 넣으면 상한이 실제보다 낮게 계산됩니다. (지방세법 시행령
                    제118조 제3호)
                  </p>
                )}
              </div>
            )}
          </div>
        </section>

        {/* ── 결과 ── */}
        {!result && (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
            {!supported
              ? `${year}년은 계산하지 않습니다`
              : hasError
              ? '입력 오류를 수정하면 계산 결과를 확인할 수 있습니다'
              : '공시가격을 입력하면 예상 재산세가 계산됩니다.'}
          </div>
        )}

        {result && (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 [@media(max-width:19em)]:px-2 space-y-4">
            <h2 className="text-lg font-bold text-slate-800">계산 결과</h2>
            {ifExtended.length > 0 && (
              <p className="text-sm font-semibold text-orange-700">
                {year}년 조건부 예상액 — 공포된 법령으로 계산한 금액입니다. 1세대 1주택 특례가 이어질 때의 금액은 아래에 따로 계산했습니다.
              </p>
            )}

            <dl className="divide-y divide-slate-100">
              <Row label="주택 전체 과세표준" value={won(result.taxBase)} />
              <Row label="재산세 본세" value={won(result.baseTax)} />
              {applyUrbanArea && <Row label="도시지역분" value={won(result.urbanTax)} />}
              <Row label="지방교육세" value={won(result.eduTax)} />
              <Row label="연간 예상 세액" value={won(result.annualTotal)} strong />
              <Row label={`${year}년 7월 예상 납부액`} value={won(result.july)} strong />
              <Row
                label={`${year}년 9월 예상 납부액`}
                value={result.lumpSumEligible ? '0원 (7월 일괄 예상)' : won(result.sept)}
                strong
              />
            </dl>

            {is2027 && (
              <PropertyTax2027Notes
                scenarios={scenarios}
                pending={plan2027?.pending ?? []}
                notes={comparison?.notes ?? ['세부담상한을 선택하지 않아 모든 조건에 적용하지 않았습니다. 적용 대상 주택이면 금액과 조건별 차이가 달라질 수 있습니다.']}
              />
            )}

            {/* 계산 상세 */}
            <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600 space-y-1">
              <p className="font-semibold text-slate-700">계산 상세</p>
              <p>적용 공정시장가액비율: {(result.fmvRatio * 100).toFixed(0)}%</p>
              <p>적용 세율: {result.rateType}</p>
              {ceiling ? (
                <>
                  <p>본세 세부담상한: {ceiling.base}</p>
                  {ceiling.urban !== null && <p>도시지역분 세부담상한: {ceiling.urban}</p>}
                </>
              ) : (
                <p>세부담상한: 선택하지 않음</p>
              )}
              <p>소유지분율: {Math.round(result.ownershipRatio * 100)}%</p>
              {result.ownershipRatio < 1 && (
                <p className="text-slate-500">
                  과세표준은 주택 전체 기준이며, 세액에는 소유지분율{' '}
                  {Math.round(result.ownershipRatio * 100)}%가 반영되었습니다.
                </p>
              )}
              <p>7월 일괄부과 가능: {result.lumpSumEligible ? '예 (예상)' : '아니오'}</p>
            </div>

            {/* 안내 문구 */}
            <div className="space-y-2 text-xs leading-relaxed text-slate-500">
              {result.lumpSumEligible && (
                <p>
                  연간 주택분 재산세가 20만 원 이하인 경우 지방자치단체 조례에 따라 7월에 한꺼번에
                  부과될 수 있습니다. 실제 고지 방식은 관할 지방자치단체에서 확인하세요.
                </p>
              )}
              <p>
                과세표준상한제는 반영하지 않습니다. 공시가격이 전년보다 약 5.3% 넘게 오르면 실제 과세표준과
                세액이 이보다 적을 수 있습니다. (지방세법 제110조 제3항, 같은 법 시행령 제109조의2)
              </p>
              <p>
                본 계산기는 주택분 재산세와 지방교육세만 산정합니다. 고지서에 함께 나오는 소방분 지역자원시설세와
                조례에 따른 세율 조정, 감면은 포함하지 않습니다. 세액은 <span className="whitespace-nowrap">1원</span> 단위로
                반올림해 표시하며, 고지서는 <span className="whitespace-nowrap">10원</span> 미만 끝수를 버리므로 몇십 원 안쪽의 차이가 날 수 있습니다. (지방세기본법 제59조)
              </p>
              <p>참고용 금액입니다. 정확한 세액은 관할 지방자치단체 고지서를 기준으로 합니다.</p>
            </div>
          </section>
        )}

        {result && (
          <ResultActions
            title={`재산세 예상액 — ${year}년 주택분`}
            lines={[
              ...(ifExtended.length > 0 ? [{ label: '상태', value: '조건부 예상액 (공포된 법령 기준, 1세대 1주택 특례 미확정)' }] : []),
              { label: '적용 공정시장가액비율', value: `${(result.fmvRatio * 100).toFixed(0)}%` },
              { label: '적용 세율', value: result.rateType },
              { label: '주택 전체 과세표준', value: won(result.taxBase) },
              { label: '재산세 본세', value: won(result.baseTax) },
              ...(applyUrbanArea ? [{ label: '도시지역분', value: won(result.urbanTax) }] : []),
              { label: '지방교육세', value: won(result.eduTax) },
              { label: '연간 예상 세액', value: won(result.annualTotal) },
              { label: `${year}년 7월 예상 납부액`, value: won(result.july) },
              {
                label: `${year}년 9월 예상 납부액`,
                value: result.lumpSumEligible ? '0원 (7월 일괄 예상)' : won(result.sept),
              },
              ...(ceiling
                ? [
                    { label: '본세 세부담상한', value: ceiling.base },
                    ...(ceiling.urban !== null ? [{ label: '도시지역분 세부담상한', value: ceiling.urban }] : []),
                  ]
                : [{ label: '세부담상한', value: '선택하지 않음' }]),
              ...scenarios.slice(1).flatMap((s) => [
                { label: `${s.label} 연간 예상 세액`, value: won(s.result.annualTotal) },
                ...(s.ceiling ? [{ label: `${s.label} 본세 세부담상한`, value: s.ceiling.base }] : []),
                ...(s.ceiling && s.ceiling.urban !== null ? [{ label: `${s.label} 도시지역분 세부담상한`, value: s.ceiling.urban }] : []),
              ]),
              ...(comparison && !comparison.comparable ? [{ label: '비교 주의', value: '본세 상한을 검토한 금액과 검토하지 못한 금액이 섞여 있어 그대로 비교할 수 없음' }] : []),
              ...(is2027 ? [{ label: '납부기간', value: `${PROPERTY_2027_PAYMENT.july}, ${PROPERTY_2027_PAYMENT.september}` }] : []),
            ]}
            footer={[
              '근거: 지방세법 제110조·제111조·제111조의2·제115조·제122조, 같은 법 시행령 제109조',
              '이 결과는 참고용입니다. 실제 부과 세액은 관할 지방자치단체 고지서를 기준으로 합니다.',
              'taxsim.kr 재산세 계산기',
            ]}
          />
        )}

        {/* 가이드 링크 */}
        <div className="space-y-2 text-sm">
          <Link href="/guide/property-tax" className="block font-semibold text-blue-700 underline">
            → 재산세 계산 방법과 7월·9월 납부기간 가이드
          </Link>
          <Link
            href="/comprehensive-real-estate-tax-calculator"
            className="block font-semibold text-blue-700 underline"
          >
            → 공시가격이 9억원(1세대 1주택은 2026년 12억원·2027년 14억원)을 넘는다면 종합부동산세 계산기
          </Link>
          <Link href="/tax-calendar" className="block font-semibold text-blue-700 underline">
            → 세금 납부 일정 달력
          </Link>
        </div>
      </div>

      <SourceNote calculator="property-tax-calculator" />

      <RelatedCalculators current="property-tax-calculator" />
    </main>
  )
}

/** 결과 한 줄. 금액은 줄이 갈라지지 않고, 자리가 모자라면 항목 이름 아래 줄로 내려간다. */
function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 py-2.5">
      <dt className={`text-sm break-keep ${strong ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>
        {label}
      </dt>
      <dd className={`ml-auto min-w-0 text-right text-sm tabular-nums ${strong ? 'font-semibold text-slate-900' : 'text-slate-800'}`}>
        <AmountText>{value}</AmountText>
      </dd>
    </div>
  )
}
