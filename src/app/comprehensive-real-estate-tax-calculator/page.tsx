import { SITE } from "@/lib/site";
import type { Metadata } from 'next'
import Link from 'next/link'
import ComprehensiveRealEstateTaxClient from './ComprehensiveRealEstateTaxClient'
import NoticePaymentLink from '@/components/NoticePaymentLink'
import { buildMetadata } from '@/lib/metadata'
import { CRET_PAYMENT_PERIOD } from '@/lib/tax/rules/comprehensive-real-estate'
import { todayInSeoul } from '@/lib/tax/rules/freelancer'
import { CRET_2027_PENDING, FAIR_MARKET_2027, RATES_2027_3_OR_MORE, RATES_2027_UP_TO_2 } from '@/lib/tax/config/verified/cret-2027'

const title = '종합부동산세 계산기'
const description =
    '2026년·2027년 종합부동산세 계산기. 개인 주택분의 납세의무 기준과 기본공제, 세율, 재산세 중복분 공제, 고령자·거주·보유 세액공제, 부부 공동명의 비교, 농어촌특별세까지 단계별로 계산합니다. 2027년은 시행령 확정 전 조건부 예상액입니다.'

export const metadata: Metadata = buildMetadata({
    title,
    description,
    path: '/comprehensive-real-estate-tax-calculator',
})

const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: title,
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'All',
    url: `${SITE.url}/comprehensive-real-estate-tax-calculator`,
    description:
        '종합부동산세법 제7조부터 제10조의2까지에 따른 2026년·2027년 개인 주택분 종합부동산세와 농어촌특별세를 단계별로 계산하는 무료 계산기입니다.',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' },
    inLanguage: 'ko-KR',
}

