// src/lib/tax-calendar.ts
//
// 월별 주요 세금 일정. 날짜는 모두 법령 조문으로 확인한 값만 넣는다.
// 2026-09-01 국가법령정보센터 원문 확인. 2026-12-25 2027년 시행 법령과 다시 대조.
// 원천세·연말정산·성실신고확인·중간예납은 국세청 세무일정(2026·2027년)과도 대조했다.

import type { CalculatorSlug } from "./calculators.ts";
import type { GuideSlug } from "./content-registry.ts";
import { extendTaxDeadline } from "./tax/rules/national-tax-deadline.ts";

export type TaxKind = "국세" | "지방세";

export interface TaxScheduleItem {
    /** 표시 순서를 정하는 월 (1~12) */
    month: number;
    /** 일정 이름 */
    title: string;
    /** 기간 표기 */
    period: string;
    /** 법령에 적힌 기간의 마지막 날 MM-DD. 과세기준일처럼 기한이 아니면 비워 둔다 */
    lastDay?: string;
    kind: TaxKind;
    /** 무엇을 하는 일정인지 */
    summary: string;
    /** 근거 조문 */
    basis: string;
    basisUrl: string;
    /** 관련 계산기. 라벨과 경로는 계산기 레지스트리에서 가져온다 */
    calculator?: CalculatorSlug;
    /** 관련 가이드. 제목과 경로는 가이드 레지스트리에서 가져온다 */
    guide?: GuideSlug;
    /** 대상·예외·분납 등 달력 페이지에만 펼쳐 보여주는 설명 */
    notes?: string[];
    /** 국세청 안내 페이지 */
    official?: OfficialLink;
}

export type OfficialLink = { label: string; url: string };

function nts(label: string, query: string): OfficialLink {
    return { label, url: `https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?${query}` };
}

function law(name: string, article: string): string {
    return `https://www.law.go.kr/${["법령", name, article].map(encodeURIComponent).join("/")}`;
}

