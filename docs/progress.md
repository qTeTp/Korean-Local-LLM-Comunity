# 진행 현황 및 인수인계

마지막 갱신일은 2026-12-04이다. 5단계 MVP 배포의 격리 환경 검증과 DB 복원 연습에 이어 Hugging Face 수집을 구현했다. [배포 및 복구](deployment.md)

| 상태 | 내용 |
| --- | --- |
| 구현 | 회원·커뮤니티, LAB 장치·실행 환경·공개 제보, FEED 수동 편집·발행·GitHub Releases 및 Hugging Face 가져오기 |
| 배포 검증 | Caddy·Spring Boot·PostgreSQL Compose, HTTPS, 동일 출처 API, 상세 URL과 모바일, 별도 DB 복원 |
| 대기 | 실제 운영 서버와 도메인·DNS 접근, 공인 인증서와 외부 접속, 운영 백업 보관·일정·모니터링 |
| 후속 | Render 수집 실서비스와 실제 요약 모델 확인, 지원 장치에서 WebGPU 실측과 결과 제출 검토 |

## 검증 및 제약

- Node.js 24의 잠금 파일 설치, 타입 검사, API 모드 Vite 빌드와 JDK 21 Maven `verify`가 통과했다. Vite의 의존성 `use client` 경고는 남아 있다.
- 격리 Compose에서 PostgreSQL 17 Flyway V1~V4, 로컬 CA 인증서 체인과 호스트명, HTTP 308에서 HTTPS로 이동, 같은 출처 API를 확인했다.
- Chromium의 로컬 인증서 키 지문을 지정하고 모바일 390px에서 가입·로그인, Secure 세션 쿠키, 게시글·LAB·소식 상세 직접 접근과 새로고침을 확인했다. 외부 폰트 요청은 테스트에서 차단해 대체 글꼴로 검증했다. 정적 자산·API 404도 확인했다.
- PostgreSQL custom dump를 별도 빈 DB에 복원했다. 원본과 복원본의 Flyway 이력 및 회원·게시글·댓글·장치·환경·실험·소식 테이블 건수가 일치했다. 복원본으로 API를 재기동해 기존 계정 로그인과 데이터 조회를 확인했다.
- 클라우드 프록시의 CA를 읽기 전용 JVM truststore로 마운트한 Compose에서 Ollama와 llama.cpp 수집 요청이 모두 HTTP 200을 반환했다. 공인 인증서와 인터넷 공개는 검증 대상에서 남아 있다.

## Render 배포 준비

