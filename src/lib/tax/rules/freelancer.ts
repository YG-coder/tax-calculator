// src/lib/tax/rules/freelancer.ts
//
// 사업소득(인적용역) 원천징수 — 지급일과 소득 유형으로 세율을 정한다. 화면·예시·테스트가 모두 이 표를 쓴다.
//
// 근거 법령 (국가법령정보센터, 2026-12-24 확인)
// - 소득세법 제129조 제1항 제3호
//   · 2026-12-31 지급분까지: 100분의 3
//   · 2027-01-01 지급분부터: 100분의 2. 가목(대통령령으로 정하는 의료보건 용역)과
//     나목(보험모집인, 방문·후원방문판매원, 음료품 계약배달 판매원)은 100분의 3
//     [시행 2027. 1. 1.] [법률 제22151호, 2026. 12. 22., 일부개정]
// - 같은 법률 부칙 제16조: 시행 이후 원천징수의무자가 소득을 "지급하는 경우부터" 적용 (용역 제공일이 아니다)
// - 소득세법 제144조 제1항: 지급금액에 원천징수세율을 적용한다
// - 지방세법 제103조의13 제1항: 소득세를 원천징수하는 경우 그 소득세의 100분의 10
// - 소득세법 제86조 제1호(소액 부징수): 원천징수세액이 1천원 미만이면 징수하지 않는다.
//   · 예외(시행령 제149조의3): 부가가치세법 제26조 제1항 제15호 인적용역을 계속·반복 공급하고 받은 소득 → 1원이라도 징수한다.
//   · 원천징수대상 사업소득은 같은 항 제5호(의료보건)와 제15호(인적용역)뿐이라(시행령 제184조) 의료보건 용역에만 적용된다.
//   · 판단 단위는 지급할 때 소득자별 합계액 (국세청 기준-2017-법령해석소득-0020)
//
// 다루지 않는 것: 다목 외국인 직업운동가(100분의 20), 기타소득, 근로소득, 비거주자 소득.
// 확인 범위와 미확인 사항: docs/2026-12-23-freelancer-withholding-2027.md

export const FREELANCER_LAST_REVIEWED = '2026-12-24';

export const FREELANCER_INCOME_TYPES = [
    { value: 'general', label: '일반 프리랜서' },
    { value: 'medical', label: '의료보건 용역' },
    { value: 'insurance', label: '보험모집인(설계사)' },
    { value: 'doorToDoor', label: '방문·후원방문판매원' },
    { value: 'beverage', label: '음료품 배달 판매원' },
] as const;

export type FreelancerIncomeType = (typeof FREELANCER_INCOME_TYPES)[number]['value'];

type RatePeriod = {
    /** 적용되는 첫 지급일·마지막 지급일 (한국시간 YYYY-MM-DD, 양끝 포함) */
    from: string;
    to: string;
    /** 소득세율 (100분의 n) */
    incomeTaxPercent: Record<FreelancerIncomeType, number>;
};

/**
 * 법령으로 확인한 지급일만 둔다. 표에 없는 날짜는 계산하지 않는다.
 * 새 연도를 넣을 때는 소득세법 제129조와 지방세법 제103조의13을 다시 확인하고 근거 문서를 함께 고친다.
 */
const RATE_PERIODS: readonly RatePeriod[] = [
    {
        from: '2025-01-01',
        to: '2026-12-31',
        incomeTaxPercent: { general: 3, medical: 3, insurance: 3, doorToDoor: 3, beverage: 3 },
    },
    {
        from: '2027-01-01',
        to: '2027-12-31',
        incomeTaxPercent: { general: 2, medical: 3, insurance: 3, doorToDoor: 3, beverage: 3 },
    },
];

export const FIRST_PAYMENT_DATE = RATE_PERIODS[0].from;
export const LAST_PAYMENT_DATE = RATE_PERIODS[RATE_PERIODS.length - 1].to;

export type FreelancerRate = {
    /** 소득세율 (%) */
    incomeTaxPercent: number;
    /** 소득세가 1,000원 미만이면 징수하지 않는 유형인지 (소액 부징수) */
    smallAmountExempt: boolean;
};

