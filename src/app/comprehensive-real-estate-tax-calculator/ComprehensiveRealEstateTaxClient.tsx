'use client'

import { withParticle } from "@/lib/korean";
// src/app/comprehensive-real-estate-tax-calculator/ComprehensiveRealEstateTaxClient.tsx
import { useState, useSyncExternalStore } from 'react'
import RelatedCalculators from '@/components/RelatedCalculators'
import ResultActions from '@/components/ResultActions'
import SourceNote from '@/components/SourceNote'
import {
    BASIC_DEDUCTION_GENERAL,
    BASIC_DEDUCTION_ONE_HOUSE,
    CRET_TAX_YEAR,
    calculateComprehensiveRealEstateTax,
    compareJointOneHouseSpecial,
    type CretInput,
    type CretResult,
    type JointComparison,
    type OwnershipType,
} from '@/lib/tax/rules/comprehensive-real-estate'
import { todayInSeoul } from '@/lib/tax/rules/freelancer'
import {
    EMPTY_CRET_2027_FORM,
    cret2027Errors,
    cret2027FormFrom2026,
    cret2027Missing,
    cret2027Scenarios,
    type Cret2027Form as Cret2027FormState,
} from '@/lib/tax/rules/cret-2027-scenarios'
import { amountError, amountValue, formatAmount } from '@/lib/utils/amount'
import { subscribeSeoulDay } from '@/lib/utils/seoul-day'
import AmountText from './AmountText'
import Cret2027Form from './Cret2027Form'
import Cret2027Result from './Cret2027Result'

/** 법령 원문으로 확인해 계산하는 과세연도. 확인하지 않은 해에 앞 해의 기준을 이어 쓰지 않는다. */
const CRET_YEARS = [2026, 2027] as const

