-- Fix: classes.code and sessions.code use generate_short_code() as a column
-- default. Defaults run with the caller's privileges, so clients that insert
-- classes or sessions need EXECUTE on the function. 0003 revoked it from
-- authenticated, which made those inserts fail with 42501 permission denied.

grant execute on function public.generate_short_code(int) to authenticated, service_role;