export const TAX_SCHEDULE: TaxScheduleItem[] = [
    {
        month: 1,
        title: "자동차세 연납 신청·납부",
        period: "1월 16일 ~ 1월 31일",
        lastDay: "01-31",
        kind: "지방세",
        summary:
            "한 해 자동차세를 한꺼번에 납부하면 연세액에서 2월 1일부터 12월 31일까지의 기간에 해당하는 세액에 이자율 5%를 곱한 금액을 공제받습니다. 2026·2027년 기준 연세액의 약 4.58%입니다.",
        basis: "지방세법 제128조 제3항",
        basisUrl: law("지방세법", "제128조"),
        calculator: "car-tax-calculator",
        guide: "car-tax",
    },
    {
        month: 1,
        title: "부가가치세 제2기 확정신고·납부",
        period: "1월 1일 ~ 1월 25일",
        lastDay: "01-25",
        kind: "국세",
        summary: "직전 연도 7월 1일부터 12월 31일까지의 제2기 과세기간에 대한 부가가치세를 신고·납부합니다.",
        basis: "부가가치세법 제49조 제1항",
        basisUrl: law("부가가치세법", "제49조"),
        calculator: "vat-calculator",
        guide: "vat-filing",
    },
    {
        month: 2,
        title: "근로소득 연말정산 (근로자)",
        period: "2월분 급여를 받기 전까지",
        kind: "국세",
        summary:
            "직장인은 지난해 근로소득의 공제 자료를 회사에 내고, 회사는 2월분 급여를 줄 때 세금을 정산해 돌려주거나 더 뗍니다. 자료를 내는 날은 회사마다 다르므로 회사 안내를 따르세요.",
        basis: "소득세법 제137조 제1항, 제140조",
        basisUrl: law("소득세법", "제137조"),
        calculator: "year-end-tax-calculator",
        guide: "withholding-year-end",
        notes: [
            "법에서 정한 때: 근로자는 2월분 급여를 받기 전에 공제신고서를 냅니다. 회사가 2월분 급여를 2월 말일까지 주지 않으면 2월 말일에 준 것으로 보고 정산합니다. 회사의 자료 마감일은 이보다 빠를 수 있습니다.",
            "간소화 자료: 해마다 1월 중에 홈택스에서 열립니다. 여는 날은 법에 정해져 있지 않으므로 국세청 발표를 확인하세요.",
            "2026년 귀속 일괄제공 서비스(국세청 2026년 12월 2일 발표): 회사의 명단 등록은 2027년 1월 14일까지, 근로자의 동의는 1월 19일까지이고, 자료는 1월 20일부터 22일까지 회사에 전달됩니다. 이 서비스를 쓰는 회사의 근로자만 해당합니다.",
        ],
        official: nts("국세청 연말정산 종합 안내", "mi=2304&cntntsId=238938"),
    },
    {
        month: 3,
        title: "연말정산분 원천세 신고·납부와 지급명세서 제출 (회사)",
        period: "3월 1일 ~ 3월 10일",
        lastDay: "03-10",
        kind: "국세",
        summary:
            "회사는 2월에 정산한 세액을 2월분 원천세와 함께 신고·납부하고, 직원별 근로소득 지급명세서를 냅니다. 연말정산분 지방소득세는 같은 날까지 지방자치단체에 냅니다.",
        basis: "소득세법 제128조 제1항, 제164조 제1항",
        basisUrl: law("소득세법", "제164조"),
        guide: "withholding-year-end",
        notes: [
            "원천세 신고는 회사가 뗀 세금의 합계를 알리는 것이고, 지급명세서는 누구에게 얼마를 주고 세금을 얼마나 뗐는지 사람별로 내는 자료입니다. 둘 다 내야 합니다.",
            "퇴직소득과 원천징수 대상 사업소득의 지급명세서도 3월 10일까지입니다. 이자·배당·기타소득 등은 2월 말일까지이며, 휴일이면 다음 날로 밀립니다.",
            "반기별 납부 승인을 받은 회사도 국세청 세무일정에는 연말정산분 기한이 3월 10일로 적혀 있습니다. 환급 신청 여부에 따라 처리가 다를 수 있으니 관할 세무서에 확인하세요.",
        ],
        official: nts("국세청 원천징수 안내", "mi=2289&cntntsId=7701"),
    },
    {
        month: 3,
        title: "자동차세 연납 신청·납부 (분할납부기간)",
        period: "3월 16일 ~ 3월 31일",
        lastDay: "03-31",
        kind: "지방세",
        summary:
            "1월 연납을 놓쳤다면 3월에 신청할 수 있습니다. 4월 1일부터 12월 31일까지의 기간에 해당하는 세액에 5%를 곱한 금액을 공제받습니다. 2026·2027년 기준 연세액의 약 3.77%입니다.",
        basis: "지방세법 제128조 제3항",
        basisUrl: law("지방세법", "제128조"),
        calculator: "car-tax-calculator",
        guide: "car-tax",
    },
    {
        month: 4,
        title: "부가가치세 제1기 예정신고·납부 (법인)",
        period: "4월 1일 ~ 4월 25일",
        lastDay: "04-25",
        kind: "국세",
        summary:
            "법인사업자는 1월 1일부터 3월 31일까지의 예정신고기간에 대해 신고·납부합니다. 개인 일반과세자는 원칙적으로 고지 납부합니다.",
        basis: "부가가치세법 제48조",
        basisUrl: law("부가가치세법", "제48조"),
        calculator: "vat-calculator",
    },
    {
        month: 5,
        title: "종합소득세 확정신고·납부",
        period: "5월 1일 ~ 5월 31일",
        lastDay: "05-31",
        kind: "국세",
        summary:
            "직전 연도에 종합소득이 있는 거주자가 종합소득 과세표준을 신고·납부합니다. 프리랜서 3.3% 원천징수분의 정산도 이때 이뤄집니다. 성실신고확인서를 내는 사업자는 6월에 따로 적은 기한을 따릅니다.",
        basis: "소득세법 제70조 제1항",
        basisUrl: law("소득세법", "제70조"),
        calculator: "income-tax-calculator",
        guide: "income-tax-may",
    },
    {
        month: 6,
        title: "재산세·종합부동산세 과세기준일",
        period: "6월 1일",
        kind: "지방세",
        summary:
            "이날 현재 재산을 사실상 소유한 사람이 그해 재산세와 종합부동산세의 납세의무자가 됩니다. 6월 1일 전후의 매매 시점에 따라 납세의무자가 달라집니다.",
        basis: "지방세법 제114조, 종합부동산세법 제3조",
        basisUrl: law("지방세법", "제114조"),
        calculator: "property-tax-calculator",
        guide: "property-tax",
    },
    {
        month: 6,
        title: "자동차세 제1기분 납부",
        period: "6월 16일 ~ 6월 30일",
        lastDay: "06-30",
        kind: "지방세",
        summary:
            "1월부터 6월까지에 해당하는 제1기분 자동차세를 납부합니다. 이 기간에 연세액 전액을 신고납부하면 제2기분 세액의 5%를 공제받습니다.",
        basis: "지방세법 제128조 제1항·제3항",
        basisUrl: law("지방세법", "제128조"),
        calculator: "car-tax-calculator",
        guide: "car-tax",
    },
    {
        month: 6,
        title: "종합소득세 확정신고·납부 (성실신고확인서 제출자)",
        period: "5월 1일 ~ 6월 30일",
        lastDay: "06-30",
        kind: "국세",
        summary:
            "직전 연도 수입금액이 업종별 기준 이상인 개인사업자가 성실신고확인서를 함께 내면 신고·납부 기한이 5월 31일이 아니라 6월 30일입니다. 개인지방소득세도 같은 날까지 지방자치단체에 신고·납부합니다.",
        basis: "소득세법 제70조의2, 지방세법 제95조 제1항",
        basisUrl: law("소득세법", "제70조의2"),
        calculator: "income-tax-calculator",
        guide: "income-tax-may",
        notes: [
            "대상 수입금액: 도소매업·부동산매매업·농림어업 등 15억원 이상, 제조업·숙박음식점업·건설업·운수업·정보통신업 등 7억 5천만원 이상, 부동산임대업·전문서비스업·교육·보건·개인서비스업 등 5억원 이상입니다. 업종이 여럿이면 환산해서 판단합니다.",
            "확인서는 세무사·공인회계사·세무법인·회계법인이 장부를 확인해 작성합니다. 확인서를 내지 않으면 5월 신고 기한이 그대로 적용되고 가산세가 붙을 수 있습니다.",
            "2026년에 번 소득은 2027년에 신고합니다. 낼 소득세가 1천만원을 넘으면 납부기한 뒤 2개월 안에 나눠 낼 수 있습니다.",
        ],
        official: nts("국세청 성실신고확인제도 안내", "mi=2234&cntntsId=7672"),
    },
    {
        month: 7,
        title: "재산세 납부 (주택 1/2·건축물)",
        period: "7월 16일 ~ 7월 31일",
        lastDay: "07-31",
        kind: "지방세",
        summary:
            "주택분 재산세의 절반과 건축물·선박·항공기분 재산세를 납부합니다. 주택분 연세액이 20만원 이하이면 조례에 따라 7월에 한꺼번에 부과할 수 있습니다. 2027년은 7월 31일이 토요일이어서 8월 2일(월)까지 낼 수 있습니다.",
        basis: "지방세법 제115조 제1항, 지방세기본법 제24조 제1항",
        basisUrl: law("지방세법", "제115조"),
        calculator: "property-tax-calculator",
        guide: "property-tax",
    },
    {
        month: 7,
        title: "부가가치세 제1기 확정신고·납부",
        period: "7월 1일 ~ 7월 25일",
        lastDay: "07-25",
        kind: "국세",
        summary: "1월 1일부터 6월 30일까지의 제1기 과세기간에 대한 부가가치세를 신고·납부합니다.",
        basis: "부가가치세법 제49조 제1항",
        basisUrl: law("부가가치세법", "제49조"),
        calculator: "vat-calculator",
        guide: "vat-filing",
    },
    {
        month: 9,
        title: "재산세 납부 (주택 나머지 1/2·토지)",
        period: "9월 16일 ~ 9월 30일",
        lastDay: "09-30",
        kind: "지방세",
        summary: "주택분 재산세의 나머지 절반과 토지분 재산세를 납부합니다.",
        basis: "지방세법 제115조 제1항",
        basisUrl: law("지방세법", "제115조"),
        calculator: "property-tax-calculator",
        guide: "property-tax",
    },
    {
        month: 9,
        title: "자동차세 연납 신청·납부 (제2기분)",
        period: "9월 16일 ~ 9월 30일",
        lastDay: "09-30",
        kind: "지방세",
        summary:
            "12월에 낼 제2기분 자동차세를 미리 납부합니다. 제2기분 세액에 10월 1일부터 12월 31일까지의 일수(92일)를 184일로 나눈 비율과 5%를 곱한 금액을 공제받습니다. 연세액 대비 1.25%입니다.",
        basis: "지방세법 제128조 제3항",
        basisUrl: law("지방세법", "제128조"),
        calculator: "car-tax-calculator",
        guide: "car-tax",
    },
    {
        month: 9,
        title: "종합부동산세 합산배제·특례 신청",
        period: "9월 16일 ~ 9월 30일",
        lastDay: "09-30",
        kind: "국세",
        summary:
            "합산배제 임대주택 보유현황 신고, 공동명의 1주택자 특례, 일시적 2주택·상속주택·지방 저가주택의 1세대 1주택자 판정 특례를 신청하는 기간입니다.",
        basis: "종합부동산세법 제8조 제3항·제5항, 제10조의2 제2항 (2027년: 제8조 제4항·제6항, 제9조 제12항, 제10조의2 제3항)",
        basisUrl: law("종합부동산세법", "제8조"),
        calculator: "comprehensive-real-estate-tax-calculator",
        guide: "comprehensive-real-estate-tax",
    },
    {
        month: 10,
        title: "부가가치세 제2기 예정신고·납부 (법인)",
        period: "10월 1일 ~ 10월 25일",
        lastDay: "10-25",
        kind: "국세",
        summary: "법인사업자는 7월 1일부터 9월 30일까지의 예정신고기간에 대해 신고·납부합니다.",
        basis: "부가가치세법 제48조",
        basisUrl: law("부가가치세법", "제48조"),
        calculator: "vat-calculator",
    },
    {
        month: 11,
        title: "종합소득세 중간예납",
        period: "11월 1일 ~ 11월 30일",
        lastDay: "11-30",
        kind: "국세",
        summary:
            "세무서에서 중간예납 고지서를 받은 사람이 냅니다. 금액은 원칙적으로 지난해 종합소득세를 기준으로 한 세액의 절반이고, 50만원 미만이면 걷지 않습니다. 월급만 받는 직장인, 올해 처음 사업을 시작한 사람, 보험모집인처럼 제외되는 사람도 많습니다.",
        basis: "소득세법 제65조, 제86조",
        basisUrl: law("소득세법", "제65조"),
        calculator: "income-tax-calculator",
        guide: "income-tax-may",
        notes: [
            "제외되는 사람: 이자·배당·근로·연금·기타소득만 있는 사람, 그해 새로 사업을 시작한 사람, 6월 30일 이전에 휴업·폐업한 사람, 분리과세 주택임대소득만 있는 사람, 작가·배우·운동선수·보험모집인 등 시행령과 시행규칙에서 정한 사업소득만 있는 사람은 내지 않습니다.",
            "고지서 대신 신고하는 경우: 올해 1~6월 실적으로 계산한 세액이 중간예납기준액의 30%에 못 미치면 11월 1일부터 30일까지 추계액으로 신고·납부할 수 있습니다. 지난해 낸 세액이 없는 복식부기의무자는 상반기에 사업소득이 있으면 추계액을 신고·납부해야 합니다.",
            "나눠 내기: 낼 세액이 1천만원을 넘으면 납부기한 뒤 2개월 안에 나눠 낼 수 있습니다. 2천만원 이하이면 1천만원을 넘는 금액, 2천만원을 넘으면 절반까지입니다. 2026년분의 분납 기한은 2027년 2월 1일(월)입니다.",
            "정산: 중간예납으로 낸 세액은 다음 해 종합소득세 확정신고 때 낼 세금에서 뺍니다.",
        ],
        official: nts("국세청 중간예납 안내", "mi=2236&cntntsId=7673"),
    },
    {
        month: 12,
        title: "종합부동산세 납부",
        period: "12월 1일 ~ 12월 15일",
        lastDay: "12-15",
        kind: "국세",
        summary:
            "관할 세무서장이 세액을 결정해 부과·징수합니다. 신고납부 방식을 선택할 수도 있습니다. 종합부동산세액의 20%가 농어촌특별세로 함께 부과됩니다.",
        basis: "종합부동산세법 제16조 제1항",
        basisUrl: law("종합부동산세법", "제16조"),
        calculator: "comprehensive-real-estate-tax-calculator",
        guide: "comprehensive-real-estate-tax",
    },
    {
        month: 12,
        title: "자동차세 제2기분 납부",
        period: "12월 16일 ~ 12월 31일",
        lastDay: "12-31",
        kind: "지방세",
        summary: "7월부터 12월까지에 해당하는 제2기분 자동차세를 납부합니다. 과세기준일은 12월 1일입니다.",
        basis: "지방세법 제128조 제1항",
        basisUrl: law("지방세법", "제128조"),
        calculator: "car-tax-calculator",
        guide: "car-tax",
    },
];

