# Rotoriko product catalog — scraped reference

Source: https://rotoriko.com/products/ (scraped 2026-07-17). Structured data: [rotoriko-products.json](rotoriko-products.json).

**Why this exists:** Rotoriko is StackNord's positioning benchmark (see [2026-07-14-rotoriko-content-reshape-design.md](../superpowers/specs/2026-07-14-rotoriko-content-reshape-design.md)). This is a reference dataset for filling in StackNord's own product catalog with plausible specs and structure — **not** content to publish as-is.

**⚠ Copyright/tone rule (already locked for this project):** never copy Rotoriko's marketing sentences into StackNord content — see the DON'T-list in `.superpowers/sdd/rotoriko-tone-notes.md`. The numeric spec values (dimensions, capacities, weights) are facts and are fine to reference/reuse; the prose descriptions below are included only so a copywriter has context, not to be pasted in.

Videos were excluded per request — only text (name + technical specification tables) was captured.

---

## 1. Manual Pallet Truck
`https://rotoriko.com/manual-pallet-truck/`
Listing page shows 2 variants: **Standard Capacity** and **High Capacity** (same detail page, 4 models in one spec table).

| Models | Unit | ROTOPT2525 | ROTOPT0303 | ROTOPTB0303 | ROTOPT0505 |
|---|---|---|---|---|---|
| Weight | kg | 2500 | 3000 | 3000 | 5000 |
| Minimum Height | mm | 80 | 80 | 80 | 80 |
| Maximum Height | mm | 200 | 200 | 200 | 200 |
| Elevation | mm | 115 | 115 | 115 | 115 |
| Fork Length | mm | 1200 | 1200 | 1200 | 1200 |
| Inside Width | mm | 230 | 230 | 365 | 365 |
| Outer Width | mm | 550 | 550 | 685 | 685 |
| Weight of Single Fork | mm | 160 | 160 | 160 | 160 |
| Load-bearing Wheel (single) | mm | 80*70 | 80*70 | 80*70 | 80*70 |
| Steering Wheel | mm | 200*50 | 200*50 | 200*50 | 200*50 |
| Wheel Type | — | Nylon | Nylon | Nylon | Nylon |

## 2. Manual Stacker
`https://rotoriko.com/manual-stacker/`
Listing page shows 2 variants: **Standard Capacity** and **High Capacity**.

| Parameter | Unit | ROTOMSTCK1601 | ROTOMSTCK1602 |
|---|---|---|---|
| Rated Hoisting Mass | kg | 1000 | 2000 |
| Center of Load | mm | 600 | 600 |
| Maximum Lift Height | mm | 1600 | 1600 |
| Minimum Fork Height | mm | 90 | 90 |
| Length of Fork | mm | 1150 | 1150 |
| Maximum Width of Fork | mm | 560 | 560 |
| Lifting Speed with Loading | mm/time | >16 | >12 |
| Lowering Speed | — | Controllable | Controllable |
| Overall Length | mm | 1650 | 1650 |
| Overall Width | mm | 680 | 690 |
| Overall Height | mm | 2012 | 2110 |
| Outer Diameter, Front Wheel | mm | 78 | 78 |
| Outer Diameter, Rear Wheel | mm | 180 | 180 |
| Minimum Clearance from Ground | mm | 25-30 | 25-30 |
| Extreme Radius of Turn | mm | 1540 | 1590 |
| Dead Weight | kg | 154 | 285 |

## 3. Self-Loading Stacker
`https://rotoriko.com/self-loading-stacker/`

| Parameter | Unit | Value |
|---|---|---|
| Maximum Load Capacity | kg | 1000 |
| Maximum Lifting Height | mm | 1600 |
| Overall Length of Frame | mm | 1180 |
| Overall Width of Frame | mm | 900 |
| Mast Lowered Height | mm | 1800 |
| Fork Length | mm | 1180 |
| Fork Thickness | mm | 70 |
| Minimum Ground Height | mm | 30 |
| Fork Lowered Height | mm | 80 |
| Battery | V/AH | 48/15 |
| Weight (with battery) | kg | 235 |

## 4. Semi Automatic Electric Stacker
`https://rotoriko.com/semi-automatic-electric-stacker/` — Model ROTOSESTCK0302

