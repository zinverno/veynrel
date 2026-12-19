import { evidence, goal, lower } from "./pairEvidence";

// Extract the requested slot only. The same noun may instead be a supplied
// argument ("what does this sign mean?"). A match is never a positive vote.
function role(raw: string, description = false) {
  const text=lower(raw).replace(/^(?:the|a|an) /u,"");
  if (/^(?:что (?:значит|означа|обознача|показыва)|meaning\b)/u.test(text) ||
      /\bwhat (?:does|do|did) .+ (?:mean|denote|signify|indicate|stand for)\b/u.test(text)) return "meaning";
  if (/^(?:how (?:does|do|did|is|are) .+ (?:mark|label|indicate|identify)|как (?:помеч|обознач|отмеч))/u.test(text)) return "marker";
  if (/^(?:кто |кем |who |whose )/u.test(text)) return "person";
  if (/^(?:как называется |what is the title )/u.test(text)) return "title";
  if (/^(?:почему |why )/u.test(text)) return "cause";
  if (/^(?:where |где |на какой стороне )/u.test(text)) return "location";
  const head=text.replace(/^(?:(?:which|what|name|give)(?: is| was)?(?: the| a)? |(?:как[а-я]+|назови(?:те)?|укажи(?:те)?) )/u,"");
  if (!description && head===text) return;
  if (/^(?:sign|symbol|badge|marker|letter|colou?r|code|icon)\b|^(?:значо[кч]|знак|символ|цвет|букв|код)[а-я]*(?: |[?]|$)/u.test(head)) return "marker";
  if (/^(?:meaning|interpretation)\b/u.test(head)) return "meaning";
  if (/^(?:section|category|class|type)\b|^(?:раздел|категори|класс|тип)[а-я]*(?: |[?]|$)/u.test(head)) return "category";
  if (/^(?:author|person|writer|creator)\b|^автор[а-я]*(?: |[?]|$)/u.test(head)) return "person";
  if (/^title\b|^названи/u.test(head)) return "title";
  if (/^(?:cause|reason)\b|^причин/u.test(head)) return "cause";
  if (/^(?:effect|consequence|result)\b|^(?:следстви|результат)/u.test(head)) return "effect";
  if (/^(?:location|side|place)\b|^(?:место|сторон)/u.test(head)) return "location";
}

export function incompatibleRoles(cards: {question:string}[], targets?:string[]) {
  const slots=cards.map(c=>role(c.question));
  if (targets) slots.push(...targets.map(t=>role(t,true)));
  if (new Set(slots.filter(Boolean)).size>1) return true;
  return false;
}

export function incompatibleScope(cards:{question:string}[]) {
  const [x,y]=cards.map(c=>evidence(c.question,goal(c.question)));
  const [a,b]=[x.words,y.words];
  for (const [left,right] of [["before","after"],["without","with"],["maximum","minimum"]]) {
    if (a.includes(left)!==b.includes(left) && a.includes(right)!==b.includes(right) && a.includes(left)!==a.includes(right)) return true;
  }
  // Same template, different bound entity or condition. Do not equate
  // translations by their spelling or compare every noun in a paraphrase.
  if (x.shape.length===y.shape.length) {
    const changed=x.shape.filter((word,i)=>word!==y.shape[i]);
    if (changed.length===1 && changed[0]) {
      const i=x.shape.indexOf(changed[0]);
      const first=x.shape[i],second=y.shape[i];
      if ((x.names.includes(first) && y.names.includes(second)) ||
          (x.scope.limits.includes(first) && y.scope.limits.includes(second))) return true;
    }
  }
  const qualifier=(x:string)=>/(?:^| )(?:not|never|cannot|except|unless|не|нельзя|кроме|исключая)(?: |[?,.]|$)/u.test(lower(x));
  return qualifier(cards[0].question)!==qualifier(cards[1].question);
}
