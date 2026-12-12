import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { inspectCopy } from '../scripts/ui-copy-checks.mjs';
import { load, uiHarness } from './render-support.mjs';
test('양도세는 기존 공제액을 명시해야 계산하고 지우면 결과를 숨긴다',()=>{
 const {default:C}=load('src/app/capital-gains-tax-calculator/CapitalGainsTaxClient.tsx');const view=uiHarness(C);
 for(const [key,value] of Object.entries({transferPrice:'500000000',acquisitionPrice:'300000000',expenses:'0',acquisitionDate:'2020-01-01',transferDate:'2026-01-01'}))view.change(key,value);
 assert.equal(view.props('ResultActions'),undefined);
 view.change('basicDeductionUsed','0');assert.ok(view.props('ResultActions'));
 inspectCopy(view.html(),'양도세 결과');
 view.change('basicDeductionUsed','');assert.equal(view.props('ResultActions'),undefined);
});
test('연말정산 선납 지방소득세 빈칸은 추정하지 않고 보류한다',()=>{
 const {default:C}=load('src/app/year-end-tax-calculator/YearEndTaxClient.tsx');const view=uiHarness(C);
 const set=(id: string,value: string)=>view.nodes().find((node: {props: {id?: string}})=>node.props.id===id)!.props.onChange(value);
 for(const [key,value] of Object.entries({'ye-annualPay':'30000000','ye-nonTaxablePay':'0','ye-prepaidIncomeTax':'0'}))set(key,value);
 assert.equal(view.props('Result'),undefined);
 set('ye-prepaidLocalTax','0');assert.ok(view.props('Result'));
 inspectCopy(view.html(),'연말정산 결과');assert.match(view.html(),/입력하지 않은 공제 항목/);
 set('ye-prepaidLocalTax','');assert.equal(view.props('Result'),undefined);
});
test('실제 계산기 렌더 텍스트에 내부 식별자가 없다',()=>{
 for(const dir of readdirSync('src/app')){
  const files=(()=>{try{return readdirSync(`src/app/${dir}`)}catch{return []}})();
  for(const file of files.filter(name=>name.endsWith('Client.tsx'))){const {default:C}=load(`src/app/${dir}/${file}`);inspectCopy(uiHarness(C).html(),file);}
 }
});

test('연말정산 방식은 선택한 버튼만 눌림 상태를 제공한다',()=>{
 const {default:C}=load('src/app/year-end-tax-calculator/YearEndTaxClient.tsx');const view=uiHarness(C);
 const buttons=()=>view.nodes().filter((node: {type: unknown;props: Record<string,unknown>})=>node.type==='button'&&typeof node.props['aria-pressed']==='boolean');
 assert.equal(buttons().filter((node: {props: Record<string,unknown>})=>node.props['aria-pressed']).length,1);
 buttons()[2].props.onClick();
 assert.equal(buttons()[2].props['aria-pressed'],true);
 assert.equal(buttons()[0].props['aria-pressed'],false);
});

