'use client'

import AmountText from './AmountText'
import ResultActions from '@/components/ResultActions'
import Won from '@/components/Won'
import { CRET_2027_PENDING, CRET_2027_VERIFIED_AT, FAIR_MARKET_2027 } from '@/lib/tax/config/verified/cret-2027'
import { lowerOption2027, type Cret2027Success, type Taxpayer2027 } from '@/lib/tax/rules/comprehensive-real-estate-2027'
import type { Cret2027Form, Cret2027Scenario } from '@/lib/tax/rules/cret-2027-scenarios'

const cardClass = 'calc-card p-5 [@media(max-width:19em)]:px-2'
const rowClass = 'flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5'
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`

const liable = (r: Cret2027Success) => r.self.liable || r.spouse?.liable === true
const share = (percent: number) => `${Math.round(percent * 1e4) / 1e4}%`

function Steps({ title, person }: { title: string; person: Taxpayer2027 }) {
  return (
    <div>
      <h4 className="mb-2 text-sm font-bold text-slate-700">{title}</h4>
      <ol className="space-y-3">
        {person.steps.map((s) => (
          <li key={s.label} className="border-b border-slate-100 pb-3 last:border-0 last:pb-0">
            <div className={rowClass}>
              <span className="text-sm font-semibold text-slate-700">{s.label}</span>
              <span className="text-sm font-bold tabular-nums text-slate-900"><AmountText>{s.value}</AmountText></span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500"><AmountText>{s.note}</AmountText></p>
          </li>
        ))}
      </ol>
    </div>
  )
}

function Comparison({ r, percent, spouseBlank }: { r: Cret2027Success; percent: number; spouseBlank: boolean }) {
  if (!r.special || !r.spouse) return null
  const lower = lowerOption2027(r)
  const rows: [string, Taxpayer2027, boolean][] = [
    [`각자 납세 · 본인 (지분 ${share(percent)})`, r.self, false],
    [`각자 납세 · 배우자 (지분 ${share(100 - percent)})`, r.spouse, false],
  ]
  const special: [string, Taxpayer2027, boolean][] = [
    ['특례 · 본인이 주택 전체를 납세', r.special.self.result, r.special.self.thresholdUnclear],
    ['특례 · 배우자가 주택 전체를 납세', r.special.spouse.result, r.special.spouse.thresholdUnclear],
  ]
  const unclear = special.some(([, , u]) => u)
  const totals = [r.separateTotal, ...special.map(([, p]) => p.total)]
  return (
    <div className={cardClass}>
      <h3 className="mb-2 text-sm font-bold text-slate-700">공동명의 1주택 비교</h3>
      <ul className="space-y-2 text-sm">
        {rows.map(([label, p]) => (
          <li key={label} className={rowClass}><span className="text-slate-600">{label}</span><span className="tabular-nums text-slate-800"><Won n={p.total} /></span></li>
        ))}
        <li className={`${rowClass} border-t border-slate-100 pt-2`}><span className="text-slate-600">각자 납세 · 부부 합계</span><span className="font-bold tabular-nums text-slate-800"><Won n={r.separateTotal} /></span></li>
        {special.map(([label, p, u]) => (
          <li key={label} className={rowClass}>
            <span className="text-slate-600">{label}</span>
            <span className="font-bold tabular-nums text-slate-800">{u ? <>0원 또는 <Won n={p.total} /></> : <Won n={p.total} />}</span>
          </li>
        ))}
      </ul>
      {lower ? (
        <p className="mt-3 text-xs font-semibold text-slate-700">
          가장 적은 금액은 {lower.option === 'separate' ? '각자 납세할 때의' : lower.option === 'self' ? '본인이 전체를 납세할 때의' : '배우자가 전체를 납세할 때의'} <Won n={lower.total} />이고, 가장 많은 금액과의 차이는 <Won n={Math.max(...totals) - lower.total} />입니다.
        </p>
      ) : (
        <p className="mt-3 text-xs font-semibold text-orange-700">특례 금액이 하나로 정해지지 않아 어느 쪽이 적은지 표시하지 않습니다.</p>
      )}
      {unclear && (
        <p className="mt-2 text-xs leading-relaxed text-orange-700">
          공시가격이 14억원 이하여서 1세대 1주택자의 납세의무 기준을 특례에도 적용하면 0원입니다. 법 제10조의2는 과세표준과 세액 계산만 1세대 1주택자로 본다고 정해, 이 기준까지 적용되는지는 시행령이나 국세청 안내를 확인해야 합니다.
        </p>
      )}
      <p className="mt-2 text-xs leading-relaxed text-slate-500">
        9월 16일부터 30일까지 신청하면 세무서장이 두 방식 중 적은 금액으로 결정해 부과할 수 있습니다. 자동으로 적용된다는 뜻은 아닙니다. (법 제10조의2 제2항·제3항) 특례 금액에는 납세하는 사람의 나이·보유기간·거주기간과 거주 여부를 씁니다.
      </p>
      {spouseBlank && <p className="mt-2 text-xs leading-relaxed text-slate-500">배우자의 나이·보유기간·거주기간을 넣지 않아 배우자 쪽 특례 금액에는 세액공제를 반영하지 않았습니다. ‘더 정확하게 계산하기’에서 입력할 수 있습니다.</p>}
    </div>
  )
}

export default function Cret2027Result({ scenarios, form }: { scenarios: Cret2027Scenario[]; form: Cret2027Form }) {
  const joint = form.ownership === 'spouseJoint'
  const single = scenarios.length === 1
  const percent = Number(form.ownershipPercent)
  const anyLiable = scenarios.some((s) => liable(s.result))
  const first = scenarios[0].result
  const assumption = FAIR_MARKET_2027.decreedPercent === null ? `공정시장가액비율 ${first.self.fairMarketPercent}% 가정` : `공정시장가액비율 ${first.self.fairMarketPercent}%`
  const totalLabel = joint ? '부부가 각자 낼 때의 합계' : '종합부동산세 + 농어촌특별세'
  const residenceOnlyPast = scenarios.some((s) => [s.result.self, s.result.special?.self.result, s.result.special?.spouse.result].some((p) => p && p.liable && p.credit.used === 'residence')) && (form.residence !== 'yes' || (joint && form.spouseResidence !== 'yes'))

  const people = (r: Cret2027Success): [string, Taxpayer2027][] => {
    const list: [string, Taxpayer2027][] = [[joint ? '본인 (각자 납세)' : '계산 과정', r.self]]
    if (r.spouse) list.push(['배우자 (각자 납세)', r.spouse])
    if (r.special) list.push(['본인이 전체를 납세 (특례)', r.special.self.result], ['배우자가 전체를 납세 (특례)', r.special.spouse.result])
    return list
  }

  const lines = [
    { label: '과세연도', value: '2027년' },
    { label: '상태', value: anyLiable ? '조건부 예상액 (시행령 미확정 항목 포함)' : '납세의무 없음' },
    ...scenarios.flatMap((s) => {
      const tag = s.label ? `[${s.label}] ` : ''
      return [
        { label: `${tag}${totalLabel}`, value: liable(s.result) ? won(s.result.separateTotal) : '납세의무 없음', note: liable(s.result) ? assumption : undefined },
        ...people(s.result).flatMap(([title, p]) => p.steps.map((step) => ({ label: `${tag}${joint ? `${title} ` : ''}${step.label}`, value: step.value, note: step.note }))),
      ]
    }),
  ]

  return (
    <div className="animate-slide-up mt-6 space-y-4" aria-live="polite">
      <div className="rounded-2xl bg-slate-900 p-6 text-center text-white [@media(max-width:19em)]:px-2">
        {single ? (
          liable(first) ? (
            <>
              <p className="text-sm text-slate-300">2027년 조건부 예상액 · {assumption}</p>
              <p className="mt-2 font-bold tracking-tight leading-tight [font-size:min(2.25rem,9vw)]"><Won n={first.separateTotal} breakable={first.separateTotal >= 1_000_000_000} /></p>
              <p className="mt-2 text-sm text-slate-300">{totalLabel}{!joint && <> · 과세표준 <Won n={first.self.taxBase} /></>}</p>
              {scenarios[0].extended && (
                <p className="mt-1 text-sm text-slate-300">재산세 1주택 비율(43~45%)이 2027년에도 이어지면 <Won n={scenarios[0].extended.separateTotal} /></p>
              )}
              <p className="mt-3 inline-block rounded-2xl bg-orange-400/20 px-3 py-1 text-xs font-medium text-orange-200">확정 세액이 아닙니다 — 시행령이 정해지면 달라집니다</p>
            </>
          ) : (
            <>
              <p className="text-sm text-slate-300">2027년 종합부동산세</p>
              <p className="mt-2 text-2xl font-bold tracking-tight">납세의무 없음</p>
              <p className="mt-2 text-sm text-slate-300">
                {joint ? '두 사람 몫의 공시가격이 모두 ' : '공시가격이 '}{first.self.threshold / 100_000_000}억원을 넘지 않습니다. (법 제7조 제1항)
              </p>
            </>
          )
        ) : (
          <>
            <p className="text-sm font-semibold">{anyLiable ? '거주 여부에 따라 세액이 달라집니다' : '2027년 종합부동산세 납세의무 없음'}</p>
            <ul className="mt-3 space-y-3 text-left">
              {scenarios.map((s) => (
                <li key={s.label} className={`${rowClass} border-t border-white/10 pt-3`}>
                  <span className="text-sm text-slate-300">{s.label}</span>
                  <span className="text-right text-lg font-bold">{liable(s.result) ? <Won n={s.result.separateTotal} /> : '납세의무 없음'}</span>
                  {liable(s.result) && s.extended && <span className="w-full text-xs text-slate-300">재산세 1주택 비율이 이어지면 <Won n={s.extended.separateTotal} /></span>}
                </li>
              ))}
            </ul>
            {anyLiable && (
              <>
                <p className="mt-3 text-xs text-slate-300">{totalLabel} · {assumption}</p>
                <p className="mt-3 inline-block rounded-2xl bg-orange-400/20 px-3 py-1 text-xs font-medium text-orange-200">확정 세액이 아닙니다 — 시행령이 정해지면 달라집니다</p>
              </>
            )}
          </>
        )}
      </div>

      {scenarios.map((s) => (
        <section key={s.label ?? 'only'} className="space-y-4">
          {s.label && <h3 className="px-1 text-sm font-bold text-slate-800">{s.label}</h3>}
          <Comparison r={s.result} percent={percent} spouseBlank={form.spouseAge.trim() === '' && form.spouseHoldingYears.trim() === '' && form.spouseResidenceYears.trim() === ''} />
          {people(s.result).map(([title, p], i) => single && i === 0
            ? <div key={title} className={cardClass}><Steps title={title} person={p} /></div>
            : (
              <details key={title} className={cardClass}>
                <summary className="cursor-pointer text-sm font-semibold text-slate-800">{title === '계산 과정' ? '계산 과정 보기' : `${title} 계산 과정`}</summary>
                <div className="mt-4"><Steps title={title} person={p} /></div>
              </details>
            ))}
        </section>
      ))}

      {anyLiable && (
        <div className={`${cardClass} border-orange-100 bg-orange-50`}>
          <p className="mb-2 text-sm font-bold text-orange-800">아직 정해지지 않은 항목 ({CRET_2027_VERIFIED_AT} 확인)</p>
          <ul className="list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-orange-900">
            {CRET_2027_PENDING.map((p) => <li key={p.topic}><strong>{p.topic}</strong> — {p.detail}</li>)}
          </ul>
        </div>
      )}

      <div className={cardClass}>
        <p className="mb-2 text-sm font-bold text-slate-700">계산 안내</p>
        <ul className="list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-slate-600">
          <li>납세의무가 생기는 금액(1세대 1주택 14억원, 그 밖 9억원)과 과세표준에서 빼는 공제금액은 서로 다릅니다. 기준을 넘으면 공제금액을 뺀 나머지 전체에 과세합니다. (법 제7조·제8조)</li>
          {form.ownership !== 'general' && <li>거주기간·보유기간 공제는 9월 16일부터 30일까지 신청해야 받습니다. 나이 공제는 이 신청 대상에 들어 있지 않습니다. (법 제9조 제12항)</li>}
          {form.ownership !== 'general' && <li>1년 이상 계속 살다가 취학·요양·근무 등 부득이한 사유로 살지 못한 기간은 4년까지 거주기간에 넣을 수 있습니다. 구체적인 사유는 시행령으로 정합니다. (법 제9조 제10항)</li>}
          {residenceOnlyPast && <li>거주기간 공제는 예전에 살았던 기간을 합산해 계산했습니다. 6월 1일에 거주하지 않아도 받을 수 있는지는 시행령과 국세청 안내를 확인하세요.</li>}
          {form.propertyTaxPaid.trim() === '' && anyLiable && <li>재산세를 입력하지 않아 표준세율로 추정했습니다.{form.ownership === 'general' && Number(form.houseCount) > 1 && ' 여러 채를 한 채처럼 합쳐 추정했으므로 재산세 공제가 실제보다 크고, 세액은 실제보다 적게 나올 수 있습니다.'}</li>}
          <li>요건을 갖추면 납부유예를 신청할 수 있습니다. 납부를 미루는 제도이고 세액이 줄지는 않습니다. (법 제20조의2)</li>
          <li>법인, 토지분, 합산배제 주택, 신탁주택, 두 채를 1세대 1주택으로 보는 특례, 부부가 아닌 공동명의는 계산하지 않습니다.</li>
        </ul>
        <p className="mt-3 text-xs text-slate-500">실제 고지 세액은 국세청 홈택스 또는 관할 세무서에서 확인하세요.</p>
      </div>

      <ResultActions
        title="종합부동산세 예상액 — 2027년 주택분"
        lines={lines}
        footer={[
          ...(anyLiable ? ['미확정: 공정시장가액비율, 거주 판정 방법, 재산세 공제 서식, 재산세 1주택 비율. 시행령이 정해지면 금액이 달라집니다.'] : []),
          '근거: 종합부동산세법(법률 제22153호) 제7조·제8조·제9조·제10조·제10조의2, 농어촌특별세법 제5조',
          '이 결과는 참고용이며 세무 자문이 아닙니다. 실제 고지 세액은 국세청 홈택스에서 확인하세요.',
          'taxsim.kr 종합부동산세 계산기',
        ]}
      />
    </div>
  )
}
