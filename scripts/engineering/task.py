from proposal_audit import REQUIREMENT


def task(identifier, method, revision):
    return dict(project="Veynrel", id=identifier, group="inbox-preview", method=method,
        goal="Preserve explicit approval and isolate the target note in Review AI change proposals.",
        base=revision, retry_limit=2, checks={
            "INBOX-001": "Run the unique named Vitest case. Skipped tests do not count.",
            "V1": "Desktop Obsidian, synthetic Companion, Target.md (# Plan / old → new). Review shows the exact diff. Preview, Close and reopening remain PENDING with no claims, rejections or writes.",
            "V2": "Same desktop vault, Approve once. One Vault.process on Target.md, one claim and APPLIED completion, disk bytes exactly '# Plan\\nnew\\n'.",
            "V3": "Same desktop vault, Neighbor.md ('# Keep\\nuntouched\\n') has zero mutations and identical disk bytes throughout.",
            "CONFLICT": "After preview, edit Target.md externally and attempt Approve twice. One claim and process attempt, CONFLICT, zero successful writes. External and neighboring bytes survive exit.",
            "TEST": "Offline npm test succeeds on the complete standalone plugin suite including proposal tests.",
            "LINT": "npm run lint succeeds, including typecheck and production build. Installed desktop assets match that build.",
            "AUDIT": REQUIREMENT
        })
