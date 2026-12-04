import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { Archive, ArrowDownToLine, ArrowUpRight, Check, History, Pencil, Plus, X } from "lucide-react";
import { AdminEmpty, AdminFilters, AdminWorkspace } from "./admin-workspace";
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
  saveError,
}: {
  draft?: Draft;
  busy: boolean;
  summaryEnabled: boolean;
  onSave: (data: object) => Promise<boolean>;
  cancel: () => void;
  saveError?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sourceUrl, setSourceUrl] = useState(draft?.sourceUrl ?? "");
  const [summary, setSummary] = useState(draft?.summary ?? "");
  const [excerpt, setExcerpt] = useState("");
  const [resolvedSource, setResolvedSource] = useState("");
  const [suggestion, setSuggestion] = useState("");
  const [operation, setOperation] = useState<"fetching" | "generating">();
  const [summaryError, setSummaryError] = useState("");
  const working = operation !== undefined;

  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    element?.querySelector("input")?.focus();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  async function runSummaryAssist(action: "fetch" | "summarize") {
    if (working || busy) return;
    const fetchSource = action === "fetch" || !excerpt.trim();
    if (fetchSource && !sourceUrl.trim()) return;
    setSummaryError("");
    setSuggestion("");
    try {
      let input = excerpt;
      if (fetchSource) {
        setOperation("fetching");
        const response = await change(adminPath + "/excerpt", "POST", { sourceUrl }, {
          400: "공개 HTTPS 원문 주소를 입력해 주세요.",
          422: "원문에서 읽을 수 있는 본문을 찾지 못했습니다. 발췌를 직접 붙여넣어 주세요.",
          502: "원문을 가져오지 못했습니다. 발췌를 직접 붙여넣어 주세요.",
        });
        const result: { excerpt: string; sourceUrl: string } = await response.json();
        input = result.excerpt;
        setExcerpt(input);
        setResolvedSource(result.sourceUrl);
      }
      if (action === "fetch") return;
      setOperation("generating");
      const response = await change(adminPath + "/summary", "POST", { excerpt: input }, {
        400: "원문 발췌를 6,000자 이내로 입력해 주세요.",
        429: "요약 요청이 많습니다. 잠시 후 다시 시도해 주세요.",
        502: "요약을 생성하지 못했습니다. 잠시 후 다시 시도해 주세요.",
        503: "요약 모델 설정을 확인해 주세요.",
      }, {
        summary_auth: "요약 서비스가 인증을 거부했습니다. Render의 API 키와 모델 사용 권한을 확인해 주세요.",
        summary_model: "요약 서비스에서 지정한 모델 또는 주소를 찾지 못했습니다.",
        summary_request: "요약 서비스가 요청 형식을 거부했습니다. 모델 ID와 사용 가능한 요청 옵션을 확인해 주세요.",
        summary_empty: "모델이 빈 요약을 반환했습니다. 추론 모드 설정을 확인해 주세요.",
        summary_truncated: "모델이 요약을 끝내기 전에 응답이 잘렸습니다. 더 짧은 발췌로 다시 시도해 주세요.",
        summary_language: "모델에 다시 요청했지만 한국어 요약을 받지 못했습니다. 요약을 직접 작성하거나 다시 시도해 주세요.",
        summary_response: "모델의 응답 형식이 예상과 다릅니다.",
        summary_timeout: "요약 모델의 응답 시간이 초과되었습니다.",
        summary_connection: "요약 모델에 연결하지 못했습니다. API 주소와 서버의 네트워크 설정을 확인해 주세요.",
        summary_provider: "요약 서비스에서 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
      });
      const result: { summary: string } = await response.json();
      setSuggestion(result.summary);
    } catch (error) {
      setSummaryError(errorMessage(error));
    } finally {
      setOperation(undefined);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || working) return;
    const data = new FormData(event.currentTarget);
    await onSave({ ...Object.fromEntries(data), revision: draft?.revision });
  }

  return (
    <dialog
      className="admin-editor"
      ref={dialog}
      aria-labelledby="admin-editor-heading"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy && !working) cancel();
      }}
    >
      <form onSubmit={submit}>
        <div className="admin-editor-heading">
          <h2 id="admin-editor-heading">{draft ? "초안 수정" : "새 소식 작성"}</h2>
          <button type="button" className="admin-icon-button" aria-label="편집 닫기" disabled={busy || working} onClick={cancel}>
            <X size={21} aria-hidden />
          </button>
        </div>
        <div className="admin-editor-body">
          <div className="admin-editor-fields">
            <label className="field admin-wide">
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
            <label className="field admin-wide">
              원문 주소
              <input
                name="sourceUrl"
                type="url"
                maxLength={1500}
                required
                value={sourceUrl}
                readOnly={working}
                onChange={(event) => {
                  setSourceUrl(event.target.value);
                  if (resolvedSource) setExcerpt("");
                  setResolvedSource("");
                  setSuggestion("");
                  setSummaryError("");
                }}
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
          </div>
          <details className="admin-summary-assist">
            <summary>한국어 요약 보조</summary>
            <label className="field">
              원문 발췌
              <textarea
                maxLength={6000}
                value={excerpt}
                readOnly={working}
                aria-describedby="feed-excerpt-note"
                onChange={(event) => {
                  setExcerpt(event.target.value);
                  setSuggestion("");
                  setSummaryError("");
                }}
              />
            </label>
            <p id="feed-excerpt-note" className="form-note">
              공개 원문에서 최대 6,000자를 가져오거나 직접 붙여넣을 수 있습니다. 요약 생성 시 발췌가 모델 서버로 전송됩니다.
            </p>
            {resolvedSource && (
              <a className="admin-link" href={resolvedSource} target="_blank" rel="noopener noreferrer">
                가져온 원문 보기 <ArrowUpRight size={14} aria-hidden />
              </a>
            )}
            <div className="admin-summary-actions">
              <button
                className="outline"
                type="button"
                disabled={busy || working || !sourceUrl.trim()}
                onClick={() => void runSummaryAssist("fetch")}
              >
                원문 가져오기
              </button>
              {summaryEnabled && (
                <button
                  className="primary"
                  type="button"
                  disabled={busy || working || !sourceUrl.trim() && !excerpt.trim()}
                  onClick={() => void runSummaryAssist("summarize")}
                >
                  한국어 요약 생성
                </button>
              )}
            </div>
            {!summaryEnabled && <p>요약 모델이 설정되면 한국어 요약을 생성할 수 있습니다.</p>}
            {operation === "fetching" && <p role="status">원문을 가져오는 중입니다.</p>}
            {operation === "generating" && <p role="status">요약을 생성하는 중입니다.</p>}
            {summaryError && <p role="alert">{summaryError}</p>}
            {suggestion && (
              <>
                <p className="dialog-body" role="status">{suggestion}</p>
                <button
                  className="outline"
                  type="button"
                  disabled={busy || working}
                  onClick={() => {
                    setSummary(suggestion);
                    setSuggestion("");
                  }}
                >
                  편집 요약에 적용
                </button>
              </>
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
          {saveError && <p className="admin-message" data-error="true" role="alert">{saveError}</p>}
        </div>
        <div className="admin-editor-actions">
          <button className="outline" type="button" disabled={busy || working} onClick={cancel}>취소</button>
          <button className="primary" disabled={busy || working}>{busy ? "저장 중…" : "초안 저장"}</button>
        </div>
      </form>
    </dialog>
  );
}

