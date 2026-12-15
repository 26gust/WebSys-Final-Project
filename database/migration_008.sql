begin;

-- The app uses the Render API and the portal Edge Function with service_role.
-- Anonymous and user JWTs must not have direct table access, even while RLS
-- policies are absent. Keep RLS enabled as a second barrier.
revoke all privileges on table
    public.students,
    public.appointments,
    public.portal_admins,
    public.suspended_days,
    public.admin_activity
from public, anon, authenticated;

commit;
