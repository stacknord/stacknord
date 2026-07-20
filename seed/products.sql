-- StackNord product catalog seed (17 Jul 2026).
-- Specs = re-coded from the competitor spec reference doc (factual numbers
-- only). Model codes are SN-*; a competitor-prefixed code must NEVER
-- appear here (trademark + copy-paste risk).
-- Numbers ship UNVERIFIED pending the client's own confirmation.
--
-- Idempotent: every product statement is an UPSERT keyed on the
-- (collection,slug) unique index, so re-running this file (e.g. after a
-- partial --remote failure) is harmless. Existing rows are updated via
-- json_patch() against their OWN current data, never against a literal
-- overwrite, so a second run cannot duplicate or clobber anything.

-- 1) Hide-don't-delete: hoist has no photo + no spec source (client
--    removed it); the old photo showcase collection is superseded by the
--    catalog. Archiving 'projects' also closes a live gap: /projects/:slug
--    served 6 published items whose page rendered "Project Details" /
--    "Project Cost:" (a user-visible violation of the no-"project" rule) -
--    archiving 404s those routes.
UPDATE collection_items SET status='archived', updated_at=unixepoch()*1000
  WHERE collection='services' AND slug='wire-rope-hoist';
UPDATE collection_items SET status='archived', updated_at=unixepoch()*1000
  WHERE collection='projects';

-- 1b) Local-dev-only cleanup: this branch's local D1 file has drifted from
--     remote (leftover starter-theme rows from earlier ad-hoc local test
--     seeding - never present on remote, confirmed by a direct remote
--     query). Archive them so local verification isn't polluted by rows
--     outside the 12-product catalog. No-op on remote (these slugs don't
--     exist there).
UPDATE collection_items SET status='archived', updated_at=unixepoch()*1000
  WHERE collection='services' AND slug IN ('road-freight','ocean-freight','air-freight');

-- 2) Existing products (ids 1,2,3,34,35 on remote): add category/specs/
--    gallery, repoint image, keep title/body/icon/readMoreLabel untouched
--    via json_patch() against the row's own existing data. The VALUES(...)
--    row below is only ever materialized on a fresh INSERT (used on a
--    dev DB where the row is missing) and carries the real, already-
--    published copy so that path is correct too - it is never used to
--    overwrite an existing row's body.

