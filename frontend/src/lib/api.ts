import type {
  HealthInfo,
  LevelSpec,
  WorkshopGenerateResponse,
  WorkshopTopic,
} from "../types/game";

export async function fetchHealth(): Promise<HealthInfo> {
  const resp = await fetch("/api/health");
  if (!resp.ok) {
    return {
      status: "ok",
      ai_mode: "offline",
      model: "offline-socratic-v1",
      levels_count: 50,
    };
  }
  return (await resp.json()) as HealthInfo;
}

export interface MentorStreamParams {
  level: LevelSpec;
  userCode: string;
  errorType?: string;
  errorMessage?: string;
  errorLine?: number | null;
  traceSummary?: string;
  hintLevel: 1 | 2 | 3;
  question?: string;
}

export async function streamMentorHint(
  params: MentorStreamParams,
  onDelta: (chunk: string) => void,
  signal?: AbortSignal
): Promise<{ mode: string }> {
  const resp = await fetch("/api/mentor/hint", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      level_id: params.level.id,
      level_title: params.level.title,
      objective: params.level.goals.map((g) => g.label).join("；"),
      concepts: params.level.concepts,
      user_code: params.userCode,
      error_type: params.errorType ?? null,
      error_message: params.errorMessage ?? null,
      error_line: params.errorLine ?? null,
      trace_summary: params.traceSummary ?? null,
      hint_level: params.hintLevel,
      question: params.question?.trim() || null,
      offline_hints: params.level.offlineHints,
    }),
  });

  if (!resp.ok || !resp.body) {
    let detail = "";
    try {
      const errBody = (await resp.json()) as { detail?: string };
      if (typeof errBody.detail === "string") detail = errBody.detail;
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(detail || `导师接口暂不可用 (${resp.status})`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let mode: string | undefined;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const payloadStr = line.slice(5).trim();
      if (!payloadStr) continue;
      try {
        const evt = JSON.parse(payloadStr) as {
          type: "delta" | "done";
          content?: string;
          mode?: string;
        };
        if (evt.type === "delta" && evt.content) {
          onDelta(evt.content);
        } else if (evt.type === "done" && typeof evt.mode === "string" && evt.mode) {
          mode = evt.mode;
        }
      } catch {
        // Ignore partial chunk JSON lines safely
      }
    }
  }
  if (!mode) {
    throw new Error("导师回复提前中断");
  }
  return { mode };
}

export async function generateWorkshopLevel(
  topic: WorkshopTopic,
  difficulty: "easy" | "normal",
  themeHint?: string,
  signal?: AbortSignal
): Promise<WorkshopGenerateResponse> {
  const resp = await fetch("/api/workshop/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      topic,
      difficulty,
      theme_hint: themeHint?.trim() || null,
    }),
  });
  if (!resp.ok) {
    let detail = "";
    try {
      const errBody = (await resp.json()) as { detail?: string };
      if (typeof errBody.detail === "string") detail = errBody.detail;
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(detail || `生成加练关失败 (${resp.status})`);
  }
  return (await resp.json()) as WorkshopGenerateResponse;
}
