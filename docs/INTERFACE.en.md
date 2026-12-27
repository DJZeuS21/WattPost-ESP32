# WattPost interface

[← Project overview](../README.en.md) · [Українська](INTERFACE.md) · **English** · [Installation](INSTALLATION.en.md)

These browser captures show the **V20.0.20** local interface with one simulated 16S, 280 Ah LiFePO₄ battery at different times of day. The device name includes `DEMO`.

## Pulse while charging

At 13:10 the battery is taking in 2.4 kW at 81% charge. The green line leads into the battery. The chart below shows power over the last 24 hours, with totals for energy received and delivered.

![Pulse charging at 2.4 kW](screenshots/en/dashboard-charging.png)

## Idle

At 16:30 the load has just disconnected. The panel reads 0 W. The green fill and 98% reading still show how much charge is left.

![Idle battery at 98% and 0 W](screenshots/en/dashboard-idle.png)

## Pulse under load

By 20:00 the battery is supplying 600 W, with 75% or 210 Ah left. The minus sign and the direction of the animation indicate discharge.

Farther down, compare sensor temperatures and see how far each cell voltage sits above or below the median. The spread chart tracks the gap between the highest and lowest cell voltages.

![Full Pulse dashboard with power, sensor temperatures and voltage spread across 16 cells](screenshots/en/dashboard-full.png)

## Classic

Choose **Classic** at the top of the **Dashboard** tab for separate charge and discharge charts. This view shows the same evening readings. Your browser remembers the selection.

![Classic dashboard with separate charge and discharge charts](screenshots/en/dashboard-classic.png)

## On a phone

<table>
  <tr><th>Pulse dashboard</th><th>24-hour history</th></tr>
  <tr>
    <td valign="top"><img src="screenshots/en/dashboard-mobile.png" alt="Mobile Pulse dashboard during discharge" width="300"></td>
    <td valign="top"><img src="screenshots/en/history-mobile.png" alt="Daily totals, power and charge level on a phone" width="300"></td>
  </tr>
</table>

Both previews use a 390-pixel viewport. Scroll down in the app for the remaining charts and tables.

## A day in History

From 20:00 on 23 October to 20:00 on 24 October, Kyiv time, the battery received about 9.3 kWh and delivered 9.1 kWh. Charge ranged from 36% to 98%. The detail chart shows voltage dipping under the morning load and rising during daytime charging.

![24-hour history with pack voltage detail and hourly load profile](screenshots/en/history.png)

The ten-minute averages can smooth short peaks. The daily table and hourly heatmap also include earlier days.

## A week of cell voltage spread

![Seven days of charge and discharge cycles with cell voltage spread](screenshots/en/history-week.png)

The weekly chart contains 1,009 points. Compare cell voltage spread under load with the spread near the end of charging.

## MOSFET temperature

![Power switch temperature over the same 24 hours](screenshots/en/history-temperature.png)

In this example, the power switches warm up during current peaks and cool gradually as the load drops.

## JK BMS settings

![Capacity, protection, balancing and temperature limits](screenshots/en/bms-settings.png)

The serial number and all 53 parameter values are fictional. Do not use them as setup recommendations. On supported models, the local interface lets you review changes before writing and verify the result by reading the values back. BMS settings are read-only in the Cloud.

## First setup

![Welcome screen in the WattPost V20.0.20 setup wizard](screenshots/en/first-setup.png)

[Connect Wi-Fi and a JK BMS](INSTALLATION.en.md) · [Reproduce these screenshots](demo/README.md)