/** 소액 부징수 기준: 원천징수할 소득세가 이 금액 미만 (소득세법 제86조 제1호) */
const SMALL_AMOUNT_LIMIT = 1_000;

/** 화면 표시용 세율. 소수 연산을 쓰지 않는다 (예: 2 → "2%", "0.2%", "2.2%"). */
export function rateLabels({ incomeTaxPercent: p }: Pick<FreelancerRate, 'incomeTaxPercent'>) {
    return { incomeTax: `${p}%`, localTax: `0.${p}%`, total: `${p}.${p}%` };
}

export type PaymentDateError = 'missing' | 'invalid' | 'unsupported';

/** 지급일 문자열(YYYY-MM-DD)을 검사한다. 쓸 수 있으면 null. */
export function paymentDateError(date: string): PaymentDateError | null {
    if (date === '') return 'missing';
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (!m) return 'invalid';
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const lastDay = new Date(Date.UTC(2000, mo, 0)).getUTCDate();
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    if (mo < 1 || mo > 12 || d < 1 || d > (mo === 2 && !leap ? 28 : lastDay)) return 'invalid';
    return date < FIRST_PAYMENT_DATE || date > LAST_PAYMENT_DATE ? 'unsupported' : null;
}

/** 지급일과 소득 유형에 적용되는 세율. 확인하지 않은 날짜면 null 이고, 다른 연도의 세율로 대신하지 않는다. */
export function freelancerRate(paymentDate: string, incomeType: FreelancerIncomeType): FreelancerRate | null {
    if (paymentDateError(paymentDate) !== null) return null;
    const period = RATE_PERIODS.find((p) => p.from <= paymentDate && paymentDate <= p.to);
    return period ? { incomeTaxPercent: period.incomeTaxPercent[incomeType], smallAmountExempt: incomeType === 'medical' } : null;
}

const seoulDateFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

/** 한국시간 오늘 (YYYY-MM-DD). 서버와 브라우저의 시간대에 좌우되지 않는다. */
export function todayInSeoul(now: Date = new Date()): string {
    const parts = Object.fromEntries(seoulDateFormatter.formatToParts(now).map((p) => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
}

export type FreelancerWithholding = {
    incomeTax: number;
    localTax: number;
    totalTax: number;
    net: number;
};

/** 지급금액 × 소득세율, 원 미만 버림. 입력 상한(15자리) × 3 은 안전 정수 범위 안이라 나머지 연산만으로 정확하다. */
function calculatedIncomeTax(amount: number, rate: FreelancerRate): number {
    const scaled = amount * rate.incomeTaxPercent;
    return (scaled - (scaled % 100)) / 100;
}

/**
 * 소액 부징수로 떼지 않는 소득세. 해당하지 않으면 0.
 * 원 미만을 버리기 전 세액이 1,000원 미만인 것과 버린 뒤 세액이 1,000원 미만인 것은 같다.
 */
export function waivedIncomeTax(amount: number, rate: FreelancerRate): number {
    const calculated = calculatedIncomeTax(Math.max(amount, 0), rate);
    return rate.smallAmountExempt && calculated < SMALL_AMOUNT_LIMIT ? calculated : 0;
}

/**
 * 원천징수액. 세목마다 원 미만을 버린다 (기존 표시 방식).
 * 10원 미만 절사는 하지 않는다 — 건별 지급액에 적용하라는 공식 근거를 찾지 못했다.
 * 소득세를 떼지 않으면(소액 부징수) 그 10%인 지방소득세도 떼지 않는다.
 */
export function freelancerWithholding(amount: number, rate: FreelancerRate): FreelancerWithholding {
    if (amount <= 0) return { incomeTax: 0, localTax: 0, totalTax: 0, net: 0 };

    const incomeTax = calculatedIncomeTax(amount, rate) - waivedIncomeTax(amount, rate);
    const localTax = (incomeTax - (incomeTax % 10)) / 10;
    const totalTax = incomeTax + localTax;
    return { incomeTax, localTax, totalTax, net: amount - totalTax };
}
