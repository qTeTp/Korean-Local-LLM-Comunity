import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { change, errorMessage } from "./community-api";
import {
  labPath,
  readLab,
  type Catalog,
  type Device,
  type Environment,
  type Experiment,
  type PostLabLinks,
  type PostLabSelection,
} from "./lab-api";

export function useLabData<T>(resource: string | undefined, revision = 0) {
  const [result, setResult] = useState<{
    resource: string;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (!resource) return;
    const request = new AbortController();
    readLab<T>(resource, request.signal)
      .then((data) => setResult({ resource, data }))
      .catch((error) => {
        if (!request.signal.aborted)
          setResult({ resource, error: errorMessage(error) });
      });
    return () => request.abort();
  }, [resource, revision]);
  return result?.resource === resource ? result : undefined;
}

export function CatalogPanel({ kind }: { kind: "hardware" | "models" }) {
  const catalog = useLabData<Catalog>("catalog");
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const heading = kind === "hardware" ? "GPU 카탈로그" : "모델 카탈로그";
  const matches = (name: string) =>
    name.toLowerCase().includes(query.trim().toLowerCase());
  const gpus = catalog?.data?.gpus.filter((gpu) => matches(gpu.name));
  const models = catalog?.data?.models.filter((model) =>
    matches(model.name + " " + model.provider),
  );
  return (
    <section className="panel post-detail">
      <Link to={labPath}>← 실행 사례 검색</Link>
      <h1>{heading}</h1>
      <label className="field">
        카탈로그 검색
        <input
          type="search"
          value={query}
          onChange={(event) => {
            const next = new URLSearchParams(params);
            if (event.target.value) next.set("q", event.target.value);
            else next.delete("q");
            setParams(next, { replace: true });
          }}
        />
      </label>
      {catalog?.error && <p role="alert">{catalog.error}</p>}
      {!catalog && <p role="status">카탈로그를 불러오는 중입니다.</p>}
      {kind === "hardware"
        ? gpus?.map((gpu) => (
            <article className="community-comment" key={gpu.id}>
              <h2>{gpu.name}</h2>
              <p>VRAM {gpu.vramGib} GiB</p>
              <Link to={labPath + "?" + new URLSearchParams({ gpu: gpu.name })}>
                실행 사례
              </Link>
              {" · "}
              <a href={gpu.sourceUrl}>공식 사양</a>
            </article>
          ))
        : models?.map((model) => (
            <article className="community-comment" key={model.id}>
              <h2>{model.name}</h2>
              <p>
                {model.provider} · {model.parameters} · {model.license}
              </p>
              <Link
                to={labPath + "?" + new URLSearchParams({ model: model.name })}
              >
                실행 사례
              </Link>
              {" · "}
              <a href={model.sourceUrl}>공식 모델 카드</a>
            </article>
          ))}
      {(kind === "hardware" ? gpus : models)?.length === 0 && (
        <p>일치하는 항목이 없습니다.</p>
      )}
    </section>
  );
}

