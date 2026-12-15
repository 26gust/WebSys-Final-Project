begin;

-- Keep the previous dashboard's two-argument suspension call working during
-- the preview rollout. Remove this wrapper when the old dashboard is retired.
create or replace function public.suspend_pickup_day(p_day date, p_moves jsonb)
returns void
language sql set search_path = pg_catalog as $$
    select public.suspend_pickup_day(p_day, p_moves,
        'MISO suspended processing for this date.')
$$;
revoke execute on function public.suspend_pickup_day(date,jsonb) from public, anon, authenticated;
grant execute on function public.suspend_pickup_day(date,jsonb) to service_role;

commit;