export default function Page() {
    return (
        <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14 [@media(max-width:19em)]:px-2">
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

            <header className="mb-8">
                <p className="text-xs font-medium text-slate-500">국세 · 2026년·2027년 기준</p>
                <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">종합부동산세 계산기</h1>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                    개인이 소유한 <strong>주택분</strong> 종합부동산세를 계산합니다. 과세기준일은 6월 1일이고, 납부기간은{' '}
                    {CRET_PAYMENT_PERIOD}입니다. 공시가격 → 납세의무 → 공제금액 → 과세표준 → 세율 → 재산세 중복분 공제 →
                    세액공제 → 세부담 상한 → 종합부동산세 → 농어촌특별세 → 최종 예상액 순서로 보여줍니다.
                </p>
                <NoticePaymentLink calculator="comprehensive-real-estate-tax-calculator" />
            </header>

            <ComprehensiveRealEstateTaxClient initialDate={todayInSeoul()} />

            <section className="mt-12 space-y-6 text-sm leading-relaxed text-slate-600">
                <h2 className="text-xl font-bold tracking-tight text-slate-900">2027년에 달라지는 기준</h2>
                <p>
                    2026년 12월 22일 공포된 개정 「종합부동산세법」(법률 제22153호)은 2027년에 납세의무가 생기는 분부터
                    적용됩니다. 2026년분에는 적용되지 않습니다. (부칙 제1조·제2조)
                </p>

                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                    <h3 className="text-sm font-semibold text-slate-800">납세의무 기준과 공제금액이 나뉩니다</h3>
                    <div className="mt-3 overflow-x-auto" tabIndex={0}>
                        <table className="w-full min-w-[460px] border-collapse text-xs">
                            <thead>
                                <tr className="bg-slate-50">
                                    <th className="px-3 py-2 text-left font-semibold text-slate-600">2027년</th>
                                    <th className="px-3 py-2 text-left font-semibold text-slate-600">납세의무 (공시가격 초과)</th>
                                    <th className="px-3 py-2 text-left font-semibold text-slate-600">빼는 공제금액</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {[
                                    ['1세대 1주택', '14억원', '거주 14억원 · 거주하지 않음 12억원'],
                                    ['부부 공동명의 1주택 (각자)', '각자 9억원', '거주 9억원 · 거주하지 않음 6억원'],
                                    ['그 밖의 개인', '9억원', '4억원 + 5억원 × 거주주택가액 ÷ 주택가액합계액'],
                                ].map(([type, limit, deduction]) => (
                                    <tr key={type} className="bg-white">
                                        <td className="px-3 py-2 text-slate-600">{type}</td>
                                        <td className="px-3 py-2 font-bold text-blue-600">{limit}</td>
                                        <td className="px-3 py-2 text-slate-700">{deduction}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                        거주하지 않는 1세대 1주택자의 공시가격이 13억원이면 공제금액 12억원을 넘지만 납세의무는 없습니다.
                        14억원을 넘으면 12억원을 뺀 나머지 전체에 과세합니다. (법 제7조 제1항, 제8조 제1항)
                    </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                    <h3 className="text-sm font-semibold text-slate-800">2027년 주택분 세율 (법 제9조 제1항 제1호)</h3>
                    <div className="mt-3 overflow-x-auto" tabIndex={0}>
                        <table className="w-full min-w-[420px] border-collapse text-xs">
                            <thead>
                                <tr className="bg-slate-50">
                                    <th className="px-3 py-2 text-left font-semibold text-slate-600">과세표준</th>
                                    <th className="px-3 py-2 text-right font-semibold text-slate-600">2주택 이하</th>
                                    <th className="px-3 py-2 text-right font-semibold text-slate-600">3주택 이상</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {['3억원 이하', '3억 초과 6억 이하', '6억 초과 12억 이하', '12억 초과 25억 이하', '25억 초과 50억 이하', '50억 초과 94억 이하', '94억원 초과'].map((range, i) => (
                                    <tr key={range} className="bg-white">
                                        <td className="px-3 py-2 text-slate-600">{range}</td>
                                        <td className="px-3 py-2 text-right font-bold text-blue-600">{(RATES_2027_UP_TO_2[i][2] / 10).toFixed(1)}%</td>
                                        <td className="px-3 py-2 text-right font-bold text-blue-600">{(RATES_2027_3_OR_MORE[i][2] / 10).toFixed(1)}%</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                    <h3 className="text-sm font-semibold text-slate-800">2027년 1세대 1주택자 세액공제 (법 제9조 제5항~제12항)</h3>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                        <li>나이 공제는 그대로입니다. 60세 이상 20%, 65세 이상 30%, 70세 이상 40%입니다.</li>
                        <li>거주기간 공제는 5년 이상 20%, 10년 이상 40%, 15년 이상 50%입니다.</li>
                        <li>2027년에만 보유기간 공제(5년 이상 10%, 10년 이상 20%, 15년 이상 25%)와 비교해 큰 쪽 하나를 씁니다. 두 공제를 더하지 않습니다.</li>
                        <li>나이 공제와 합쳐 80%까지이고, 공제하는 금액은 800만원까지입니다.</li>
                    </ul>
                </div>

                <div className="rounded-2xl border border-orange-100 bg-orange-50 p-5">
                    <h3 className="text-sm font-semibold text-orange-900">2027년 계산이 조건부인 이유</h3>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-orange-900">
                        {CRET_2027_PENDING.map((p) => <li key={p.topic}><strong>{p.topic}</strong> — {p.detail}</li>)}
                    </ul>
                    {FAIR_MARKET_2027.decreedPercent === null && (
                        <p className="mt-2 text-xs leading-relaxed text-orange-900">
                            계산기는 종합부동산세 공정시장가액비율을 법률이 정한 하한인 {FAIR_MARKET_2027.assumedPercent}%로
                            가정합니다. 정부가 2026년 8월 세제개편안에서 밝힌 2027년 비율과 같지만 확정된 값은 아닙니다.
                        </p>
                    )}
                </div>

                <h2 className="pt-4 text-xl font-bold tracking-tight text-slate-900">2026년 계산에 적용한 기준</h2>

                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                    <h3 className="text-sm font-semibold text-slate-800">과세표준</h3>
                    <p className="mt-2">
                        <span className="font-mono text-xs">
                            (주택 공시가격 합계 − 공제금액) × 공정시장가액비율 60%
                        </span>{' '}
                        입니다. 2026년 공제금액은 1세대 1주택자 12억원, 그 밖의 개인 9억원입니다. (법 제8조 제1항, 영 제2조의4
                        제1항)
                    </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                    <h3 className="text-sm font-semibold text-slate-800">2026년 주택분 세율 (법 제9조 제1항)</h3>
                    <div className="mt-3 overflow-x-auto" tabIndex={0}>
                        <table className="w-full min-w-[420px] border-collapse text-xs">
                            <thead>
                                <tr className="bg-slate-50">
                                    <th className="px-3 py-2 text-left font-semibold text-slate-600">과세표준</th>
                                    <th className="px-3 py-2 text-right font-semibold text-slate-600">2주택 이하</th>
                                    <th className="px-3 py-2 text-right font-semibold text-slate-600">3주택 이상</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {[
                                    ['3억원 이하', '0.5%', '0.5%'],
                                    ['3억 초과 6억 이하', '0.7%', '0.7%'],
                                    ['6억 초과 12억 이하', '1.0%', '1.0%'],
                                    ['12억 초과 25억 이하', '1.3%', '2.0%'],
                                    ['25억 초과 50억 이하', '1.5%', '3.0%'],
                                    ['50억 초과 94억 이하', '2.0%', '4.0%'],
                                    ['94억원 초과', '2.7%', '5.0%'],
                                ].map(([range, a, b]) => (
                                    <tr key={range} className="bg-white">
                                        <td className="px-3 py-2 text-slate-600">{range}</td>
                                        <td className="px-3 py-2 text-right font-bold text-blue-600">{a}</td>
                                        <td className="px-3 py-2 text-right font-bold text-blue-600">{b}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                        법 조문은 1천분율(예: 1천분의 5)로 규정되어 있습니다. 12억원 이하 구간은 주택 수와 무관하게 같습니다.
                    </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                    <h3 className="text-sm font-semibold text-slate-800">재산세 중복분 공제 (법 제9조 제3항, 영 제4조의3)</h3>
                    <p className="mt-2">
                        같은 주택에 재산세와 종합부동산세가 함께 부과되므로 겹치는 부분을 빼 줍니다. 공제액은{' '}
                        <span className="font-mono text-xs">
                            재산세 부과세액 × (종부세 과세표준 × 재산세 공정시장가액비율 × 0.4%) ÷ (공시가격 합계 × 재산세
                            공정시장가액비율에 재산세 누진세율을 적용한 세액)
                        </span>{' '}
                        입니다.
                    </p>
                    <p className="mt-2">
                        분자에는 재산세 누진세율표를 다시 적용하지 않고 0.4%를 그대로 곱합니다. 재산세
                        공정시장가액비율은 1세대 1주택이면 공시가격에 따라 43~45%, 그 밖에는 60%를 씁니다. 부부가 한 채만
                        공동명의로 갖고 있으면 종부세 공동명의 특례를 신청하지 않아도 재산세에서는 1세대 1주택이므로
                        43~45%를 씁니다. (「종합부동산세법 시행규칙」 별지 제35호서식 ⑧·⑨, 「지방세법 시행령」 제109조·제110조의2)
                    </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                    <h3 className="text-sm font-semibold text-slate-800">2026년 1세대 1주택자 세액공제 (법 제9조 제5항~제9항)</h3>
                    <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                            <p className="mb-1 text-xs font-semibold text-slate-700">연령별</p>
                            <ul className="space-y-0.5 text-xs">
                                <li>만 60세 이상 65세 미만 — 20%</li>
                                <li>만 65세 이상 70세 미만 — 30%</li>
                                <li>만 70세 이상 — 40%</li>
                            </ul>
                        </div>
                        <div>
                            <p className="mb-1 text-xs font-semibold text-slate-700">보유기간별</p>
                            <ul className="space-y-0.5 text-xs">
                                <li>5년 이상 10년 미만 — 20%</li>
                                <li>10년 이상 15년 미만 — 40%</li>
                                <li>15년 이상 — 50%</li>
                            </ul>
                        </div>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                        두 공제는 중복 적용되지만 <strong>합계 80%가 한도</strong>입니다.
                    </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                    <h3 className="text-sm font-semibold text-slate-800">세부담 상한과 농어촌특별세</h3>
                    <p className="mt-2">
                        해당 연도의 재산세와 종합부동산세 합계액이 직전년도 합계액의 <strong>150%</strong>를 초과하면 그
                        초과분은 없는 것으로 봅니다. (법 제10조) 종합부동산세액의 <strong>20%</strong>가 농어촌특별세로
                        함께 부과됩니다. (「농어촌특별세법」 제5조 제1항 제8호) 두 비율은 2027년에도 같습니다.
                    </p>
                    <p className="mt-2">
                        고지서 한 건에 <span className="whitespace-nowrap">1,000원</span>을 빼 주던 전자고지 세액공제는 2027년 1월 1일에 없어집니다. 2026년까지 전자송달된
                        고지서에는 종전대로 적용합니다. (「조세특례제한법」 법률 제22152호 제104조의8, 부칙 제62조)
                    </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                    <h3 className="text-sm font-semibold text-slate-800">공동명의 주택</h3>
                    <p className="mt-2">
                        원칙적으로 각자 지분만큼 납세의무를 져 부부가 각각 9억원씩 공제받습니다. 「종합부동산세법」
                        제10조의2의 <strong>공동명의 1주택자 특례</strong>를 9월 16일 ~ 9월 30일에 신청하면 한 사람이 주택
                        전체에 대해 1세대 1주택자로 계산되어 12억원 공제와 고령자·장기보유 세액공제를 받습니다. 어느 쪽이
                        유리한지는 공시가격과 연령·보유기간에 따라 달라지므로 계산기가 두 경우를 나란히 보여줍니다.
                    </p>
                    <p className="mt-2">
                        2027년에는 같은 기간에 신청하면 세무서장이 부부가 각자 낼 때의 합계와 한 사람이 전체를 낼 때의 세액 중
                        적은 금액으로 결정해 부과할 수 있습니다. 신청 없이 자동으로 적용되는 것은 아닙니다. (개정 법 제10조의2
                        제2항·제3항)
                    </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                    <h3 className="text-sm font-semibold text-slate-800">지원 범위와 후속 확장 항목</h3>
                    <ul className="mt-2 space-y-1.5 text-sm">
                        <li>· 지원: 개인 주택분 (1세대 1주택자·일반 소유자, 부부 공동명의 1주택, 2주택 이하·3주택 이상 세율)</li>
                        <li>· 미지원: 법인·법인으로 보는 단체의 주택분 (법 제9조 제2항의 27‰·50‰ 단일세율)</li>
                        <li>· 미지원: 종합합산토지분·별도합산토지분 (법 제13조·제14조)</li>
                        <li>· 미지원: 합산배제 임대주택·사원용 주택 등 (법 제8조 제2항)</li>
                        <li>· 미지원: 일시적 2주택·상속주택·지방 저가주택의 1세대 1주택자 판정 특례 (법 제8조 제4항). 요건 판정은 국세청에 확인한 뒤 1세대 1주택자로 선택해 계산하세요</li>
                        <li>· 미지원: 신탁주택, 부부 외 공동명의, 「지방세법」 제111조 제3항의 조례 가감조정 세율</li>
                    </ul>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
                    <h3 className="text-sm font-semibold text-slate-800">함께 보면 좋은 문서</h3>
                    <div className="mt-2 flex flex-col gap-2 text-sm">
                        <Link href="/guide/comprehensive-real-estate-tax" className="font-semibold text-blue-700 underline">
                            종합부동산세 계산 방법과 12월 납부기간 →
                        </Link>
                        <Link href="/property-tax-calculator" className="font-semibold text-blue-700 underline">
                            재산세 계산기 — 7월·9월 납부액 →
                        </Link>
                        <Link href="/capital-gains-tax-calculator" className="font-semibold text-blue-700 underline">
                            양도소득세 계산기 — 팔 때의 세금 →
                        </Link>
                        <Link href="/tax-calendar" className="font-semibold text-blue-700 underline">
                            세금 납부 일정 달력 →
                        </Link>
                    </div>
                </div>

                <div className="rounded-xl border border-amber-100 bg-amber-50 p-4 text-xs text-slate-600">
                    <p className="mb-1 font-semibold text-slate-800">⚠️ 참고용 안내</p>
                    <p>
                        이 계산기는 법령 조문에 따른 예상액을 보여주는 참고용 도구입니다. 합산배제 신고, 1세대 1주택자
                        판정 특례, 조례 세율 등에 따라 실제 고지액은 달라질 수 있습니다. 최종 세액은 국세청 홈택스 또는
                        관할 세무서를 통해 확인하시기 바랍니다.
                    </p>
                </div>
            </section>
        </main>
    )
}
