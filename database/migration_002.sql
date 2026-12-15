-- Supabase. Requires migration_001 and pgcrypto in the extensions schema.
begin;
create table public.portal_admins (
    username text primary key,
    password_hash text not null,
    session_hash text unique,
    expires_at timestamptz,
    failures integer not null default 0,
    retry_at timestamptz
);
create table public.suspended_days (pickup_date date primary key);
alter table public.portal_admins enable row level security;
alter table public.suspended_days enable row level security;
revoke all on public.portal_admins, public.suspended_days from public, anon, authenticated;
grant select, update on public.portal_admins to service_role;
grant select, insert, delete on public.suspended_days to service_role;
grant insert, delete on public.students to service_role;

-- Serialize password checks. The same throttle covers login and account edits.
create function public.verify_portal_admin(p_name text, p_password text, p_session text, p_login boolean)
returns boolean language plpgsql set search_path = pg_catalog as $$
declare
    a public.portal_admins%rowtype;
begin
    select * into a from public.portal_admins where username=p_name for update;
    if not found or a.retry_at > now() or p_session is null then return false; end if;
    if not p_login and (a.session_hash is distinct from p_session or a.expires_at <= now()) then return false; end if;
    if p_password is null or octet_length(p_password)>72 or
        extensions.crypt(p_password,a.password_hash) is distinct from a.password_hash then
        update public.portal_admins set failures=(failures+1)%5,
            retry_at=case when failures>=4 then now()+interval '10 minutes' end
        where username=p_name;
        return false;
    end if;
    update public.portal_admins set failures=0,retry_at=null,
        session_hash=case when p_login then p_session else session_hash end,
        expires_at=case when p_login then now()+interval '4 hours' else expires_at end
    where username=p_name;
    return true;
end $$;

create function public.student_password_hash(p_password text) returns text
language sql set search_path=pg_catalog as $$
    select extensions.crypt(p_password,extensions.gen_salt('bf',10))
$$;

create function public.guard_pickup_day() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
    if new.status not in ('Cancelled','Completed') then
        perform pg_advisory_xact_lock(hashtext(new.pickup_date::text));
        if exists(select from public.suspended_days where pickup_date=new.pickup_date) then
            raise exception 'DAY_SUSPENDED';
        end if;
    end if;
    return new;
end $$;
create trigger appointments_guard_day before insert or update of pickup_date,status on public.appointments
for each row execute function public.guard_pickup_day();

-- Commit the entire reviewed move list or roll it back if bookings changed.
create function public.suspend_pickup_day(p_day date, p_moves jsonb) returns void
language plpgsql set search_path=pg_catalog as $$
declare m record;
begin
    lock table public.appointments in share row exclusive mode;
    insert into public.suspended_days values(p_day);
    for m in select * from jsonb_to_recordset(p_moves) as x(id uuid, destination date) loop
        if m.destination <= p_day then raise exception 'INVALID_MOVE'; end if;
        update public.appointments set pickup_date=m.destination
          where id=m.id and pickup_date=p_day and status not in ('Cancelled','Completed');
        if not found then raise exception 'STALE_DAY'; end if;
    end loop;
    if exists(select from public.appointments where pickup_date=p_day and status not in ('Cancelled','Completed')) then
        raise exception 'STALE_DAY';
    end if;
end $$;

-- The legacy foreign key cascades deletes. Never erase a student's history.
create function public.delete_unused_student(p_number text) returns void
language plpgsql set search_path=pg_catalog as $$
begin
    perform 1 from public.students where student_number=p_number for update;
    if not found then raise exception 'ACCOUNT_MISSING'; end if;
    if exists(select from public.appointments where student_number=p_number) then
        raise exception 'ACCOUNT_HAS_REQUESTS';
    end if;
    delete from public.students where student_number=p_number;
end $$;

revoke execute on function public.delete_unused_student(text),public.verify_portal_admin(text,text,text,boolean),
 public.student_password_hash(text),public.guard_pickup_day(),public.suspend_pickup_day(date,jsonb)
 from public, anon, authenticated;
grant execute on function public.delete_unused_student(text),public.verify_portal_admin(text,text,text,boolean),
 public.student_password_hash(text),public.guard_pickup_day(),public.suspend_pickup_day(date,jsonb)
 to service_role;
commit;