/**
 * 매월 반복되는 원천세. 달마다 같은 항목을 되풀이하지 않도록 월별 일정(TAX_SCHEDULE)과 따로 둔다.
 * 달력 페이지는 한 묶음으로, 홈은 이번 달 날짜 한 건만 보여준다.
 */
export const WITHHOLDING_TAX = {
    title: "원천세 신고·납부",
    period: "매월 10일",
    kind: "국세" as TaxKind,
    basis: "소득세법 제128조",
    basisUrl: law("소득세법", "제128조"),
    calculator: "withholding-calculator" as CalculatorSlug,
    guide: "withholding-year-end" as GuideSlug,
    official: nts("국세청 원천징수 안내", "mi=2289&cntntsId=7701"),
};

/** 거래가 있었던 날을 기준으로 기한이 정해지는 일정 */
export type EventDrivenScheduleItem = {
    title: string;
    period: string;
    kind: TaxKind;
    summary: string;
    basis: string;
    basisUrl: string;
    calculator: CalculatorSlug;
    guide: GuideSlug;
};

/** 양도소득세처럼 고정된 달이 없는 일정 */
export const EVENT_DRIVEN_SCHEDULE: EventDrivenScheduleItem[] = [
    {
        title: "양도소득세 예정신고·납부",
        period: "양도일이 속하는 달의 말일부터 2개월",
        kind: "국세",
        summary:
            "토지·건물·부동산에 관한 권리를 양도하면 양도일이 속하는 달의 말일부터 2개월 이내에 예정신고·납부합니다. 부담부증여의 채무액 부분은 3개월, 주식은 양도일이 속하는 반기의 말일부터 2개월입니다.",
        basis: "소득세법 제105조 제1항",
        basisUrl: law("소득세법", "제105조"),
        calculator: "capital-gains-tax-calculator",
        guide: "one-house-exemption",
    },
    {
        title: "증여세 신고·납부",
        period: "증여받은 날이 속하는 달의 말일부터 3개월",
        kind: "국세",
        summary: "증여재산을 받은 날이 속하는 달의 말일부터 3개월 이내에 신고·납부합니다.",
        basis: "상속세 및 증여세법 제68조 제1항",
        basisUrl: law("상속세 및 증여세법", "제68조"),
        calculator: "gift-tax-calculator",
        guide: "gift-split",
    },
    {
        title: "상속세 신고·납부",
        period: "상속개시일이 속하는 달의 말일부터 6개월",
        kind: "국세",
        summary:
            "상속개시일(피상속인이 사망한 날)이 속하는 달의 말일부터 6개월 이내에 신고·납부합니다. 피상속인이나 상속인이 외국에 주소를 둔 경우에는 9개월입니다.",
        basis: "상속세 및 증여세법 제67조 제1항",
        basisUrl: law("상속세 및 증여세법", "제67조"),
        calculator: "inheritance-tax-calculator",
        guide: "inheritance-vs-gift",
    },
];

