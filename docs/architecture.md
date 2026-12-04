# 시스템 아키텍처

## 현재 구현

Vite는 React/TypeScript SPA를 `dist/`에 빌드한다. `src/main.tsx`는 앱 진입점, 화면, React Router URL 및 검색 파라미터를 담당한다. `src/sample-data.ts`는 게시글·실험·소식의 타입과 예시 데이터를 제공한다. 샘플 모드에서 검색은 배열을 필터링하고 글은 React 상태에 보관한다. API 모드를 켜면 Vite의 같은 출처 프록시를 통해 Spring Boot가 PostgreSQL에서 게시글을 읽고 쓴다. LAB API는 회원별 장치·실행 환경과 공개 제보를 PostgreSQL에 저장한다. FEED는 관리자 편집·발행과 GitHub Releases·Hugging Face·Hacker News 수집을 제공한다. 첨부·추론은 후속 범위다.

### 게시글 API

| 메서드와 경로 | 동작 |
| --- | --- |
| `GET /api/posts` | 개발 DB의 글을 최신순으로 조회. 페이지네이션은 공개 운영 전 도입 |
| `GET /api/posts/{id}` | UUID로 상세 조회. 형식 오류 400, 없는 글 404 |
| `POST /api/posts` | 회원이 글 생성. 저장 후 201과 상세 Location |
| `PUT /api/posts/{id}`, `DELETE /api/posts/{id}` | 작성자만 수정·삭제. 삭제는 204 |
| `GET /api/posts/{id}/activity` | 공개 댓글·답글과 추천 수. 로그인한 회원의 추천 여부 포함 |
| `POST /api/posts/{id}/comments` | 회원이 댓글 또는 한 단계 답글 등록 |
| `PUT /api/posts/{id}/like`, `DELETE /api/posts/{id}/like` | 회원의 추천 설정·해제 |
| `POST /api/posts/{id}/reports` | 회원의 신고 등록. 동일 글 중복 신고는 409 |
| `GET /api/admin/reports`, `PUT /api/admin/reports/{id}/resolve` | 관리자 신고 목록 및 처리 완료 |

글 응답은 `id`, `category`, `title`, `body`, `createdAt`, `author`, `likes`, `comments`를 포함한다. V1 글은 작성자 정보가 없어 익명으로 공개 조회된다. 카테고리는 `local-llm`, `troubleshooting`, `hardware`, `image-video`다.

### 회원과 권한

`GET /api/session`은 로그인 상태와 CSRF 토큰을 전달한다. `POST /api/register`로 가입하고, `POST /api/login`에 폼 데이터를 보내 세션을 맺으며 `POST /api/logout`으로 해제한다. 같은 출처에서 세션 쿠키를 사용한다. 상태 변경에는 CSRF 검증이 적용된다. 아이디는 소문자 영문·숫자·밑줄 3~24자이며 비밀번호는 BCrypt로 저장한다. 관리자 역할은 DB 관리자가 별도로 부여한다. 역할이 바뀌면 다시 로그인한다.

### LAB API

| 경로 | 동작 |
| --- | --- |
| `GET /api/lab/catalog` | 공개 GPU·모델 초기 카탈로그 |
| `GET /api/lab/devices`, `POST /api/lab/devices` | 회원별 활성 장치 조회·등록 |
| `PUT /api/lab/devices/{id}`, `DELETE /api/lab/devices/{id}` | 소유 장치 수정·목록 제거 |
| `GET /api/lab/environments`, `POST /api/lab/environments` | 회원별 실행 환경 조회·등록. 등록 시 GPU·CPU·RAM·연결 방식 복사 |
| `GET /api/lab/experiments`, `GET /api/lab/experiments/{id}` | 동의 후 발행된 제보 목록·상세 공개 조회 |
| `GET /api/lab/experiments?comparableTo={id}` | GPU·모델 리비전·양자화·실행 환경·컨텍스트 값이 일치하는 다른 공개 제보 최대 20건 |
| `POST /api/lab/experiments` | 로그인한 회원이 자신의 활성 장치 환경에서 성공 또는 실패를 기록. 명시적 공개 동의 필요 |

