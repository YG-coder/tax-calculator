// src/lib/content-registry.ts
//
// 각 페이지의 "최근 점검일 / 적용 기준 / 근거 법령"을 한 곳에서 관리한다.
//
// · 사이트맵의 lastModified 가 여기서 나온다. (모든 URL에 빌드 시각을 넣으면
//   변경되지 않은 페이지까지 매번 최신으로 표시되어 색인 신호가 왜곡된다)
// · 계산기 하단의 근거 표시도 여기서 렌더링한다.
// · CALCULATOR_META 는 CalculatorSlug 전체를 키로 갖는 Record 라서,
//   계산기를 추가하고 여기 항목을 빠뜨리면 타입 검사에서 빌드가 실패한다.

import type { CalculatorSlug } from './calculators';
import { FREELANCER_LAST_REVIEWED } from './tax/rules/freelancer.ts';
import { YEAR_END_2026 } from './tax/config/verified/year-end-2026.ts';

/**
 * 국가법령정보센터 조문 직통 링크.
 * 링크 규칙: https://www.law.go.kr/법령/{법령명}/{조문}
 */
function law(name: string, article?: string): string {
    const path = ['법령', name, ...(article ? [article] : [])]
        .map(encodeURIComponent)
        .join('/');
    return `https://www.law.go.kr/${path}`;
}

export type SourceLink = { label: string; url: string };

export type ContentMeta = {
    /** 계산 로직과 표기 기준을 확인한 날짜 (YYYY-MM-DD) */
    lastReviewed: string;
    /** 설명·제목 등 페이지 내용을 수정한 날짜. 계산 기준 점검일과 별도로 기록한다. */
    lastModified?: string;
    /** 어떤 기준을 적용했는지 (연도·표 적용기간 등) */
    appliesTo: string;
    /** 근거 법령·자료 직통 링크 */
    sources: SourceLink[];
    /**
     * 계산 결과를 최종 확인할 곳. 세목마다 기관이 달라 공통 기본값을 두지 않는다.
     * (기본값을 두면 지방세 계산기가 홈택스로 안내되는 식의 오류가 생긴다)
     */
    confirmation: Confirmation;
    /** 고지서를 받은 사람이 금액 입력 없이 쓰는 상단 한 줄 링크. 고지 납부 세목만 둔다. */
    noticePayment?: NoticePayment;
};

/**
 * 공식 납부·조회 기관 주소. 계산기 상단 링크와 하단 안내가 모두 여기서 나온다.
 * 기관 내부 메뉴 경로는 개편 때마다 바뀌므로 적지 않고 대표 주소만 쓴다.
 * 확인 기록: docs/2026-12-08-official-payment-links.md
 */
export const OFFICIAL_SITES = {
    hometax: { name: '홈택스', url: 'https://www.hometax.go.kr' },
    wetax: { name: '위택스', url: 'https://www.wetax.go.kr' },
    seoulEtax: { name: '서울시 이택스', url: 'https://etax.seoul.go.kr' },
} as const;

export type OfficialSiteKey = keyof typeof OFFICIAL_SITES;

/** 공식 사이트로 가는 링크 한 개. label 은 "무엇을 · 어디서" 형태로 쓴다. */
export type OfficialLink = { label: string; site: OfficialSiteKey };

export type Confirmation = {
    /** 납부 기준 금액이 무엇인지와 확인처를 밝히는 문장 */
    text: string;
    links: readonly OfficialLink[];
};

export type NoticePayment = {
    link: OfficialLink;
    /** 서울시가 부과한 지방세의 별도 납부처 안내 */
    seoul?: OfficialLink;
};

const NOTICE_LABEL = '고지 세액 확인·납부';
const SEOUL_ETAX_LINK: OfficialLink = { label: '서울시 이택스', site: 'seoulEtax' };

