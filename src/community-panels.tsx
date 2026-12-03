import { useEffect, useState } from "react";
import { Link } from "react-router";
import {
  authenticate,
  change,
  errorMessage,
  getActivity,
  getReports,
  postPath,
  type Activity,
  type Report,
  type Session,
} from "./community-api";

export function AccountForm({
  onLogin,
  startRegister,
}: {
  onLogin: (session: Session) => void;
  startRegister: boolean;
}) {
  const [register, setRegister] = useState(startRegister);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const fields = new FormData(event.currentTarget);
        setBusy(true);
        setError("");
        try {
          onLogin(
            await authenticate(
              String(fields.get("username")),
              String(fields.get("password")),
              register,
            ),
          );
        } catch (failure) {
          setError(errorMessage(failure));
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>{register ? "회원가입" : "로그인"}</h2>
      <label className="field">
        아이디
        <input
          name="username"
          autoComplete="username"
          required
          maxLength={24}
          pattern="[a-z0-9_]{3,24}"
          title="영문 소문자, 숫자, 밑줄 3~24자"
        />
      </label>
      <label className="field">
        비밀번호
        <input
          name="password"
          type="password"
          required
          minLength={12}
          autoComplete={register ? "new-password" : "current-password"}
        />
      </label>
      {register && (
        <p className="form-note">
          비밀번호는 12자 이상, UTF-8 기준 최대 72바이트입니다.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="primary full" disabled={busy}>
        {register ? "가입하고 로그인" : "로그인"}
      </button>
      <button
        type="button"
        className="text-link"
        disabled={busy}
        onClick={() => {
          setRegister(!register);
          setError("");
        }}
      >
        {register ? "이미 계정이 있어요" : "회원가입"}
      </button>
    </form>
  );
}

export function PostActivity({
  id,
  username,
  onLogin,
}: {
  id: string;
  username: string | null;
  onLogin: () => void;
}) {
  const [activity, setActivity] = useState<Activity>();
  const [comment, setComment] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [reported, setReported] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = postPath(id);

  useEffect(() => {
    const request = new AbortController();
    getActivity(id, request.signal)
      .then(setActivity)
      .catch((failure) => {
        if (!request.signal.aborted) setError(errorMessage(failure));
      });
    return () => request.abort();
  }, [id, username]);

  async function act(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="community-actions">
      <div className="community-buttons">
        <button
          className="outline"
          disabled={busy || !activity}
          aria-pressed={activity?.liked ?? false}
          onClick={() => {
            if (!username) return onLogin();
            void act(async () => {
              await change(path + "/like", activity?.liked ? "DELETE" : "PUT");
              setActivity(await getActivity(id));
            });
          }}
        >
          {activity?.liked ? "추천 취소" : "추천"} {activity?.likes ?? 0}
        </button>
        {username && (
          <button
            className="outline"
            type="button"
            disabled={reported}
            onClick={() => setReporting(!reporting)}
          >
            {reported ? "신고 접수됨" : "게시글 신고"}
          </button>
        )}
      </div>
      {reporting && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void act(async () => {
              await change(path + "/reports", "POST", { reason });
              setReporting(false);
              setReported(true);
            });
          }}
        >
          <label className="field">
            신고 사유
            <textarea
              required
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <button className="primary" disabled={busy}>
            신고 제출
          </button>
        </form>
      )}
      <h2>댓글 {activity?.comments.length ?? 0}</h2>
      {activity?.comments
        .filter((item) => !item.parentId)
        .map((item) => (
          <div key={item.id} className="community-comment">
            <strong>{item.author}</strong>
            <p>{item.body}</p>
            {username && (
              <button className="text-link" onClick={() => setReplyTo(item.id)}>
                답글
              </button>
            )}
            {activity.comments
              .filter((reply) => reply.parentId === item.id)
              .map((reply) => (
                <div key={reply.id} className="community-reply">
                  <strong>{reply.author}</strong>
                  <p>{reply.body}</p>
                </div>
              ))}
          </div>
        ))}
      {username ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void act(async () => {
              await change(path + "/comments", "POST", {
                body: comment,
                parentId: replyTo,
              });
              setComment("");
              setReplyTo(null);
              setActivity(await getActivity(id));
            });
          }}
        >
          {replyTo && (
            <button
              type="button"
              className="text-link"
              onClick={() => setReplyTo(null)}
            >
              답글 취소
            </button>
          )}
          <label className="field">
            {replyTo ? "답글 내용" : "댓글 내용"}
            <textarea
              required
              maxLength={2000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </label>
          <button className="primary" disabled={busy}>
            {replyTo ? "답글 등록" : "댓글 등록"}
          </button>
        </form>
      ) : (
        <button className="text-link" onClick={onLogin}>
          로그인하고 댓글 쓰기
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function ModerationPanel() {
  const [reports, setReports] = useState<Report[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const request = new AbortController();
    getReports(request.signal)
      .then(setReports)
      .catch((failure) => {
        if (!request.signal.aborted) setError(errorMessage(failure));
      });
    return () => request.abort();
  }, []);
  return (
    <section className="panel post-detail">
      <h1>신고 관리</h1>
      {error && <p role="alert">{error}</p>}
      {reports?.length === 0 && <p>접수된 신고가 없습니다.</p>}
      {reports?.map((report) => (
        <article key={report.id} className="community-comment">
          <h2>
            {report.postId ? (
              <Link to={"/posts/" + report.postId}>{report.postTitle}</Link>
            ) : (
              report.postTitle
            )}
          </h2>
          <p>{report.reason}</p>
          <p className="subtle">
            {report.reporter} · {report.resolvedAt ? "처리 완료" : "처리 대기"}
          </p>
          {!report.resolvedAt && (
            <button
              className="outline"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await change(
                    "/api/admin/reports/" + report.id + "/resolve",
                    "PUT",
                  );
                  setReports(await getReports());
                } catch (failure) {
                  setError(errorMessage(failure));
                } finally {
                  setBusy(false);
                }
              }}
            >
              처리 완료로 표시
            </button>
          )}
        </article>
      ))}
    </section>
  );
}
