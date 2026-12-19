/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly HAS_DEFAULT_MUSIC: boolean;
  readonly HAS_SAR_ART: boolean;
  /** Set to `true` at build time for static-only hosts (e.g. GitHub Pages) without `/api/*` endpoints. */
  readonly VITE_STATIC_HOST?: string;
  /** Legacy optional flag retained for type compatibility. */
  readonly VITE_SHOW_DAFEIYU?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
