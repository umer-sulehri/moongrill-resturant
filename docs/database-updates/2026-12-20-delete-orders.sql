-- Lets the Super Admin, Owner and General Manager delete an order. A full copy of it is kept in deleted_orders.
-- Only adds things, and running it again does nothing.
set lock_timeout='5s';
begin;
create table if not exists deleted_orders (
  id serial primary key,
  order_id integer not null constraint deleted_orders_order_id_unique unique,
  order_number text not null,
  daily_number integer,
  branch_id integer not null constraint deleted_orders_branch_id_branches_id_fk references branches(id),
  order_type text not null,
  customer_name text not null,
  grand_total double precision not null,
  amount_received double precision not null default 0,
  reason text not null,
  deleted_by text not null,
  ordered_at timestamp not null,
  deleted_at timestamp not null default now(),
  snapshot jsonb not null
);
update roles set permissions = permissions || '["orders.delete"]'
where slug in ('super-admin', 'owner', 'general-manager') and not permissions ? 'orders.delete';
commit;