| Parameter | Value | Unit |
|---|---|---|
| Rated Load | 1000/1500/2000 | KG |
| Center Distance of Load | 475/575 | MM |
| Wheels | Polyurethane | — |
| Steering Wheel Dimensions | 180x50 | MM |
| Fork Front Wheel Dimensions | 80x50 | MM |
| Wheels Front & Rear | 2x2 | — |
| Elevation | 1600/2000/2500/3000/3500 | MM |
| Door Frame Height (retracted) | 2085/1585/1835/2085/2335 | MM |
| Max Gantry Height (operating) | 2085/2410/2910/3410/3910 | MM |
| Minimum Fork Height | 90 | MM |
| Total Length | 1550/1750 | MM |
| Body Width | 800 | MM |
| Max Adjustable Outer Width | 700 | MM |
| Effective Fork Length | 1150 | MM |
| Fork Size | 170x55 | MM |
| Floor Clearance (door frame) | 25 | MM |
| Turn Radius | 1415 | MM |
| Rise Speed, full/no load | 135/150 | MM/S |
| Descent Rate, full/no load | 100/120 | MM/S |
| Lift Motor Power | 1.6 | KW |
| Battery Voltage/Capacity | 12v/105A | V/Ah |

## 5. Walkie Type Full Electric Stacker
`https://rotoriko.com/walkie-type-full-electric-stacker/` — Model ROTOFESTCKW3515

| Parameter | Unit | Value |
|---|---|---|
| Load Weight | kg | 1500 |
| Lifting Height | m | 3.5 |
| Gantry Minimum Height | mm | 2305 |
| Vehicle Width | mm | 800 |
| Fork Size | mm | 1150*150*60 |
| Fork Minimum Height | mm | 90 |
| Bearing Wheel | mm | 74*70 |
| Steering Wheel | mm | 150*50 |
| Ground Clearance | mm | 25 |
| Batteries | — | DC24/140AH |
| Estimated Vehicle Weight | kg | 610 |

## 6. Stand On Type Full Electric Stacker
`https://rotoriko.com/stand-on-type-full-electric-stacker/` — Model ROTOFESTCKS3502

| Group | Parameter | Unit | Value |
|---|---|---|---|
| Basic | Driving Mode | — | Electric |
| Basic | Operation Method | — | Stand-on Model |
| Basic | Rated Load | kg | 1000/1500/2000 |
| Basic | Load Center | mm | 500 |
| Basic | Axle Base | mm | 1480 |
| Basic | Dead Weight (excl. battery) | kg | 680 |
| Wheel | Tire | — | PU wheel |
| Wheel | Driving Wheel Dims | mm | 250x80 |
| Wheel | Front Wheel Size | mm | 80x70 |
| Wheel | Balance Wheel | mm | 125*50 |
| Wheel | Front Wheel Track | mm | 510 |
| Wheel | Rear Wheel Track | mm | 620 |
| Dimension | Overall Height (fork lowest) | mm | 2080 |
| Dimension | Overall Height (fork highest) | mm | 3380 |
| Dimension | Lifting Height | mm | 3000 |
| Dimension | Free Lifting Height | mm | 0 |
| Dimension | Fork Ground Height (lowest) | mm | 85 |
| Dimension | Handle Height (max/min) | mm | 1450/1020 |
| Dimension | Total Length | mm | 2030 |
| Dimension | Fork Front to Front Part | mm | 1000 |
| Dimension | Total Width | mm | 860 |
| Dimension | Fork (metal plate) | mm | 160*50*1000 |
| Dimension | Outer Width of Fork | mm | 680/550 |
| Dimension | Min Ground Clearance | mm | 35 |
| Property | Turning Radius | mm | 1800 |
| Property | Drive Speed full/no load | mm/s | 4.5/5.5 |
| Property | Lift Speed full/no load | mm/s | 50/100 |
| Property | Lower Speed full/no load | mm/s | 140/135 |
| Property | Brake Mode | — | Electromagnetic Brake |
| Motor | Driving Motor Power | kw | 1.5 |
| Motor | Lifting Motor Power | kw | 2.2 |
| Motor | Battery Voltage/Capacity | V/Ah | 24/120/210 |
| Motor | Power Cell Weight | kg | 70/195 |

## 7. Hydraulic Drum Lifter
`https://rotoriko.com/hydraulic-drum-lifter/` — Model ROTODL300
⚠ Source description says "500kgs" but the spec table's Rated Capacity is 300kg — discrepancy on Rotoriko's own site.

| Parameter | Unit | Value |
|---|---|---|
| Rated Capacity | kg | 300 |
| Lifting Height | mm | 1600 |
| Top Bottom | mm | 2520 |
| Width | mm | 1000 |
| Height | mm | 2100 |
| Self-Weight | kg | 150 |
| Length | mm | 1300 |
| Wheel (Brake Wheel) | inch | 6x2 (source garbled, likely 6"x2") |
| Leg Wheel | inch | 6x2 (source garbled, likely 6"x2") |

