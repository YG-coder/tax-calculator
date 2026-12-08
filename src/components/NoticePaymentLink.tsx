// src/components/NoticePaymentLink.tsx
import type { CalculatorSlug } from '@/lib/calculators';
import { CALCULATOR_META } from '@/lib/content-registry';
import OfficialSiteLink from './OfficialSiteLink';

/**
 * 고지서를 받은 사람이 금액을 입력하지 않고 공식 납부처로 가는 한 줄.
 * 제목·소개 아래, 첫 입력칸 위에 둔다. 상자나 버튼으로 키우지 않는다.
 */
export default function NoticePaymentLink({ calculator }: { calculator: CalculatorSlug }) {
    const notice = CALCULATOR_META[calculator].noticePayment;
    if (!notice) return null;

    return (
        <p data-notice-payment className="mt-3 break-keep text-sm leading-relaxed text-slate-600">
            고지서를 받았다면 <OfficialSiteLink link={notice.link} />
            {notice.seoul && (
                <>
                    {' '}
                    <span className="text-slate-500">
                        (서울시가 부과한 지방세는 <OfficialSiteLink link={notice.seoul} />)
                    </span>
                </>
            )}
        </p>
    );
}
