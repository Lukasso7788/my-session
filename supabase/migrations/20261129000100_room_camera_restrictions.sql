create table if not exists public.room_camera_restrictions (
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  imposed_by uuid not null,
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (session_id, user_id),
  check (expires_at > starts_at and expires_at <= starts_at + interval '24 hours')
);

alter table public.room_camera_restrictions enable row level security;
revoke all on public.room_camera_restrictions from public, anon, authenticated;
grant select, insert, update, delete on public.room_camera_restrictions to service_role;
