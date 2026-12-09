export type Session = {
  username: string | null;
  admin: boolean;
  csrfToken: string;
};

type Comment = {
  id: string;
  parentId: string | null;
  author: string;
  authorDisplayName?: string | null;
  body: string;
  createdAt: string;
};

export type Activity = { comments: Comment[]; likes: number; liked: boolean };
export type Profile = { username: string; displayName: string | null };

export type Report = {
  id: string;
  postId: string | null;
  postTitle: string;
  reporter: string;
  reason: string;
  resolvedAt: string | null;
  commentBody?: string | null;
};

export async function getSession(signal?: AbortSignal): Promise<Session> {
  const response = await fetch("/api/session", { signal });
  if (!response.ok) throw new Error("로그인 상태를 확인하지 못했습니다.");
  return response.json();
}

export async function getProfile(signal: AbortSignal): Promise<Profile> {
  const response = await fetch("/api/profile", { signal });
  if (!response.ok) throw new Error("프로필을 불러오지 못했습니다.");
  return response.json();
}

export async function saveProfile(displayName: string): Promise<Profile> {
  const response = await change("/api/profile", "PUT", { displayName }, {
    400: "표시 이름은 24자 이내로 입력해 주세요. 줄바꿈과 제어 문자는 사용할 수 없습니다.",
  });
  return response.json();
}

export async function change(
  path: string,
  method: "POST" | "PUT" | "DELETE",
  body?: object | URLSearchParams,
  errorMessages?: Readonly<Record<number, string>>,
  failureCodes?: Readonly<Record<string, string>>,
) {
  const { csrfToken } = await getSession();
  const headers = new Headers({ "X-CSRF-TOKEN": csrfToken });
  if (body && !(body instanceof URLSearchParams)) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(path, {
    method,
    headers,
    body: body instanceof URLSearchParams ? body : body && JSON.stringify(body),
  });
  if (!response.ok) {
    if (failureCodes && response.status === 502) {
      const problem: { code?: unknown } | null = await response.json().catch(() => null);
      const code = problem?.code;
      if (typeof code === "string" && Object.hasOwn(failureCodes, code)) {
        throw new Error(failureCodes[code]);
      }
    }
    const messages: Record<number, string> = {
      400: "입력값과 길이 제한을 확인해 주세요.",
      401:
        path === "/api/login"
          ? "아이디 또는 비밀번호가 올바르지 않습니다."
          : "로그인해 주세요.",
      403: "이 작업을 수행할 권한이 없거나 세션이 만료됐습니다.",
      404: "대상을 찾을 수 없습니다.",
      409: "이미 등록되어 있습니다.",
      502: "공식 출처에서 소식을 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.",
    };
    throw new Error(
      errorMessages?.[response.status] ?? messages[response.status] ??
      "요청을 처리하지 못했습니다.",
    );
  }
  return response;
}

export async function authenticate(
  username: string,
  password: string,
  register: boolean,
) {
  if (register) await change("/api/register", "POST", { username, password });
  await change(
    "/api/login",
    "POST",
    new URLSearchParams({ username, password }),
  );
  return getSession();
}

export async function getActivity(
  id: string,
  signal?: AbortSignal,
): Promise<Activity> {
  const response = await fetch(postPath(id) + "/activity", { signal });
  if (!response.ok) throw new Error("댓글과 추천을 불러오지 못했습니다.");
  return response.json();
}

export function postPath(id: string) {
  return "/api/posts/" + encodeURIComponent(id);
}

export async function getReports(signal?: AbortSignal): Promise<Report[]> {
  const response = await fetch("/api/admin/reports", { signal });
  if (!response.ok) throw new Error("신고 목록을 조회할 수 없습니다.");
  return response.json();
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "요청을 처리하지 못했습니다.";
}
