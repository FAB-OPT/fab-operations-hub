-- ห้องประชุม (app = mr) · ใช้ตาราง hub_docs และฟังก์ชัน mod_* เดิมของฮับ
-- โปรเจกต์: FAB HUB
-- วิธีใช้: Supabase > SQL Editor > วางทั้งไฟล์ > Run (รันซ้ำได้ ไม่พัง) · ต้องรัน hub-docs.sql, kitchen-order.sql, doc-library.sql, ops-calendar.sql มาก่อน
--
-- ก่อนรัน: ดูรายชื่อแอปที่ฐานข้อมูลใช้อยู่ตอนนี้
--   select pg_get_functiondef('public._mod_bad(text,text,text)'::regprocedure);
--   ถ้ามีแอปอื่นนอกจาก mx / bt / ko / dl / oc ให้เพิ่มแอปนั้นลงในสองฟังก์ชันด้านล่างด้วย ไม่งั้นแอปนั้นจะบันทึกไม่ได้
--
-- เก็บอะไร: bookings/<id> = การจอง 1 รายการ · holidays/<ปี ค.ศ.> = วันหยุดของปี · config/main = รายชื่อทีม

create or replace function public._mod_bad(p_app text, p_col text, p_id text)
returns text language sql immutable as $$
  select case
    when p_app not in ('mx', 'bt', 'ko', 'dl', 'oc', 'mr') then 'unknown app'
    when p_app = 'mx' and p_col not in ('config', 'rounds', 'claims', 'payees', 'payeeReq') then 'unknown collection'
    when p_app = 'bt' and p_col not in ('equipment', 'loans', 'meta') then 'unknown collection'
    when p_app = 'ko' and p_col not in ('items', 'orders', 'meta') then 'unknown collection'
    when p_app = 'dl' and p_col not in ('templates', 'fills', 'requests', 'config') then 'unknown collection'
    when p_app = 'oc' and p_col not in ('cal') then 'unknown collection'
    when p_app = 'mr' and p_col not in ('bookings', 'holidays', 'config') then 'unknown collection'
    when coalesce(p_id, '') !~ '^[A-Za-z0-9_.:\-]{1,80}$' then 'invalid id'
    else '' end;
$$;

create or replace function public.mod_docs(p_app text)
returns jsonb language sql stable as $$
  select case when p_app not in ('mx', 'bt', 'ko', 'dl', 'oc', 'mr') then jsonb_build_object('ok', false, 'error', 'unknown app')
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
