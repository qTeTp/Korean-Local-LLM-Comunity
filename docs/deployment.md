# 배포 및 복구

[배포용 Compose](../deploy/compose.yaml)는 Caddy에서 정적 SPA와 HTTPS를 제공하고 `/api`를 같은 출처의 Spring Boot로 전달한다. 상세 주소는 SPA로 연결한다. 자산이나 API가 없으면 해당 요청의 오류 응답을 반환한다. API와 DB는 호스트에 포트를 열지 않고, 세션 쿠키에 Secure, HttpOnly, SameSite=Lax를 적용한다. 개발 모드는 [README](../README.md)를 참고한다.

## 빌드와 기동

Node.js 24, JDK 21, Maven, Docker Compose가 있는 호스트의 저장소 루트에서 실행한다.

```sh
npm ci
npm run typecheck
VITE_ENABLE_POSTS_API=true npm run build
mvn -f backend/pom.xml verify
```

Caddy에 `dist/`를, API 컨테이너에 실행 JAR를 읽기 전용으로 마운트한다. PostgreSQL이 준비되면 API가 Flyway 마이그레이션을 실행한다. 배포별 이미지 버전과 빌드 산출물을 보관한다.

환경변수 파일을 저장소 밖에 만들고 접근 권한을 제한한다. `POSTGRES_PASSWORD`를 지정하며 초기화한 DB에는 기존 비밀번호를 사용한다. 명령의 `/secure/local-ai.env`는 실제 파일 경로로 바꾼다.

| 변수 | 기본값·용도 |
| --- | --- |
| `POSTGRES_PASSWORD` | 필수. 비밀 저장소에서 주입 |
| `SITE_ADDRESS` | `https://localhost`. 공개 운영에서는 공인 인증서를 발급할 실제 도메인 |
| `WEB_BIND` | `127.0.0.1`. 공개 운영에서는 방화벽으로 접근을 제어할 인터페이스 주소 |
| `HTTP_PORT`, `HTTPS_PORT` | `80`, `443`. 기본값을 바꿀 때 `SITE_ADDRESS`에도 HTTPS 포트를 지정 |
| `APP_DB_NAME` | `local_ai_lab`. 별도 DB를 복원해 연결할 때 사용 |

```sh
stack=(docker compose -p local-ai-production -f deploy/compose.yaml --env-file /secure/local-ai.env)
"${stack[@]}" config --quiet
"${stack[@]}" up -d
"${stack[@]}" ps
```

로컬에서 기본 포트를 사용하기 어렵다면 환경변수 파일에 `SITE_ADDRESS=https://localhost:8443`, `HTTP_PORT=8089`, `HTTPS_PORT=8443`을 지정한다. Caddy의 로컬 CA로 확인한다.

```sh
"${stack[@]}" cp web:/data/caddy/pki/authorities/local/root.crt /tmp/local-ai-root.crt
curl --cacert /tmp/local-ai-root.crt -fsS https://localhost:8443/api/feed
```

공개 운영 서버에서는 DNS, 접근 가능한 HTTP·HTTPS 포트, 공인 인증서를 확인한다. 공개 상세 링크, 회원가입·로그인, 모바일 화면을 다시 검증한다. 조직 프록시를 통해 Atom 피드에 접속하고 별도 CA가 필요한 환경에서는 검증된 JVM truststore를 읽기 전용으로 마운트한다. 환경변수 파일에 `JVM_TRUST_STORE` 절대 경로를 지정한 뒤 Compose 명령에 `-f deploy/compose.trust.yaml`을 추가한다. 공개 CA로 연결되는 호스트에서는 기본 Compose만 사용한다. 월 0~3만 원은 초기 운영비 목표다. 실제 VPS·도메인·백업 비용은 공급자 선정 후 확인한다.

## 백업과 복원

백업에 개인정보와 비밀번호 해시가 포함된다. 권한을 제한하고 운영 백업은 별도 저장소에 암호화해 보관한다. 아래는 위의 Bash 배열 `stack`을 정의한 상태에서 실행하는 예다.

