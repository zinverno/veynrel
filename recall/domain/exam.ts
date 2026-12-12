import { hasOnlyKeys, isRecord } from "../../health/domain/validation";
import { isRecallId } from "./identity";

export interface Exam {
  ids: string[];
  seed: string;
  index: number;
  objective: number;
  correct: number;
  mistakes: string[];
}

export function readExam(raw: unknown): Exam | undefined {
  if (!isRecord(raw) || !hasOnlyKeys(raw,["ids","seed","index","objective","correct","mistakes"]) ||
      !Array.isArray(raw.ids) || !raw.ids.length || raw.ids.length > 100 || !raw.ids.every(isRecallId) ||
      new Set(raw.ids).size !== raw.ids.length || typeof raw.seed !== "string" || !/^[a-f0-9-]{36}$/u.test(raw.seed) ||
      typeof raw.index !== "number" || typeof raw.objective !== "number" || typeof raw.correct !== "number" ||
      ![raw.index,raw.objective,raw.correct].every(Number.isSafeInteger) || raw.index > raw.ids.length ||
      raw.objective > raw.index || raw.correct > raw.objective || raw.correct < 0 ||
      !Array.isArray(raw.mistakes) || raw.mistakes.length !== raw.objective - raw.correct ||
      new Set(raw.mistakes).size !== raw.mistakes.length) return;
  const done = raw.ids.slice(0,raw.index);
  if (!raw.mistakes.every(id => isRecallId(id) && done.includes(id))) return;
  return raw as unknown as Exam;
}

export function advance(exam: Exam, match?: boolean): Exam {
  if (exam.index >= exam.ids.length) throw Error("Completed exam");
  return { ...exam, index:exam.index+1, objective:exam.objective+Number(match !== undefined),
    correct:exam.correct+Number(!!match), mistakes:match === false ? [...exam.mistakes,exam.ids[exam.index]] : exam.mistakes };
}
