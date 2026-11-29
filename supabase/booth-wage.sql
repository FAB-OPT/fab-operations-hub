-- ════════════════════════════════════════════════════════════════════
-- ค่าแรงพนักงานบูธ เจ๊แดง (modules/booth-wage.html) · โปรเจกต์ FAB HUB (pzspcjqlxoqnbtvlfjsy)
--
-- เงินเดือนเป็นข้อมูลส่วนบุคคล และฮับล็อกอินฐานข้อมูลแบบไม่ระบุตัวตน
-- ตารางนี้จึงไม่ให้ใครอ่านตรงเลย อ่าน/เขียนได้ผ่านฟังก์ชัน bw_* ที่ตรวจ PIN ในฐานข้อมูลเท่านั้น
--   · PIN แยกตามบทบาท: admin (ดู + แก้ + ตั้ง PIN) · bzm (ดู + คำนวณ)
--   · ใส่ผิด 5 ครั้งใน 10 นาที ล็อกบทบาทนั้น 10 นาที
-- ห้ามใส่รายชื่อ เงินเดือน หรือ PIN ในไฟล์นี้ (repo เป็นสาธารณะ)
-- ตั้ง PIN ครั้งแรก:
--   insert into public.bw_pins(role, pin_hash) values ('admin', extensions.crypt('<6 หลัก>', extensions.gen_salt('bf')))
--   on conflict (role) do update set pin_hash = excluded.pin_hash;
-- รันซ้ำได้ ไม่ทำข้อมูลหาย
-- ════════════════════════════════════════════════════════════════════

create table if not exists public.bw_data (
  id         int primary key default 1 check (id = 1),
  data       jsonb not null default '{}'::jsonb,
  rev        int not null default 0,
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);
create table if not exists public.bw_pins (
  role     text primary key check (role in ('admin', 'bzm')),
  pin_hash text not null
);
create table if not exists public.bw_attempts (role text not null, at timestamptz not null default now());

alter table public.bw_data enable row level security;
alter table public.bw_pins enable row level security;
alter table public.bw_attempts enable row level security;
revoke all on public.bw_data, public.bw_pins, public.bw_attempts from public, anon, authenticated;

create or replace function public.bw__check(p_role text, p_pin text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare h text; n int;
begin
  select pin_hash into h from public.bw_pins where role = p_role;
  if h is null then return 'bad'; end if;
  perform pg_advisory_xact_lock(hashtext('bw:' || p_role));   -- ยิงพร้อมกันหลายคำขอก็นับครบ
  delete from public.bw_attempts where at < now() - interval '1 day';
  select count(*) into n from public.bw_attempts where role = p_role and at > now() - interval '10 minutes';
  if n >= 5 then return 'locked'; end if;
  if h = crypt(coalesce(p_pin, ''), h) then
    delete from public.bw_attempts where role = p_role;
    return 'ok';
  end if;
  insert into public.bw_attempts(role) values (p_role);
  return 'bad';
end $$;

create or replace function public.bw_get(p_role text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r text; d public.bw_data;
begin
  r := public.bw__check(p_role, p_pin);
  if r <> 'ok' then return jsonb_build_object('ok', false, 'error', r); end if;
  select * into d from public.bw_data where id = 1;
  return jsonb_build_object('ok', true, 'data', coalesce(d.data, '{}'::jsonb), 'rev', coalesce(d.rev, 0),
                            'at', d.updated_at, 'by', coalesce(d.updated_by, ''));
end $$;

-- p_rev = rev ที่เปิดอยู่ · มีคนแก้ไปก่อนแล้ว = conflict ไม่เขียนทับ
create or replace function public.bw_save(p_pin text, p_data jsonb, p_rev int, p_by text default '') returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r text; v int;
begin
  r := public.bw__check('admin', p_pin);
  if r <> 'ok' then return jsonb_build_object('ok', false, 'error', r); end if;
  if jsonb_typeof(p_data->'people') is distinct from 'array' or length(p_data::text) > 200000 then
    return jsonb_build_object('ok', false, 'error', 'bad_data'); end if;
  insert into public.bw_data(id) values (1) on conflict do nothing;
  update public.bw_data set data = p_data, rev = rev + 1, updated_at = now(), updated_by = left(coalesce(p_by, ''), 80)
   where id = 1 and rev = p_rev returning rev into v;
  if v is null then return jsonb_build_object('ok', false, 'error', 'conflict'); end if;
  return jsonb_build_object('ok', true, 'rev', v);
end $$;

create or replace function public.bw_set_pin(p_pin text, p_target text, p_new text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r text;
begin
  r := public.bw__check('admin', p_pin);
  if r <> 'ok' then return jsonb_build_object('ok', false, 'error', r); end if;
  if p_target not in ('admin', 'bzm') or coalesce(p_new, '') !~ '^[0-9]{6}$' then
    return jsonb_build_object('ok', false, 'error', 'bad_format'); end if;
  insert into public.bw_pins(role, pin_hash) values (p_target, crypt(p_new, gen_salt('bf')))
  on conflict (role) do update set pin_hash = excluded.pin_hash;
  delete from public.bw_attempts where role = p_target;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.bw__check(text, text) from public, anon, authenticated;
revoke all on function public.bw_get(text, text), public.bw_save(text, jsonb, int, text), public.bw_set_pin(text, text, text) from public, anon;
grant execute on function public.bw_get(text, text), public.bw_save(text, jsonb, int, text), public.bw_set_pin(text, text, text) to authenticated;
