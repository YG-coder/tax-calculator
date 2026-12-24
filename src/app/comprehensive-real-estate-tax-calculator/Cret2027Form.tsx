'use client'

// 2027년 종합부동산세 입력. 상태는 부모가 연도별로 따로 보관하고 이 파일은 그리기만 한다.
import type { ReactNode } from 'react'
import { CRET_2027_VERIFIED_AT, FAIR_MARKET_2027 } from '@/lib/tax/config/verified/cret-2027'
import type { Cret2027Errors, Cret2027Form as FormState, ResidenceAnswer } from '@/lib/tax/rules/cret-2027-scenarios'
import { formatAmount } from '@/lib/utils/amount'

// 글자를 150~200%로 키운 좁은 화면(폭 19em 이하)에만 여백과 글자를 줄인다. 글자 100%에서는 적용되지 않는다.
const inputClass = 'calc-input pr-8 [@media(max-width:19em)]:px-1.5 [@media(max-width:19em)]:text-[min(1rem,7vw)] [@media(max-width:19.9em)]:placeholder:text-[min(0.9rem,5vw)]'
const unitClass = 'pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-500 [@media(max-width:19em)]:static [@media(max-width:19em)]:block [@media(max-width:19em)]:translate-y-0 [@media(max-width:19em)]:text-right'
const choiceClass = 'min-w-0 flex-1 basis-[7rem] rounded-xl border px-2 py-2 text-sm font-semibold transition-colors [@media(max-width:19em)]:px-1 [@media(max-width:19em)]:text-[min(0.875rem,7vw)]'

interface Props {
  value: FormState
  errors: Cret2027Errors
  onChange: (patch: Partial<FormState>) => void
  /** 2026년에 넣은 값이 있을 때만 */
  onCopyFrom2026?: () => void
}

function Choices<T extends string>({ id, label, hint, options, value, onSelect }: {
  id: string; label: string; hint?: ReactNode; options: readonly (readonly [T, string])[]; value: T; onSelect: (v: T) => void
}) {
  return (
    <div role="group" aria-labelledby={`${id}-label`} aria-describedby={hint ? `${id}-hint` : undefined}>
      <p id={`${id}-label`} className="calc-label">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, text]) => (
          <button key={v} type="button" id={`${id}-${v}`} aria-pressed={value === v} onClick={() => onSelect(v)}
            className={`${choiceClass} ${value === v ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300'}`}>
            {text}
          </button>
        ))}
      </div>
      {hint && <p id={`${id}-hint`} className="calc-hint">{hint}</p>}
    </div>
  )
}

const RESIDENCE: readonly (readonly [ResidenceAnswer, string])[] = [['yes', '거주'], ['no', '거주하지 않음'], ['unknown', '모름 · 모두 보기']]