export const MONTH_LABELS: Record<number, string> = {
    1: "1월", 2: "2월", 3: "3월", 4: "4월", 5: "5월", 6: "6월",
    7: "7월", 8: "8월", 9: "9월", 10: "10월", 11: "11월", 12: "12월",
};

/* ------------------------------------------------------------------ */
/* 현재 월 판정과 일정 조회                                              */
/* ------------------------------------------------------------------ */

/**
 * Asia/Seoul 기준 현재 월 (1~12).
 *
 * 서버는 대개 UTC로 돌기 때문에 `new Date().getMonth()` 를 그대로 쓰면
 * 한국 시간으로 월이 바뀌는 날 앞뒤 9시간 동안 다른 달을 보여준다.
 * 홈은 이 값을 서버에서 계산해 HTML에 그대로 렌더링한다.
 */
export function currentMonthInSeoul(now: Date = new Date()): number {
    const month = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Seoul',
        month: 'numeric',
    }).format(now);
    return Number(month);
}

/** 서버가 HTML을 만든 달(rendered)에서 한 달 넘어갔는가 */
export function isNextMonth(rendered: number, now: number): boolean {
    return now === (rendered % 12) + 1;
}

/** Asia/Seoul 기준 현재 연도 */
export function currentYearInSeoul(now: Date = new Date()): number {
    return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', year: 'numeric' }).format(now));
}

