create function hosting_private.admin_work_counts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_app_admin() then return null; end if;
  return jsonb_build_object(
    'reports', (select count(*) from public.session_reports where status = 'open'),
    'applications', (select count(*) from hosting_private.applications where status = 'pending')
  );
end;
$$;
revoke execute on function hosting_private.admin_work_counts() from public;
grant execute on function hosting_private.admin_work_counts() to authenticated;

create function public.admin_work_counts() returns jsonb
language sql stable set search_path = '' as $$ select hosting_private.admin_work_counts(); $$;
revoke execute on function public.admin_work_counts() from public;
grant execute on function public.admin_work_counts() to authenticated;
