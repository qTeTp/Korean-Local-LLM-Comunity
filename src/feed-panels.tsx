import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { change, errorMessage } from "./community-api";

const categories = {
  MODEL: "모델",
  RUNTIME: "런타임",
  HARDWARE: "하드웨어",
  DEVELOPMENT: "개발 환경",
} as const;

const statuses = {
  DRAFT: "초안",
  PUBLISHED: "발행됨",
  ARCHIVED: "보관됨",
} as const;

const importSources: Record<string, string> = {
  ollama: "Ollama · GitHub Releases",
  "llama-cpp": "llama.cpp · GitHub Releases",
  "hugging-face-blog": "Hugging Face · 공식 블로그",
  "hugging-face-models": "Hugging Face · 신규 텍스트 생성 모델",
  "hacker-news": "Hacker News · 로컬 AI 관련 이야기",
};
const importTimes = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Seoul",
});

const adminPath = "/api/admin/feed";
const publicPath = "/api/feed";

type Article = {
  id: string;
  title: string;
  summary: string;
  category: keyof typeof categories;
  sourceName: string;
  sourceUrl: string;
  sourceDate: string;
  publishedAt: string | null;
};

type Draft = Article & {
  status: keyof typeof statuses;
  revision: number;
};

type ImportRun = {
  id: number;
  sourceKey: string;
  scheduledAt: string | null;
  startedAt: string;
  status: "RUNNING" | "SUCCEEDED" | "FAILED";
  added: number | null;
  skipped: number | null;
  failure: string | null;
};

async function readFeed<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal });
  if (response.status === 404 || response.status === 400)
    throw new Error("소식을 찾을 수 없습니다.");
  if (!response.ok) throw new Error("소식을 불러오지 못했습니다.");
  return response.json();
}

function useFeed<T>(path: string, reload = 0) {
  const [result, setResult] = useState<{ data?: T; error?: string }>();
  useEffect(() => {
    const request = new AbortController();
    readFeed<T>(path, request.signal)
      .then((data) => setResult({ data }))
      .catch((error) => {
        if (!request.signal.aborted) setResult({ error: errorMessage(error) });
      });
    return () => request.abort();
  }, [path, reload]);
  return result;
}

export function PublishedFeed({ limit }: { limit?: number }) {
  const result = useFeed<Article[]>(publicPath);
  const articles =
    limit === undefined ? result?.data : result?.data?.slice(0, limit);
  if (result?.error)
    return (
      <p role="alert" className="empty">
        {result.error}
      </p>
    );
  if (!articles)
    return (
      <p role="status" className="empty">
        소식을 불러오는 중입니다.
      </p>
    );
  if (articles.length === 0)
    return <p className="empty">아직 발행된 소식이 없습니다.</p>;
  return (
    <div className="news-grid">
      {articles.map((article) => (
        <article className="news-card" key={article.id}>
          <div>
            <span className="news-type">{categories[article.category]}</span>
            <h3>
              <Link to={"/feed/" + article.id}>{article.title}</Link>
            </h3>
            <p>
              {article.sourceName} ·{" "}
              <time dateTime={article.sourceDate}>{article.sourceDate}</time>
            </p>
          </div>
        </article>
      ))}
    </div>
  );
}

export function FeedDetail({ id }: { id: string }) {
  const result = useFeed<Article>(publicPath + "/" + encodeURIComponent(id));
  const article = result?.data;
  return (
    <article className="panel post-detail">
      <Link to="/feed">← 소식 목록</Link>
      {!result && <p role="status">소식을 불러오는 중입니다.</p>}
      {result?.error && <p role="alert">{result.error}</p>}
      {article && (
        <>
          <h1>{article.title}</h1>
          <p className="subtle">
            {categories[article.category]} · {article.sourceName} · 원문 날짜{" "}
            <time dateTime={article.sourceDate}>{article.sourceDate}</time>
          </p>
          <p className="dialog-body">{article.summary}</p>
          <a href={article.sourceUrl} target="_blank" rel="noopener noreferrer">
            원문 보기
          </a>
        </>
      )}
    </article>
  );
}

