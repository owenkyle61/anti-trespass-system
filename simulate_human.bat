@echo off
REM Simulate a human detection event and send to MQTT broker
set MOSQUITTO="C:\Program Files\mosquitto\mosquitto_pub.exe"
set PAYLOAD="C:\Users\owenk\acoustic-system\web_with_timer\simulate_event.json"
%MOSQUITTO% -h localhost -p 1883 -t "esp32/status" -f %PAYLOAD%
echo Published human detection event to esp32/status
pause
