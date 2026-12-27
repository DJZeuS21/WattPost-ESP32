# Documentation screenshots

These fixtures exist only to document the local WattPost interface. They do not
simulate the full firmware, connect to hardware, or provide a public demo service.

## Source and capture

The host serves the unchanged `esp32_monitor/web/` files and reads
`esp32_monitor/VERSION`. It resolves the version placeholder in the HTML
and serves the local transport at `/js/transport.js`.

Playwright runs Chromium in Ukrainian and English with the Europe/Kyiv time
zone. The desktop viewport is 1440 pixels wide, the phone viewport is 390
and First Setup uses 1200. The device scale factor is 1. The script clicks
the real navigation, Pulse and Classic controls, chart selectors and settings
search. It waits for the history, fonts and animations before capturing.
Dashboard previews end at card boundaries. History, BMS settings and the full
Pulse panel include the entire page.

The capture browser selects a read-only fixture with `X-Demo-Snapshot`.
Only the wall clock is fixed. Timers, rendering and polling run normally.
All data comes through the same local API paths as on a device. Each snapshot
gets a separate history context and excludes later samples.

| Snapshot | Kyiv time on 24 October 2026 | Scenario |
| --- | --- | --- |
| `charge` | 13:10 | 81% at 2.4 kW input |
| `idle` | 16:30 | 98% at 0 W just after the load disconnects |
| `discharge` (default) | 20:00 | 75% at 600 W output |
| `setup` | 20:00 | New device awaiting Wi-Fi setup |

[The capture report](capture-report.json) records the source commit, web tree,
browser version, dimensions, timestamps and chart checks for both languages.
The source commit predates the documentation commit. The web tree identifies
the UI independently of later documentation changes.

## Synthetic battery model

`telemetry.py` generates 2017 records spanning 14 days, including both endpoints,
with a fixed random seed (`24102026`). It integrates current every minute, then
averages ten-minute buckets, matching the firmware history cadence. The initial
bucket includes the preceding nine minutes. This is a simplified illustrative
model, not a battery performance prediction or a configuration guide.

| Quantity | Relationship |
| --- | --- |
| Net power | Simulated solar production minus household demand |
| Demand | Base load, compressor cycles, morning/evening appliance peaks and small variations |
| Solar production | Daylight envelope, daily weather factors and sustained cloud dips |
| Charge control | Reduced surplus near 98.5% charge; reduced draw near the reserve floor |
| Current and voltage | Solve `P = I × (Voc + I × R)` with positive current for charging and `R = 0.012 Ω` |
| State of charge | Integrate current against 280 Ah, with 99.5% charge efficiency |
| Cells | Pack voltage divided among 16 cells with fixed deviations and small sensor noise |
| Temperatures | First-order thermal response to ambient temperature and current squared; battery response is slower than MOSFET response |

The stored SOC is rounded to whole percent, current to 0.1 A, cell voltages to
1 mV and temperatures to 0.1 °C. Pack voltage is the sum of rounded cell voltages.
WattPost calculates power and energy from the readings. Live data uses the
last available history sample. In the idle scenario only, the live current
drops to zero while the prior ten-minute average remains in history. The settings fixture specifies all 53
parameters explicitly, with a `DEMO` device name and invented serial number.

`validate()` checks timestamps, cadence, topology, voltage sums, SOC bounds and
changes, plausible cell voltages and battery temperatures, charge/discharge
coverage and agreement between live and historical readings. Browser checks
cover 24-hour, seven-day and 14-day loading, settings search, populated rows,
chart data, console errors and horizontal overflow.

## Reproduce locally

Prerequisites: Python 3.10+, Node.js and Playwright with Chromium installed. No
ESP32, BMS, account, internet API or firmware build is needed. These developer
commands are separate from the [user installation guide](../INSTALLATION.en.md).

1. Start the documentation host from the repository root:

   ```sh
   python3 docs/demo/serve.py
   ```

2. In a second terminal, run the capture script. If Playwright is installed
   globally, make it available to Node with `NODE_PATH`.

   ```sh
   WATTPOST_SCREENSHOT_DIR="$(mktemp -d)"
   export WATTPOST_SCREENSHOT_DIR
   NODE_PATH="$(npm root -g)" node docs/demo/capture.cjs
   echo "$WATTPOST_SCREENSHOT_DIR"
   ```

   The temporary directory contains Ukrainian PNGs at the top level and
   English PNGs in `en/`. Copy the reviewed images to `docs/screenshots/`,
   preserving those paths. Copy `capture-report.json` to `docs/demo/`.

3. Inspect all PNGs at their original size and at README display width. Review
   `capture-report.json`; an error or missing required data makes capture fail.
   Run `python3 docs/demo/telemetry.py` to check the model without a browser.

The host binds only to `127.0.0.1:8765`. It supports only GET, never proxies API
requests, and returns 404 for API routes without fixtures. The capture browser
blocks requests to other origins and all non-GET requests. It therefore cannot
read a real BMS or change a device setting. Stop the host after capturing.

Keep this document, the generator and captions in both gallery languages aligned
when changing the scenario, capture dimensions, validation or source UI. Do not
edit firmware or production UI to improve documentation screenshots.
