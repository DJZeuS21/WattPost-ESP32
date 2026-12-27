# WattPost

[Українська](README.md) · **English** · [V20.0.20](https://github.com/DJZeuS21/WattPost-ESP32/releases/tag/V20.0.20) · [Installation](docs/INSTALLATION.en.md) · [Gallery](docs/INTERFACE.en.md) · [Build from source](esp32_monitor/README.md)

WattPost turns an **ESP32** into a battery monitor for a **JK BMS**. The ESP32 reads the BMS over Bluetooth LE. Open the dashboard over Wi-Fi on a computer or phone to see whether the battery is charging, discharging or idle, and how much power is flowing.

Local monitoring and up to 14 days of history work offline without an account. To check your battery away from home, you can connect [WattPost Cloud](https://wattpost.pp.ua).

<a href="docs/screenshots/en/dashboard-full.png">
  <picture>
    <source media="(max-width: 640px)" srcset="docs/screenshots/en/dashboard-mobile.png">
    <img src="docs/screenshots/en/dashboard.png" alt="Pulse dashboard showing a 600 W discharge at 75% charge, with 210 Ah left and a 24-hour power chart">
  </picture>
</a>

*Pulse at 20:00. The battery is supplying 600 W with 75% remaining. [See it charging at 2.4 kW](docs/screenshots/en/dashboard-charging.png) or [open the full dashboard](docs/screenshots/en/dashboard-full.png).*

All screenshots use the working interface with synthetic data for a 16S, 280 Ah LiFePO₄ battery marked `DEMO`.

## Two dashboard layouts

**Pulse** is the default. The animated line shows the direction of energy flow. When the battery is idle, the fill still indicates its charge level. The 24-hour chart shows energy received and delivered, with charging above zero in green and discharging below zero in purple.

Choose **[Classic](docs/screenshots/en/dashboard-classic.png)** in the top bar for separate charging and discharging charts. The browser remembers your layout and language (Ukrainian or English).

## What you can check

- **Battery and cells.** Read voltage, current, remaining capacity and estimated time to full or empty. Compare individual cell voltages with the median and track the spread between the highest and lowest cells.
- **Temperatures.** Compare current, minimum and maximum readings for each available sensor over 24 hours.
- **History.** The ESP32 stores ten-minute averages in flash across restarts. Explore daily energy totals, zoomable charts and hourly load patterns for up to 14 days.
- **JK BMS.** Check Bluetooth signal strength in Device Settings. On supported models, review eligible local settings before writing them and verify the values read back from the BMS. Cloud access to BMS settings is read-only.

[![24-hour History with morning demand peaks, daytime charging and evening discharge](docs/screenshots/en/history-overview.png)](docs/screenshots/en/history.png)

[Explore the phone layout, weekly charts, temperatures and BMS settings →](docs/INTERFACE.en.md)

## What You Need

- **Classic ESP32 with at least 4 MB Flash:** for example, an ESP32-WROOM-32 / ESP32-WROOM-32D DevKit with USB. You also need a USB data cable and a standard 5 V USB power supply. This build uses only the first 4 MB of Flash; specific boards with 8/16 MB have not yet been tested. ESP32-C3 and ESP32-S3 require separate builds and are not currently supported.
- **Battery with a compatible JK BMS and Bluetooth LE.** Bluetooth alone does not guarantee compatibility; the model and protocol matter. The screenshots are illustrative and do not constitute a list of tested models.
- **2.4 GHz Wi-Fi** and a computer for the initial USB installation.

No wired connection to the BMS is needed to read telemetry. Release the BMS Bluetooth connection before connecting the ESP32: the JK phone app may be keeping it occupied.

> [!WARNING]
> WattPost provides monitoring and does not replace JK BMS protection. Never connect ESP32 pins directly to the battery power terminals.

## Installation and First Start

1. For a new board, download [**WattPost-ESP32-full.bin**](https://github.com/DJZeuS21/WattPost-ESP32/releases/latest/download/WattPost-ESP32-full.bin) from the [latest release](https://github.com/DJZeuS21/WattPost-ESP32/releases/latest).
2. Write the full image over USB at address **`0x0`**, following the [step-by-step guide](docs/INSTALLATION.en.md). You do not need to build the source code.
3. Join **`WattPost-XXXX`** Wi-Fi with password **`12345678`** and open **http://192.168.4.1/**. Select your home network and JK BMS in the setup wizard; you can add the BMS later.
4. Rejoin your home Wi-Fi and open **http://bms.local/** or the ESP32 IP address.

If the device cannot be found or readings are missing, see [troubleshooting](docs/INSTALLATION.en.md#8-troubleshooting).

## How It Works

<picture>
  <source media="(max-width: 640px)" srcset="docs/diagrams/how-it-works-en-mobile.svg">
  <img src="docs/diagrams/how-it-works-en.svg" alt="How WattPost works: JK BMS — Bluetooth LE — ESP32 — Wi-Fi — browser" width="1200">
</picture>

1. **JK BMS** continuously monitors battery cells and provides telemetry to a connected device over Bluetooth Low Energy (BLE).
2. **ESP32** running WattPost firmware connects wirelessly to the BMS, parses telemetry frames, and records local history. ESP32 does not need a wired connection to the battery terminals to read BMS telemetry.
3. **Local Web Interface** is available from a phone or computer on the same network at `http://bms.local/` (or the ESP32 IP address).

## Local and Cloud Access

| Feature | Local Mode (WattPost Local) | Cloud Access (WattPost Cloud) |
|:---:|:---:|:---:|
| **Access URL** | `http://bms.local/` or local IP | [wattpost.pp.ua](https://wattpost.pp.ua) |
| **Account / Sign-up** | **Not required** | Free account |
| **Internet Connection**| **Not required** (works offline) | Required for remote viewing |
| **Privacy** | Telemetry stays local unless you enable Cloud sync | Sent to WattPost Cloud |
| **Remote Access** | Local Wi-Fi network only | Anywhere in the world over the internet |
| **Multiple Batteries** | Accessed per ESP32 device | Multiple ESP32 devices in one account |
| **Firmware Updates** | Via connected WattPost Cloud | Automatic or manual signed OTA updates |

> [!NOTE]
> The local web interface is fully functional and completely autonomous. Connecting to WattPost Cloud is **entirely optional**. If the Cloud or internet connection is unavailable, the ESP32 continues reading BMS metrics and recording history locally.

## Firmware Updates

Already running WattPost? Use the **signed OTA update** through WattPost Cloud to keep your settings and history. If your device already shows `V20.0.20`, this GitHub release contains the same firmware.

The full USB installer is for first setup. It overwrites saved configuration. The ESP32 checks the OTA signature and can return to the previous firmware partition if the new version fails startup validation.

## Source Code & Local Build

The firmware and local web interface source code are located in [`esp32_monitor/`](esp32_monitor/).
- Built using the official **ESP-IDF 5.5.5** toolchain.
- Build instructions are available in [`esp32_monitor/README.md`](esp32_monitor/README.md).
- The WattPost Cloud backend is a proprietary service and is not part of this repository.
- Verification checksums and build provenance for the official release binary are documented in [Release Provenance](docs/RELEASE_PROVENANCE.md).

## License & Permitted Use

WattPost is distributed under the **[Apache 2.0 with Commons Clause](LICENSE)** license.

This is a **source-available** license, not OSI-defined Open Source:
- **Free for Personal and Internal Business Use**: You are free to use WattPost at home, in an office, shop, or within any business to monitor your own batteries; study and modify the source code; and share it free of charge.
- **Selling WattPost is Prohibited**: You may not resell the firmware, sell WattPost as a paid product or service, or sell pre-flashed commercial hardware based on WattPost without a separate commercial agreement from the rightsholder.

Third-party libraries and components retain their respective original licenses (see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
