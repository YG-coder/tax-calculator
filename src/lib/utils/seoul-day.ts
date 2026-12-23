// src/lib/utils/seoul-day.ts
// 한국시간 날짜가 바뀌는 순간을 화면에 알린다. 날짜 계산 자체는 todayInSeoul() 이 한다.

const DAY_MS = 86_400_000;
const SEOUL_OFFSET_MS = 9 * 3_600_000;

/**
 * 한 번에 기다리는 최대 시간. 컴퓨터가 잠들면 예약한 타이머도 멈춰 자정 예약이 잠든 시간만큼 밀리고,
 * 깨어날 때 아무 이벤트도 보내지 않는 브라우저가 있어서 길게 예약하지 않고 나눠 기다린다.
 */
const MAX_WAIT_MS = 5_000;

/** 다음 한국시간 자정까지 남은 밀리초 (1 ~ 86,400,000). 한국은 서머타임이 없어 UTC+9 로 고정된다. */
export function msUntilSeoulMidnight(now: number = Date.now()): number {
    return DAY_MS - ((now + SEOUL_OFFSET_MS) % DAY_MS);
}

/**
 * useSyncExternalStore 용 구독. 자정에 맞춰 타이머 하나만 예약하고, 울릴 때마다 현재 시각으로 다시 예약한다.
 * 탭 복귀·창 활성화·페이지 복원·재개 때는 기다리지 않고 바로 확인한다.
 * onChange 는 "다시 확인하라"는 신호다. 날짜가 그대로면 React 가 다시 그리지 않는다.
 */
export function subscribeSeoulDay(onChange: () => void): () => void {
    let timer: number | undefined;
    const check = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(check, Math.min(msUntilSeoulMidnight(), MAX_WAIT_MS));
        onChange();
    };

    timer = window.setTimeout(check, Math.min(msUntilSeoulMidnight(), MAX_WAIT_MS));
    document.addEventListener('visibilitychange', check);
    document.addEventListener('resume', check);
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);

    return () => {
        window.clearTimeout(timer);
        document.removeEventListener('visibilitychange', check);
        document.removeEventListener('resume', check);
        window.removeEventListener('focus', check);
        window.removeEventListener('pageshow', check);
    };
}
