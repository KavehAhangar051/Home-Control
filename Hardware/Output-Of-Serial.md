ESP-ROM:esp32s3-20210327
Build:Mar 27 2021
rst:0xc (RTC_SW_CPU_RST),boot:0x2b (SPI_FAST_FLASH_BOOT)
Saved PC:0x4208f5b8
SPIWP:0xee
mode:DIO, clock div:1
load:0x3fce2820,len:0x1220
load:0x403c8700,len:0xf08
load:0x403cb700,len:0x3148
entry 0x403c8908
I (29) boot: ESP-IDF 6.1.1 2nd stage bootloader
I (29) boot: compile time Dec 26 2026 22:34:40
I (29) boot: chip revision: v0.2
I (30) qio_mode: Enabling default flash chip QIO
I (33) boot.esp32s3: Boot SPI Speed : 80MHz
I (37) boot.esp32s3: SPI Mode       : QIO
I (41) boot.esp32s3: SPI Flash Size : 16MB
I (45) boot: Partition Table:
I (48) boot: ## Label            Usage          Type ST Offset   Length
I (54) boot:  0 nvs              WiFi data        01 02 00009000 00005000
I (60) boot:  1 otadata          OTA data         01 00 0000e000 00002000
I (67) boot:  2 app0             OTA app          00 10 00010000 00640000
I (73) boot:  3 app1             OTA app          00 11 00650000 00640000
I (80) boot:  4 spiffs           Unknown data     01 82 00c90000 00360000
I (86) boot:  5 coredump         Unknown data     01 03 00ff0000 00010000
I (93) esp_image: segment 0: paddr=00010020 vaddr=3c140020 size=37840h (227392) map
I (136) esp_image: segment 1: paddr=00047868 vaddr=3fca8e00 size=05b8ch ( 23436) load
I (140) esp_image: segment 2: paddr=0004d3fc vaddr=40378000 size=02c1ch ( 11292) load
I (143) esp_image: segment 3: paddr=00050020 vaddr=42000020 size=13e4c8h (1303752) map
I (350) esp_image: segment 4: paddr=0018e4f0 vaddr=4037ac1c size=1e178h (123256) load
I (375) esp_image: segment 5: paddr=001ac670 vaddr=50000000 size=00024h (    36) load
I (389) boot: Loaded app from partition at offset 0x10000
W (394) flash HPM: HPM mode is optional feature that depends on flash model. Read Docs First!
W (395) flash HPM: HPM mode with DC adjustment is disabled. Some flash models may not be supported. Read Docs First!
W (402) flash HPM: High performance mode of this flash model hasn't been supported.
I (409) MSPI Timing: Enter flash timing tuning
I (414) octal_psram: vendor id    : 0x0d (AP)
I (417) octal_psram: dev id       : 0x02 (generation 3)
I (422) octal_psram: density      : 0x03 (64 Mbit)
I (427) octal_psram: good-die     : 0x01 (Pass)
I (431) octal_psram: Latency      : 0x01 (Fixed)
I (435) octal_psram: VCC          : 0x01 (3V)
I (439) octal_psram: SRF          : 0x01 (Fast Refresh)
I (444) octal_psram: BurstType    : 0x01 (Hybrid Wrap)
I (449) octal_psram: BurstLen     : 0x01 (32 Byte)
I (454) octal_psram: Readlatency  : 0x02 (10 cycles@Fixed)
I (459) octal_psram: DriveStrength: 0x00 (1/1)
I (463) MSPI Timing: Enter psram timing tuning
W MSPI Timing: freq scan tuning fail, best point is fallen back to index 2
I (474) esp_psram: Found 8MB PSRAM device
I (478) esp_psram: Speed: 120MHz
I (492) mmu_psram: Read only data copied and mapped to SPIRAM
I (562) mmu_psram: Instructions copied and mapped to SPIRAM
I (562) cpu_start: Multicore app
I (729) esp_psram: SPI SRAM memory test OK
I (737) cpu_start: GPIO 44 and 43 are used as console UART I/O pins
I (738) cpu_start: Pro cpu start user code
I (738) cpu_start: cpu freq: 240000000 Hz
I (740) app_init: Application information:
I (743) app_init: Project name:     AchaemenidIoTNode
I (748) app_init: App version:      c6828b2-dirty
I (753) app_init: Compile time:     Dec 26 2026 22:31:24
I (758) app_init: ELF file SHA256:  d102b4d25...
I (762) app_init: ESP-IDF:          6.1.1
I (766) efuse_init: Min chip rev:     v0.0
I (769) efuse_init: Max chip rev:     v0.99 
I (773) efuse_init: Chip rev:         v0.2
I (777) heap_init: Initializing. RAM available for dynamic allocation:
I (784) heap_init: At 3FCC3040 len 000266D0 (153 KiB): RAM
I (789) heap_init: At 3FCE9710 len 00005724 (21 KiB): RAM
I (794) heap_init: At 600FE000 len 00001FE8 (7 KiB): RTCRAM
I (799) esp_psram: Adding pool of 6656K of PSRAM memory to heap allocator
I (806) esp_psram: Adding pool of 33K of PSRAM memory gap generated due to end address alignment of drom to the heap allocator
I (817) spi_flash: detected chip: boya
I (820) spi_flash: flash io: qio
I (824) sleep_gpio: Configure to isolate all GPIO pins in sleep state
I (830) sleep_gpio: Enable automatic switching of GPIO sleep configuration
I (836) coexist: coex firmware version: eec362d
I (840) coexist: coexist rom version e7ae62f
I (845) main_task: Started on CPU0
I (850) esp_psram: Reserving pool of 32K of internal memory for DMA/internal allocations
I (856) main_task: Calling app_main()
I (80
==========================================I (1874) BLE_INIT: BT controller compile version [51d9dfd]
I (1874) BLE_INIT: Using main XTAL as clock source
I (1875) BLE_INIT: Feature Config, ADV:1, BLE_50:1, DTM:0, SCAN:0, CCA:0, SMP:1, CONNECT:0
I (1884) BLE_INIT: Bluetooth MAC: 7c:e8:b1:aa:d5:4a
I (1888) phy_init: phy_version 712,87e8c20e,Apr 13 2026,18:51:10

  Achaemenid IoT Node - Modular Async     
==========================================
[INFO]::[lib/AchaemenidNetwork/Core0NeI (1916) phy_init: Saving new calibration data due to checksum failure or outdated calibration data, mode(0)
tWorker.cpp:37]:[NetIo] Unified Core 0 task started (stack=8192 B, core=0, clients=2).
I (1969) NimBLE: GAP procedure initiated: stop advertising.

I (1971) NimBLE: GAP procedure initiated: stop advertising.

I (1972) NimBLE: GAP procedure initiated: advertise; 
I (1973) NimBLE: disc_mode=2
I (1976) NimBLE:  adv_channel_map=0 own_addr_type=0 adv_filter_policy=0 adv_itvl_min=800 adv_itvl_max=1600
I (1985) NimBLE: 

I (1987) NimBLE: ogf=0x08, ocf=0x0006, hci_err=0x212 : BLE_ERR_INV_HCI_CMD_PARMS (Invalid HCI Command Parameters)

[  1198][E][Preferences.cpp:47] begin(): nvs_open failed: NOT_FOUND
[ERROR]::[lib/AchaemenidBLE/src/AchaemenidBLE.cpp:128]:[BLE] Failed to start advertising.
[WARNING]::[firmware/src/setup/SystemSetup.cpp:386]:[BLE] BLE transport initialization failed; Wi-Fi/WebSocket remains available.
[INFO]::[firmware/src/setup/NetworkStorage.cpp:245]:[NetworkStorage] Stored WiFi network 1 - SSID: 'IRANCELL-FD-I40-E1-217F' (passLen=8)
[INFO]::[firmware/src/setup/NetworkStorage.cpp:245]:[NetworkStorage] Stored WiFi network 2 - SSID: '-' (passLen=12)
[INFO]::[firmware/src/setup/NetworkStorage.cpp:245]:[NetworkStorage] Stored WiFi network 3 - SSID: 'KKS' (passLen=8)
[INFO]::[firmware/src/setup/NetworkStorage.cpp:292]:[NetworkStorage] Stored MQTT Config - Host: 'broker.mqtty.com', Port: 8883, Topic: 'KamyarIoT/Achaemenid', QOS: 0
[INFO]::[firmware/src/setup/NetworkStorage.cpp:304]:[NetworkStorage] Loaded 3 WiFi networks and MQTT config from NVS
[INFO]::[firmware/src/main.cpp:125]:[System] Found 3 saved WiFi networks in NVS
[INFO]::[firmware/src/main.cpp:137]I (2090) pp: pp rom version: e7ae62f
I (2093) net80211: net80211 rom version: e7ae62f
I (2099) wifi:wifi driver task: 3fcdf87c, prio:23, stack:6656, core=0
I (2107) wifi:wifi firmware version: 5bb751d
I (2108) wifi:wifi certification version: v7.0
I (2112) wifi:config NVS flash: enabled
I (2115) wifi:config nano formatting: disabled
I (2119) wifi:Init data frame dynamic rx buffer num: 32
I (2124) wifi:Init static rx mgmt buffer num: 5
I (2129) wifi:Init management short buffer num: 32
I (2133) wifi:Init static tx buffer num: 16
I (2137) wifi:Init tx cache buffer num: 32
I (2141) wifi:Init static tx FG buffer num: 2
I (2145) wifi:Init static rx buffer size: 1600
I (2149) wifi:Init static rx buffer num: 16
I (2153) wifi:Init dynamic rx buffer num: 32
I (2157) wifi_init: rx ba win: 16
I (2160) wifi_init: accept mbox: 6
I (2163) wifi_init: tcpip mbox: 48
I (2166) wifi_init: udp mbox: 6
I (2169) wifi_init: tcp mbox: 16
I (2172) wifi_init: tcp tx win: 5744
I (2175) wifi_init: tcp rx win: 5744
I (2179) wifi_init: tcp mss: 1440
I (2182) wifi_init: WiFi/LWIP prefer SPIRAM
I (2186) wifi_init: WiFi RX IRAM OP enabled
I (2190) wifi_init: LWIP IRAM OP enabled
I (2194) wifi:mode : sta (7c:e8:b1:aa:d5:48)
I (2197) wifi:enable tsf
I (2200) wifi:Set ps type: 1, coexist: 0

I (2204) wifi:Set ps type: 1, coexist: 0

I (2207) wifi:Set ps type: 1, coexist: 0

:[System] Restored MQTT settings from NVS (Host: broker.mqtty.com)
[INFO]::[firmware/src/main.cpp:145]:[System] Setup completed. Starting Async Boot Sequence...
[INFO]::[lib/AchaemenidBootManager/src/BootManager.cpp:1032]:[Boot] Booting up... Loading config from NVS immediately.
[WARNING]::[lib/AchaemenidBootManager/src/BootManager.cpp:1116]:[Boot] NVS empty or storage unavailable. No configuration loaded. Please push config.
[INFO]::[lib/AchaemenidBootManager/src/BootManager.cpp:1159]:[BootManager] Starting WiFi connection (mDNS hostname: ESP-ROM:esp32s3-20210327
Build:Mar 27 2021
rst:0x8 (TG1WDT_SYS_RST),boot:0x2b (SPI_FAST_FLASH_BOOT)
Saved PC:0x40398c69
SPIWP:0xee
mode:DIO, clock div:1
load:0x3fce2820,len:0x1220
load:0x403c8700,len:0xf08
load:0x403cb700,len:0x3148
entry 0x403c8908
I (29) boot: ESP-IDF 6.1.1 2nd stage bootloader
I (29) boot: compile time Dec 26 2026 22:34:40
I (29) boot: chip revision: v0.2
I (30) qio_mode: Enabling default flash chip QIO
I (33) boot.esp32s3: Boot SPI Speed : 80MHz
I (37) boot.esp32s3: SPI Mode       : QIO
I (41) boot.esp32s3: SPI Flash Size : 16MB
W (45) boot.esp32s3: PRO CPU has been reset by WDT.
W (49) boot.esp32s3: APP CPU has been reset by WDT.
I (54) boot: Partition Table:
I (57) boot: ## Label            Usage          Type ST Offset   Length
I (63) boot:  0 nvs              WiFi data        01 02 00009000 00005000
I (70) boot:  1 otadata          OTA data         01 00 0000e000 00002000
I (76) boot:  2 app0             OTA app          00 10 00010000 00640000
I (83) boot:  3 app1             OTA app          00 11 00650000 00640000
I (89) boot:  4 spiffs           Unknown data     01 82 00c90000 00360000
I (96) boot:  5 coredump         Unknown data     01 03 00ff0000 00010000
I (102) esp_image: segment 0: paddr=00010020 vaddr=3c140020 size=37840h (227392) map
I (145) esp_image: segment 1: paddr=00047868 vaddr=3fca8e00 size=05b8ch ( 23436) load
I (150) esp_image: segment 2: paddr=0004d3fc vaddr=40378000 size=02c1ch ( 11292) load
I (152) esp_image: segment 3: paddr=00050020 vaddr=42000020 size=13e4c8h (1303752) map
I (358) esp_image: segment 4: paddr=0018e4f0 vaddr=4037ac1c size=1e178h (123256) load
I (383) esp_image: segment 5: paddr=001ac670 vaddr=50000000 size=00024h (    36) load
I (397) boot: Loaded app from partition at offset 0x10000
W (402) flash HPM: HPM mode is optional feature that depends on flash model. Read Docs First!
W (402) flash HPM: HPM mode with DC adjustment is disabled. Some flash models may not be supported. Read Docs First!
W (409) flash HPM: High performance mode of this flash model hasn't been supported.
I (417) MSPI Timing: Enter flash timing tuning
I (422) octal_psram: vendor id    : 0x0d (AP)
I (425) octal_psram: dev id       : 0x02 (generation 3)
I (430) octal_psram: density      : 0x03 (64 Mbit)
I (435) octal_psram: good-die     : 0x01 (Pass)
I (439) octal_psram: Latency      : 0x01 (Fixed)
I (443) octal_psram: VCC          : 0x01 (3V)
I (447) octal_psram: SRF          : 0x01 (Fast Refresh)
I (452) octal_psram: BurstType    : 0x01 (Hybrid Wrap)
I (457) octal_psram: BurstLen     : 0x01 (32 Byte)
I (462) octal_psram: Readlatency  : 0x02 (10 cycles@Fixed)
I (467) octal_psram: DriveStrength: 0x00 (1/1)
I (471) MSPI Timing: Enter psram timing tuning
W MSPI Timing: freq scan tuning fail, best point is fallen back to index 2
I (482) esp_psram: Found 8MB PSRAM device
I (485) esp_psram: Speed: 120MHz
I (500) mmu_psram: Read only data copied and mapped to SPIRAM
I (571) mmu_psram: Instructions copied and mapped to SPIRAM
I (571) cpu_start: Multicore app
E (738) esp_psram: SPI SRAM memory test fail. 21/212992 writes failed, first @ 3C199B60
E (738) cpu_start: External RAM failed memory test!

abort() was called at PC 0x4208f898 on core 0


Backtrace: 0x4038dead:0x3fceb1d0 0x4038de79:0x3fceb1f0 0x4038be8e:0x3fceb210 0x4208f898:0x3fceb280 0x40380153:0x3fceb2f0 0x403ccdef:0x3fceb330 0x403cd1c9:0x3fceb370 0x403c8974:0x3fceb4a0 0x40045c01:0x3fceb570 0x40043ab6:0x3fceb6f0 0x40034c45:0x3fceb710




ELF file SHA256: 

Rebooting...
ESP-ROM:esp32s3-20210327
Build:Mar 27 2021
rst:0xc (RTC_SW_CPU_RST),boot:0x2b (SPI_FAST_FLASH_BOOT)
Saved PC:0x4038e064
SPIWP:0xee
mode:DIO, clock div:1
load:0x3fce2820,len:0x1220
load:0x403c8700,len:0xf08
load:0x403cb700,len:0x3148
entry 0x403c8908
I (29) boot: ESP-IDF 6.1.1 2nd stage bootloader
I (29) boot: compile time Dec 26 2026 22:34:40
I (29) boot: chip revision: v0.2
I (30) qio_mode: Enabling default flash chip QIO
I (33) boot.esp32s3: Boot SPI Speed : 80MHz
I (37) boot.esp32s3: SPI Mode       : QIO
I (41) boot.esp32s3: SPI Flash Size : 16MB
I (45) boot: Partition Table:
I (48) boot: ## Label            Usage          Type ST Offset   Length
I (54) boot:  0 nvs              WiFi data        01 02 00009000 00005000
I (60) boot:  1 otadata          OTA data         01 00 0000e000 00002000
I (67) boot:  2 app0             OTA app          00 10 00010000 00640000
I (73) boot:  3 app1             OTA app          00 11 00650000 00640000
I (80) boot:  4 spiffs           Unknown data     01 82 00c90000 00360000
I (86) boot:  5 coredump         Unknown data     01 03 00ff0000 00010000
I (93) esp_image: segment 0: paddr=00010020 vaddr=3c140020 size=37840h (227392) map
I (136) esp_image: segment 1: paddr=00047868 vaddr=3fca8e00 size=05b8ch ( 23436) load
I (140) esp_image: segment 2: paddr=0004d3fc vaddr=40378000 size=02c1ch ( 11292) load
I (143) esp_image: segment 3: paddr=00050020 vaddr=42000020 size=13e4c8h (1303752) map
I (349) esp_image: segment 4: paddr=0018e4f0 vaddr=4037ac1c size=1e178h (123256) load
I (373) esp_image: segment 5: paddr=001ac670 vaddr=50000000 size=00024h (    36) load
I (387) boot: Loaded app from partition at offset 0x10000
W (393) flash HPM: HPM mode is optional feature that depends on flash model. Read Docs First!
W (393) flash HPM: HPM mode with DC adjustment is disabled. Some flash models may not be supported. Read Docs First!
W (400) flash HPM: High performance mode of this flash model hasn't been supported.
I (408) MSPI Timing: Enter flash timing tuning
I (412) octal_psram: vendor id    : 0x0d (AP)
I (416) octal_psram: dev id       : 0x02 (generation 3)
I (421) octal_psram: density      : 0x03 (64 Mbit)
I (425) octal_psram: good-die     : 0x01 (Pass)
I (430) octal_psram: Latency      : 0x01 (Fixed)
I (434) octal_psram: VCC          : 0x01 (3V)
I (438) octal_psram: SRF          : 0x01 (Fast Refresh)
I (443) octal_psram: BurstType    : 0x01 (Hybrid Wrap)
I (448) octal_psram: BurstLen     : 0x01 (32 Byte)
I (452) octal_psram: Readlatency  : 0x02 (10 cycles@Fixed)
I (457) octal_psram: DriveStrength: 0x00 (1/1)
I (462) MSPI Timing: Enter psram timing tuning
W MSPI Timing: freq scan tuning fail, best point is fallen back to index 2
I (473) esp_psram: Found 8MB PSRAM device
I (476) esp_psram: Speed: 120MHz
I (490) mmu_psram: Read only data copied and mapped to SPIRAM
I (562) mmu_psram: Instructions copied and mapped to SPIRAM
I (562) cpu_start: Multicore app
I (728) esp_psram: SPI SRAM memory test OK
I (737) cpu_start: GPIO 44 and 43 are used as console UART I/O pins
I (737) cpu_start: Pro cpu start user code
I (737) cpu_start: cpu freq: 240000000 Hz
I (739) app_init: Application information:
I (743) app_init: Project name:     AchaemenidIoTNode
I (748) app_init: App version:      c6828b2-dirty
I (752) app_init: Compile time:     Dec 26 2026 22:31:24
I (757) app_init: ELF file SHA256:  d102b4d25...
I (761) app_init: ESP-IDF:          6.1.1
I (765) efuse_init: Min chip rev:     v0.0
I (769) efuse_init: Max chip rev:     v0.99 
I (773) efuse_init: Chip rev:         v0.2
I (777) heap_init: Initializing. RAM available for dynamic allocation:
I (783) heap_init: At 3FCC3040 len 000266D0 (153 KiB): RAM
I (788) heap_init: At 3FCE9710 len 00005724 (21 KiB): RAM
I (793) heap_init: At 600FE000 len 00001FE8 (7 KiB): RTCRAM
I (799) esp_psram: Adding pool of 6656K of PSRAM memory to heap allocator
I (805) esp_psram: Adding pool of 33K of PSRAM memory gap generated due to end address alignment of drom to the heap allocator
I (816) spi_flash: detected chip: boya
I (820) spi_flash: flash io: qio
I (823) sleep_gpio: Configure to isolate all GPIO pins in sleep state
I (829) sleep_gpio: Enable automatic switching of GPIO sleep configuration
I (835) coexist: coex firmware version: eec362d
I (840) coexist: coexist rom version e7ae62f
I (844) main_task: Started on CPU0
I (849) esp_psram: Reserving pool of 32K of internal memory for DMA/internal allocations
I (855) main_task: Calling app_main()
I (8�
==========================================I (1873) BLE_INIT: BT controller compile version [51d9dfd]
I (1873) BLE_INIT: Using main XTAL as clock source
I (1874) BLE_INIT: Feature Config, ADV:1, BLE_50:1, DTM:0, SCAN:0, CCA:0, SMP:1, CONNECT:0
I (1883) BLE_INIT: Bluetooth MAC: 7c:e8:b1:aa:d5:4a
I (1887) phy_init: phy_version 712,87e8c20e,Apr 13 2026,18:51:10
dddddddESP-ROM:esp32s3-20210327
Build:Mar 27 2021
rst:0x10 (RTCWDT_RTC_RST),boot:0x2b (SPI_FAST_FLASH_BOOT)
SPIWP:0xee
mode:DIO, clock div:1
load:0x3fce2820,len:0x1220
load:0x403c8700,len:0xf08
load:0x403cb700,len:0x3148
entry 0x403c8908
I (25) boot: ESP-IDF 6.1.1 2nd stage bootloader
I (25) boot: compile time Dec 26 2026 22:34:40
I (26) boot: chip revision: v0.2
I (26) qio_mode: Enabling default flash chip QIO
I (30) boot.esp32s3: Boot SPI Speed : 80MHz
I (34) boot.esp32s3: SPI Mode       : QIO
I (37) boot.esp32s3: SPI Flash Size : 16MB
I (41) boot: Partition Table:
I (44) boot: ## Label            Usage          Type ST Offset   Length
I (50) boot:  0 nvs              WiFi data        01 02 00009000 00005000
I (57) boot:  1 otadata          OTA data         01 00 0000e000 00002000
I (63) boot:  2 app0             OTA app          00 10 00010000 00640000
I (70) boot:  3 app1             OTA app          00 11 00650000 00640000
I (76) boot:  4 spiffs           Unknown data     01 82 00c90000 00360000
I (83) boot:  5 coredump         Unknown data     01 03 00ff0000 00010000
I (90) esp_image: segment 0: paddr=00010020 vaddr=3c140020 size=37840h (227392) map
I (132) esp_image: segment 1: paddr=00047868 vaddr=3fca8e00 size=05b8ch ( 23436) load
I (137) esp_image: segment 2: paddr=0004d3fc vaddr=40378000 size=02c1ch ( 11292) load
I (139) esp_image: segment 3: paddr=00050020 vaddr=42000020 size=13e4c8h (1303752) map
I (345) esp_image: segment 4: paddr=0018e4f0 vaddr=4037ac1c size=1e178h (123256) load
I (370) esp_image: segment 5: paddr=001ac670 vaddr=50000000 size=00024h (    36) load
I (383) boot: Loaded app from partition at offset 0x10000
W (389) flash HPM: HPM mode is optional feature that depends on flash model. Read Docs First!
W (389) flash HPM: HPM mode with DC adjustment is disabled. Some flash models may not be supported. Read Docs First!
W (396) flash HPM: High performance mode of this flash model hasn't been supported.
I (404) MSPI Timing: Enter flash timing tuning
I (408) octal_psram: vendor id    : 0x0d (AP)
I (412) octal_psram: dev id       : 0x02 (generation 3)
I (417) octal_psram: density      : 0x03 (64 Mbit)
I (422) octal_psram: good-die     : 0x01 (Pass)
I (426) octal_psram: Latency      : 0x01 (Fixed)
I (430) octal_psram: VCC          : 0x01 (3V)
I (434) octal_psram: SRF          : 0x01 (Fast Refresh)
I (439) octal_psram: BurstType    : 0x01 (Hybrid Wrap)
I (444) octal_psram: BurstLen     : 0x01 (32 Byte)
I (449) octal_psram: Readlatency  : 0x02 (10 cycles@Fixed)
I (454) octal_psram: DriveStrength: 0x00 (1/1)
I (458) MSPI Timing: Enter psram timing tuning
W MSPI Timing: freq scan tuning fail, best point is fallen back to index 2
I (469) esp_psram: Found 8MB PSRAM device
I (472) esp_psram: Speed: 120MHz
I (487) mmu_psram: Read only data copied and mapped to SPIRAM
I (557) mmu_psram: Instructions copied and mapped to SPIRAM
I (557) cpu_start: Multicore app
I (724) esp_psram: SPI SRAM memory test OK
I (732) cpu_start: GPIO 44 and 43 are used as console UART I/O pins
I (732) cpu_start: Pro cpu start user code
I (732) cpu_start: cpu freq: 240000000 Hz
I (734) app_init: Application information:
I (738) app_init: Project name:     AchaemenidIoTNode
I (743) app_init: App version:      c6828b2-dirty
I (747) app_init: Compile time:     Dec 26 2026 22:31:24
I (752) app_init: ELF file SHA256:  d102b4d25...
I (757) app_init: ESP-IDF:          6.1.1
I (760) efuse_init: Min chip rev:     v0.0
I (764) efuse_init: Max chip rev:     v0.99 
I (768) efuse_init: Chip rev:         v0.2
I (772) heap_init: Initializing. RAM available for dynamic allocation:
I (778) heap_init: At 3FCC3040 len 000266D0 (153 KiB): RAM
I (784) heap_init: At 3FCE9710 len 00005724 (21 KiB): RAM
I (789) heap_init: At 600FE000 len 00001FE8 (7 KiB): RTCRAM
I (794) esp_psram: Adding pool of 6656K of PSRAM memory to heap allocator
I (801) esp_psram: Adding pool of 33K of PSRAM memory gap generated due to end address alignment of drom to the heap allocator
I (812) spi_flash: detected chip: boya
I (815) spi_flash: flash io: qio
I (819) sleep_gpio: Configure to isolate all GPIO pins in sleep state
I (824) sleep_gpio: Enable automatic switching of GPIO sleep configuration
I (831) coexist: coex firmware version: eec362d
I (835) coexist: coexist rom version e7ae62f
I (839) main_task: Started on CPU0
I (844) esp_psram: Reserving pool of 32K of internal memory for DMA/internal allocations
I (850) main_task: Calling app_main()
I (8
==========================================I (1868) BLE_INIT: BT controller compile version [51d9dfd]
I (1868) BLE_INIT: Using main XTAL as clock source
I (1869) BLE_INIT: Feature Config, ADV:1, BLE_50:1, DTM:0, SCAN:0, CCA:0, SMP:1, CONNECT:0
I (1878) BLE_INIT: Bluetooth MAC: 7c:e8:b1:aa:d5:4a
I (1882) phy_init: phy_version 712,87e8c20e,Apr 13 2026,18:51:10

  Achaemenid IoT Node - Modular Async     
==========================================
[INFO]::[lib/AchaemenidNetwork/Core0NetWorker.cpp:37]:[NetIo] Unified Core 0 task started (stack=8192 B, core=0, clients=2).
ESP-ROM:esp32s3-20210327
Build:Mar 27 2021
rst:0x8 (TG1WDT_SYS_RST),boot:0x2b (SPI_FAST_FLASH_BOOT)
Saved PC:0x4209054a
SPIWP:0xee
mode:DIO, clock div:1
load:0x3fce2820,len:0x1220
load:0x403c8700,len:0xf08
load:0x403cb700,len:0x3148
entry 0x403c8908
I (29) boot: ESP-IDF 6.1.1 2nd stage bootloader
I (29) boot: compile time Dec 26 2026 22:34:40
I (29) boot: chip revision: v0.2
I (30) qio_mode: Enabling default flash chip QIO
I (33) boot.esp32s3: Boot SPI Speed : 80MHz
I (37) boot.esp32s3: SPI Mode       : QIO
I (41) boot.esp32s3: SPI Flash Size : 16MB
W (45) boot.esp32s3: PRO CPU has been reset by WDT.
W (49) boot.esp32s3: APP CPU has been reset by WDT.
I (54) boot: Partition Table:
I (57) boot: ## Label            Usage          Type ST Offset   Length
I (63) boot:  0 nvs              WiFi data        01 02 00009000 00005000
I (70) boot:  1 otadata          OTA data         01 00 0000e000 00002000
I (76) boot:  2 app0             OTA app          00 10 00010000 00640000
I (83) boot:  3 app1             OTA app          00 11 00650000 00640000
I (89) boot:  4 spiffs           Unknown data     01 82 00c90000 00360000
I (96) boot:  5 coredump         Unknown data     01 03 00ff0000 00010000
I (102) esp_image: segment 0: paddr=00010020 vaddr=3c140020 size=37840h (227392) map
I (145) esp_image: segment 1: paddr=00047868 vaddr=3fca8e00 size=05b8ch ( 23436) load
I (150) esp_image: segment 2: paddr=0004d3fc vaddr=40378000 size=02c1ch ( 11292) load
I (152) esp_image: segment 3: paddr=00050020 vaddr=42000020 size=13e4c8h (1303752) map
I (358) esp_image: segment 4: paddr=0018e4f0 vaddr=4037ac1c size=1e178h (123256) load
I (383) esp_image: segment 5: paddr=001ac670 vaddr=50000000 size=00024h (    36) load
I (397) boot: Loaded app from partition at offset 0x10000
W (402) flash HPM: HPM mode is optional feature that depends on flash model. Read Docs First!
W (402) flash HPM: HPM mode with DC adjustment is disabled. Some flash models may not be supported. Read Docs First!
W (409) flash HPM: High performance mode of this flash model hasn't been supported.
I (417) MSPI Timing: Enter flash timing tuning
I (422) octal_psram: vendor id    : 0x0d (AP)
I (425) octal_psram: dev id       : 0x02 (generation 3)
I (430) octal_psram: density      : 0x03 (64 Mbit)
I (435) octal_psram: good-die     : 0x01 (Pass)
I (439) octal_psram: Latency      : 0x01 (Fixed)
I (443) octal_psram: VCC          : 0x01 (3V)
I (447) octal_psram: SRF          : 0x01 (Fast Refresh)
I (452) octal_psram: BurstType    : 0x01 (Hybrid Wrap)
I (457) octal_psram: BurstLen     : 0x01 (32 Byte)
I (462) octal_psram: Readlatency  : 0x02 (10 cycles@Fixed)
I (467) octal_psram: DriveStrength: 0x00 (1/1)
I (471) MSPI Timing: Enter psram timing tuning
W MSPI Timing: freq scan tuning fail, best point is fallen back to index 2
I (482) esp_psram: Found 8MB PSRAM device
I (485) esp_psram: Speed: 120MHz
ESP-ROM:esp32s3-20210327
Build:Mar 27 2021
rst:0x10 (RTCWDT_RTC_RST),boot:0x2b (SPI_FAST_FLASH_BOOT)
SPIWP:0xee
mode:DIO, clock div:1
load:0x3fce2820,len:0x1220
load:0x403c8700,len:0xf08
load:0x403cb700,len:0x3148
entry 0x403c8908
I (25) boot: ESP-IDF 6.1.1 2nd stage bootloader
I (25) boot: compile time Dec 26 2026 22:34:40
I (26) boot: chip revision: v0.2
I (26) qio_mode: Enabling default flash chip QIO
I (30) boot.esp32s3: Boot SPI Speed : 80MHz
I (34) boot.esp32s3: SPI Mode       : QIO
I (37) boot.esp32s3: SPI Flash Size : 16MB
I (41) boot: Partition Table:
I (44) boot: ## Label            Usage          Type ST Offset   Length
I (50) boot:  0 nvs              WiFi data        01 02 00009000 00005000
I (57) boot:  1 otadata          OTA data         01 00 0000e000 00002000
I (63) boot:  2 app0             OTA app          00 10 00010000 00640000
I (70) boot:  3 app1             OTA app          00 11 00650000 00640000
I (76) boot:  4 spiffs           Unknown data     01 82 00c90000 00360000
I (83) boot:  5 coredump         Unknown data     01 03 00ff0000 00010000
I (90) esp_image: segment 0: paddr=00010020 vaddr=3c140020 size=37840h (227392) map
I (132) esp_image: segment 1: paddr=00047868 vaddr=3fca8e00 size=05b8ch ( 23436) load
I (137) esp_image: segment 2: paddr=0004d3fc vaddr=40378000 size=02c1ch ( 11292) load
I (139) esp_image: segment 3: paddr=00050020 vaddr=42000020 size=13e4c8h (1303752) map
I (345) esp_image: segment 4: paddr=0018e4f0 vaddr=4037ac1c size=1e178h (123256) load
I (370) esp_image: segment 5: paddr=001ac670 vaddr=50000000 size=00024h (    36) load
I (383) boot: Loaded app from partition at offset 0x10000
W (389) flash HPM: HPM mode is optional feature that depends on flash model. Read Docs First!
W (389) flash HPM: HPM mode with DC adjustment is disabled. Some flash models may not be supported. Read Docs First!
W (396) flash HPM: High performance mode of this flash model hasn't been supported.
I (404) MSPI Timing: Enter flash timing tuning
I (408) octal_psram: vendor id    : 0x0d (AP)
I (412) octal_psram: dev id       : 0x02 (generation 3)
I (417) octal_psram: density      : 0x03 (64 Mbit)
I (422) octal_psram: good-die     : 0x01 (Pass)
I (426) octal_psram: Latency      : 0x01 (Fixed)
I (430) octal_psram: VCC          : 0x01 (3V)
I (434) octal_psram: SRF          : 0x01 (Fast Refresh)
I (439) octal_psram: BurstType    : 0x01 (Hybrid Wrap)
I (444) octal_psram: BurstLen     : 0x01 (32 Byte)
I (449) octal_psram: Readlatency  : 0x02 (10 cycles@Fixed)
I (454) octal_psram: DriveStrength: 0x00 (1/1)
I (458) MSPI Timing: Enter psram timing tuning
W MSPI Timing: freq scan tuning fail, best point is fallen back to index 2
I (469) esp_psram: Found 8MB PSRAM device
I (472) esp_psram: Speed: 120MHz
I (487) mmu_psram: Read only data copied and mapped to SPIRAM
I (557) mmu_psram: Instructions copied and mapped to SPIRAM
I (557) cpu_start: Multicore app
I (724) esp_psram: SPI SRAM memory test OK
I (732) cpu_start: GPIO 44 and 43 are used as console UART I/O pins
I (732) cpu_start: Pro cpu start user code
I (732) cpu_start: cpu freq: 240000000 Hz
I (734) app_init: Application information:
I (738) app_init: Project name:     AchaemenidIoTNode
I (743) app_init: App version:      c6828b2-dirty
I (747) app_init: Compile time:     Dec 26 2026 22:31:24
I (752) app_init: ELF file SHA256:  d102b4d25...
I (757) app_init: ESP-IDF:          6.1.1
I (761) efuse_init: Min chip rev:     v0.0
I (764) efuse_init: Max chip rev:     v0.99 
I (768) efuse_init: Chip rev:         v0.2
I (772) heap_init: Initializing. RAM available for dynamic allocation:
I (778) heap_init: At 3FCC3040 len 000266D0 (153 KiB): RAM
I (784) heap_init: At 3FCE9710 len 00005724 (21 KiB): RAM
I (789) heap_init: At 600FE000 len 00001FE8 (7 KiB): RTCRAM
I (794) esp_psram: Adding pool of 6656K of PSRAM memory to heap allocator
I (801) esp_psram: Adding pool of 33K of PSRAM memory gap generated due to end address alignment of drom to the heap allocator
I (812) spi_flash: detected chip: boya
I (815) spi_flash: flash io: qio
I (819) sleep_gpio: Configure to isolate all GPIO pins in sleep state
I (824) sleep_gpio: Enable automatic switching of GPIO sleep configuration
I (831) coexist: coex firmware version: eec362d
I (835) coexist: coexist rom version e7ae62f
I (839) main_task: Started on CPU0
I (844) esp_psram: Reserving pool of 32K of internal memory for DMA/internal allocations
I (850) main_task: Calling app_main()
I (8
==========================================I (1868) BLE_INIT: BT controller compile version [51d9dfd]
I (1868) BLE_INIT: Using main XTAL as clock source
I (1869) BLE_INIT: Feature Config, ADV:1, BLE_50:1, DTM:0, SCAN:0, CCA:0, SMP:1, CONNECT:0
I (1878) BLE_INIT: Bluetooth MAC: 7c:e8:b1:aa:d5:4a
I (1882) phy_init: phy_version 712,87e8c20e,Apr 13 2026,18:51:10

  Achaemenid IoT Node - Modular Async     
==========================================
[INFO]::[lib/AchaemenidNetwork/Core0NetWorker.cpp:37]:[NetIo] Unified Core 0 task started (stack=8192 B, core=0, clients=2).
ESP-ROM:esp32s3-20210327