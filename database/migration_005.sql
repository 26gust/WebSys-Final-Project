-- Preserve existing duplicate groups. Only new submissions acquire this guard.
begin;
create function public.prevent_duplicate_request() returns trigger
language plpgsql set search_path = pg_catalog as $$
declare
    reason text := lower(btrim(regexp_replace(new.purpose, '[[:space:]]+', ' ', 'g')));
begin
    if new.status not in ('Completed','Cancelled') then
        -- Serialize inserts for this student across dates. The two-key lock
        -- namespace is separate from the daily capacity lock in migration 001.
        perform pg_advisory_xact_lock(5, hashtext(new.student_number));
        if exists (
            select 1 from public.appointments a
             where a.student_number = new.student_number
               and a.document_type = new.document_type
               and a.status not in ('Completed','Cancelled')
               and lower(btrim(regexp_replace(a.purpose, '[[:space:]]+', ' ', 'g'))) = reason
        ) then
            raise exception 'DUPLICATE_REQUEST';
        end if;
    end if;
    return new;
end $$;
revoke execute on function public.prevent_duplicate_request() from public, anon, authenticated;
create trigger appointments_check_duplicate before insert on public.appointments
for each row execute function public.prevent_duplicate_request();
commit;
