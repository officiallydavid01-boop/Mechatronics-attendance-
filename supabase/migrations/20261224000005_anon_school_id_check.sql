-- Fix: student signup checks whether a school ID is free before the account
-- exists, so the caller is still anonymous. 0003 revoked EXECUTE from anon,
-- which made every student signup fail with 42501 permission denied.
-- The function only returns a boolean (ID taken or not); it exposes no data.

grant execute on function public.is_school_id_available(text) to anon, authenticated;
