/**
 * 문장 속 금액이 줄 끝에서 "1,234,5 / 67원"처럼 나뉘지 않게 한다.
 * 10억원 미만은 한 덩어리로 두고, 그보다 긴 금액만 한 줄에 안 들어갈 때 쉼표 뒤에서 줄을 바꾼다.
 * 글자 내용은 바꾸지 않는다.
 */
export default function AmountText({ children }: { children: string }) {
  return children.split(/([−-]?\d[\d,]*원)/).map((part, i) => {
    if (i % 2 === 0) return part
    const groups = part.split(',')
    if (groups.length <= 3) return <span key={i} className="whitespace-nowrap">{part}</span>
    const last = groups.pop()
    return (
      <span key={i} className="inline-block max-w-full">
        {groups.map((g, k) => <span key={k}>{g},<wbr /></span>)}<span className="whitespace-nowrap">{last}</span>
      </span>
    )
  })
}