const importStatus = {
  RUNNING: { label: "수집 중", tone: "attention" },
  SUCCEEDED: { label: "완료", tone: "success" },
  FAILED: { label: "실패", tone: "danger" },
} as const;

function ImportHistory({ revision }: { revision: number }) {
  const history = useFeed<ImportRun[]>(adminPath + "/import-runs", revision);
  const [expanded, setExpanded] = useState(false);
  const failureMessages: Record<string, string> = {
    SOURCE_UNAVAILABLE: "출처에 연결하지 못했거나 응답 형식이 다릅니다.",
    INTERRUPTED: "완료 기록이 남기 전에 실행이 중단됐습니다.",
  };
  const runs = history?.data ?? [];

  return (
    <section className="admin-panel" aria-labelledby="admin-history-heading">
      <div className="admin-panel-heading">
        <h2 id="admin-history-heading"><History size={17} aria-hidden /> 최근 수집 이력</h2>
      </div>
      {history?.error && <p className="admin-loading" role="alert">{history.error}</p>}
      {!history && <p className="admin-loading" role="status">이력을 불러오는 중입니다.</p>}
      {history?.data?.length === 0 && <p className="admin-loading">아직 수집 이력이 없습니다.</p>}
      {runs.length > 0 && (
        <ul className="admin-history">
          {(expanded ? runs : runs.slice(0, 3)).map((run) => (
            <li key={run.id}>
              <div className="admin-history-title">
                <strong>{importSources[run.sourceKey] ?? run.sourceKey}</strong>
                <span className="admin-badge" data-tone={importStatus[run.status].tone}>
                  {importStatus[run.status].label}
                </span>
              </div>
              <p className="admin-meta">
                <time dateTime={run.startedAt}>{importTimes.format(new Date(run.startedAt))}</time>
                <span>{run.scheduledAt ? "정기" : "수동"}</span>
              </p>
              {run.status === "SUCCEEDED" && <p>초안 {run.added}건 추가 · 중복 {run.skipped}건</p>}
              {run.status === "FAILED" && (
                <p>{failureMessages[run.failure ?? ""] ?? "수집을 완료하지 못했습니다."}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      {runs.length > 3 && (
        <button className="admin-more" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "이력 접기" : `수집 이력 ${runs.length}건 모두 보기`}
        </button>
      )}
    </section>
  );
}

export function FeedAdmin() {
  const [filters, setFilters] = useSearchParams();
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState<Draft | "new">();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: true }>();
  const [source, setSource] = useState("ollama");
  const savedEdit = useRef<{ id: string; revision: number } | null>(null);
  const result = useFeed<Draft[]>(adminPath, revision);
  const summaryConfig = useFeed<{ enabled: boolean }>(adminPath + "/summary-config");
  const requestedStatus = filters.get("status") ?? "";
  const statusFilter = Object.hasOwn(statuses, requestedStatus) ? requestedStatus : "";
  const sourceFilter = filters.get("source") ?? "";
  const editing = editor === "new" ? undefined : editor;
  const allDrafts = result?.data ?? [];
  const sourceNames = [...new Set(allDrafts.map((draft) => draft.sourceName))].sort(
    (first, second) => first.localeCompare(second, "ko"),
  );
  const filteredDrafts = allDrafts.filter(
    (draft) =>
      (!statusFilter || draft.status === statusFilter) &&
      (!sourceFilter || draft.sourceName === sourceFilter),
  );

  useEffect(() => {
    const saved = savedEdit.current;
    if (!saved || !result) return;
    if (result.error) {
      savedEdit.current = null;
      return;
    }
    const updated = result.data?.find((draft) => draft.id === saved.id);
    if (updated && updated.revision > saved.revision) {
      savedEdit.current = null;
      document.getElementById("feed-draft-" + saved.id)?.scrollIntoView({ block: "nearest" });
    }
  }, [result]);

  function updateFilter(key: "status" | "source", value: string) {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(key, value);
    else next.delete(key);
    setFilters(next, { preventScrollReset: true });
  }

  function resetFilters() {
    const next = new URLSearchParams(window.location.search);
    next.delete("status");
    next.delete("source");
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

  const statusOptions = [
    { value: "", label: "전체", count: allDrafts.length },
    ...Object.entries(statuses).map(([value, label]) => ({
      value,
      label,
      count: allDrafts.filter((draft) => draft.status === value).length,
    })),
  ];

  function openEditor(draft: Draft | "new") {
    setFeedback(undefined);
    setEditor(draft);
  }

  function closeEditor() {
    setEditor(undefined);
    setFeedback(undefined);
  }

  return (
    <AdminWorkspace
      area="feed"
      action={
        <>
          <a className="admin-link admin-import-jump" href="#feed-import-heading">
            <ArrowDownToLine size={15} aria-hidden /> 수집으로 이동
          </a>
          <button className="primary" disabled={busy} onClick={() => openEditor("new")}>
            <Plus size={18} aria-hidden /> 새 소식 작성
          </button>
        </>
      }
    >
      {feedback && !editor && (
        <p className="admin-message" data-error={feedback.error} role={feedback.error ? "alert" : "status"}>
          {feedback.text}
        </p>
      )}
      <div className="admin-feed-grid">
        <section className="admin-panel" aria-labelledby="feed-list-heading">
          <div className="admin-panel-heading">
            <h2 id="feed-list-heading">편집 목록</h2>
            {result?.data && <span className="admin-list-count" role="status">{filteredDrafts.length}건</span>}
          </div>
          <div className="admin-toolbar">
            <AdminFilters label="편집 상태" value={statusFilter} options={statusOptions} onChange={(value) => updateFilter("status", value)} />
            <div className="admin-source-controls">
              <div className="field admin-source-filter">
                <label htmlFor="admin-list-source">출처</label>
                <select id="admin-list-source" value={sourceFilter} onChange={(event) => updateFilter("source", event.target.value)}>
                  <option value="">전체 출처</option>
                  {sourceFilter && !sourceNames.includes(sourceFilter) && <option value={sourceFilter}>{sourceFilter}</option>}
                  {sourceNames.map((name) => <option key={name}>{name}</option>)}
                </select>
              </div>
              {(statusFilter || sourceFilter) && (
                <button className="admin-text-button" type="button" onClick={resetFilters}>필터 초기화</button>
              )}
            </div>
          </div>
          {result?.error && (
            <div className="admin-message" data-error="true" role="alert">
              {result.error}
              <button className="outline" onClick={() => setRevision((current) => current + 1)}>목록 새로고침</button>
            </div>
          )}
          {!result && <p className="admin-loading" role="status">편집 목록을 불러오는 중입니다.</p>}
          {result?.data && filteredDrafts.length === 0 && (
            <AdminEmpty title={allDrafts.length === 0 ? "등록된 소식이 없습니다." : "선택한 조건에 맞는 소식이 없습니다."}>
              {allDrafts.length === 0 && (
                <p>직접 작성하거나 수집 출처를 선택해 첫 초안을 추가하세요.</p>
              )}
            </AdminEmpty>
          )}
          {filteredDrafts.map((draft) => (
            <article className="admin-row admin-feed-row" id={"feed-draft-" + draft.id} key={draft.id}>
              <div className="admin-row-content">
                <div className="admin-meta">
                  <span className="admin-badge" data-tone={draft.status === "PUBLISHED" ? "success" : draft.status === "DRAFT" ? "attention" : "muted"}>
                    {statuses[draft.status]}
                  </span>
                  <span>{categories[draft.category]}</span>
                  <time dateTime={draft.sourceDate}>{draft.sourceDate}</time>
                </div>
                <h3>
                  {draft.status === "PUBLISHED" ? <Link to={"/feed/" + draft.id}>{draft.title}</Link> : draft.title}
                </h3>
                {draft.summary ? (
                  <p className="admin-feed-summary" data-compact={draft.status !== "ARCHIVED"}>{draft.summary}</p>
                ) : draft.status === "DRAFT" && <p className="admin-row-note">요약을 작성하면 발행할 수 있습니다.</p>}
              </div>
              <div className="admin-feed-row-footer">
                <a className="admin-link" href={draft.sourceUrl} target="_blank" rel="noopener noreferrer">
                  {draft.sourceName} <ArrowUpRight size={14} aria-hidden />
                </a>
                <div className="admin-row-actions">
                  {draft.status === "DRAFT" && (
                    <>
                      <button className="outline" disabled={busy} onClick={() => openEditor(draft)}>
                        <Pencil size={14} aria-hidden /> 초안 수정
                      </button>
                      <button
                        className="primary"
                        disabled={busy || !draft.summary}
                        onClick={() => void act(async () => {
                          await change(adminPath + "/" + draft.id + "/publish", "PUT", { revision: draft.revision });
                          return "소식을 발행했습니다.";
                        })}
                      >
                        <Check size={16} aria-hidden /> 승인 및 발행
                      </button>
                    </>
                  )}
                  {draft.status !== "ARCHIVED" && (
                    <button
                      className="admin-text-button"
                      disabled={busy}
                      onClick={() => {
                        const published = draft.status === "PUBLISHED";
                        if (!window.confirm(published ? "이 소식의 공개를 중단할까요?" : "초안을 보관할까요?")) return;
                        void act(async () => {
                          await change(adminPath + "/" + draft.id + "/archive", "PUT", { revision: draft.revision });
                          return "소식을 보관했습니다.";
                        });
                      }}
                    >
                      <Archive size={15} aria-hidden /> {draft.status === "PUBLISHED" ? "공개 중단" : "초안 보관"}
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </section>
        <aside className="admin-feed-tools" aria-label="소식 수집">
          <section className="admin-panel" aria-labelledby="feed-import-heading">
            <div className="admin-panel-heading">
              <h2 id="feed-import-heading" tabIndex={-1}><ArrowDownToLine size={17} aria-hidden /> 소식 가져오기</h2>
            </div>
            <div className="admin-import-body">
              <div className="field">
                <label htmlFor="admin-import-source">수집 출처</label>
                <select id="admin-import-source" value={source} onChange={(event) => setSource(event.target.value)}>
                  {Object.entries(importSources).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </div>
              <button
                className="outline"
                disabled={busy}
                onClick={() => void act(async () => {
                  const response = await change(adminPath + "/import/" + source, "POST");
                  const counts: { added: number; skipped: number } = await response.json();
                  return `초안 ${counts.added}건 추가 · 중복 ${counts.skipped}건 제외`;
                })}
              >
                <ArrowDownToLine size={16} aria-hidden /> 초안으로 가져오기
              </button>
            </div>
          </section>
          <ImportHistory revision={revision} />
        </aside>
      </div>
      {editor && (
        <DraftForm
          key={editing?.id ?? "new"}
          draft={editing}
          busy={busy}
          summaryEnabled={summaryConfig?.data?.enabled === true}
          saveError={feedback?.error ? feedback.text : undefined}
          cancel={closeEditor}
          onSave={(data) => act(async () => {
            await change(editing ? adminPath + "/" + editing.id : adminPath, editing ? "PUT" : "POST", data);
            if (editing) savedEdit.current = { id: editing.id, revision: editing.revision };
            setEditor(undefined);
            return "초안을 저장했습니다.";
          })}
        />
      )}
    </AdminWorkspace>
  );
}