```sh
set -euo pipefail
umask 077
backup="$(mktemp /tmp/local-ai-pg.XXXXXX)"
"${stack[@]}" exec -T db pg_dump -U local_ai_lab -d local_ai_lab --format=custom --no-owner --no-acl > "$backup"
"${stack[@]}" exec -T db pg_restore --list < "$backup" >/dev/null

"${stack[@]}" exec -T db createdb -U local_ai_lab local_ai_lab_restore_check
"${stack[@]}" exec -T db pg_restore -U local_ai_lab -d local_ai_lab_restore_check --no-owner --no-acl --single-transaction --exit-on-error < "$backup"
"${stack[@]}" exec -T db psql -U local_ai_lab -d local_ai_lab_restore_check -v ON_ERROR_STOP=1 -c 'SELECT version, success FROM flyway_schema_history ORDER BY installed_rank'
```

복원 연습은 운영 트래픽과 분리된 스택에서 빈 DB 이름으로 진행한다. 검증 스택에서는 `APP_DB_NAME=local_ai_lab_restore_check "${stack[@]}" up -d --no-deps api`로 API를 새 DB에 연결하고 로그인, 게시글·댓글, LAB 결과, 발행 소식을 확인한다. 실제 전환 시 검증한 DB 이름을 환경 설정에 저장한다.

장애 시 Caddy, API, DB 로그와 `/api/feed`를 확인한다. 직전 릴리스와 백업으로 복구 가능한 시점을 판단한다. 스키마 변경이 있었다면 이전 앱과 현재 스키마의 호환성을 확인한다. PostgreSQL 및 Caddy 볼륨은 배포 갱신 사이에 보존한다. [FEED 수집 운영](news-curation.md)

## 공개 운영에 남은 작업

승인된 운영 서버, 도메인·DNS, 접근 권한을 확보한 뒤 공인 인증서와 외부 접속을 검증한다. 운영 트래픽에 맞는 인증 요청 속도 제한, 백업 보관 위치와 일정, 모니터링·알림을 구성한다. [진행 현황](progress.md)

## Render Free와 Neon

Render에서 GitHub의 `main`을 연결하고 **Web Service**, **Docker**, **Free ($0/month)**를 선택한다. Root Directory는 비워두고 Dockerfile 경로는 `./Dockerfile`을 사용한다. Health Check Path는 `/healthz`로 설정한다.

Dockerfile은 React 프로덕션 빌드를 Spring Boot 실행 JAR 안에 넣는다. Render가 제공하는 `PORT`에 바인딩하고, 상세 주소와 API를 같은 HTTPS 출처에서 제공한다. 시작 시 Flyway가 PostgreSQL 스키마를 적용한다. 정기 헬스체크는 애플리케이션 응답만 확인하여 유휴 Neon을 깨우지 않는다.

Neon의 직접 연결 호스트와 DB 이름을 사용하고 아래 값을 Render의 **Environment Variables**에 입력한다.

| 변수 | 값 |
| --- | --- |
| `SPRING_DATASOURCE_URL` | `jdbc:postgresql://<Neon 직접 연결 호스트>/<DB 이름>?sslmode=verify-full&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory` |
| `SPRING_DATASOURCE_USERNAME` | Neon의 데이터베이스 역할 이름 |
| `SPRING_DATASOURCE_PASSWORD` | 해당 Neon 역할의 비밀번호 |

Neon 비밀번호는 Render에서 직접 입력한다. 처음에는 새 Neon DB를 사용한다. 배포 후 공개 URL에서 `/healthz`와 `/api/feed`, 로그인, 상세 주소 직접 이동을 확인한다. Render 무료 인스턴스와 Neon의 실제 응답 시간 및 메모리 사용은 서비스 생성 후 확인한다.

## FEED·LAB 후속 릴리스

Render가 `main`을 자동 배포하면 이번 릴리스가 기존 V4 데이터베이스에 Flyway V7 수집 이력을 추가한다. V4에서 발행한 기사와 계정은 그대로 사용한다. 격리 DB에서 V4 → V7 전환과 이전 앱의 V7 DB 재기동을 확인했다. V5·V6 소셜 로그인 마이그레이션은 보류되어 있으므로 해당 기능을 배포할 때는 V7이 적용된 DB를 기준으로 마이그레이션 순서를 다시 검증한다.

