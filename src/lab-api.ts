export const labPath = "/lab/compatibility";

export type LabReference = { id: string; name: string };
export type PostLabLinks = { gpu: LabReference | null; model: LabReference | null; experiment: LabReference | null };
export type PostLabSelection = { gpuId: string | null; modelId: string | null; experimentId: string | null };

export type Catalog = {
  gpus: { id: string; name: string; vramGib: number; sourceUrl: string }[];
  models: {
    id: string;
    name: string;
    provider: string;
    parameters: string;
    license: string;
    sourceUrl: string;
  }[];
};

export type Device = {
  id: string;
  name: string;
  gpuId: string;
  cpu: string | null;
  ramGib: number | null;
  connection: string | null;
};

export type Environment = {
  id: string;
  deviceId: string;
  deviceName: string;
  gpu: string;
  os: string;
  runtime: string;
  runtimeVersion: string;
  driverVersion: string | null;
};

export type Experiment = {
  id: string;
  gpu: string;
  vramGib: number;
  cpu: string | null;
  ramGib: number | null;
  connection: string | null;
  os: string;
  runtime: string;
  runtimeVersion: string;
  driverVersion: string | null;
  model: string;
  modelRevision: string;
  quantization: string;
  outcome: "SUCCESS" | "FAILURE";
  measuredOn: string;
  contextTokens: number | null;
  tokensPerSecond: number | null;
  ttftMs: number | null;
  peakVramMib: number | null;
  elapsedMs: number | null;
  notes: string | null;
  verification: "SELF_REPORTED";
};

export async function readLab<T>(
  path: string,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch("/api/lab/" + path, { signal });
  if (response.status === 404 || response.status === 400)
    throw new Error("해당 LAB 기록을 찾을 수 없습니다.");
  if (!response.ok) throw new Error("LAB 데이터를 불러오지 못했습니다.");
  return response.json();
}
