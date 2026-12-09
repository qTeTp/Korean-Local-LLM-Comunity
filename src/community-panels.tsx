import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ArrowUpRight, Check, Clock3 } from "lucide-react";
import { AdminEmpty, AdminFilters, AdminWorkspace } from "./admin-workspace";
import {
  authenticate,
  change,
  errorMessage,
  getActivity,
  getProfile,
  getReports,
  postPath,
  saveProfile,
  type Activity,
  type Profile,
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

export function ProfilePanel() {
  const [profile, setProfile] = useState<Profile>();
  const [displayName, setDisplayName] = useState("");
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();

  useEffect(() => {
    const request = new AbortController();
    getProfile(request.signal)
      .then((data) => {
        setProfile(data);
        setDisplayName(data.displayName ?? "");
      })
      .catch((error) => {
        if (!request.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => request.abort();
  }, [attempt]);

  if (loadError) {
    return (
      <div className="panel profile-panel">
        <p role="alert">{loadError}</p>
        <button className="outline" onClick={() => {
          setLoadError("");
          setAttempt((previous) => previous + 1);
        }}>다시 불러오기</button>
      </div>
    );
  }
  if (!profile) return <p className="empty" role="status">프로필을 불러오는 중입니다.</p>;

  return (
    <form className="panel profile-panel" onSubmit={async (event) => {
      event.preventDefault();
      if (saving) return;
      setSaving(true);
      setFeedback(undefined);
      try {
        const updated = await saveProfile(displayName);
        setProfile(updated);
        setDisplayName(updated.displayName ?? "");
        setFeedback({ text: "프로필을 저장했습니다." });
      } catch (error) {
        setFeedback({ text: errorMessage(error), error: true });
      } finally {
        setSaving(false);
      }
    }}>
      <dl className="profile-identity">
        <dt>로그인 아이디</dt>
        <dd>{profile.username}</dd>
      </dl>
      <label className="field">
        표시 이름
        <input value={displayName} autoComplete="nickname" maxLength={24} disabled={saving}
          aria-describedby="profile-name-help" onChange={(event) => {
            setDisplayName(event.target.value);
            setFeedback(undefined);
          }} />
      </label>
      <p id="profile-name-help" className="form-note">
        게시글과 댓글에 표시됩니다. 비워 두면 로그인 아이디를 사용합니다.
      </p>
      <button className="primary" type="submit" disabled={saving || displayName === (profile.displayName ?? "")}>
        {saving ? "저장 중…" : "프로필 저장"}
      </button>
      {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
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
  const [reportTarget, setReportTarget] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [reported, setReported] = useState<Set<string>>(() => new Set());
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

  function reportButton(target: string, label: string) {
    const sent = reported.has(target);
    return (
      <button className={target === "post" ? "outline" : "text-link"} type="button"
        disabled={busy || sent} aria-expanded={reportTarget === target}
        onClick={() => {
          setReason("");
          setError("");
          setReportTarget(reportTarget === target ? null : target);
        }}>
        {sent ? "신고 접수됨" : label}
      </button>
    );
  }

  function reportForm(target: string, label: string) {
    if (reportTarget !== target) return null;
    return (
      <form aria-label={label} onSubmit={(event) => {
        event.preventDefault();
        const endpoint = target === "post" ? path + "/reports" : path + "/comments/" + target + "/reports";
        void act(async () => {
          await change(endpoint, "POST", { reason }, { 409: "이미 신고한 항목입니다." });
          setReported((previous) => new Set(previous).add(target));
          setReportTarget(null);
          setReason("");
        });
      }}>
        <label className="field">
          신고 사유
          <textarea required maxLength={500} value={reason} disabled={busy}
            onChange={(event) => setReason(event.target.value)} />
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="community-buttons">
          <button className="primary" disabled={busy}>신고 제출</button>
          <button className="outline" type="button" disabled={busy} onClick={() => {
            setReportTarget(null);
            setReason("");
            setError("");
          }}>취소</button>
        </div>
      </form>
    );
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
        {username && reportButton("post", "게시글 신고")}
      </div>
      {username && reportForm("post", "게시글 신고")}
      <h2>댓글 {activity?.comments.length ?? 0}</h2>
      {activity?.comments
        .filter((item) => !item.parentId)
        .map((item) => (
          <div key={item.id} className="community-comment">
            <strong>{item.authorDisplayName ?? item.author}</strong>
            <p>{item.body}</p>
            {username && (
              <>
                <div className="community-buttons">
                  <button className="text-link" onClick={() => setReplyTo(item.id)}>답글</button>
                  {reportButton(item.id, "댓글 신고")}
                </div>
                {reportForm(item.id, "댓글 신고")}
              </>
            )}
            {activity.comments
              .filter((reply) => reply.parentId === item.id)
              .map((reply) => (
                <div key={reply.id} className="community-reply">
                  <strong>{reply.authorDisplayName ?? reply.author}</strong>
                  <p>{reply.body}</p>
                  {username && (
                    <>
                      {reportButton(reply.id, "답글 신고")}
                      {reportForm(reply.id, "답글 신고")}
                    </>
                  )}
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
      {error && !reportTarget && <p role="alert">{error}</p>}
    </section>
  );
}

const reportTime = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Seoul",
});

export function ModerationPanel() {
  const [search, setSearch] = useSearchParams();
  const [reports, setReports] = useState<Report[]>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string>();
  const [feedback, setFeedback] = useState<{ text: string; error?: true }>();
  const [refresh, setRefresh] = useState(0);
  const requested = search.get("status");
  const filter = requested === "all" || requested === "resolved" ? requested : "pending";
  const count = reports?.length ?? 0;
  const pending = reports?.filter((report) => !report.resolvedAt).length ?? 0;
  const visible = reports?.filter((report) =>
    filter === "all" || Boolean(report.resolvedAt) === (filter === "resolved"),
  );

  useEffect(() => {
    const request = new AbortController();
    getReports(request.signal)
      .then(setReports)
      .catch((failure) => {
        if (!request.signal.aborted) setFeedback({ text: errorMessage(failure), error: true });
      })
      .finally(() => {
        if (!request.signal.aborted) setLoading(false);
      });
    return () => request.abort();
  }, [refresh]);

  async function resolveReport(id: string) {
    setBusy(id);
    setFeedback(undefined);
    try {
      await change("/api/admin/reports/" + id + "/resolve", "PUT");
      setReports(await getReports());
      setFeedback({ text: "신고를 처리 완료로 표시했습니다." });
    } catch (failure) {
      setFeedback({ text: errorMessage(failure), error: true });
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <AdminWorkspace area="reports">
      <section className="admin-panel" aria-labelledby="report-list-heading">
        <div className="admin-panel-heading">
          <h2 id="report-list-heading">신고 목록</h2>
        </div>
        <div className="admin-toolbar">
          <AdminFilters
            label="신고 상태"
            value={filter}
            options={[
              { value: "pending", label: "처리 대기", count: pending },
              { value: "resolved", label: "처리 완료", count: count - pending },
              { value: "all", label: "전체", count },
            ]}
            onChange={(value) => {
              const next = new URLSearchParams(search);
              if (value === "pending") next.delete("status");
              else next.set("status", value);
              setSearch(next, { preventScrollReset: true });
            }}
          />
        </div>
        {feedback && (
          <div className="admin-message" data-error={feedback.error} role={feedback.error ? "alert" : "status"}>
            {feedback.text}
            {feedback.error && (
              <button className="outline" disabled={loading} onClick={() => {
                setFeedback(undefined);
                setLoading(true);
                setRefresh((current) => current + 1);
              }}>
                목록 새로고침
              </button>
            )}
          </div>
        )}
        {loading && <p className="admin-loading" role="status">신고 목록을 불러오는 중입니다.</p>}
        {!loading && visible?.length === 0 && (
          <AdminEmpty title={count === 0 ? "접수된 신고가 없습니다." : filter === "pending" ? "처리 대기 중인 신고가 없습니다." : "처리한 신고가 없습니다."} />
        )}
        {visible?.map((report) => (
          <article key={report.id} className="admin-row">
            <div className="admin-row-content">
              <div className="admin-meta">
                <span className="admin-badge" data-tone={report.resolvedAt ? "success" : "attention"}>
                  {report.resolvedAt ? <Check size={13} aria-hidden /> : <Clock3 size={13} aria-hidden />}
                  {report.resolvedAt ? "처리 완료" : "처리 대기"}
                </span>
                <span>{report.commentBody != null ? "댓글" : "게시글"}</span>
                <span>신고자 {report.reporter}</span>
                {report.resolvedAt && (
                  <time dateTime={report.resolvedAt}>{reportTime.format(new Date(report.resolvedAt))}</time>
                )}
              </div>
              <h3>{report.postTitle}</h3>
              {report.commentBody != null && (
                <p className="admin-report-reason">신고된 댓글 · {report.commentBody}</p>
              )}
              <p className="admin-report-reason">{report.reason}</p>
            </div>
            <div className="admin-row-actions">
              {report.postId ? (
                <Link className="admin-link" to={"/posts/" + report.postId}>
                  게시글 보기 <ArrowUpRight size={15} aria-hidden />
                </Link>
              ) : <span className="admin-row-note">삭제된 게시글</span>}
              {!report.resolvedAt && (
                <button className="primary" disabled={Boolean(busy)} onClick={() => void resolveReport(report.id)}>
                  <Check size={15} aria-hidden /> {busy === report.id ? "처리 중…" : "처리 완료로 표시"}
                </button>
              )}
            </div>
          </article>
        ))}
      </section>
    </AdminWorkspace>
  );
}
