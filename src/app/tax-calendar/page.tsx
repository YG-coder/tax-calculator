import { SITE } from "@/lib/site";
// src/app/tax-calendar/page.tsx
import type { Metadata } from 'next'
import Link from 'next/link'
import { buildMetadata } from '@/lib/metadata'
import { calculatorBySlug, calculatorHref } from '@/lib/calculators'
import { guideBySlug, guideHref } from '@/lib/guides'
import { CALENDAR_YEARS, EVENT_DRIVEN_SCHEDULE, MONTH_LABELS, TAX_SCHEDULE, WITHHOLDING_TAX, lastDayInYear, withholdingDue } from '@/lib/tax-calendar'

const title = '세금 납부 일정 달력'
const description =
    '1월 자동차세 연납부터 5월 종합소득세, 6월 자동차세 제1기분, 7·9월 재산세, 12월 종합부동산세와 자동차세 제2기분까지 월별 세금 일정을 법령 근거와 함께 정리하고 관련 계산기로 바로 이동할 수 있습니다.'

export const metadata: Metadata = buildMetadata({
    title,
    description,
    path: '/tax-calendar',
})

const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title,
    description,
    url: `${SITE.url}/tax-calendar`,
    inLanguage: 'ko-KR',
}

const MONTHS = Array.from(new Set(TAX_SCHEDULE.map((s) => s.month))).sort((a, b) => a - b)

const KIND_STYLE: Record<string, string> = {
    국세: 'bg-blue-50 text-blue-700',
    지방세: 'bg-emerald-50 text-emerald-700',
}

const ALL_MONTHS = Object.keys(MONTH_LABELS).map(Number)