function DraftForm({
  draft,
  busy,
  summaryEnabled,
  onSave,
  cancel,
}: {
  draft?: Draft;
  busy: boolean;
  summaryEnabled: boolean;
  onSave: (data: object) => Promise<boolean>;
  cancel?: () => void;
}) {
  const [summary, setSummary] = useState(draft?.summary ?? "");
  const [excerpt, setExcerpt] = useState("");
  const [suggestion, setSuggestion] = useState("");
  const [generating, setGenerating] = useState(false);
  const [summaryError, setSummaryError] = useState("");

  async function generateSummary() {
    if (generating || busy || !excerpt.trim()) return;
    setGenerating(true);
    setSummaryError("");
    setSuggestion("");
    try {
      const response = await change(adminPath + "/summary", "POST", { excerpt }, {
        400: "원문 발췌를 6,000자 이내로 입력해 주세요.",
        429: "요약 요청이 많습니다. 잠시 후 다시 시도해 주세요.",
        502: "요약을 생성하지 못했습니다. 잠시 후 다시 시도해 주세요.",
        503: "요약 모델 설정을 확인해 주세요.",
      });
      const result: { summary: string } = await response.json();
      setSuggestion(result.summary);
    } catch (error) {
      setSummaryError(errorMessage(error));
    } finally {
      setGenerating(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || generating) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    if (
      await onSave({ ...Object.fromEntries(data), revision: draft?.revision })
    ) {
      form.reset();
      setSummary("");
      setExcerpt("");
      setSuggestion("");
      setSummaryError("");
    }
  }
  return (
    <form onSubmit={submit}>
      <h2>{draft ? "초안 수정" : "새 소식 작성"}</h2>
      <label className="field">
        소식 제목
        <input
          name="title"
          maxLength={160}
          required
          defaultValue={draft?.title}
        />
      </label>
      <label className="field">
        분류
        <select name="category" defaultValue={draft?.category ?? "RUNTIME"}>
          {Object.entries(categories).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        출처 이름
        <input
          name="sourceName"
          maxLength={100}
          required
          defaultValue={draft?.sourceName}
        />
      </label>
      <label className="field">
        원문 주소
        <input
          name="sourceUrl"
          type="url"
          maxLength={1500}
          required
          defaultValue={draft?.sourceUrl}
        />
      </label>
      <label className="field">
        원문 날짜
        <input
          name="sourceDate"
          type="date"
          required
          min="2000-01-01"
          defaultValue={draft?.sourceDate}
        />
      </label>
      <details>
        <summary>한국어 요약 보조</summary>
        {summaryEnabled ? (
          <>
            <label className="field">
              원문 발췌
              <textarea
                maxLength={6000}
                value={excerpt}
                readOnly={generating}
                aria-describedby="feed-excerpt-note"
                onChange={(event) => {
                  setExcerpt(event.target.value);
                  setSuggestion("");
                  setSummaryError("");
                }}
              />
            </label>
            <p id="feed-excerpt-note" className="form-note">
              공개된 원문에서 최대 6,000자를 붙여넣으세요. 생성할 때 발췌가 설정된 모델 서버로 전송됩니다.
            </p>
            <button
              className="outline"
              type="button"
              disabled={busy || generating || !excerpt.trim()}
              onClick={() => void generateSummary()}
            >
              한국어 요약 생성
            </button>
            {generating && <p role="status">요약을 생성하는 중입니다.</p>}
            {summaryError && <p role="alert">{summaryError}</p>}
            {suggestion && (
              <>
                <p className="dialog-body" role="status">{suggestion}</p>
                <button
                  className="outline"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setSummary(suggestion);
                    setSuggestion("");
                  }}
                >
                  편집 요약에 적용
                </button>
              </>
            )}
          </>
        ) : (
          <p>요약 모델이 설정되면 사용할 수 있습니다.</p>
        )}
      </details>
      <label className="field">
        편집 요약
        <textarea
          name="summary"
          maxLength={3000}
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
        />
      </label>
      <p className="form-note">
        발행하기 전에 편집 요약과 원문 출처를 확인해 주세요.
      </p>
      <div className="community-buttons">
        <button className="primary" disabled={busy || generating}>
          초안 저장
        </button>
        {cancel && (
          <button
            className="outline"
            type="button"
            disabled={busy}
            onClick={cancel}
          >
            수정 취소
          </button>
        )}
      </div>
    </form>
  );
}