export default function Cret2027Form({ value: f, errors, onChange, onCopyFrom2026 }: Props) {
  const joint = f.ownership === 'spouseJoint'
  const general = f.ownership === 'general'
  const special = joint && f.householdSingleHome

  const field = (id: keyof FormState, label: ReactNode, unit: string, hint: ReactNode, options: { placeholder?: string; money?: boolean } = {}) => {
    const error = errors[id]
    const text = f[id] as string
    return (
      <div className="min-w-0">
        <label htmlFor={id} className="calc-label">{label}</label>
        <div className="relative">
          <input type="text" inputMode={id === 'ownershipPercent' ? 'decimal' : 'numeric'} id={id}
            value={options.money ? formatAmount(text) : text}
            onChange={(e) => onChange({ [id]: e.target.value })}
            aria-invalid={error !== undefined} aria-describedby={error ? `${id}-error ${id}-hint` : `${id}-hint`}
            placeholder={options.placeholder} className={inputClass} />
          <span className={unitClass}>{unit}</span>
        </div>
        {error && <p id={`${id}-error`} role="alert" className="mt-1 text-xs font-semibold text-red-600">{error}</p>}
        <p id={`${id}-hint`} className="calc-hint">{hint}</p>
      </div>
    )
  }
  const money = { placeholder: '예: 1,200,000', money: true }

  const credits = (spouse: boolean) => (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-4">
      {field(spouse ? 'spouseAge' : 'age', '만 나이', '세', '60세부터 공제', { placeholder: '예: 65' })}
      {field(spouse ? 'spouseHoldingYears' : 'holdingYears', '보유기간', '년', '5년부터 공제', { placeholder: '예: 12' })}
      {field(spouse ? 'spouseResidenceYears' : 'residenceYears', '거주기간', '년', '보유한 동안 살았던 기간의 합계', { placeholder: '예: 8' })}
    </div>
  )

  return (
    <>
      {onCopyFrom2026 && (
        <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-xs leading-relaxed text-slate-700 [@media(max-width:19em)]:px-2">
          <button type="button" id="copyFrom2026" onClick={onCopyFrom2026} className="text-left text-sm font-semibold text-blue-700 underline">2026년에 넣은 값 가져오기</button>
          <p className="mt-1">공시가격·소유 형태·지분율·주택 수를 가져오고 나이와 보유기간에는 1을 더합니다. 해마다 달라지는 재산세와 직전년도 세액은 가져오지 않습니다.</p>
        </div>
      )}

      <div>
        <label htmlFor="ownership" className="calc-label">소유 형태</label>
        <select id="ownership" value={f.ownership} onChange={(e) => onChange({ ownership: e.target.value as FormState['ownership'], propertyTaxPaid: '', prevYearTotalTax: '', spousePrevYearTotalTax: '', prevYearTotalTaxSpecial: '' })}
          className="block w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-base font-medium text-slate-900 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500 [@media(max-width:19em)]:px-1 [@media(max-width:19em)]:text-[min(1rem,6vw)]">
          <option value="oneHouse">1세대 1주택 단독</option>
          <option value="spouseJoint">부부 공동명의</option>
          <option value="general">그 밖 (여러 채 등)</option>
        </select>
        <p className="calc-hint">
          {general ? '본인이 2채 이상을 갖고 있거나, 1채라도 세대원이 다른 주택을 가진 경우입니다. 공동명의 주택은 본인 지분만큼만 합계에 넣으세요.'
            : joint ? '부부가 한 채를 나눠 가진 경우입니다. 본인이나 배우자가 다른 주택도 갖고 있으면 ‘그 밖’을 고르고 사람별로 계산하세요.'
              : '세대원 가운데 한 사람만 주택 한 채를 가진 경우입니다. 일시적 2주택·상속주택 등 두 채를 1주택으로 보는 경우는 세액공제를 나눠 계산해야 해서 지원하지 않습니다.'}
        </p>
      </div>

      {field('publishedPrice', <>{joint ? '주택 전체 공시가격' : general ? '주택 공시가격 합계' : '주택 공시가격'} <span className="text-red-400">*</span></>, '원',
        <>{joint && '지분을 나누기 전 금액입니다. '}시가가 아니라 2027년 공시가격입니다. 아직 공시되지 않았다면 예상 금액을 넣으세요.</>, { placeholder: '예: 2,000,000,000', money: true })}

      {joint && field('ownershipPercent', '본인 지분율', '%', '배우자 지분은 나머지로 계산합니다')}
      {joint && (
        <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 [@media(max-width:19em)]:px-2">
          <input id="householdSingleHome" type="checkbox" checked={f.householdSingleHome} onChange={(e) => onChange({ householdSingleHome: e.target.checked, prevYearTotalTaxSpecial: '' })} className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300" />
          <label htmlFor="householdSingleHome" className="min-w-0 text-sm leading-relaxed text-slate-700">
            <span className="font-semibold text-slate-800">우리 세대는 이 주택 한 채만 갖고 있다</span>
            <span className="mt-0.5 block text-xs text-slate-500">함께 사는 가족이 다른 주택을 갖고 있으면 해제하세요. 공제금액이 달라지고 공동명의 특례를 신청할 수 없습니다.</span>
          </label>
        </div>
      )}

      {general && field('houseCount', '본인이 소유한 주택 수', '채', '2027년에는 3채 이상이면 과세표준 12억원 초과분부터 세율이 더 높습니다')}

      <Choices id="residence" label={general ? '소유한 주택에 거주하나요? (6월 1일 기준)' : joint ? '본인이 이 주택에 거주하나요? (6월 1일 기준)' : '이 주택에 거주하나요? (6월 1일 기준)'}
        options={RESIDENCE} value={f.residence} onSelect={(v) => onChange({ residence: v })}
        hint={general ? '거주하는 주택의 비중만큼 공제가 늘어납니다.' : joint ? '거주하면 각자 9억원, 아니면 6억원을 공제합니다.' : '거주하면 14억원, 아니면 12억원을 공제합니다. 거주하지 않아도 공시가격 14억원까지는 납세의무가 없습니다.'} />
      {joint && <Choices id="spouseResidence" label="배우자도 이 주택에 거주하나요?" options={RESIDENCE} value={f.spouseResidence} onSelect={(v) => onChange({ spouseResidence: v })} />}
      {general && f.residence !== 'no' && field('residenceHousePrice', '거주하는 주택의 공시가격', '원', f.residence === 'unknown' ? '비워 두면 공제가 가장 큰 경우와 가장 작은 경우를 보여 줍니다' : '합계에 넣은 금액 가운데 거주하는 주택의 본인 몫입니다', { placeholder: '예: 900,000,000', money: true })}

      {(f.ownership === 'oneHouse' || special) && (
        <fieldset className="min-w-0 space-y-3">
          <legend className="calc-label">{special ? '본인의 세액공제 조건 (선택)' : '세액공제 조건 (선택)'}</legend>
          {credits(false)}
          <p className="calc-hint">모두 2027년 6월 1일까지 채운 햇수입니다. 1년이 안 되는 기간은 버리세요. 거주기간과 보유기간 공제는 더하지 않고 큰 쪽 하나만 씁니다.</p>
        </fieldset>
      )}

      <details className="rounded-xl border border-slate-200 bg-white p-4 [@media(max-width:19em)]:px-2">
        <summary className="cursor-pointer text-sm font-semibold text-slate-800">더 정확하게 계산하기 (선택 입력)</summary>
        <div className="mt-4 space-y-4">
          {special && (
            <fieldset className="min-w-0 space-y-3">
              <legend className="calc-label">배우자의 세액공제 조건</legend>
              {credits(true)}
              <p className="calc-hint">배우자를 납세의무자로 정해 특례를 신청할 때만 씁니다.</p>
            </fieldset>
          )}
          {field('propertyTaxPaid', joint ? '2027년 재산세 본세 (주택 전체)' : '2027년 재산세 본세', '원',
            <>비워 두면 표준세율로 추정합니다. <span className="whitespace-nowrap">0원</span>이면 0을 넣으세요. 도시지역분과 지방교육세는 빼고 넣습니다.{joint && ' 부부에게 부과된 금액을 더해 넣으면 지분대로 나눕니다.'}{general && ' 여러 채의 재산세는 집마다 따로 매겨지므로 추정액이 실제보다 클 수 있습니다. 고지된 금액의 합계를 넣어야 정확합니다.'}</>, money)}
          {field('prevYearTotalTax', joint ? '2026년 총세액상당액 (본인 지분)' : '2026년 총세액상당액', '원', '2026년 재산세와 종합부동산세를 더한 금액입니다. 농어촌특별세는 빼고, 세부담 상한을 적용하기 전 금액을 넣으세요. 비우면 상한을 검토하지 않습니다.', money)}
          {joint && field('spousePrevYearTotalTax', '2026년 총세액상당액 (배우자 지분)', '원', '비우면 배우자 몫의 상한을 검토하지 않습니다', money)}
          {special && field('prevYearTotalTaxSpecial', '2026년 총세액상당액 (특례 기준)', '원', '한 사람이 주택 전체를 납세한다고 보고 계산한 금액입니다. 비우면 특례 금액의 상한을 검토하지 않습니다', money)}
          {FAIR_MARKET_2027.decreedPercent === null && field('fairMarketPercent', '공정시장가액비율 가정', '%', `${CRET_2027_VERIFIED_AT.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1년 $2월 $3일')}까지 2027년 비율이 정해지지 않았습니다. 법률이 허용하는 ${FAIR_MARKET_2027.legalMinPercent}~${FAIR_MARKET_2027.legalMaxPercent}% 안에서 바꿔 볼 수 있습니다.`)}
        </div>
      </details>
    </>
  )
}
