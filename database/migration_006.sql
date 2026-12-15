begin;
-- Retain the existing cancellation semantics for capacity, closure timestamps,
-- and older clients. Only a staff rejection carries a rejection reason.
alter table public.appointments
    add column rejection_reason text check (status = 'Cancelled' and length(btrim(rejection_reason)) between 1 and 240 or rejection_reason is null),
    add column moved_from date,
    add column move_reason text;
alter table public.suspended_days add column reason text
    check (length(btrim(reason)) between 1 and 240);

create table public.admin_activity (
    id bigint generated always as identity primary key,
    happened_at timestamptz not null default statement_timestamp(),
    username text not null,
    action text not null,
    subject text not null,
    detail text
);
alter table public.admin_activity enable row level security;
revoke all on public.admin_activity from public, anon, authenticated, service_role;
grant select, insert on public.admin_activity to service_role;

-- Only the server attaches these headers to authenticated admin writes.
-- Verify the session again and log in the same transaction as each change.
create function public.log_admin_change() returns trigger
language plpgsql set search_path=pg_catalog as $$
declare
    headers jsonb := nullif(current_setting('request.headers',true),'')::jsonb;
    operation text := headers->>'x-portal-action';
    actor text;
    target text;
    details text;
begin
    if operation is null then return null; end if;
    select username into actor from public.portal_admins
      where session_hash=headers->>'x-portal-session' and expires_at > now();
    if not found then raise exception 'ADMIN_SESSION_EXPIRED'; end if;
    if tg_table_name='students' then
        target := coalesce(new.student_number,old.student_number);
    elsif tg_table_name='suspended_days' then
        target := coalesce(new.pickup_date,old.pickup_date)::text;
        details := coalesce(new.reason,old.reason);
    else
        target := new.student_number || ' · ' || new.document_type || ' · REQ-' ||
            to_char((new.created_at at time zone 'UTC') at time zone 'Asia/Manila','YYYY') ||
            '-' || upper(right(new.id::text,4));
        if operation='advance' then
            operation := case when new.status='Processing' then 'accept' else 'ready' end;
        elsif operation='suspend' then
            operation := 'move';
            details := old.pickup_date::text || ' → ' || new.pickup_date::text;
        elsif operation='reject' then
            details := new.rejection_reason;
        end if;
    end if;
    insert into public.admin_activity(username,action,subject,detail) values(actor,operation,target,details);
    return null;
end $$;
create trigger log_account after insert or update or delete on public.students
for each row execute function public.log_admin_change();
create trigger log_request after update on public.appointments
for each row execute function public.log_admin_change();
create trigger log_closure after insert or delete on public.suspended_days
for each row execute function public.log_admin_change();

create function public.suspend_pickup_day(p_day date, p_moves jsonb, p_reason text) returns void
language plpgsql set search_path=pg_catalog as $$
declare m record;
begin
    lock table public.appointments in share row exclusive mode;
    insert into public.suspended_days (pickup_date,reason) values(p_day,p_reason);
    for m in select * from jsonb_to_recordset(p_moves) as x(id uuid, destination date) loop
        if m.destination <= p_day then raise exception 'INVALID_MOVE'; end if;
        update public.appointments set pickup_date=m.destination, moved_from=p_day, move_reason=p_reason
          where id=m.id and pickup_date=p_day and status not in ('Cancelled','Completed');
        if not found then raise exception 'STALE_DAY'; end if;
    end loop;
    if exists(select from public.appointments where pickup_date=p_day and status not in ('Cancelled','Completed')) then
        raise exception 'STALE_DAY';
    end if;
end $$;


create function public.read_admin_activity(p_session text)
returns setof public.admin_activity language sql stable security invoker set search_path=pg_catalog as $$
    select * from public.admin_activity where exists(
        select 1 from public.portal_admins where session_hash=p_session and expires_at>now()
    )
$$;
revoke execute on function public.log_admin_change(),public.suspend_pickup_day(date,jsonb,text),
 public.read_admin_activity(text) from public, anon, authenticated;
grant execute on function public.log_admin_change(),public.suspend_pickup_day(date,jsonb,text),
 public.read_admin_activity(text) to service_role;

create function public.admin_request_history(p_session text)
returns table (
    id uuid, student_number text, document_type text, pickup_date date,
    pickup_time text, created_at timestamp, status text, closed_at timestamptz, rejection_reason text
)
language sql stable security invoker set search_path = pg_catalog as $$
    select a.id, a.student_number::text, a.document_type::text, a.pickup_date,
           a.pickup_time::text, a.created_at, a.status::text, a.closed_at, a.rejection_reason
    from public.appointments a
    where a.status in ('Completed', 'Cancelled')
      and exists (
          select 1 from public.portal_admins staff
          where staff.session_hash = p_session and staff.expires_at > now()
      )
$$;
revoke execute on function public.admin_request_history(text) from public, anon, authenticated;
grant execute on function public.admin_request_history(text) to service_role;
commit;