export const CALCULATOR_META: Record<CalculatorSlug, ContentMeta> = {
    'vat-calculator': {
        lastReviewed: '2026-12-25',
        lastModified: '2026-12-25',
        appliesTo: '2026·2027년 부가가치세율 10% 기준',
        sources: [
            { label: '부가가치세법 제30조(세율)', url: law('부가가치세법', '제30조') },
            { label: '국세청 부가가치세 안내', url: 'https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?mi=2272&cntntsId=7693' },
        ],
        confirmation: {
            text: '실제 신고·납부 세액은 부가가치세 신고서의 금액이 기준입니다. 신고와 납부는 국세청 홈택스에서 합니다.',
            links: [{ label: '부가가치세 신고·납부 · 홈택스', site: 'hometax' }],
        },
    },
    'income-tax-calculator': {
        lastReviewed: '2026-12-25',
        lastModified: '2026-12-25',
        appliesTo: '2026·2027년 소득에 적용하는 종합소득세 기본세율(6~45%) 기준',
        sources: [
            { label: '소득세법 제55조(세율)', url: law('소득세법', '제55조') },
            { label: '소득세법 제70조(과세표준확정신고)', url: law('소득세법', '제70조') },
        ],
        confirmation: {
            text: '실제 납부 세액은 신고서의 금액이 기준입니다. 종합소득세(국세)는 홈택스에서, 개인지방소득세(지방세)는 위택스에서 신고·납부합니다.',
            links: [{ label: '종합소득세 신고·납부 · 홈택스', site: 'hometax' }, { label: '개인지방소득세 신고·납부 · 위택스', site: 'wetax' }],
        },
    },
    'freelancer-tax-calculator': {
        lastReviewed: FREELANCER_LAST_REVIEWED,
        appliesTo: '2025~2027년 지급분 · 소득세 3%(2027년 지급분부터 일반 인적용역 2%) + 지방소득세(소득세의 10%)',
        sources: [
            { label: '소득세법 제129조(원천징수세율)', url: law('소득세법', '제129조') },
            { label: '소득세법 개정문(법률 제22151호, 2026. 12. 22. 공포)과 부칙 제16조', url: 'https://www.law.go.kr/LSW/lsRvsDocListP.do?chrClsCd=010102&lsId=001565' },
            { label: '소득세법 제144조(사업소득 원천징수 방법)', url: law('소득세법', '제144조') },
            { label: '소득세법 제86조(소액 부징수)', url: law('소득세법', '제86조') },
            { label: '소득세법 시행령 제149조의3(소액 부징수의 예외)', url: law('소득세법 시행령', '제149조의3') },
            { label: '지방세법 제103조의13(특별징수)', url: law('지방세법', '제103조의13') },
            { label: '소득세법 제73조(과세표준확정신고의 예외)', url: law('소득세법', '제73조') },
            { label: '조세특례제한법 제86조의3(노란우산공제 소득공제)', url: law('조세특례제한법', '제86조의3') },
        ],
        confirmation: {
            text: '이미 원천징수된 세금은 대금을 받는 사람이 다시 내는 세금이 아닙니다. 실제로 떼인 금액은 홈택스의 원천징수 내역에서 확인하고, 최종 세액은 5월 종합소득세 신고서의 금액이 기준입니다.',
            links: [{ label: '원천징수 내역 확인 · 홈택스', site: 'hometax' }],
        },
    },
    'capital-gains-tax-calculator': {
        lastReviewed: '2026-12-24',
        appliesTo:
            '2023년~2027년 양도분 기준 · 장기보유특별공제(표1·표2)·1세대 1주택 비과세·장기거주 1주택 기본공제·단기 보유 세율·조정대상지역 다주택 중과와 2027년 한시 완화 반영 · 시행령이 공포되지 않은 조건은 조건부로 표시 · 1세대 1주택 특례와 감면·이월과세, 2028년 이후 양도분 미반영',
        sources: [
            { label: '소득세법 제89조(비과세 양도소득)', url: law('소득세법', '제89조') },
            { label: '소득세법 제95조(양도소득금액과 장기보유 특별공제액)', url: law('소득세법', '제95조') },
            { label: '소득세법 제103조(양도소득 기본공제)', url: law('소득세법', '제103조') },
            { label: '소득세법 제104조(양도소득세의 세율)', url: law('소득세법', '제104조') },
            { label: '소득세법 시행령 제154조(1세대1주택의 범위)', url: law('소득세법 시행령', '제154조') },
            { label: '소득세법 시행령 제159조의4(장기보유특별공제)', url: law('소득세법 시행령', '제159조의4') },
            { label: '소득세법 시행령 제160조(고가주택에 대한 양도차익등의 계산)', url: law('소득세법 시행령', '제160조') },
            { label: '소득세법 시행령 제167조의3(1세대 3주택 이상에 해당하는 주택의 범위)', url: law('소득세법 시행령', '제167조의3') },
            { label: '소득세법 시행령 제167조의10(1세대 2주택에 해당하는 주택의 범위)', url: law('소득세법 시행령', '제167조의10') },
            { label: '소득세법 법률 제22151호 제정·개정문(부칙 제14조)', url: 'https://www.law.go.kr/LSW/lsInfoP.do?ancYnChk=0&chrClsCd=010202&efYd=20270101&lsId=&lsiSeq=292829&urlMode=lsEfInfoR&viewCls=lsRvsDocInfoR' },
            { label: '지방세법 제103조의3(양도소득분 개인지방소득세 세율)', url: law('지방세법', '제103조의3') },
            { label: '국세청 양도소득세 세율', url: 'https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?mi=2312&cntntsId=7711' },
            { label: '국세청 장기보유특별공제율', url: 'https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?mi=2311&cntntsId=7710' },
        ],
        confirmation: {
            text: '실제 납부 세액은 신고서의 금액이 기준입니다. 양도소득세(국세)는 홈택스에서, 개인지방소득세(지방세)는 위택스에서 신고·납부합니다. 신고 전에는 홈택스 양도소득세 모의계산이나 세무 전문가를 통해 확인하세요.',
            links: [{ label: '양도소득세 신고·납부 · 홈택스', site: 'hometax' }, { label: '개인지방소득세 신고·납부 · 위택스', site: 'wetax' }],
        },
    },
    'property-tax-calculator': {
        lastReviewed: '2026-12-25',
        appliesTo:
            '주택분 재산세 · 2026년: 공정시장가액비율 60%(1주택 43~45%)·1주택 특례세율 · 2027년: 공포된 법령 기준(60%·표준세율), 1주택 특례 연장은 미확정이라 조건부로 표시 · 2028년 이후와 토지·건축물분 미지원',
        sources: [
            { label: '지방세법 제111조(세율)', url: law('지방세법', '제111조') },
            { label: '지방세법 제111조의2(1세대 1주택 세율 특례)', url: law('지방세법', '제111조의2') },
            { label: '지방세법 제110조(과세표준)', url: law('지방세법', '제110조') },
            { label: '지방세법 제122조(세부담의 상한)', url: law('지방세법', '제122조') },
            { label: '지방세법 시행령 제109조(공정시장가액비율)', url: law('지방세법 시행령', '제109조') },
            { label: '지방세법 시행령 제118조(세 부담 상한의 계산방법)', url: law('지방세법 시행령', '제118조') },
        ],
        confirmation: {
            text: '실제 납부 세액은 고지서의 금액이 기준입니다. 재산세는 지방세이므로 위택스 또는 관할 지방자치단체에서 확인·납부합니다. 서울시가 부과한 지방세는 서울시 이택스에서 확인·납부합니다.',
            links: [{ label: '재산세 고지 세액 확인·납부 · 위택스', site: 'wetax' }, { label: '서울시 이택스', site: 'seoulEtax' }],
        },
        noticePayment: { link: { label: `${NOTICE_LABEL} · 위택스`, site: 'wetax' }, seoul: SEOUL_ETAX_LINK },
    },
    'comprehensive-real-estate-tax-calculator': {
        lastReviewed: '2026-12-24',
        appliesTo:
            '개인 주택분 · 2026년: 기본공제 12억원/9억원·공정시장가액비율 60% · 2027년: 개정법(법률 제22153호) 기준 조건부 예상액, 공정시장가액비율 등 시행령 미확정 항목은 가정으로 표시 · 2028년 이후와 법인·토지분·합산배제 미지원',
        sources: [
            { label: '종합부동산세법 법률 제22153호(2027.1.1. 시행) 개정문', url: 'https://www.law.go.kr/lsInfoP.do?lsiSeq=292835&viewCls=lsRvsDocInfoR' },
            { label: '종합부동산세법 제7조(납세의무자)', url: law('종합부동산세법', '제7조') },
            { label: '종합부동산세법 제8조(과세표준)', url: law('종합부동산세법', '제8조') },
            { label: '종합부동산세법 제9조(세율 및 세액)', url: law('종합부동산세법', '제9조') },
            { label: '종합부동산세법 제10조(세부담의 상한)', url: law('종합부동산세법', '제10조') },
            { label: '종합부동산세법 제10조의2(공동명의 1주택자 특례)', url: law('종합부동산세법', '제10조의2') },
            { label: '종합부동산세법 제16조(부과·징수 등)', url: law('종합부동산세법', '제16조') },
            { label: '종합부동산세법 시행령 제2조의4(공정시장가액비율)', url: law('종합부동산세법 시행령', '제2조의4') },
            { label: '종합부동산세법 시행령 제4조의3(공제되는 재산세액의 계산)', url: law('종합부동산세법 시행령', '제4조의3') },
            {
                label: '종합부동산세법 시행규칙 별지 제35호서식(공제할 재산세액 계산식 ⑧·⑨)',
                url: law('종합부동산세법 시행규칙'),
            },
            { label: '농어촌특별세법 제5조(과세표준과 세율)', url: law('농어촌특별세법', '제5조') },
            { label: '조세특례제한법 제104조의8(전자고지 세액공제, 2027.1.1. 폐지)', url: law('조세특례제한법', '제104조의8') },
            { label: '지방세법 시행령 제109조(공정시장가액비율)', url: law('지방세법 시행령', '제109조') },
            { label: '지방세법 시행령 제110조의2(재산세 세율 특례 대상 1세대 1주택의 범위)', url: law('지방세법 시행령', '제110조의2') },
        ],
        confirmation: {
            text: '실제 납부 세액은 고지서(신고납부를 선택했다면 신고서)의 금액이 기준입니다. 종합부동산세와 함께 고지되는 농어촌특별세는 모두 국세이므로 홈택스 또는 관할 세무서에서 확인·납부합니다.',
            links: [{ label: '종합부동산세 고지 세액 확인·납부 · 홈택스', site: 'hometax' }],
        },
        noticePayment: { link: { label: `${NOTICE_LABEL} · 홈택스`, site: 'hometax' } },
    },
    'gift-tax-calculator': {
        lastReviewed: '2026-12-25',
        appliesTo: '2026·2027년 증여세 누진세율(10~50%) 기준 · 10년 합산·세대생략 할증 미반영',
        sources: [
            { label: '상속세 및 증여세법 제56조(세율)', url: law('상속세 및 증여세법', '제56조') },
            { label: '상속세 및 증여세법 제53조(증여재산 공제)', url: law('상속세 및 증여세법', '제53조') },
            { label: '국세청 증여세 안내', url: 'https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?mi=2340&cntntsId=7728' },
        ],
        confirmation: {
            text: '실제 납부 세액은 신고서의 금액이 기준입니다. 증여세 신고와 납부는 국세청 홈택스에서 하며, 신고 전에 세무 전문가를 통해 확인하세요.',
            links: [{ label: '증여세 신고·납부 · 홈택스', site: 'hometax' }],
        },
    },
    'inheritance-tax-calculator': {
        lastReviewed: '2026-12-25',
        appliesTo: '2026·2027년 상속세 누진세율 · 일괄공제·배우자공제·채무공제만 반영',
        sources: [
            { label: '상속세 및 증여세법 제25조(상속세의 과세표준 및 과세최저한)', url: law('상속세 및 증여세법', '제25조') },
            { label: '상속세 및 증여세법 제26조(세율)', url: law('상속세 및 증여세법', '제26조') },
            { label: '상속세 및 증여세법 제19조(배우자 상속공제)', url: law('상속세 및 증여세법', '제19조') },
            { label: '상속세 및 증여세법 제21조(일괄공제)', url: law('상속세 및 증여세법', '제21조') },
            { label: '민법 제1009조(법정상속분)', url: law('민법', '제1009조') },
        ],
        confirmation: {
            text: '실제 납부 세액은 신고서의 금액이 기준입니다. 상속세 신고와 납부는 국세청 홈택스에서 하며, 신고 전에 세무 전문가를 통해 확인하세요.',
            links: [{ label: '상속세 신고·납부 · 홈택스', site: 'hometax' }],
        },
    },
    'year-end-tax-calculator': {
        lastReviewed: YEAR_END_2026.reviewedAt,
        appliesTo: '2026년 귀속 · 근로소득만 있는 국내 거주자 · 2026-10-14 확인 법령·부칙 기준',
        sources: [...YEAR_END_2026.sources],
        confirmation: {
            text: '연말정산 세액은 회사가 정산해 급여에서 환급하거나 추가로 뗍니다. 실제 결과는 회사의 최종 정산 자료(근로소득 원천징수영수증)에서 확인하고, 공제 자료는 홈택스에서 확인하세요.',
            links: [{ label: '연말정산 자료 확인 · 홈택스', site: 'hometax' }],
        },
    },
    'withholding-calculator': {
        lastReviewed: '2026-12-24',
        appliesTo: '근로소득 간이세액표(2026-03-01 시행) · 2027년용 새 표는 2026-12-24까지 공포되지 않음',
        sources: [
            { label: '소득세법 제50조(기본공제) — 2027.1.1. 시행 개정 포함', url: 'https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=292829' },
            { label: '소득세법 제134조(근로소득 원천징수)', url: law('소득세법', '제134조') },
            { label: '소득세법 제59조(근로소득세액공제)', url: law('소득세법', '제59조') },
            { label: '소득세법 시행령 제189조(근로소득 간이세액표)', url: law('소득세법 시행령', '제189조') },
            { label: '소득세법 시행령 별표 2 공식 PDF(2026.2.27. 개정)', url: 'https://www.law.go.kr/LSW/flDownload.do?flSeq=164357181&bylClsCd=110201' },
            { label: '홈택스 근로소득 간이세액표 조회', url: 'https://www.hometax.go.kr/websquare/websquare.wq?tm2lIdx=0113000000&tmIdx=0&w2xPath=%2Fui%2Fpp%2Findex_pp.xml' },
        ],
        confirmation: {
            text: '근로자의 소득세는 회사가 급여에서 원천징수해 대신 납부하므로 근로자가 따로 내지 않습니다. 실제 공제액은 급여명세서와 회사의 정산 결과에서 확인하세요.',
            links: [{ label: '근로소득 자료 확인 · 홈택스', site: 'hometax' }],
        },
    },
    'tax-free-income-calculator': {
        lastReviewed: '2026-12-24',
        appliesTo: '2026년·2027년 지급분 · 위탁아동 보육수당과 임신 중 출산지원금은 2027-01-01 이후 지급분부터 · 생산직 대상 확대는 2026년 과세기간 지급 급여부터',
        sources: [
            { label: '소득세법 제12조(비과세소득)', url: law('소득세법', '제12조') },
            { label: '소득세법 제22151호(2026.12.22) 개정 본문·부칙 제2조', url: 'https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=292829' },
            { label: '소득세법 시행령 제17조의2(기업 출산지원금의 범위)', url: law('소득세법 시행령', '제17조의2') },
            { label: '소득세법 시행령 제106조(위탁아동의 범위)', url: law('소득세법 시행령', '제106조') },
            { label: '소득세법 시행령 제17조(생산직 초과근로수당)', url: 'https://www.law.go.kr/LSW/lsLawLinkInfo.do?lsJoLnkSeq=1000318571&chrClsCd=010202' },
            { label: '제36129호(2026.2.27) 개정문·부칙 제3조', url: 'https://www.law.go.kr/LSW/lsRvsDocListP.do?lsId=003956&lsRvsGubun=all&chrClsCd=010202' },
            { label: '소득세법 제12조제3호러목(식사대)', url: law('소득세법', '제12조') },
            { label: '소득세법 시행령 제12조(실비변상적 급여)', url: law('소득세법 시행령', '제12조') },
        ],
        confirmation: {
            text: '비과세 적용 여부는 회사가 급여를 지급할 때 판단합니다. 실제 적용 금액은 급여명세서와 회사 급여 담당자에게 확인하세요.',
            links: [{ label: '근로소득 자료 확인 · 홈택스', site: 'hometax' }],
        },
    },
    'car-tax-calculator': {
        lastReviewed: '2026-12-12',
        lastModified: '2026-12-12',
        appliesTo: '2026·2027년 지방세법 표준세율 기준 · 차령 경감·지방교육세·연납 공제(1·3·6·9월) 반영 · 조례 탄력세율과 지방세특례제한법 감면 미반영',
        sources: [
            { label: '지방세법 제127조(과세표준과 세율)', url: law('지방세법', '제127조') },
            { label: '지방세법 제128조(납기와 징수방법)', url: law('지방세법', '제128조') },
            { label: '지방세법 제130조(수시부과 시의 세액계산)', url: law('지방세법', '제130조') },
            { label: '지방세법 시행령 제122조(영업용과 비영업용의 구분 및 차령 계산)', url: law('지방세법 시행령', '제122조') },
            { label: '지방세법 시행령 제125조(연납 공제)', url: law('지방세법 시행령', '제125조') },
            { label: '지방세법 시행령 제126조(일할계산방법)', url: law('지방세법 시행령', '제126조') },
            { label: '위택스 자동차세 조회·연납 신청·납부', url: 'https://www.wetax.go.kr' },
        ],
        confirmation: {
            text: '실제 납부 세액은 고지서의 금액이 기준입니다. 자동차세는 지방세이므로 위택스 또는 관할 지방자치단체에서 확인·납부합니다. 서울시가 부과한 지방세는 서울시 이택스에서 확인·납부합니다.',
            links: [{ label: '자동차세 고지 세액 확인·납부 · 위택스', site: 'wetax' }, { label: '서울시 이택스', site: 'seoulEtax' }],
        },
        noticePayment: { link: { label: `${NOTICE_LABEL} · 위택스`, site: 'wetax' }, seoul: SEOUL_ETAX_LINK },
    },
    'vat-type-compare': {
        lastReviewed: '2026-12-25',
        appliesTo: '2026·2027년 간이과세 기준 · 납부의무 면제 4,800만원',
        sources: [
            { label: '부가가치세법 제61조(간이과세의 적용범위)', url: law('부가가치세법', '제61조') },
            { label: '부가가치세법 제63조(간이과세자의 납부세액)', url: law('부가가치세법', '제63조') },
            { label: '부가가치세법 제69조(간이과세자에 대한 납부의무의 면제)', url: law('부가가치세법', '제69조') },
        ],
        confirmation: {
            text: '비교 결과는 과세유형 선택을 돕는 추정치입니다. 실제 신고·납부 세액은 부가가치세 신고서의 금액이 기준이며 국세청 홈택스에서 확인하세요.',
            links: [{ label: '부가가치세 신고·납부 · 홈택스', site: 'hometax' }],
        },
    },
};

