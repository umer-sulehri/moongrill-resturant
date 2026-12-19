set lock_timeout='5s';
begin;
alter table stores add column if not exists code text;
alter table stores add column if not exists icon text;
alter table stores add column if not exists image_url text;
alter table raw_material_categories add column if not exists icon text;
alter table raw_material_categories add column if not exists image_url text;
alter table raw_material_categories add column if not exists sort_order integer not null default 0;
alter table inventory_items add column if not exists icon text;
alter table inventory_items add column if not exists image_url text;
alter table store_stock_balances add column if not exists keep_quantity double precision not null default 0;
alter table stock_movements add column if not exists store_id integer references stores(id) on delete set null;
alter table stock_movements add column if not exists center_id integer references stores(id) on delete set null;
alter table purchase_orders add column if not exists receiving_store_id integer references stores(id) on delete set null;
alter table purchase_orders add column if not exists received_by text;
alter table menu_categories add column if not exists center_code text;
alter table recipes add column if not exists center_code text;
create unique index if not exists store_stock_balances_store_item on store_stock_balances(store_id, inventory_item_id);
create index if not exists stock_movements_item on stock_movements(inventory_item_id, id);
create index if not exists stock_movements_created on stock_movements(created_at);

update stores set code = trim(both '-' from lower(regexp_replace(name,'[^a-zA-Z0-9]+','-','g'))) where code is null;
update stores s set icon = v.icon from (values ('main-store','🏬'),('barbiq','🍢'),('fast-food','🍔'),('chinese','🥡'),('pakistani','🍛'),('tandoor','🫓'),('bar','🍹'),('pakwan-center','🍲'),('continental','🍝')) v(code,icon) where s.code=v.code and s.icon is null;

-- Which center cooks each part of the menu. Staff can change it on the Stock page.
update menu_categories m set center_code = v.code from (values
 ('Desi & Karahi','pakistani'),('Karahi & Handi','pakistani'),('Steaks & Continental','continental'),('Steaks, Continental & Pasta','continental'),
 ('BBQ & Seafood','barbiq'),('BBQ, Shinwari & Fish','barbiq'),('Fast Food & Pizza','fast-food'),('Pizza','fast-food'),('Burgers & Fast Food','fast-food'),('Sides','fast-food'),
 ('Starters, Soup & Salads','chinese'),('Chinese & Thai','chinese'),('Mandi, Biryani & Daig','pakwan-center'),('Tandoor','tandoor'),
 ('Drinks, Shakes & Tea','bar'),('Desserts','bar'),('Desserts & Drinks','bar')) v(name,code) where m.name=v.name and m.center_code is null;

-- Pictures for the categories, and the sample ingredients move into the categories already listed.
update raw_material_categories c set icon=v.icon, sort_order=v.n from (values ('Dairy & Milk','🥛',1),('Meat & Beef','🥩',2),('Poultry','🍗',3),('Vegetables & Produce','🥦',4),('Spices & Dry Goods','🌶️',5),('Grains & Flour','🌾',6),('Liquid Items','🫗',7),('Beverages','🥤',8),('Packaging','📦',9)) v(name,icon,n) where c.name=v.name and c.icon is null;
update raw_material_categories set sort_order=50 where sort_order=0;
update inventory_items set category='Dairy & Milk' where category='Dairy & Cheese';
update inventory_items set category=case when name ilike '%chicken%' then 'Poultry' else 'Meat & Beef' end where category='Meat & Poultry';
insert into raw_material_categories(name,sort_order) select distinct category,50 from inventory_items on conflict (name) do nothing;

-- Stock given to a center before today has an "out" record only. Write the matching "in" record.
insert into stock_movements(inventory_item_id,inventory_item_name,branch_id,movement_type,quantity,unit,unit_cost,total_cost,reference,reason,from_store_name,to_store_name,store_id,actor,created_at)
select m.inventory_item_id,m.inventory_item_name,m.branch_id,'stock_in',-m.quantity,m.unit,m.unit_cost,m.total_cost,m.reference,m.reason,m.from_store_name,m.to_store_name,s.id,m.actor,m.created_at
from stock_movements m join stores s on s.name=m.to_store_name and s.branch_id=m.branch_id
where m.movement_type='stock_out' and m.store_id is null and not exists (select 1 from stock_movements x where x.movement_type='stock_in') order by m.id;
commit;
