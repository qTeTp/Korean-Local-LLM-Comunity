# Local AI Lab

한국어 로컬 AI 기술 커뮤니티 및 GPU·모델 실행 사례를 탐색하는 프런트엔드입니다. 커뮤니티 목록·게시글 상세, LAB 실행 사례 검색, 소식 미리보기를 제공합니다. 현재 React, Vite, TypeScript, React Router, CSS를 사용합니다.

## 실행

Node.js 24와 npm이 필요합니다. 저장소 루트에서 실행합니다.

```sh
npm ci
npm run dev
```

터미널에 표시된 주소를 엽니다. 현재 앱에 필수 환경변수나 API 키는 없습니다. 기본 샘플 모드에서 작성한 미리보기 글은 새로고침하면 사라집니다. 회원 기능과 DB 저장은 아래 API 모드에서 사용할 수 있습니다.

| 화면 | 주소 |
| --- | --- |
| 메인 | `/` |
| 커뮤니티 | `/community`, `/community/hardware` |
| 예시 게시글 | `/posts/usb4-egpu` |
| LAB 검색 | `/lab/compatibility` |
| 소식 | `/feed` |

## 검증 및 문서

```sh
npm run typecheck
npm run build
```

정적 빌드는 `dist/`에 생성됩니다. UI 검증은 [테스트 절차](docs/testing.md), 정적 호스팅과 Cloud 사용은 [배포 안내](docs/deployment.md)를 참고합니다. 새 작업은 [AGENTS.md](AGENTS.md), [문서 인덱스](docs/INDEX.md), [진행 현황](docs/progress.md)에서 시작합니다.

## 게시글 영구 저장 개발 환경

기본 실행은 샘플 모드입니다. 실제 저장을 확인하려면 JDK 21, Maven 3.9, Docker Compose와 PostgreSQL 개발 DB가 필요합니다. 저장소 루트에서 실행합니다.

```sh
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
docker compose up -d db
export SPRING_DATASOURCE_URL=jdbc:postgresql://127.0.0.1:5432/local_ai_lab
export SPRING_DATASOURCE_USERNAME=local_ai_lab
export SPRING_DATASOURCE_PASSWORD="$POSTGRES_PASSWORD"
mvn -f backend/pom.xml spring-boot:run
```

위 비밀번호 생성은 새 개발 DB에 처음 사용할 때만 실행합니다. 이미 초기화한 DB는 기존 비밀번호를 사용합니다. API는 기본적으로 루프백의 8090 포트에서 실행됩니다. Flyway가 시작 시 스키마를 적용합니다.

다른 터미널에서 프런트엔드를 실행합니다.

```sh
VITE_ENABLE_POSTS_API=true npm run dev
```

프런트엔드에서 회원가입한 뒤 `/community`에서 글을 등록합니다. 작성자는 상세에서 수정·삭제할 수 있습니다. 별도 회원으로 댓글·추천·신고를 남겨볼 수 있습니다. [API 계약](docs/architecture.md#게시글-api)

개발 환경에서 신고 처리를 확인하려면 회원가입 후 DB 관리자로 다음 SQL을 실행하고 해당 계정으로 다시 로그인합니다. `your_admin_username`은 승격할 실제 계정명으로 바꿉니다. 관리자 계정에는 상단의 신고 관리 링크와 `/admin`이 열립니다.

```sql
UPDATE users SET role = 'ADMIN' WHERE username = 'your_admin_username';
```


## LAB 실행 사례 등록

API 모드에서 로그인한 후 `/my/devices`에서 장치와 실행 환경을 등록합니다. `/lab/experiments/new`에서 GPU 환경, 모델, 버전, 결과 및 측정 조건을 입력하고 공개에 동의하면 상세 주소가 생성됩니다. 공개 제보는 `/lab/compatibility`에서 검색할 수 있습니다. GPU·모델 초기 카탈로그는 `/lab/hardware`와 `/lab/models`에 있습니다.


## 소식 편집과 발행

API 모드에서 관리자 계정으로 `/admin/feed`를 엽니다. 원문 HTTPS 주소·출처·날짜로 초안을 만들고 편집 요약을 저장한 뒤 승인 및 발행을 선택합니다. 발행한 소식은 홈과 `/feed`에 표시되고, 공개 중단 시 목록과 상세에서 내려갑니다.

공식 릴리스 가져오기는 Ollama와 llama.cpp의 GitHub Atom 피드를 지원합니다. 가져온 항목은 초안으로 저장되며, 편집 요약을 작성해야 발행할 수 있습니다. [수집 범위와 검증](docs/news-curation.md#현재-구현)

## 배포

정적 프런트엔드와 API를 같은 HTTPS 주소에서 제공하는 [배포 및 복구 절차](docs/deployment.md)를 참고합니다.

Render와 Neon으로 배포하려면 [Render Free와 Neon](docs/deployment.md#render-free와-neon) 설정을 사용합니다.
