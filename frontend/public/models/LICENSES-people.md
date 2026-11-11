# People model licenses (public/models/people/)

All files were made on 2026-11-10 from the **Microsoft Rocketbox Avatar Library**.

- Source: https://github.com/microsoft/Microsoft-Rocketbox (branch `master`)
- Author: Microsoft (originally Rocketbox Studios GmbH / Complete Characters)
- License: **MIT** (the repo's `LICENSE` file; the README says "November 2020 License Update: The library of avatars is now released under MIT License.")
- Required: keep the MIT copyright and permission notice (below) with the files and in the game credits.
- No Mixamo content is used. All animations come from the Rocketbox repo (`Assets/Animations/...`).

## Files

| File | Rocketbox avatar | Clips (Rocketbox animation file) |
|---|---|---|
| thief/thief.glb | Professions/Business_Male_01 | Idle (m_idle_neutral_01), Walk (m_walk_neutral_01), Run (m_run_neutral_01), LookAround (m_idle_look_around_01), Phone (m_cell_phone_textmessage, first 8 s) |
| informant/informant.glb | Adults/Male_Adult_18 (grey hoodie, hood up) | Idle (m_idle_nervous_01), Walk, Run, Talk (m_gestic_talk_neutral_01), IdleCalm (m_idle_neutral_01) |
| waiter/waiter.glb | Professions/Business_Male_06 (white shirt, black trousers) | Idle, Walk, Run, Talk |
| cab_driver/cab_driver.glb | Adults/Male_Adult_14 | Idle, Walk, Run, Talk |
| pedestrian_male/pedestrian_male.glb | Adults/Male_Adult_01 | Idle, Walk, Run, LookAround, Cheer (m_cheer_01) |
| pedestrian_female/pedestrian_female.glb | Adults/Female_Adult_01 | Idle (f_idle_neutral_01), Walk (f_walk_neutral_01), Run (f_run_neutral_01) |
| boss/boss.glb | Professions/Business_Male_02 (navy suit and tie) | Idle, Walk, Run, Talk (same clips as cab_driver) |
| police/police.glb | Professions/Police_Male_01 | Idle, Walk, Run, LookAround |

Walk and Run come from `all_animations_max_motextr_xy`; the other clips come from `all_animations_max_motextr_static`.

## Changes made (allowed by MIT)
- Converted FBX to glTF with FBX2glTF 0.9.7 (facebookincubator/FBX2glTF, BSD license), then post-processed with glTF-Transform (MIT).
- Textures were shrunk from 2048 TGA to 1024 JPG/PNG. Specular maps were dropped. Materials were set to metallic 0 and roughness 0.85.
- Animation clips were merged into each avatar by bone name. Only rotations are kept, plus the Bip01 (hip) translation. Root motion was removed from Walk and Run so they play in place. The original speed is stored in `animation.extras.rootMotionSpeed`.

## License text

```
MIT License

Copyright (c) 2020 Microsoft

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Credits line for the game
"Human characters and animations from the Microsoft Rocketbox Avatar Library (MIT License, © 2020 Microsoft)."
