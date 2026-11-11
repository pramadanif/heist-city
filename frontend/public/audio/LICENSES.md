# Audio sources and licenses

Every file was downloaded and checked on its source page on 2026-11-10. Licenses: CC0 1.0
(https://creativecommons.org/publicdomain/zero/1.0/), CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/)
and CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Files were re-encoded to MP3, or to WAV for the
short loops so they repeat without a gap.

## music/
| File | Work | Author | Source | License | Changes |
|---|---|---|---|---|---|
| title_theme.mp3 | Spy Glass | Kevin MacLeod | https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1500058 | CC BY 4.0 | none |
| explore_loop.mp3 | Ethernight Club | Kevin MacLeod | https://incompetech.com/music/royalty-free/index.html?isrc=USUAN2100002 | CC BY 4.0 | none |
| briefing.mp3 | Night on the Docks (Piano) | Kevin MacLeod | https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100135 | CC BY 4.0 | none |
| heist_action.mp3 | Hitman | Kevin MacLeod | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Hitman.mp3 | CC BY 4.0 | first 90 s, loudness-normalised (peak -1.6 dB), fade out |
| win.mp3 | Smooth Guitar Fanfare | OwlishMedia | https://opengameart.org/content/smooth-guitar-fanfare | CC BY 4.0 | trimmed, fade out |
| lose.mp3 | Dark Stinger 1 | Kresiek The Furry | https://opengameart.org/content/dark-stinger-1 | CC0 | trimmed to 7 s |

Credit line for the incompetech tracks: "<Title>" Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0 License http://creativecommons.org/licenses/by/4.0/

## sfx/
| File | Source | Author | License |
|---|---|---|---|
| ui_hover | UI SFX Set `rollover2` (OGA 51-ui-sound-effects-buttons-switches-and-clicks) | Kenney | CC0 |
| ui_click, ui_back, phone_message, phone_open, scan_result, fail_buzz | Interface Sounds (OGA interface-sounds) | Kenney | CC0 |
| scan_ping | Radar Bleep (OGA radar-bleep), volume raised | dklon | CC BY 3.0 |
| footstep_1..4 | Fantozzi's Footsteps, stone (OGA fantozzis-footsteps-grasssand-stone) | Fantozzi | CC0 |
| car_door | cardoorsfx (OGA cardoorsfx) | looneybits | CC0 |
| car_horn | Car sound effects pack (OGA car-sound-effects-pack-low-quality) | ggbotnet | CC0 |
| tire_skid | Car tire squeal skid loop (OGA car-tire-squeal-skid-loop) | qubodup | CC BY 3.0 |
| car_crash | Crash/collision (OGA crash-collision) | qubodup | CC0 |
| police_siren_loop | two-tone (435/580 Hz) siren synthesized for this project, tones alternate and never overlap | — | — |
| vault_unlock | UnlockDoor from DoorLockSounds (OGA doorlock) + RPG Sounds `doorOpen_1` pitched down | cough-e, Kenney | CC0 |
| lock_click, gold_clink | 50 RPG sound effects (OGA 50-rpg-sound-effects) | Kenney | CC0 |
| whoosh | Air whoosh (OGA air-whoosh), cut and faded | OGA uploader | CC0 |
| city_night_ambience_loop | high-traffic-road-sounds (ignasd) muffled + park-ambiences wind | ignasd, OGA uploader | CC0 |
| river_water_loop | park-ambiences river, looped | OGA uploader | CC0 |
| success_chime | Win jingle `WinVibraphone` (OGA win-jingle) | fupi | CC0 |
| data_beeps | Sci-fi Sounds `computerNoise_000` | Kenney | CC0 |

Required attribution (CC BY): "Radar Bleep" by dklon (https://opengameart.org/content/radar-bleep), CC BY 3.0, edited.
"Car tire squeal skid loop" by qubodup (https://opengameart.org/content/car-tire-squeal-skid-loop), CC BY 3.0, re-encoded.

The car engine is synthesized at runtime with Web Audio oscillators (no sample).

## Voice

- `voice/line-*.mp3` and `voice/zama-spot.mp3`: briefing dialogue and the jumbotron advert, generated with ElevenLabs text-to-speech (voices "George", "Liam" and "Sarah", model eleven_v3) by `scripts/gen-voices.mjs`. Voices by elevenlabs.io. On the ElevenLabs free plan, output requires attribution and is for non-commercial use only; regenerate on a paid plan before any commercial release.
