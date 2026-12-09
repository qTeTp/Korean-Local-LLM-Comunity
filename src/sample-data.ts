import type { Experiment, PostLabLinks } from "./lab-api";

export const categories = {
  "local-llm": "로컬 LLM",
  troubleshooting: "질문 · 해결",
  hardware: "하드웨어",
  "image-video": "이미지 · 영상",
} as const;

export type Post = {
  author?: string | null;
  id: string;
  category: (typeof categories)[keyof typeof categories];
  title: string;
  desc: string;
  user: string;
  time: string;
  likes: number;
  comments: number;
  views?: number;
  lab?: PostLabLinks;
  tags: string[];
  icon: string;
};

export type Report = {
  experiment?: Experiment;
  id: string;
  gpu: string;
  model: string;
  quant: string;
  runtime: string;
  speed: string | null;
  status: "실행 성공" | "실행 실패";
  os: string;
};

export type NewsItem = {
  type: string;
  title: string;
  source: string;
  time: string;
};

export const initialPosts: Post[] = [
  {
    id: "qwen-on-rtx-3060",
    category: "로컬 LLM",
    title: "RTX 3060 12GB에서 Qwen 2.5 14B 돌려봤습니다",
    desc: "양자화 옵션별 속도와 메모리 사용량을 정리해봤어요. 생각보다 쓸 만하네요.",
    user: "neuraltoast",
    time: "25분 전",
    likes: 28,
    comments: 12,
    tags: ["RTX 3060", "Qwen", "Ollama"],
    icon: "🧑🏻‍💻",
  },
  {
    id: "ollama-gpu",
    category: "질문 · 해결",
    title: "Ollama에서 GPU가 인식되지 않을 때 확인할 것들",
    desc: "드라이버는 설치했는데 CPU로만 실행됩니다. 비슷한 경험 있으신가요?",
    user: "tensor_walk",
    time: "1시간 전",
    likes: 14,
    comments: 8,
    tags: ["Ollama", "Windows 11"],
    icon: "🐻",
  },
  {
    id: "usb4-egpu",
    category: "하드웨어",
    title: "eGPU 구성 한 달 후기: USB4 대역폭이 실제로 체감될까?",
    desc: "노트북과 외장 GPU 조합으로 LLM과 이미지 생성을 사용해봤습니다.",
    user: "localrunner",
    time: "3시간 전",
    likes: 36,
    comments: 19,
    tags: ["eGPU", "USB4", "실사용"],
    icon: "🦊",
  },
  {
    id: "comfyui-workflow",
    category: "이미지 · 영상",
    title: "ComfyUI 입문자를 위한 워크플로 공유",
    desc: "처음 시작하면서 정리한 기본 설정과 유용한 노드 모음입니다.",
    user: "pixel_maker",
    time: "5시간 전",
    likes: 21,
    comments: 6,
    tags: ["ComfyUI", "워크플로"],
    icon: "🎨",
  },
];
export const reports: Report[] = [
  {
    id: "llama-4090",
    gpu: "RTX 4090",
    model: "Llama 3.1 8B",
    quant: "Q4_K_M",
    runtime: "llama.cpp",
    speed: "82.4",
    status: "실행 성공",
    os: "Ubuntu 22.04",
  },
  {
    id: "qwen-4060-ti",
    gpu: "RTX 4060 Ti 16GB",
    model: "Qwen 2.5 14B",
    quant: "Q4_K_M",
    runtime: "Ollama",
    speed: "31.2",
    status: "실행 성공",
    os: "Windows 11",
  },
  {
    id: "gemma-3060",
    gpu: "RTX 3060 12GB",
    model: "Gemma 2 9B",
    quant: "Q4_K_M",
    runtime: "Ollama",
    speed: "24.8",
    status: "실행 성공",
    os: "Windows 11",
  },
  {
    id: "qwen-3060",
    gpu: "RTX 3060 12GB",
    model: "Qwen 2.5 14B",
    quant: "Q8_0",
    runtime: "Ollama",
    speed: null,
    status: "실행 실패",
    os: "Windows 11",
  },
];
export const news: NewsItem[] = [
  {
    type: "모델",
    title: "작은 모델부터 시작하는 로컬 LLM 가이드",
    source: "Hugging Face",
    time: "오늘",
  },
  {
    type: "런타임",
    title: "Ollama로 내 컴퓨터에서 모델 실행하기",
    source: "Ollama",
    time: "어제",
  },
  {
    type: "개발 환경",
    title: "llama.cpp 프로젝트와 최신 릴리스 살펴보기",
    source: "GitHub",
    time: "2일 전",
  },
];
