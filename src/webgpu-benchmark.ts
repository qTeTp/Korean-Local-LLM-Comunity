export const benchmarkPath = "/lab/benchmark";
export const benchmark = {
  protocol: "local-ai-lab-webgpu-v1",
  model: "SmolLM2-135M-Instruct-q0f16-MLC",
  engineVersion: "0.2.89",
  prompt: "List six practical ways to reduce memory use when running a language model on a personal computer. Write one short sentence for each item.",
  maxTokens: 96,
  temperature: 0,
  seed: 42,
} as const;

export type BenchmarkResult = {
  measuredAt: string;
  modelSource: string;
  modelLibrary: string;
  cachedWeights: boolean | null;
  loadMs: number;
  generationMs: number;
  firstTokenMs: number;
  promptTokens: number;
  completionTokens: number;
  decodeTokensPerSecond: number | null;
  finishReason: string | null;
  output: string;
};

export type BenchmarkCommand = "run" | "clear-cache";
export type BenchmarkEvent =
  | { type: "loading"; progress: number }
  | { type: "generating" }
  | { type: "result"; result: BenchmarkResult }
  | { type: "cache-cleared" }
  | { type: "error" };
