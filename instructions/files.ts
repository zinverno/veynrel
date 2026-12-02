import { label, type Workflow } from "./catalog";

export const MAX_PROMPT = 16000,
  MAX_FILE_BYTES = 65536;
export function validateText(text: unknown): asserts text is string {
  if (
    typeof text !== "string" ||
    !text.trim() ||
    text.length > MAX_PROMPT ||
    text.includes("\0")
  )
    throw Error(
      label(
        "Инструкция пуста или превышает лимит.",
        "Instruction is empty or exceeds the size limit.",
      ),
    );
}
export function safeFolder(folder: string, config: string): boolean {
  return (
    typeof folder === "string" &&
    folder.length > 0 &&
    folder.length < 220 &&
    folder === folder.trim() &&
    folder
      .split("/")
      .every(
        (p) =>
          !!p &&
          p === p.trim() &&
          !p.startsWith(".") &&
          !Array.from(p).some((c) => c.charCodeAt(0) < 32) &&
          !/[\\:*?"<>|]/u.test(p),
      ) &&
    ![config, "templates", ".ai-backup"].some(
      (p) =>
        folder.toLowerCase() === p.toLowerCase() ||
        folder.toLowerCase().startsWith(p.toLowerCase() + "/"),
    )
  );
}
export function validateLocation(
  path: string,
  folder: string,
  config: string,
): void {
  if (
    !safeFolder(folder, config) ||
    !path.startsWith(folder + "/") ||
    !safeFolder(path, config) ||
    !/\.md$/iu.test(path)
  )
    throw Error(
      label(
        "Выберите Markdown в отдельной папке инструкций.",
        "Choose Markdown in a dedicated instructions folder.",
      ),
    );
}
export function decodeFile(bytes: ArrayBuffer): string {
  const b = new Uint8Array(bytes);
  if (b.length > MAX_FILE_BYTES)
    throw Error(label("Файл слишком большой.", "File exceeds the size limit."));
  const encoding =
    b[0] === 255 && b[1] === 254
      ? "utf-16le"
      : b[0] === 254 && b[1] === 255
        ? "utf-16be"
        : "utf-8";
  return new TextDecoder(encoding, { fatal: true }).decode(b);
}
export function readDocument(text: string, id: Workflow): string {
  const match =
    /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n(?:\r?\n)?([\s\S]*)$/u.exec(text);
  const fields = match?.[1].split(/\r?\n/u);
  if (
    !fields ||
    fields.length !== 2 ||
    !fields.includes("veynrel_prompt: 1") ||
    !fields.includes("workflow: " + id)
  )
    throw Error(
      label(
        "Неверная схема или ID операции в Markdown.",
        "Markdown schema or workflow ID does not match.",
      ),
    );
  const body = match![2].replace(/\r?\n$/u, "");
  validateText(body);
  return body;
}
export function makeDocument(id: Workflow, text: string): string {
  validateText(text);
  return `---\nveynrel_prompt: 1\nworkflow: ${id}\n---\n\n${text}\n`;
}