/**
 * 가이드·정적 페이지의 최근 수정일 (git 이력 기준, YYYY-MM-DD).
 * 실제로 내용을 고친 날짜만 적는다. 빌드할 때마다 오늘 날짜로 밀지 않는다.
 */
export const GUIDE_LAST_MODIFIED = {
    'freelancer-tax': '2026-12-24',
    'vat-filing': '2026-12-25',
    'income-tax-may': '2026-12-25',
    'simplified-vs-general-vat': '2026-12-25',
    'freelancer-refund': '2026-12-24',
    'business-registration': '2026-12-25',
    'one-house-exemption': '2026-12-24',
    'withholding-year-end': '2026-10-14',
    'gift-split': '2026-12-25',
    'family-loan': '2026-12-25',
    'inheritance-vs-gift': '2026-12-25',
    'inheritance-renounce': '2026-12-25',
    'capital-gains-expenses': '2026-06-13',
    'long-term-holding-deduction': '2026-12-24',
    'non-taxable-allowance': '2026-12-24',
    'tax-free-income': '2026-12-24',
    'property-tax': '2026-12-25',
    'car-tax': '2026-09-01',
    'comprehensive-real-estate-tax': '2026-12-24',
} as const;

export type GuideSlug = keyof typeof GUIDE_LAST_MODIFIED;

export const STATIC_PAGE_LAST_MODIFIED = {
    '/': '2026-12-25',
    '/guide': '2026-09-01',
    '/tax-calendar': '2026-12-25',
    '/about': '2026-12-25',
    '/privacy': '2026-10-03',
    '/terms': '2026-12-23',
    '/contact': '2026-04-24',
} as const;