## 8. Scissor Lifter
`https://rotoriko.com/scissor-lifter/` — Model ROTOSL500
⚠ Source description says "440V" but the spec table's Power row says 3kW/380V50hz — discrepancy on Rotoriko's own site.

| Parameter | Unit | Value |
|---|---|---|
| Platform Height | m | 12 |
| Working Height | m | 14 |
| Platform Size | mm | 2305*1530*1100 |
| Overall Size | mm | 2796*1670*1750 |
| Total Weight | kg | 2400 |
| Platform | — | 3mm non-slip tread plate |
| Chassis | mm | 160*80*3.75 |
| Power and Voltage | kw | 3kW/380V50hz |
| Tyre | — | 215/75R14C pneumatic x4 |
| Outrigger | mm | 120*60*3.75 |
| Limit Switch | — | Renmin brand |
| Shaft Pin | — | 45# round steel |
| Hydraulic Oil | — | 32 great wall anti-wear |
| Lifting Speed (adjustable) | m/min | 4-6 |

## 9. Full Electric Hand Pallet Truck
`https://rotoriko.com/full-electric-hand-pallet-truck/`

| Parameter | Value |
|---|---|
| Power Type | Lithium Battery |
| Operation Type | Walking |
| Rated Capacity | 3000 kg |
| Load Center | 500 mm |
| Lifting Height | 200 mm |
| Overall Dimension (L/W/H) | 1730x700x1325 mm |
| Fork Sizes | 1150x155x55 mm |
| Fork Width Min./Max. | 550/685 mm |
| Min. Ground Clearance | 85 mm |
| Turning Radius | 1200 mm |
| Min. Right Angle Channel Width | 1560 mm |
| Self-weight (with battery) | 195 kg |
| Battery Weight | 20 kg |
| Wheel Type (driving/turning) | Solid PU |
| Loading Wheel Sizes | 80x70 mm |
| Driving Wheel Sizes | 170x53 mm |
| Lifting Motor | 0.8 kw |
| Battery Dimension | 159x188x104 mm |
| Battery Voltage/Capacity | 2x24/20 V/Ah |
| Controller | DC |
| Travel Speed (laden/unladen) | 35/4 km/h (source ambiguous) |
| Lifting Speed (laden/unladen) | 4 mm/s |
| Max Climbing Ability | 15% |
| Braking | Electromagnetic induction |
| Driving Type | Electric |
| Steering System | Manual |
| Noise Level | 40 (unit not given, likely dB) |
| Waterproof Grade | IP68 |
| Driving Motor | 1.5 kw |

## 10. Semi Electric Hand Pallet Truck
`https://rotoriko.com/semi-electric-hand-pallet-truck/`
⚠ Source spec table has several likely typos (preserved, flagged): Overall Dimension shows `1730%700x1325mm`; Fork Width shows `5650/685mm` (probably `550/685mm`, matching the Full-Electric variant); Controller shows `bC` (probably `DC`); Waterproof Grade shows `P68` (probably `IP68`).

| Parameter | Value (as shown on source) |
|---|---|
| Power Type | Lithium Battery |
| Operation Type | Walking |
| Rated Capacity | 3000kg |
| Load Center | 500mm |
| Lifting Height | 200mm |
| Overall Dimension (L/W/H) | 1730%700x1325mm |
| Fork Sizes | 1150x155x55mm |
| Fork Width Min./Max. | 5650/685mm (likely 550/685mm) |
| Min. Ground Clearance | 85mm |
| Turning Radius | 1200mm |
| Min. Right Angle Channel Width | 1560mm |
| Self-weight (with battery) | 195kg |
| Battery Weight | 20kg |
| Wheel Type (driving/turning) | Solid PU |
| Driving Wheel Sizes | 170x53mm |
| Driving Motor | 1.5 kw |
| Lifting Motor | 0.8 kw |
| Battery Dimension | 159x188x104mm |
| Battery Voltage/Capacity | 2x24/20 V/Ah |
| Controller | bC (likely DC) |
| Travel Speed (laden/unladen) | 35/4 km/h (source ambiguous) |
| Lifting Speed (laden/unladen) | 4 mm/s |
| Max Climbing Ability | 15% |
| Braking | Electromagnetic induction |
| Driving Type | Electric |
| Steering System | Manual |
| Noise Level | 40 (unit not given, likely dB) |
| Waterproof Grade | P68 (likely IP68) |
