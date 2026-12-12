#include <ArduinoJson.h>
#include <Servo.h>

const uint8_t LDR_TL = A0;
const uint8_t LDR_TR = A1;
const uint8_t LDR_BL = A2;
const uint8_t LDR_BR = A3;
const uint8_t VOLTAGE_PIN = A4;
const uint8_t BUZZER_PIN = 8;
const uint8_t HORIZONTAL_SERVO_PIN = 9;
const uint8_t VERTICAL_SERVO_PIN = 10;

const int H_MIN = 20;
const int H_MAX = 160;
const int V_MIN = 20;
const int V_MAX = 100;
const float LOW_VOLTAGE = 4.8;
const float OVER_VOLTAGE = 7.2;
const unsigned long TELEMETRY_INTERVAL_MS = 1000;
const unsigned long HEARTBEAT_INTERVAL_MS = 5000;

Servo horizontalServo;
Servo verticalServo;
int horizontalAngle = 90;
int verticalAngle = 45;
bool automaticMode = true;
bool tracking = true;
String alarmCode = "NONE";
bool buzzerActive = false;
unsigned long lastTelemetry = 0;
unsigned long lastHeartbeat = 0;

void constrainAndWrite(Servo &servo, int &angle, int value, int minimum, int maximum) {
  int constrained = constrain(value, minimum, maximum);
  if (constrained != angle) {
    servo.write(constrained);
    angle = constrained;
  }
}

void beepAlarm(int longBeep) {
  tone(BUZZER_PIN, 1800);
  delay(longBeep);
  noTone(BUZZER_PIN);
  delay(180);
}

String determineAlarm(float voltage) {
  if (voltage >= OVER_VOLTAGE) return "OVER_VOLTAGE";
  if (voltage > 0.01 && voltage <= LOW_VOLTAGE) return "LOW_VOLTAGE";
  if (analogRead(LDR_TL) < 5 && analogRead(LDR_TR) < 5 &&
      analogRead(LDR_BL) < 5 && analogRead(LDR_BR) < 5) return "LDR_MALFUNCTION";
  return "NONE";
}

void acknowledgeCommand() {
  StaticJsonDocument<192> ack;
  ack["type"] = "ack";
  ack["device_id"] = "SOLARTRACK-001";
  ack["ok"] = true;
  ack["alarm_code"] = alarmCode;
  serializeJson(ack, Serial);
  Serial.println();
}

void sendError(const char *message) {
  StaticJsonDocument<192> ack;
  ack["type"] = "ack";
  ack["device_id"] = "SOLARTRACK-001";
  ack["ok"] = false;
  ack["error"] = message;
  ack["alarm_code"] = alarmCode;
  serializeJson(ack, Serial);
  Serial.println();
}

void sendTelemetry() {
  StaticJsonDocument<512> doc;
  doc["type"] = "telemetry";
  doc["device_id"] = "SOLARTRACK-001";
  doc["mode"] = automaticMode ? "automatic" : "manual";
  doc["tracking"] = tracking;
  JsonObject ldr = doc.createNestedObject("ldr");
  ldr["top_left"] = analogRead(LDR_TL);
  ldr["top_right"] = analogRead(LDR_TR);
  ldr["bottom_left"] = analogRead(LDR_BL);
  ldr["bottom_right"] = analogRead(LDR_BR);
  doc["horizontal_angle"] = horizontalAngle;
  doc["vertical_angle"] = verticalAngle;

  float voltage = analogRead(VOLTAGE_PIN) * (5.0 / 1023.0) * 2.0;
  doc["solar_voltage"] = round(voltage * 100.0) / 100.0;
  doc["solar_current"] = nullptr;
  doc["solar_power"] = nullptr;
  doc["light_intensity_lux"] = nullptr;
  doc["temperature"] = nullptr;
  doc["buzzer_active"] = buzzerActive;
  doc["alarm_code"] = alarmCode;
  serializeJson(doc, Serial);
  Serial.println();
}

void sendHeartbeat() {
  StaticJsonDocument<128> doc;
  doc["type"] = "heartbeat";
  doc["device_id"] = "SOLARTRACK-001";
  doc["alarm_code"] = alarmCode;
  serializeJson(doc, Serial);
  Serial.println();
}

