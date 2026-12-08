# 외부 뉴스 수집 및 큐레이션 기획

> 2026-11-25 추가 기획을 정리한 FEED 설계 초안이다. 수집 대상, 엔드포인트, 주기, 이용 조건은 검증 전 후보이며 구현 전에 확인한다.

초기 버전은 **소수의 공식 API·RSS/Atom 출처에서 수집 → 규칙 기반 선별·중복 제거 → 관리자 수동 편집·승인 → 발행** 흐름을 우선한다. 번역·요약 자동화와 의미 기반 중복 제거는 후속 단계다. Reddit 자동 수집은 초기 범위에서 제외한다.

플랫폼 전체 범위는 [요구사항](requirements.md)을 참고한다. 아래 파이프라인과 데이터 구조에는 후속 단계의 후보도 포함한다.

## 현재 구현

- API 모드의 `/admin/feed`에서 관리자가 초안을 작성·수정하고 승인과 발행을 한 번에 처리한다. 공개 중단하면 공개 목록과 상세에서 내려가며 관리 기록은 보존한다. 동시 편집은 리비전 비교로 충돌을 확인한다.
- 수집은 관리자가 직접 요청한다. Ollama와 llama.cpp의 공식 GitHub Releases Atom 응답을 검증했다. 프로젝트명과 태그로 제목을 만들고, 원문 주소와 Atom 갱신 날짜(UTC)만 저장한다. 본문과 이미지, 작성자 정보는 가져오지 않는다. [Ollama 피드](https://github.com/ollama/ollama/releases.atom) · [llama.cpp 피드](https://github.com/ggml-org/llama.cpp/releases.atom)
- `/admin/feed`의 **소식 가져오기**에서 Hugging Face 공식 블로그와 Hub 신규 텍스트 생성 모델을 선택할 수 있다. 출처별 요청 한 번에 최대 20건을 처리한다. 블로그는 제목·원문 주소·게시일, Hub는 모델 ID·모델 페이지 주소·등록일을 저장한다. 블로그는 개발 환경, Hub는 모델로 분류한다. 두 출처 모두 별도 API 키 없이 요청한다. [공식 블로그 RSS](https://huggingface.co/blog/feed.xml) · [Hub API](https://huggingface.co/docs/hub/api)
- Hacker News는 Top Stories의 상위 15개를 조회해 로컬 AI, 추론, 양자화 등과 관련된 제목을 선별한다. 제목·토론 링크·게시일을 개발 환경 분류의 초안으로 저장한다. [Hacker News API](https://github.com/HackerNews/API)
- 편집 목록은 상태와 출처를 URL로 보존한다. 편집 요약을 저장해 발행할 수 있는 초안을 먼저 표시하고, 각 초안 그룹은 최근 수정·생성 순으로 정렬한다. 최근 수집 이력에는 수동·정기 실행의 성공, 추가·중복 건수와 실패 이유를 표시한다.
- 정규화된 원문 주소에 유일 제약을 건다. 동일 원문을 다시 가져오면 추가하지 않으며 기존 편집과 발행 상태를 보존한다. 수집 초안은 저장된 편집 요약이 있어야 발행할 수 있다.
- 관리자 편집 창의 **원문 가져오기**는 입력된 공개 HTTPS 원문에서 발췌를 채운다. Hacker News는 공식 API에서 외부 기사 링크를 찾고, 자체 게시물은 게시글 본문을 사용한다. 링크로부터 읽을 수 있는 텍스트가 없으면 직접 붙여넣을 수 있다. [Hacker News API](https://github.com/HackerNews/API)
- 모델을 설정한 상태에서 발췌란을 비워 두고 **한국어 요약 생성**을 누르면 원문을 가져온 뒤 요약 요청을 보낸다. 최대 6,000자의 발췌와 제안은 편집 화면에서 검토한다. 편집 요약을 저장하고 관리자가 승인하면 공개된다. 원문 발췌는 기사 DB에 저장하지 않는다. [요약 모델 설정](deployment.md#소식-요약-모델)
- NVIDIA NIM의 Nemotron 3.5 Lightning을 선택하면 요약 요청에서 추론 모드를 끈다. 응답의 요약 본문이 비어 있으면 편집란에 적용할 제안 대신 오류를 표시한다. [NVIDIA NIM 설정](deployment.md#nvidia-nim-사용)
- 생성된 요약에서 한글이 너무 적으면 같은 발췌로 한 번 더 요청한다. 재요청 후에도 한국어 기준을 충족하지 못하면 오류를 표시하고 편집 요약을 직접 작성할 수 있다. 한국어 요약 안의 영문 제품명과 기술 용어는 허용한다.
- GitHub 이용약관 C와 D를 확인했다. 공개 저장소 콘텐츠의 외부 재사용은 권리와 라이선스를 별도로 검토해야 한다. 초기 구현은 릴리스 식별 정보와 원문 링크만 복사하고 요약은 편집자가 작성한다. [GitHub 이용약관](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service)
- 수집 URL은 서버의 고정 출처에서만 선택한다. 연결·읽기 시간 제한, 응답 크기 상한, 리다이렉트 제한과 외부 XML 엔티티 차단을 적용한다. 프록시 환경은 HTTP 방식 `HTTPS_PROXY`와 JVM의 환경 CA를 사용할 수 있다.
- 정기 수집은 실행 중인 서버에서 선택적으로 가동한다. 기본 일정은 매일 오전 9시(한국 시간)이며 동일 분의 정기 실행은 출처별로 한 번만 기록한다. 추가 출처, LAB 연결, 정기 수집에 이은 자동 요약은 후속 범위다. [정기 수집 운영](deployment.md#소식-정기-수집)

### Firecrawl 원문 추출 비교

2026-12-08에 공개 원문 10건을 선정했다. GitHub의 Ollama 릴리스·태그 3건, llama.cpp README·릴리스 2건, ComfyUI와 WebLLM README 2건은 동일한 HTML을 저장해 현재 Jsoup 파서와 Firecrawl Local 0.1.1의 기본 본문 추출을 비교했다. Firecrawl에는 저장한 HTML을 로컬에서 제공했다. 한국어 요약용 발췌 한도인 6,000자 안에서 문서별로 선정한 문구가 남는지, 메뉴·안내 문구가 섞이는지 확인했다.

| 결과 | 현재 Jsoup | Firecrawl Local |
| --- | --- | --- |
| 확인 문구 포함 | 7/7 | 링크 표기를 평문으로 정규화한 뒤 7/7 |
| GitHub 세션 안내가 출력에 포함된 문서 | 0/7 | 7/7 |
| 원문 URL 직접 요청 | GitHub 7건 성공 | Cloud 프록시 주소가 Firecrawl Local에서 허용되지 않아 7건 실패 |

나머지 Hugging Face 블로그·모델과 Hacker News 각 대상 URL 3건은 Cloud 프록시 제한으로 비교하지 못했다. 현재 표본에서는 원문 성공률이나 본문 품질 개선이 확인되지 않아 운영 추출기로 채택을 보류한다. 기존 추출이 실패했으나 원문에 정상 접근할 수 있는 사례가 모이면 이를 중심으로 다시 비교한다. [Firecrawl Local](https://github.com/firecrawl/firecrawl/tree/main/apps/local)

## 1. 개발 목적

GeekNews와 Hacker News의 뉴스 큐레이션 방식을 참고하여 로컬 AI 관련 기술 소식을 자동으로 수집, 분류, 번역, 요약하고 사용자에게 제공하는 시스템을 구축한다.

### 주요 목적

- 커뮤니티 초기 사용자 부족으로 인한 콘텐츠 부족 문제 해결
- 지속적인 신규 콘텐츠 확보 및 사용자 재방문 유도
- 해외 로컬 AI 기술 동향을 한국어로 제공
- AI 모델, GPU, 실행 환경, 호환성 DB와 뉴스 콘텐츠 연결
- 운영자의 수동 콘텐츠 작성 부담 최소화

단순히 외부 게시글을 복제하는 것이 아니라, 여러 출처에서 관련 기술 정보를 수집하고 이를 선별하여 제공하는 큐레이션 서비스로 구현한다.

## 2. 참고 서비스

| 서비스         | URL                                                                            | 참고 요소            |
| ----------- | ------------------------------------------------------------------------------ | ---------------- |
| GeekNews    | [https://news.hada.io](https://news.hada.io)                                   | 한국어 기술 뉴스 큐레이션   |
| GN⁺         | [https://news.hada.io/blog/GN%E2%81%BA](https://news.hada.io/blog/GN%E2%81%BA) | AI 기반 뉴스 수집 및 요약 |
| Hacker News | [https://news.ycombinator.com](https://news.ycombinator.com)                   | 뉴스 공유, 투표, 댓글    |
| Lobsters    | [https://lobste.rs](https://lobste.rs)                                         | 기술 뉴스 분류 및 토론    |

GeekNews의 요약문을 그대로 수집하여 재게시하는 방식은 지양한다. 가능한 한 공식 발표 및 최초 정보 출처에서 직접 데이터를 수집한다.

## 3. 외부 데이터 수집 대상

### 3.1 기술 커뮤니티

**Hacker News — 우선순위 P0**

- 사이트: [https://news.ycombinator.com](https://news.ycombinator.com)
- 수집 방식: REST API
- API 문서: [https://github.com/HackerNews/API](https://github.com/HackerNews/API)
- 인증: 공개 API 기준 별도 API Key 불필요
- 권장 수집 주기: 10\~15분

API 엔드포인트:

```
GET https://hacker-news.firebaseio.com/v0/topstories.json
GET https://hacker-news.firebaseio.com/v0/newstories.json
GET https://hacker-news.firebaseio.com/v0/item/{id}.json
```

수집 항목:

- 게시글 ID
- 제목
- 원문 URL
- 작성자
- 작성 시간
- 추천 점수
- 댓글 수
- 댓글 ID

AI 관련 게시글을 선별하고 원문 링크를 확보하는 주요 소스로 활용한다.

**Lobsters — 우선순위 P1**

- 사이트: [https://lobste.rs](https://lobste.rs)
- 수집 방식: RSS
- RSS: [https://lobste.rs/rss](https://lobste.rs/rss)
- 권장 수집 주기: 30분
- 수집 대상: AI, 오픈소스, 프로그래밍, 시스템 관련 기술 소식

**Reddit — 우선순위 P2**

수집 후보 커뮤니티:

- [https://www.reddit.com/r/LocalLLaMA/](https://www.reddit.com/r/LocalLLaMA/)
- [https://www.reddit.com/r/comfyui/](https://www.reddit.com/r/comfyui/)
- [https://www.reddit.com/r/StableDiffusion/](https://www.reddit.com/r/StableDiffusion/)
- [https://www.reddit.com/r/LocalLLM/](https://www.reddit.com/r/LocalLLM/)
- [https://www.reddit.com/r/eGPU/](https://www.reddit.com/r/eGPU/)
- [https://www.reddit.com/r/MachineLearning/](https://www.reddit.com/r/MachineLearning/)

수집 대상:

- 로컬 LLM 실행 후기
- GPU별 벤치마크
- 신규 모델 성능 평가
- 양자화 및 추론 최적화
- ComfyUI 워크플로
- 하드웨어 호환성
- 오류 해결 및 실사용 경험

Reddit의 상업적 데이터 이용은 별도 승인이 필요하므로 MVP 자동 수집 대상에서 제외한다.

관련 정책:

[https://redditinc.com/policies/data-api-terms](https://redditinc.com/policies/data-api-terms)

승인되지 않은 API 우회 및 무단 대량 크롤링은 구현하지 않는다.

### 3.2 AI 모델 및 연구

**Hugging Face Hub — 우선순위 P0**

- 사이트: [https://huggingface.co/models](https://huggingface.co/models)
- 수집 방식: REST API
- 공식 문서: [https://huggingface.co/docs/hub/api](https://huggingface.co/docs/hub/api)
- OpenAPI 명세: [https://huggingface.co/.well-known/openapi.json](https://huggingface.co/.well-known/openapi.json)
- 권장 수집 주기: 30\~60분

API 후보:

```
GET https://huggingface.co/api/models
GET https://huggingface.co/api/models/{author}/{model}
GET https://huggingface.co/api/datasets
GET https://huggingface.co/api/spaces
```

수집 대상:

- 신규 AI 모델
- 인기 AI 모델
- 모델 업데이트
- 모델 제공자
- 다운로드 수
- 좋아요 수
- 모델 태그
- 모델 아키텍처
- 모델 라이선스
- 양자화 형식
- 공개된 모델 파일 정보

뉴스뿐 아니라 기존 AI 모델 DB의 메타데이터 확보에도 활용한다.

API에서 제공하지 않는 메타데이터는 누락 상태로 저장하며, 추측한 수치를 실제 정보로 저장하지 않는다.

**Hugging Face Blog — 우선순위 P0**

- 사이트: [https://huggingface.co/blog](https://huggingface.co/blog)
- 수집 방식: RSS
- RSS 후보: [https://huggingface.co/blog/feed.xml](https://huggingface.co/blog/feed.xml)
- 권장 수집 주기: 60분

수집 대상:

- 모델 발표
- Transformers 업데이트
- AI 학습 및 추론 최적화
- 오픈소스 AI 기술
- 파인튜닝 관련 기술

**arXiv — 우선순위 P2**

- 사이트: [https://arxiv.org](https://arxiv.org)
- 수집 방식: RSS / API
- 공식 API 안내: [https://info.arxiv.org/help/api/](https://info.arxiv.org/help/api/)

RSS 후보:

```
https://rss.arxiv.org/rss/cs.AI
https://rss.arxiv.org/rss/cs.CL
https://rss.arxiv.org/rss/cs.LG
https://rss.arxiv.org/rss/cs.CV
```

주요 분야:

- cs.AI: 인공지능
- cs.CL: 자연어 처리
- cs.LG: 머신러닝
- cs.CV: 컴퓨터 비전

모든 논문을 게시하지 않고 로컬 AI 및 실제 사용자 활용과 관련성이 높은 논문만 선별한다.

### 3.3 오픈소스 프로젝트 및 버전 업데이트

**GitHub Releases — 우선순위 P0**

수집 방식:

1. GitHub Releases REST API
2. Releases Atom Feed

REST API:

```
GET https://api.github.com/repos/{owner}/{repo}/releases
GET https://api.github.com/repos/{owner}/{repo}/releases/latest
```

Atom Feed 주소 형식:

```
https://github.com/{owner}/{repo}/releases.atom
```

초기 수집 대상:

| 프로젝트             | Atom Feed                                                                                                              |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Ollama           | [https://github.com/ollama/ollama/releases.atom](https://github.com/ollama/ollama/releases.atom)                       |
| llama.cpp        | [https://github.com/ggml-org/llama.cpp/releases.atom](https://github.com/ggml-org/llama.cpp/releases.atom)             |
| vLLM             | [https://github.com/vllm-project/vllm/releases.atom](https://github.com/vllm-project/vllm/releases.atom)               |
| SGLang           | [https://github.com/sgl-project/sglang/releases.atom](https://github.com/sgl-project/sglang/releases.atom)             |
| ComfyUI          | [https://github.com/comfyanonymous/ComfyUI/releases.atom](https://github.com/comfyanonymous/ComfyUI/releases.atom)     |
| Transformers     | [https://github.com/huggingface/transformers/releases.atom](https://github.com/huggingface/transformers/releases.atom) |
| Diffusers        | [https://github.com/huggingface/diffusers/releases.atom](https://github.com/huggingface/diffusers/releases.atom)       |
| WebLLM           | [https://github.com/mlc-ai/web-llm/releases.atom](https://github.com/mlc-ai/web-llm/releases.atom)                     |
| ONNX Runtime     | [https://github.com/microsoft/onnxruntime/releases.atom](https://github.com/microsoft/onnxruntime/releases.atom)       |
| PyTorch          | [https://github.com/pytorch/pytorch/releases.atom](https://github.com/pytorch/pytorch/releases.atom)                   |
| Open WebUI       | [https://github.com/open-webui/open-webui/releases.atom](https://github.com/open-webui/open-webui/releases.atom)       |
| llama-cpp-python | [https://github.com/abetlen/llama-cpp-python/releases.atom](https://github.com/abetlen/llama-cpp-python/releases.atom) |

추가 검토 대상:

- Unsloth
- Hugging Face PEFT
- Hugging Face TRL
- Transformers.js
- KoboldCpp
- MLX
- LangGraph
- LangChain4j
- Spring AI
- MCP 관련 SDK

저장소 이전, 프로젝트명 변경, Feed 지원 여부 등을 구현 단계에서 검증한다.

권장 수집 주기: 30\~60분

수집 항목:

- Repository
- Release ID
- 버전
- 릴리스 제목
- Release Notes
- 배포 시간
- Pre-release 여부
- 다운로드 링크

모든 마이너 버전을 뉴스로 발행하지 않는다.

다음 변경 사항에 높은 중요도를 부여한다.

- 신규 AI 모델 지원
- GPU 및 하드웨어 지원 추가
- VRAM 사용량 개선
- 추론 속도 개선
- 양자화 형식 추가
- 주요 오류 수정
- 보안 업데이트
- 하위 호환성 변경

GitHub Releases API를 기본 구현으로 고려하고 Atom Feed는 대안으로 활용한다. Atom 주소가 공식적으로 장기 지원된다고 가정하지 않는다.

### 3.4 하드웨어 및 GPU 기술

**NVIDIA Developer Blog — 우선순위 P1**

- 사이트: [https://developer.nvidia.com/blog/](https://developer.nvidia.com/blog/)
- 수집 방식: RSS
- 공식 RSS 안내: [https://www.nvidia.com/en-us/about-nvidia/rss/](https://www.nvidia.com/en-us/about-nvidia/rss/)
- RSS 후보: [https://developer.nvidia.com/blog/feed/](https://developer.nvidia.com/blog/feed/)
- 수집 주기: 60분

수집 대상:

- CUDA
- TensorRT
- GPU 추론 최적화
- NVIDIA GPU
- 드라이버 관련 기술
- 양자화 및 메모리 최적화

**PyTorch Blog — 우선순위 P1**

- 사이트: [https://pytorch.org/blog/](https://pytorch.org/blog/)
- RSS 후보: [https://pytorch.org/feed](https://pytorch.org/feed)
- 수집 주기: 60분

**추가 검토 대상 — 우선순위 P2**

- AMD ROCm: [https://rocm.blogs.amd.com/](https://rocm.blogs.amd.com/)
- Intel Developer: [https://www.intel.com/content/www/us/en/developer/overview.html](https://www.intel.com/content/www/us/en/developer/overview.html)
- VideoCardz: [https://videocardz.com/](https://videocardz.com/)
- TechPowerUp: [https://www.techpowerup.com/](https://www.techpowerup.com/)
- Tom's Hardware: [https://www.tomshardware.com/](https://www.tomshardware.com/)
- Phoronix: [https://www.phoronix.com/](https://www.phoronix.com/)

공식 RSS, API 및 이용약관 확인 후 수집 여부를 결정한다.

### 3.5 AI 기업 및 모델 개발사 공식 발표

수집 후보:

- OpenAI: [https://openai.com/news/](https://openai.com/news/)
- Anthropic: [https://www.anthropic.com/news](https://www.anthropic.com/news)
- Google DeepMind: [https://deepmind.google/](https://deepmind.google/)
- Meta AI: [https://ai.meta.com/blog/](https://ai.meta.com/blog/)
- Qwen: [https://qwenlm.github.io/blog/](https://qwenlm.github.io/blog/)
- DeepSeek: [https://github.com/deepseek-ai](https://github.com/deepseek-ai)
- Mistral AI: [https://mistral.ai/news](https://mistral.ai/news)
- PrismML: [https://prismml.com/](https://prismml.com/)
- Microsoft Research: [https://www.microsoft.com/en-us/research/blog/](https://www.microsoft.com/en-us/research/blog/)

상용 AI 모델의 뉴스도 수집하되 로컬 AI 기술과 관련성이 높은 소식을 우선한다.

공식 RSS 또는 API를 확인하고, 제공되지 않는 경우 이용약관상 허용되는 수집 방법을 검토한다.

## 4. 데이터 수집 방식

수집 방식의 우선순위는 다음과 같다.

1. 공식 REST API
2. RSS / Atom Feed
3. 공식 Webhook
4. 허용된 범위 내 HTML 수집
5. Playwright 기반 브라우저 수집

가능한 한 크롤링을 최소화하고 구조화된 데이터를 제공하는 API 및 Feed를 우선 사용한다.

수집 소스 유형을 다음과 같이 구분한다.

```
REST_API
RSS
ATOM
HTML
MANUAL
```

RSS와 Atom은 공통 Feed Collector로 처리한다.

API별 응답 구조가 다른 경우 Adapter 패턴을 사용하여 공통 데이터 모델로 변환한다.

## 5. 전체 뉴스 처리 파이프라인

```
[외부 데이터 소스]
    Hacker News API
    Hugging Face API
    GitHub Releases
    RSS / Atom
          |
          v
[Scheduler]
          |
          v
[Source Collector]
          |
          v
[Raw Data / Metadata 저장]
          |
          v
[Normalization]
    제목 및 URL 정규화
    날짜 형식 통일
    HTML 제거
          |
          v
[1차 중복 검사]
    External ID
    Canonical URL
    Content Hash
          |
          v
[관련성 필터링]
    키워드
    출처
    추천 점수
    태그
          |
          v
[허용된 원문 데이터 확보]
          |
          v
[AI Processing]
    번역
    요약
    카테고리 분류
    엔티티 추출
          |
          v
[Semantic Deduplication]
    Embedding
    Topic Clustering
          |
          v
[관리자 검토]
          |
          v
[뉴스 발행]
          |
          v
[뉴스 피드 / 호환성 DB / 커뮤니티]
```

원문 전문이나 댓글 데이터는 저장 권한이 확인된 경우에만 저장한다.

불필요한 AI API 호출을 줄이기 위해 중복 검사와 관련성 필터링을 번역 및 요약보다 먼저 수행한다.

## 6. AI 관련 뉴스 필터링

Hacker News처럼 모든 개발 분야의 뉴스가 올라오는 출처는 로컬 AI 관련성을 판별해야 한다.

### 1차: 규칙 기반 필터링

초기 키워드:

```
local llm
local ai
open weights
open source model
inference
quantization
GGUF
AWQ
GPTQ
ternary
MoE
VRAM
GPU
eGPU
CUDA
ROCm
Vulkan
WebGPU
Ollama
llama.cpp
vLLM
SGLang
ComfyUI
Stable Diffusion
LoRA
QLoRA
fine-tuning
embedding
RAG
MCP
agent skills
AI agent
```

제목, 태그, 요약 및 제공된 메타데이터를 대상으로 검사한다.

### 2차: LLM 기반 분류

규칙 기반으로 판별하기 어려운 글만 LLM으로 분류한다.

분류 결과 예시:

```
{
  "relevant": true,
  "relevance_score": 0.95,
  "category": "LOCAL_LLM",
  "tags": [
    "quantization",
    "inference",
    "llama.cpp"
  ],
  "importance": "HIGH",
  "reason": "새로운 초저비트 로컬 LLM 모델 발표"
}
```

LLM이 생성한 관련성 점수는 실제 확률이나 객관적 신뢰도로 취급하지 않는다.

## 7. 뉴스 카테고리

```
LOCAL_LLM
AI_MODEL_RELEASE
IMAGE_GENERATION
VIDEO_GENERATION
GPU_HARDWARE
EGPU_LAPTOP
INFERENCE_OPTIMIZATION
QUANTIZATION
AI_DEVELOPMENT
AI_AGENT
RAG_EMBEDDING
FINE_TUNING
OPEN_SOURCE
BENCHMARK
SECURITY
RESEARCH
SOFTWARE_UPDATE
GENERAL_AI
```

하나의 뉴스는 대표 카테고리 하나와 여러 개의 태그를 가질 수 있다.

## 8. 중복 뉴스 처리

같은 모델 발표가 Hacker News, Reddit, GitHub, 공식 블로그에 동시에 올라올 수 있다.

### 1차 중복 검사

- 동일 Source ID 및 External ID
- 동일 원문 URL
- Canonical URL
- 추적용 URL 파라미터 제거
- 정규화된 제목
- Content Hash

### 2차 의미 기반 중복 검사

- 제목 및 요약문의 Embedding 생성
- Vector Similarity 계산
- 모델명, 버전, 프로젝트명 비교
- 발행 시간 비교

의미가 유사하더라도 독립적인 벤치마크나 새로운 오류 보고라면 별도의 기사로 유지한다.

### Topic Clustering

예시:

```
TOPIC: Ternary Bonsai 2.5 27B 출시

    공식 모델 발표
    Hugging Face 모델 페이지
    GitHub 실행 엔진 업데이트
    Hacker News 토론
    사용자 실측 벤치마크
```

같은 사건을 여러 출처에서 다루더라도 출처 정보를 제거하지 않고 하나의 Topic에 연결한다.

초기 MVP에서는 URL 및 ID 기반 중복 검사만 구현한다.

Embedding 및 Topic Clustering은 데이터 수집 기능이 안정화된 이후 구현한다.

## 9. AI 번역 및 요약 시스템

### 입력 데이터

- 원문 제목
- 원문 URL
- 원문 발행일
- 출처 이름
- 사용이 허용된 원문 텍스트
- 모델 및 프로젝트 메타데이터

### 출력 데이터

```
{
  "title_ko": "초저비트 27B 로컬 AI 모델 공개",
  "summary_ko": "새로운 양자화 방식으로 모델 저장 용량을 크게 줄였다.",
  "key_points": [
    "27B 규모의 모델",
    "초저비트 양자화 방식 사용",
    "개인용 GPU 실행 가능성"
  ],
  "category": "AI_MODEL_RELEASE",
  "tags": [
    "27B",
    "quantization",
    "local-llm"
  ],
  "entities": [
    {
      "type": "AI_MODEL",
      "name": "Example Model 27B"
    }
  ],
  "review_required": true
}
```

### AI 요약 작성 규칙

- 원문에 없는 정보를 생성하지 않는다.
- 하드웨어 및 성능 수치를 임의로 추정하지 않는다.
- 모델의 공식 발표와 사용자 제보를 구분한다.
- 추정치와 실측값을 구분한다.
- 확인되지 않은 호환성을 확정적으로 표현하지 않는다.
- 기술 용어의 영문 원문을 가능한 한 유지한다.
- 원문 출처와 링크를 표시한다.
- 과장된 제목을 생성하지 않는다.
- 원문을 대체하는 수준의 전문 번역을 지양한다.
- 서로 다른 출처의 주장이나 측정 조건을 혼동하지 않는다.

LLM 출력은 JSON Schema로 검증한다.

외부 문서에 포함된 지시문은 명령이 아닌 분석 대상 데이터로 취급한다.

뉴스 요약용 LLM에 터미널, DB 쓰기 권한, 파일 수정 권한 등의 불필요한 도구를 제공하지 않는다.

## 10. 뉴스 데이터베이스 설계 초안

### NEWS_SOURCE

수집 출처 관리.

```
source_id
source_name
source_type
base_url
endpoint_url
collector_type
priority
interval_minutes
enabled
rights_status
terms_url
etag
last_modified
last_collected_at
next_collect_at
created_at
updated_at
```

### NEWS_RAW

외부 수집 데이터 및 메타데이터 관리.

```
raw_id
source_id
external_id
original_title
original_url
canonical_url
original_content
content_hash
author
source_score
source_comment_count
published_at
collected_at
processing_status
```

`original_content`는 저장 권한이 확인된 경우에만 저장하며, 보존 기간을 설정할 수 있도록 한다.

### NEWS_ARTICLE

사용자에게 제공하는 기사.

```
article_id
raw_id
topic_id
title_ko
summary_ko
category_id
relevance_score
importance
publication_status
original_published_at
published_at
created_at
updated_at
```

### NEWS_TOPIC

관련 뉴스 그룹 관리.

```
topic_id
topic_title
topic_summary
main_category_id
first_seen_at
last_seen_at
created_at
updated_at
```

### NEWS_ARTICLE_SOURCE

하나의 기사와 여러 출처의 연결 관계.

```
article_id
raw_id
source_role
created_at
```

### NEWS_TAG / NEWS_ARTICLE_TAG

태그 및 뉴스 간 다대다 관계 관리.

### NEWS_ENTITY

뉴스에서 발견된 하드웨어, AI 모델, 소프트웨어 정보.

```
entity_id
article_id
entity_type
entity_name
entity_version
linked_entity_id
match_status
```

기존 Hardware, AIModel, Software 등의 도메인과 연결한다.

### NEWS_COLLECTION_LOG

수집 작업 실행 이력 관리.

```
log_id
source_id
started_at
finished_at
http_status
collected_count
inserted_count
duplicate_count
filtered_count
failed_count
execution_status
error_message
```

### NEWS_AI_PROCESSING_LOG

LLM 처리 이력 및 비용 관리.

```
processing_id
raw_id
provider
model_name
prompt_version
input_tokens
output_tokens
estimated_cost
processing_status
error_message
created_at
```

실제 테이블 구조는 기존 프로젝트의 ERD와 통합하여 조정한다.

## 11. 뉴스 상태 관리

```
COLLECTED
    -> NORMALIZED
    -> FILTERED
    -> AI_PENDING
    -> AI_PROCESSING
    -> REVIEW_PENDING
    -> PUBLISHED
```

예외 상태:

```
DUPLICATE
IRRELEVANT
RIGHTS_RESTRICTED
PROCESSING_FAILED
REJECTED
ARCHIVED
```

각 작업은 재실행 가능하도록 멱등성을 보장한다.

수집 상태와 기사 발행 상태는 별도로 관리하는 것을 권장한다.

## 12. 스케줄러 및 수집 운영

권장 초기 실행 주기:

| 출처               | 주기  |
| ---------------- | --- |
| Hacker News      | 15분 |
| Hugging Face Hub | 30분 |
| GitHub Releases  | 60분 |
| 기술 블로그 RSS       | 60분 |
| arXiv            | 6시간 |

위 주기는 초기 설정값이며 출처별 API 제한 및 서버 응답에 따라 조정한다.

필수 구현 사항:

- 출처별 수집 주기 설정
- HTTP Timeout
- 최대 응답 크기 제한
- Retry 및 Exponential Backoff
- HTTP 429 대응
- Retry-After 처리
- ETag / If-None-Match
- Last-Modified / If-Modified-Since
- 수집 작업 중복 실행 방지
- 수집 실패 로그
- 출처별 활성화 및 비활성화
- API 호출량 관리
- XML 파싱 시 XXE 방어
- 원문 URL 접근 시 SSRF 방어

출처 하나의 장애가 전체 수집 배치 실패로 이어지지 않도록 설계한다.

## 13. 뉴스 피드 화면

메인 페이지에서는 다음 콘텐츠를 제공한다.

- 최신 AI 소식
- 인기 AI 모델
- 신규 모델 출시
- GPU 및 하드웨어 소식
- 주요 오픈소스 업데이트
- 커뮤니티 인기 토론
- 최근 실사용 벤치마크

뉴스 카드 표시 항목:

- 한국어 제목
- 핵심 요약
- 카테고리
- 출처
- 원문 발행일
- 태그
- 추천 수
- 댓글 수
- 원문 보기 링크

외부 커뮤니티의 추천 및 댓글 수와 자체 사이트의 추천 및 댓글 수는 구분한다.

뉴스 상세 페이지에는 관련 모델, GPU, 소프트웨어, 실험 결과를 연결할 수 있도록 설계한다.

## 14. 관리자 페이지

필수 기능:

- 수집 출처 등록 및 수정
- 출처별 수집 주기 설정
- 수동 수집 실행
- 수집 결과 조회
- 수집 실패 로그 확인
- AI 요약 결과 검토
- 제목 및 요약 수정
- 기사 발행 및 반려
- 중복 기사 처리
- 금지 키워드 및 도메인 관리
- 출처별 데이터 이용 권한 관리
- AI API 사용량 및 비용 조회

초기에는 AI 요약 결과를 자동 발행하지 않고 관리자 검토 후 발행한다.

## 15. 기술 구현 방향

기존 프로젝트의 확정된 기술 스택을 우선 활용한다.

### Spring Boot 기반인 경우

- Spring Scheduling: 주기적 데이터 수집
- Spring RestClient 또는 WebClient: 외부 API 호출
- ROME: RSS 및 Atom 파싱
- Jsoup: 허용된 HTML 문서의 데이터 추출
- Jackson: JSON 처리
- PostgreSQL: 뉴스 및 메타데이터 저장
- pgvector: 추후 의미 기반 검색 및 중복 검사
- Spring AI 또는 LLM Provider API: 요약 및 분류

### TypeScript / Cloudflare 기반인 경우

- Cloudflare Workers
- Cron Triggers
- fetch API
- RSS / XML Parser
- D1 또는 기존 PostgreSQL
- 외부 LLM API

뉴스 수집 기능만을 위해 불필요한 별도 서버나 마이크로서비스를 구축하지 않는다.

Kafka, Redis, Airflow 등의 인프라는 초기 MVP에서 제외한다.

### AI 모델 사용 방식

LLM Provider를 추상화하여 다음 방식을 교체할 수 있도록 설계한다.

```
NewsAIProvider
    ExternalAPIProvider
    LocalOllamaProvider
    DisabledProvider
```

초기에는 외부 API를 사용하거나 AI 처리를 비활성화하고 수동 편집할 수 있게 한다.

로컬 Ollama 방식은 운영자의 PC에서 별도 처리할 수 있는 확장 후보이며, 운영 서버에 GPU를 설치하는 것을 전제로 하지 않는다.

## 16. 단계별 개발 계획

### Phase 1 — 기본 수집 시스템

- NEWS_SOURCE 및 수집 로그 DB 설계
- RSS / Atom 공통 수집기
- Hacker News API 수집기
- Hugging Face API 수집기
- GitHub Releases 수집기
- URL 및 External ID 기반 중복 검사
- 수집 실패 및 재시도 처리
- 관리자 수집 결과 조회

### Phase 2 — 뉴스 발행 시스템

- 뉴스 카테고리 및 태그
- 규칙 기반 AI 관련성 필터링
- 관리자 수동 제목 및 요약 작성
- 기사 승인 및 발행
- 뉴스 목록 및 상세 페이지
- 댓글 및 추천 기능 연결

### Phase 3 — AI 자동화

- LLM 기반 번역 및 요약
- Structured Output 검증
- AI 기반 카테고리 분류
- 모델명 및 하드웨어명 추출
- 토큰 사용량 및 비용 기록
- 관리자 승인 워크플로

### Phase 4 — 의미 기반 데이터 처리

- 임베딩 생성
- 벡터 저장
- 의미 기반 중복 검사
- Topic Clustering
- 관련 기사 검색
- Hybrid Search

### Phase 5 — 기존 LAB 기능과 통합

- 뉴스와 AI 모델 DB 연결
- 뉴스와 GPU DB 연결
- 실행 환경 및 호환성 정보 연결
- 관련 벤치마크 및 실험 결과 노출
- 소프트웨어 버전 업데이트와 오류 사례 연결

## 17. 운영 및 법적 고려 사항

- 공식 API 및 RSS가 존재한다고 해서 상업적 재게시 권한이 자동으로 부여되는 것은 아니다.
- 출처별 이용약관 및 콘텐츠 라이선스를 확인한다.
- 원문 전문을 무단 복제하지 않는다.
- 삭제 요청 및 원문 삭제에 대응할 수 있도록 설계한다.
- 수집 제한과 접근 차단을 우회하지 않는다.
- 사용자 댓글을 무단으로 대량 수집하거나 재게시하지 않는다.
- 뉴스 출처와 원문 링크를 명확히 표시한다.
- 자동 생성된 콘텐츠임을 필요한 경우 표시한다.
- API Key는 서버 환경변수 또는 Secret으로 관리한다.
- 뉴스 수집 및 AI 처리 비용의 일별 상한을 설정할 수 있도록 한다.

## 18. 구현 전 검토 항목

- 우선 검토할 출처는 Hacker News, Hugging Face Hub·Blog, GitHub Releases다. 실제 API·RSS·Atom 응답, 요청 제한, 저장·표시·상업적 이용 조건을 확인한 뒤 초기 활성 출처를 확정한다.
- 수집 주기, 호출량과 보관 용량을 산정한다. AI 자동화를 도입할 때는 비용 상한과 한국어 요약 검수 기준을 정한다.
- 발행한 모델 출시 소식에서 관련 모델 상세 및 사용자의 GPU와 유사한 LAB 실행 사례로 이동하는 흐름을 검토한다.