test('소개 페이지는 한글 주소를 표시하고 ASCII 링크와 올바른 조사를 렌더한다',()=>{
 const {default:Page}=load('src/app/about/page.tsx');
 const html=uiHarness(Page).html();
 assert.match(html, /href="https:\/\/xn--989a00a093a5qd6pi\.kr\/"/);
 assert.match(html, />연봉계산기\.kr과<\/a>/);
 assert.doesNotMatch(html, /href="https:\/\/연봉계산기/);
 inspectCopy(html,'소개 페이지');
});

test('증여세 화면은 과세표준 50만원 미만에서 과세표준은 그대로 보이고 세액은 0원으로 안내한다',()=>{
 const {default:C}=load('src/app/gift-tax-calculator/GiftTaxClient.tsx');const view=uiHarness(C);
 view.change('gift-amount','50499999');let html=view.html();
 assert.match(html,/증여세 없음/);assert.match(html,/과세표준 499,999원이 50만원 미만이므로 증여세를 부과하지 않습니다/);
 assert.match(html,/증여세 \(과세최저한 적용\)<\/span><span[^>]*>0 원/);assert.doesNotMatch(html,/49,999/);assert.doesNotMatch(html,/48,499/);
 view.change('gift-amount','50500000');html=view.html();
 assert.doesNotMatch(html,/증여세 없음/);assert.match(html,/증여세 \(산출세액\)<\/span><span[^>]*>50,000 원/);assert.match(html,/과세표준 500,000원 기준/);
 view.change('gift-amount','50500001');html=view.html();
 assert.match(html,/증여세 \(산출세액\)<\/span><span[^>]*>50,000 원/);assert.match(html,/과세표준 500,001원 기준/);
 view.change('gift-amount','50000000');html=view.html();
 assert.match(html,/증여금액이 공제한도 이하이므로/);assert.doesNotMatch(html,/50만원 미만/);
});
test('상속세 화면은 과세표준 50만원 미만에서 과세표준은 그대로 보이고 세액은 0원으로 안내한다',()=>{
 const {default:C}=load('src/app/inheritance-tax-calculator/InheritanceTaxClient.tsx');const view=uiHarness(C);
 view.change('estate','505499999');view.change('debts','5000000');let html=view.html();
 assert.match(html,/상속세 없음/);assert.match(html,/과세표준 499,999원이 50만원 미만이므로 상속세를 부과하지 않습니다/);
 assert.match(html,/예상 상속세 \(과세최저한 적용\)<\/span><span[^>]*>0 원/);assert.doesNotMatch(html,/49,999/);
 view.change('estate','505500000');html=view.html();
 assert.doesNotMatch(html,/상속세 없음/);assert.match(html,/예상 상속세 \(산출세액\)<\/span><span[^>]*>50,000 원/);assert.match(html,/과세표준 500,000원 기준/);
 view.change('estate','505500001');html=view.html();
 assert.match(html,/예상 상속세 \(산출세액\)<\/span><span[^>]*>50,000 원/);
 view.change('estate','505000000');html=view.html();
 assert.match(html,/상속재산이 공제한도 이하이므로/);assert.doesNotMatch(html,/50만원 미만/);
});
test('간이·일반과세 비교는 기준액과 같은 연매출부터 ‘기준 이상’으로 안내한다',()=>{
 const {default:C}=load('src/app/vat-type-compare/VatTypeCompareClient.tsx');const view=uiHarness(C);
 view.change('purchase','10000000');
 view.change('revenue','103999999');let html=view.html();
 assert.doesNotMatch(html,/간이과세 기준\(<strong>1억 400만원<\/strong>\)/);assert.doesNotMatch(html,/이상이어서, 일반과세자에/);
 for(const revenue of ['104000000','104000001']){
  view.change('revenue',revenue);html=view.html();
  assert.match(html,/간이과세 기준\(<strong>1억 400만원<\/strong>\) 이상입니다/,revenue);
  assert.match(html,/간이과세 기준\(1억 400만원\) 이상이어서, 일반과세자에 해당할 가능성이 높습니다/,revenue);
  assert.doesNotMatch(html,/넘습니다|을 넘어,/,revenue);
 }
});

test('자동차세: 기본 과세연도와 연도 전환이 차령·결과에 일관되게 반영된다',()=>{
 const {default:C}=load('src/app/car-tax-calculator/CarTaxClient.tsx');
 type N={type:unknown;props:Record<string,unknown>};
 const open=(initialYear:number)=>{
  const view=uiHarness(C,{initialYear});
  const yearButtons=()=>{const group=view.nodes().find((n:N)=>n.props['aria-label']==='과세연도') as N;return (group.props.children as N[]);};
  const pressed=()=>yearButtons().filter(b=>b.props['aria-pressed']===true).map(b=>(b.props.children as unknown[])[0]);
  const pick=(year:number)=>(yearButtons().find(b=>(b.props.children as unknown[])[0]===year) as N & {props:{onClick:()=>void}}).props.onClick();
  const submit=()=>(view.nodes().find((n:N)=>n.type==='form') as N & {props:{onSubmit:(e:{preventDefault:()=>void})=>void}}).props.onSubmit({preventDefault(){}});
  const text=()=>view.html().replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
  return {view,pressed,pick,submit,text};
 };
 // 12월 31일(한국시간)의 서버가 넘긴 화면: 2026년이 기본이다.
 const dec=open(2026);
 assert.deepEqual(dec.pressed(),[2026]);
 dec.view.change('registered-at','2018-03-02');dec.submit();
 assert.match(dec.text(),/2026년 연간 예상 납부액/);assert.match(dec.text(),/337,660원/);
 // 1월 1일의 화면: 2027년이 기본이고 차령이 한 살 늘어 세액이 달라진다.
 const jan=open(2027);
 assert.deepEqual(jan.pressed(),[2027]);
 jan.view.change('registered-at','2018-03-02');jan.submit();
 assert.match(jan.text(),/2027년 연간 예상 납부액/);assert.match(jan.text(),/311,680원/);assert.doesNotMatch(jan.text(),/337,660원/);
 // 2027년 화면에서 2026년을 다시 고르면 기존 결과가 그대로 재현된다.
 jan.pick(2026);assert.deepEqual(jan.pressed(),[2026]);
 assert.match(jan.text(),/2026년 연간 예상 납부액/);assert.match(jan.text(),/337,660원/);assert.doesNotMatch(jan.text(),/311,680원/);
 // 다시 2027년 + 1월 연납: 확정 상태로 계산하고 가정 계산 안내가 없다.
 jan.pick(2027);jan.view.change('prepay','jan');
 assert.match(jan.text(),/297,430원/);assert.doesNotMatch(jan.text(),/확인되지 않았습니다/);
 inspectCopy(jan.view.html(),'자동차세 2027');
});

test('공동명의 특례 전환은 입력 기준을 바꾸고 세대 요건을 잃으면 특례를 해제한다', () => {
 const {default: Client} = load('src/app/comprehensive-real-estate-tax-calculator/ComprehensiveRealEstateTaxClient.tsx');
 const view = uiHarness(Client);
 const field = (id: string) => view.nodes().find((node: {props: {id?: string}}) => node.props.id === id)!.props;
 const enterTaxes = () => {
  view.change('propertyTaxPaid', '2862000');
  view.change('prevYearTotalTax', '3000000');
 };
 const assertEmpty = () => {
  assert.equal(field('propertyTaxPaid').value, '');
  assert.equal(field('prevYearTotalTax').value, '');
 };
 view.change('ownershipType', 'spouseJoint');
 view.change('publishedPrice', '3000000000');
 view.change('ownershipPercent', '60');
 enterTaxes();
 field('applyJointSpecial').onChange(true);
 assertEmpty();
 assert.match(view.html(), /7,747,200원/);
 enterTaxes();
 field('applyJointSpecial').onChange(false);
 assertEmpty();
 enterTaxes();
 view.change('ownershipPercent', '50');
 assertEmpty();
 field('applyJointSpecial').onChange(true);
 enterTaxes();
 field('householdSingleHome').onChange(false);
 assertEmpty();
 assert.equal(field('applyJointSpecial').checked, false);
 assert.equal(field('applyJointSpecial').disabled, true);
 field('applyJointSpecial').onChange(true);
 assert.equal(field('applyJointSpecial').checked, false);
 field('householdSingleHome').onChange(true);
 field('applyJointSpecial').onChange(true);
 enterTaxes();
 view.change('houseCount', '2');
 assertEmpty();
 assert.equal(field('applyJointSpecial').disabled, true);
 assert.equal(field('applyJointSpecial').checked, false);
});

test('종부세 전자고지 공제를 켰다 끄면 화면과 결과 복사의 합계가 함께 바뀐다', () => {
 const {default: Client} = load('src/app/comprehensive-real-estate-tax-calculator/ComprehensiveRealEstateTaxClient.tsx');
 const view = uiHarness(Client);
 view.change('publishedPrice', '1204000000');
 view.change('propertyTaxPaid', '0');
 const toggle = () => view.nodes().find((n: {props: {id?: string}}) => n.props.id === 'electronicNotice')!.props;
 assert.equal(toggle().checked, false);
 for (const [checked, total] of [[true, '13,400원'], [false, '14,400원']] as const) {
  toggle().onChange(checked);
  assert.ok(view.html().includes(total));
  assert.equal(view.props('ResultActions')?.lines.at(-1).value, total);
 }
});
