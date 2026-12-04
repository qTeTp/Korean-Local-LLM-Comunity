import {
  MLCEngine,
  deleteModelAllInfoInCache,
  hasModelInCache,
  prebuiltAppConfig,
  type CompletionUsage,
} from "@mlc-ai/web-llm";
import {
  benchmark,
  type BenchmarkCommand,
  type BenchmarkEvent,
  type BenchmarkResult,
} from "./webgpu-benchmark";

self.onmessage = async (event: MessageEvent<BenchmarkCommand>) => {
  const send = (message: BenchmarkEvent) => self.postMessage(message);
  try {
    if (event.data === "clear-cache") {
      await deleteModelAllInfoInCache(benchmark.model);
      send({ type: "cache-cleared" });
      return;
    }
    const result = await runBenchmark(send);
    send({ type: "result", result });
  } catch {
    send({ type: "error" });
  }
};

async function runBenchmark(send: (event: BenchmarkEvent) => void): Promise<BenchmarkResult> {
  const model = prebuiltAppConfig.model_list.find((entry) => entry.model_id === benchmark.model);
  if (!model) throw new Error("Benchmark model is absent from the WebLLM catalog");

  const cachedWeights = await hasModelInCache(benchmark.model).catch(() => null);
  const engine = new MLCEngine({
    logLevel: "ERROR",
    initProgressCallback: ({ progress }) => {
      if (Number.isFinite(progress)) {
        send({ type: "loading", progress: Math.min(1, Math.max(0, progress)) });
      }
    },
  });

  try {
    const loadStarted = performance.now();
    await engine.reload(benchmark.model);
    const loadMs = performance.now() - loadStarted;
    send({ type: "generating" });

    const started = performance.now();
    const stream = await engine.chat.completions.create({
      messages: [{ role: "user", content: benchmark.prompt }],
      temperature: benchmark.temperature,
      seed: benchmark.seed,
      max_tokens: benchmark.maxTokens,
      stream: true,
      stream_options: { include_usage: true },
    });

    let firstTokenMs: number | undefined;
    let usage: CompletionUsage | undefined;
    let finishReason: string | null = null;
    let output = "";

    for await (const chunk of stream) {
      const choice = chunk.choices[0];
      const text = choice?.delta.content;
      if (text) {
        firstTokenMs ??= performance.now() - started;
        output += text;
      }
      finishReason = choice?.finish_reason ?? finishReason;
      usage = chunk.usage ?? usage;
    }
    const generationMs = performance.now() - started;

    if (firstTokenMs === undefined || !output.trim() || !usage || usage.completion_tokens < 1) {
      throw new Error("The model did not return a complete measurement");
    }
    const speed = usage.extra?.decode_tokens_per_s;
    return {
      measuredAt: new Date().toISOString(),
      modelSource: model.model,
      modelLibrary: model.model_lib,
      cachedWeights,
      loadMs,
      generationMs,
      firstTokenMs,
      promptTokens: usage.prompt_tokens,
      completionTokens: usage.completion_tokens,
      decodeTokensPerSecond: Number.isFinite(speed) && speed > 0 ? speed : null,
      finishReason,
      output,
    };
  } finally {
    await engine.unload();
  }
}
