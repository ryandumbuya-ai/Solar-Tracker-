# SOLARTRACK

SOLARTRACK is a React and TypeScript solar-tracker monitoring dashboard with real browser Web Serial support for Arduino Uno and a future-ready ESP32 HTTP integration path.

## Run locally

```bash
export PATH="$HOME/.local/node/bin:$PATH"
npm install
npm run dev
```

Open the Vite URL in Chrome or Edge. Web Serial requires HTTPS or `localhost`.

## Arduino Uno setup

Install the **ArduinoJson** library through the Arduino IDE Library Manager.

1. Open `firmware/SolarTrackUno/SolarTrackUno.ino`.
2. Select **Arduino Uno** and its serial port.
3. Upload using **9600 baud**.
4. Open **Device Connection** in the dashboard.
5. Select **9600** and choose **Connect Arduino**.

Default hardware pins:

| Function | Pin |
|---|---|
| LDR top-left | A0 |
| LDR top-right | A1 |
| LDR bottom-left | A2 |
| LDR bottom-right | A3 |
| Voltage sensor | A4 |
| Buzzer | D8 |
| Horizontal servo | D9 |
| Vertical servo | D10 |

## Serial protocol

All serial messages are JSON objects terminated by `\n`. Telemetry is sent every second and heartbeat every five seconds.

```json
{"type":"telemetry","device_id":"SOLARTRACK-001","mode":"automatic","tracking":true,"ldr":{"top_left":520,"top_right":490,"bottom_left":550,"bottom_right":510},"horizontal_angle":90,"vertical_angle":45,"solar_voltage":5.2,"solar_current":null,"solar_power":null,"light_intensity_lux":null,"temperature":null,"buzzer_active":false,"alarm_code":"NONE"}
```

Supported commands include `START_AUTO`, `STOP`, `SET_MODE`, `MOVE`, `CENTER`, `ACKNOWLEDGE_ALARM`, and `SET_ANGLE`. The firmware validates JSON and command values and enforces servo limits.

## Wi-Fi and ESP32

Wi-Fi remains unavailable until a real ESP32-compatible REST device is configured. ESP32 endpoints should use authenticated `GET /api/status` and `POST /api/command` requests. USB and Wi-Fi must never control the tracker simultaneously.
