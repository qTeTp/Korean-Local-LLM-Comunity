import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  useLocation,
  useMatch,
  useNavigate,
  useSearchParams,
} from "react-router";
import {
  Search,
  FlaskConical,
  MessageSquare,
  Cpu,
  Menu,
  X,
  Plus,
  ChevronRight,
  CheckCircle2,
  CircleHelp,
  ThumbsUp,
  Sparkles,
} from "lucide-react";
import {
  categories,
  initialPosts,
  news,
  reports,
  type NewsItem,
  type Post,
  type Report,
} from "./sample-data";
import {
  createPost,
  updatePost,
  getPost,
  listPosts,
  postsApiEnabled,
  type Category,
} from "./posts-api";
import { AccountForm, ModerationPanel, PostActivity } from "./community-panels";
import {
  change,
  errorMessage,
  getSession,
  postPath,
  type Session,
} from "./community-api";
import {
  CatalogPanel,
  ExperimentDetail,
  ExperimentForm,
  LabWorkspace,
  useLabData,
} from "./lab-panels";
import type { Experiment } from "./lab-api";
import { FeedAdmin, FeedDetail, PublishedFeed } from "./feed-panels";
import "./style.css";

const paths = {
  home: "/",
  community: "/community",
  lab: "/lab/compatibility",
  feed: "/feed",
} as const;

const reportFilters = [
  { field: "gpu", label: "GPU" },
  { field: "runtime", label: "실행 엔진" },
  { field: "os", label: "운영체제" },
  { field: "status", label: "실행 결과" },
] as const;

