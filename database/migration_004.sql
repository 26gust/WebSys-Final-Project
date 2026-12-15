-- Defense in depth for the cross-student admin history view.
begin;
create function public.admin_transaction_history(p_session text)
returns table (
    id uuid, student_number text, document_type text, pickup_date date,
    pickup_time text, created_at timestamp, status text, closed_at timestamptz
)
language sql stable security invoker set search_path = pg_catalog as $$
    select a.id, a.student_number::text, a.document_type::text, a.pickup_date,
           a.pickup_time::text, a.created_at, a.status::text, a.closed_at
    from public.appointments a
    where a.status in ('Completed', 'Cancelled')
      and exists (
          select 1 from public.portal_admins staff
          where staff.session_hash = p_session and staff.expires_at > now()
      )
$$;
revoke execute on function public.admin_transaction_history(text) from public, anon, authenticated;
grant execute on function public.admin_transaction_history(text) to service_role;
commit;
