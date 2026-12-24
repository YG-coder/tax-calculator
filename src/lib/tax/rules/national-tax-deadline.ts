/**
 * 국세 신고기한의 휴일 연장 — 「국세기본법」 제5조 제1항
 *
 * 기한이 토요일·일요일, 「공휴일에 관한 법률」에 따른 공휴일·대체공휴일, 노동절이면 그 다음 날이 기한이다.
 * 다음 날도 휴일이면 휴일이 끝날 때까지 이어서 넘어간다.
 *
 * 휴일 자료는 외부 호출 없이 이 파일에 둔다. (2026-12-24 확인)
 * - 「관공서의 공휴일에 관한 규정」 제2조·제3조로 계산하고 우주항공청 2027년 월력요항 발표와 맞췄다.
 * - 정부가 따로 지정한 날: 2023-10-02, 2024-10-01, 2025-01-27. 임기만료 선거일과 대통령 선거일도 넣었다.
 * - 새 임시공휴일이 지정되거나 다음 해 월력요항이 발표되면 표를 고친다.
 */

const DAY_MS = 86_400_000;

/** 월요일~금요일인 휴일만 적는다. 토요일·일요일은 요일로 판정한다. */
const WEEKDAY_HOLIDAYS: Record<number, string> = {
  2023: "01-23 01-24 03-01 05-01 05-05 05-29 06-06 08-15 09-28 09-29 10-02 10-03 10-09 12-25",
  2024: "01-01 02-09 02-12 03-01 04-10 05-01 05-06 05-15 06-06 08-15 09-16 09-17 09-18 10-01 10-03 10-09 12-25",
  2025: "01-01 01-27 01-28 01-29 01-30 03-03 05-01 05-05 05-06 06-03 06-06 08-15 10-03 10-06 10-07 10-08 10-09 12-25",
  2026: "01-01 02-16 02-17 02-18 03-02 05-01 05-05 05-25 06-03 07-17 08-17 09-24 09-25 10-05 10-09 12-25",
  2027: "01-01 02-08 02-09 03-01 05-03 05-05 05-13 07-19 08-16 09-14 09-15 09-16 10-04 10-11 12-27",
};

export interface TaxDeadline {
  /** 휴일을 따지기 전의 기한 YYYY-MM-DD */
  base: string;
  /** 휴일 연장을 반영한 기한 YYYY-MM-DD. confirmed 가 false 이면 토요일·일요일만 반영했다. */
  date: string;
  /** 그 해의 공휴일까지 확인한 날짜인지 */
  confirmed: boolean;
}

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** 기한(UTC 자정 기준 밀리초)이 휴일이면 다음 평일로 넘긴다. 시간대의 영향을 받지 않는다. */
export function extendTaxDeadline(baseMs: number): TaxDeadline {
  let ms = baseMs;
  for (;;) {
    const date = iso(ms);
    const weekday = new Date(ms).getUTCDay();
    const holidays = WEEKDAY_HOLIDAYS[Number(date.slice(0, 4))];
    if (weekday !== 0 && weekday !== 6 && !holidays?.split(" ").includes(date.slice(5))) {
      return { base: iso(baseMs), date, confirmed: holidays !== undefined };
    }
    ms += DAY_MS;
  }
}
