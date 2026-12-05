rst:0x1 (POWERON_RESET),boot:0x12 (SPI_FAST_FLASH_BOOT)
configsip: 0, SPIWP:0xee
clk_drv:0x00,q_drv:0x00,d_drv:0x00,cs0_drv:0x00,hd_drv:0x00,wp_drv:0x00
mode:DIO, clock div:2
load:0x3fff0030,len:1184
load:0x40078000,len:13232
load:0x40080400,len:3028
entry 0x400805e4

==========================================
  Achaemenid IoT Node - Modular Async
==========================================
[INFO]::[firmware/src/setup/SystemSetup.cpp:49]:[Health] Boot diagnostics: resetReason=pow
[INFO]::[firmware/src/setup/SystemSetup.cpp:67]:[Health] Task Watchdog armed (15s timeout)
[INFO]::[firmware/src/main.cpp:103]:[System] Hardware timer started at 1ms resolution.
[INFO]::[firmware/src/setup/NetworkStorage.cpp:246]:[NetworkStorage] Stored WiFi network 1
[INFO]::[firmware/src/setup/NetworkStorage.cpp:246]:[NetworkStorage] Stored WiFi network 2
[INFO]::[firmware/src/setup/NetworkStorage.cpp:293]:[NetworkStorage] Stored MQTT Config - 
[INFO]::[firmware/src/setup/NetworkStorage.cpp:304]:[NetworkStorage] Loaded 2 WiFi network
[INFO]::[firmware/src/main.cpp:117]:[System] Found 2 saved WiFi networks in NVS
[INFO]::[firmware/src/main.cpp:129]:[System] Restored MQTT settings from NVS (Host: broker
[INFO]::[firmware/src/main.cpp:137]:[System] Setup completed. Starting Async Boot Sequence
[INFO]::[lib/AchaemenidBootManager/src/BootManager.cpp:847]:[Boot] Booting up... Loading c
[NodeStorage] Loaded 0 auxiliary ESP node(s) from active NVS bank b
========= Aux Node Manager =========
  Registered nodes: 0 / 16
====================================
[SegStorage] Loaded 3 segments with rules from active NVS bank a
[INFO]::[lib/PinManager/src/core/PinManager_Setup.cpp:132]:[PinManager] Added segment 'gpi
[INFO]::[lib/PinManager/src/state/PinStateManager.cpp:57]:[PinManager] Pin 2 -> OFF
[INFO]::[lib/ConfigApplier/ConfigApplier.cpp:45]:[ConfigApplier] Pin 2 registered (id=gpio
[INFO]::[lib/PinManager/src/core/PinManager_Setup.cpp:123]:[PinManager] Added segment 'gpi
[INFO]::[lib/ConfigApplier/ConfigApplier.cpp:37]:[ConfigApplier] Pin 23 registered (id=gpi
[INFO]::[lib/PinManager/src/core/PinManager_Setup.cpp:129]:[PinManager] Added segment 'gpi0 ranges=1)
[INFO]::[lib/ConfigApplier/ConfigApplier.cpp:41]:[ConfigApplier] Pin 32 registered (id=gpi
[INFO]::[lib/ConfigApplier/ConfigApplier.cpp:80]:[ConfigApplier] Applied 3 segments.
========= Pin Manager Status =========
  Active pins: 3 / 48
[INFO]::[firmware/src/setup/NetworkStorage.cpp:218]:Network configuration saved to NVS (Preferences)  
[INFO]::[lib/AchaemenidBootManager/src/BootManager.cpp:912]:[BootManager] Starting WiFi connection (mDNS hostname: finalboss.local)...
[INFO]::[lib/AchaemenidNetwork/AchaemenidNetwork.cpp:23]:[AchaemenidNetwork] Async connection to added SSIDs...
[INFO]::[firmware/src/main.cpp:156]:[Loop] Callbacks pre-cached.
[WARNING]::[firmware/src/setup/ESP32WiFiAdapter.h:29]:[WiFi] STA disconnected (reason=15)
[ 10794][E][WiFiMulti.cpp:301] run(): [WIFI] Connecting Failed (6).
[WARNING]::[firmware/src/setup/ESP32WiFiAdapter.h:29]:[WiFi] STA disconnected (reason=8)
[ 17650][E][WiFiMulti.cpp:305] run(): [WIFI] no matching wifi found!
[WARNING]::[firmware/src/setup/ESP32WiFiAdapter.h:29]:[WiFi] STA disconnected (reason=15)
[ 27091][E][WiFiMulti.cpp:301] run(): [WIFI] Connecting Failed (6).
[WARNING]::[lib/AchaemenidBootManager/src/BootManager.cpp:196]:[Boot] Saved WiFi networks failed. Starting Captive Portal provisioning AP.
[WARNING]::[firmware/src/setup/ESP32WiFiAdapter.h:29]:[WiFi] STA disconnected (reason=8)

========== HOME-CONTROL ACCESS POINT ==========
[AP] SSID: ESP
[AP] Password: 12345678
[AP] IP Address: 192.168.4.1
[AP] WebSocket: ws://192.168.4.1:81
[AP] Setup Portal: http://192.168.4.1/
================================================

[WARNING]::[firmware/src/setup/ESP32WiFiAdapter.h:29]:[WiFi] STA disconnected (reason=15)
[236153][E][WiFiMulti.cpp:301] run(): [WIFI] Connecting Failed (6).
[WARNING]::[lib/AchaemenidBootManager/src/BootManager.cpp:196]:[Boot] Saved WiFi networks failed. Starting Captive Portal provisioning AP.
[WARNING]::[firmware/src/setup/ESP32WiFiAdapter.h:29]:[WiFi] STA disconnected (reason=8)

========== HOME-CONTROL ACCESS POINT ==========
[AP] SSID: ESP
[AP] Password: 12345678
[AP] IP Address: 192.168.4.1
[AP] WebSocket: ws://192.168.4.1:81
[AP] Setup Portal: http://192.168.4.1/
================================================

[INFO]::[lib/AchaemenidBootManager/src/BootManager.cpp:112]:[mDNS] ESP-IDF responder active at http://finalboss.local/ (AP mode)
[INFO]::[lib/AchaemenidBootManager/src/BootManager.cpp:774]:[Provisioning] Access point 'ESP' started. Captive Portal active at http://finalboss.local/ (192.168.4.1)