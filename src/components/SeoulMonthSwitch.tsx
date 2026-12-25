'use client'

import { useSyncExternalStore, type ReactNode } from 'react'
import { currentMonthInSeoul, isNextMonth } from '@/lib/tax-calendar'
import { subscribeSeoulDay } from '@/lib/utils/seoul-day'

type Props = {
  /** 서버가 HTML을 만든 달 (1~12) */
  month: number
  /** 그 달의 내용 */
  current: ReactNode
  /** 다음 달의 내용. HTML을 만든 뒤 달이 바뀌었을 때만 보여준다 */
  next: ReactNode
}

/**
 * 홈은 한 시간마다 다시 만들어지므로 달이 바뀐 직후에는 지난달 HTML이 내려올 수 있다.
 * 서버가 이번 달과 다음 달 내용을 함께 넘기고, 화면은 한국시간 달에 맞는 쪽을 고른다.
 */
export default function SeoulMonthSwitch({ month, current, next }: Props) {
  const now = useSyncExternalStore(subscribeSeoulDay, () => currentMonthInSeoul(), () => month)
  return <>{isNextMonth(month, now) ? next : current}</>
}
