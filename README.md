# Santa's run: every home in Australia in one night

A thought experiment made in [Plotlay](https://www.getplotlay.com/showcase/santas-run/): visit every home the
Australian Bureau of Statistics counted in the 2021 Census, each after its own midnight and before its own sunrise on
Christmas morning, going west with the night.

- **10,866,186 homes** in 275,130 mesh blocks, from Norfolk Island to the Cocos (Keeling) Islands.
- To be done before every sunrise, the sleigh has to keep up **430 homes a second** while it is moving (25,800 a minute).
  It waits one hour, after Norfolk Island, for midnight in Sydney.
- It covers **927,704 km**: 373,403 km between mesh blocks and 554,301 km round the homes inside them, at
  **36.71 km a second** on average while flying.
- The closest call is near Mount Gambier, where the last homes are reached 15 seconds before sunrise, at 5:42 am.

Open the [example in Plotlay](https://app.plotlay.io/?example=santas-run) (no account needed). It opens on the night
map in 3D: press Play, or drag the run to any moment.

![Midnight in Sydney: every dot 15 homes, lit gold as the sleigh reaches it](visuals/sydney_16x9.jpg)

## What is here

| Path | What |
|---|---|
| `data/route_mesh_blocks.csv` | Every mesh block in the route's order: its code, group (state or territory, by clock), homes, the point it is placed at, when it is reached and done, its own midnight and sunrise (seconds from midnight on Norfolk Island, 12:00 UTC on 24 December 2026), the leg to it and the distance round its homes |
| `data/run_stops.csv` | The 66,601 stops the Plotlay example draws: mesh blocks on their own inside the close-up boxes (inner and middle Sydney, Mount Gambier), elsewhere neighbours grouped up to 600 homes within 2.5 km, with homes, second reached, spread and clock |
| `data/night_by_minute.csv` | The night minute by minute: homes reached so far, the group (state or territory, by clock) and where the sleigh is |
| `data/states.csv` | Each group: its clock, homes, and the first and last home's local time |
| `data/numbers.json` | The headline numbers |
| `python/santas_run.ipynb` | Works out the checks again from `route_mesh_blocks.csv`: no home before its midnight or after its sunrise, the pace, the distance and the speed |
| `scripts/mesh_blocks.py` | The mesh blocks: ABS 2021 mesh block counts joined to the ASGS Edition 3 boundaries, each placed at a point inside its own outline |
| `scripts/route.mjs` | The route and the pace, using Plotlay's engine (nearest next stop, great circle distance, NOAA sunrise) |
| `visuals/` | Pictures from the app |

## Method

**The homes.** The ABS counts dwellings in each mesh block, the smallest area of the Census: 10,866,421 in 2021.
235 dwellings in 11 mesh blocks with no published outline are left out, so the run visits 10,866,186.

**When each place may start.** Each home can be visited from midnight on its own clock on Christmas Eve 2026, with
daylight saving where it is kept: Norfolk Island UTC+12; New South Wales, the ACT, Victoria, Tasmania and Lord Howe
Island UTC+11; South Australia and Broken Hill UTC+10:30; Queensland UTC+10; the Northern Territory UTC+9:30; Western
Australia UTC+8; Christmas Island UTC+7; the Cocos Islands UTC+6:30. It must be visited before its own sunrise on
25 December, worked out for every mesh block with NOAA's solar equations (the sun's top edge at the horizon, -0.27°).

**The route.** Group by group in the order midnight arrives, and within each group always on to the nearest mesh block
not yet visited, starting from Sydney GPO. A nearest-next route is simple, not the shortest.

**The pace.** One steady pace in homes a second, the same all night: the lowest that reaches every home before its
sunrise, found by bisection. The sleigh waits where it arrives before a place's midnight.

**The distance.** Straight lines (great circles) between mesh blocks, plus the way round the homes inside each,
estimated as 0.7124 × √(homes × area) (Beardwood, Halton and Hammersley), with the area counted as at most
1 km² a home so a farm's paddocks are not counted as street.

## Sources and licences

- Australian Bureau of Statistics, 2021 Census Mesh Block Counts and ASGS Edition 3 Mesh Blocks, CC BY 4.0.
- Sunrise: NOAA solar calculation equations.
- The data here is released under CC BY 4.0, crediting the ABS. The code is MIT.

Made in [Plotlay](https://www.getplotlay.com/showcase/santas-run/).
