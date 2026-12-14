-- เปลี่ยนแบรนด์ของแถว Customer Feedback (Santa Fe KT <-> FS) ในชุดที่ยังรอตรวจ
-- ใช้ตอนจับคู่สาขา: ไฟล์ Facebook ฟอร์มใหม่ไม่มีรหัสสาขา ระบบตั้งเป็น KT ไว้ก่อน ถ้าจับคู่ได้สาขา FS (8xxx) ต้องเปลี่ยนแบรนด์ตาม
-- โปรเจกต์: FAB HUB · วิธีใช้: Supabase > SQL Editor > วางทั้งไฟล์ > Run (รันซ้ำได้)
-- ต้องรัน supabase/feedback.sql มาก่อน (รันแล้ว)

create or replace function public.fb_rows_brand(p_batch uuid, p_ids bigint[], p_b text)
returns jsonb language plpgsql as $$
declare
  v_n int;
begin
  if p_b is null or p_b not in ('KT', 'FS') then
    return jsonb_build_object('ok', false, 'error', 'แบรนด์ไม่ถูกต้อง');
  end if;
  if not exists (select 1 from public.fb_batches where id = p_batch and status = 'staging') then
    return jsonb_build_object('ok', false, 'error', 'ชุดนี้อนุมัติแล้วหรือไม่พบ');
  end if;
  update public.fb_rows r set b = p_b, edited = true, updated_at = now()
   where r.batch_id = p_batch and r.id = any(p_ids) and r.state in ('staging', 'drop');
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'n', v_n);
end $$;

revoke all on function public.fb_rows_brand(uuid, bigint[], text) from public, anon;
grant execute on function public.fb_rows_brand(uuid, bigint[], text) to authenticated;

notify pgrst, 'reload schema';
