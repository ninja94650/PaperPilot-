/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PAPERPILOT_ORIGIN?: string;
  readonly VITE_PAPERPILOT_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
