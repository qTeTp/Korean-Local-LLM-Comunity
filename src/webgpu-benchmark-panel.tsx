import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { labPath } from "./lab-api";
import {
  benchmark,
  type BenchmarkCommand,
  type BenchmarkEvent,
  type BenchmarkResult,
} from "./webgpu-benchmark";

type Support = { ready: boolean; message: string };
type RunState =
  | { type: "idle" | "generating" | "clearing" }
  | { type: "loading"; progress: number }
  | { type: "result"; result: BenchmarkResult }
  | { type: "notice" | "error"; message: string };

async function probeWebGPU(): Promise<Support> {
  if (!window.isSecureContext) {
    return { ready: false, message: "HTTPS 또는 localhost에서 이 페이지를 열어 주세요." };
  }
  if (!navigator.gpu) {
    return { ready: false, message: "현재 브라우저에서 WebGPU를 사용할 수 없습니다." };
  }
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
      return { ready: false, message: "브라우저에서 사용할 수 있는 WebGPU 장치를 찾지 못했습니다." };
    }
    if (!adapter.features.has("shader-f16")) {
      return { ready: false, message: "감지한 GPU는 이 모델에 필요한 FP16 셰이더를 지원하지 않습니다." };
    }
    return { ready: true, message: "WebGPU와 FP16 셰이더를 사용할 수 있습니다." };
  } catch {
    return { ready: false, message: "WebGPU 장치 지원을 확인하지 못했습니다." };
  }
}

export function WebGpuBenchmarkPanel() {
  const [support, setSupport] = useState<Support>();
  const [run, setRun] = useState<RunState>({ type: "idle" });
  const active = useRef<{ worker: Worker; timeout: number } | null>(null);
  const busy = run.type === "loading" || run.type === "generating" || run.type === "clearing";

  function stopWorker() {
    const job = active.current;
    if (!job) return;
    active.current = null;
    window.clearTimeout(job.timeout);
    job.worker.terminate();
  }

  useEffect(() => {
    let mounted = true;
    void probeWebGPU().then((status) => {
      if (mounted) setSupport(status);
    });
    return () => {
      mounted = false;
      stopWorker();
    };
  }, []);

  function start(command: BenchmarkCommand) {
    if (active.current || (command === "run" && !support?.ready)) return;
    setRun(command === "run" ? { type: "loading", progress: 0 } : { type: "clearing" });
    const error = command === "run"
      ? "벤치마크를 완료하지 못했습니다. 모델 다운로드 연결과 GPU 메모리를 확인해 주세요."
      : "모델 캐시를 삭제하지 못했습니다.";
    let worker: Worker;
    try {
      worker = new Worker(new URL("./webgpu-benchmark.worker.ts", import.meta.url), { type: "module" });
    } catch {
      setRun({ type: "error", message: error });
      return;
    }
    const timeout = window.setTimeout(() => {
      stopWorker();
      setRun({ type: "error", message: "시간 제한에 도달해 작업을 종료했습니다." });
    }, command === "run" ? 300_000 : 15_000);
    active.current = { worker, timeout };

    worker.onmessage = (event: MessageEvent<BenchmarkEvent>) => {
      if (active.current?.worker !== worker) return;
      switch (event.data.type) {
        case "loading":
        case "generating":
          setRun(event.data);
          return;
        case "result":
          stopWorker();
          setRun(event.data);
          return;
        case "cache-cleared":
          stopWorker();
          setRun({ type: "notice", message: "이 모델의 캐시를 삭제했습니다." });
          return;
        case "error":
          stopWorker();
          setRun({ type: "error", message: error });
      }
    };
    worker.onerror = worker.onmessageerror = () => {
      if (active.current?.worker !== worker) return;
      stopWorker();
      setRun({ type: "error", message: error });
    };
    worker.postMessage(command);
  }

  return (
    <section className="panel post-detail">
      <Link to={labPath}>← 실행 사례 검색</Link>
      <h1>WebGPU 벤치마크</h1>
      <p>브라우저에서 SmolLM2 135M 모델을 실행해 첫 토큰 지연과 생성 속도를 측정합니다.</p>
      <dl className="lab-facts">
        <dt>모델 형식</dt>
        <dd>FP16 · WebLLM {benchmark.engineVersion}</dd>
        <dt>첫 실행 다운로드</dt>
        <dd>약 300 MB</dd>
        <dt>출력 제한</dt>
        <dd>{benchmark.maxTokens}토큰</dd>
      </dl>
      <p role={support && !support.ready ? "alert" : "status"}>
        {support?.message ?? "브라우저의 WebGPU 지원을 확인하고 있습니다."}
      </p>
      <div className="community-buttons">
        <button className="primary" disabled={!support?.ready || busy} onClick={() => start("run")}>
          벤치마크 실행
        </button>
        <button
          className="outline"
          disabled={busy || !("caches" in window)}
          onClick={() => start("clear-cache")}
        >
          모델 캐시 삭제
        </button>
        {busy && (
          <button className="outline" onClick={() => {
            stopWorker();
            setRun({ type: "notice", message: "작업을 취소했습니다." });
          }}>
            취소
          </button>
        )}
      </div>
      {run.type === "loading" && (
        <div className="benchmark-progress">
          <p role="status">모델 파일을 준비하고 있습니다.</p>
          <progress aria-label="모델 준비 진행률" value={run.progress} max={1} />
        </div>
      )}
      {run.type === "generating" && <p role="status">첫 토큰 지연과 생성 속도를 측정 중입니다.</p>}
      {run.type === "clearing" && <p role="status">모델 캐시를 삭제하고 있습니다.</p>}
      {run.type === "notice" && <p role="status">{run.message}</p>}
      {run.type === "error" && <p role="alert">{run.message}</p>}
      {run.type === "result" && <BenchmarkResults result={run.result} />}
    </section>
  );
}

const numbers = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });

function BenchmarkResults({ result }: { result: BenchmarkResult }) {
  const exportData = JSON.stringify({ ...benchmark, ...result }, null, 2);
  const speed = result.decodeTokensPerSecond;
  const cacheLabel = result.cachedWeights === null ? "확인 불가" : result.cachedWeights ? "있음" : "없음";

  return (
    <section aria-label="측정 결과">
      <h2>측정 결과</h2>
      <p>현재 브라우저에 표시된 결과입니다. JSON 파일로 저장할 수 있습니다.</p>
      <dl className="lab-facts">
        <dt>첫 토큰까지</dt><dd>{numbers.format(result.firstTokenMs)} ms</dd>
        <dt>생성 속도</dt><dd>{speed === null ? "미측정" : numbers.format(speed) + " tokens/s"}</dd>
        <dt>모델 준비 시간</dt><dd>{numbers.format(result.loadMs / 1000)}초</dd>
        <dt>전체 생성 시간</dt><dd>{numbers.format(result.generationMs / 1000)}초</dd>
        <dt>입력 / 생성 토큰</dt><dd>{result.promptTokens} / {result.completionTokens}</dd>
        <dt>실행 전 모델 가중치 캐시</dt><dd>{cacheLabel}</dd>
      </dl>
      <details>
        <summary>고정 프롬프트와 생성 결과</summary>
        <p>{benchmark.prompt}</p>
        <p className="dialog-body">{result.output}</p>
      </details>
      <p>
        <a className="outline" download="local-ai-lab-webgpu.json" href={"data:application/json;charset=utf-8," + encodeURIComponent(exportData)}>
          결과 JSON 저장
        </a>
      </p>
    </section>
  );
}
