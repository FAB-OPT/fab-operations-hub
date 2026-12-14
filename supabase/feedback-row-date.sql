-- แก้วันที่ของแถว Customer Feedback (หน้าแก้ไขคอมเมนต์ / แก้ไขเคส Facebook)
-- โปรเจกต์: FAB HUB · วิธีใช้: Supabase > SQL Editor > วางทั้งไฟล์ > Run (รันซ้ำได้)
-- ต้องรัน supabase/feedback.sql มาก่อน (รันแล้ว)
--
-- แก้ได้เมื่อ:
--   · แถวในชุดที่ยังรอตรวจ (staging / drop) ทุกช่องทาง
--   · เคส Facebook ที่ลงระบบแล้ว (เหมือนช่องติดตามเคส ซึ่งแก้ได้หลังอนุมัติ)
-- ไม่เปลี่ยนช่วงวันที่ของชุด (d_from / d_to)

create or replace function public.fb_row_date(p_id bigint, p_d date)
returns jsonb language plpgsql as $$
begin
  if p_d is null then return jsonb_build_object('ok', false, 'error', 'ไม่มีวันที่'); end if;
  if p_d < date '2020-01-01' or p_d > current_date + 1 then
    return jsonb_build_object('ok', false, 'error', 'วันที่อยู่นอกช่วงที่รับได้');
  end if;
  update public.fb_rows r set d = p_d, edited = true, updated_at = now()
   where r.id = p_id
     and (
       (r.state in ('staging', 'drop') and exists (select 1 from public.fb_batches b where b.id = r.batch_id and b.status = 'staging'))
       or (r.state = 'live' and r.channel = 'facebook')
     );
  if not found then return jsonb_build_object('ok', false, 'error', 'แถวนี้แก้วันที่ไม่ได้ (ชุดอนุมัติแล้วหรือไม่พบ)'); end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.fb_row_date(bigint, date) from public, anon;
grant execute on function public.fb_row_date(bigint, date) to authenticated;

notify pgrst, 'reload schema';