/** 매월 반복되는 원천세. 달마다 카드를 만들지 않고 한 묶음으로 보여준다. */
function WithholdingSection() {
    return (
        <section id="withholding" className="mb-8 scroll-mt-16">
            <h2 className="mb-3 text-lg font-bold text-slate-900">매월 반복되는 일정</h2>
            <article className="calc-card p-5">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${KIND_STYLE[WITHHOLDING_TAX.kind]}`}>
                        {WITHHOLDING_TAX.kind}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">{WITHHOLDING_TAX.period}</span>
                </div>
                <h3 className="mb-1.5 text-base font-bold text-slate-800">{WITHHOLDING_TAX.title}</h3>
                <p className="text-sm leading-relaxed text-slate-600">
                    급여나 3.3% 용역비 등을 주면서 세금을 뗀 회사·사업자가 신고·납부합니다. 세금을 떼인 직장인이나 프리랜서가 내는
                    일정이 아닙니다.
                </p>
                <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600">
                    <li>
                        <strong className="text-slate-800">일반(매월 납부):</strong> 세금을 뗀 달의 다음 달 10일까지입니다. 12월에 준
                        급여는 다음 해 1월 10일까지입니다.
                    </li>
                    <li>
                        <strong className="text-slate-800">반기별 납부:</strong> 승인을 받은 사업자만 1~6월분을 7월 10일까지, 7~12월분을
                        다음 해 1월 10일까지 냅니다. 직전 연도 상시고용 인원이 평균 20명 이하(금융·보험업 제외)이거나 종교단체이면
                        6월이나 12월에 관할 세무서에 신청할 수 있습니다.
                    </li>
                    <li>
                        <strong className="text-slate-800">지방소득세:</strong> 소득세의 10%를 함께 떼어 같은 날까지 지방자치단체에
                        냅니다. 서울은 이택스, 그 외 지역은 위택스를 이용합니다.
                    </li>
                    <li>
                        <strong className="text-slate-800">일한 달과 준 달:</strong> 기한은 일한 달(귀속월)이 아니라 돈을 주면서 세금을
                        뗀 달(지급월)을 기준으로 따집니다. 신고서에는 두 달을 나눠 적습니다.
                    </li>
                    <li>
                        <strong className="text-slate-800">지급명세서:</strong> 사람별 지급 내역을 내는 별도 자료이며 기한도 다릅니다.
                        매월 원천세를 신고했더라도 따로 내야 합니다.
                    </li>
                </ul>
                <details className="mt-3 rounded-xl border border-slate-200">
                    <summary className="cursor-pointer rounded-xl px-4 py-3 text-sm font-semibold text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                        월별 실제 기한 보기
                    </summary>
                    <ul className="divide-y divide-slate-100 border-t border-slate-200 text-sm text-slate-700">
                        {ALL_MONTHS.map((month) => (
                            <li key={month} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-4 py-2">
                                <span className="w-full font-semibold text-slate-800 sm:w-auto sm:flex-1">
                                    {month === 1 ? '전년도 12월' : MONTH_LABELS[month - 1]} 지급분
                                    {month === 1 && <span className="font-normal text-slate-500"> (반기납은 전년도 7~12월)</span>}
                                    {month === 7 && <span className="font-normal text-slate-500"> (반기납은 1~6월)</span>}
                                </span>
                                {CALENDAR_YEARS.map((year) => (
                                    <span key={year} className="tabular-nums sm:min-w-40">{year}년 {withholdingDue(month, year).lastDay}</span>
                                ))}
                            </li>
                        ))}
                    </ul>
                </details>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                    <Link href={calculatorHref(WITHHOLDING_TAX.calculator)} className="font-semibold text-blue-700 underline">
                        {calculatorBySlug(WITHHOLDING_TAX.calculator).title} →
                    </Link>
                    <Link href={guideHref(WITHHOLDING_TAX.guide)} className="font-semibold text-blue-700 underline">
                        {guideBySlug(WITHHOLDING_TAX.guide)!.title} →
                    </Link>
                    <a href={WITHHOLDING_TAX.official.url} target="_blank" rel="noopener noreferrer" className="text-xs text-slate-500 hover:underline">
                        {WITHHOLDING_TAX.official.label}
                    </a>
                    <a href={WITHHOLDING_TAX.basisUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-slate-500 hover:underline">
                        {WITHHOLDING_TAX.basis}, 지방세법 제103조의13
                    </a>
                </div>
            </article>
        </section>
    )
}

export default function TaxCalendarPage() {
    return (
        <main className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

            <header className="mb-8">
                <p className="text-xs font-medium text-slate-500">{CALENDAR_YEARS.join('·')}년 기준</p>
                <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">세금 납부 일정 달력</h1>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                    한 해 동안 챙겨야 할 주요 세금 일정을 월별로 정리했습니다. 각 일정의 기간은 법령 조문에서 확인한
                    값이며, 관련 계산기와 가이드로 바로 이동할 수 있습니다.
                </p>
            </header>

            <div className="mb-8 rounded-2xl border border-amber-100 bg-amber-50 p-4 text-sm leading-relaxed text-slate-700">
                <p className="mb-1 font-semibold text-slate-800">기한이 휴일이면 다음 날로 밀립니다</p>
                <p>
                    신고·납부 기한의 마지막 날이 토요일, 일요일, 「공휴일에 관한 법률」에 따른 공휴일·대체공휴일 또는
                    노동절이면 그 다음 날이 기한이 됩니다. 국세는 「국세기본법」 제5조 제1항, 지방세는
                    「지방세기본법」 제24조 제1항에 따릅니다. 일정마다 휴일을 반영한 {CALENDAR_YEARS.join('·')}년의 실제 마지막 날을
                    함께 적었습니다. 새로 임시공휴일이 지정되면 달라질 수 있으니 신고·납부 전에 홈택스·위택스 또는 고지서로
                    확인하세요.
                </p>
            </div>

            <WithholdingSection />

            <div className="space-y-8">
                {MONTHS.map((month) => (
                    <section key={month}>
                        <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-slate-900">
                            <span className="inline-flex h-8 w-12 items-center justify-center rounded-lg bg-slate-900 text-sm font-bold text-white">
                                {MONTH_LABELS[month]}
                            </span>
                        </h2>
                        <div className="space-y-3">
                            {TAX_SCHEDULE.filter((s) => s.month === month).map((item) => (
                                <article key={item.title} className="calc-card p-5">
                                    <div className="mb-2 flex flex-wrap items-center gap-2">
                                        <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${KIND_STYLE[item.kind]}`}>
                                            {item.kind}
                                        </span>
                                        <span className="text-xs font-semibold text-slate-500">{item.period}</span>
                                    </div>
                                    <h3 className="mb-1.5 text-base font-bold text-slate-800">{item.title}</h3>
                                    {item.lastDay && (
                                        <p className="mb-1.5 text-sm font-semibold text-slate-700">
                                            실제 마지막 날:{' '}
                                            {CALENDAR_YEARS.map((year, index) => (
                                                <span key={year} className="inline-block">
                                                    {year}년 {lastDayInYear(item, year)}
                                                    {index < CALENDAR_YEARS.length - 1 && <span aria-hidden="true">&nbsp;·&nbsp;</span>}
                                                </span>
                                            ))}
                                        </p>
                                    )}
                                    <p className="text-sm leading-relaxed text-slate-600">{item.summary}</p>
                                    {item.notes && (
                                        <details className="mt-3 rounded-xl border border-slate-200">
                                            <summary className="cursor-pointer rounded-xl px-4 py-3 text-sm font-semibold text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                                                대상과 세부 기한 보기
                                            </summary>
                                            <ul className="list-disc space-y-1.5 px-4 pb-4 pl-9 text-sm leading-relaxed text-slate-600">
                                                {item.notes.map((note) => <li key={note}>{note}</li>)}
                                            </ul>
                                        </details>
                                    )}
                                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                                        {item.calculator && (
                                            <Link
                                                href={calculatorHref(item.calculator)}
                                                className="font-semibold text-blue-700 underline"
                                            >
                                                {calculatorBySlug(item.calculator).title} →
                                            </Link>
                                        )}
                                        {item.guide && guideBySlug(item.guide) && (
                                            <Link
                                                href={guideHref(item.guide)}
                                                className="font-semibold text-blue-700 underline"
                                            >
                                                {guideBySlug(item.guide)!.title} →
                                            </Link>
                                        )}
                                        {item.official && (
                                            <a
                                                href={item.official.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-xs text-slate-500 hover:underline"
                                            >
                                                {item.official.label}
                                            </a>
                                        )}
                                        <a
                                            href={item.basisUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-xs text-slate-500 hover:underline"
                                        >
                                            {item.basis}
                                        </a>
                                    </div>
                                </article>
                            ))}
                        </div>
                    </section>
                ))}
            </div>

            <section className="mt-12">
                <h2 className="mb-3 text-lg font-bold text-slate-900">달이 정해져 있지 않은 일정</h2>
                <p className="mb-4 text-sm leading-relaxed text-slate-600">
                    아래 세금은 거래가 있었던 날을 기준으로 기한이 정해집니다.
                </p>
                <div className="space-y-3">
                    {EVENT_DRIVEN_SCHEDULE.map((item) => (
                        <article key={item.title} className="calc-card p-5">
                            <div className="mb-2 flex flex-wrap items-center gap-2">
                                <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${KIND_STYLE[item.kind]}`}>
                                    {item.kind}
                                </span>
                                <span className="text-xs font-semibold text-slate-500">{item.period}</span>
                            </div>
                            <h3 className="mb-1.5 text-base font-bold text-slate-800">{item.title}</h3>
                            <p className="text-sm leading-relaxed text-slate-600">{item.summary}</p>
                            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                                <Link
                                    href={calculatorHref(item.calculator)}
                                    className="font-semibold text-blue-700 underline"
                                >
                                    {calculatorBySlug(item.calculator).title} →
                                </Link>
                                <Link href={guideHref(item.guide)} className="font-semibold text-blue-700 underline">
                                    {guideBySlug(item.guide)?.title ?? '가이드'} →
                                </Link>
                                <a
                                    href={item.basisUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs text-slate-500 hover:underline"
                                >
                                    {item.basis}
                                </a>
                            </div>
                        </article>
                    ))}
                </div>
            </section>

            <section className="mt-12 rounded-2xl border border-slate-100 bg-slate-50 p-6 text-sm leading-relaxed text-slate-600">
                <h2 className="mb-2 text-base font-bold text-slate-800">일정 확인은 어디에서</h2>
                <ul className="list-disc space-y-1 pl-5">
                    <li>
                        국세(원천세·종합소득세·부가가치세·양도소득세·상속세·증여세·종합부동산세):{' '}
                        <a href="https://www.hometax.go.kr" target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">
                            국세청 홈택스
                        </a>
                    </li>
                    <li>
                        지방세(자동차세·재산세·지방소득세):{' '}
                        <a href="https://www.wetax.go.kr" target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">
                            위택스
                        </a>{' '}
                        또는 관할 지방자치단체
                    </li>
                </ul>
                <p className="mt-3 text-xs text-slate-500">
                    이 페이지는 법령에 규정된 기한을 정리한 참고 자료입니다. 개별 고지서의 납부기한이 다르면 고지서를
                    따르세요.
                </p>
            </section>
        </main>
    )
}
