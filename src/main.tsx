import { useEffect, useRef, useState } from "react";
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
  MessageSquare,
  Cpu,
  Menu,
  X,
  Plus,
  ChevronRight,
  CheckCircle2,
  CircleHelp,
  ThumbsUp,
  Terminal,
  ArrowRight,
  Gauge,
  Newspaper,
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
  recordPostView,
  postsApiEnabled,
  type Category,
} from "./posts-api";
import { AccountForm, ModerationPanel, PostActivity, ProfilePanel } from "./community-panels";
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
  PostLabFields,
  useLabData,
} from "./lab-panels";
import type { Experiment, PostLabSelection } from "./lab-api";
import { FeedAdmin, FeedDetail, PublishedFeed } from "./feed-panels";
import { benchmarkPath } from "./webgpu-benchmark";
import { WebGpuBenchmarkPanel } from "./webgpu-benchmark-panel";
import "./style.css";

const paths = {
  home: "/",
  community: "/community",
  lab: "/lab/compatibility",
  feed: "/feed",
} as const;

const mainNavigation = [
  { to: paths.community, label: "커뮤니티", icon: MessageSquare },
  { to: paths.lab, label: "LAB", icon: Cpu },
  { to: paths.feed, label: "소식", icon: Newspaper },
] as const;

const viewCountFormat = new Intl.NumberFormat("ko-KR");
const emptyLabSelection: PostLabSelection = { gpuId: null, modelId: null, experimentId: null };

