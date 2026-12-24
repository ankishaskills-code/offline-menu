const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/nativeDriver-jCryH0e5.js","assets/index-B_XC5zxo.js","assets/rolldown-runtime-CGguqr29.js","assets/index-D4HvQ2Gc.css","assets/sql-wasm-browser-DGmoPR-m.js","assets/defineProperty-CrbIITo0.js"])))=>i.map(i=>d[i]);
import{i as e}from"./rolldown-runtime-CGguqr29.js";import{g as t,n,t as r,u as i}from"./index-B_XC5zxo.js";import{n as a,t as o}from"./defineProperty-CrbIITo0.js";a();var s=class{constructor(e){o(this,`queue`,Promise.resolve()),o(this,`driver`,void 0),this.driver=e}get kind(){return this.driver.kind}enqueue(e){let t=this.queue.then(e,e);return this.queue=t.catch(()=>void 0),t}query(e,t=[]){return this.enqueue(()=>this.driver.query(e,t))}async get(e,t=[]){return(await this.query(e,t))[0]}transaction(e){return this.enqueue(async()=>{await this.driver.begin();try{var t,n;let r=await e(new c(this.driver));return await this.driver.commit(),await((t=(n=this.driver).afterWrite)==null?void 0:t.call(n)),r}catch(e){throw await this.driver.rollback().catch(()=>void 0),e}})}close(){return this.enqueue(()=>this.driver.close())}},c=class{constructor(e){o(this,`driver`,void 0),this.driver=e}exec(e){return this.driver.exec(e)}run(e,t=[]){return this.driver.run(e,t)}query(e,t=[]){return this.driver.query(e,t)}async get(e,t=[]){return(await this.driver.query(e,t))[0]}},l=[{version:1,name:`initial schema`,sql:`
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
`}];async function u(e){await e.transaction(async e=>{await e.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);`)});let t=await e.get(`SELECT MAX(version) AS v FROM schema_migrations`),n=(t==null?void 0:t.v)??0;for(let t of l)t.version<=n||await e.transaction(async e=>{await e.exec(t.sql),await e.run(`INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, datetime('now'))`,[t.version,t.name])});return l[l.length-1].version}var d=e=>`demo/images/${e}.svg`,f=e=>`demo/models/${e}.glb`,p={restaurant:{name:`The Saffron Table`,tagline:`Modern Indian Kitchen`,logo:`demo/images/logo.svg`,primaryColor:`#c8a96a`,accentColor:`#e2553f`,currencyCode:`INR`,currencySymbol:`₹`,welcomeTitle:`Welcome`,welcomeMessage:`Tap anywhere to explore our menu in 3D`,i18n:{hi:{tagline:`आधुनिक भारतीय रसोई`,welcomeTitle:`स्वागत है`,welcomeMessage:`हमारा 3D मेन्यू देखने के लिए कहीं भी टैप करें`}}},categories:[{id:`cat-starters`,name:`Starters`,description:`From the tandoor and the tawa`,i18n:{hi:{name:`स्टार्टर्स`,description:`तंदूर और तवे से`}}},{id:`cat-south`,name:`South Indian`,description:`Crisp dosas, fresh off the tawa`,i18n:{hi:{name:`दक्षिण भारतीय`,description:`तवे से ताज़ा कुरकुरे डोसे`}}},{id:`cat-mains`,name:`Main Course`,description:`Slow-cooked curries`,i18n:{hi:{name:`मुख्य व्यंजन`,description:`धीमी आँच पर पकी करी`}}},{id:`cat-breads`,name:`Breads`,description:`Fresh from the clay oven`,i18n:{hi:{name:`रोटियाँ`,description:`तंदूर से ताज़ा`}}},{id:`cat-rice`,name:`Rice & Biryani`,description:`Long-grain basmati`,i18n:{hi:{name:`चावल और बिरयानी`,description:`लंबे दाने वाला बासमती`}}},{id:`cat-desserts`,name:`Desserts`,description:`Something sweet`,i18n:{hi:{name:`मिठाइयाँ`,description:`कुछ मीठा हो जाए`}}},{id:`cat-drinks`,name:`Beverages`,description:`Coolers and chai`,i18n:{hi:{name:`पेय`,description:`ठंडे पेय और चाय`}}}],items:[{id:`itm-paneer-tikka`,categoryId:`cat-starters`,name:`Paneer Tikka`,priceMinor:32900,diet:`veg`,spiceLevel:2,prepTimeMin:20,serves:2,isBestseller:!0,shortDesc:`Chargrilled cottage cheese, peppers, onion`,description:`Cubes of fresh paneer marinated overnight in hung curd, Kashmiri chilli and house spices, chargrilled in the tandoor with peppers and onion. Served with mint chutney.`,images:[d(`paneer-tikka`)],model:f(`paneer-tikka`),modelConfig:{steam:1},ingredients:[`Paneer`,`Hung curd`,`Bell peppers`,`Onion`,`Kashmiri chilli`,`Mint chutney`],allergens:[`milk`,`mustard`],i18n:{hi:{name:`पनीर टिक्का`,shortDesc:`तंदूरी पनीर, शिमला मिर्च, प्याज़`,description:`ताज़े पनीर के टुकड़े, दही और मसालों में रात भर मैरिनेट करके तंदूर में पकाए गए। पुदीने की चटनी के साथ।`}}},{id:`itm-hara-bhara`,categoryId:`cat-starters`,name:`Hara Bhara Kabab`,priceMinor:26900,diet:`veg`,spiceLevel:1,prepTimeMin:15,serves:2,shortDesc:`Spinach, peas and potato patties`,description:`Pan-seared patties of spinach, green peas and potato, flavoured with ginger, green chilli and chaat masala.`,images:[d(`hara-bhara`)],model:f(`hara-bhara`),modelConfig:{steam:1},ingredients:[`Spinach`,`Green peas`,`Potato`,`Ginger`,`Green chilli`],allergens:[],i18n:{hi:{name:`हरा भरा कबाब`,shortDesc:`पालक, मटर और आलू की टिक्की`,description:`पालक, हरी मटर और आलू की टिक्की, अदरक, हरी मिर्च और चाट मसाले के साथ।`}}},{id:`itm-chicken-tikka`,categoryId:`cat-starters`,name:`Chicken Tikka`,priceMinor:37900,diet:`non_veg`,spiceLevel:2,prepTimeMin:25,serves:2,isBestseller:!0,shortDesc:`Boneless chicken from the tandoor`,description:`Boneless chicken thigh in a yoghurt, ginger-garlic and garam masala marinade, roasted in the tandoor and finished with butter.`,images:[d(`chicken-tikka`)],model:f(`chicken-tikka`),modelConfig:{steam:1},ingredients:[`Chicken thigh`,`Yoghurt`,`Ginger-garlic`,`Garam masala`,`Butter`],allergens:[`milk`],i18n:{hi:{name:`चिकन टिक्का`,shortDesc:`तंदूर से बोनलेस चिकन`,description:`दही, अदरक-लहसुन और गरम मसाले में मैरिनेट बोनलेस चिकन, तंदूर में भुना हुआ।`}}},{id:`itm-tandoori-prawns`,categoryId:`cat-starters`,name:`Tandoori Prawns`,priceMinor:54900,diet:`non_veg`,spiceLevel:3,prepTimeMin:25,serves:2,shortDesc:`Ajwain-spiced tiger prawns`,description:`Tiger prawns marinated with ajwain, chilli and lemon, cooked in the tandoor until smoky.`,images:[d(`tandoori-prawns`)],model:f(`tandoori-prawns`),modelConfig:{steam:1},ingredients:[`Tiger prawns`,`Ajwain`,`Red chilli`,`Lemon`,`Yoghurt`],allergens:[`crustaceans`,`milk`],i18n:{hi:{name:`तंदूरी झींगे`,shortDesc:`अजवाइन वाले टाइगर झींगे`,description:`अजवाइन, मिर्च और नींबू में मैरिनेट टाइगर झींगे, तंदूर में पकाए गए।`}}},{id:`itm-masala-dosa`,categoryId:`cat-south`,name:`Masala Dosa`,priceMinor:24900,diet:`veg`,spiceLevel:1,prepTimeMin:15,serves:1,isBestseller:!0,shortDesc:`Crisp rice crepe, spiced potato, sambar`,description:`A golden, paper-thin crepe of fermented rice and lentil batter, roasted crisp on the tawa and filled with potato masala. Served hot with sambar and fresh coconut and tomato chutneys.`,images:[d(`masala-dosa`)],model:f(`masala-dosa`),modelConfig:{steam:2},ingredients:[{name:`Rice & urad batter`,i18n:{hi:{name:`चावल-उड़द का घोल`}}},{name:`Potato masala`,i18n:{hi:{name:`आलू मसाला`}}},{name:`Sambar`,i18n:{hi:{name:`सांबर`}}},{name:`Coconut chutney`,i18n:{hi:{name:`नारियल चटनी`}}},{name:`Ghee`,i18n:{hi:{name:`घी`}}}],allergens:[`milk`,`mustard`],i18n:{hi:{name:`मसाला डोसा`,shortDesc:`कुरकुरा डोसा, आलू मसाला, सांबर`,description:`चावल और उड़द के घोल से बना सुनहरा, पतला डोसा, तवे पर कुरकुरा सेंका और आलू मसाले से भरा। गरम सांबर, नारियल और टमाटर की चटनी के साथ।`}}},{id:`itm-butter-chicken`,categoryId:`cat-mains`,name:`Butter Chicken`,priceMinor:44900,diet:`non_veg`,spiceLevel:1,prepTimeMin:25,serves:2,isBestseller:!0,shortDesc:`Tandoori chicken in tomato-butter gravy`,description:`Our signature. Tandoori chicken simmered in a velvety tomato, butter and cream gravy with dried fenugreek.`,images:[d(`butter-chicken`)],model:f(`butter-chicken`),modelConfig:{steam:2},ingredients:[`Chicken`,`Tomato`,`Butter`,`Cream`,`Kasuri methi`,`Cashew`],allergens:[`milk`,`tree_nuts`],i18n:{hi:{name:`बटर चिकन`,shortDesc:`टमाटर-मक्खन ग्रेवी में तंदूरी चिकन`,description:`हमारी खासियत। तंदूरी चिकन, टमाटर, मक्खन और क्रीम की मुलायम ग्रेवी में।`}}},{id:`itm-dal-makhani`,categoryId:`cat-mains`,name:`Dal Makhani`,priceMinor:32900,diet:`veg`,spiceLevel:1,prepTimeMin:15,serves:2,isBestseller:!0,shortDesc:`Black lentils slow-cooked overnight`,description:`Whole black lentils and kidney beans cooked for 18 hours over charcoal, finished with butter and cream.`,images:[d(`dal-makhani`)],model:f(`dal-makhani`),modelConfig:{steam:2},ingredients:[`Black urad`,`Rajma`,`Butter`,`Cream`,`Tomato`],allergens:[`milk`],i18n:{hi:{name:`दाल मखनी`,shortDesc:`रात भर पकी काली दाल`,description:`काली उड़द और राजमा, कोयले पर 18 घंटे पकाई गई, मक्खन और क्रीम के साथ।`}}},{id:`itm-palak-paneer`,categoryId:`cat-mains`,name:`Palak Paneer`,priceMinor:34900,diet:`veg`,spiceLevel:1,prepTimeMin:20,serves:2,shortDesc:`Cottage cheese in spinach gravy`,description:`Fresh paneer in a smooth gravy of blanched spinach, garlic and cumin.`,images:[d(`palak-paneer`)],model:f(`palak-paneer`),modelConfig:{steam:1},ingredients:[`Spinach`,`Paneer`,`Garlic`,`Cumin`,`Cream`],allergens:[`milk`],i18n:{hi:{name:`पालक पनीर`,shortDesc:`पालक की ग्रेवी में पनीर`,description:`ताज़ा पनीर, पालक, लहसुन और जीरे की मुलायम ग्रेवी में।`}}},{id:`itm-rogan-josh`,categoryId:`cat-mains`,name:`Rogan Josh`,priceMinor:49900,diet:`non_veg`,spiceLevel:3,prepTimeMin:30,serves:2,shortDesc:`Kashmiri lamb curry`,description:`Tender lamb braised with Kashmiri chilli, fennel and dry ginger in the traditional Kashmiri style.`,images:[d(`rogan-josh`)],model:f(`rogan-josh`),modelConfig:{steam:2},ingredients:[`Lamb`,`Kashmiri chilli`,`Fennel`,`Dry ginger`,`Yoghurt`],allergens:[`milk`],i18n:{hi:{name:`रोगन जोश`,shortDesc:`कश्मीरी मटन करी`,description:`कश्मीरी मिर्च, सौंफ और सोंठ के साथ धीमी आँच पर पका मुलायम मटन।`}}},{id:`itm-butter-naan`,categoryId:`cat-breads`,name:`Butter Naan`,priceMinor:7900,diet:`veg`,spiceLevel:0,prepTimeMin:8,serves:1,shortDesc:`Leavened bread with butter`,description:`Soft leavened bread baked against the tandoor wall and brushed with butter.`,images:[d(`butter-naan`)],model:f(`butter-naan`),modelConfig:{steam:1},ingredients:[`Refined flour`,`Yoghurt`,`Butter`],allergens:[`gluten`,`milk`],i18n:{hi:{name:`बटर नान`,shortDesc:`मक्खन वाला नान`,description:`तंदूर में सेंका गया मुलायम नान, मक्खन लगाकर।`}}},{id:`itm-garlic-naan`,categoryId:`cat-breads`,name:`Garlic Naan`,priceMinor:8900,diet:`veg`,spiceLevel:0,prepTimeMin:8,serves:1,isBestseller:!0,shortDesc:`Naan with garlic and coriander`,description:`Naan topped with chopped garlic and fresh coriander, finished with butter.`,images:[d(`garlic-naan`)],model:f(`garlic-naan`),modelConfig:{steam:1},ingredients:[`Refined flour`,`Garlic`,`Coriander`,`Butter`],allergens:[`gluten`,`milk`],i18n:{hi:{name:`गार्लिक नान`,shortDesc:`लहसुन और धनिया वाला नान`,description:`कटे लहसुन और हरे धनिये वाला नान, मक्खन के साथ।`}}},{id:`itm-laccha`,categoryId:`cat-breads`,name:`Laccha Paratha`,priceMinor:8900,diet:`veg`,spiceLevel:0,prepTimeMin:10,serves:1,shortDesc:`Flaky layered whole-wheat bread`,description:`Whole-wheat paratha folded into many crisp, flaky layers.`,images:[d(`laccha`)],model:f(`laccha`),modelConfig:{steam:1},ingredients:[`Whole wheat`,`Ghee`],allergens:[`gluten`,`milk`],i18n:{hi:{name:`लच्छा पराठा`,shortDesc:`परतदार गेहूँ का पराठा`,description:`गेहूँ का पराठा, कई कुरकुरी परतों वाला।`}}},{id:`itm-chicken-biryani`,categoryId:`cat-rice`,name:`Hyderabadi Chicken Biryani`,priceMinor:42900,diet:`non_veg`,spiceLevel:2,prepTimeMin:30,serves:1,isBestseller:!0,shortDesc:`Dum-cooked basmati with chicken`,description:`Basmati rice and marinated chicken layered with saffron, fried onion and mint, sealed and slow-cooked on dum. Served with raita.`,images:[d(`chicken-biryani`)],model:f(`chicken-biryani`),modelConfig:{steam:3},ingredients:[`Basmati rice`,`Chicken`,`Saffron`,`Fried onion`,`Mint`,`Raita`],allergens:[`milk`],i18n:{hi:{name:`हैदराबादी चिकन बिरयानी`,shortDesc:`दम पर पकी चिकन बिरयानी`,description:`बासमती चावल और चिकन, केसर, तले प्याज़ और पुदीने के साथ दम पर पकाए गए। रायते के साथ।`}}},{id:`itm-veg-biryani`,categoryId:`cat-rice`,name:`Veg Dum Biryani`,priceMinor:33900,diet:`veg`,spiceLevel:2,prepTimeMin:25,serves:1,shortDesc:`Seasonal vegetables and basmati`,description:`Seasonal vegetables and basmati rice layered with whole spices and saffron, cooked on dum.`,images:[d(`veg-biryani`)],model:f(`veg-biryani`),modelConfig:{steam:2},ingredients:[`Basmati rice`,`Seasonal vegetables`,`Saffron`,`Whole spices`],allergens:[`milk`],i18n:{hi:{name:`वेज दम बिरयानी`,shortDesc:`मौसमी सब्ज़ियाँ और बासमती`,description:`मौसमी सब्ज़ियाँ और बासमती चावल, साबुत मसालों और केसर के साथ दम पर पकाए गए।`}}},{id:`itm-jeera-rice`,categoryId:`cat-rice`,name:`Jeera Rice`,priceMinor:19900,diet:`vegan`,spiceLevel:0,prepTimeMin:10,serves:1,shortDesc:`Basmati tempered with cumin`,description:`Steamed basmati tempered with cumin seeds.`,images:[d(`jeera-rice`)],model:f(`jeera-rice`),modelConfig:{steam:1},ingredients:[`Basmati rice`,`Cumin`,`Oil`],allergens:[],i18n:{hi:{name:`जीरा राइस`,shortDesc:`जीरे के तड़के वाला बासमती`,description:`जीरे के तड़के वाला उबला बासमती चावल।`}}},{id:`itm-gulab-jamun`,categoryId:`cat-desserts`,name:`Gulab Jamun`,priceMinor:14900,diet:`veg`,spiceLevel:0,prepTimeMin:5,serves:1,isBestseller:!0,shortDesc:`Warm milk dumplings in syrup`,description:`Two warm khoya dumplings soaked in cardamom and rose syrup.`,images:[d(`gulab-jamun`)],model:f(`gulab-jamun`),modelConfig:{steam:1},ingredients:[`Khoya`,`Sugar`,`Cardamom`,`Rose water`],allergens:[`milk`,`gluten`],i18n:{hi:{name:`गुलाब जामुन`,shortDesc:`चाशनी में गरम गुलाब जामुन`,description:`इलायची और गुलाब की चाशनी में डूबे दो गरम खोये के जामुन।`}}},{id:`itm-rasmalai`,categoryId:`cat-desserts`,name:`Rasmalai`,priceMinor:16900,diet:`veg`,spiceLevel:0,prepTimeMin:5,serves:1,shortDesc:`Cottage cheese discs in saffron milk`,description:`Soft chhena discs in chilled saffron and cardamom milk, topped with pistachio.`,images:[d(`rasmalai`)],model:f(`rasmalai`),modelConfig:{steam:0},ingredients:[`Chhena`,`Milk`,`Saffron`,`Pistachio`],allergens:[`milk`,`tree_nuts`],i18n:{hi:{name:`रसमलाई`,shortDesc:`केसर वाले दूध में छेना`,description:`ठंडे केसर-इलायची वाले दूध में मुलायम छेने की टिकिया, पिस्ते के साथ।`}}},{id:`itm-kulfi`,categoryId:`cat-desserts`,name:`Kulfi Falooda`,priceMinor:18900,diet:`veg`,spiceLevel:0,prepTimeMin:5,serves:1,shortDesc:`Malai kulfi with falooda and rose`,description:`Traditional malai kulfi with falooda noodles, basil seeds and rose syrup.`,images:[d(`kulfi`)],model:f(`kulfi`),modelConfig:{steam:0},ingredients:[`Malai kulfi`,`Falooda`,`Basil seeds`,`Rose syrup`],allergens:[`milk`,`tree_nuts`],i18n:{hi:{name:`कुल्फ़ी फ़ालूदा`,shortDesc:`मलाई कुल्फ़ी, फ़ालूदा और गुलाब`,description:`मलाई कुल्फ़ी, फ़ालूदा, सब्ज़ा और गुलाब शरबत के साथ।`}}},{id:`itm-mango-lassi`,categoryId:`cat-drinks`,name:`Mango Lassi`,priceMinor:12900,diet:`veg`,spiceLevel:0,prepTimeMin:5,serves:1,isBestseller:!0,shortDesc:`Alphonso mango and yoghurt`,description:`Chilled yoghurt blended with Alphonso mango pulp and a pinch of cardamom.`,images:[d(`mango-lassi`)],model:f(`mango-lassi`),modelConfig:{steam:0},ingredients:[`Yoghurt`,`Alphonso mango`,`Cardamom`],allergens:[`milk`],i18n:{hi:{name:`मैंगो लस्सी`,shortDesc:`अल्फ़ांसो आम और दही`,description:`ठंडा दही, अल्फ़ांसो आम के गूदे और इलायची के साथ।`}}},{id:`itm-masala-chai`,categoryId:`cat-drinks`,name:`Masala Chai`,priceMinor:6900,diet:`veg`,spiceLevel:0,prepTimeMin:5,serves:1,shortDesc:`Spiced milk tea`,description:`Assam tea brewed with milk, ginger, cardamom and cinnamon.`,images:[d(`masala-chai`)],model:f(`masala-chai`),modelConfig:{steam:2},ingredients:[`Assam tea`,`Milk`,`Ginger`,`Cardamom`,`Cinnamon`],allergens:[`milk`],i18n:{hi:{name:`मसाला चाय`,shortDesc:`मसालेदार दूध वाली चाय`,description:`असम चाय, दूध, अदरक, इलायची और दालचीनी के साथ।`}}},{id:`itm-lime-soda`,categoryId:`cat-drinks`,name:`Fresh Lime Soda`,priceMinor:9900,diet:`vegan`,spiceLevel:0,prepTimeMin:3,serves:1,shortDesc:`Sweet, salted or mixed`,description:`Fresh lime with chilled soda, served sweet, salted or mixed.`,images:[d(`lime-soda`)],model:f(`lime-soda`),modelConfig:{steam:0},ingredients:[`Lime`,`Soda`,`Sugar`,`Black salt`],allergens:[],i18n:{hi:{name:`फ्रेश लाइम सोडा`,shortDesc:`मीठा, नमकीन या मिक्स`,description:`ताज़ा नींबू और ठंडा सोडा, मीठा, नमकीन या मिक्स।`}}}]},m=`menu`,h=null;function g(){return h??(h=_().catch(e=>{throw h=null,e})),h}async function _(){let n;if(i.isNativePlatform()){let{openNativeDriver:e}=await t(async()=>{let{openNativeDriver:e}=await import(`./nativeDriver-jCryH0e5.js`);return{openNativeDriver:e}},__vite__mapDeps([0,1,2,3]));n=new s(await e(m))}else{let[{default:r},{default:i},{createSqlJsDriver:a,indexedDbPersistence:o}]=await Promise.all([t(()=>import(`./sql-wasm-browser-DGmoPR-m.js`).then(t=>e(t.default,1)),__vite__mapDeps([4,2,5])),t(()=>import(`./sql-wasm-Cs1JqGFm.js`),[]),t(()=>import(`./sqljsDriver-Bt3Ntt_5.js`),[])]),c=await r({locateFile:()=>i}),l=o(m);n=new s(a(c,await l.load(),l))}return await v(n),n}async function v(e){var t;await u(e);let i=Number((t=await e.get(`SELECT COUNT(*) AS n FROM restaurant`))==null?void 0:t.n),a=await e.get(`SELECT value FROM settings WHERE key = 'demo.version'`),o=a?JSON.parse(a.value):+!!i;o!==`custom`&&(!i||Number(o)<3)&&await e.transaction(async e=>{await n(e,p,r),await e.run(`INSERT INTO settings (key, value) VALUES ('demo.version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,[JSON.stringify(3)])})}async function y(e){await e.transaction(e=>e.run(`INSERT INTO settings (key, value) VALUES ('demo.version', '"custom"') ON CONFLICT(key) DO UPDATE SET value = excluded.value`))}export{g as getDatabase,y as markMenuCustom,v as prepareDatabase};