-- Adds the General Manager job, above the Restaurant Manager. Everything the Owner can do except staff logins.
-- Changes nothing that exists, and running it again does nothing.
insert into roles (name, slug, description, is_system, permissions)
select 'General Manager', 'general-manager', 'Above the Restaurant Manager. Runs the whole branch, including salaries, money, the website and branch settings.', false, permissions - 'roles.manage'
from roles where slug = 'owner'
on conflict do nothing;