function ImportHistory({ revision }: { revision: number }) {
  const history = useFeed<ImportRun[]>(adminPath + "/import-runs", revision);
  const failureMessages: Record<string, string> = {
    SOURCE_UNAVAILABLE: "출처 응답을 받지 못했거나 응답 형식이 올바르지 않습니다.",
    INTERRUPTED: "완료 기록이 남기 전에 실행이 중단됐습니다.",
  };
  return (
    <details>
      <summary>최근 수집 이력</summary>
      {history?.error && <p role="alert">{history.error}</p>}
      {!history && <p>수집 이력을 불러오는 중입니다.</p>}
      {history?.data?.length === 0 && <p>수집 이력이 없습니다.</p>}
      {history?.data?.map((run) => (
        <div key={run.id} className="community-comment">
          <p>{importSources[run.sourceKey] ?? run.sourceKey}</p>
          <p>
            <time dateTime={run.startedAt}>{importTimes.format(new Date(run.startedAt))}</time>
            {" · "}{run.scheduledAt ? "정기" : "수동"}
            {" · "}{run.status === "RUNNING"
              ? "수집 중"
              : run.status === "SUCCEEDED"
                ? `초안 ${run.added}건 추가 · 중복 ${run.skipped}건 제외`
                : `실패 · ${failureMessages[run.failure ?? ""] ?? "수집을 완료하지 못했습니다."}`}
          </p>
        </div>
      ))}
    </details>
  );
}

