-- Money an employee takes before payday. It is taken off when their salary slip is made.
-- Only adds things, and running it again does nothing.
set lock_timeout='5s';
begin;
create table if not exists salary_advances (
  id serial primary key,
  employee_id integer not null constraint salary_advances_employee_id_employees_id_fk references employees(id) on delete cascade,
  employee_name text not null,
  branch_id integer constraint salary_advances_branch_id_branches_id_fk references branches(id) on delete set null,
  amount double precision not null,
  taken_off double precision not null default 0,
  date text not null,
  payment_method text not null default 'cash',
  note text,
  given_by text not null,
  created_at timestamp not null default now()
);
commit;
