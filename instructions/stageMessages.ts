import { t } from "../i18n";

/** Actual owner-provided substitutions. Instruction text is never interpolated here. */
export const stageMessages = {
  audit(total: number, withTags: number, orphans: number, snapshot: string) {
    const state =
      withTags < total * 0.2
        ? t(t("ХАОС (нужна первичная структура)"))
        : t(t("ЕСТЬ СТРУКТУРА (нужна оптимизация)"));
    return t("@audit_prompt", { total, withTags, orphans, state, snapshot });
  },
  map(payload: string, n: number, language?: "en" | "ru") {
    return t("@map_user", { payload, n }, language);
  },
  cluster(data: readonly unknown[]) {
    return t("@cluster_user", { data: JSON.stringify(data, null, 0) });
  },
  merge(data: readonly unknown[]) {
    return t("@merge_user", { data: JSON.stringify(data) });
  },
  final(
    clusters: readonly unknown[],
    total: number,
    orphans: number,
    quality: { draft: number; developed: number; polished: number },
  ) {
    return t("@final_user", {
      clusters: JSON.stringify(clusters, null, 2),
      total,
      orphans,
      draft: quality.draft,
      dev: quality.developed,
      pol: quality.polished,
    });
  },
  single(
    path: string,
    tags: string,
    out: number,
    inn: number,
    content: string,
  ) {
    return t("@single_user", { path, tags, out, inn, content });
  },
  moc(name: string, paths: readonly string[]) {
    return t("@moc_desc_user", { name, files: paths.slice(0, 30).join("\n") });
  },
};
