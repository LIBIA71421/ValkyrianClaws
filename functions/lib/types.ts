export interface D1PreparedStatement {
  bind(...values: Array<string | number | null | ArrayBuffer>): D1PreparedStatement;
  first<T = Record<string, unknown>>(columnName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Result<T = Record<string, unknown>> {
  success: boolean;
  results: T[];
  meta: { changes: number };
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

export interface R2Bucket {
  get(key: string): Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string } } | null>;
  put(key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  delete(key: string): Promise<void>;
}

export interface WorkersAI {
  run(
    model: string,
    input: { messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>; max_tokens: number; temperature: number },
  ): Promise<{ response?: string }>;
}

export interface CloudflareEnv {
  DB: D1Database;
  MEDIA: R2Bucket;
  AI?: WorkersAI;
  ADMIN_EMAIL?: string;
  SESSION_SECRET?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  DEV_LOGIN_CODE?: string;
  MAX_UPLOAD_BYTES?: string;
  AI_MODEL?: string;
}

export interface PagesContext {
  request: Request;
  env: CloudflareEnv;
  params: Record<string, string | string[]>;
}
