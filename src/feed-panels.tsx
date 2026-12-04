import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { change, errorMessage } from "./community-api";

const categories = {
  MODEL: "모델",
  RUNTIME: "런타임",
  HARDWARE: "하드웨어",
  DEVELOPMENT: "개발 환경",
} as const;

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
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  revision: number;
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
  onSave,
  cancel,
}: {
  draft?: Draft;
  busy: boolean;
  onSave: (data: object) => Promise<boolean>;
  cancel?: () => void;
}) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (
      await onSave({ ...Object.fromEntries(data), revision: draft?.revision })
    ) {
      form.reset();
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
      <label className="field">
        편집 요약
        <textarea
          name="summary"
          maxLength={3000}
          defaultValue={draft?.summary}
        />
      </label>
      <p className="form-note">
        발행하기 전에 직접 작성한 요약과 원문 출처를 확인해 주세요.
      </p>
      <div className="community-buttons">
        <button className="primary" disabled={busy}>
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

export function FeedAdmin() {
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: true }>();
  const [source, setSource] = useState("ollama");
  const result = useFeed<Draft[]>(adminPath, revision);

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
      <h2>공식 소식 가져오기</h2>
      <label className="field">
        수집 출처
        <select
          value={source}
          onChange={(event) => setSource(event.target.value)}
        >
          <option value="ollama">Ollama · GitHub Releases</option>
          <option value="llama-cpp">llama.cpp · GitHub Releases</option>
          <option value="hugging-face-blog">Hugging Face · 공식 블로그</option>
          <option value="hugging-face-models">Hugging Face · 신규 텍스트 생성 모델</option>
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
      <h2>편집 목록</h2>
      {result?.error && <p role="alert">{result.error}</p>}
      {!result && <p role="status">편집 목록을 불러오는 중입니다.</p>}
      {result?.data?.length === 0 && <p>등록된 소식이 없습니다.</p>}
      {result?.data?.map((draft) => (
        <article className="community-comment" key={draft.id}>
          <h3>
            {draft.status === "PUBLISHED" ? (
              <Link to={"/feed/" + draft.id}>{draft.title}</Link>
            ) : (
              draft.title
            )}
          </h3>
          <p>
            {draft.status === "DRAFT"
              ? "초안"
              : draft.status === "PUBLISHED"
                ? "발행됨"
                : "보관됨"}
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
