// src/components/Won.tsx

/**
 * 금액 표시. 숫자와 "원"이 떨어지지 않게 묶는다.
 * breakable 이면 한 줄에 안 들어갈 때 쉼표 뒤에서만 줄이 바뀐다. 화면 낭독기에는 끊기지 않은 금액을 준다.
 */
export default function Won({ n, sign = '', unit = '원', unitClass, breakable = n >= 10_000_000_000 }: {
  n: number
  sign?: string
  unit?: string
  unitClass?: string
  breakable?: boolean
}) {
  const amount = `${sign}${Math.round(n).toLocaleString('ko-KR')}`
  if (!breakable) return <span className="whitespace-nowrap">{unit ? `${amount}\u00a0${unit}` : amount}</span>

  const groups = amount.split(',')
  const last = groups.pop()
  return (
    <>
      <span className="sr-only select-none">{amount}{unit}</span>
      <span aria-hidden="true">
        {groups.map((g, i) => <span key={i}>{g},<wbr /></span>)}
        <span className="whitespace-nowrap">{last}{unit && <span className={unitClass}>{unitClass ? '' : '\u00a0'}{unit}</span>}</span>
      </span>
    </>
  )
}