/** 달력에 실제 마지막 날을 함께 적는 연도. 공휴일 표가 있는 해만 넣는다. */
export const CALENDAR_YEARS = [2026, 2027] as const;

const WEEKDAYS = "일월화수목금토";

/**
 * 휴일 연장을 반영한 그해의 실제 마지막 날. 예: "2월 1일(월)"
 * 국세(국세기본법 §5①)와 지방세(지방세기본법 §24①)는 같은 휴일을 쓴다.
 * 기한이 없는 일정이거나 공휴일 표가 없는 해이면 null.
 */
export function lastDayInYear(item: Pick<TaxScheduleItem, "lastDay">, year: number): string | null {
    if (!item.lastDay) return null;
    const deadline = extendTaxDeadline(Date.parse(`${year}-${item.lastDay}T00:00:00Z`));
    if (!deadline.confirmed) return null;
    const date = new Date(`${deadline.date}T00:00:00Z`);
    return `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일(${WEEKDAYS[date.getUTCDay()]})`;
}

export type WithholdingDue = {
    /** 휴일 연장을 반영한 기한. 예: "1월 11일(월)" */
    lastDay: string | null;
    /** 이 기한에 신고하는 지급월. 예: "2026년 12월" */
    paidIn: string;
    /** 반기별 납부 승인자가 이 달에 신고하는 지급 기간. 1월·7월에만 있다 */
    halfYear: string | null;
};