const categorySlugs = new Map(
  Object.entries(categories).map(([slug, label]) => [label, slug as Category]),
);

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
  const menuButton = useRef<HTMLButtonElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const communitySearch = useRef<HTMLInputElement>(null);
  const labSearch = useRef<HTMLInputElement>(null);
  const focusSearchOnArrival = useRef(false);
  const dialog = useRef<HTMLDivElement>(null);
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
  const [draftLab, setDraftLab] = useState(emptyLabSelection);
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
  const viewedPostId = session && currentDetail?.post ? remoteId : undefined;
  const ownsPost = Boolean(
    selected?.author && selected.author === session?.username,
  );
  const communityReturn =
    typeof location.state?.from === "string"
      ? location.state.from
      : paths.community;
  const pathname = location.pathname.replace(/\/+$/, "") || "/";
  const page =
    pathname === benchmarkPath
      ? "benchmark"
      : postsApiEnabled && pathname === "/admin/feed"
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
                  : postsApiEnabled && pathname === "/my/profile"
                    ? "profile"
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
    if (!viewedPostId) return;
    let active = true;
    recordPostView(viewedPostId)
      .then((views) => {
        if (active) {
          setDetail((latest) => latest?.id === viewedPostId && latest.post
            ? { ...latest, post: { ...latest.post, views } }
            : latest);
        }
      })
      .catch(() => { /* Keep the count from the last successful read. */ });
    return () => { active = false; };
  }, [viewedPostId]);

  useEffect(() => {
    window.scrollTo(0, 0);
    setDeleteError("");
    setMenu(false);
    setModal("");
  }, [location.pathname]);

  useEffect(() => {
    if (page === "community" && focusSearchOnArrival.current) {
      focusSearchOnArrival.current = false;
      communitySearch.current?.focus();
    }
  }, [page]);

  useEffect(() => {
    if (menu) navigation.current?.querySelector("a")?.focus();
  }, [menu]);

  useEffect(() => {
    const element = dialog.current;
    if (!modal || !element) return;
    const opener = document.activeElement;
    (element.querySelector<HTMLElement>("input:not([type=hidden]), textarea") ?? element).focus();
    return () => {
      if (opener instanceof HTMLElement && opener !== document.body && opener.getClientRects().length) {
        opener.focus();
      } else if (menuButton.current?.getClientRects().length) {
        menuButton.current.focus();
      }
    };
  }, [modal]);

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
        ? await updatePost(editingId, draftCategory, title.trim(), body.trim(), draftLab)
        : await createPost(draftCategory, title.trim(), body.trim(), draftLab);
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
      <a className="skip-link" href="#main-content">본문으로 건너뛰기</a>
      <header onKeyDown={(event) => {
        if (event.key === "Escape" && menu) {
          setMenu(false);
          menuButton.current?.focus();
        }
      }}>
        <div className="header-inner">
          <Link className="brand" to={paths.home} onClick={() => setMenu(false)}>
            <span className="brand-icon" aria-hidden="true"><Terminal size={17} /></span>
            <span>Local AI Lab</span>
          </Link>
          <nav ref={navigation} id="site-navigation" aria-label="주 메뉴" className={menu ? "open" : undefined}>
            {mainNavigation.map(({ to, label, icon: Icon }) => {
              const section = to === paths.lab ? "/lab" : to;
              const active = pathname === section || pathname.startsWith(section + "/")
                || (to === paths.community && page === "post")
                || (to === paths.lab && page === "devices");
              return (
                <Link key={to} to={to} onClick={() => setMenu(false)}
                  aria-current={active ? (pathname === to ? "page" : "location") : undefined}>
                  <Icon size={16} aria-hidden="true" /> {label}
                </Link>
              );
            })}
            <div className="mobile-account">
              {session?.username ? (
                <>
                  <Link to="/my/profile" onClick={() => setMenu(false)}>내 프로필</Link>
                  {session.admin && <Link to="/admin" onClick={() => setMenu(false)}>신고 관리</Link>}
                  <button type="button" onClick={() => { setMenu(false); void signOut(); }}>로그아웃</button>
                </>
              ) : (
                <>
                  <button type="button" onClick={() => { setMenu(false); setModal("login"); }}>로그인</button>
                  {postsApiEnabled && (
                    <button type="button" onClick={() => { setMenu(false); setModal("signup"); }}>회원가입</button>
                  )}
                </>
              )}
            </div>
          </nav>
          <div className="header-right">
            <button className="search-icon" aria-label="게시글 검색으로 이동" onClick={() => {
              setMenu(false);
              if (page === "community") communitySearch.current?.focus();
              else {
                focusSearchOnArrival.current = true;
                navigate(paths.community);
              }
            }}>
              <Search size={19} aria-hidden="true" />
            </button>
            {session?.username ? (
              <>
                <Link to="/my/profile" className="text-link desktop-account">내 프로필</Link>
                {session.admin && <Link to="/admin" className="text-link desktop-account">신고 관리</Link>}
                <button className="signup desktop-account" onClick={signOut}>로그아웃</button>
              </>
            ) : (
              <>
                <button className="login desktop-account" onClick={() => setModal("login")}>로그인</button>
                <button className="signup desktop-account" onClick={() => setModal(postsApiEnabled ? "signup" : "login")}>
                  {postsApiEnabled ? "회원가입" : "시작하기"}
                </button>
              </>
            )}
            <button ref={menuButton} className="mobile-menu"
              aria-label={menu ? "메뉴 닫기" : "메뉴 열기"}
              aria-expanded={menu} aria-controls="site-navigation" onClick={() => setMenu(!menu)}>
              {menu ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className={page === "home" ? "home" : undefined}>
        {page === "home" && (
          <>
            <section className="home-intro" aria-labelledby="home-heading">
              <div className="home-intro-content">
                <h1 id="home-heading">로컬 AI 커뮤니티</h1>
                <p>GPU별 실행 사례를 찾고, 써본 사람들과 경험을 나눠보세요.</p>
                <form className="home-search" onSubmit={(event) => {
                  event.preventDefault();
                  const fields = new FormData(event.currentTarget);
                  const keyword = String(fields.get("q") ?? "").trim();
                  const target = fields.get("scope") === "lab" ? paths.lab : paths.community;
                  navigate(keyword ? target + "?" + new URLSearchParams({ q: keyword }) : target);
                }}>
                  <select name="scope" aria-label="검색 범위">
                    <option value="community">게시글</option>
                    <option value="lab">실행 사례</option>
                  </select>
                  <label className="search-box">
                    <Search size={18} aria-hidden="true" />
                    <input type="search" name="q" aria-label="검색어" placeholder="예: Ollama, RTX 3060" />
                  </label>
                  <button className="primary" type="submit">검색</button>
                </form>
              </div>
              <section className="home-lab" aria-labelledby="home-lab-heading">
                <h2 id="home-lab-heading"><Cpu size={18} aria-hidden="true" /> 호환성 LAB</h2>
                <ul className="home-lab-links">
                  <li><Link to={paths.lab}>GPU·모델 실행 사례 <ArrowRight size={16} aria-hidden="true" /></Link></li>
                  <li><Link to={benchmarkPath}>WebGPU 벤치마크 <Gauge size={17} aria-hidden="true" /></Link></li>
                  {postsApiEnabled && (
                    <li className="home-catalog-links">
                      <Link to="/lab/hardware">GPU 카탈로그</Link>
                      <Link to="/lab/models">모델 카탈로그</Link>
                    </li>
                  )}
                </ul>
              </section>
            </section>
            <div className="home-grid">
              <section className="panel home-posts" data-section="community">
                <div className="panel-head">
                  <h2>최근 게시글</h2>
                  <Link className="text-link" to={paths.community}>
                    전체 게시글 <ChevronRight size={14} />
                  </Link>
                </div>
                <PostList posts={displayedPosts.slice(0, 6)} />
              </section>
              <aside aria-label="소식과 주제 검색">
                <section className="panel home-section home-news" data-section="feed">
                  <div className="panel-head">
                    <h2>최신 소식</h2>
                    <Link className="text-link" to={paths.feed}>
                      전체 소식 <ChevronRight size={14} aria-hidden="true" />
                    </Link>
                  </div>
                  {postsApiEnabled ? <PublishedFeed limit={3} /> : <News items={news.slice(0, 3)} />}
                </section>
                <section className="panel">
                  <div className="panel-head">
                    <h2>주제별 검색</h2>
                  </div>
                  <div className="tag-cloud">
                    {[
                      "Ollama",
                      "RTX 3060",
                      "로컬 LLM",
                      "ComfyUI",
                      "eGPU",
                      "양자화",
                    ].map((topic) => (
                      <Link
                        key={topic}
                        to={"/community?" + new URLSearchParams({ q: topic })}
                      >
                        #{topic}
                      </Link>
                    ))}
                  </div>
                </section>
              </aside>
            </div>
            <section className="panel home-section" data-section="lab">
              <div className="panel-head">
                <h2>최근 실행 사례</h2>
                <Link className="text-link" to={paths.lab}>
                  전체 실행 사례 <ChevronRight size={14} />
                </Link>
              </div>
              {availableReports.length > 0 && (
                <ReportCards items={availableReports.slice(0, 3)} />
              )}
              {labReports?.error && (
                <p className="empty" role="alert">
                  {labReports.error}
                </p>
              )}
              {postsApiEnabled && labReports?.data?.length === 0 && (
                <p className="empty">아직 등록된 실행 사례가 없습니다.</p>
              )}
              {postsApiEnabled && !labReports && (
                <p className="empty" role="status">
                  실행 사례를 불러오는 중입니다.
                </p>
              )}
            </section>
          </>
        )}
        {page === "community" && (
          <>
            <div className="page-heading">
              <h1>{categoryName ?? "커뮤니티"}</h1>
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
                  setDraftLab(emptyLabSelection);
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
            <div className="toolbar community-toolbar">
              <div className="tabs" role="group" aria-label="게시판 분류">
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
                  ref={communitySearch}
                  type="search"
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
                  게시글 <span className="count">{visible.length}건</span>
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
                  <p>{query ? "검색 결과가 없습니다." : "등록된 게시글이 없습니다."}</p>
                  {query && <button className="outline" onClick={() => {
                    updateSearch("q", "");
                    communitySearch.current?.focus();
                  }}>검색어 지우기</button>}
                </div>
              )}
            </div>
          </>
        )}
        {page === "lab" && (
          <>
            <div className="page-heading lab-heading">
              <h1>GPU·모델 호환성</h1>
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
            <div className="community-buttons">
              <Link to={benchmarkPath} className="outline">
                WebGPU 벤치마크
              </Link>
              {postsApiEnabled && (
                <>
                  <Link to="/lab/hardware" className="outline">
                    GPU 카탈로그
                  </Link>
                  <Link to="/lab/models" className="outline">
                    모델 카탈로그
                  </Link>
                  <Link to="/my/devices" className="outline">
                    내 장치와 실행 환경
                  </Link>
                </>
              )}
            </div>
            <section className="panel lab-discovery" aria-label="실행 사례 검색과 필터">
              <div className="lab-search">
                <label className="search-box">
                  <Search size={19} />
                  <input
                    className="search-input"
                    ref={labSearch}
                    type="search"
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
            </section>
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
              {(query || filters.some(({ field }) => search.has(field))) && (
                <button className="outline" type="button" onClick={() => {
                  const next = new URLSearchParams(search);
                  next.delete("q");
                  filters.forEach(({ field }) => next.delete(field));
                  setSearch(next, { replace: true });
                  labSearch.current?.focus();
                }}>필터 초기화</button>
              )}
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
        {page === "benchmark" && <WebGpuBenchmarkPanel />}
        {page === "profile" && (
          <>
            <div className="page-heading"><h1>내 프로필</h1></div>
            {session?.username ? (
              <ProfilePanel key={session.username} />
            ) : (
              <div className="panel profile-panel">
                <p>프로필을 보려면 로그인해 주세요.</p>
                <button className="primary" onClick={() => setModal("login")}>로그인</button>
              </div>
            )}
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
              <h1>로컬 AI 소식</h1>
            </div>
            {!postsApiEnabled && (
              <div className="info-note">
                <CircleHelp size={19} />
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
                <span
                  className="category"
                  data-category={categorySlugs.get(selected.category)}
                >
                  {selected.category}
                </span>
                <h1>{selected.title}</h1>
                <p className="dialog-meta">
                  {selected.icon} {selected.user} · {selected.time}
                  {selected.views !== undefined && (
                    <span> · 조회 {viewCountFormat.format(selected.views)}</span>
                  )}
                </p>
              </header>
              <p className="dialog-body">{selected.desc}</p>
              {(selected.lab?.gpu || selected.lab?.model || selected.lab?.experiment) && (
                <section aria-labelledby="post-lab-heading">
                  <h2 id="post-lab-heading">연결된 LAB 정보</h2>
                  <ul>
                    {selected.lab.gpu && <li><Link to={"/lab/hardware?" + new URLSearchParams({ q: selected.lab.gpu.name })}>
                      GPU · {selected.lab.gpu.name}
                    </Link></li>}
                    {selected.lab.model && <li><Link to={"/lab/models?" + new URLSearchParams({ q: selected.lab.model.name })}>
                      모델 · {selected.lab.model.name}
                    </Link></li>}
                    {selected.lab.experiment && <li><Link to={"/lab/experiments/" + selected.lab.experiment.id}>
                      실험 · {selected.lab.experiment.name}
                    </Link></li>}
                  </ul>
                </section>
              )}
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
                      setDraftCategory(
                        categorySlugs.get(selected.category) ?? "local-llm",
                      );
                      setEditingId(selected.id);
                      setDraftLab({
                        gpuId: selected.lab?.gpu?.id ?? null,
                        modelId: selected.lab?.model?.id ?? null,
                        experimentId: selected.lab?.experiment?.id ?? null,
                      });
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
            <ModerationPanel />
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
            <div className="footer-brand">Local AI Lab</div>
          </div>
          <div className="footer-links">
            {mainNavigation.map(({ to, label }) => <Link key={to} to={to}>{label}</Link>)}
          </div>
        </div>
        <div className="footer-bottom">© 2026 Local AI Lab</div>
      </footer>
      {modal && (
        <div className="overlay" onClick={() => !saving && setModal("")}>
          <div ref={dialog} className="dialog" role="dialog" aria-modal="true" tabIndex={-1}
            aria-label={{ login: "로그인", signup: "회원가입", write: "게시글 작성", experiment: "실험 기록" }[modal]}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === "Escape" && !saving) {
                event.preventDefault();
                setModal("");
              }
              if (event.key !== "Tab") return;
              const controls = [...event.currentTarget.querySelectorAll<HTMLElement>(
                "a[href], button:not(:disabled), input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled)",
              )].filter((control) => control.getClientRects().length > 0);
              const first = controls[0];
              const last = controls.at(-1);
              const boundary = event.shiftKey ? first : last;
              if (!first || document.activeElement === boundary || document.activeElement === event.currentTarget) {
                event.preventDefault();
                (event.shiftKey ? last : first)?.focus();
              }
            }}>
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
                <h2>로그인</h2>
                <div className="info-note compact">
                  로그인과 회원가입은 백엔드 연결 후 사용할 수 있습니다.
                </div>
                <button className="primary full" onClick={() => setModal("")}>
                  확인
                </button>
              </>
            ) : modal === "write" ? (
              <>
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
                {postsApiEnabled && (
                  <PostLabFields value={draftLab} previous={editingId ? selected?.lab : undefined}
                    onChange={setDraftLab} disabled={saving} />
                )}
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
          <div className="avatar" aria-hidden="true">{p.icon}</div>
          <div className="post-content">
            <div className="post-top">
              <span
                className="category"
                data-category={categorySlugs.get(p.category)}
              >
                {p.category}
              </span>
              <span className="post-time">{p.time}</span>
            </div>
            <h3>{p.title}</h3>
            <p>{p.desc}</p>
            <div className="post-bottom">
              <span>{p.user}</span>
              {p.views !== undefined && <span>조회 {viewCountFormat.format(p.views)}</span>}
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
              <ThumbsUp size={14} aria-hidden="true" /> <span className="visually-hidden">추천 </span>{p.likes}
            </span>
            <span>
              <MessageSquare size={14} aria-hidden="true" /> <span className="visually-hidden">댓글 </span>{p.comments}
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
      {items.map((n) => (
        <div className="news-card" key={n.title}>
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
