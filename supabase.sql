-- 말문: 학습 기록 테이블 (Supabase → SQL Editor에 통째로 붙여 넣고 Run)
-- 사용자 1명당 1줄. 학습 기록 전체를 JSON 한 덩어리로 저장해요.

create table if not exists public.progress (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 보안 규칙(RLS): 로그인한 사람은 "자기 줄"만 읽고 쓸 수 있어요.
alter table public.progress enable row level security;

drop policy if exists "read own"   on public.progress;
drop policy if exists "insert own" on public.progress;
drop policy if exists "update own" on public.progress;

create policy "read own"   on public.progress for select to authenticated using (auth.uid() = user_id);
create policy "insert own" on public.progress for insert to authenticated with check (auth.uid() = user_id);
create policy "update own" on public.progress for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update on public.progress to authenticated;