export function FeedAdmin() {
  const [filters, setFilters] = useSearchParams();
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: true }>();
  const [source, setSource] = useState("ollama");
  const result = useFeed<Draft[]>(adminPath, revision);
  const summaryConfig = useFeed<{ enabled: boolean }>(adminPath + "/summary-config");
  const requestedStatus = filters.get("status") ?? "";
  const statusFilter = Object.hasOwn(statuses, requestedStatus) ? requestedStatus : "";
  const sourceFilter = filters.get("source") ?? "";
  const allDrafts = result?.data ?? [];
  const sourceNames = [...new Set(allDrafts.map((draft) => draft.sourceName))].sort(
    (first, second) => first.localeCompare(second, "ko"),
  );
  const filteredDrafts = allDrafts.filter(
    (draft) =>
      (!statusFilter || draft.status === statusFilter) &&
      (!sourceFilter || draft.sourceName === sourceFilter),
  );

  function updateFilter(key: "status" | "source", value: string) {
    const next = new URLSearchParams(filters);
    if (value) next.set(key, value);
    else next.delete(key);
    setFilters(next, { preventScrollReset: true });
  }

  async function act(action: () => Promise<string>) {
    if (busy) return false;
    setBusy(true);
    setFeedback(undefined);
    try {
      setFeedback({ text: await action() });
      setRevision((current) => current + 1);
      return true;
    } catch (error) {
      const updated = errorMessage(error);
      setFeedback({
        error: true,
        text:
          updated === "이미 등록되어 있습니다."
            ? "같은 원문 주소가 있거나 다른 작업에서 초안 상태가 바뀌었습니다."
            : updated,
      });
      setRevision((current) => current + 1);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel post-detail">
      <Link to="/admin">← 신고 관리</Link>
      <h1>소식 편집</h1>
      {feedback && (
        <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>
      )}
      <DraftForm
        key={editing ? editing.id + ":" + editing.revision : "new"}
        draft={editing}
        busy={busy}
        summaryEnabled={summaryConfig?.data?.enabled === true}
        cancel={editing ? () => setEditing(undefined) : undefined}
        onSave={(data) =>
          act(async () => {
            await change(
              editing ? adminPath + "/" + editing.id : adminPath,
              editing ? "PUT" : "POST",
              data,
            );
            setEditing(undefined);
            return "초안을 저장했습니다.";
          })
        }
      />
      <h2>소식 가져오기</h2>
      <label className="field">
        수집 출처
        <select
          value={source}
          onChange={(event) => setSource(event.target.value)}
        >
          {Object.entries(importSources).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
      </label>
      <button
        className="outline"
        disabled={busy}
        onClick={() =>
          void act(async () => {
            const response = await change(
              adminPath + "/import/" + source,
              "POST",
            );
            const counts: { added: number; skipped: number } =
              await response.json();
            return `초안 ${counts.added}건 추가 · 중복 ${counts.skipped}건 제외`;
          })
        }
      >
        초안으로 가져오기
      </button>
      <ImportHistory revision={revision} />
      <h2>편집 목록</h2>
      <div className="feed-filters">
        <label className="field">
          편집 상태
          <select value={statusFilter} onChange={(event) => updateFilter("status", event.target.value)}>
            <option value="">전체 상태</option>
            {Object.entries(statuses).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label className="field">
          목록 출처
          <select value={sourceFilter} onChange={(event) => updateFilter("source", event.target.value)}>
            <option value="">전체 출처</option>
            {sourceFilter && !sourceNames.includes(sourceFilter) && (
              <option value={sourceFilter}>{sourceFilter}</option>
            )}
            {sourceNames.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
      </div>
      {result?.error && <p role="alert">{result.error}</p>}
      {!result && <p role="status">편집 목록을 불러오는 중입니다.</p>}
      {result?.data?.length === 0 && <p>등록된 소식이 없습니다.</p>}
      {allDrafts.length > 0 && (
        <p role="status">
          {filteredDrafts.length > 0
            ? `소식 ${filteredDrafts.length}건`
            : "선택한 조건에 맞는 소식이 없습니다."}
        </p>
      )}
      {filteredDrafts.map((draft) => (
        <article className="community-comment" key={draft.id}>
          <h3>
            {draft.status === "PUBLISHED" ? (
              <Link to={"/feed/" + draft.id}>{draft.title}</Link>
            ) : (
              draft.title
            )}
          </h3>
          <p>
            {statuses[draft.status]}
            {" · "}
            {draft.sourceDate}
            {" · "}
            <a href={draft.sourceUrl} target="_blank" rel="noopener noreferrer">
              {draft.sourceName}
            </a>
          </p>
          {draft.summary && <p>{draft.summary}</p>}
          <div className="community-buttons">
            {draft.status === "DRAFT" && (
              <>
                <button
                  className="outline"
                  disabled={busy}
                  onClick={() => setEditing(draft)}
                >
                  초안 수정
                </button>
                <button
                  className="primary"
                  disabled={busy || !draft.summary || editing?.id === draft.id}
                  onClick={() =>
                    void act(async () => {
                      await change(
                        adminPath + "/" + draft.id + "/publish",
                        "PUT",
                        { revision: draft.revision },
                      );
                      if (editing?.id === draft.id) setEditing(undefined);
                      return "소식을 발행했습니다.";
                    })
                  }
                >
                  승인 및 발행
                </button>
              </>
            )}
            {draft.status !== "ARCHIVED" && (
              <button
                className="outline"
                disabled={busy}
                onClick={() => {
                  if (
                    !window.confirm(
                      draft.status === "PUBLISHED"
                        ? "이 소식의 공개를 중단할까요?"
                        : "초안을 보관할까요?",
                    )
                  )
                    return;
                  void act(async () => {
                    await change(
                      adminPath + "/" + draft.id + "/archive",
                      "PUT",
                      { revision: draft.revision },
                    );
                    if (editing?.id === draft.id) setEditing(undefined);
                    return "소식을 보관했습니다.";
                  });
                }}
              >
                {draft.status === "PUBLISHED" ? "공개 중단" : "초안 보관"}
              </button>
            )}
          </div>
        </article>
      ))}
    </section>
  );
}
