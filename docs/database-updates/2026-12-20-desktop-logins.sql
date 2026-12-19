-- Desktop app logins are kept apart from website logins. Adds columns only; every login that exists stays a website login.
alter table staff_users add column if not exists app text not null default 'web';
alter table staff_users add column if not exists last_login_at timestamp;
