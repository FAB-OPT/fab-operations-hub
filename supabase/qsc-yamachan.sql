-- ════════════════════════════════════════════════════════════════════
-- QSC ยามะจัง: ผลตรวจสาขา + รูปถ่าย (modules/qsc-yamachan.html)
--
-- โปรเจกต์: FAB HUB (pzspcjqlxoqnbtvlfjsy)
-- วิธีใช้: Supabase → SQL Editor → วางทั้งไฟล์ → Run (รันซ้ำได้ ไม่พัง)
--
--   · 1 แถว = การตรวจ 1 ครั้ง · data = รายข้อทั้งหมด (โหลดเฉพาะตอนเปิดดูใบนั้น)
--   · ส่งแล้วแก้ไม่ได้: สิทธิ์ update มีแค่ช่อง deleted / deleted_at / deleted_by
--   · ลบ = ติดธง deleted กู้คืนได้ · ไม่มีสิทธิ์ delete จริง
--   · รูปอยู่ใน bucket qsc-photos (ไม่สาธารณะ เปิดดูผ่านลิงก์ชั่วคราว) เพิ่มได้ ทับ/ลบไม่ได้
--   · สิทธิ์รายคนคุมที่หน้าสิทธิ์ของฮับ (qscyama) เหมือนโมดูลอื่น
-- ════════════════════════════════════════════════════════════════════

create table if not exists public.qsc_records (
  id            text primary key check (id ~ '^YMC-[0-9]{8}-[0-9]{6}-[A-Z0-9]{3,8}$'),
  branch_code   text not null,
  branch_name   text not null default '',
  inspect_date  date not null,
  inspector     text not null default '',
  inspector_code text not null default '',
  auditee       text not null default '',
  started_at    timestamptz,
  ended_at      timestamptz,
  score         numeric(5,2),
  grade         text not null default '',
  pass          int not null default 0,
  fail          int not null default 0,
  na            int not null default 0,
  critical      int not null default 0,
  sections      jsonb not null default '{}'::jsonb,   -- {A1:{p,f,n,t}, …}
  fails         jsonb not null default '[]'::jsonb,   -- [{code,title}] ใช้สรุปข้อที่ไม่ผ่านบ่อย
  data          jsonb not null default '{}'::jsonb,
  deleted       boolean not null default false,
  deleted_at    timestamptz,
  deleted_by    text not null default '',
  created_at    timestamptz not null default now()
);
create index if not exists qsc_records_date_idx on public.qsc_records (inspect_date desc) where not deleted;

alter table public.qsc_records enable row level security;
drop policy if exists qsc_records_select on public.qsc_records;
drop policy if exists qsc_records_insert on public.qsc_records;
drop policy if exists qsc_records_update on public.qsc_records;
create policy qsc_records_select on public.qsc_records for select to authenticated using (true);
create policy qsc_records_insert on public.qsc_records for insert to authenticated with check (not deleted);
create policy qsc_records_update on public.qsc_records for update to authenticated using (true) with check (true);
revoke all on public.qsc_records from anon, authenticated;
grant select, insert on public.qsc_records to authenticated;
grant update (deleted, deleted_at, deleted_by) on public.qsc_records to authenticated;

-- หัวข้อตรวจ (เก็บในฐานข้อมูล ไม่ใส่ในไฟล์ เพราะ repo ของฮับเป็น public) · แอปอ่านเฉพาะ rev ที่กำหนดไว้
create table if not exists public.qsc_checklists (
  rev        text primary key,
  sections   jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.qsc_checklists enable row level security;
drop policy if exists qsc_checklists_select on public.qsc_checklists;
create policy qsc_checklists_select on public.qsc_checklists for select to authenticated using (true);
revoke all on public.qsc_checklists from anon, authenticated;
grant select on public.qsc_checklists to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('qsc-photos', 'qsc-photos', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;
drop policy if exists qsc_photos_select on storage.objects;
drop policy if exists qsc_photos_insert on storage.objects;
create policy qsc_photos_select on storage.objects for select to authenticated using (bucket_id = 'qsc-photos');
create policy qsc_photos_insert on storage.objects for insert to authenticated with check (bucket_id = 'qsc-photos');
