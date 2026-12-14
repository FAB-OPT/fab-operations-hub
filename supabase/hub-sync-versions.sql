-- ════════════════════════════════════════════════════════════════════
-- ตัวนับการเปลี่ยนแปลง (ลด Egress) · โปรเจกต์ FAB HUB (pzspcjqlxoqnbtvlfjsy)
-- วิธีใช้: Supabase > SQL Editor > วางทั้งไฟล์ > Run (รันซ้ำได้ ไม่พัง)
--
-- ทำไม: หลายหน้าดึงข้อมูลทั้งชุดซ้ำทุก 5-45 วินาที (แพลนเนอร์ คำขออบรม เบิกเงิน/อุปกรณ์ บันทึกตรวจสาขา)
--   ทั้งที่ส่วนใหญ่ไม่มีอะไรเปลี่ยน
-- วิธี: เขียนตารางเมื่อไหร่ ตัวนับของตารางนั้น (และของกลุ่มย่อย เช่น แอป/แบรนด์) ขยับ +1
--   หน้าเว็บอ่านตัวนับก่อน (ไม่กี่ร้อยไบต์) ไม่ขยับ = ไม่ต้องดึงข้อมูลชุดใหญ่
-- ยังไม่รันไฟล์นี้ = หน้าเว็บดึงทุกรอบแบบเดิม (ไม่พัง)
--
-- คีย์:  planner_docs · fh_requests                  (ทั้งตาราง)
--        bc_docs + bc_docs:<col>                      (เช่น bc_docs:b/jaedang/events)
--        fqa_records + fqa_records:<brand>
--        hub_docs + hub_docs:<app>                    (mx / bt / ko …)
--        hub_config + hub_config:<key>
-- ════════════════════════════════════════════════════════════════════

create table if not exists public.sync_versions (
  k   text primary key,
  v   bigint not null default 0,
  at  timestamptz not null default now()
);
alter table public.sync_versions enable row level security;
drop policy if exists sync_versions_read on public.sync_versions;
create policy sync_versions_read on public.sync_versions for select to authenticated using (true);
revoke all on public.sync_versions from anon;
revoke insert, update, delete on public.sync_versions from authenticated;
grant select on public.sync_versions to authenticated;

create or replace function public._sv_add(p_k text)
returns void language sql security definer set search_path = public as $$
  insert into public.sync_versions (k, v, at) values (p_k, 1, now())
  on conflict (k) do update set v = public.sync_versions.v + 1, at = now();
$$;
revoke all on function public._sv_add(text) from public, anon, authenticated;

-- ทริกเกอร์: ไม่มีอาร์กิวเมนต์ = ขยับคีย์ของตาราง · มีอาร์กิวเมนต์ (ชื่อคอลัมน์) = ขยับคีย์ตาราง + คีย์ตาราง:ค่าคอลัมน์
create or replace function public._sv_bump()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  a text; b text;
begin
  perform public._sv_add(TG_TABLE_NAME);
  if TG_LEVEL = 'ROW' and TG_NARGS > 0 then
    if TG_OP <> 'INSERT' then a := to_jsonb(OLD) ->> TG_ARGV[0]; end if;
    if TG_OP <> 'DELETE' then b := to_jsonb(NEW) ->> TG_ARGV[0]; end if;
    if b is not null then perform public._sv_add(TG_TABLE_NAME || ':' || b); end if;
    if a is not null and a is distinct from b then perform public._sv_add(TG_TABLE_NAME || ':' || a); end if;
  end if;
  return null;
end $$;
revoke all on function public._sv_bump() from public, anon, authenticated;

do $$
declare
  r record;
begin
  for r in select * from (values
    ('planner_docs', null::text),
    ('fh_requests',  null),
    ('bc_docs',      'col'),
    ('fqa_records',  'brand'),
    ('hub_docs',     'app'),
    ('hub_config',   'key')
  ) as t(tbl, part) loop
    if to_regclass('public.' || r.tbl) is null then continue; end if;
    execute format('drop trigger if exists zz_sync_version on public.%I', r.tbl);
    if r.part is null then
      execute format('create trigger zz_sync_version after insert or update or delete or truncate on public.%I
                      for each statement execute function public._sv_bump()', r.tbl);
    else
      execute format('create trigger zz_sync_version after insert or update or delete on public.%I
                      for each row execute function public._sv_bump(%L)', r.tbl, r.part);
      -- ใส่แถวตั้งต้นของกลุ่มย่อยที่มีอยู่แล้ว (หน้าเว็บเชื่อสำเนาเฉพาะคีย์ที่มีแถว)
      execute format('insert into public.sync_versions (k, v) select %L || '':'' || %I, 0 from public.%I where %I is not null group by %I
                      on conflict (k) do nothing', r.tbl, r.part, r.tbl, r.part, r.part);
    end if;
    insert into public.sync_versions (k, v) values (r.tbl, 0) on conflict (k) do nothing;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ตรวจ: select * from public.sync_versions order by k;
