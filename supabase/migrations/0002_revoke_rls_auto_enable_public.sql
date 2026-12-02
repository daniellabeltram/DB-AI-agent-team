-- Owner decision 2026-12-02: the project shipped with public.rls_auto_enable() (security definer, owned by postgres,
-- not created by this repo) callable by anon and authenticated through /rest/v1/rpc. The security advisor flagged it.
-- Applied to the production project (see supabase-config.ts). The function stays usable from the dashboard (postgres).
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