const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`
/** 지분율(0~1)을 퍼센트 문자열로 */
const sharePercent = (ratio: number) => `${Math.round(ratio * 1e6) / 1e4}%`

const selectClass =
    'block w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-base font-medium text-slate-900 transition-colors hover:border-slate-300 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500 [@media(max-width:19em)]:px-1 [@media(max-width:19em)]:text-[min(1rem,5.8vw)]'
// 글자를 150~200%로 키운 좁은 화면(폭 19em 이하)에만 여백과 글자를 줄인다. 글자 100%에서는 적용되지 않는다.
const inputClass = 'calc-input pr-8 [@media(max-width:19em)]:px-1.5 [@media(max-width:19em)]:text-[min(1rem,7vw)] [@media(max-width:19.9em)]:placeholder:text-[min(0.9rem,5vw)]'
const unitClass = 'pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-500 [@media(max-width:19em)]:static [@media(max-width:19em)]:block [@media(max-width:19em)]:translate-y-0 [@media(max-width:19em)]:text-right'

function intError(text: string, max: number, label: string): string | null {
    const raw = text.trim()
    if (raw === '') return null
    if (!/^\d+$/.test(raw)) return `${withParticle(label, "을/를")} 숫자로 입력해 주세요`
    if (Number(raw) > max) return `${withParticle(label, "은/는")} ${max} 이하로 입력해 주세요`
    return null
}

function Toggle({
    id, label, hint, checked, disabled, onChange,
}: { id: string; label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
    return (
        <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 [@media(max-width:19em)]:px-2">
            <input
                id={id}
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={(e) => onChange(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300"
            />
            <label htmlFor={id} className="min-w-0 text-sm leading-relaxed text-slate-700">
                <span className="font-semibold text-slate-800"><AmountText>{label}</AmountText></span>
                {hint && <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>}
            </label>
        </div>
    )
}

/** @param initialDate 서버가 정한 한국시간 오늘. 정적 HTML과 첫 렌더가 같은 값을 쓴다. */
export default function ComprehensiveRealEstateTaxClient({ initialDate = todayInSeoul() }: { initialDate?: string } = {}) {
    // 과세연도. null 이면 자동(한국시간 올해), 값이 있으면 직접 고른 해를 유지한다.
    const today = useSyncExternalStore(subscribeSeoulDay, () => todayInSeoul(), () => initialDate)
    const [chosenYear, setChosenYear] = useState<number | null>(null)
    const year = chosenYear ?? Number(today.slice(0, 4))
    const supported = CRET_YEARS.some((y) => y === year)

    // 2027년 입력. 공시가격·나이·재산세처럼 해마다 뜻이 달라지는 값이 섞이지 않게 2026년 입력과 따로 둔다.
    const [form2027, setForm2027] = useState<Cret2027FormState>(EMPTY_CRET_2027_FORM)

    // 아래는 2026년 입력
    const [publishedPrice, setPublishedPrice] = useState('')
    const [ownershipType, setOwnershipType] = useState<OwnershipType>('sole')
    const [ownershipPercent, setOwnershipPercent] = useState('50')
    const [applyJointSpecial, setApplyJointSpecial] = useState(false)
    const [householdSingleHome, setHouseholdSingleHome] = useState(true)
    const [isOneHouse, setIsOneHouse] = useState(true)
    const [houseCount, setHouseCount] = useState('1')
    const [age, setAge] = useState('')
    const [holdingYears, setHoldingYears] = useState('')
    const [propertyTaxPaid, setPropertyTaxPaid] = useState('')
    const [prevYearTotalTax, setPrevYearTotalTax] = useState('')
    const [electronicNotice, setElectronicNotice] = useState(false)
    const assumeLatestRules = false

    const isJoint = ownershipType === 'spouseJoint'

    const eligibleForJointSpecial = householdSingleHome && Number(houseCount) === 1

    function clearEnteredTaxes() {
        setPropertyTaxPaid('')
        setPrevYearTotalTax('')
        setElectronicNotice(false)
    }

    function changeJointSpecial(selected: boolean) {
        if (selected === applyJointSpecial || (selected && !eligibleForJointSpecial)) return
        clearEnteredTaxes()
        setApplyJointSpecial(selected)
    }

    const ownershipError = (() => {
        const raw = ownershipPercent.trim()
        if (raw === '') return '지분율을 입력해 주세요'
        if (!/^\d+(\.\d+)?$/.test(raw)) return '지분율을 숫자로 입력해 주세요'
        const v = Number(raw)
        if (v <= 0 || v > 100) return '지분율은 0 초과 100 이하로 입력해 주세요'
        return null
    })()

    const ageError = intError(age, 130, '나이')
    const holdingError = intError(holdingYears, 130, '보유기간')
    const houseCountError = (() => {
        const raw = houseCount.trim()
        if (raw === '') return '주택 수를 입력해 주세요'
        if (!/^\d+$/.test(raw) || Number(raw) < 1) return '주택 수는 1 이상의 정수로 입력해 주세요'
        if (Number(raw) > 100) return '주택 수는 100 이하로 입력해 주세요'
        return null
    })()

    const ready =
        amountValue(publishedPrice) > 0 &&
        amountError(publishedPrice) === null &&
        amountError(propertyTaxPaid) === null &&
        amountError(prevYearTotalTax) === null &&
        ageError === null &&
        holdingError === null &&
        houseCountError === null &&
        (!isJoint || ownershipError === null)

    function buildResult(): CretResult | null {
        if (!ready) return null
        const input: CretInput = {
            electronicNotice,
            year: CRET_TAX_YEAR,
            publishedPriceTotal: amountValue(publishedPrice),
            ownershipType,
            ownershipRatio: isJoint ? Number(ownershipPercent) / 100 : 1,
            applyJointOneHouseSpecial: isJoint && applyJointSpecial,
            householdSingleHome,
            isOneHouseOneHousehold: !isJoint && isOneHouse,
            houseCount: Number(houseCount),
            age: age.trim() === '' ? null : Number(age),
            holdingYears: holdingYears.trim() === '' ? null : Number(holdingYears),
            propertyTaxPaid: propertyTaxPaid.trim() === '' ? null : amountValue(propertyTaxPaid),
            prevYearTotalTax: prevYearTotalTax.trim() === '' ? null : amountValue(prevYearTotalTax),
            assumeLatestRules,
        }
        return calculateComprehensiveRealEstateTax(input)
    }

    const result = buildResult()

    /** 공동명의에서 특례 신청 여부를 비교한다. 배우자 몫은 배우자 지분으로 따로 계산한다. */
    function buildComparison(): JointComparison | null {
        // 특례는 세대가 그 주택 한 채만 가진 경우에만 신청할 수 있으므로, 그렇지 않으면 비교하지 않는다.
        if (!ready || !isJoint || !eligibleForJointSpecial) return null
        return compareJointOneHouseSpecial({
            year: CRET_TAX_YEAR,
            publishedPriceTotal: amountValue(publishedPrice),
            ownershipRatio: Number(ownershipPercent) / 100,
            age: age.trim() === '' ? null : Number(age),
            holdingYears: holdingYears.trim() === '' ? null : Number(holdingYears),
            propertyTaxPaid: propertyTaxPaid.trim() === '' ? null : amountValue(propertyTaxPaid),
            prevYearTotalTax: prevYearTotalTax.trim() === '' ? null : amountValue(prevYearTotalTax),
            enteredForSpecial: applyJointSpecial,
            assumeLatestRules,
        })
    }

    const comparison = buildComparison()

    /** 공동명의에서 재산세·직전년도 세액을 어느 기준으로 입력하는지 */
    const jointBasisHint = !isJoint
        ? ''
        : applyJointSpecial
          ? ' 특례 신청은 주택 전체 기준으로 계산하므로 부부에게 부과된 금액을 합쳐 입력하세요.'
          : ' 특례를 신청하지 않으면 본인 지분에 부과된 금액만 입력하세요.'

    const summaryLines = result?.ok
        ? [
              { label: '과세연도', value: `${result.year}년` },
              { label: '판정', value: result.treatedAsOneHouse ? '1세대 1주택자' : '일반 소유자' },
              ...result.steps.map((s) => ({ label: s.label, value: s.value, note: s.expression })),
          ]
        : []

    const yearPicker = (
        <div role="group" aria-labelledby="tax-year-label">
            <p id="tax-year-label" className="calc-label">과세연도 (6월 1일 기준)</p>
            <div className="flex gap-2">
                {CRET_YEARS.map((y) => (
                    <button
                        key={y}
                        type="button"
                        aria-pressed={year === y}
                        onClick={() => setChosenYear(y)}
                        className={`min-w-0 flex-1 rounded-xl border py-2 text-sm font-semibold [@media(max-width:19em)]:text-[min(0.875rem,7vw)] transition-colors ${year === y ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300'}`}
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
                    className="h-4 w-4 shrink-0 accent-blue-600"
                />
                올해로 자동 설정
            </label>
            {supported ? (
                <p className="calc-hint">입력값은 과세연도마다 따로 보관합니다. 2026년 고지서를 검산하려면 2026년을 고르세요.</p>
            ) : (
                <p id="tax-year-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">
                    {year}년 종합부동산세 기준은 아직 확인하지 않아 계산하지 않습니다. {CRET_YEARS.join('년이나 ')}년을 선택하면 그해 기준으로 계산합니다.
                </p>
            )}
        </div>
    )

    if (year !== 2026) {
        const errors2027 = cret2027Errors(form2027)
        const scenarios = supported ? cret2027Scenarios(form2027) : null
        return (
            <>
                <div className="calc-card space-y-5 p-6 [@media(max-width:19em)]:px-2">
                    <h2 className="text-base font-bold text-slate-800">보유 주택 정보</h2>
                    {yearPicker}
                    {supported && (
                        <Cret2027Form
                            value={form2027}
                            errors={errors2027}
                            onChange={(patch) => setForm2027((f) => ({ ...f, ...patch }))}
                            onCopyFrom2026={amountValue(publishedPrice) > 0
                                ? () => setForm2027(cret2027FormFrom2026({ publishedPrice, ownershipType, ownershipPercent, householdSingleHome, isOneHouse, houseCount, age, holdingYears }))
                                : undefined}
                        />
                    )}
                </div>
                {scenarios ? (
                    <Cret2027Result scenarios={scenarios} form={form2027} />
                ) : (
                    <div className="mt-6 flex min-h-36 items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">
                        {!supported
                            ? `${year}년은 계산하지 않습니다`
                            : Object.keys(errors2027).length > 0
                              ? '입력값을 고치면 계산됩니다'
                              : cret2027Missing(form2027)}
                    </div>
                )}
                <SourceNote calculator="comprehensive-real-estate-tax-calculator" />
                <RelatedCalculators current="comprehensive-real-estate-tax-calculator" />
            </>
        )
    }

    return (
        <>
            <div className="calc-card space-y-5 p-6 [@media(max-width:19em)]:px-2">
                <h2 className="text-base font-bold text-slate-800">보유 주택 정보</h2>
                {yearPicker}

                <div>
                    <label htmlFor="publishedPrice" className="calc-label">
                        주택 공시가격 합계 <span className="text-red-400">*</span>
                    </label>
                    <div className="relative">
                        <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9,]*"
                            id="publishedPrice"
                            value={formatAmount(publishedPrice)}
                            onChange={(e) => setPublishedPrice(e.target.value)}
                            aria-invalid={amountError(publishedPrice) !== null}
                            aria-describedby={amountError(publishedPrice) ? 'publishedPrice-error' : 'publishedPrice-hint'}
                            placeholder="예: 1,500,000,000"
                            className={inputClass}
                        />
                        <span className={unitClass}>원</span>
                    </div>
                    {amountError(publishedPrice) && (
                        <p id="publishedPrice-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">
                            {amountError(publishedPrice)}
                        </p>
                    )}
                    <p id="publishedPrice-hint" className="calc-hint">
                        공동명의 주택도 <strong>지분을 나누기 전 주택 전체</strong> 공시가격을 입력하세요. 시가가 아니라
                        부동산공시가격알리미의 공시가격입니다.
                    </p>
                </div>

                <div>
                    <label htmlFor="ownershipType" className="calc-label">소유 형태</label>
                    <select
                        id="ownershipType"
                        value={ownershipType}
                        onChange={(e) => {
                            clearEnteredTaxes()
                            setApplyJointSpecial(false)
                            setOwnershipType(e.target.value as OwnershipType)
                        }}
                        className={selectClass}
                    >
                        <option value="sole">단독 소유</option>
                        <option value="spouseJoint">배우자와 공동명의 1주택</option>
                    </select>
                </div>

                {isJoint ? (
                    <>
                        <div>
                            <label htmlFor="ownershipPercent" className="calc-label">본인 지분율</label>
                            <div className="relative">
                                <input
                                    type="text"
                                    inputMode="decimal"
                                    id="ownershipPercent"
                                    value={ownershipPercent}
                                    onChange={(e) => {
                                        if (!applyJointSpecial) clearEnteredTaxes()
                                        setOwnershipPercent(e.target.value)
                                    }}
                                    aria-invalid={ownershipError !== null}
                                    aria-describedby={ownershipError ? 'ownershipPercent-error' : undefined}
                                    className={inputClass}
                                />
                                <span className={unitClass}>%</span>
                            </div>
                            {ownershipError && (
                                <p id="ownershipPercent-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">
                                    {ownershipError}
                                </p>
                            )}
                        </div>
                        <Toggle
                            id="householdSingleHome"
                            label="우리 세대는 이 주택 한 채만 갖고 있다"
                            hint="한 채뿐이면 특례를 신청하지 않아도 재산세 중복분 공제에 1세대 1주택 비율(43~45%)을 적용합니다. 세대원이 다른 주택(공유지분·부속토지 포함)을 갖고 있으면 해제하세요. (지방세법 시행령 제109조·제110조의2)"
                            checked={householdSingleHome}
                            onChange={(selected) => {
                                if (!selected) changeJointSpecial(false)
                                setHouseholdSingleHome(selected)
                            }}
                        />
                        <Toggle
                            id="applyJointSpecial"
                            label="공동명의 1주택자 특례를 신청했다"
                            hint={eligibleForJointSpecial
                                ? "신청하면 한 사람이 주택 전체에 대해 12억원 공제와 고령자·장기보유 세액공제를 받습니다. 신청기간은 9월 16일 ~ 9월 30일입니다. (법 제10조의2) 선택을 바꾸면 금액 입력 기준이 달라져 재산세와 직전년도 세액 입력칸이 비워집니다."
                                : "이 계산기는 세대가 공동명의 주택 한 채만 보유한 경우에 특례를 계산합니다."}
                            checked={applyJointSpecial}
                            disabled={!eligibleForJointSpecial}
                            onChange={changeJointSpecial}
                        />
                    </>
                ) : (
                    <Toggle
                        id="isOneHouse"
                        label="1세대 1주택자다"
                        hint="공제 12억원과 고령자·장기보유 세액공제 적용 여부를 결정합니다. (법 제8조 제1항 제1호)"
                        checked={isOneHouse}
                        onChange={setIsOneHouse}
                    />
                )}

                <div>
                    <label htmlFor="houseCount" className="calc-label">납세의무자가 소유한 주택 수</label>
                    <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        id="houseCount"
                        value={houseCount}
                        onChange={(e) => {
                            if (Number(e.target.value) !== 1) changeJointSpecial(false)
                            setHouseCount(e.target.value)
                        }}
                        aria-invalid={houseCountError !== null}
                        aria-describedby={houseCountError ? 'houseCount-error' : 'houseCount-hint'}
                        className="calc-input"
                    />
                    {houseCountError && (
                        <p id="houseCount-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">
                            {houseCountError}
                        </p>
                    )}
                    <p id="houseCount-hint" className="calc-hint">
                        3주택 이상이면 과세표준 12억원 초과 구간부터 더 높은 세율이 적용됩니다. (법 제9조 제1항 제2호)
                    </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [@media(max-width:26em)]:!grid-cols-1">
                    <div>
                        <label htmlFor="age" className="calc-label">과세기준일 현재 만 나이</label>
                        <div className="relative">
                            <input
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                id="age"
                                value={age}
                                onChange={(e) => setAge(e.target.value)}
                                aria-invalid={ageError !== null}
                                aria-describedby={ageError ? 'age-error' : 'age-hint'}
                                placeholder="예: 65"
                                className={inputClass}
                            />
                            <span className={unitClass}>세</span>
                        </div>
                        {ageError && (
                            <p id="age-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">{ageError}</p>
                        )}
                        <p id="age-hint" className="calc-hint">60세 이상부터 세액공제 (선택)</p>
                    </div>
                    <div>
                        <label htmlFor="holdingYears" className="calc-label">과세기준일 현재 보유기간</label>
                        <div className="relative">
                            <input
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                id="holdingYears"
                                value={holdingYears}
                                onChange={(e) => setHoldingYears(e.target.value)}
                                aria-invalid={holdingError !== null}
                                aria-describedby={holdingError ? 'holdingYears-error' : 'holdingYears-hint'}
                                placeholder="예: 12"
                                className={inputClass}
                            />
                            <span className={unitClass}>년</span>
                        </div>
                        {holdingError && (
                            <p id="holdingYears-error" role="alert" className="mt-1 text-xs font-semibold text-red-600">{holdingError}</p>
                        )}
                        <p id="holdingYears-hint" className="calc-hint">5년 이상부터 세액공제 (선택)</p>
                    </div>
                </div>

                <details className="rounded-xl border border-slate-200 bg-white p-4 [@media(max-width:19em)]:px-2">
                    <summary className="cursor-pointer text-sm font-semibold text-slate-800">
                        더 정확하게 계산하기 (선택 입력)
                    </summary>
                    <div className="mt-4 space-y-4">
                        {[
                            {
                                id: 'propertyTaxPaid',
                                label: '올해 부과된 주택분 재산세 본세',
                                value: propertyTaxPaid,
                                set: setPropertyTaxPaid,
                                hint:
                                    '미입력 시 「지방세법」 세율로 추정합니다. 조례 가감조정 세율이나 재산세 세부담 상한이 적용됐다면 고지서의 본세를 입력하세요. 도시지역분과 지방교육세는 빼고 넣습니다.' +
                                    jointBasisHint,
                            },
                            {
                                id: 'prevYearTotalTax',
                                label: '직전년도 총세액상당액 (재산세 + 종부세)',
                                value: prevYearTotalTax,
                                set: setPrevYearTotalTax,
                                hint: '입력하면 세부담 상한 150%를 검토합니다. 미입력 시 상한을 적용하지 않습니다. (법 제10조)' + (isJoint && applyJointSpecial ? ' 특례 납세의무자의 주택 전체 기준 총세액상당액을 입력하세요.' : jointBasisHint),
                            },
                        ].map(({ id, label, value, set, hint }) => (
                            <div key={id}>
                                <label htmlFor={id} className="calc-label">{label}</label>
                                <div className="relative">
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        pattern="[0-9,]*"
                                        id={id}
                                        value={formatAmount(value)}
                                        onChange={(e) => set(e.target.value)}
                                        aria-invalid={amountError(value) !== null}
                                        aria-describedby={amountError(value) ? `${id}-error` : `${id}-hint`}
                                        placeholder="예: 1,200,000"
                                        className={inputClass}
                                    />
                                    <span className={unitClass}>원</span>
                                </div>
                                {amountError(value) && (
                                    <p id={`${id}-error`} role="alert" className="mt-1 text-xs font-semibold text-red-600">
                                        {amountError(value)}
                                    </p>
                                )}
                                <p id={`${id}-hint`} className="calc-hint">{hint}</p>
                            </div>
                        ))}
                    </div>
                </details>
                <Toggle
                    id="electronicNotice"
                    label="전자고지 세액공제 적용 (최대 1,000원)"
                    hint="전자송달을 신청한 달의 다음다음 달부터 받은 2026년 종부세 정기 고지서가 대상입니다. 현재 계산 중인 고지서 한 건에 적용합니다."
                    checked={electronicNotice}
                    onChange={setElectronicNotice}
                />
            </div>

            {result === null ? (
                <div className="mt-6 flex h-36 items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 text-sm text-slate-500">
                    주택 공시가격 합계를 입력하면 계산됩니다
                </div>
            ) : !result.ok ? (
                <div className="calc-card mt-6 border-red-100 bg-red-50 p-5" role="alert">
                    <p className="mb-2 text-sm font-bold text-red-700">계산할 수 없습니다</p>
                    <ul className="list-disc space-y-1 pl-5 text-sm text-red-700">
                        {result.errors.map((e) => <li key={e}>{e}</li>)}
                    </ul>
                </div>
            ) : (
                <div className="animate-slide-up mt-6 space-y-4" aria-live="polite">
                    <div className="rounded-2xl bg-slate-900 p-6 text-center text-white [@media(max-width:19em)]:px-2">
                        <p className="text-sm text-slate-300">{result.year}년 최종 예상 납부액 (농어촌특별세 포함)</p>
                        <p className="mt-2 font-bold leading-tight tracking-tight [font-size:min(2.25rem,9vw)]"><AmountText>{won(result.totalPayable)}</AmountText></p>
                        <p className="mt-2 text-sm text-slate-300">
                            {result.treatedAsOneHouse ? '1세대 1주택자' : '일반 소유자'} · 과세표준 <AmountText>{won(result.taxBase)}</AmountText>
                        </p>
                        {result.status === 'verificationRequired' && (
                            <p className="mt-2 inline-block rounded-full bg-orange-400/20 px-3 py-1 text-xs font-medium text-orange-200">
                                검증 필요 — 확정되지 않은 계산 포함
                            </p>
                        )}
                    </div>

                    <div className="calc-card p-5 [@media(max-width:19em)]:px-2">
                        <h3 className="mb-4 text-sm font-bold text-slate-700">계산 과정</h3>
                        <ol className="space-y-3">
                            {result.steps.map((s) => (
                                <li key={s.label} className="border-b border-slate-100 pb-3 last:border-0 last:pb-0">
                                    <div className="flex flex-wrap items-start justify-between gap-x-3">
                                        <span className="text-sm font-semibold text-slate-700">{s.label}</span>
                                        <span className="text-sm font-bold tabular-nums text-slate-900"><AmountText>{s.value}</AmountText></span>
                                    </div>
                                    <p className="mt-1 text-xs leading-relaxed text-slate-500"><AmountText>{s.expression}</AmountText></p>
                                </li>
                            ))}
                        </ol>
                    </div>

                    <dl className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
                        <div className="flex flex-wrap items-center justify-between gap-x-3 px-5 py-3.5 [@media(max-width:19em)]:px-2">
                            <dt className="text-sm text-slate-600">종합부동산세</dt>
                            <dd className="text-sm font-semibold text-slate-900"><AmountText>{won(result.comprehensiveTax)}</AmountText></dd>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-x-3 px-5 py-3.5 [@media(max-width:19em)]:px-2">
                            <dt className="text-sm text-slate-600">농어촌특별세 (20%)</dt>
                            <dd className="text-sm font-semibold text-slate-900"><AmountText>{won(result.ruralTax)}</AmountText></dd>
                        </div>
                        {electronicNotice && (
                            <div className="flex flex-wrap items-center justify-between gap-x-3 px-5 py-3.5 [@media(max-width:19em)]:px-2">
                                <dt className="text-sm text-slate-600">전자고지 세액공제</dt>
                                <dd className="text-sm font-semibold">{result.electronicNoticeCredit > 0 ? '−' : ''}{won(result.electronicNoticeCredit)}</dd>
                            </div>
                        )}
                        {result.belowNoticeMinimum && <div className="px-5 py-3.5"><dt>고지금액 최저한도</dt><dd>합계가 1만원 미만이어서 고지액은 0원입니다.</dd></div>}
                        <div className="flex flex-wrap items-center justify-between gap-x-3 bg-slate-50 px-5 py-3.5 [@media(max-width:19em)]:px-2">
                            <dt className="text-sm font-semibold text-slate-800">최종 예상 납부액</dt>
                            <dd className="text-base font-bold text-slate-900"><AmountText>{won(result.totalPayable)}</AmountText></dd>
                        </div>
                    </dl>

                    {comparison && (
                        <div className="calc-card p-5 [@media(max-width:19em)]:px-2">
                            <h3 className="mb-2 text-sm font-bold text-slate-700">공동명의 1주택자 특례 비교</h3>
                            <p className="mb-3 text-xs text-slate-500">
                                특례를 신청하지 않으면 부부가 각각 자기 지분에서 9억원씩 공제받고, 신청하면 한 사람이 주택
                                전체에 대해 12억원 공제와 세액공제를 받습니다. 아래는 <strong>부부 두 사람의 부담액</strong>{' '}
                                기준 비교입니다. 아래 비교 금액은 모두 전자고지 공제 전 금액입니다.
                            </p>
                            <ul className="space-y-2 text-sm">
                                <li className="flex flex-wrap justify-between gap-x-3">
                                    <span className="text-slate-600">특례 미신청 · 본인 (지분 {sharePercent(1 - comparison.spouseRatio)})</span>
                                    <span className="tabular-nums text-slate-800"><AmountText>{won(comparison.self)}</AmountText></span>
                                </li>
                                <li className="flex flex-wrap justify-between gap-x-3">
                                    <span className="text-slate-600">특례 미신청 · 배우자 (지분 {sharePercent(comparison.spouseRatio)})</span>
                                    <span className="tabular-nums text-slate-800">
                                        {comparison.spouse === null ? '계산 불가' : <AmountText>{won(comparison.spouse)}</AmountText>}
                                    </span>
                                </li>
                                <li className="flex flex-wrap justify-between gap-x-3 border-t border-slate-100 pt-2">
                                    <span className="text-slate-600">특례 미신청 · 부부 합계</span>
                                    <span className="font-bold tabular-nums text-slate-800">
                                        {comparison.householdWithoutSpecial === null
                                            ? '표시하지 않음'
                                            : <AmountText>{won(comparison.householdWithoutSpecial)}</AmountText>}
                                    </span>
                                </li>
                                <li className="flex flex-wrap justify-between gap-x-3">
                                    <span className="text-slate-600">특례 신청 (1세대 1주택자로 계산)</span>
                                    <span className="font-bold tabular-nums text-slate-800"><AmountText>{won(comparison.withSpecial)}</AmountText></span>
                                </li>
                            </ul>
                            {comparison.spouseUnavailableReason && (
                                <p className="mt-3 text-xs font-semibold text-orange-700">{comparison.spouseUnavailableReason}</p>
                            )}
                            {comparison.capUncheckedWithSpecial && (
                                <p className="mt-3 text-xs font-semibold text-orange-700">
                                    특례 신청 금액에는 세부담 상한을 반영하지 않았습니다. 입력한 직전년도 세액이 본인 지분
                                    기준이어서 주택 전체 기준 계산에 쓸 수 없습니다.
                                </p>
                            )}
                            {comparison.capUncheckedWithoutSpecial && (
                                <p className="mt-3 text-xs font-semibold text-orange-700">
                                    특례 미신청 금액에는 세부담 상한을 반영하지 않았습니다. 입력한 직전년도 세액이 특례 신청(주택
                                    전체) 기준이어서 각자 지분 기준 계산에 쓸 수 없습니다.
                                </p>
                            )}
                            <p className="mt-3 text-xs text-slate-500">
                                {comparison.spouse !== null && '배우자 몫은 배우자 지분으로 따로 계산했습니다. '}
                                {comparison.spousePropertyTaxPaid !== null &&
                                    '입력한 재산세는 지분 비율로 환산해 본인·배우자·주택 전체 계산에 각각 썼습니다. '}
                                특례 신청 금액은 입력한 나이·보유기간이 특례를 신청하는 납세의무자의 것일 때의 금액입니다.
                            </p>
                        </div>
                    )}

                    {result.verificationNotes.length > 0 && (
                        <div className="calc-card border-orange-100 bg-orange-50 p-5">
                            <p className="mb-2 text-sm font-bold text-orange-800">확인이 필요한 항목</p>
                            <ul className="list-disc space-y-1 pl-5 text-sm text-orange-800">
                                {result.verificationNotes.map((n) => <li key={n}>{n}</li>)}
                            </ul>
                        </div>
                    )}

                    <div className="calc-card p-5 [@media(max-width:19em)]:px-2">
                        <p className="mb-2 text-sm font-bold text-slate-700">계산 안내</p>
                        <ul className="list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-slate-600">
                            {result.notes.map((n) => <li key={n}>{n}</li>)}
                        </ul>
                    </div>

                    <div className="calc-card p-5 [@media(max-width:19em)]:px-2">
                        <p className="mb-2 text-sm font-bold text-slate-700">이 계산기가 지원하지 않는 범위</p>
                        <ul className="list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-slate-600">
                            {result.unsupported.map((n) => <li key={n}>{n}</li>)}
                        </ul>
                        <p className="mt-3 text-xs text-slate-500">
                            실제 고지 세액은 국세청 홈택스 또는 관할 세무서를 통해 확인하세요.
                        </p>
                    </div>

                    <ResultActions
                        title={`종합부동산세 예상액 — ${result.year}년 주택분`}
                        lines={summaryLines}
                        footer={[
                            `공제금액 기준: 1세대 1주택자 ${won(BASIC_DEDUCTION_ONE_HOUSE)} / 그 밖 ${won(BASIC_DEDUCTION_GENERAL)}`,
                            '근거: 종합부동산세법 제8조·제9조·제10조·제10조의2·제16조, 같은 법 시행령 제2조의4·제4조의3, 농어촌특별세법 제5조',
                            '이 결과는 참고용이며 세무 자문이 아닙니다. 실제 고지 세액은 국세청 홈택스에서 확인하세요.',
                            'taxsim.kr 종합부동산세 계산기',
                        ]}
                    />
                </div>
            )}

            <SourceNote calculator="comprehensive-real-estate-tax-calculator" />
            <RelatedCalculators current="comprehensive-real-estate-tax-calculator" />
        </>
    )
}
