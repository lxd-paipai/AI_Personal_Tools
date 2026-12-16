-- 派享（PaiXiang）Cloudflare D1 初始化表结构

CREATE TABLE IF NOT EXISTS shares (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL, -- 'file' | 'text'
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  file_name TEXT,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  text_content TEXT,
  storage_backend TEXT NOT NULL, -- 'inline' | 'r2' | 'd1-chunks' | 'local-fs'
  storage_key TEXT,
  visibility TEXT NOT NULL DEFAULT 'private', -- 'private' | 'public'
  max_downloads INTEGER, -- NULL 表示不限次数
  download_count INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT, -- ISO 8601 字符串，NULL 表示永不过期
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_shares_code ON shares(code);
CREATE INDEX IF NOT EXISTS idx_shares_visibility_created ON shares(visibility, created_at DESC);

CREATE TABLE IF NOT EXISTS share_chunks (
  share_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  data TEXT NOT NULL, -- Base64 编码分片（每片原始字节 <= 512KB，确保单行远小于 D1 2MB 上限）
  PRIMARY KEY (share_id, chunk_index),
  FOREIGN KEY (share_id) REFERENCES shares(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS services (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '我的服务',
  target_url TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'link', -- 'link' | 'iframe' | 'proxy'
  visibility TEXT NOT NULL DEFAULT 'public', -- 'public' | 'admin'
  icon TEXT NOT NULL DEFAULT 'globe',
  accent TEXT NOT NULL DEFAULT 'indigo',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_services_slug ON services(slug);

CREATE TABLE IF NOT EXISTS shortlinks (
  slug TEXT PRIMARY KEY,
  target_url TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  clicks INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