React 빌드를 Spring Boot에 포함하는 Dockerfile을 추가했다. 컨테이너의 512MB·0.1 CPU 제한과 빈 PostgreSQL DB에서 헬스체크, 상세 URL, API·정적 자산 응답, 보안 세션 쿠키를 확인했다. Render에서 실제 운영 URL과 Neon 연결은 계정 설정 후 검증한다. [Render Free와 Neon](deployment.md#render-free와-neon)

## 다음 세션

운영 서버, 도메인 및 접근 권한이 확보되면 검증한 Compose로 배포하고 공인 HTTPS, 외부 접속과 운영 백업 스케줄을 확인한다. [로드맵](roadmap.md)

## 커뮤니티 다크 테마

메인 페이지를 단색 차콜의 게시글 중심 레이아웃으로 바꾸었다. 상단 검색과 최근 게시글, LAB 바로가기, 인기 주제, 최근 실행 사례 및 소식을 압축 배치했다. 공통 색상 변수로 입력·탭·패널을 어두운 테마에 맞췄다. Chromium에서 홈 검색과 상세 이동, 로그인 입력, LAB 링크, 모바일 메뉴와 320·390·768px 가로 넘침을 확인했다.

포인트 컬러를 스틸 블루·민트·라벤더로 조정했다. 섹션 표식과 게시글 분류에 색을 적용했다. Chromium에서 분류 라벨 4개의 텍스트 대비가 6.3:1 이상임을 확인하고 기존 브라우저 검증을 다시 실행했다.

## Hugging Face 소식 수집

관리자 편집 화면에 공식 블로그 RSS와 Hub 신규 텍스트 생성 모델을 추가했다. 별도 키 없이 출처당 최대 20건을 조회하고 기존 소식 테이블에 초안으로 저장한다. 블로그는 개발 환경, Hub는 모델로 분류한다. [뉴스 수집](news-curation.md#현재-구현)

타입 검사, API 모드 빌드, Maven `verify`를 통과했다. 격리 PostgreSQL과 모바일 Chromium에서 Hugging Face 모의 응답의 초안 등록, URL 중복 제거, 빈 요약의 발행 거절, 요약 저장 후 공개, 반복 수집 시 발행 상태 보존을 검증했다. Ollama와 llama.cpp는 실제 Atom 응답으로 재검증했다. Cloud의 Hugging Face 연결은 프록시에서 HTTP 403으로 차단돼 두 실제 출처의 응답은 운영 배포 후 확인해야 한다.

## 소식 운영 및 LAB 비교

Hugging Face 수집 변경만 GitHub `main` 커밋 `fa6a64b`로 반영했다. 당시 등록된 Render 공개 주소는 Cloud 프록시에서 403으로 차단돼 배포 상태와 실제 출처 수집 결과를 확인하지 못했다.

후속 변경으로 소식 편집의 상태·출처 필터, Hacker News 수동·정기 수집, 최근 수집 이력을 구현했다. 기본값은 수동 수집이다. Flyway V7은 수집 이력을 추가한다. LAB 상세에는 기록 조건이 일치하는 성공·실패 제보의 비교표를 추가했다. WebGPU 비교에는 고정 테스트 입력, 모델과 엔진 버전, 캐시 조건을 기록하는 측정 프로토콜이 필요하다. [정기 수집 설정](deployment.md#소식-정기-수집) · [WebGPU 측정 설계](webgpu-benchmark.md#측정과-결과)

API 모드 빌드와 Maven `verify`를 통과했다. 격리 PostgreSQL·모바일 Chromium에서 필터 복원, Hacker News 모의 수집과 실패 이력, 조건이 다른 LAB 제보 제외를 검증했다. 정기 수집을 두 인스턴스에서 실행해 같은 예약 분에 출처별 이력 한 건만 남는 것을 확인했다. 모의 블로그 장애 중에도 다른 출처 네 곳의 수집이 완료됐다. 이 후속 변경과 소셜 로그인은 작업 환경에 남아 있다.

## 관리자 한국어 요약 보조

`/admin/feed`에서 관리자가 넣은 공개 원문 발췌를 설정된 OpenAI 호환 모델에 보낸다. 요약 제안을 미리 확인하고 편집 요약에 적용할 수 있다. 발췌는 기사 DB에 저장하지 않으며, 적용한 요약도 초안을 별도로 저장하고 승인해야 공개된다. 모델 서버와 모델을 지정하면 기능이 활성화된다. [설정 방법](deployment.md#소식-요약-모델)

API 모드 타입 검사·빌드와 Maven `verify`를 통과했다. 격리 PostgreSQL, 모의 Chat Completions 서버, 390px Chromium에서 관리자·CSRF 검사, 모델 미설정, 잘못된 입력, 리다이렉트, 요청 제한, 미리보기와 명시적 적용, 편집과 승인 발행을 검증했다. 실제 모델 출력 품질과 Render 연결은 미검증이며, 이번 변경은 작업 환경에 있다.

## LAB WebGPU 벤치마크

LAB에 `/lab/benchmark`를 추가했다. 페이지가 WebGPU·FP16 셰이더 지원을 확인하고, 사용자가 실행을 누르면 Worker에서 SmolLM2 135M을 준비한다. 고정 프롬프트로 첫 텍스트 지연, 디코딩 속도, 모델 준비·생성 시간과 토큰 수를 기록한다. 결과는 JSON으로 내보낼 수 있다. [측정 프로토콜](webgpu-benchmark.md#현재-구현)

Node.js 잠금 파일 설치, 타입 검사, API 모드 빌드와 Maven `verify`를 통과했다. WebLLM의 외부 WebGPU 선언이 현재 TypeScript DOM 선언과 중복돼 외부 선언 파일 검사를 제외했다. Render 프로필을 로컬에서 실행해 직접 접근·새로고침과 WebGPU 미지원 안내를 확인했다. 모바일 Chromium과 모의 엔진으로 JSON, 캐시, 오류, 시간 제한, 취소와 페이지 이동 시 Worker 종료를 검증했다. Cloud는 하드웨어 WebGPU를 제공하지 않고 Hugging Face 연결을 차단해 실제 모델 다운로드·GPU 실측은 미검증이다. 변경은 작업 환경에 있다.

## 관리자 화면 정리

`/admin`과 `/admin/feed`에 공통 관리자 메뉴와 상태별 건수를 표시했다. 신고는 처리 대기를 기본으로 열고, 소식은 편집 목록과 수집 도구·이력을 분리했다. 초안 작성과 수정은 목록 위 편집 창에서 진행하며, 상태·출처 선택은 URL에 보존한다.

타입 검사와 프로덕션 빌드를 통과했다. Chromium에서 데스크톱과 320·390px 배치, 키보드 포커스 복귀, 필터·이력, 요약 적용과 저장 충돌을 검증했다. 기존 API와 격리 PostgreSQL을 연결해 신고 처리, 초안 저장·발행과 실제 Ollama 수집을 확인했다. 이번 UI 변경은 작업 환경에 반영했다.
