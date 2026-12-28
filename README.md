# Electricity in Slovenia

Explore where Slovenia generates electricity and how production changes throughout the day and across seasons. Select a
statistical region or power plant on the map, then use the charts to compare production over time.

## Contents

- [Section for users](#1-section-for-users)
  - [Features](#features)
  - [Explore the map](#explore-the-map)
  - [Read the charts](#read-the-charts)
- [Section for reviewers](#2-section-for-reviewers)
  - [Research question](#research-question)
  - [Project structure](#project-structure)
  - [Architecture](#architecture)
  - [Data files](#data-files)
  - [Sources and references](#sources-and-references)
    - [Electricity and plant information](#electricity-and-plant-information)
    - [Geography and attribution](#geography-and-attribution)
- [Section for developers](#3-section-for-developers)
  - [Run locally](#run-locally)
  - [Extend a section](#extend-a-section)
  - [Prepare and extend the data](#prepare-and-extend-the-data)
  - [Refresh the geography](#refresh-the-geography)
  - [Test, build and deploy](#test-build-and-deploy)

<a name="1-section-for-users"></a>

## 1. Section for users

[Open Electricity in Slovenia](https://ioi.dejay.eu/)

If the public site is unavailable, you can [run the site locally](#run-locally).

<a name="features"></a>

### Features

- Interactive statistical region map with plant pins, labels, pan and zoom.
- Illustrated guide to generation technologies and their role in Slovenia.
- Regional production heatmap and animated import and export arrows.
- Generation type filters shared by the map and national chart.
- Plant profiles with energy resources, operating history and source links.
- Monthly, daily and hourly charts with a timeline slider and step buttons.
- Seasonal comparisons and a heatmap of hourly patterns.
- Light and dark modes.
- Language selection that preserves the current view.
- Keyboard navigation, touch controls and a compact menu bar.

<a name="explore-the-map"></a>

### Explore the map

Use **All regions** to filter the map. Double-click a region to zoom to its boundaries.
On wider screens, the **Production by source** panel sits to the left of the map. Use its arrow to collapse it or reopen it.
The source selector remains available above the map when the panel is collapsed.
The source dropdown filters both map markers and the national chart. Use the chart to inspect hourly power or daily
and monthly energy. Opening a plant preserves the national chart’s source and time selection. The chart covers all of
Slovenia even when the map shows only a subset of plants.

1. The map opens on the latest year in the loaded data. Use **Year** beside the time scale above the slider in
   **Production by source**, or beside the resolution buttons in a plant profile, to select 2022–2025. The map and
   charts use the same year. The national chart keeps the source and local date when available. Use the menu bar to
   change the language or theme. The browser
   remembers these preferences when local storage is available.
2. **Filter generation types** in **Production by source**. The chart opens with the full year's monthly generation for all
   sources in GWh. Each pin marks a plant location. Its colour identifies the generation
   type. Pin size stays constant regardless of output.
3. **Navigate** by dragging the map. Zoom with the mouse wheel, a pinch gesture or the controls below the compass. Reset
   returns to the country view.
4. **Select a region** to show its plants on the map. A region can have no pins because of data coverage or active filters.
5. **Open a plant** from a pin or label. Select a month to see daily energy, then a day to see hourly power.
   The controls show which views the measurements support.
6. **Compare periods** with the slider or step buttons. The vertical scale stays fixed for each plant, year and
   resolution. Use the back arrow or **Full year** to return to a broader view.

Open **Electricity generation** and choose an illustrated card to learn how a technology works. **Read more** in a
plant profile opens its technology directly. Use the back button or **Escape** to return to the same chart.

**Production heatmap** shows the largest matching plant output in each region. Reporting boundaries differ, so the map
does not add plant measurements into regional totals. For TE-TOL the map uses ELES net deliveries. The profile also
shows production reported by the operator. An incomplete coverage warning flags missing hours.

- Select regions on the map or tick them in the region menu. **Focus selection** fits them in view.
- One selected region keeps the national colour scale for the active filters. Multiple regions share a scale based on their highest matching plant output.
- The annual view uses all 12 monthly values when available, otherwise the reported annual figure.
- Read intermediate values from the ticks below the colour scale. On phones, tap **Legend** to open or close it.
- Enable **Follow chart** to explore the month, day or hour under the chart cursor. The scale stays fixed across periods at the same resolution. Regions without matching measurements remain unshaded.
- Disable **Follow chart** to return to the annual view.

**Imports and exports** shows annual contracted cross-border exchanges from ELES for 2022–2025.
The exchange arrows and tooltips follow the year selected in **Production by source**. The Hungarian
interconnector opened on 30 June 2022, so the first year covers only part of the year.
See the annual operating reports under Data sources for each year's figures. Wider arrows represent more
energy. Hover, tap or focus an arrow for both directions in GWh. Each arrow follows the visible border as you zoom
and pan. It represents scheduled exchanges for the whole country pair, regardless of its position.

Use **Tab** to reach the region selector, pins and chart controls. Press **Enter** or **Space** to activate a
focused pin or interactive bar. Use the **arrow keys** to move between heatmap cells. **Escape** closes the plant view
and preserves the map position and filters. Press it again to clear the region selection.

<a name="read-the-charts"></a>

### Read the charts

| View            | What it shows                                                                                                                                                   |
|-----------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Monthly bars    | Energy generated during each month in gigawatt-hours (GWh).                                                                                                     |
| Daily bars      | Energy generated during each local day in megawatt-hours (MWh).                                                                                                 |
| Hourly line     | Average power during each hour in megawatts (MW).                                                                                                               |
| Seasonal bars   | Energy in GWh for each season. Winter groups January, February and December of the selected year. Spring, summer and autumn begin in March, June and September. |
| Hourly patterns | Each cell shows average power for one month and local clock hour. Hover or focus to see the value and observation count.                                        |

**Power** describes the rate of generation. **Energy** measures the amount generated over time. An average output of 1
MW for one hour produces 1 MWh. One GWh equals 1,000 MWh.

- A zero is a measured value. A × marks a missing measurement. An asterisk flags incomplete coverage.
- Negative net energy means the site drew more electricity from the grid than it supplied.
- Times follow Europe/Ljubljana. UTC offsets distinguish repeated hours when the clocks change. The heatmap includes
  each measured hour and skips missing readings.
- Check the plant's source notes before comparing values. Output at the plant and net deliveries to the grid can differ.

<a name="2-section-for-reviewers"></a>

## 2. Section for reviewers

<a name="research-question"></a>

### Research question

How can interactive visualization help users understand daily and seasonal changes in Slovenia's electricity generation
by source?

The map connects location and generation technology with plant-level measurements. Region cards count mapped
sites. National totals and source shares require a separate national dataset.

This project is part of the Interaction and Information Design course at the University of Ljubljana, Faculty of
Computer and Information Science. See the [project proposal](docs/project_proposal.pdf)
and [course brief](docs/project_spec.pdf).

<a name="project-structure"></a>

### Project structure

```text
.
├── data/                 Plant register, measurements, geography and reference metadata
│   └── scripts/          Python aggregation, localization checks and border preparation
├── docs/                 Project proposal and course brief
├── scripts/              Production data verification
├── tests/                Data, application logic and browser interaction tests
├── web/
│   ├── index.html        Application entry point
│   ├── vite.config.ts    Asset handling for development and production
│   ├── src/              Data, controls, plant details, translations and styles
│   │   ├── app/          Section interface, header, dialogs and asset loading
│   │   ├── sections/     Map and national sections with their own entry points and styles
│   │   ├── map/          Projection, navigation, pins and label placement
│   │   ├── charts/       Time series, chart state, plots and comparisons
│   │   └── styles/       Shared layout, theme and reusable component styles
│   └── dist/             Generated static website
└── package.json          Dependencies and project commands
```

<a name="architecture"></a>

### Architecture

1. **Prepare data offline.** [Python scripts](data/scripts/) validate inputs, build plant points and aggregate
   measurements by local calendar period. Vite reads referenced files directly from `data/`. The
   [verification script](scripts/snapshot.mjs) compares the built data files with their originals.
2. **Mount two sections.** The [application](web/src/main.ts) shares year, language, theme and dialogs.
   The [national section](web/src/sections/national/) groups hourly readings into local days and months.
3. **Render the map.** The [map module](web/src/map/map.ts) uses D3 to project geographic features into SVG paths once.
   Resizing adjusts their scale and position. Dots stay at the plant coordinates. Labels move to reduce overlap.
4. **Explore a plant.** The [plant dialog](web/src/details.ts) combines metadata, [charts](web/src/charts/) and
   references. The map stays mounted while the dialog is open.

Vite bundles the TypeScript application, CSS, D3 and IBM Plex Sans, Serif and Mono from Fontsource. The site runs on static hosting without a
backend or live data API.

<a name="data-files"></a>

### Data files

All paths below are relative to [data/](data/). The plant register and measurements share `plant_id`. Map layers use
`municipality_id` as a string to preserve leading zeroes.

| CSV file                                          | Role           | Contents                                                                       |
|---------------------------------------------------|----------------|--------------------------------------------------------------------------------|
| [plants.csv](data/plants.csv)                     | Input          | Plant identifiers, names, locations, generation types and site metadata.       |
| [exchanges.csv](data/exchanges.csv) | Input | Annual contracted imports and exports by neighbouring country in GWh. |
| [hourly.csv](data/hourly.csv)                     | Input          | Hourly average power in MW and local start times with UTC offsets.             |
| `YYYY_production_by_source.csv` | Input | National hourly average power in MW by source, with UTC and local timestamps. One file per year. |
| `YYYY_plant_hourly.csv` | Input | Historical hourly average power in MW attributed to NEK Krško and Avče. The 2025 baseline uses `hourly.csv`. |
| [national_monthly_oil.csv](data/national_monthly_oil.csv) | Input | Published monthly oil generation in GWh. |
| `reported_daily.csv`                              | Optional input | Reported energy in MWh for complete local days and the reporting source.       |
| [reported_monthly.csv](data/reported_monthly.csv) | Input          | Published monthly energy in GWh and the reporting source.                      |
| [reported_annual.csv](data/reported_annual.csv)   | Input          | Reported annual plant energy in GWh and the reporting source. Shown separately from the time series. |
| [daily.csv](data/daily.csv)                       | Generated      | Daily mean power, energy and measurement coverage.                             |
| [monthly.csv](data/monthly.csv)                   | Generated      | Monthly energy for the charts, reporting source and coverage where applicable. |

The GeoJSON files describe [plant locations](data/plants.geojson), [statistical regions](data/regions.geojson) derived from [municipalities](data/municipalities.geojson)
and [neighbouring geography](data/neighbors.geojson). The [localization dictionary](data/localization.json) holds
interface text and translated descriptions.

The browser loads the national and plant hourly files for the selected year. The national chart sums the observed
hours for each source and marks incomplete totals. It shows percentage shares only for complete periods without negative production. The monthly
chart uses the published monthly oil total where available. The 2025
hourly CSV flags oil estimates derived from ENTSO-E monthly totals. Plant
categories follow the source columns where applicable; Moste is reservoir hydro and has no separate matching national
column. The plant hourly CSV provides readings for NEK Krško and Avče.
The national chart uses the full year's values to set the vertical scale for each source and time resolution.
Changing the displayed day or date range keeps that scale.

<a name="sources-and-references"></a>

### Sources and references

Open **Data sources** in the footer for measurement sources, operating reports and map credits.
Open an individual plant for its **Plant profile** and **Location** links. The [reference catalogue](data/references.json) groups publications, operating reports and map credits.
Reports follow the selected year. The plant register records location links in `location_source` and capacity and profile links in `profile_source`.

The map opens with plants that have data for the selected year. Use **Show plants without data** to see additional locations.
Energetika Ljubljana reports Šiška rooftop solar and gas cogeneration separately, so each has its own marker.
Use **Yearly** in a plant profile to see the reported total or the sum of the 12 available monthly values.
Annual figures are never distributed across shorter periods.

The public [ELES hourly reports](https://www.eles.si/porocila-o-obratovanju) group hydro and thermal production.
[SEL’s Medvode page](https://podatki.sel.si/hidroelektrarna-medvode) shows a telemetry snapshot.
[ENTSO-E 16.1.A](https://transparency.entsoe.eu/generation/actual/perUnit) is a source for individual generating units of 100 MW or more. Its export requires an account.

<a name="electricity-and-plant-information"></a>

#### Electricity and plant information

| Source                                                               | Contribution                                                                                                                                                                                                                                              |
|----------------------------------------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Fraunhofer ISE, Energy-Charts                                        | Public generation measurements under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Processing includes filtering, reshaping and aggregation. A national category may be attributed to a plant when it has a single domestic generating site. |
| [ENTSO-E Transparency Platform](https://transparency.entsoe.eu/generation/actual/perType/generation) | Generation by production type. Monthly totals support the oil generation estimates. |
| [ELES operating reports](https://www.eles.si/porocila-o-obratovanju) | Net grid deliveries and annual contracted cross-border exchanges by country (figure 2 of the annual operating report).                                                                                                                                                                                                      |
| Plant operators                                                      | Production reports, technology descriptions, construction and operating milestones, and maintenance notices. See [operator publications](data/references.json) and [SENG’s small hydro catalogue](https://www.seng.si/sl/nase-elektrarne/male-hidroelektrarne/).                                                                               |

<a name="geography-and-attribution"></a>

#### Geography and attribution

| Source                                                                                                                                         | Contribution and licence                                                                                                                                                                                   |
|------------------------------------------------------------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| © Geodetska uprava Republike Slovenije, Register prostorskih enot                                                                              | Municipal boundaries via [stefanb/gurs-obcine](https://github.com/stefanb/gurs-obcine), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Shared edges are simplified for display. |
| [Eurostat GISCO](https://gisco-services.ec.europa.eu/distribution/v2/nuts/) | NUTS 2024 level 3 names, codes and municipal assignments by spatial overlap. |
| [Natural Earth, Admin 0 Countries](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/)                     | Public domain country outlines and coastlines, clipped and aligned to the municipal perimeter.                                                                                                             |
| [DRSV, Hidrografija](https://podatki.gov.si/dataset/hidrografija1) | Selected watercourses and hydroelectric canals, merged and simplified from the surface water line layer. Direkcija Republike Slovenije za vode, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). |
| [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via Mapcarta, Slovenian Wikipedia contributors and the DSZ AED directory | Published location references. A pin may mark a facility, dam or individual generating unit.                                                                                                               |

<a name="3-section-for-developers"></a>

## 3. Section for developers

<a name="run-locally"></a>

### Run locally

#### With Docker

Install Docker Desktop or Docker Engine with Docker Compose. From the repository root, run

```sh
docker compose up --build -d
```

Open [the local site](http://127.0.0.1:8080/). To stop it, run `docker compose down` from the same directory.

#### With Node.js and Python

Use Node.js 24 LTS with its bundled npm. The minimum supported Node.js version is 22.18.
Install Python 3.10 or later as `python3`. Python needs the Europe/Ljubljana time zone database.
Install `tzdata` if your system lacks it.

Run these commands from the repository root and open the local URL printed by Vite.

```sh
npm ci
npm run dev
```

<a name="extend-a-section"></a>

### Extend a section

Start in [sections/national/index.ts](web/src/sections/national/index.ts) for country-wide charts.
The [national loader](web/src/sections/national/data.ts) discovers files matching `data/*_production_by_source.csv`
at build time. Keep UTC timestamps unique across files and include the corresponding offset-bearing Ljubljana time.
The [source mapping](data/generation-sources.json) defines category defaults by type and overrides by plant ID.
Use an empty list for a site without a matching series. Mixed-fuel plants can match several filters without
splitting their measurements. The national section separates controls, time windows and rendering. Use the
[section interface](web/src/app/sections.ts) to mount controls and charts in the supplied root.
The returned update function runs initially and whenever the language or year changes.
Use the abort signal for cleanup. Keep styles beside the section and scope them to its root.

Use a literal path with `new URL('../../../../data/example.csv', import.meta.url)` from a section entry point.
The hourly loaders use Vite asset patterns to find yearly files. Vite includes the referenced assets in the static build.
Keep national measurements in their own loader keyed by generation source and time.

To reuse the charts, pass one year's observations to [`createSeries`](web/src/charts/series.ts). Use GWh for months,
MWh for days and MW for hours. Create one [`ChartState`](web/src/charts/model.ts) per series and keep it across
translations. [`production`](web/src/charts/production.ts) and [`comparison`](web/src/charts/comparison.ts) each
take a container and `{ state, color, tip }` and return a redraw function for resizing. The calling section supplies
any localized annotations and measurement notes. See the [plant view](web/src/details.ts) for an example.

<a name="prepare-and-extend-the-data"></a>

### Prepare and extend the data

Both `npm run dev` and `npm run build` run `npm run data:prepare` automatically. After changing inputs during
development, rerun preparation and refresh the browser.

For each new plant, add the fuel or resource, milestone, highlighted fact and supporting context to both language entries in
[localization.json](data/localization.json).

```sh
python3 data/scripts/aggregate.py
python3 data/scripts/validate_localization.py
```

- **Plants.** Add a unique plant ID, municipality ID and WGS84 longitude and latitude to the register. For a new
  generation type, define its colour, icon, illustration and translations.
- **Measurements.** Edit the [input files](#data-files). Use ISO dates and offset-bearing local timestamps. Leave
  missing values blank. Available years and resolutions come from the measurements.
- **Historical generation.** Run `python3 data/scripts/import_generation.py 2022 2023 2024 2025` to refresh the archived
  national and attributed plant series and published monthly oil totals. The command keeps the supplied 2025 hourly
  baseline. The six plants with annual-only data in 2025 have annual values for all four years. The 2022 HESS totals
  sum the operator's rounded monthly chart labels and are approximate.
- **Aggregation.** Hourly rows take precedence over a daily report for the same day. Incomplete hourly coverage leaves
  the daily total blank. Months with finer data use the observed sum, including partial coverage. Otherwise, the monthly
  report supplies the value.
- **References.** Edit [references.json](data/references.json) to change the source directory. The order of `categories`
  and their groups controls the popup. Each publication uses a `group` and `url`. Set `year` for dated sources and
  `provider` when the publication key differs from the measurement provider. Use `note` for an attribution key in the
  translation dictionary and `licence` for a related publication key. **Operating reports** lists each year with annual,
  coverage or monthly links in `provenance` or dated publications in the `reports` group. Notices come from `plants`. Add site links to the plant register.
- **Translations.** Keep keys and placeholders consistent across languages. Use `plants[plant_id]` and
  `sources[source_type]` for descriptions. Preserve official names, IDs and units.

Preparation updates `plants.geojson`, `daily.csv` and `monthly.csv` only when their contents change.
Edit the inputs to keep changes across builds. Git ignores the generated site in `web/dist/`.

<a name="refresh-the-geography"></a>

### Refresh the geography

Routine builds use the prepared boundaries. To rebuild the backdrop after changing the geography, install Shapely 2.1 or
later and download [Eurostat NUTS 3](https://gisco-services.ec.europa.eu/distribution/v2/nuts/geojson/NUTS_RG_03M_2024_4326_LEVL_3.geojson) and
the [Natural Earth country GeoJSON](https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_10m_admin_0_countries.geojson).

```sh
python3 data/scripts/prepare_regions.py /path/to/NUTS_RG_03M_2024_4326_LEVL_3.geojson
python3 data/scripts/prepare_borders.py /path/to/ne_10m_admin_0_countries.geojson
npm run data:prepare
```

To refresh the [main rivers](data/rivers.json) and [other waterways](data/waterways.json), run `python3 data/scripts/prepare_waterways.py` with
Shapely installed and internet access. This optional step queries [DRSV surface water lines](https://geohub.gov.si/ags/rest/services/DRSV/Hidrografija/MapServer/4202)
and simplifies reaches between shared junctions. A short gap at the Kneža crossing near the Jordan is joined for display. The map uses only local snapshots. It keeps river lines visible
and hides names that lack space. The plant register uses operator names, which can differ from the hydrographic map.

<a name="test-build-and-deploy"></a>

### Test, build and deploy

Run Biome, TypeScript, the Node tests and the production build.

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

Install the Chromium shell once. Playwright starts its own production preview on port 4189. Set `IOI_SCREENSHOTS=1` to
capture views in `test-results/`.

```sh
npx playwright install chromium --only-shell
npm run test:browser
```

Use `npm run preview` to inspect the build locally. Deploy the contents of `web/dist/` to a static HTTP server. Relative
asset paths support hosting in a subdirectory.
