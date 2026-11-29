import fs from "node:fs";
export function portraitNotes(phase) {
  const notes = {
    "Source.md":
      "---\ntags: [atlas, reading]\n---\n# Reading atlas\n\nПлан чтения связывает заметки. План чтения помогает найти источник.\n"
  };
  if (phase === "edges")
    return {
      "Source.md": ("界".repeat(230) + " ").repeat(3) + "\n",
      "Care/Skip.md": "---\nveynrel-service: prompt\n---\nprivate text",
      "Reports/Result.md": "---\ntype: deep-audit-report\n---\nprivate text",
      "Custom Templates/Draft.md": "private template"
    };
  if (/^(1000|5000|10000)$/.test(phase)) {
    for (let i = 1; i < Number(phase); i++)
      notes["Shelf-" + (i % 16) + "/Note-" + i + ".md"] =
        "---\ntags: [atlas]\n---\nAtlas reading guide. Sources and maps. Shared reading guide. Entry " + i + ".\n";
    notes["Shelf-1/Note-1.md"] += "Guide to the reading atlas.\n".repeat(5000);
    return notes;
  }
  for (const file of ["A.md", "B.md", "C.md", "Шаблоны/Template.md"])
    notes["Control/" + file] = fs.readFileSync(new URL("../../tests/fixtures/portrait/" + file, import.meta.url), "utf8");
  const names = ["Библиотека", "Сад", "Архив", "Карты", "История", "Практика", "Тетрадь"];
  const passages = [
    "Индекс помогает найти источник. План чтения связывает карты, книги и заметки.",
    "Архив хранит документы и письма. Поиск находит карту в каталоге. План чтения пригодится в дороге.",
    "Полевой журнал описывает растения. Сад меняется, листья раскрываются. Сад и дождь.",
    "Reading notes connect places and people. An atlas records a journey.",
    "История книги начинается с рукописи. Индекс хранит источник."
  ];
  for (let i = 0; i < 42; i++)
    notes[names[i % 7] + "/Наблюдение " + (i + 1) + ".md"] =
      "---\ntags: [" +
      ["карты", "чтение", "ботаника", "архив"][i % 4] +
      ", atlas]\n---\n" +
      passages.slice(0, 1 + (i % passages.length)).join("\n") +
      "\n\n" +
      passages[i % passages.length] +
      "\n";
  return notes;
}
