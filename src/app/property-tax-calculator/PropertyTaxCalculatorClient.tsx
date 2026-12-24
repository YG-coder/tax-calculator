'use client'

// src/app/property-tax-calculator/PropertyTaxCalculatorClient.tsx
// 계산 로직은 calc.ts에 격리(검증 완료). 레이아웃·컬러는 기존 계산기 컨벤션(slate)에 맞춤.

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { calcPropertyTax, TAX_YEAR } from './calc'
import RelatedCalculators from '@/components/RelatedCalculators'
import ResultActions from '@/components/ResultActions'
import SourceNote from '@/components/SourceNote'
import NoticePaymentLink from '@/components/NoticePaymentLink'
import { amountError, amountValue, formatAmount, readPercent } from '@/lib/utils/amount'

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

export default function PropertyTaxCalculatorClient() {
  // 금액·비율은 입력 문자열 그대로 보관하고 공용 파서로 검증한다.
  // (숫자 아닌 문자를 조용히 지우면 -100 -> 100 처럼 의도하지 않은 값으로 계산된다)
  const [publishedPriceText, setPublishedPriceText] = useState<string>('')
  const [isSingleHome, setIsSingleHome] = useState<boolean>(true)
  const [ownershipText, setOwnershipText] = useState<string>('100')
  const [applyUrbanArea, setApplyUrbanArea] = useState<boolean>(true)

  const [useCeiling, setUseCeiling] = useState<boolean>(false)
  const [prevBaseText, setPrevBaseText] = useState<string>('')
  const [prevUrbanText, setPrevUrbanText] = useState<string>('')

  const publishedPrice = amountValue(publishedPriceText)
  const prevBase = amountValue(prevBaseText)
  const prevUrban = amountValue(prevUrbanText)

  const ownership = readPercent(ownershipText)
  const ownershipPct = ownership.value
  const ownershipError =
    ownership.error ?? (ownershipPct > 0 ? null : '소유지분율은 1% 이상 100% 이하로 입력하세요.')
  const ownershipValid = ownershipError === null

  const hasError = !ownershipValid || amountError(publishedPriceText) !== null ||
    (useCeiling && (amountError(prevBaseText) !== null ||
      (applyUrbanArea && amountError(prevUrbanText) !== null)))

  const result = useMemo(() => {
    if (publishedPrice <= 0 || hasError) return null
    return calcPropertyTax({
      publishedPrice,
      isSingleHome,
      ownershipRatio: ownershipPct / 100,
      applyUrbanArea,
      // 빈 입력(0)은 null로 전달 — 0을 유효 전년세액으로 처리해 세액이 0원으로 눌리는 버그 방지.
      prevYearBaseTax: useCeiling && prevBase > 0 ? prevBase : null,
      prevYearUrbanTax:
        useCeiling && applyUrbanArea && prevUrban > 0 ? prevUrban : null,
    })
  }, [publishedPrice, isSingleHome, ownershipPct, hasError, applyUrbanArea, useCeiling, prevBase, prevUrban])

  const ceilingStatus = result
    ? !result.ceilingChecked
      ? '미적용'
      : result.ceilingApplied
      ? `상한 적용됨 (${Math.round(result.ceilingRate * 100)}%)`
      : '검토됨 · 상한 미도달'
    : ''

  return (
    <main className="max-w-3xl mx-auto px-4 py-10">
      <div className="mb-8">
        <div className="flex items-center gap-2 mb-3">
          <span className="inline-block px-2 py-0.5 text-xs font-semibold rounded-md bg-blue-50 text-blue-700">재산세</span>
        </div>
        <h1 className="text-3xl font-bold text-slate-900 mb-3 leading-tight">재산세 계산기</h1>
        <p className="text-slate-500">
          주택 공시가격으로 {TAX_YEAR}년 연간 재산세와 7월·9월 납부액을 계산합니다. 1세대 1주택
          특례세율과 공정시장가액비율, 도시지역분, 지방교육세, 세부담상한을 반영합니다.
        </p>
        <NoticePaymentLink calculator="property-tax-calculator" />
      </div>

      <div className="space-y-6">
        {/* ── 입력 ── */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
          <h2 className="text-lg font-bold text-slate-800">기본 정보</h2>

          <label className="block">
            <span className="text-sm font-medium text-slate-700">주택 공시가격</span>
            <div className="mt-1 flex items-center gap-2">
              <input
                inputMode="numeric"
                pattern="[0-9,]*"
                value={formatAmount(publishedPriceText)}
                onChange={(e) => setPublishedPriceText(e.target.value)}
                aria-invalid={amountError(publishedPriceText) !== null}
                placeholder="예) 500000000 (5억원)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-right"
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
              onClick={() => setIsSingleHome((v) => !v)}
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
                onChange={(e) => setOwnershipText(e.target.value)}
                aria-invalid={!ownershipValid}
                className="w-24 rounded-lg border border-slate-300 px-3 py-2 text-right"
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
              onClick={() => setApplyUrbanArea((v) => !v)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${
                applyUrbanArea ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {applyUrbanArea ? '적용' : '미적용'}
            </button>
          </div>

          {/* ── 선택: 세부담상한 ── */}
          <div className="rounded-xl bg-slate-50 p-4">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={useCeiling} onChange={(e) => setUseCeiling(e.target.checked)} />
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
                    onChange={(e) => setPrevBaseText(e.target.value)}
                    aria-invalid={amountError(prevBaseText) !== null}
                    placeholder="원"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-right"
                  />
                  {amountError(prevBaseText) && (
                    <span role="alert" className="mt-1 block text-xs font-semibold text-red-600">
                      {amountError(prevBaseText)}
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
                      onChange={(e) => setPrevUrbanText(e.target.value)}
                      aria-invalid={amountError(prevUrbanText) !== null}
                      placeholder="원"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-right"
                    />
                    {amountError(prevUrbanText) && (
                      <span role="alert" className="mt-1 block text-xs font-semibold text-red-600">
                        {amountError(prevUrbanText)}
                      </span>
                    )}
                  </label>
                )}
                <p className="text-xs text-slate-500">
                  입력하지 않은 항목은 세부담상한을 적용하지 않습니다. 본세와 도시지역분은 각각
                  전년도 상당액을 기준으로 독립적으로 상한이 적용됩니다.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* ── 결과 ── */}
        {!result && (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
            {hasError ? '입력 오류를 수정하면 계산 결과를 확인할 수 있습니다' : '공시가격을 입력하면 예상 재산세가 계산됩니다.'}
          </div>
        )}

        {result && (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-800">계산 결과</h2>

            <dl className="divide-y divide-slate-100">
              <Row label="주택 전체 과세표준" value={won(result.taxBase)} />
              <Row label="재산세 본세" value={won(result.baseTax)} />
              {applyUrbanArea && <Row label="도시지역분" value={won(result.urbanTax)} />}
              <Row label="지방교육세" value={won(result.eduTax)} />
              <Row label="연간 예상 세액" value={won(result.annualTotal)} strong />
              <Row label={`${TAX_YEAR}년 7월 예상 납부액`} value={won(result.july)} strong />
              <Row
                label={`${TAX_YEAR}년 9월 예상 납부액`}
                value={result.lumpSumEligible ? '0원 (7월 일괄 예상)' : won(result.sept)}
                strong
              />
            </dl>

            {/* 계산 상세 */}
            <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600 space-y-1">
              <p className="font-semibold text-slate-700">계산 상세</p>
              <p>적용 공정시장가액비율: {(result.fmvRatio * 100).toFixed(0)}%</p>
              <p>적용 세율: {result.rateType}</p>
              <p>세부담상한: {ceilingStatus}</p>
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
                실제 부과 세액은 직전연도 과세표준을 기준으로 적용되는 과세표준상한제와 지방자치단체의
                부과 자료에 따라 달라질 수 있습니다.
              </p>
              <p>
                본 계산기는 주택분 재산세만 산정하며 참고용입니다. 정확한 세액은 관할 지방자치단체
                고지서를 기준으로 합니다.
              </p>
            </div>
          </section>
        )}

        {result && (
          <ResultActions
            title={`재산세 예상액 — ${TAX_YEAR}년 주택분`}
            lines={[
              { label: '적용 공정시장가액비율', value: `${(result.fmvRatio * 100).toFixed(0)}%` },
              { label: '적용 세율', value: result.rateType },
              { label: '주택 전체 과세표준', value: won(result.taxBase) },
              { label: '재산세 본세', value: won(result.baseTax) },
              ...(applyUrbanArea ? [{ label: '도시지역분', value: won(result.urbanTax) }] : []),
              { label: '지방교육세', value: won(result.eduTax) },
              { label: '연간 예상 세액', value: won(result.annualTotal) },
              { label: `${TAX_YEAR}년 7월 예상 납부액`, value: won(result.july) },
              {
                label: `${TAX_YEAR}년 9월 예상 납부액`,
                value: result.lumpSumEligible ? '0원 (7월 일괄 예상)' : won(result.sept),
              },
              { label: '세부담 상한', value: ceilingStatus ?? '미검토' },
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
            → {TAX_YEAR}년 재산세 계산 방법과 7월·9월 납부기간 가이드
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

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <dt className={`text-sm ${strong ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>
        {label}
      </dt>
      <dd className={`text-sm tabular-nums ${strong ? 'font-semibold text-slate-900' : 'text-slate-800'}`}>
        {value}
      </dd>
    </div>
  )
}
