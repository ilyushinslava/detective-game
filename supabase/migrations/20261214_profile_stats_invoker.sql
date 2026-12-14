-- The insert trigger must see the caller's current_user to reset client-supplied stats.
ALTER FUNCTION public.enforce_initial_profile_stats() SECURITY INVOKER;
