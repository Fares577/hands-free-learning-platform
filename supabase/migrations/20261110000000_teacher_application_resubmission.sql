-- Allow the owner of a rejected teacher application to edit and resubmit that same application.
-- The applicant remains a student until an AAL2 administrator approves it.
create function public.resubmit_teacher_application(p_subject text, p_qualifications text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.is_verified_user() or not private.current_user_has_role('student'::public.app_role) then
    raise exception 'Verified student account required.' using errcode = '42501';
  end if;

  update public.teacher_applications
    set subject_area = pg_catalog.btrim(p_subject),
        qualifications = pg_catalog.btrim(p_qualifications),
        status = 'pending',
        decision_note = null,
        decided_by = null,
        decided_at = null
    where applicant_id = (select auth.uid())
      and status = 'rejected'
    returning id into v_id;

  if not found then
    raise exception 'Rejected teacher application required.' using errcode = '22023';
  end if;

  return v_id;
end;
$$;

revoke all on function public.resubmit_teacher_application(text,text) from public, anon, authenticated;
grant execute on function public.resubmit_teacher_application(text,text) to authenticated;