function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const category = useMatch("/community/:category")?.params.category ?? "";
  const id = useMatch("/posts/:id")?.params.id;
  const articleId = useMatch("/feed/:id")?.params.id;
  const experimentId = useMatch("/lab/experiments/:id")?.params.id;
  const [search, setSearch] = useSearchParams();
  const [menu, setMenu] = useState(false);
  const [modal, setModal] = useState<
    "" | "login" | "signup" | "write" | "experiment"
  >("");
  const [session, setSession] = useState<Session>();
  const [editingId, setEditingId] = useState<string>();
  const [deleteError, setDeleteError] = useState("");
  const [posts, setPosts] = useState(initialPosts);
  const [savedPosts, setSavedPosts] = useState<Post[]>([]);
  const [listError, setListError] = useState(false);
  const [detail, setDetail] = useState<{
    id: string;
    post: Post | null;
    failed?: true;
  }>();
  const [draftCategory, setDraftCategory] = useState<Category>("local-llm");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [toast, setToast] = useState("");
  const query = search.get("q") ?? "";
  const categoryName = Object.hasOwn(categories, category)
    ? categories[category as keyof typeof categories]
    : undefined;
  const displayedPosts = postsApiEnabled ? [...savedPosts, ...posts] : posts;
  const localPost = posts.find((post) => post.id === id);
  const remoteId = postsApiEnabled && !localPost ? id : undefined;
  const currentDetail = detail?.id === remoteId ? detail : undefined;
  const selected = localPost ?? currentDetail?.post;
  const ownsPost = Boolean(
    selected?.author && selected.author === session?.username,
  );
  const communityReturn =
    typeof location.state?.from === "string"
      ? location.state.from
      : paths.community;
  const pathname = location.pathname.replace(/\/+$/, "") || "/";
  const page =
    postsApiEnabled && pathname === "/admin/feed"
      ? "feed-admin"
      : postsApiEnabled && articleId
        ? "feed-detail"
        : postsApiEnabled && pathname === "/admin"
          ? "admin"
          : id
            ? "post"
            : pathname === paths.home
              ? "home"
              : pathname === "/lab" || pathname === paths.lab
                ? "lab"
                : postsApiEnabled &&
                    (pathname === "/lab/hardware" || pathname === "/lab/models")
                  ? "catalog"
                  : postsApiEnabled && pathname === "/my/devices"
                    ? "devices"
                    : postsApiEnabled && pathname === "/lab/experiments/new"
                      ? "experiment-form"
                      : postsApiEnabled && experimentId
                        ? "experiment-detail"
                        : pathname === paths.feed
                          ? "feed"
                          : pathname === paths.community || categoryName
                            ? "community"
                            : "missing";

  useEffect(() => {
    if (!postsApiEnabled) return;
    const request = new AbortController();
    getSession(request.signal)
      .then(setSession)
      .catch((error) => {
        if (!request.signal.aborted) setToast(errorMessage(error));
      });
    return () => request.abort();
  }, []);

  useEffect(() => {
    if (!postsApiEnabled || (page !== "home" && page !== "community")) return;
    const request = new AbortController();
    setListError(false);
    listPosts(request.signal)
      .then(setSavedPosts)
      .catch(() => {
        if (!request.signal.aborted) setListError(true);
      });
    return () => request.abort();
  }, [page]);

  useEffect(() => {
    if (!remoteId) return;
    const request = new AbortController();
    getPost(remoteId, request.signal)
      .then((post) => setDetail({ id: remoteId, post }))
      .catch(() => {
        if (!request.signal.aborted)
          setDetail({ id: remoteId, post: null, failed: true });
      });
    return () => request.abort();
  }, [remoteId]);

  useEffect(() => {
    window.scrollTo(0, 0);
    setDeleteError("");
    setMenu(false);
    setModal("");
  }, [location.pathname]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), 3000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  function go(destination: keyof typeof paths) {
    setMenu(false);
    navigate(paths[destination]);
  }

  function updateSearch(name: string, value: string) {
    const next = new URLSearchParams(search);
    if (value) next.set(name, value);
    else next.delete(name);
    setSearch(next, { replace: true });
  }

  function publishPreview() {
    const draft: Post = {
      id: "preview-" + (posts.length - initialPosts.length + 1),
      category: categories[draftCategory],
      title: title.trim(),
      desc: body.trim(),
      user: "나",
      time: "방금 전",
      likes: 0,
      comments: 0,
      tags: [],
      icon: "🙂",
    };
    setPosts((current) => [draft, ...current]);
    setTitle("");
    setBody("");
    setModal("");
    go("community");
    setToast("미리보기 글이 추가되었습니다.");
  }

  async function submitPost() {
    if (saving) return;
    setSaveError("");
    if (!title.trim() || !body.trim()) {
      setSaveError("제목과 내용을 입력해 주세요.");
      return;
    }
    if (!postsApiEnabled) {
      publishPreview();
      return;
    }
    setSaving(true);
    try {
      const post = editingId
        ? await updatePost(editingId, draftCategory, title.trim(), body.trim())
        : await createPost(draftCategory, title.trim(), body.trim());
      setDetail({ id: post.id, post });
      setTitle("");
      setBody("");
      setModal("");
      if (!editingId) navigate("/posts/" + post.id);
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "게시글을 저장하지 못했습니다.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function signOut() {
    try {
      await change("/api/logout", "POST");
      setSession(undefined);
      setModal("");
    } catch (error) {
      setToast(errorMessage(error));
    }
  }

  async function removePost(postId: string) {
    if (saving || !window.confirm("이 게시글과 댓글을 삭제할까요?")) return;
    setDeleteError("");
    setSaving(true);
    try {
      await change(postPath(postId), "DELETE");
      setDetail(undefined);
      navigate(communityReturn);
    } catch (error) {
      setDeleteError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  const notice = setToast;
  const terms = query.toLowerCase().trim().split(/\s+/);
  const matches = (text: string) =>
    terms.every((term) => text.toLowerCase().includes(term));
  const visible = displayedPosts.filter(
    (post) =>
      (!categoryName || post.category === categoryName) &&
      matches([post.title, post.desc, post.category, ...post.tags].join(" ")),
  );
  const labReports = useLabData<Experiment[]>(
    postsApiEnabled && (page === "lab" || page === "home")
      ? "experiments"
      : undefined,
  );
  const availableReports = postsApiEnabled
    ? (labReports?.data ?? []).map(
        (item): Report => ({
          id: item.id,
          gpu: item.gpu,
          model: item.model,
          quant: item.quantization,
          runtime: item.runtime,
          os: item.os,
          speed: item.tokensPerSecond?.toString() ?? null,
          status: item.outcome === "SUCCESS" ? "실행 성공" : "실행 실패",
          experiment: item,
        }),
      )
    : reports;
  const filters = postsApiEnabled
    ? [...reportFilters, { field: "model" as const, label: "모델" }]
    : reportFilters;
  const shownReports = availableReports.filter(
    (report) =>
      matches(
        [
          report.gpu,
          report.model,
          report.runtime,
          report.os,
          report.quant,
          report.status,
          report.experiment?.connection,
          report.experiment?.modelRevision,
          report.experiment?.runtimeVersion,
          report.experiment?.driverVersion,
        ].join(" "),
      ) &&
      filters.every(
        ({ field }) =>
          !search.get(field) || search.get(field) === report[field],
      ),
  );

  return (
    <>
      <div className="demo">
        {postsApiEnabled
          ? "개발 버전입니다. 커뮤니티 글과 LAB 제보를 저장하고 발행한 소식을 볼 수 있습니다."
          : "미리보기 버전입니다. 표시된 글과 실험 결과는 예시 데이터입니다."}
      </div>
      <header>
        <div className="header-inner">
          <button className="brand" onClick={() => go("home")}>
            <span className="brand-icon">
              <span>✳</span>
            </span>
            <span>
              local<span className="brand-light">ai</span>
              <b>lab</b>
            </span>
          </button>
          <nav className={menu ? "open" : ""}>
            <button
              className={page === "community" ? "active" : ""}
              onClick={() => go("community")}
            >
              커뮤니티
            </button>
            <button
              className={page === "lab" ? "active" : ""}
              onClick={() => go("lab")}
            >
              LAB
            </button>
            <button
              className={page === "feed" ? "active" : ""}
              onClick={() => go("feed")}
            >
              소식
            </button>
          </nav>
          <div
            className={
              postsApiEnabled ? "header-right account-enabled" : "header-right"
            }
          >
            <button
              className="search-icon"
              aria-label="검색"
              onClick={() => {
                go("community");
                setTimeout(
                  () =>
                    document
                      .querySelector<HTMLInputElement>(".search-input")
                      ?.focus(),
                  50,
                );
              }}
            >
              <Search size={19} />
            </button>
            {session?.username ? (
              <>
                {session.admin && (
                  <Link to="/admin" className="text-link">
                    신고 관리
                  </Link>
                )}
                <button className="signup" onClick={signOut}>
                  로그아웃
                </button>
              </>
            ) : (
              <>
                <button className="login" onClick={() => setModal("login")}>
                  로그인
                </button>
                <button
                  className="signup"
                  onClick={() => setModal(postsApiEnabled ? "signup" : "login")}
                >
                  {postsApiEnabled ? "회원가입" : "시작하기"}
                </button>
              </>
            )}
            <button
              className="mobile-menu"
              aria-label="메뉴 열기"
              onClick={() => setMenu(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      {page === "home" && (
        <>
          <section className="hero">
            <div className="hero-inner">
              <div className="hero-copy">
                <div className="eyebrow">
                  <span className="live-dot"></span> LOCAL AI COMMUNITY{" "}
                  <span className="pill">BETA</span>
                </div>
                <h1>
                  혼자 돌리는 AI,
                  <br />
                  <span>함께 더 멀리.</span>
                </h1>
                <p>
                  내 컴퓨터에서 시작하는 AI 실험.
                  <br />
                  경험을 나누고, 함께 답을 찾아보세요.
                </p>
                <div className="hero-actions">
                  <button className="primary" onClick={() => go("community")}>
                    커뮤니티 둘러보기 <ChevronRight size={17} />
                  </button>
                  <button className="outline" onClick={() => go("lab")}>
                    실험 결과 탐색하기
                  </button>
                </div>
              </div>
              <div className="hero-visual" aria-hidden="true">
                <div className="orbit orbit-one"></div>
                <div className="orbit orbit-two"></div>
                <div className="visual-chip">
                  <span>✳</span>
                  <small>LOCAL AI</small>
                </div>
                <div className="float-card card-one">
                  <Cpu size={17} />
                  <span>
                    GPU <strong>16 GB</strong>
                  </span>
                </div>
                <div className="float-card card-two">
                  <span className="green-dot"></span>
                  <span>
                    모델 실행 <strong>성공!</strong>
                  </span>
                </div>
                <div className="spark s1">✦</div>
                <div className="spark s2">✳</div>
                <div className="spark s3">✧</div>
              </div>
            </div>
          </section>
        </>
      )}
      <main>
        {page === "home" && (
          <>
            <div className="section-head">
              <div>
                <div className="section-kicker">
                  COMMUNITY <span>✳</span>
                </div>
                <h2>지금 커뮤니티에서는</h2>
                <p>궁금한 것을 묻고, 나만의 발견을 나눠보세요.</p>
              </div>
              <button className="text-link" onClick={() => go("community")}>
                전체 게시글 <ChevronRight size={16} />
              </button>
            </div>
            <div className="home-grid">
              <div className="panel post-panel">
                <div className="panel-head">
                  <div>
                    <span className="orange-icon">✳</span> 인기 있는 이야기
                  </div>
                  <span className="subtle">최근 업데이트</span>
                </div>
                <PostList posts={displayedPosts.slice(0, 4)} />
              </div>
              <aside>
                <div className="side-card">
                  <div className="side-title">
                    <span className="side-icon purple">
                      <FlaskConical size={18} />
                    </span>
                    <div>
                      <strong>내 환경에서 될까?</strong>
                      <p>비슷한 환경의 실험 결과를 찾아보세요.</p>
                    </div>
                  </div>
                  <button className="side-action" onClick={() => go("lab")}>
                    호환성 사례 찾아보기 <ChevronRight size={16} />
                  </button>
                </div>
                <div className="side-card topics">
                  <div className="side-heading">
                    인기 있는 주제 <span>✦</span>
                  </div>
                  <div className="tag-cloud">
                    {[
                      "Ollama",
                      "RTX 3060",
                      "로컬 LLM",
                      "ComfyUI",
                      "eGPU",
                      "양자화",
                    ].map((t) => (
                      <button
                        key={t}
                        onClick={() => {
                          navigate(
                            "/community?" + new URLSearchParams({ q: t }),
                          );
                        }}
                      >
                        #{t}
                      </button>
                    ))}
                  </div>
                </div>
              </aside>
            </div>
            <div className="section-head second">
              <div>
                <div className="section-kicker">
                  LOCAL AI LAB <span>✳</span>
                </div>
                <h2>다른 사람들의 실험실</h2>
                <p>어떤 환경에서 어떤 모델을 실행했는지 살펴보세요.</p>
              </div>
              <button className="text-link" onClick={() => go("lab")}>
                실험 결과 전체보기 <ChevronRight size={16} />
              </button>
            </div>
            <ReportCards items={availableReports.slice(0, 4)} />
            {labReports?.error && <p role="alert">{labReports.error}</p>}
            {postsApiEnabled && labReports?.data?.length === 0 && (
              <p className="empty">아직 등록된 실행 사례가 없습니다.</p>
            )}
            <div className="section-head second">
              <div>
                <div className="section-kicker">
                  THE FEED <span>✳</span>
                </div>
                <h2>놓치지 말아야 할 소식</h2>
                <p>로컬 AI 생태계의 새로운 소식을 만나보세요.</p>
              </div>
              <button className="text-link" onClick={() => go("feed")}>
                소식 전체보기 <ChevronRight size={16} />
              </button>
            </div>
            {postsApiEnabled ? (
              <PublishedFeed limit={3} />
            ) : (
              <News items={news} />
            )}
          </>
        )}
        {page === "community" && (
          <>
            <div className="page-heading">
              <div className="section-kicker">
                COMMUNITY <span>✳</span>
              </div>
              <h1>함께 나누는 이야기</h1>
              <p>질문부터 작은 발견까지, 로컬 AI에 대한 모든 이야기.</p>
              <button
                className="primary write"
                onClick={() => {
                  if (postsApiEnabled && !session?.username) {
                    setModal("login");
                    return;
                  }
                  if (editingId) {
                    setTitle("");
                    setBody("");
                  }
                  setEditingId(undefined);
                  setSaveError("");
                  setDraftCategory(
                    categoryName ? (category as Category) : "local-llm",
                  );
                  setModal("write");
                }}
              >
                <Plus size={18} /> 글쓰기
              </button>
            </div>
            <div className="toolbar">
              <div className="tabs">
                {[["", "전체"], ...Object.entries(categories)].map(
                  ([slug, label]) => (
                    <Link
                      key={slug}
                      className={category === slug ? "selected" : undefined}
                      aria-current={category === slug ? "page" : undefined}
                      to={{
                        pathname: slug ? "/community/" + slug : "/community",
                        search: location.search,
                      }}
                    >
                      {label}
                    </Link>
                  ),
                )}
              </div>
              <label className="search-box">
                <Search size={17} />
                <input
                  className="search-input"
                  aria-label="게시글 검색"
                  placeholder="게시글 검색"
                  value={query}
                  onChange={(e) => updateSearch("q", e.target.value)}
                />
              </label>
            </div>
            <div className="panel">
              <div className="panel-head">
                <div>
                  전체 이야기 <span className="count">{visible.length}</span>
                </div>
                <span className="subtle">최신순</span>
              </div>
              {listError && (
                <p role="alert" className="empty">
                  저장된 게시글을 불러오지 못했습니다.
                </p>
              )}
              <PostList posts={visible} />
              {!visible.length && (
                <div className="empty">
                  검색 결과가 없습니다. 다른 검색어를 입력해 보세요.
                </div>
              )}
            </div>
          </>
        )}
        {page === "lab" && (
          <>
            <div className="page-heading lab-heading">
              <div className="section-kicker">
                LOCAL AI LAB <span>✳</span>
              </div>
              <h1>내 환경에서, 어디까지?</h1>
              <p>
                다른 사용자의 실험을 살펴보고 나에게 맞는 조합을 찾아보세요.
              </p>
              <button
                className="primary write"
                onClick={() => {
                  if (postsApiEnabled) navigate("/lab/experiments/new");
                  else setModal("experiment");
                }}
              >
                <Plus size={18} /> 실험 기록하기
              </button>
            </div>
            {postsApiEnabled && (
              <div className="community-buttons">
                <Link to="/lab/hardware" className="outline">
                  GPU 카탈로그
                </Link>
                <Link to="/lab/models" className="outline">
                  모델 카탈로그
                </Link>
                <Link to="/my/devices" className="outline">
                  내 장치와 실행 환경
                </Link>
              </div>
            )}
            <div className="lab-banner">
              <div className="banner-icon">
                <FlaskConical />
              </div>
              <div>
                <strong>경험이 모이면, 더 좋은 답이 됩니다.</strong>
                <p>모델과 하드웨어 조합의 실행 성공과 실패를 함께 기록해요.</p>
              </div>
              <span>✳</span>
            </div>
            <div className="lab-search">
              <label className="search-box">
                <Search size={19} />
                <input
                  className="search-input"
                  aria-label="실행 사례 검색"
                  placeholder="GPU, 모델, 실행 엔진으로 검색해 보세요"
                  value={query}
                  onChange={(e) => updateSearch("q", e.target.value)}
                />
              </label>
            </div>
            <div className="report-filters">
              {filters.map(({ field, label }) => (
                <label className="field" key={field}>
                  {label}
                  <select
                    aria-label={label}
                    value={search.get(field) ?? ""}
                    onChange={(event) =>
                      updateSearch(field, event.target.value)
                    }
                  >
                    <option value="">전체</option>
                    {[
                      ...new Set([
                        ...availableReports.map((report) => report[field]),
                        ...((search.get(field) ?? "")
                          ? [search.get(field)!]
                          : []),
                      ]),
                    ].map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <div className="result-heading">
              <div>
                <h2>
                  실행 사례 <span className="count">{shownReports.length}</span>
                </h2>
                <p>
                  {postsApiEnabled
                    ? "사용자 제보 · 측정 조건에 따라 결과가 달라질 수 있습니다."
                    : "사용자 제보 예시 · 측정 조건에 따라 결과가 달라질 수 있습니다."}
                </p>
              </div>
              <span className="sample-badge">
                {postsApiEnabled ? "사용자 제보" : "샘플 데이터"}
              </span>
            </div>
            <ReportCards items={shownReports} />
            {labReports?.error && (
              <p role="alert" className="empty">
                {labReports.error}
              </p>
            )}
            {postsApiEnabled && !labReports && (
              <p role="status" className="empty">
                실행 사례를 불러오는 중입니다.
              </p>
            )}
            {!shownReports.length && (!postsApiEnabled || labReports?.data) && (
              <div className="empty">일치하는 실행 사례가 없습니다.</div>
            )}
            <div className="info-note">
              <CircleHelp size={19} />
              <div>
                <strong>결과를 읽을 때 참고해 주세요</strong>
                <p>
                  {postsApiEnabled
                    ? "사용자가 직접 제출한 미검증 결과입니다. 비교할 때 모델 변형과 실행·측정 조건을 함께 확인해 주세요."
                    : "이 사례들은 사용자 제보를 가정한 예시입니다. 실행 환경과 측정 조건에 따라 결과가 다르며, 호환성을 보장하지 않습니다."}
                </p>
              </div>
            </div>
          </>
        )}
        {page === "catalog" && (
          <CatalogPanel
            key={pathname}
            kind={pathname === "/lab/hardware" ? "hardware" : "models"}
          />
        )}
        {page === "experiment-detail" && experimentId && (
          <ExperimentDetail key={experimentId} id={experimentId} />
        )}
        {(page === "devices" || page === "experiment-form") &&
          (session?.username ? (
            page === "devices" ? (
              <LabWorkspace key={session.username} />
            ) : (
              <ExperimentForm
                key={session.username}
                onCreated={(id) => navigate("/lab/experiments/" + id)}
              />
            )
          ) : (
            <section className="empty">
              <p>장치와 실행 결과를 등록하려면 로그인해 주세요.</p>
              <button className="primary" onClick={() => setModal("login")}>
                로그인
              </button>
            </section>
          ))}
        {page === "feed" && (
          <>
            <div className="page-heading">
              <div className="section-kicker">
                THE FEED <span>✳</span>
              </div>
              <h1>로컬 AI 소식</h1>
              <p>새로운 모델과 도구, 알아두면 좋은 소식들을 모았습니다.</p>
            </div>
            {!postsApiEnabled && (
              <div className="info-note">
                <Sparkles size={19} />
                <div>
                  <strong>소식 피드 미리보기</strong>
                  <p>
                    아래 내용은 화면 구성을 위한 예시입니다. 자동 수집 및 관리자
                    승인 기능은 아직 연결되지 않았습니다.
                  </p>
                </div>
              </div>
            )}
            {session?.admin && (
              <p>
                <Link to="/admin/feed">소식 편집</Link>
              </p>
            )}
            {postsApiEnabled ? <PublishedFeed /> : <News items={news} />}
          </>
        )}
        {page === "feed-detail" && articleId && (
          <FeedDetail key={articleId} id={articleId} />
        )}
        {page === "post" &&
          (selected ? (
            <article className="panel post-detail">
              <Link to={communityReturn}>← 게시글 목록</Link>
              <header>
                <span className="category">{selected.category}</span>
                <h1>{selected.title}</h1>
                <p className="dialog-meta">
                  {selected.icon} {selected.user} · {selected.time}
                </p>
              </header>
              <p className="dialog-body">{selected.desc}</p>
              <div className="tags">
                {selected.tags.map((tag) => (
                  <span key={tag}>#{tag}</span>
                ))}
              </div>
              {ownsPost && (
                <div className="community-buttons">
                  <button
                    className="outline"
                    disabled={saving}
                    onClick={() => {
                      const postCategory = Object.entries(categories).find(
                        ([, name]) => name === selected.category,
                      );
                      setDraftCategory(
                        (postCategory?.[0] ?? "local-llm") as Category,
                      );
                      setEditingId(selected.id);
                      setTitle(selected.title);
                      setBody(selected.desc);
                      setSaveError("");
                      setModal("write");
                    }}
                  >
                    글 수정
                  </button>
                  <button
                    className="outline"
                    disabled={saving}
                    onClick={() => removePost(selected.id)}
                  >
                    글 삭제
                  </button>
                </div>
              )}
              {deleteError && <p role="alert">{deleteError}</p>}
              {remoteId && (
                <PostActivity
                  key={remoteId + ":" + (session?.username ?? "")}
                  id={remoteId}
                  username={session?.username ?? null}
                  onLogin={() => setModal("login")}
                />
              )}
            </article>
          ) : remoteId && !currentDetail ? (
            <p role="status" className="empty">
              게시글을 불러오는 중입니다.
            </p>
          ) : (
            <MissingPage
              message={
                currentDetail?.failed
                  ? "게시글을 불러오지 못했습니다."
                  : "게시글을 찾을 수 없습니다."
              }
            />
          ))}
        {page === "feed-admin" &&
          (session?.admin ? (
            <FeedAdmin />
          ) : (
            <MissingPage message="소식 편집은 관리자만 이용할 수 있습니다." />
          ))}
        {page === "admin" &&
          (session?.admin ? (
            <>
              <p>
                <Link to="/admin/feed">소식 편집</Link>
              </p>
              <ModerationPanel />
            </>
          ) : (
            <MissingPage message="신고 관리는 관리자만 이용할 수 있습니다." />
          ))}
        {page === "missing" && (
          <MissingPage message="페이지를 찾을 수 없습니다." />
        )}
      </main>
      <footer>
        <div className="footer-inner">
          <div>
            <div className="footer-brand">✳ &nbsp; localailab</div>
            <p>로컬에서 시작해, 함께 성장하는 AI 커뮤니티.</p>
          </div>
          <div className="footer-links">
            <button onClick={() => go("community")}>커뮤니티</button>
            <button onClick={() => go("lab")}>LAB</button>
            <button onClick={() => go("feed")}>소식</button>
          </div>
        </div>
        <div className="footer-bottom">
          © 2026 Local AI Lab. Made for curious minds.{" "}
          <span>함께 실험하고, 함께 성장해요 ✳</span>
        </div>
      </footer>
      {modal && (
        <div className="overlay" onClick={() => !saving && setModal("")}>
          <div className="dialog" onClick={(e) => e.stopPropagation()}>
            <button
              className="close"
              aria-label="닫기"
              disabled={saving}
              onClick={() => setModal("")}
            >
              <X />
            </button>
            {postsApiEnabled && (modal === "login" || modal === "signup") ? (
              <AccountForm
                key={modal}
                startRegister={modal === "signup"}
                onLogin={(account) => {
                  setSession(account);
                  setModal("");
                }}
              />
            ) : modal === "login" ? (
              <>
                <div className="modal-icon">✳</div>
                <h2>Local AI Lab에 오신 걸 환영해요</h2>
                <p className="modal-desc">
                  함께 질문하고, 실험하고, 발견을 나눠요.
                </p>
                <div className="info-note compact">
                  로그인과 회원가입은 백엔드 연결 후 사용할 수 있습니다.
                </div>
                <button className="primary full" onClick={() => setModal("")}>
                  확인
                </button>
              </>
            ) : modal === "write" ? (
              <>
                <div className="section-kicker">
                  NEW POST <span>✳</span>
                </div>
                <h2>{editingId ? "게시글 수정" : "새로운 이야기"}</h2>
                <p className="modal-desc">
                  커뮤니티에 공유할 이야기를 작성해 주세요.
                </p>
                <label className="field">
                  카테고리
                  <select
                    value={draftCategory}
                    disabled={saving}
                    onChange={(event) =>
                      setDraftCategory(event.target.value as Category)
                    }
                  >
                    {Object.entries(categories).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  제목
                  <input
                    value={title}
                    disabled={saving}
                    maxLength={120}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="제목을 입력해 주세요"
                  />
                </label>
                <label className="field">
                  내용
                  <textarea
                    value={body}
                    disabled={saving}
                    maxLength={10000}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="어떤 이야기를 나누고 싶으신가요?"
                  />
                </label>
                <p className="form-note">
                  {postsApiEnabled
                    ? "등록한 글은 이 환경에서 접속한 사람이 읽을 수 있습니다."
                    : "미리보기에서는 현재 화면에만 글이 추가됩니다."}
                </p>
                {saveError && (
                  <p role="alert" className="form-note">
                    {saveError}
                  </p>
                )}
                <button
                  className="primary full"
                  disabled={saving}
                  onClick={submitPost}
                >
                  {saving
                    ? "저장 중…"
                    : postsApiEnabled
                      ? editingId
                        ? "수정 저장"
                        : "게시글 등록"
                      : "게시글 미리보기"}
                </button>
              </>
            ) : (
              <>
                <div className="section-kicker">
                  NEW EXPERIMENT <span>✳</span>
                </div>
                <h2>나의 실험 기록하기</h2>
                <p className="modal-desc">
                  실험 조건과 결과를 기록하는 화면의 미리보기입니다.
                </p>
                <label className="field">
                  GPU
                  <input placeholder="예: RTX 4060 Ti 16GB" />
                </label>
                <label className="field">
                  모델
                  <input placeholder="예: Qwen 2.5 14B" />
                </label>
                <label className="field">
                  실행 결과
                  <select>
                    <option>실행 성공</option>
                    <option>실행 실패</option>
                  </select>
                </label>
                <button
                  className="primary full"
                  onClick={() => {
                    setModal("");
                    notice("실험 저장은 백엔드 연결 후 사용할 수 있습니다.");
                  }}
                >
                  기록하기
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}
function PostList({ posts }: { posts: Post[] }) {
  const location = useLocation();
  const from = location.pathname.startsWith("/community")
    ? location.pathname + location.search
    : "/community";
  return (
    <div>
      {posts.map((p) => (
        <Link
          className="post"
          key={p.id}
          to={"/posts/" + p.id}
          state={{ from }}
        >
          <div className="avatar">{p.icon}</div>
          <div className="post-content">
            <div className="post-top">
              <span className="category">{p.category}</span>
              <span className="post-time">{p.time}</span>
            </div>
            <h3>{p.title}</h3>
            <p>{p.desc}</p>
            <div className="post-bottom">
              <span>{p.user}</span>
              <span className="dot">·</span>
              {p.tags.slice(0, 2).map((t) => (
                <span className="mini-tag" key={t}>
                  #{t}
                </span>
              ))}
            </div>
          </div>
          <div className="post-metrics">
            <span>
              <ThumbsUp size={14} /> {p.likes}
            </span>
            <span>
              <MessageSquare size={14} /> {p.comments}
            </span>
          </div>
        </Link>
      ))}
    </div>
  );
}
function ReportCards({ items }: { items: Report[] }) {
  return (
    <div className="reports">
      {items.map((r) => (
        <div className="report" key={r.id}>
          <div className="report-top">
            <span className="report-icon">
              <Cpu size={18} />
            </span>
            <span className={r.status === "실행 실패" ? "failed" : "success"}>
              {r.status === "실행 실패" ? (
                <CircleHelp size={14} />
              ) : (
                <CheckCircle2 size={14} />
              )}{" "}
              {r.status}
            </span>
          </div>
          <h3>
            {r.experiment ? (
              <Link to={"/lab/experiments/" + r.id}>{r.model}</Link>
            ) : (
              r.model
            )}
          </h3>
          <p>
            {r.quant} <span>·</span> {r.runtime} {r.experiment?.runtimeVersion}
          </p>
          <div className="report-divider" />
          <div className="report-spec">
            <span>GPU</span>
            <strong>{r.gpu}</strong>
          </div>
          <div className="report-spec">
            <span>운영체제</span>
            <strong>{r.os}</strong>
          </div>
          <div className="report-footer">
            <span>
              {r.speed === null ? (
                "생성 속도 미측정"
              ) : (
                <>
                  생성 속도 <b>{r.speed}</b> tokens/s
                </>
              )}
            </span>
            <span>{r.experiment ? "미검증 제보" : "제보 예시"}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
function News({ items }: { items: NewsItem[] }) {
  return (
    <div className="news-grid">
      {items.map((n, i) => (
        <div className="news-card" key={n.title}>
          <div className={"news-icon n" + i}>
            {i === 0 ? "✳" : i === 1 ? "⌘" : "⌁"}
          </div>
          <div>
            <span className="news-type">{n.type}</span>
            <h3>{n.title}</h3>
            <p>
              {n.source} <span>·</span> {n.time} <span>·</span> 예시
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
function MissingPage({ message }: { message: string }) {
  return (
    <div className="empty">
      <h1>{message}</h1>
      <Link to="/community">커뮤니티로 이동</Link>
    </div>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing app root");
createRoot(root).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
