# Car and scooter model licenses

Downloaded on 2026-11-10. Every model below is **CC-BY 4.0** (Sketchfab "CC Attribution", https://creativecommons.org/licenses/by/4.0/). Attribution is required. No asset uses NC, ND or SA terms, and none comes from a game rip.

## Where the files came from
The Sketchfab originals need a login to download, so the GLBs were taken from **Objaverse 1.0** (Allen Institute for AI, https://huggingface.co/datasets/allenai/objaverse). It is a public mirror of downloadable Sketchfab models that keeps each model's own license. The dataset's metadata shards record the license, and each one was checked again on the live Sketchfab page on 2026-11-10. All of them still say "CC Attribution".

URL pattern: `https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/<shard>/<uid>.glb`

Daniel Zhabotinsky also writes on each model page: "I unconditionally give you permission to use this model at your discretion, modify it or implement it into a digital product." This gives explicit permission on top of the CC-BY license.

Note: in 2025 the author renamed several pages and uploaded improved versions. The files here are the original 2020 uploads, mirrored in Objaverse in 2022. The 2020 names are used below, with the current page title in brackets.

## Changes we made (CC-BY asks you to say what changed)
In every file we added a root node called `CarRoot` that sets the scale (to metres), the rotation (forward is +Z, up is +Y) and the position (wheels touch y = 0, centred on X and Z). We also added a copyright line to `asset.copyright`. We did not change the geometry, materials or textures.

| Path | Original title (current title) | Author | Source |
|---|---|---|---|
| cars/hatchback_modern/hatchback_modern.glb | Modern Hatchback - Low Poly model ("Ace '11") | Daniel Zhabotinsky | https://sketchfab.com/3d-models/055ff8a21b8d4d279debca089e2fafcd (Objaverse glbs/000-125) |
| cars/sedan_generic/sedan_generic.glb | Generic sedan 2010 - Low poly model ("Kiri '10") | Daniel Zhabotinsky | https://sketchfab.com/3d-models/7fd6e15785fa4aa9bfd6e31eb7c97ba6 (000-107) |
| cars/suv_compact/suv_compact.glb | Generic SUV - Low poly model ("Urban '10") | Daniel Zhabotinsky | https://sketchfab.com/3d-models/2866efdfa943484391ef8313768e074d (000-005) |
| cars/coupe_hatch/coupe_hatch.glb | '07 Generic Coupe - Low poly model ("Sigil '07") | Daniel Zhabotinsky | https://sketchfab.com/3d-models/22abe5284d4c4b55920b8462eb24a8c1 (000-128) |
| cars/van_delivery_fr/van_delivery_fr.glb | French delivery van - Low poly model | Daniel Zhabotinsky | https://sketchfab.com/3d-models/a350a422d200485ea57778dc42139edc (000-053) |
| cars/scooter_vintage/scooter_vintage.glb | SM Vintage Scooter 01 A ("[Archive] SM Vintage Scooter 01 A") | SANYABEAST (@sanchibbo) | https://sketchfab.com/3d-models/91b031e0cc1b438b8c94bcb6e87aa381 (000-109) |
| cars/luxury_saloon/luxury_saloon.glb | Gourami - Luxury Saloon | ministephen | https://sketchfab.com/3d-models/bf29aca039c447ab913608e3f6818875 (Objaverse glbs/000-101) |

Author profiles: https://sketchfab.com/DanielZhabotinsky and https://sketchfab.com/sanchibbo

## Brand notes
- All the cars are the author's own generic designs with made-up names. None has a maker's badge or name in its textures. The shapes are inspired by real cars, as the author says: the hatchback by the Chevrolet Aveo, the SUV by the Renault Duster, the coupe by the Ford Focus coupe, and the police car by 80s Ford and Lincoln sedans.
- `van_delivery_fr` copies the shape of the Citroën H van, and the grille has a small double-chevron emblem. If that matters, paint over it or swap the grille material. The van's side reads "Livraison de croissant à domicile".
- `scooter_vintage` is "based on Vespa's one" (the author's words) and has no "Vespa" lettering. The tiny speedometer texture has some text that cannot be read at game scale. The plate reads "F4T BOY".

## Attribution text (put this in the game credits)
"Modern Hatchback", "Generic sedan 2010", "Generic SUV", "'07 Generic Coupe", "80s Generic police car" and "French delivery van" by Daniel Zhabotinsky (https://sketchfab.com/DanielZhabotinsky), CC-BY 4.0. "SM Vintage Scooter 01 A" by SANYABEAST (https://sketchfab.com/sanchibbo), CC-BY 4.0. Mirrored via Objaverse (Allen Institute for AI). Models were rescaled and reoriented.

## prologue/ (opening cinematic)
| Path | Original title | Author | Source | License |
|---|---|---|---|---|
| prologue/airliner.glb | Boeing737 | manilov.ap | https://sketchfab.com/3d-models/boeing737-259de41be0c7410e86b7e79be33d6b3a | CC BY 4.0 |
| prologue/armored_truck.glb | MD '84 Armored - Low poly model | Daniel Zhabotinsky | https://sketchfab.com/3d-models/md-84-armored-low-poly-model-26e809cce40e4359a3199649f12ef295 | CC BY 4.0 |

Both were checked on their Sketchfab pages on 2026-11-10 ("CC Attribution") and mirrored via Objaverse. Changes:
textures shrunk to 512 px; the airliner's airline livery (a real airline's name and logo) is painted over in the
game with plain white and a navy tail, so no real brand appears. Scaled and reoriented at load time.
- `luxury_saloon` (the Boss's car) is the author's own fictional design ("I designed my own luxury car", tagged "fictional"); its badge is the author's made-up emblem. Changes: the showroom floor and backdrop were removed, the model was turned to face +Z, scaled to metres (5.25 m long), lightly simplified and meshopt-compressed. In the game the paint is set to black and both number plates are replaced with a made-up Paris plate.