배포 완료 후 `/healthz`, `/api/feed`, `/lab/benchmark`를 확인하고 관리자 화면에서 Hugging Face 블로그·모델과 Hacker News를 각각 가져온다. 수집 결과는 초안과 최근 수집 이력에서 확인한다. 실제 요약 호출은 모델 서버를 설정한 뒤 공개 발췌로 검증한다.

## 소식 정기 수집

정기 수집은 기본 비활성화 상태다. 상시 실행되는 서버에서 `FEED_AUTO_IMPORT_ENABLED=true`로 활성화한다. 기본 시간은 매일 오전 9시(한국 시간)이며, 필요하면 `FEED_AUTO_IMPORT_CRON`에 Spring의 6자리 cron 표현식을 설정한다. 분 이상의 간격으로 예약한다.

Render Free 웹 서비스가 유휴 상태로 중지되어 있으면 앱 내부 일정도 실행되지 않는다. 정시에 수집해야 하는 운영 환경은 상시 실행되는 인스턴스가 필요하다. 관리자는 `/admin/feed`에서 수동 수집을 실행하고 최근 30건의 수집 결과를 확인할 수 있다. 정기 수집으로 들어온 항목도 편집 후 승인해야 공개된다.

## 소식 요약 모델

관리자 요약 보조는 기본 비활성화 상태다. 애플리케이션 서버의 환경변수로 OpenAI 호환 Chat Completions 엔드포인트와 모델을 지정한다.

| 변수 | 설정 |
| --- | --- |
| `FEED_SUMMARY_API_URL` | 전체 Chat Completions 주소. 같은 장치에서 실행하는 Ollama는 `http://127.0.0.1:11434/v1/chat/completions` |
| `FEED_SUMMARY_MODEL` | 모델 서버가 제공하는 모델 ID. Ollama는 내려받은 모델의 태그까지 입력 |
| `FEED_SUMMARY_API_KEY` | 모델 서버가 요구할 때만 등록하는 인증 키 |

Render에서는 Render 서버에서 접속 가능한 HTTPS 모델 서버 주소를 사용한다. 원문 발췌 텍스트는 이 모델 서버로 전송되며, 응답의 요약은 관리자가 채택하고 저장할 때만 기사 데이터에 포함된다. 모델 서버는 스트리밍 없이 `max_tokens`를 받는 Chat Completions 호출을 지원해야 한다. [Ollama 호환 API](https://docs.ollama.com/api/openai-compatibility) · [OpenAI Chat Completions](https://platform.openai.com/docs/api-reference/chat/create)

원문 가져오기는 공개 HTTPS 문서와 평문을 지원한다. 직접 연결은 검증한 공개 IPv4 주소로만 열고 이동 주소에도 같은 검사를 적용한다. `HTTPS_PROXY`가 있는 환경에서는 GitHub·Hugging Face·Hacker News의 고정 출처만 지원하며 프록시의 네트워크 허용 정책도 적용된다. 로그인·유료 접근이 필요한 페이지나 읽을 본문이 없는 페이지는 관리자에게 발췌 직접 입력을 안내한다.

### NVIDIA NIM 사용

| 변수 | 값 |
| --- | --- |
| `FEED_SUMMARY_API_URL` | `https://integrate.api.nvidia.com/v1/chat/completions` |
| `FEED_SUMMARY_MODEL` | `nvidia/nemotron-3.5-lightning-30b-a3b` |
| `FEED_SUMMARY_API_KEY` | Render의 **Environment Variables**에 NVIDIA Build에서 발급한 키를 비밀 값으로 등록 |

Cloud에서 `NVIDIA_API_KEY` HTTP 시크릿을 NVIDIA 공식 도메인에 연결했다면 같은 엔드포인트에서 해당 키를 사용할 수 있다. `FEED_SUMMARY_API_KEY`가 설정된 경우 이 값이 우선한다. Nemotron Lightning 요청은 `chat_template_kwargs.enable_thinking=false`를 보내고, 완결된 요약 본문을 편집 화면에 반환한다. [NVIDIA Build 모델](https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b)

관리 화면의 요약 오류는 API 인증, 모델·주소, 요청 형식, 빈 응답과 응답 시간 초과를 구분한다. Render **Logs**의 `Summary request failed`에서 오류 코드와 요약 서비스의 HTTP 상태를 확인할 수 있다.
