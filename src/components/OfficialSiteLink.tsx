// src/components/OfficialSiteLink.tsx
import { OFFICIAL_SITES, type OfficialLink } from '@/lib/content-registry';

/**
 * 공식 납부·조회 사이트로 가는 텍스트 링크.
 * 새 탭으로 열어 계산기 입력값을 보존하고, 그 사실을 보조기기에도 알린다.
 * 주소에는 계산기 입력값을 싣지 않는다 — 기관 대표 주소만 쓴다.
 */
export default function OfficialSiteLink({ link }: { link: OfficialLink }) {
    return (
        <a
            href={OFFICIAL_SITES[link.site].url}
            target="_blank"
            rel="noopener noreferrer"
            data-official-site={link.site}
            className="font-semibold text-blue-700 underline"
        >
            {link.label}
            <span className="sr-only"> (새 탭에서 열림)</span>
        </a>
    );
}
