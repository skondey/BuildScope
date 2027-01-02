-- Makes one existing account the first admin. Run it once in the Supabase SQL Editor.
--
-- 1. Sign up in BuildScope and open the verification email, like any other user.
-- 2. Replace the address below with that account's email. Do not commit your real address.
-- 3. Run. It stops with an error if the account does not exist or is not verified.
-- After this, admins choose other admins on the Admin page.
do $$
declare
  admin_email constant text := 'you@example.com';
  found_id uuid;
begin
  select u.id into found_id from auth.users u
   where lower(u.email) = lower(btrim(admin_email)) and u.email_confirmed_at is not null;
  if found_id is null then
    raise exception 'No verified account uses %. Sign up and verify the email first.', admin_email;
  end if;
  insert into public.app_admins (user_id) values (found_id) on conflict (user_id) do nothing;
end;
$$;
