import { SITE } from "@/lib/site";
// src/app/freelancer-tax-calculator/page.tsx

import { buildMetadata } from '@/lib/metadata'
import { todayInSeoul } from '@/lib/tax/rules/freelancer'
import FreelancerTaxClient from './FreelancerTaxClient'

/**
 * 첫 화면의 지급일(한국시간 오늘)을 서버가 정하므로 재검증을 건다.
 * 캐시된 HTML이 하루를 넘겨 남아 있어도 FreelancerTaxClient 가 브라우저 시각의 한국시간 날짜로 맞춘다.
 */
export const revalidate = 3600

const title = '프리랜서 원천징수 계산기 – 3.3%·2.2% 실수령액'
const description =
    '지급일과 소득 유형에 맞는 세율로 프리랜서 원천징수 세금과 실수령액을 계산합니다. 100만원 기준 2026년 지급분은 3.3%를 떼고 96만 7천원, 2027년 지급분은 일반 인적용역 2.2%를 떼고 97만 8천원입니다. 5월 종합소득세 환급 안내도 확인하세요.'
const path = '/freelancer-tax-calculator'
const url = `${SITE.url}${path}`

export const metadata = buildMetadata({
    title,
    description,
    path,
})

const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: '프리랜서 원천징수 계산기',
    description,
    url,
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'All',
    inLanguage: 'ko-KR',
}

export default function Page() {
    return (
        <>
            {/* 🔥 JSON-LD */}
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{
                    __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
                }}
            />

            <FreelancerTaxClient initialDate={todayInSeoul()} />
        </>
    )
}