공개 제보에는 장치 이름, 장치 식별자, 계정명을 포함하지 않는다. 모델 변형, 환경, 실행 결과, 측정 지표와 제보자가 입력한 공개 메모는 포함된다. 현재는 모두 `SELF_REPORTED`이며, 포괄적 호환성 추정과 재현 검증은 후속 범위다. 검색은 브라우저에서 공개 결과에 키워드와 GPU·모델·OS·런타임·성공 여부 필터를 적용한다.

브라우저 전용 `/lab/benchmark`는 WebGPU 실측을 제공한다. WebLLM 엔진과 모델은 실행 요청 후 전용 Worker에서 로드한다. [측정 프로토콜](webgpu-benchmark.md#현재-구현)

### FEED API

`GET /api/feed`는 최신 발행 소식 최대 100개를, `GET /api/feed/{id}`는 공개 상세를 조회한다. 관리자 API는 `/api/admin/feed`의 목록·작성, `/{id}` 수정, `/{id}/publish`·`/{id}/archive` 전환, `/import/{source}` 수집, `/import-runs` 최근 실행 이력으로 구성된다. 수정과 전환은 리비전이 일치해야 한다. 수동·정기 수집은 같은 초안 저장 경로를 사용한다. [수집 범위](news-curation.md#현재-구현)

관리자 전용 `GET /api/admin/feed/summary-config`는 요약 사용 가능 여부를 제공한다. `POST /api/admin/feed/excerpt`는 공개 원문에서 읽은 발췌와 실제 기사 주소를, `POST /api/admin/feed/summary`는 발췌로 만든 제안문을 반환한다. DB 변경은 기존 작성·수정 경로에서 처리한다.

## 목표 구조 초안

```mermaid
flowchart LR
    User["브라우저"] --> Static["정적 호스팅"]
    User --> API["Spring Boot REST API"]
    API --> DB["PostgreSQL"]
    API --> Files["R2 첨부 파일"]
    API --> Collect["FEED 수집 작업"]
    Collect --> Sources["공식 API와 RSS·Atom"]
    Models["모델 배포처"] --> Worker["사용자 장치 Web Worker"]
    User --> Worker
    Worker -. "사용자가 선택한 결과 제출" .-> API
```

- 하나의 Spring Boot 앱에서 회원·권한, 커뮤니티, LAB, FEED·관리자 모듈을 관리한다. REST 계약에는 입력 검증, 페이지네이션, 오류 형식, 공개 범위와 소유권 검사 기준을 정한다.
- 게시글 API는 Spring Security 세션과 서버 측 작성자·관리자 검사를 사용한다. 운영 시에도 같은 출처에서 SPA와 API를 제공하고 HTTPS에서 Secure 쿠키를 사용하도록 구성한다.
- PostgreSQL과 Flyway를 계획하며, 초기 호환성 검색은 SQL과 인덱스를 사용한다. 첨부 파일을 도입할 때 R2를 사용하고 본문 DB에는 저장 키·크기·권한 메타데이터를 관리한다. [DB 초안](database-design.md)
- FEED는 Spring 스케줄러에서 소수 출처를 수집하고 정규화, 중복 제거, 규칙 필터, 관리자 승인 후 노출한다. Hugging Face 모델 메타데이터 사용과 외부 뉴스 수집은 출처별 이용 조건 확인이 필요하다. [뉴스 큐레이션](news-curation.md)
- 지금은 사용자가 로컬 런타임에서 측정한 결과의 등록을 목표로 한다. 후속 WebGPU 추론도 사용자의 장치에서 실행한다. [WebGPU 벤치마크](webgpu-benchmark.md)

배포 구성은 Caddy로 정적 SPA와 /api를 같은 HTTPS 주소에서 제공하며, Docker Compose 내부 네트워크로 Spring Boot와 PostgreSQL을 연결한다. 공개 운영 서버는 미정이다. 초기 월 0~3만 원은 운영비 목표이며 실제 요금은 호스팅·백업·트래픽·외부 API를 합산해 검토한다. [배포 안내](deployment.md)
