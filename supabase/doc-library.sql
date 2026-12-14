-- คลังเอกสาร (app = dl) · ใช้ตาราง hub_docs และฟังก์ชัน mod_* เดิมของฮับ
-- โปรเจกต์: FAB HUB (pzspcjqlxoqnbtvlfjsy)
-- วิธีใช้: Supabase > SQL Editor > วางทั้งไฟล์ > Run (รันซ้ำได้ ไม่พัง) · ต้องรัน hub-docs.sql และ kitchen-order.sql มาก่อน
--
-- ก่อนรัน: ดูรายชื่อแอปที่ฐานข้อมูลใช้อยู่ตอนนี้ (อาจมีแอปที่ไม่อยู่ในไฟล์ของ repo)
--   select pg_get_functiondef('public._mod_bad(text,text,text)'::regprocedure);
--   ถ้ามีแอปอื่นนอกจาก mx / bt / ko ให้เพิ่มแอปนั้นลงในสองฟังก์ชันด้านล่างด้วย ไม่งั้นแอปนั้นจะเขียนไม่ได้
--
-- เก็บอะไร:
--   templates = แบบฟอร์ม {name, cat, kind (pdf|xlsx), versions[{v, fileId, fields[]}], keepHistory, active}
--   fills     = ประวัติการกรอก {tpl, v, branch, values{}, title, at, by} (เฉพาะแบบฟอร์มที่เปิดเก็บประวัติ)
--   requests  = คำขอเคลือบเอกสาร {tpl, branch, qty, status, log[]}
--   config    = ค่าตั้งของโมดูล
-- ข้อมูลอยู่ที่นี่ที่เดียว (ไม่มีสำเนาในชีต) · ไฟล์แบบฟอร์มอยู่ Google Drive (อัปผ่าน Apps Script)
-- mod_docs('dl') ไม่ส่ง fills (โตเรื่อย ๆ) · หน้าเว็บอ่านประวัติผ่าน dl_history แทน
-- ฐานข้อมูลเปิดให้ทุกเครื่องที่ล็อกอินอ่านได้ การกรองตามสาขาเป็นแค่การแสดงผล ไม่ใช่การกันสิทธิ์

create or replace function public._mod_bad(p_app text, p_col text, p_id text)
returns text language sql immutable as $$
  select case
    when p_app not in ('mx', 'bt', 'ko', 'dl') then 'unknown app'
    when p_app = 'mx' and p_col not in ('config', 'rounds', 'claims', 'payees', 'payeeReq') then 'unknown collection'
    when p_app = 'bt' and p_col not in ('equipment', 'loans', 'meta') then 'unknown collection'
    when p_app = 'ko' and p_col not in ('items', 'orders', 'meta') then 'unknown collection'
    when p_app = 'dl' and p_col not in ('templates', 'fills', 'requests', 'config') then 'unknown collection'
    when coalesce(p_id, '') !~ '^[A-Za-z0-9_.:\-]{1,80}$' then 'invalid id'
    else '' end;
$$;

create or replace function public.mod_docs(p_app text)
returns jsonb language sql stable as $$
  select case when p_app not in ('mx', 'bt', 'ko', 'dl') then jsonb_build_object('ok', false, 'error', 'unknown app')
  else jsonb_build_object(
    'ok', true, 'app', p_app,
    'docs', coalesce((select jsonb_agg(jsonb_build_object('col', d.col, 'id', d.id, 'updatedAt', d.updated_at, 'data', d.data)
                                       order by d.col, d.id)
                        from public.hub_docs d
                       where d.app = p_app and not d.deleted
                         and not (p_app = 'dl' and d.col = 'fills')), '[]'::jsonb),
    'now', now(), 'serverNow', clock_timestamp())
  end;
$$;

-- ── ประวัติการกรอก: กรองสาขา / ช่วงวันที่ / แบบฟอร์ม · ใหม่สุดก่อน · ไม่เกิน 500 รายการ ──
create or replace function public.dl_history(p_branches text[] default null, p_from date default null,
                                             p_to date default null, p_tpl text default null)
returns jsonb language sql stable as $$
  select jsonb_build_object('ok', true, 'docs', coalesce((
    select jsonb_agg(jsonb_build_object('col', x.col, 'id', x.id, 'updatedAt', x.updated_at, 'data', x.data) order by x.at desc, x.id desc)
      from (select d.col, d.id, d.updated_at, d.data, coalesce(d.data ->> 'at', '') as at
              from public.hub_docs d
             -- วันตามเวลาไทย (หน้าเว็บแสดงวันไทย) · ค่า at ผิดรูปแบบ = ไม่มีวัน ไม่ทำให้ทั้งคำค้นล้ม
             cross join lateral (select case when (d.data ->> 'at') ~ '^\d{4}-\d{2}-\d{2}T[0-9:.]+(Z|[+-]\d{2}:?\d{2})?$'
                                             then ((d.data ->> 'at')::timestamptz at time zone 'Asia/Bangkok')::date end as day) z
             where d.app = 'dl' and d.col = 'fills' and not d.deleted
               and (p_branches is null or (d.data ->> 'branch') = any (p_branches))
               and (p_from is null or z.day >= p_from)
               and (p_to   is null or z.day <= p_to)
               and (p_tpl  is null or (d.data ->> 'tpl') = p_tpl)
             order by coalesce(d.data ->> 'at', '') desc, d.id desc
             limit 500) x), '[]'::jsonb));
$$;

revoke all on function public.mod_docs(text) from public, anon;
revoke all on function public.dl_history(text[], date, date, text) from public, anon;
grant execute on function public.mod_docs(text) to authenticated;
grant execute on function public.dl_history(text[], date, date, text) to authenticated;
