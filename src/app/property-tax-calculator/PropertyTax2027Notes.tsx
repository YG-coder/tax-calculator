import AmountText from '@/app/comprehensive-real-estate-tax-calculator/AmountText'
import {
  PROPERTY_2027_PAYMENT,
  PROPERTY_2027_PENDING,
  PROPERTY_2027_VERIFIED_AT,
} from '@/lib/tax/config/verified/property-tax-2027'
import type { PropertyTaxResult } from './calc'
import type { PropertyTax2027 } from './calc2027'
import type { CeilingStatus } from './ceiling'

const won = (n: number) => <AmountText>{Math.round(n).toLocaleString('ko-KR') + '원'}</AmountText>

/** 2027년 결과에만 붙는 안내: 조건별 금액과 세부담상한 상태, 정해지지 않은 항목, 납부기간 */
export default function PropertyTax2027Notes({
  scenarios,
  pending,
  notes,
}: {
  /** 공포된 법령 기준과 특례가 이어질 때. 미확정 항목이 없으면 빈 배열 */
  scenarios: { label: string; result: PropertyTaxResult; ceiling: CeilingStatus | null }[]
  pending: PropertyTax2027['pending']
  /** 조건별 금액을 비교할 때 알아야 할 점 */
  notes: string[]
}) {
  return (
    <>
      {scenarios.length > 0 && (
        <div className="rounded-xl border border-orange-100 bg-orange-50 p-4 [@media(max-width:19em)]:px-2 text-sm text-orange-900">
          <p className="font-semibold">1세대 1주택 특례에 따른 조건별 예상액</p>
          <ul className="mt-2 space-y-2">
            {scenarios.map(({ label, result, ceiling }) => (
              <li key={label}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="min-w-0 break-keep">{label}</span>
                  <span className="ml-auto min-w-0 text-right font-bold tabular-nums">연간 {won(result.annualTotal)}</span>
                </div>
                <p className="text-xs">
                  {result.lumpSumEligible ? (
                    <>7월 일괄 예상 {won(result.july)}</>
                  ) : (
                    <>7월 {won(result.july)} · 9월 {won(result.sept)}</>
                  )}
                </p>
                {ceiling && (
                  <p className="text-xs break-keep">
                    본세 상한: {ceiling.base}
                    {ceiling.urban !== null && (
                      <>
                        <br />
                        도시지역분 상한: {ceiling.urban}
                      </>
                    )}
                  </p>
                )}
              </li>
            ))}
          </ul>
          {notes.map((note) => (
            <p key={note} className="mt-2 text-xs leading-relaxed">{note}</p>
          ))}
          <p className="mt-3 text-xs font-semibold">아직 정해지지 않은 항목 ({PROPERTY_2027_VERIFIED_AT} 확인)</p>
          <ul className="mt-1 list-disc space-y-1.5 pl-5 text-xs leading-relaxed">
            {pending.map((key) => PROPERTY_2027_PENDING[key]).map((p) => (
              <li key={p.topic}>
                <strong>{p.topic}</strong> — {p.detail}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs leading-relaxed text-slate-500">
        2027년 납부기간은 {PROPERTY_2027_PAYMENT.july}, {PROPERTY_2027_PAYMENT.september}입니다. 7월 31일이
        토요일이어서 다음 월요일까지 낼 수 있습니다. (지방세법 제115조, 지방세기본법 제24조)
      </p>
    </>
  )
}