/** 그 달에 돌아오는 원천세 기한 (소득세법 §128① 다음 달 10일, ② 반기 마지막 달의 다음 달 10일) */
export function withholdingDue(month: number, year: number): WithholdingDue {
    return {
        lastDay: lastDayInYear({ lastDay: `${String(month).padStart(2, "0")}-10` }, year),
        paidIn: month === 1 ? `${year - 1}년 12월` : `${year}년 ${month - 1}월`,
        halfYear: month === 1 ? `${year - 1}년 7~12월` : month === 7 ? `${year}년 1~6월` : null,
    };
}

/** 해당 월의 일정 (등록 순서 유지) */
export function scheduleForMonth(month: number): TaxScheduleItem[] {
    return TAX_SCHEDULE.filter((item) => item.month === month);
}

export type MonthlyHighlight = {
    /** 실제로 보여주는 월 */
    month: number;
    /** 그 월의 일정 */
    items: TaxScheduleItem[];
    /** 요청한 월에 일정이 없어 다음 일정으로 넘어갔는가 */
    isUpcoming: boolean;
};

/**
 * 이번 달 일정. 이번 달에 정해진 일정이 없으면(8월) 다음으로 가까운 달의 일정을 돌려준다.
 * 12월을 넘어가면 다음 해 1월로 돌아온다.
 */
export function monthlyHighlight(month: number): MonthlyHighlight {
    const thisMonth = scheduleForMonth(month);
    if (thisMonth.length > 0) {
        return { month, items: thisMonth, isUpcoming: false };
    }
    for (let step = 1; step <= 12; step += 1) {
        const next = ((month - 1 + step) % 12) + 1;
        const items = scheduleForMonth(next);
        if (items.length > 0) {
            return { month: next, items, isUpcoming: true };
        }
    }
    // TAX_SCHEDULE 이 비어 있을 때만 도달한다.
    return { month, items: [], isUpcoming: false };
}
