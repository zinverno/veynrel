export const clean = (s: string) => s.normalize("NFC").trim().replace(/\s+/gu, " ");
export const lower = (s: string) => clean(s).toLowerCase().replace(/ё/gu, "е");
// Closed vocabulary of relations. Unrecognized entities are kept, including identifiers and versions.
const families = [
  "maximum max максимальный максимальная максимальное максимум предельный",
  "minimum min минимальный минимальная минимальное минимум",
  "default стандартный стандартная умолчанию", "limit лимит ограничение предел",
  "timeout таймаут", "duration длительность продолжительность срок", "size размер", "port порт порту",
  "name название имя", "code код", "version версия версии", "number количество число",
  "color colour цвет", "status состояние статус", "value значение", "speed скорость",
  "permission permitted allowed разрешено разрешается можно допустимо", "required mandatory обязательно нужно необходимо",
  "enabled включен включена включено", "disabled выключен выключена выключено",
  "after после", "before до", "without без", "with при", "if если", "not не",
  "increase increases grows растет увеличивается", "decrease decreases falls падает уменьшается",
  "yes да true истина", "no нет false ложь",
  "second seconds sec секунда секунды секунд сек", "ms milliseconds millisecond мс миллисекунд",
  "minute minutes минута минут минуты мин", "hour hours час часа часов",
  "closest nearest ближайшая ближайший", "capital столица столицей", "sign знак", "height высота", "width ширина", "frequency частота", "length длина",
  "retry retries попыток попытки", "active активен активна активно", "start starts begins начало начинается",
  "storage хранение хранения", "weight масса вес", "distance расстояние", "percentage процент",
  "day days день дней дня", "file файл файла", "project проект проекта", "server сервер сервера", "cycle цикл цикла", "year years год года лет",
];
const concepts = new Map(families.flatMap(group => group.split(" ").map(w => [w, group.split(" ")[0]] as const)));
// Resolve inflected case endings against the same concept families only. Ambiguous forms stay literal.
const stem = (word:string)=>word.length>=4 ? word.replace(/[аеёиоуыэюя]$/u,"") : word;
const roots=new Map<string,string | null>();
for(const [form,key] of concepts) {
  const root=stem(form);
  if(root.length>=3 && /^[а-я]+$/u.test(root))
    roots.set(root,roots.has(root) && roots.get(root)!==key ? null : key);
}
const concept=(w:string)=>concepts.get(w) ?? roots.get(stem(w)) ?? w;
const fillers = new Set("what which is are the an does do for of please specify tell какой какая какие каков какова каково какое чему равен равна равно укажите назовите ли для".split(" "));
const tokens = (s: string): string[] => lower(s).match(/[\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*|[^\s]/gu) ?? [];
export function goal(prompt: string) {
  const text=prompt.replace(/[?？.]$/u,"").replace(/^name the /iu,"")
    .replace(/^which (?:city|place|town|location) is (.+)['’]s (capital|origin|destination|headquarters)$/iu,"$2 $1")
    .replace(/^(under|at|before|after|при|после|до) ([^,]+), (.+)$/iu,"$3 $1 $2")
    .replace(/^(what|which) (.+?) is (closest|nearest|largest|smallest) /iu,"$1 $3 $2 ")
    .replace(/ (?:equal to|равняется) /giu," ").replace(/^(?:how long does|как долго) /iu,"duration ")
    .replace(/^сколько времени /iu,"duration ").replace(/^за какое время /iu,"duration ")
    .replace(/^по какому порту /iu,"порт ").replace(/по умолчанию/giu,"default")
    .replace(/^is it (allowed|permitted) to /iu,"$1 ").replace(/^можно ли /iu,"можно ")
    .replace(/\bdefault (value|setting) of /giu,"default ");
  const question=text.replace(/^how (many|much) /iu,"number ")
    .replace(/^сколько /iu,"число ").replace(/by default/giu,"default");
  const parts=tokens(question).filter(w => !fillers.has(w)).map(concept);
  // Only move the named attribute across one subject. Keep conditions and argument order intact.
  const attribute=/^(?:port|timeout|duration|size|limit|version|color|speed|length|weight|frequency|status|code|height|width|sign)$/u;
  if ((parts.length===2 || (parts.length>2 && /^(?:under|at|before|after|при|if|если)$/u.test(parts[2]))) &&
      !attribute.test(parts[0]) && attribute.test(parts[1])) [parts[0],parts[1]]=[parts[1],parts[0]];
  return parts;
}
const opposite = ["yes no","enabled disabled","increase decrease","on off","left right","влево вправо",
  "выше ниже","open closed","larger smaller","north south","east west","permitted forbidden","permission forbidden",
  "permission запрещено","required optional","positive negative","permission нельзя","active inactive",
  "rises drops","rise fall","higher lower","faster slower","раньше позже","больше меньше","разрешен запрещен",
  "разрешена запрещена","север юг","восток запад","before after"];
const negative = new Set(["not","never","никогда"]);
const alternatives = /^(?:or|или|либо|either|например|example|among|any|one|possible|examples|e\.g|such|возможный|один|одна|любой|возможны|[;/])$/u;

// These are grammatical roles, not a glossary of equivalent subjects.
const weak = new Set("a in on at as by from than to this that it its did has have will can should be been how when where who which much many s на от в во за с к по у из каким чем каком как когда где кто".split(" "));
const polar=opposite.map(pair=>pair.split(" ").map(concept));
const contrasts = polar.concat(["above below","start stop","start end","over under","most least","minimum maximum","with without"].map(pair=>pair.split(" ")));
const attributes = new Set("port timeout duration version color speed code status size sign height width frequency length capital".split(" "));
const modifiers = new Set(["not","never","никогда","without","before","after","maximum","minimum","largest","smallest","if","unless","under","→","←",">","<","≥","≤","≠","!"]);
const binds=new Set("in at under with without if when while during unless before after при в с если когда".split(" "));
const indirect=new Set("for on of у для на".split(" "));
const asks=new Set("what when where who how какой сколько как каком какую чем где когда кто".split(" "));
const alpha = (w:string)=>/[\p{L}\p{N}]/u.test(w);
const compact = (words:string[])=>words.filter(w=>alpha(w) && !weak.has(w));
const common = (a:readonly string[],b:readonly string[])=>a.filter(w=>b.includes(w));
const same = (a:readonly string[],b:readonly string[])=>a.length===b.length && a.every((w,i)=>w===b[i]);

/** Use a short shared stem to admit inflections. Digits, codes and short words require equality. */
function aligned(a:string,b:string) {
  if(a===b)return true;
  if(a.slice(0,3)!==b.slice(0,3) || /[^\p{L}]/u.test(a+b))return false;
  if(stem(a)===stem(b))return true;
  if(a.length<4 || b.length<4)return false;
  const n=Math.max(4,Math.ceil(Math.max(a.length,b.length)*0.68));
  return a.slice(0,n).length===n && a.slice(0,n)===b.slice(0,n);
}

// Keep scope-bearing clauses attached when the author moves one to the front of a question.
function clauses(shape:string[]) {
  const limits:string[]=[],subject:string[]=[],route:string[]=[];
  let capture:string[]|undefined;
  for(const [i,w] of shape.entries()) {
    if((w==="from" || w==="to" || w==="от" || w==="к") && shape[i+1])route.push(w,shape[i+1]);
    if(w==="," || w===";" || (i===0 && (w==="when" || w==="когда") && !shape.includes(",")))capture=undefined;
    else if(binds.has(w))capture=limits;
    else if(indirect.has(w))capture=subject;
    else if(asks.has(w))capture=undefined;
    else if(!weak.has(w) && !fillers.has(w) && alpha(w))capture?.push(w);
  }
  return {limits,subject,route};
}

export function evidence(question:string,words:string[]) {
  const terms=[...new Set(compact(words))].slice(0,48);
  const codes=question.match(/[\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*/gu) ?? [];
  const labels=codes.filter((w,i)=>/\p{N}/u.test(w) || (/^\p{Lu}$/u.test(w) && (i>0 || !weak.has(lower(w)))));
  const names=codes.filter((w,i)=>i>0 && /^\p{Lu}/u.test(w) && !concepts.has(lower(w))).map(lower);
  const conditions=words.filter(w=>modifiers.has(w));
  const roles=terms.filter(w=>attributes.has(w));
  const shape=tokens(question).map(concept);
  const scope=clauses(shape);
  return {terms,labels,names,conditions,roles,words,shape,scope};
}
type Goal=ReturnType<typeof evidence>;

function scopeMismatch(a:Goal,b:Goal) {
  if(!same(a.labels,b.labels) || !same(a.conditions,b.conditions))return true;
  if(a.roles.length && b.roles.length && !common(a.roles,b.roles).length)return true;
  if(a.scope.route.length && b.scope.route.length && !same(a.scope.route,b.scope.route))return true;
  const left=a.terms, right=b.terms;
  // A low-overlap pair can abstain, but a change of circumstance always vetoes a positive verdict.
  const changed=(xs:string[],ys:string[])=>xs.some(w=>!ys.some(v=>aligned(w,v)));
  if(changed(a.scope.limits,right) || changed(b.scope.limits,left))return true;
  if(changed(a.scope.subject,right) && changed(b.scope.subject,left))return true;
  if(changed(a.names,right) && changed(b.names,left))return true;
  if(contrasts.some(([x,y])=>left.includes(x)!==right.includes(x) && left.includes(y)!==right.includes(y) &&
      left.includes(x)!==left.includes(y)))return true;
  const different=(xs:string[],ys:string[])=>xs.filter(w=>!ys.includes(w));
  const interrogative=(q:Goal)=>q.shape.filter(w=>asks.has(w));
  const askA=interrogative(a),askB=interrogative(b);
  if(same(left,right) && askA.length && askB.length && !common(askA,askB).length &&
      [...askA,...askB].some(w=>w==="where" || w==="где"))return true;
  const directed=common(left,right).filter(w=>a.names.includes(w) || b.names.includes(w));
  if(directed.length>1 && !same(directed,common(right,directed)) && left.length===right.length)return true;
  // Swapping the arguments must not survive bag-of-words similarity.
  const core=(q:Goal)=>q.terms.filter(w=>!attributes.has(w));
  const x=core(a),y=core(b);
  if(x.length===y.length && !different(x,y).length && !same(x,y) && !a.shape.includes(",") && !b.shape.includes(",") &&
    !a.scope.limits.length && !b.scope.limits.length)return true;
  // A single replacement inside an otherwise identical template often denotes a different role.
  if(left.length===right.length && left.length>1 && a.shape.length===b.shape.length &&
      a.shape.filter((w,i)=>!aligned(w,b.shape[i])).length===1)return true;
  const replaced=(q:Goal,r:Goal)=>q.scope.subject.some((w,i,terms)=>{
    if(!i || r.terms.some(v=>aligned(w,v)))return false;
    const j=r.terms.indexOf(terms[i-1])+1;
    return j>0 && r.terms[j] && !q.terms.some(v=>aligned(r.terms[j],v));
  });
  return replaced(a,b) || replaced(b,a);
}

/** One-to-one alignment. Two different forms cannot claim the same anchor twice. */
export function support(a:Goal,b:Goal) {
  const left=a.terms,right=b.terms;
  const shared=common(left,right);
  if(a.shape.length>64 || b.shape.length>64)return {score:0,shared,blocked:true};
  const extra:string[]=[];
  for(const w of left) {
    if(shared.includes(w))continue;
    const matches=right.filter(v=>!shared.includes(v) && aligned(w,v));
    if(matches.length===1 && left.filter(u=>!shared.includes(u) && aligned(u,matches[0])).length===1)extra.push(w);
  }
  const score=2*(shared.length+extra.length)/Math.max(1,left.length+right.length);
  return {score,shared:[...shared,...extra],blocked:scopeMismatch(a,b)};
}

const quantity=/^([+-]?\d+(?:[.,]\d+)?)\s*([\p{L}%°]+(?:\/[\p{L}]+)?)?$/u;
// These comparisons only veto inconsistent votes. Never infer a common goal from a number.
const measures: [string,number,string,string,string][] = [
  ["length",0,"millimeter","mm","мм"],["length",1,"centimeter","cm","см"],
  ["length",3,"meter","m","м"],["length",6,"kilometer","km","км"],
  ["mass",0,"gram","g","г"],["mass",3,"kilogram","kg","кг"],
  ["time",0,"millisecond","ms","мс"],["time",3,"second","s","с"],
];
const symbols = new Map<string,[string,number]>();
for(const [kind,power,,en,ru] of measures) {
  symbols.set(en,[kind,power]);
  symbols.set(ru,[kind,power]);
}
let names: Map<string,[string,number]>|undefined;
function scale(unit:string) {
  if(symbols.has(unit))return symbols.get(unit);
  if(!names) {
    names=new Map();
    for(const [kind,power,unit] of measures)for(const locale of ["en","en-GB","ru"]) {
      // Obtain inflections from the host locale data. Symbols remain case-sensitive.
      try {
        const format=new Intl.NumberFormat(locale,{style:"unit",unit,unitDisplay:"long"});
        for(const n of [1,2,5]) {
          const label=format.formatToParts(n).find(p=>p.type==="unit");
          if(label)names.set(label.value,[kind,power]);
        }
      } catch { /* Runtime without unit data retains explicit symbols. */ }
    }
  }
  return names.get(lower(unit));
}
const simpleNumbers=new Map<string,string>([["half","0.5"],["половина","0.5"],["quarter","0.25"],["четверть","0.25"],["одна","1"],["две","2"]]);
for(const list of ["zero one two three four five six seven eight nine ten","ноль один два три четыре пять шесть семь восемь девять десять"])
  list.split(" ").forEach((word,n)=>simpleNumbers.set(word,String(n)));
function measured(s:string) {
  const value=clean(s).replace(/\.$/u,"");
  const x=quantity.exec(value);
  if(x?.[2])return {number:x[1],unit:x[2]};
  const words=value.split(" ");
  const number=simpleNumbers.get(lower(words[0])),unit=words[words.length-1];
  if(number&&scale(unit)&&(words.length===2||(words.length===3&&words[1]==="a"&&["0.5","0.25"].includes(number))))return {number,unit};
}
// Compare decimal shifts as strings to preserve every significant digit.
function decimal(value:string,power:number) {
  const [whole,fraction=""]=value.replace(/^[+-]/u,"").split(/[.,]/u);
  const digits=(whole+fraction).replace(/^0+/u,"");
  if(!digits)return "0";
  return (value.startsWith("-")?"-":"")+digits.replace(/0+$/u,"")+"e"+(digits.length+power-fraction.length);
}
export function contradictsQuantities(label:string,a:string,b:string) {
  const x=measured(a),y=measured(b);
  if(!x||!y)return false;
  const u=scale(x.unit),v=scale(y.unit);
  if(!u||!v)return x.unit!==y.unit || (label==="C" && x.number===y.number);
  if(u[0]!==v[0] || [x,y].some(m=>/^[+-]?[1-9]\d{0,2},\d{3}$/u.test(m.number)))return true;
  return (label==="D")!==(decimal(x.number,u[1])===decimal(y.number,v[1]));
}
const units=new Map<string,number>([["ms",1],["s",1000],["с",1000],["second",1000],["minute",60000],["hour",3600000]]);
const numeric=(s:string)=>{
  const match=quantity.exec(s);
  if(!match)return;
  const unit=match[2] ?? "", key=unit==="min" ? "minute" : concept(unit);
  // A decimal without a unit may be a version. Preserve case for units such as MB and Mb.
  if(/^0\d/u.test(match[1]) || (/[.,]/u.test(match[1]) && !unit) || match[1].length>13)return;
  if(/^[+-]?[1-9]\d{0,2},\d{3}$/u.test(match[1]))return; // comma could separate thousands
  const factor=units.get(key);
  const [whole,fraction=""]=match[1].split(/[.,]/u);
  const scaled=Number(whole+fraction)*(factor ?? 1);
  if(Number.isSafeInteger(scaled))return {unit:factor ? "ms" : key,n:scaled/(10**fraction.length)};
};
export function quantityKey(answer:string) {
  const n=answer.length<=512 ? numeric(answer) : undefined;
  return n ? n.n+" "+n.unit : undefined;
}
function asValue(text:string,anchor:Goal) {
  if(text.endsWith(".") && /\p{L}/u.test(text))text=text.slice(0,-1);
  const direct=numeric(text);
  if(direct)return direct;
  // Accept a single explicit quantity after a restatement of the subject.
  const part=/([+-]?\d+(?:[.,]\d+)?)(?:\s*([\p{L}%°]+(?:\/[\p{L}]+)?))?$/u.exec(text);
  if(!part || !part.index || !/[\s:=—]/u.test(text[part.index-1]))return;
  const prefix=goal(text.slice(0,part.index)).filter(w=>w!=="—" && w!==":" && w!=="=");
  if(!prefix.length || !prefix.every(w=>weak.has(w) || anchor.terms.some(x=>aligned(x,w))))return;
  return numeric(part[0]);
}
function polarity(words:string[]) {
  const neg=words.filter(w=>negative.has(w)).length;
  if(neg>1)return;
  const rest=words.filter(w=>!negative.has(w));
  const pairs=polar.filter(pair=>pair.some(w=>rest.includes(w)));
  if(!pairs.length || pairs.some(([x,y])=>rest.includes(x) && rest.includes(y)))return;
  const [yes,no]=pairs[0];
  const w=rest.includes(yes) ? yes : no;
  if(pairs.some(pair=>!pair.includes(w)))return;
  return {positive:rest.includes(yes)!==Boolean(neg),word:w,rest:rest.filter(v=>v!==w)};
}

// Reduce "the [subject] is X" only if the whole subject can be located in the question.
// Preserve the entire predicate, including its order, qualifiers and negation.
function predicate(words:string[],q:Goal) {
  const marker=words.findIndex(w=>w==="is" || w==="are" || w==="—" || w==="это" || w==="=");
  if(marker<=0 || marker===words.length-1)return words;
  const subject=compact(words.slice(0,marker).filter(w=>!fillers.has(w)));
  return subject.length && subject.every(w=>q.terms.some(v=>aligned(w,v))) ? words.slice(marker+1) : words;
}

type Verdict={kind:"duplicate"|"conflict"|"related";basis:"quantity"|"polarity"|"answer"|"uncertain"|"alternatives"};
const uncertain:Verdict={kind:"related",basis:"uncertain"};
export function compareFact(a:string,b:string,qa:Goal,qb:Goal):Verdict {
  // An extra unqualified predicate on a binary question can reverse the scope.
  const appended=(q:Goal,r:Goal)=>q.terms.length===r.terms.length+1 && same(q.terms.slice(0,-1),r.terms);
  if(["yes","no"].includes(concept(lower(a))) && ["yes","no"].includes(concept(lower(b))) &&
    (appended(qa,qb) || appended(qb,qa)))return uncertain;
  if(a===b)return {kind:"duplicate",basis:"answer"};
  if(a.length>512 || b.length>512)return uncertain;
  const x=asValue(a,qa),y=asValue(b,qb);
  if(x && y) {
    const stated=(q:Goal,unit:string)=>q.terms.some(w=>aligned(w,unit));
    if(x.unit===y.unit || (!x.unit && stated(qa,y.unit)) || (!y.unit && stated(qb,x.unit)))
      return {kind:x.n===y.n ? "duplicate" : "conflict",basis:"quantity"};
    return uncertain;
  }
  const fact=(value:string)=>tokens(value.replace(/\.$/u,"")).map(concept);
  const left=fact(a),right=fact(b);
  if(!left.length || !right.length || [...left,...right].some(w=>alternatives.test(w)))return {kind:"related",basis:"alternatives"};
  if(same(left,right)) {
    if(left.every(w=>concepts.has(w)) || (a.length>2 && /^[\p{L}\s.]+$/u.test(a) && lower(a)===lower(b)))
      return {kind:"duplicate",basis:"answer"};
    return uncertain;
  }
  const factA=predicate(left,qa),factB=predicate(right,qb);
  if(same(factA,factB) && factA.every(w=>w.length>2 && /^\p{L}+$/u.test(w)))return {kind:"duplicate",basis:"answer"};
  const l=polarity(factA),r=polarity(factB);
  if(l && r){
    const agrees=(s:string,t:string)=>s===t || polar.some(pair=>pair.includes(s) && pair.includes(t));
    const rest=(words:string[])=>words.filter(w=>!weak.has(w) && !fillers.has(w) && !qa.terms.includes(w) && !qb.terms.includes(w));
    // A yes or no refers to the question's polarity. "Is it disabled? Yes" agrees with "disabled".
    function resolve(v:NonNullable<typeof l>,q:Goal) {
      if(v.word!=="yes" && v.word!=="no")return v;
      const predicate=polarity(q.words);
      return predicate ? {...v,positive:v.positive===predicate.positive,word:predicate.word} : v;
    }
    const p=resolve(l,qa),q=resolve(r,qb);
    const binary=(w:string)=>w==="yes" || w==="no";
    if(same(rest(l.rest),rest(r.rest))){
      if(binary(l.word) && binary(r.word))return {kind:l.positive===r.positive ? "duplicate" : "conflict",basis:"polarity"};
      if(agrees(p.word,q.word))return {kind:p.positive===q.positive ? "duplicate" : "conflict",basis:"polarity"};
    }
  }
  const pos=(words:string[])=>words.filter(w=>!negative.has(w));
  if(pos(factA).length && same(pos(factA),pos(factB)) && Math.abs(factA.length-factB.length)===1 &&
    (pos(factA).length===factA.length || pos(factB).length===factB.length))return {kind:"conflict",basis:"polarity"};
  // One short distinct place per singular capital. Do not assume every differing name is exclusive.
  if(qa.roles.includes("capital") && qb.roles.includes("capital") && left.length===1 && right.length===1 &&
    /^\p{Lu}\p{Ll}+$/u.test(a) && /^\p{Lu}\p{Ll}+$/u.test(b) && !aligned(left[0],right[0]) &&
    /\p{Script=Latin}/u.test(a)===/\p{Script=Latin}/u.test(b))
    return {kind:"conflict",basis:"answer"};
  return uncertain;
}
export function acceptsAlternatives(q:Goal) {
  return q.words.some(w=>alternatives.test(w));
}
