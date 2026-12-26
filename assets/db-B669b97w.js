const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/nativeDriver-BiL52W57.js","assets/menu-CXHUdA60.js","assets/ordersApi-Ciy7t8-G.js","assets/ordersApi-CNfv6tn2.css","assets/guestFile-D17l_CYv.js","assets/guestFile-DjPsTiMh.css","assets/spinTicker-C1EXpQ40.js","assets/menu-B-xgCBDd.css","assets/sql-wasm-browser-BmWXAk3M.js"])))=>i.map(i=>d[i]);
import{o as e}from"./menu-CXHUdA60.js";import{S as t,_ as n,g as r}from"./ordersApi-Ciy7t8-G.js";import{o as i,s as a,v as o}from"./guestFile-D17l_CYv.js";import{t as s}from"./demoMenu-Bf2snd38.js";n();var c=class{constructor(e){r(this,`queue`,Promise.resolve()),r(this,`driver`,void 0),this.driver=e}get kind(){return this.driver.kind}enqueue(e){let t=this.queue.then(e,e);return this.queue=t.catch(()=>void 0),t}query(e,t=[]){return this.enqueue(()=>this.driver.query(e,t))}async get(e,t=[]){return(await this.query(e,t))[0]}transaction(e){return this.enqueue(async()=>{await this.driver.begin();try{var t,n;let r=await e(new l(this.driver));return await this.driver.commit(),await((t=(n=this.driver).afterWrite)==null?void 0:t.call(n)),r}catch(e){throw await this.driver.rollback().catch(()=>void 0),e}})}close(){return this.enqueue(()=>this.driver.close())}},l=class{constructor(e){r(this,`driver`,void 0),this.driver=e}exec(e){return this.driver.exec(e)}run(e,t=[]){return this.driver.run(e,t)}query(e,t=[]){return this.driver.query(e,t)}async get(e,t=[]){return(await this.driver.query(e,t))[0]}},u=[{version:1,name:`initial schema`,sql:`
CREATE TABLE restaurant (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  logo_asset_id TEXT,
  cover_asset_id TEXT,
  primary_color TEXT NOT NULL DEFAULT '#c8a96a',
  accent_color TEXT NOT NULL DEFAULT '#e2553f',
  currency_code TEXT NOT NULL DEFAULT 'INR',
  currency_symbol TEXT NOT NULL DEFAULT '₹',
  welcome_title TEXT NOT NULL DEFAULT '',
  welcome_message TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  i18n TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE admin_auth (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  pin_hash TEXT,
  salt TEXT,
  iterations INTEGER NOT NULL DEFAULT 150000,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  recovery_hash TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE assets (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('image','thumb','model','logo')),
  storage TEXT NOT NULL CHECK (storage IN ('bundled','device')),
  rel_path TEXT NOT NULL,
  mime TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT,
  width INTEGER,
  height INTEGER,
  triangle_count INTEGER,
  original_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX assets_sha256 ON assets(sha256) WHERE sha256 IS NOT NULL;

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_asset_id TEXT REFERENCES assets(id) ON DELETE SET NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  i18n TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE items (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  short_desc TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
  diet TEXT NOT NULL CHECK (diet IN ('veg','non_veg','egg','vegan')),
  spice_level INTEGER NOT NULL DEFAULT 0 CHECK (spice_level BETWEEN 0 AND 3),
  prep_time_min INTEGER,
  serves INTEGER,
  calories INTEGER,
  is_bestseller INTEGER NOT NULL DEFAULT 0,
  is_available INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  thumbnail_asset_id TEXT REFERENCES assets(id) ON DELETE SET NULL,
  model_asset_id TEXT REFERENCES assets(id) ON DELETE SET NULL,
  model_config TEXT NOT NULL DEFAULT '{}',
  i18n TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX items_category ON items(category_id, sort_order);
CREATE INDEX items_visible ON items(is_active, is_available);

CREATE TABLE item_images (
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, asset_id)
);

CREATE TABLE item_ingredients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  i18n TEXT NOT NULL DEFAULT '{}',
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX item_ingredients_item ON item_ingredients(item_id, sort_order);

CREATE TABLE allergens (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT '',
  i18n TEXT NOT NULL DEFAULT '{}',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE item_allergens (
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  allergen_id TEXT NOT NULL REFERENCES allergens(id) ON DELETE CASCADE,
  PRIMARY KEY (item_id, allergen_id)
);

CREATE TABLE dining_tables (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  order_no INTEGER NOT NULL,
  table_label TEXT NOT NULL DEFAULT '',
  device_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('draft','placed','confirmed','sent','preparing','ready','served','cancelled')),
  note TEXT NOT NULL DEFAULT '',
  subtotal_minor INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  confirmed_at TEXT
);
CREATE INDEX orders_status ON orders(status, created_at);

CREATE TABLE order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  item_id TEXT,
  name_snapshot TEXT NOT NULL,
  price_minor_snapshot INTEGER NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE backups (
  id TEXT PRIMARY KEY,
  file_name TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('manual','pre_import','pre_restore')),
  item_count INTEGER NOT NULL DEFAULT 0,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

INSERT INTO admin_auth (id, updated_at) VALUES (1, datetime('now'));

INSERT INTO allergens (id, name, icon, i18n, sort_order) VALUES
 ('gluten','Gluten','🌾','{"hi":{"name":"ग्लूटेन"}}',1),
 ('crustaceans','Crustaceans','🦐','{"hi":{"name":"क्रस्टेशियन"}}',2),
 ('eggs','Eggs','🥚','{"hi":{"name":"अंडा"}}',3),
 ('fish','Fish','🐟','{"hi":{"name":"मछली"}}',4),
 ('peanuts','Peanuts','🥜','{"hi":{"name":"मूंगफली"}}',5),
 ('soy','Soy','🫘','{"hi":{"name":"सोया"}}',6),
 ('milk','Milk','🥛','{"hi":{"name":"दूध"}}',7),
 ('tree_nuts','Tree nuts','🌰','{"hi":{"name":"मेवे"}}',8),
 ('celery','Celery','🥬','{"hi":{"name":"अजमोद"}}',9),
 ('mustard','Mustard','🟡','{"hi":{"name":"सरसों"}}',10),
 ('sesame','Sesame','⚪','{"hi":{"name":"तिल"}}',11),
 ('sulphites','Sulphites','🧪','{"hi":{"name":"सल्फाइट"}}',12),
 ('lupin','Lupin','🌼','{"hi":{"name":"ल्यूपिन"}}',13),
 ('molluscs','Molluscs','🐚','{"hi":{"name":"मोलस्क"}}',14);
`},{version:2,name:`photo thumbnails`,sql:`ALTER TABLE assets ADD COLUMN thumb_asset_id TEXT;`},{version:3,name:`ordering`,sql:`
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  side TEXT NOT NULL CHECK (side IN ('table','kitchen')),
  order_no INTEGER NOT NULL,
  kitchen_no INTEGER,
  table_label TEXT NOT NULL DEFAULT '',
  device_id TEXT NOT NULL DEFAULT '',
  visit_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('awaiting_staff','confirmed','sending','sent','preparing','ready','served','cancelled')),
  note TEXT NOT NULL DEFAULT '',
  subtotal_minor INTEGER NOT NULL DEFAULT 0,
  currency_symbol TEXT NOT NULL DEFAULT '',
  last_error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  confirmed_at TEXT,
  sent_at TEXT
);
CREATE INDEX orders_side_status ON orders(side, status, created_at);
CREATE INDEX orders_visit ON orders(visit_id);
CREATE TABLE order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  item_id TEXT,
  name_snapshot TEXT NOT NULL,
  price_minor_snapshot INTEGER NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0 AND qty < 100),
  note TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX order_items_order ON order_items(order_id);
CREATE TABLE staff_auth (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  pin_hash TEXT,
  salt TEXT,
  iterations INTEGER NOT NULL DEFAULT 150000,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  recovery_hash TEXT,
  updated_at TEXT NOT NULL
);
INSERT INTO staff_auth (id, updated_at) VALUES (1, datetime('now'));
`}];async function d(e){await e.transaction(async e=>{await e.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);`)});let t=await e.get(`SELECT MAX(version) AS v FROM schema_migrations`),n=(t==null?void 0:t.v)??0;for(let t of u)t.version<=n||await e.transaction(async e=>{await e.exec(t.sql),await e.run(`INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, datetime('now'))`,[t.version,t.name])});return u[u.length-1].version}var f=`menu`,p=null;function m(){return p??(p=h().catch(e=>{throw p=null,e})),p}async function h(){let n;if(e.isNativePlatform()){let{openNativeDriver:e}=await o(async()=>{let{openNativeDriver:e}=await import(`./nativeDriver-BiL52W57.js`);return{openNativeDriver:e}},__vite__mapDeps([0,1,2,3,4,5,6,7]));n=new c(await e(f))}else{let[{default:e},{default:r},{createSqlJsDriver:i,indexedDbPersistence:a}]=await Promise.all([o(()=>import(`./sql-wasm-browser-BmWXAk3M.js`).then(e=>t(e.default,1)),__vite__mapDeps([8,2,3])),o(()=>import(`./sql-wasm-Cs1JqGFm.js`),[]),o(()=>import(`./sqljsDriver-Bt3Ntt_5.js`),[])]),s=await e({locateFile:()=>r}),l=a(f);n=new c(i(s,await l.load(),l))}return await g(n),n}async function g(e){var t;await d(e);let n=Number((t=await e.get(`SELECT COUNT(*) AS n FROM restaurant`))==null?void 0:t.n),r=await e.get(`SELECT value FROM settings WHERE key = 'demo.version'`),o=r?JSON.parse(r.value):+!!n;o!==`custom`&&(!n||Number(o)<3)&&await e.transaction(async e=>{await a(e,s,i),await e.run(`INSERT INTO settings (key, value) VALUES ('demo.version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,[JSON.stringify(3)])})}async function _(e){await e.transaction(e=>e.run(`INSERT INTO settings (key, value) VALUES ('demo.version', '"custom"') ON CONFLICT(key) DO UPDATE SET value = excluded.value`))}export{m as getDatabase,_ as markMenuCustom,g as prepareDatabase};