-- Existing closed requests have no reliable handoff or cancellation time.
begin;
alter table public.appointments add column closed_at timestamptz;

create function public.stamp_request_closure() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
    if old.status in ('Completed', 'Cancelled') then
        raise exception 'REQUEST_ALREADY_CLOSED';
    end if;
    if new.status = 'Completed' then
        new.closed_at := coalesce(new.closed_at, statement_timestamp());
        if new.closed_at > statement_timestamp() or
           new.closed_at < (old.created_at at time zone 'UTC') then
            raise exception 'INVALID_PICKUP_TIME';
        end if;
    elsif new.status = 'Cancelled' then
        new.closed_at := statement_timestamp();
    else
        new.closed_at := null;
    end if;
    return new;
end $$;
revoke execute on function public.stamp_request_closure() from public, anon, authenticated;
create trigger appointments_stamp_closure before update of status, closed_at on public.appointments
for each row execute function public.stamp_request_closure();
commit;