void processCommand(String line) {
  StaticJsonDocument<256> doc;
  DeserializationError error = deserializeJson(doc, line);
  if (error) {
    sendError("INVALID_JSON");
    return;
  }
  if (doc["type"] != "command") {
    sendError("INVALID_TYPE");
    return;
  }
  const char *command = doc["command"];
  if (!command) {
    sendError("MISSING_COMMAND");
    return;
  }

  if (strcmp(command, "START_AUTO") == 0) {
    automaticMode = true;
    tracking = true;
  } else if (strcmp(command, "STOP") == 0) {
    tracking = false;
  } else if (strcmp(command, "SET_MODE") == 0) {
    const char *mode = doc["mode"];
    if (!mode || (strcmp(mode, "automatic") != 0 && strcmp(mode, "manual") != 0)) {
      sendError("INVALID_MODE");
      return;
    }
    automaticMode = strcmp(mode, "automatic") == 0;
    tracking = automaticMode;
  } else if (strcmp(command, "CENTER") == 0) {
    if (automaticMode) { sendError("MANUAL_MODE_REQUIRED"); return; }
    constrainAndWrite(horizontalServo, horizontalAngle, 90, H_MIN, H_MAX);
    constrainAndWrite(verticalServo, verticalAngle, 45, V_MIN, V_MAX);
  } else if (strcmp(command, "MOVE") == 0) {
    if (automaticMode) { sendError("MANUAL_MODE_REQUIRED"); return; }
    const char *direction = doc["direction"];
    if (!direction) { sendError("MISSING_DIRECTION"); return; }
    if (strcmp(direction, "left") == 0) constrainAndWrite(horizontalServo, horizontalAngle, horizontalAngle - 5, H_MIN, H_MAX);
    else if (strcmp(direction, "right") == 0) constrainAndWrite(horizontalServo, horizontalAngle, horizontalAngle + 5, H_MIN, H_MAX);
    else if (strcmp(direction, "up") == 0) constrainAndWrite(verticalServo, verticalAngle, verticalAngle + 5, V_MIN, V_MAX);
    else if (strcmp(direction, "down") == 0) constrainAndWrite(verticalServo, verticalAngle, verticalAngle - 5, V_MIN, V_MAX);
    else { sendError("INVALID_DIRECTION"); return; }
  } else if (strcmp(command, "SET_ANGLE") == 0) {
    if (automaticMode) { sendError("MANUAL_MODE_REQUIRED"); return; }
    const char *axis = doc["axis"];
    int angle = doc["angle"] | -1;
    if (!axis) { sendError("MISSING_AXIS"); return; }
    if (strcmp(axis, "horizontal") == 0) constrainAndWrite(horizontalServo, horizontalAngle, angle, H_MIN, H_MAX);
    else if (strcmp(axis, "vertical") == 0) constrainAndWrite(verticalServo, verticalAngle, angle, V_MIN, V_MAX);
    else { sendError("INVALID_AXIS"); return; }
  } else if (strcmp(command, "ACKNOWLEDGE_ALARM") == 0) {
    buzzerActive = false;
    noTone(BUZZER_PIN);
  } else {
    sendError("UNKNOWN_COMMAND");
    return;
  }
  acknowledgeCommand();
}

void trackAutomatically() {
  int tl = analogRead(LDR_TL);
  int tr = analogRead(LDR_TR);
  int bl = analogRead(LDR_BL);
  int br = analogRead(LDR_BR);
  int avgTop = (tl + tr) / 2;
  int avgBottom = (bl + br) / 2;
  int avgLeft = (tl + bl) / 2;
  int avgRight = (tr + br) / 2;

  if (abs(avgTop - avgBottom) > 30) {
    constrainAndWrite(verticalServo, verticalAngle, verticalAngle + (avgTop > avgBottom ? 2 : -2), V_MIN, V_MAX);
  }
  if (abs(avgLeft - avgRight) > 30) {
    constrainAndWrite(horizontalServo, horizontalAngle, horizontalAngle + (avgRight > avgLeft ? 2 : -2), H_MIN, H_MAX);
  }
}

void setup() {
  Serial.begin(9600);
  pinMode(BUZZER_PIN, OUTPUT);
  horizontalServo.attach(HORIZONTAL_SERVO_PIN);
  verticalServo.attach(VERTICAL_SERVO_PIN);
  constrainAndWrite(horizontalServo, horizontalAngle, 90, H_MIN, H_MAX);
  constrainAndWrite(verticalServo, verticalAngle, 45, V_MIN, V_MAX);
  acknowledgeCommand();
}

void loop() {
  if (Serial.available()) {
    String line = Serial.readStringUntil('\n');
    line.trim();
    if (line.length()) processCommand(line);
  }

  float voltage = analogRead(VOLTAGE_PIN) * (5.0 / 1023.0) * 2.0;
  alarmCode = determineAlarm(voltage);
  buzzerActive = alarmCode != "NONE";

  if (buzzerActive) {
    if (alarmCode == "OVER_VOLTAGE") beepAlarm(100);
    else beepAlarm(500);
  }
  if (automaticMode && tracking) trackAutomatically();

  unsigned long now = millis();
  if (now - lastTelemetry >= TELEMETRY_INTERVAL_MS) {
    lastTelemetry = now;
    sendTelemetry();
  }
  if (now - lastHeartbeat >= HEARTBEAT_INTERVAL_MS) {
    lastHeartbeat = now;
    sendHeartbeat();
  }
}
