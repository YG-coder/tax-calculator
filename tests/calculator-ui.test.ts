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
test('양도세 2026년 다주택 양도분은 신고 시점과 완화 대상 여부에 따라 결과를 나누고 이전 결과를 남기지 않는다',()=>{
 const {default:C}=load('src/app/capital-gains-tax-calculator/CapitalGainsTaxClient.tsx');const view=uiHarness(C);
 const text=()=>{const h=view.html();return h.slice(0,h.indexOf('양도소득세 계산 구조')).replace(/<option[\s\S]*?<\/option>/g,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');};
 const nodes=()=>view.nodes() as {props:{id?:string;onChange:(v:unknown)=>void}}[];
 const field=(id: string)=>nodes().find(n=>n.props.id===id);
 for(const [key,value] of Object.entries({transferPrice:'1000000000',acquisitionPrice:'600000000',expenses:'0',basicDeductionUsed:'0',acquisitionDate:'2020-03-02',transferDate:'2026-11-16',housesOwned:'2'}))view.change(key,value);
 assert.equal(field('filingTiming'),undefined);
 field('adjustedAtTransfer')!.props.onChange(true);
 // 답하기 전: 하나로 정하지 않고 두 세액을 모두 보여 준다
 let t=text();assert.match(t,/조건에 따라 세액이 달라집니다/);assert.match(t,/152,935,000원/);assert.match(t,/233,816,000원/);assert.doesNotMatch(t,/예상 총 부담세액/);
 inspectCopy(view.html(),'양도세 조건별');
 field('filingTiming')!.props.onChange('in2026');t=text();
 assert.match(t,/예상 총 부담세액 \(지방소득세 포함\) 233,816,000 ?원/);assert.doesNotMatch(t,/152,935,000/);assert.equal(field('reliefTarget'),undefined);
 field('filingTiming')!.props.onChange('from2027');field('reliefTarget')!.props.onChange('yes');t=text();
 assert.match(t,/조건부 예상 양도소득세 \(국세만, 지방소득세 별도\) 152,935,000 ?원/);assert.match(t,/총 부담세액 미확정/);assert.doesNotMatch(t,/세후 남는 차익/);assert.doesNotMatch(t,/15,293,500/);
 inspectCopy(view.html(),'양도세 조건부');
 // 2027년 양도로 바꾸면 신고 시점을 묻지 않고, 2028년은 계산하지 않는다
 view.change('transferDate','2027-02-15');assert.equal(field('filingTiming'),undefined);assert.match(text(),/152,935,000 ?원/);
 view.change('transferDate','2028-01-01');t=text();assert.match(t,/계산할 수 없습니다/);assert.doesNotMatch(t,/152,935,000/);assert.equal(field('reliefTarget'),undefined);
 // 숨은 답은 다른 조건의 결과를 바꾸지 않는다
 view.change('transferDate','2027-02-15');view.change('housesOwned','1');t=text();
 assert.match(t,/예상 총 부담세액 \(지방소득세 포함\)/);assert.doesNotMatch(t,/조건부/);assert.doesNotMatch(t,/152,935,000/);
});
test('양도세 장기거주 1주택은 2027년 양도분에만 추가 질문을 보여 주고 답에 따라 공제를 적용한다',()=>{
 const {default:C}=load('src/app/capital-gains-tax-calculator/CapitalGainsTaxClient.tsx');const view=uiHarness(C);
 const text=()=>{const h=view.html();return h.slice(0,h.indexOf('양도소득세 계산 구조')).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');};
 const field=(id: string)=>(view.nodes() as {props:{id?:string;onChange:(v:unknown)=>void}}[]).find(n=>n.props.id===id);
 for(const [key,value] of Object.entries({transferPrice:'2000000000',acquisitionPrice:'700000000',expenses:'0',basicDeductionUsed:'0',acquisitionDate:'2010-03-02',transferDate:'2026-12-31'}))view.change(key,value);
 field('oneHouse')!.props.onChange(true);view.change('residenceMonths','120');
 assert.equal(field('ownership'),undefined);assert.match(text(),/22,093,500 ?원/);
 view.change('transferDate','2027-01-01');assert.ok(field('ownership'));assert.match(text(),/조건에 따라 세액이 달라집니다/);
 field('relatedPartySale')!.props.onChange('no');field('ownership')!.props.onChange('sole');
 assert.match(text(),/조건부 예상 총 부담세액 \(지방소득세 포함\) 14,520,000 ?원/);
 field('relatedPartySale')!.props.onChange('yes');assert.match(text(),/예상 총 부담세액 \(지방소득세 포함\) 22,093,500 ?원/);assert.doesNotMatch(text(),/조건부/);
 view.change('residenceMonths','119');assert.equal(field('ownership'),undefined);
});
test('양도세 거주기간이 보유기간보다 길면 오류와 최대 개월 수를 보이고 결과를 지우며, 고치면 다시 계산한다',()=>{
 const {default:C}=load('src/app/capital-gains-tax-calculator/CapitalGainsTaxClient.tsx');const view=uiHarness(C);
 const text=()=>{const h=view.html();return h.slice(0,h.indexOf('양도소득세 계산 구조')).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');};
 const field=(id: string)=>(view.nodes() as {props:{id?:string;onChange:(v:unknown)=>void}}[]).find(n=>n.props.id===id);
 for(const [key,value] of Object.entries({transferPrice:'2000000000',acquisitionPrice:'1000000000',expenses:'0',basicDeductionUsed:'0',acquisitionDate:'2023-01-01',transferDate:'2027-02-15'}))view.change(key,value);
 field('oneHouse')!.props.onChange(true);
 const good=()=>{assert.match(text(),/90,717,000 ?원/);assert.equal(field('residenceMonths-error'),undefined);assert.ok(view.props('ResultActions'));};
 const bad=(pattern: RegExp)=>{assert.match(text(),pattern);assert.doesNotMatch(text(),/90,717,000|50,589,000|예상 총 부담세액/);assert.equal(view.props('ResultActions'),undefined);};
 for(const months of ['48','49']){view.change('residenceMonths',months);good();}
 for(const months of ['50','120','1200','99999999999999999999']){view.change('residenceMonths',months);bad(months.length>6?/0 이상의 정수/:/최대 49개월/);}
 view.change('residenceMonths','48');good();
 for(const months of ['-1','24.5','NaN','Infinity']){view.change('residenceMonths',months);bad(/개월 수를 숫자로 입력해 주세요/);}
 // 날짜를 바꿔 보유기간이 짧아지면 바로 다시 검사한다
 view.change('residenceMonths','48');good();
 view.change('transferDate','2026-12-30');bad(/최대 47개월/);
 view.change('transferDate','2026-12-31');assert.match(text(),/예상 총 부담세액/);
 view.change('acquisitionDate','2023-01-02');bad(/최대 47개월/);
 view.change('acquisitionDate','2023-01-01');view.change('transferDate','2027-02-15');good();
 // 거주기간을 쓰지 않는 조건에서는 숨은 값이 계산을 막지 않는다
 view.change('residenceMonths','120');bad(/최대 49개월/);
 field('oneHouse')!.props.onChange(false);assert.equal(field('residenceMonths'),undefined);assert.match(text(),/예상 총 부담세액/);
 field('oneHouse')!.props.onChange(true);bad(/최대 49개월/);
 view.change('assetType','land');assert.match(text(),/예상 총 부담세액/);
});
test('양도세 신고 시점 안내는 휴일로 늦춰진 기한과 신고 유형을 구분해 보여 준다',()=>{
 const {default:C}=load('src/app/capital-gains-tax-calculator/CapitalGainsTaxClient.tsx');const view=uiHarness(C);
 const text=()=>{const h=view.html();return h.slice(0,h.indexOf('양도소득세 계산 구조')).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');};
 const field=(id: string)=>(view.nodes() as {props:{id?:string;onChange:(v:unknown)=>void}}[]).find(n=>n.props.id===id);
 for(const [key,value] of Object.entries({transferPrice:'1000000000',acquisitionPrice:'600000000',expenses:'0',basicDeductionUsed:'0',acquisitionDate:'2020-03-02',transferDate:'2026-08-16',housesOwned:'2'}))view.change(key,value);
 field('adjustedAtTransfer')!.props.onChange(true);
 for(const [date,due,base,label] of [['2026-08-16','2026-11-02','2026-10-31','2027년 5월 확정신고'],['2026-10-16','2026-12-31','','2027년 5월 확정신고'],['2026-11-16','2027-02-01','2027-01-31','2027년 예정·확정신고'],['2026-12-16','2027-03-02','2027-02-28','2027년 예정·확정신고']]){
  view.change('transferDate',date);const t=text();
  // 입력 안내와 결과 설명에 같은 날짜가 나온다
  assert.equal(t.split(`예정신고 기한은 ${due}입니다`).length,3,date);
  if(base)assert.equal(t.split(`휴일 때문에 ${base}에서 늦춰진`).length,3,date);else assert.doesNotMatch(t,/휴일 때문에/);
  assert.ok(t.includes(label),date);assert.doesNotMatch(t,/2027년에 하는 신고는 다음 해 5월의 확정신고입니다/);
  assert.match(t,/기한 후 신고, 이미 한 신고를 고치는 수정신고·경정청구는 이와 다릅니다/);
 }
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

// Won 이 금액과 "원"을 묶으려고 두른 태그만 벗긴다. 금액 자체는 그대로 비교한다.
const joinWon=(html:string)=>html.replace(/<span class="whitespace-nowrap">([^<]*)\u00a0원<\/span>/g,'$1 원');
test('증여세 화면은 과세표준 50만원 미만에서 과세표준은 그대로 보이고 세액은 0원으로 안내한다',()=>{
 const {default:C}=load('src/app/gift-tax-calculator/GiftTaxClient.tsx');const view=uiHarness(C);
 view.change('gift-amount','50499999');let html=joinWon(view.html());
 assert.match(html,/증여세 없음/);assert.match(html,/과세표준 499,999원이 50만원 미만이므로 증여세를 부과하지 않습니다/);
 assert.match(html,/증여세 \(과세최저한 적용\)<\/span><span[^>]*>0 원/);assert.doesNotMatch(html,/49,999/);assert.doesNotMatch(html,/48,499/);
 view.change('gift-amount','50500000');html=joinWon(view.html());
 assert.doesNotMatch(html,/증여세 없음/);assert.match(html,/증여세 \(산출세액\)<\/span><span[^>]*>50,000 원/);assert.match(html,/과세표준 500,000원 기준/);
 view.change('gift-amount','50500001');html=joinWon(view.html());
 assert.match(html,/증여세 \(산출세액\)<\/span><span[^>]*>50,000 원/);assert.match(html,/과세표준 500,001원 기준/);
 view.change('gift-amount','50000000');html=joinWon(view.html());
 assert.match(html,/증여금액이 공제한도 이하이므로/);assert.doesNotMatch(html,/50만원 미만/);
});
test('상속세 화면은 과세표준 50만원 미만에서 과세표준은 그대로 보이고 세액은 0원으로 안내한다',()=>{
 const {default:C}=load('src/app/inheritance-tax-calculator/InheritanceTaxClient.tsx');const view=uiHarness(C);
 view.change('estate','505499999');view.change('debts','5000000');let html=joinWon(view.html());
 assert.match(html,/상속세 없음/);assert.match(html,/과세표준 499,999원이 50만원 미만이므로 상속세를 부과하지 않습니다/);
 assert.match(html,/예상 상속세 \(과세최저한 적용\)<\/span><span[^>]*>0 원/);assert.doesNotMatch(html,/49,999/);
 view.change('estate','505500000');html=joinWon(view.html());
 assert.doesNotMatch(html,/상속세 없음/);assert.match(html,/예상 상속세 \(산출세액\)<\/span><span[^>]*>50,000 원/);assert.match(html,/과세표준 500,000원 기준/);
 view.change('estate','505500001');html=joinWon(view.html());
 assert.match(html,/예상 상속세 \(산출세액\)<\/span><span[^>]*>50,000 원/);
 view.change('estate','505000000');html=joinWon(view.html());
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
 assert.match(jan.text(),/297,420원/);assert.doesNotMatch(jan.text(),/확인되지 않았습니다/);
 inspectCopy(jan.view.html(),'자동차세 2027');
});

test('공동명의 특례 전환은 입력 기준을 바꾸고 세대 요건을 잃으면 특례를 해제한다', () => {
 const {default: Client} = load('src/app/comprehensive-real-estate-tax-calculator/ComprehensiveRealEstateTaxClient.tsx');
 const view = uiHarness(Client, {initialDate: '2026-12-24'});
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
 const view = uiHarness(Client, {initialDate: '2026-12-24'});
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
