-- Run this once in your Supabase SQL Editor (or local Postgres)

create extension if not exists vector;

create table if not exists policies (
  id uuid primary key default gen_random_uuid(),
  filename text not null,
  page_count int not null,
  embedding_provider text not null default 'gemini',
  created_at timestamptz not null default now()
);

-- Safe migration if `policies` was created before `embedding_provider` existed
alter table policies
  add column if not exists embedding_provider text not null default 'gemini';

create table if not exists policy_chunks (
  id bigserial primary key,
  policy_id uuid not null references policies(id) on delete cascade,
  page_number int not null,
  chunk_index int not null,
  content text not null,
  -- 768 dims works with pgvector's HNSW index (limit is 2000 dims for vector)
  embedding vector(768) not null
);

create index if not exists idx_policy_chunks_policy_id
  on policy_chunks (policy_id);

create index if not exists idx_policy_chunks_embedding
  on policy_chunks using hnsw (embedding vector_cosine_ops);
