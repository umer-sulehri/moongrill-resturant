set lock_timeout='5s';
alter table purchase_orders add column if not exists receipt_url text;