export function PostLabFields({ value, previous, onChange, disabled }: {
  value: PostLabSelection;
  previous?: PostLabLinks;
  onChange: (value: PostLabSelection) => void;
  disabled: boolean;
}) {
  const catalog = useLabData<Catalog>("catalog");
  const experiments = useLabData<Experiment[]>("experiments");
  const fields = [
    { key: "gpuId", label: "GPU", options: catalog?.data?.gpus, saved: previous?.gpu },
    { key: "modelId", label: "모델", options: catalog?.data?.models, saved: previous?.model },
    { key: "experimentId", label: "공개 LAB 실험", saved: previous?.experiment,
      options: experiments?.data?.map(({ id, gpu, model, measuredOn }) => ({
        id, name: `${gpu} · ${model} · ${measuredOn}`,
      })) },
  ] as const;
  return (
    <details className="post-lab-fields">
      <summary>LAB 정보 연결 (선택)</summary>
      {(!catalog || !experiments) && <p className="form-note" role="status">LAB 목록을 불러오는 중입니다.</p>}
      {(catalog?.error || experiments?.error) && (
        <p className="form-note" role="alert">일부 LAB 목록을 불러오지 못했습니다.</p>
      )}
      {fields.map(({ key, label, options, saved }) => (
        <label className="field" key={key}>
          {label}
          <select value={value[key] ?? ""} disabled={disabled || (!options && !value[key])}
            onChange={(event) => onChange({ ...value, [key]: event.target.value || null })}>
            <option value="">연결 안 함</option>
            {value[key] && !options?.some((option) => option.id === value[key]) && (
              <option value={value[key]}>{saved?.id === value[key] ? saved.name : "기존 연결"}</option>
            )}
            {options?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      ))}
    </details>
  );
}

const stringValue = (fields: FormData, key: string) =>
  String(fields.get(key) ?? "").trim();
const numericValue = (fields: FormData, key: string) => {
  const value = stringValue(fields, key);
  return value === "" ? null : Number(value);
};

export function LabWorkspace() {
  const catalog = useLabData<Catalog>("catalog");
  const [refresh, setRefresh] = useState(0);
  const devices = useLabData<Device[]>("devices", refresh);
  const environments = useLabData<Environment[]>("environments", refresh);
  const [editing, setEditing] = useState<Device>();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: true }>();

  async function mutate(
    action: () => Promise<unknown>,
    success: string,
    done?: () => void,
  ) {
    if (busy) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      await action();
      done?.();
      setRefresh((version) => version + 1);
      setFeedback({ text: success });
    } catch (error) {
      setFeedback({ text: errorMessage(error), error: true });
    } finally {
      setBusy(false);
    }
  }

  function saveDevice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void mutate(
      () =>
        change(
          editing ? "/api/lab/devices/" + editing.id : "/api/lab/devices",
          editing ? "PUT" : "POST",
          {
            name: stringValue(fields, "name"),
            gpuId: stringValue(fields, "gpuId"),
            cpu: stringValue(fields, "cpu"),
            ramGib: numericValue(fields, "ramGib"),
            connection: stringValue(fields, "connection"),
          },
        ),
      "장치를 저장했습니다.",
      () => {
        form.reset();
        setEditing(undefined);
      },
    );
  }

  function saveEnvironment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void mutate(
      () =>
        change("/api/lab/environments", "POST", {
          deviceId: stringValue(fields, "deviceId"),
          os: stringValue(fields, "os"),
          runtime: stringValue(fields, "runtime"),
          runtimeVersion: stringValue(fields, "runtimeVersion"),
          driverVersion: stringValue(fields, "driverVersion"),
        }),
      "실행 환경을 등록했습니다.",
      () => form.reset(),
    );
  }

  return (
    <section className="panel post-detail">
      <Link to={labPath}>← 실행 사례 검색</Link>
      <h1>내 장치와 실행 환경</h1>
      {[catalog?.error, devices?.error, environments?.error]
        .filter(Boolean)
        .map((error, index) => (
          <p role="alert" key={index}>
            {error}
          </p>
        ))}
      {feedback && (
        <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>
      )}
      <h2>{editing ? "장치 수정" : "장치 등록"}</h2>
      <form key={editing?.id ?? "new"} onSubmit={saveDevice}>
        <label className="field">
          장치 이름
          <input
            name="name"
            required
            maxLength={80}
            defaultValue={editing?.name}
          />
        </label>
        <label className="field">
          그래픽 카드
          <select name="gpuId" required defaultValue={editing?.gpuId ?? ""}>
            <option value="">선택</option>
            {catalog?.data?.gpus.map((gpu) => (
              <option key={gpu.id} value={gpu.id}>
                {gpu.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          CPU
          <input name="cpu" maxLength={100} defaultValue={editing?.cpu ?? ""} />
        </label>
        <label className="field">
          시스템 RAM (GiB)
          <input
            name="ramGib"
            type="number"
            min={1}
            max={4096}
            defaultValue={editing?.ramGib ?? ""}
          />
        </label>
        <label className="field">
          GPU 연결 방식
          <input
            name="connection"
            maxLength={80}
            defaultValue={editing?.connection ?? ""}
            placeholder="예: PCIe 또는 USB4 eGPU"
          />
        </label>
        <button className="primary" disabled={busy || !catalog?.data}>
          장치 저장
        </button>
        {editing && (
          <button
            type="button"
            className="text-link"
            disabled={busy}
            onClick={() => setEditing(undefined)}
          >
            수정 취소
          </button>
        )}
      </form>
      <h2>등록한 장치</h2>
      {devices?.data?.length === 0 && <p>등록된 장치가 없습니다.</p>}
      {devices?.data?.map((device) => (
        <div key={device.id} className="community-comment">
          <strong>{device.name}</strong>
          <p>
            {catalog?.data?.gpus.find((gpu) => gpu.id === device.gpuId)?.name ??
              device.gpuId}
          </p>
          <div className="community-buttons">
            <button
              className="outline"
              disabled={busy}
              onClick={() => setEditing(device)}
            >
              장치 수정
            </button>
            <button
              className="outline"
              disabled={busy}
              onClick={() => {
                if (
                  !window.confirm(
                    "내 목록에서 이 장치를 제거할까요? 이전 실행 사례는 유지됩니다.",
                  )
                )
                  return;
                void mutate(
                  () => change("/api/lab/devices/" + device.id, "DELETE"),
                  "장치를 제거했습니다.",
                  () => {
                    if (editing?.id === device.id) setEditing(undefined);
                  },
                );
              }}
            >
              장치 제거
            </button>
          </div>
        </div>
      ))}
      <h2>실행 환경 등록</h2>
      <p>
        장치 사양과 버전을 등록 당시 상태로 기록합니다. 변경된 조건은 새
        환경으로 등록하세요.
      </p>
      <form onSubmit={saveEnvironment}>
        <label className="field">
          대상 장치
          <select name="deviceId" required defaultValue="">
            <option value="">선택</option>
            {devices?.data?.map((device) => (
              <option key={device.id} value={device.id}>
                {device.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          운영체제 및 버전
          <input
            name="os"
            required
            maxLength={80}
            placeholder="예: Ubuntu 24.04"
          />
        </label>
        <label className="field">
          실행 엔진
          <input
            name="runtime"
            required
            maxLength={80}
            placeholder="예: Ollama"
          />
        </label>
        <label className="field">
          실행 엔진 버전
          <input name="runtimeVersion" required maxLength={50} />
        </label>
        <label className="field">
          GPU 드라이버 버전
          <input name="driverVersion" maxLength={50} />
        </label>
        <button className="primary" disabled={busy || !devices?.data?.length}>
          환경 저장
        </button>
      </form>
      <h2>등록한 실행 환경</h2>
      {environments?.data?.length === 0 && <p>등록된 실행 환경이 없습니다.</p>}
      {environments?.data?.map((entry) => (
        <p key={entry.id}>
          {entry.deviceName} · {entry.gpu} · {entry.os} · {entry.runtime}{" "}
          {entry.runtimeVersion}
        </p>
      ))}
      <Link to="/lab/experiments/new">실행 결과 등록으로 이동</Link>
    </section>
  );
}

export function ExperimentForm({
  onCreated,
}: {
  onCreated: (id: string) => void;
}) {
  const catalog = useLabData<Catalog>("catalog");
  const environments = useLabData<Environment[]>("environments");
  const [outcome, setOutcome] = useState("SUCCESS");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await change("/api/lab/experiments", "POST", {
        environmentId: stringValue(fields, "environmentId"),
        modelId: stringValue(fields, "modelId"),
        modelRevision: stringValue(fields, "modelRevision"),
        quantization: stringValue(fields, "quantization"),
        measuredOn: stringValue(fields, "measuredOn"),
        outcome,
        contextTokens: numericValue(fields, "contextTokens"),
        tokensPerSecond: numericValue(fields, "tokensPerSecond"),
        ttftMs: numericValue(fields, "ttftMs"),
        peakVramMib: numericValue(fields, "peakVramMib"),
        elapsedMs: numericValue(fields, "elapsedMs"),
        notes: stringValue(fields, "notes"),
        publish: fields.has("publish"),
      });
      const { id } = await response.json();
      onCreated(id);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel post-detail">
      <Link to={labPath}>← 실행 사례 검색</Link>
      <h1>실행 결과 등록</h1>
      <p>
        <Link to="/my/devices">내 장치와 실행 환경 관리</Link>
      </p>
      {environments?.data?.length === 0 && (
        <p>먼저 장치와 실행 환경을 등록해 주세요.</p>
      )}
      {(catalog?.error || environments?.error || error) && (
        <p role="alert">{error || environments?.error || catalog?.error}</p>
      )}
      <form onSubmit={submit}>
        <label className="field">
          실행 환경
          <select name="environmentId" required defaultValue="">
            <option value="">선택</option>
            {environments?.data?.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.deviceName} · {entry.gpu} · {entry.os} · {entry.runtime}{" "}
                {entry.runtimeVersion}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          모델
          <select name="modelId" required defaultValue="">
            <option value="">선택</option>
            {catalog?.data?.models.map((model) => (
              <option key={model.id} value={model.id}>
                {model.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          모델 리비전 또는 태그
          <input name="modelRevision" required maxLength={100} />
        </label>
        <label className="field">
          양자화 또는 정밀도
          <input
            name="quantization"
            required
            maxLength={50}
            placeholder="예: Q4_K_M, FP16"
          />
        </label>
        <label className="field">
          실행 날짜
          <input name="measuredOn" type="date" required min="2000-01-01" />
        </label>
        <label className="field">
          실행 결과
          <select
            value={outcome}
            onChange={(event) => setOutcome(event.target.value)}
          >
            <option value="SUCCESS">실행 성공</option>
            <option value="FAILURE">실행 실패</option>
          </select>
        </label>
        <div className="report-filters">
          <label className="field">
            컨텍스트 (토큰)
            <input name="contextTokens" type="number" min={1} max={10000000} />
          </label>
          {outcome === "SUCCESS" && (
            <label className="field">
              생성 속도 (tokens/s)
              <input
                name="tokensPerSecond"
                type="number"
                min={0.001}
                max={1000000}
                step={0.001}
              />
            </label>
          )}
          <label className="field">
            첫 토큰까지 (ms)
            <input name="ttftMs" type="number" min={1} max={86400000} />
          </label>
          <label className="field">
            최대 VRAM (MiB)
            <input name="peakVramMib" type="number" min={1} max={4194304} />
          </label>
          <label className="field">
            전체 실행 시간 (ms)
            <input name="elapsedMs" type="number" min={1} max={86400000} />
          </label>
        </div>
        <label className="field">
          측정 조건 또는 오류 요약
          <textarea
            name="notes"
            maxLength={1500}
            placeholder="공개할 수 있는 정보만 적어 주세요."
          />
        </label>
        <p>
          <label>
            <input type="checkbox" name="publish" required /> 실행 환경, 결과,
            메모를 사용자 제보로 공개합니다.
          </label>
        </p>
        <button
          className="primary"
          disabled={busy || !catalog?.data || !environments?.data?.length}
        >
          {busy ? "등록 중…" : "실행 결과 공개"}
        </button>
      </form>
    </section>
  );
}

export function ExperimentDetail({ id }: { id: string }) {
  const result = useLabData<Experiment>(
    "experiments/" + encodeURIComponent(id),
  );
  const item = result?.data;
  return (
    <article className="panel post-detail">
      <Link to={labPath}>← 실행 사례 검색</Link>
      {result?.error && <p role="alert">{result.error}</p>}
      {!result && <p role="status">실행 사례를 불러오는 중입니다.</p>}
      {item && (
        <>
          <h1>{item.model}</h1>
          <p>
            {item.outcome === "SUCCESS" ? "실행 성공" : "실행 실패"} · 사용자
            제보 (미검증) · {item.measuredOn}
          </p>
          <dl className="lab-facts">
            <dt>GPU</dt>
            <dd>
              {item.gpu} · {item.vramGib} GiB
            </dd>
            <dt>CPU / RAM</dt>
            <dd>
              {item.cpu ?? "미입력"} /{" "}
              {item.ramGib === null ? "미입력" : item.ramGib + " GiB"}
            </dd>
            <dt>GPU 연결</dt>
            <dd>{item.connection ?? "미입력"}</dd>
            <dt>운영체제</dt>
            <dd>{item.os}</dd>
            <dt>실행 엔진</dt>
            <dd>
              {item.runtime} {item.runtimeVersion}
            </dd>
            <dt>드라이버</dt>
            <dd>{item.driverVersion ?? "미입력"}</dd>
            <dt>변형</dt>
            <dd>
              {item.modelRevision} · {item.quantization}
            </dd>
            <dt>컨텍스트</dt>
            <dd>{item.contextTokens ?? "미측정"}</dd>
            <dt>생성 속도 (tokens/s)</dt>
            <dd>{item.tokensPerSecond ?? "미측정"}</dd>
            <dt>첫 토큰까지 (ms)</dt>
            <dd>{item.ttftMs ?? "미측정"}</dd>
            <dt>최대 VRAM (MiB)</dt>
            <dd>{item.peakVramMib ?? "미측정"}</dd>
            <dt>실행 시간 (ms)</dt>
            <dd>{item.elapsedMs ?? "미측정"}</dd>
          </dl>
          {item.notes && (
            <>
              <h2>측정 조건 또는 오류 요약</h2>
              <p className="dialog-body">{item.notes}</p>
            </>
          )}
          <ExperimentComparisons item={item} />
        </>
      )}
    </article>
  );
}

function ExperimentComparisons({ item }: { item: Experiment }) {
  const [open, setOpen] = useState(false);
  const resource = open && item.contextTokens !== null
    ? "experiments?" + new URLSearchParams({ comparableTo: item.id })
    : undefined;
  const results = useLabData<Experiment[]>(resource);
  return (
    <details className="lab-comparisons" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>같은 기록 조건의 결과 비교</summary>
      {item.contextTokens === null ? (
        <p>이 사례에 컨텍스트 토큰 수가 없어 같은 조건의 결과를 찾을 수 없습니다.</p>
      ) : (
        <>
          <p>GPU, 모델 변형, 실행 환경, 컨텍스트 기록이 일치하는 사용자 제보입니다. 미입력 항목과 프롬프트는 각 사례에서 확인해 주세요.</p>
          {open && !results && <p role="status">비교할 사례를 불러오는 중입니다.</p>}
          {results?.error && <p role="alert">{results.error}</p>}
          {results?.data?.length === 0 && <p>같은 기록 조건의 다른 사례가 없습니다.</p>}
          {!!results?.data?.length && (
            <div className="lab-comparison-scroll" tabIndex={0} role="region" aria-label="실행 결과 비교표">
              <table>
                <thead>
                  <tr>
                    <th scope="col">사례</th>
                    <th scope="col">실행 결과</th>
                    <th scope="col">생성 속도 (tokens/s)</th>
                    <th scope="col">첫 토큰 (ms)</th>
                    <th scope="col">최대 VRAM (MiB)</th>
                    <th scope="col">실행 시간 (ms)</th>
                  </tr>
                </thead>
                <tbody>
                  {[item, ...results.data].map((report) => (
                    <tr key={report.id}>
                      <th scope="row">
                        {report.id === item.id ? "현재 사례" : (
                          <Link to={"/lab/experiments/" + report.id}>{report.measuredOn} 사례</Link>
                        )}
                      </th>
                      <td>{report.outcome === "SUCCESS" ? "성공" : "실패"}</td>
                      <td>{report.tokensPerSecond ?? "미측정"}</td>
                      <td>{report.ttftMs ?? "미측정"}</td>
                      <td>{report.peakVramMib ?? "미측정"}</td>
                      <td>{report.elapsedMs ?? "미측정"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </details>
  );
}