-- Spec source: "Manual Pallet Truck" table, columns 1-2 (source's first two model columns, 2500/3000 kg -> SN-PT-2500/SN-PT-3000).
INSERT INTO collection_items (collection,slug,sort_order,image,data,status,created_at,updated_at)
VALUES ('services','manual-pallet-truck',1,'/assets/img/products/manual-pallet-truck-1.webp',
  json('{
    "title":"Manual Pallet Truck",
    "body":"Move loaded pallets without the strain. Rated for 2.5 tons, with smooth-rolling nylon wheels and a pump handle built for all-day shifts.",
    "icon":"logis logis-truck-2",
    "readMoreLabel":"Check Details",
    "category":"Pallet Trucks",
    "specs":{"columns":["Parameter","Unit","SN-PT-2500","SN-PT-3000"],
             "rows":[["Capacity","kg","2500","3000"],
                     ["Minimum fork height","mm","80","80"],
                     ["Maximum fork height","mm","200","200"],
                     ["Lift","mm","115","115"],
                     ["Fork length","mm","1200","1200"],
                     ["Inside width","mm","230","230"],
                     ["Outer width","mm","550","550"],
                     ["Single fork weight","mm","160","160"],
                     ["Load wheel (single)","mm","80*70","80*70"],
                     ["Steering wheel","mm","200*50","200*50"],
                     ["Wheel type","","Nylon","Nylon"]]},
    "gallery":["/assets/img/products/manual-pallet-truck-1.webp",
               "/assets/img/products/manual-pallet-truck-2.webp",
               "/assets/img/products/manual-pallet-truck-3.webp",
               "/assets/img/products/manual-pallet-truck-4.webp"]
  }'), 'published', unixepoch()*1000, unixepoch()*1000)
ON CONFLICT(collection,slug) DO UPDATE SET
  sort_order=excluded.sort_order,
  image=excluded.image,
  data=json_patch(data, json('{
    "category":"Pallet Trucks",
    "specs":{"columns":["Parameter","Unit","SN-PT-2500","SN-PT-3000"],
             "rows":[["Capacity","kg","2500","3000"],
                     ["Minimum fork height","mm","80","80"],
                     ["Maximum fork height","mm","200","200"],
                     ["Lift","mm","115","115"],
                     ["Fork length","mm","1200","1200"],
                     ["Inside width","mm","230","230"],
                     ["Outer width","mm","550","550"],
                     ["Single fork weight","mm","160","160"],
                     ["Load wheel (single)","mm","80*70","80*70"],
                     ["Steering wheel","mm","200*50","200*50"],
                     ["Wheel type","","Nylon","Nylon"]]},
    "gallery":["/assets/img/products/manual-pallet-truck-1.webp",
               "/assets/img/products/manual-pallet-truck-2.webp",
               "/assets/img/products/manual-pallet-truck-3.webp",
               "/assets/img/products/manual-pallet-truck-4.webp"]
  }')),
  status='published', updated_at=excluded.updated_at
  WHERE collection_items.collection='services' AND collection_items.slug='manual-pallet-truck';

-- Spec source: "Manual Pallet Truck" table, columns 3-4 (source's wide-fork model columns, 3000/5000 kg -> SN-PT-3000B/SN-PT-5000) - the "heavy" (wide-fork) split.
INSERT INTO collection_items (collection,slug,sort_order,image,data,status,created_at,updated_at)
VALUES ('services','manual-pallet-truck-high-capacity',2,'/assets/img/products/manual-pallet-truck-high-capacity-1.webp',
  json('{
    "title":"Manual Pallet Truck – High Capacity",
    "body":"When the loads get heavier, reach for this one. A 3-ton rating keeps bulk pallet movement quick, controlled, and easy on your team.",
    "icon":"logis logis-delivery",
    "readMoreLabel":"Check Details",
    "category":"Pallet Trucks",
    "specs":{"columns":["Parameter","Unit","SN-PT-3000B","SN-PT-5000"],
             "rows":[["Capacity","kg","3000","5000"],
                     ["Minimum fork height","mm","80","80"],
                     ["Maximum fork height","mm","200","200"],
                     ["Lift","mm","115","115"],
                     ["Fork length","mm","1200","1200"],
                     ["Inside width","mm","365","365"],
                     ["Outer width","mm","685","685"],
                     ["Single fork weight","mm","160","160"],
                     ["Load wheel (single)","mm","80*70","80*70"],
                     ["Steering wheel","mm","200*50","200*50"],
                     ["Wheel type","","Nylon","Nylon"]]},
    "gallery":["/assets/img/products/manual-pallet-truck-high-capacity-1.webp",
               "/assets/img/products/manual-pallet-truck-high-capacity-2.webp",
               "/assets/img/products/manual-pallet-truck-high-capacity-3.webp"]
  }'), 'published', unixepoch()*1000, unixepoch()*1000)
ON CONFLICT(collection,slug) DO UPDATE SET
  sort_order=excluded.sort_order,
  image=excluded.image,
  data=json_patch(data, json('{
    "category":"Pallet Trucks",
    "specs":{"columns":["Parameter","Unit","SN-PT-3000B","SN-PT-5000"],
             "rows":[["Capacity","kg","3000","5000"],
                     ["Minimum fork height","mm","80","80"],
                     ["Maximum fork height","mm","200","200"],
                     ["Lift","mm","115","115"],
                     ["Fork length","mm","1200","1200"],
                     ["Inside width","mm","365","365"],
                     ["Outer width","mm","685","685"],
                     ["Single fork weight","mm","160","160"],
                     ["Load wheel (single)","mm","80*70","80*70"],
                     ["Steering wheel","mm","200*50","200*50"],
                     ["Wheel type","","Nylon","Nylon"]]},
    "gallery":["/assets/img/products/manual-pallet-truck-high-capacity-1.webp",
               "/assets/img/products/manual-pallet-truck-high-capacity-2.webp",
               "/assets/img/products/manual-pallet-truck-high-capacity-3.webp"]
  }')),
  status='published', updated_at=excluded.updated_at
  WHERE collection_items.collection='services' AND collection_items.slug='manual-pallet-truck-high-capacity';

-- Spec source: "Manual Stacker" table, column 1 only (source's 1000kg model column -> SN-MS-1610) - the "standard" half of the same-table split.
INSERT INTO collection_items (collection,slug,sort_order,image,data,status,created_at,updated_at)
VALUES ('services','manual-stacker',5,'/assets/img/products/manual-stacker-1.webp',
  json('{
    "title":"Manual Stacker",
    "body":"Lift and stack up to 2000 kg with a hand-operated unit that needs no power supply. The mesh backrest keeps tall loads steady on the way up.",
    "icon":"logis logis-forklift",
    "readMoreLabel":"Check Details",
    "category":"Manual Stackers",
    "specs":{"columns":["Parameter","Unit","SN-MS-1610"],
             "rows":[["Rated hoisting mass","kg","1000"],
                     ["Center of load","mm","600"],
                     ["Maximum lift height","mm","1600"],
                     ["Minimum fork height","mm","90"],
                     ["Fork length","mm","1150"],
                     ["Maximum fork width","mm","560"],
                     ["Lifting speed (loaded)","mm/time",">16"],
                     ["Lowering speed","","Controllable"],
                     ["Overall length","mm","1650"],
                     ["Overall width","mm","680"],
                     ["Overall height","mm","2012"],
                     ["Front wheel diameter","mm","78"],
                     ["Rear wheel diameter","mm","180"],
                     ["Ground clearance","mm","25-30"],
                     ["Turning radius","mm","1540"],
                     ["Dead weight","kg","190"]]},
    "gallery":["/assets/img/products/manual-stacker-1.webp",
               "/assets/img/products/manual-stacker-2.webp",
               "/assets/img/products/manual-stacker-3.webp",
               "/assets/img/products/manual-stacker-4.webp"]
  }'), 'published', unixepoch()*1000, unixepoch()*1000)
ON CONFLICT(collection,slug) DO UPDATE SET
  sort_order=excluded.sort_order,
  image=excluded.image,
  data=json_patch(data, json('{
    "category":"Manual Stackers",
    "specs":{"columns":["Parameter","Unit","SN-MS-1610"],
             "rows":[["Rated hoisting mass","kg","1000"],
                     ["Center of load","mm","600"],
                     ["Maximum lift height","mm","1600"],
                     ["Minimum fork height","mm","90"],
                     ["Fork length","mm","1150"],
                     ["Maximum fork width","mm","560"],
                     ["Lifting speed (loaded)","mm/time",">16"],
                     ["Lowering speed","","Controllable"],
                     ["Overall length","mm","1650"],
                     ["Overall width","mm","680"],
                     ["Overall height","mm","2012"],
                     ["Front wheel diameter","mm","78"],
                     ["Rear wheel diameter","mm","180"],
                     ["Ground clearance","mm","25-30"],
                     ["Turning radius","mm","1540"],
                     ["Dead weight","kg","190"]]},
    "gallery":["/assets/img/products/manual-stacker-1.webp",
               "/assets/img/products/manual-stacker-2.webp",
               "/assets/img/products/manual-stacker-3.webp",
               "/assets/img/products/manual-stacker-4.webp"]
  }')),
  status='published', updated_at=excluded.updated_at
  WHERE collection_items.collection='services' AND collection_items.slug='manual-stacker';

-- Spec source: "Semi Automatic Electric Stacker" table (source's single model column -> SN-SES-2000).
INSERT INTO collection_items (collection,slug,sort_order,image,data,status,created_at,updated_at)
VALUES ('services','semi-electric-stacker',8,'/assets/img/products/semi-electric-stacker-1.webp',
  json('{
    "title":"Semi-Electric Stacker",
    "body":"Battery-powered lifting, manual travel. Your operator steers the load while the motor does the raising, so nobody pumps pallets to height by hand.",
    "icon":"logis logis-loader",
    "readMoreLabel":"Check Details",
    "category":"Semi-Electric Stackers",
    "specs":{"columns":["Parameter","Unit","SN-SES-2000"],
             "rows":[["Rated load","kg","1000/1500/2000"],
                     ["Load center distance","mm","475/575"],
                     ["Wheels","","Polyurethane"],
                     ["Steering wheel size","mm","180x50"],
                     ["Fork front wheel size","mm","80x50"],
                     ["Wheels front and rear","","2x2"],
                     ["Elevation","mm","1600/2000/2500/3000/3500"],
                     ["Door frame height (retracted)","mm","2085/1585/1835/2085/2335"],
                     ["Gantry max height (operating)","mm","2085/2410/2910/3410/3910"],
                     ["Minimum fork height","mm","90"],
                     ["Total length","mm","1550/1750"],
                     ["Body width","mm","800"],
                     ["Maximum adjustable outer width","mm","700"],
                     ["Effective fork length","mm","1150"],
                     ["Fork size","mm","170x55"],
                     ["Floor clearance at door frame","mm","25"],
                     ["Turn radius","mm","1415"],
                     ["Lift speed, full/no load","mm/s","135/150"],
                     ["Descent speed, full/no load","mm/s","100/120"],
                     ["Lift motor power","kw","1.6"],
                     ["Battery voltage / capacity","V/Ah","12v/105A"]]},
    "gallery":["/assets/img/products/semi-electric-stacker-1.webp",
               "/assets/img/products/semi-electric-stacker-2.webp",
               "/assets/img/products/semi-electric-stacker-3.webp",
               "/assets/img/products/semi-electric-stacker-4.webp"]
  }'), 'published', unixepoch()*1000, unixepoch()*1000)
ON CONFLICT(collection,slug) DO UPDATE SET
  sort_order=excluded.sort_order,
  image=excluded.image,
  data=json_patch(data, json('{
    "category":"Semi-Electric Stackers",
    "specs":{"columns":["Parameter","Unit","SN-SES-2000"],
             "rows":[["Rated load","kg","1000/1500/2000"],
                     ["Load center distance","mm","475/575"],
                     ["Wheels","","Polyurethane"],
                     ["Steering wheel size","mm","180x50"],
                     ["Fork front wheel size","mm","80x50"],
                     ["Wheels front and rear","","2x2"],
                     ["Elevation","mm","1600/2000/2500/3000/3500"],
                     ["Door frame height (retracted)","mm","2085/1585/1835/2085/2335"],
                     ["Gantry max height (operating)","mm","2085/2410/2910/3410/3910"],
                     ["Minimum fork height","mm","90"],
                     ["Total length","mm","1550/1750"],
                     ["Body width","mm","800"],
                     ["Maximum adjustable outer width","mm","700"],
                     ["Effective fork length","mm","1150"],
                     ["Fork size","mm","170x55"],
                     ["Floor clearance at door frame","mm","25"],
                     ["Turn radius","mm","1415"],
                     ["Lift speed, full/no load","mm/s","135/150"],
                     ["Descent speed, full/no load","mm/s","100/120"],
                     ["Lift motor power","kw","1.6"],
                     ["Battery voltage / capacity","V/Ah","12v/105A"]]},
    "gallery":["/assets/img/products/semi-electric-stacker-1.webp",
               "/assets/img/products/semi-electric-stacker-2.webp",
               "/assets/img/products/semi-electric-stacker-3.webp",
               "/assets/img/products/semi-electric-stacker-4.webp"]
  }')),
  status='published', updated_at=excluded.updated_at
  WHERE collection_items.collection='services' AND collection_items.slug='semi-electric-stacker';

-- Spec source: "Walkie Type Full Electric Stacker" table (source's single model column -> SN-FES-W1500).
INSERT INTO collection_items (collection,slug,sort_order,image,data,status,created_at,updated_at)
VALUES ('services','electric-stacker',9,'/assets/img/products/electric-stacker-1.webp',
  json('{
    "title":"Full-Electric Walkie Stacker",
    "body":"Powered drive and powered lift in one walk-behind machine. The tiller control puts travel, steering, and raising at your operator''s fingertips.",
    "icon":"logis logis-container",
    "readMoreLabel":"Check Details",
    "category":"Walkie Electric Stackers",
    "specs":{"columns":["Parameter","Unit","SN-FES-W1500"],
             "rows":[["Load weight","kg","1500"],
                     ["Lifting height","m","3.5"],
                     ["Gantry minimum height","mm","2305"],
                     ["Vehicle width","mm","800"],
                     ["Fork size","mm","1150*150*60"],
                     ["Fork minimum height","mm","90"],
                     ["Bearing wheel","mm","74*70"],
                     ["Steering wheel","mm","150*50"],
                     ["Ground clearance","mm","25"],
                     ["Battery","","DC24/140AH"],
                     ["Vehicle weight (est.)","kg","610"]]},
    "gallery":["/assets/img/products/electric-stacker-1.webp",
               "/assets/img/products/electric-stacker-2.webp",
               "/assets/img/products/electric-stacker-3.webp",
               "/assets/img/products/electric-stacker-4.webp",
               "/assets/img/products/electric-stacker-5.webp"]
  }'), 'published', unixepoch()*1000, unixepoch()*1000)
ON CONFLICT(collection,slug) DO UPDATE SET
  sort_order=excluded.sort_order,
  image=excluded.image,
  data=json_patch(data, json('{
    "category":"Walkie Electric Stackers",
    "specs":{"columns":["Parameter","Unit","SN-FES-W1500"],
             "rows":[["Load weight","kg","1500"],
                     ["Lifting height","m","3.5"],
                     ["Gantry minimum height","mm","2305"],
                     ["Vehicle width","mm","800"],
                     ["Fork size","mm","1150*150*60"],
                     ["Fork minimum height","mm","90"],
                     ["Bearing wheel","mm","74*70"],
                     ["Steering wheel","mm","150*50"],
                     ["Ground clearance","mm","25"],
                     ["Battery","","DC24/140AH"],
                     ["Vehicle weight (est.)","kg","610"]]},
    "gallery":["/assets/img/products/electric-stacker-1.webp",
               "/assets/img/products/electric-stacker-2.webp",
               "/assets/img/products/electric-stacker-3.webp",
               "/assets/img/products/electric-stacker-4.webp",
               "/assets/img/products/electric-stacker-5.webp"]
  }')),
  status='published', updated_at=excluded.updated_at
  WHERE collection_items.collection='services' AND collection_items.slug='electric-stacker';

-- 3) New products: original StackNord-voice copy (facts only, never the
--    competitor's sentences), SN-* codes, corrected values where flagged.

-- Spec source: "Manual Stacker" table, column 2 only (source's 2000kg model column -> SN-MS-1620) - the "heavy" half of the same-table split that manual-stacker (above) takes the standard half of.
INSERT INTO collection_items (collection,slug,sort_order,image,data,status,created_at,updated_at)
VALUES ('services','manual-stacker-high-capacity',6,'/assets/img/products/manual-stacker-high-capacity-1.webp',
  json('{
    "title":"Manual Stacker – High Capacity",
    "body":"Rated for 2000 kg, this manual stacker steps up from the standard model without adding a power cord. The hand pump raises loads to 1600 mm, and at 220 kg dead weight it still moves easily around a warehouse floor.",
    "icon":"logis logis-forklift",
    "readMoreLabel":"Check Details",
    "category":"Manual Stackers",
    "specs":{"columns":["Parameter","Unit","SN-MS-1620"],
             "rows":[["Rated hoisting mass","kg","2000"],
                     ["Center of load","mm","600"],
                     ["Maximum lift height","mm","1600"],
                     ["Minimum fork height","mm","90"],
                     ["Fork length","mm","1150"],
                     ["Maximum fork width","mm","560"],
                     ["Lifting speed (loaded)","mm/time",">12"],
                     ["Lowering speed","","Controllable"],
                     ["Overall length","mm","1650"],
                     ["Overall width","mm","690"],
                     ["Overall height","mm","2110"],
                     ["Front wheel diameter","mm","78"],
                     ["Rear wheel diameter","mm","180"],
                     ["Ground clearance","mm","25-30"],
                     ["Turning radius","mm","1590"],
                     ["Dead weight","kg","220"]]},
    "gallery":["/assets/img/products/manual-stacker-high-capacity-1.webp",
               "/assets/img/products/manual-stacker-high-capacity-2.webp",
               "/assets/img/products/manual-stacker-high-capacity-3.webp",
               "/assets/img/products/manual-stacker-high-capacity-4.webp"]
  }'), 'published', unixepoch()*1000, unixepoch()*1000)
ON CONFLICT(collection,slug) DO UPDATE SET
  sort_order=excluded.sort_order, image=excluded.image, data=excluded.data,
  status='published', updated_at=excluded.updated_at
  WHERE collection_items.collection='services' AND collection_items.slug='manual-stacker-high-capacity';

-- Spec source: "Self-Loading Stacker" table (no model code in source -> SN-SLS-1000).
INSERT INTO collection_items (collection,slug,sort_order,image,data,status,created_at,updated_at)
VALUES ('services','self-loading-stacker',7,'/assets/img/products/self-loading-stacker-1.webp',
  json('{
    "title":"Self-Loading Stacker",
    "body":"Loads itself, lifts to 1600 mm, and gets out of the way once the load is set down. Rated for 1000 kg on a 48V/15Ah battery, this self-loading stacker cuts out the separate loading step other stackers still need.",
    "icon":"logis logis-loader",
    "readMoreLabel":"Check Details",
    "category":"Self-Loading Stackers",
    "specs":{"columns":["Parameter","Unit","SN-SLS-1000"],
             "rows":[["Maximum load capacity","kg","1000"],
                     ["Maximum lifting height","mm","1600"],
                     ["Frame overall length","mm","1180"],
                     ["Frame overall width","mm","900"],
                     ["Mast lowered height","mm","1800"],
                     ["Fork length","mm","1180"],
                     ["Fork thickness","mm","70"],
                     ["Minimum ground height","mm","30"],
                     ["Fork lowered height","mm","80"],
                     ["Battery","V/AH","48/15"],
                     ["Weight (with battery)","kg","235"]]},
    "gallery":["/assets/img/products/self-loading-stacker-1.webp"]
  }'), 'published', unixepoch()*1000, unixepoch()*1000)
ON CONFLICT(collection,slug) DO UPDATE SET
  sort_order=excluded.sort_order, image=excluded.image, data=excluded.data,
  status='published', updated_at=excluded.updated_at
  WHERE collection_items.collection='services' AND collection_items.slug='self-loading-stacker';

-- Spec source: "Stand On Type Full Electric Stacker" table (source's single model column -> SN-FES-S2000).
INSERT INTO collection_items (collection,slug,sort_order,image,data,status,created_at,updated_at)
VALUES ('services','stand-on-electric-stacker',10,'/assets/img/products/stand-on-electric-stacker-1.webp',
  json('{
    "title":"Stand-On Electric Stacker",
    "body":"Stand-on operation puts your operator in control at working height instead of walking behind the mast. Rated up to 2000 kg with a 3000 mm lift, powered by a 1.5 kW drive motor and a 2.2 kW lift motor so both travel and raising stay motorized, with no manual pumping and no walking the full run.",
    "icon":"logis logis-container",
    "readMoreLabel":"Check Details",
    "category":"Stand-On Electric Stackers",
    "specs":{"columns":["Parameter","Unit","SN-FES-S2000"],
             "rows":[["Driving mode","","Electric"],
                     ["Operation method","","Stand-on"],
                     ["Rated load","kg","1000/1500/2000"],
                     ["Load center","mm","500"],
                     ["Axle base","mm","1480"],
                     ["Dead weight (excl. battery)","kg","680"],
                     ["Tyre","","PU wheel"],
                     ["Driving wheel size","mm","250x80"],
                     ["Front wheel size","mm","80x70"],
                     ["Balance wheel size","mm","125*50"],
                     ["Front wheel track","mm","510"],
                     ["Rear wheel track","mm","620"],
                     ["Overall height (fork lowest)","mm","2080"],
                     ["Overall height (fork highest)","mm","3380"],
                     ["Lifting height","mm","3000"],
                     ["Free lifting height","mm","0"],
                     ["Fork ground height (lowest)","mm","85"],
                     ["Handle height, max/min","mm","1450/1020"],
                     ["Total length","mm","2030"],
                     ["Fork-front to vehicle front","mm","1000"],
                     ["Total width","mm","860"],
                     ["Fork dimension (metal plate)","mm","160*50*1000"],
                     ["Fork outer width","mm","680/550"],
                     ["Minimum ground clearance","mm","35"],
                     ["Turning radius","mm","1800"],
                     ["Drive speed, full/no load","mm/s","4.5/5.5"],
                     ["Lift speed, full/no load","mm/s","50/100"],
                     ["Lower speed, full/no load","mm/s","140/135"],
                     ["Brake mode","","Electromagnetic brake"],
                     ["Drive motor power","kw","1.5"],
                     ["Lift motor power","kw","2.2"],
                     ["Battery voltage / capacity","V/Ah","24/120/210"],
                     ["Battery weight","kg","70/195"]]},
    "gallery":["/assets/img/products/stand-on-electric-stacker-1.webp"]
  }'), 'published', unixepoch()*1000, unixepoch()*1000)
ON CONFLICT(collection,slug) DO UPDATE SET
  sort_order=excluded.sort_order, image=excluded.image, data=excluded.data,
  status='published', updated_at=excluded.updated_at
  WHERE collection_items.collection='services' AND collection_items.slug='stand-on-electric-stacker';

-- Spec source: "Hydraulic Drum Lifter" table (source's single model column -> SN-DL-300).
-- CORRECTED: capacity seeded as 300 kg (the source's own spec table value,
-- not its listing-page prose which wrongly says 500 kg).
INSERT INTO collection_items (collection,slug,sort_order,image,data,status,created_at,updated_at)
VALUES ('services','hydraulic-drum-lifter',11,'/assets/img/products/hydraulic-drum-lifter-1.webp',
  json('{
    "title":"Hydraulic Drum Lifter",
    "body":"Lift, move and tip steel drums without a second pair of hands. The hydraulic mast raises a 300 kg drum to 1600 mm and the clamp holds it square through the whole travel, so pouring stays controlled and your team keeps their backs out of it.",
    "icon":"logis logis-forklift",
    "readMoreLabel":"Check Details",
    "category":"Drum Handling",
    "specs":{"columns":["Parameter","Unit","SN-DL-300"],
             "rows":[["Rated capacity","kg","300"],
                     ["Lifting height","mm","1600"],
                     ["Top to bottom","mm","2520"],
                     ["Overall height","mm","2100"],
                     ["Width","mm","1000"],
                     ["Length","mm","1300"],
                     ["Self weight","kg","150"],
                     ["Brake wheel","inch","6 x 2"],
                     ["Leg wheel","inch","6 x 2"]]},
    "gallery":["/assets/img/products/hydraulic-drum-lifter-1.webp"]
  }'), 'published', unixepoch()*1000, unixepoch()*1000)
ON CONFLICT(collection,slug) DO UPDATE SET
  sort_order=excluded.sort_order, image=excluded.image, data=excluded.data,
  status='published', updated_at=excluded.updated_at
  WHERE collection_items.collection='services' AND collection_items.slug='hydraulic-drum-lifter';

-- Spec source: "Scissor Lifter" table (source's single model column -> SN-SL-500).
-- CORRECTED: voltage seeded as 380 V (the source spec table's own
-- "3kW/380V50hz" row, not its listing-page prose which wrongly says 440V).
INSERT INTO collection_items (collection,slug,sort_order,image,data,status,created_at,updated_at)
VALUES ('services','scissor-lifter',12,'/assets/img/products/scissor-lifter-1.webp',
  json('{
    "title":"Scissor Lifter",
    "body":"Vertical access for the jobs that need real height, this scissor lift is rated for 500 kg on a platform that reaches 12 m (14 m working height), running on 380V three-phase power with hydraulic controls for smooth, adjustable-speed lifting.",
    "icon":"logis logis-container",
    "readMoreLabel":"Check Details",
    "category":"Scissor Lifts",
    "specs":{"columns":["Parameter","Unit","SN-SL-500"],
             "rows":[["Rated load","kg","500"],
                     ["Platform height","m","12"],
                     ["Working height","m","14"],
                     ["Platform size","mm","2305*1530*1100"],
                     ["Overall size","mm","2796*1670*1750"],
                     ["Total weight","kg","2400"],
                     ["Platform surface","","3mm non-slip tread plate"],
                     ["Chassis","mm","160*80*3.75"],
                     ["Power","kW","3"],
                     ["Voltage","V","380 / 50 Hz"],
                     ["Tyre","","215/75R14C pneumatic x4"],
                     ["Outrigger","mm","120*60*3.75"],
                     ["Limit switch","","Renmin brand"],
                     ["Shaft pin","","45# round steel"],
                     ["Hydraulic oil","","32 great wall anti-wear"],
                     ["Lifting speed (adjustable)","m/min","4-6"]]},
    "gallery":["/assets/img/products/scissor-lifter-1.webp"]
  }'), 'published', unixepoch()*1000, unixepoch()*1000)
ON CONFLICT(collection,slug) DO UPDATE SET
  sort_order=excluded.sort_order, image=excluded.image, data=excluded.data,
  status='published', updated_at=excluded.updated_at
  WHERE collection_items.collection='services' AND collection_items.slug='scissor-lifter';

-- Spec source: "Full Electric Hand Pallet Truck" table (no model code in source -> SN-EPT-3000).
INSERT INTO collection_items (collection,slug,sort_order,image,data,status,created_at,updated_at)
VALUES ('services','full-electric-hand-pallet-truck',3,'/assets/img/products/full-electric-hand-pallet-truck-1.webp',
  json('{
    "title":"Full-Electric Hand Pallet Truck",
    "body":"Full power, from drive to lift. Rated for 3000 kg on a lithium battery pack, this walking pallet truck raises loads a working 200 mm and steers on a 1200 mm turning radius, tight enough for double-sided pallets in a busy aisle. IP68-rated electronics and a DC controller keep it running in wet or dusty floors without extra care.",
    "icon":"logis logis-truck-2",
    "readMoreLabel":"Check Details",
    "category":"Full-Electric Pallet Trucks",
    "specs":{"columns":["Parameter","Unit","SN-EPT-3000"],
             "rows":[["Power type","","Lithium battery"],
                     ["Operation type","","Walking"],
                     ["Rated capacity","kg","3000"],
                     ["Load center","mm","500"],
                     ["Lifting height","mm","200"],
                     ["Overall dimension L/W/H","mm","1730x700x1325"],
                     ["Fork size","mm","1150x155x55"],
                     ["Fork width min/max","mm","550/685"],
                     ["Minimum ground clearance","mm","85"],
                     ["Turning radius","mm","1200"],
                     ["Min. right-angle channel width","mm","1560"],
                     ["Self-weight (with battery)","kg","195"],
                     ["Battery weight","kg","20"],
                     ["Wheel type (driving/turning)","","Solid PU"],
                     ["Loading wheel size","mm","80x70"],
                     ["Driving wheel size","mm","170x53"],
                     ["Lifting motor","kw","0.8"],
                     ["Battery dimension","mm","159x188x104"],
                     ["Battery voltage/capacity","V/Ah","2x24/20"],
                     ["Controller","","DC"],
                     ["Travel speed, laden/unladen","km/h","3.5/4"],
                     ["Lifting speed, laden/unladen","mm/s","4"],
                     ["Max climbing ability","%","15"],
                     ["Braking","","Electromagnetic induction"],
                     ["Driving type","","Electric"],
                     ["Steering system","","Manual"],
                     ["Noise level","dB","40"],
                     ["Waterproof grade","","IP68"],
                     ["Driving motor","kw","1.5"]]},
    "gallery":["/assets/img/products/full-electric-hand-pallet-truck-1.webp"]
  }'), 'published', unixepoch()*1000, unixepoch()*1000)
ON CONFLICT(collection,slug) DO UPDATE SET
  sort_order=excluded.sort_order, image=excluded.image, data=excluded.data,
  status='published', updated_at=excluded.updated_at
  WHERE collection_items.collection='services' AND collection_items.slug='full-electric-hand-pallet-truck';

-- Spec source: "Semi Electric Hand Pallet Truck" table (no model code in source -> SN-SPT-3000).
-- CORRECTED 4 transcription typos on the source page (each matches the
-- Full-Electric variant's equivalent row, which does not carry the typo):
-- Overall dimension "1730%700x1325" -> "1730x700x1325"; fork width
-- "5650/685" -> "550/685"; Controller "bC" -> "DC"; Waterproof grade
-- "P68" -> "IP68".
INSERT INTO collection_items (collection,slug,sort_order,image,data,status,created_at,updated_at)
VALUES ('services','semi-electric-hand-pallet-truck',4,'/assets/img/products/semi-electric-hand-pallet-truck-1.webp',
  json('{
    "title":"Semi-Electric Hand Pallet Truck",
    "body":"Lithium-powered lifting for everyday pallet work. Rated for 3000 kg, this walking pallet truck lifts loads 200 mm on a DC-controlled electric pump, with a 1200 mm turning radius for tight aisle work and an IP68 seal that shrugs off wash-down floors.",
    "icon":"logis logis-delivery",
    "readMoreLabel":"Check Details",
    "category":"Semi-Electric Pallet Trucks",
    "specs":{"columns":["Parameter","Unit","SN-SPT-3000"],
             "rows":[["Power type","","Lithium battery"],
                     ["Operation type","","Walking"],
                     ["Rated capacity","kg","3000"],
                     ["Load center","mm","500"],
                     ["Lifting height","mm","200"],
                     ["Overall dimension L/W/H","mm","1730x700x1325"],
                     ["Fork size","mm","1150x155x55"],
                     ["Fork width min/max","mm","550/685"],
                     ["Minimum ground clearance","mm","85"],
                     ["Turning radius","mm","1200"],
                     ["Min. right-angle channel width","mm","1560"],
                     ["Self-weight (with battery)","kg","195"],
                     ["Battery weight","kg","20"],
                     ["Wheel type (driving/turning)","","Solid PU"],
                     ["Driving wheel size","mm","170x53"],
                     ["Driving motor","kw","1.5"],
                     ["Lifting motor","kw","0.8"],
                     ["Battery dimension","mm","159x188x104"],
                     ["Battery voltage/capacity","V/Ah","2x24/20"],
                     ["Controller","","DC"],
                     ["Travel speed, laden/unladen","km/h","3.5/4"],
                     ["Lifting speed, laden/unladen","mm/s","4"],
                     ["Max climbing ability","%","15"],
                     ["Braking","","Electromagnetic induction"],
                     ["Driving type","","Electric"],
                     ["Steering system","","Manual"],
                     ["Noise level","dB","40"],
                     ["Waterproof grade","","IP68"]]},
    "gallery":["/assets/img/products/semi-electric-hand-pallet-truck-1.webp"]
  }'), 'published', unixepoch()*1000, unixepoch()*1000)
ON CONFLICT(collection,slug) DO UPDATE SET
  sort_order=excluded.sort_order, image=excluded.image, data=excluded.data,
  status='published', updated_at=excluded.updated_at
  WHERE collection_items.collection='services' AND collection_items.slug='semi-electric-hand-pallet-truck';

-- Copy/spec contradiction fix (17 Jul 2026). manual-stacker's body predated the
-- catalog split: it promised "up to 2000 kg" while its spec table carries only
-- the SN-MS-1610 (1000 kg) column -- the 2000 kg column moved to
-- manual-stacker-high-capacity. Prose must not contradict the table under it on
-- a sales page. Idempotent: rewrites only the one figure.
UPDATE collection_items
SET data = json_set(data, '$.body',
      replace(json_extract(data,'$.body'), 'up to 2000 kg', 'up to 1000 kg')),
    updated_at = unixepoch()*1000
WHERE collection='services' AND slug='manual-stacker'
  AND json_extract(data,'$.body') LIKE '%up to 2000 kg%';
