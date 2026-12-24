# Hardware/components — Local ESP-IDF 6.1.1 C Overrides (`esp32s3_core3`)

این پوشه نسخه‌های محلی و قابل ویرایش کامپوننت‌های C فریمورک **ESP-IDF 6.1.1** (محیط پیش‌فرض `esp32s3_core3` در `platformio.ini`) را نگهداری می‌کند. به دلیل ساختار استاندارد `Hardware/components/<name>/`، ابزار CMake هنگام بیلد این کامپوننت‌ها را به جای نسخه‌های داخل پکیج `framework-espidf` کامپایل و لینک می‌کند.

> نکته: نسخه اصلی دست‌نخورده هر فایل همواره در پکیج `framework-espidf/components/<name>` موجود است؛ هر تغییری که اینجا انجام دهید پس از بیلد با `pio run -e esp32s3_core3` در فریم‌ور لینک می‌شود.

---

## نگاشت مستقیم به کتابخانه‌های پروژه

### 1. وابستگی‌های C کتابخانه `AsyncTCP` (`Hardware/include/AsyncTCP/`)
هدرهای `#include` در `AsyncTCP.h`، `AsyncTCP.cpp` و `AsyncEventRing.h` به کامپوننت **`lwip/`** (نسخه LwIP 2.2.0 در IDF 6.1.1) متصل هستند:

| هدر / API استفاده‌شده در `AsyncTCP` | فایل‌های پیاده‌سازی C در `Hardware/components/lwip/` | نقش در پرفورمنس |
| :--- | :--- | :--- |
| `lwip/tcp.h`, `lwip/opt.h`, `lwip/err.h` | `lwip/src/core/tcp.c`, `lwip/src/core/tcp_in.c`, `lwip/src/core/tcp_out.c`, `lwip/src/core/timeouts.c` | حلقه دریافت/ارسال TCP، مدیریت ACK/Window و تایمرهای انتقال مجدد |
| `lwip/pbuf.h`, `lwip/mem.h`, `lwip/memp.h` | `lwip/src/core/pbuf.c`, `lwip/src/core/mem.c`, `lwip/src/core/memp.c` | تخصیص و زنجیره‌سازی بافرهای `pbuf` و Poolهای ثابت |
| `lwip/priv/tcpip_priv.h` (`tcpip_try_callback`) | `lwip/src/api/tcpip.c`, `port/freertos/sys_arch.c` | ترد `tcpip_thread`، صف پیام‌های LwIP و قفل/سمافورهای FreeRTOS |
| `lwip/dns.h`, `lwip/inet.h`, `lwip/ip_addr.h` | `lwip/src/core/dns.c`, `lwip/src/core/ip.c`, `lwip/src/core/ipv4/ip4.c`, `lwip/src/core/ipv4/ip4_addr.c` | تبدیل آدرس، رزلوشن DNS و پردازش لایه IP |
| تنظیمات پورت ESP32-xx | `port/esp32xx/include/lwipopts.h`, `port/esp32xx/include/arch/*` | پارامترهای داخلی LwIP و ماکروهای سیستم/معماری |

---

### 2. وابستگی‌های C کتابخانه `WiFi` (`Hardware/include/WiFi/WiFiGeneric.cpp`)
فایل‌های C مورد استفاده توسط پشته WiFi بین 4 کامپوننت زیر قرار دارند (در IDF 6.1.1 لایه `wlanif.c` داخل `esp_netif/lwip/netif/` منتقل شده است):

| هدر / API | کامپوننت و فایل‌های C در `Hardware/components/` | توضیح |
| :--- | :--- | :--- |
| `esp_wifi.h`, `esp_phy.h`, `esp_private/wifi.h` | **`esp_wifi/`**: `src/wifi_init.c`, `src/wifi_default.c`, `src/wifi_default_ap.c`, `src/wifi_netif.c`, `src/lib_printf.c`, `regulatory/esp_wifi_regulatory.c`, `esp32s3/esp_adapter.c` | کدهای C متن‌باز لایه OS/netif/Regulatory/Adapter. (**توجه:** کتابخانه‌های هسته 802.11/MAC/PHY در `lib/esp32s3/lib*.a` باینری بسته هستند و از `$IDF_PATH/components/esp_wifi/lib/esp32s3` لینک می‌شوند.) |
| `esp_event.h` | **`esp_event/`**: `esp_event.c`, `default_event_loop.c`, `esp_event_private.c` | حلقه رویدادهای سیستم (`WIFI_EVENT`، `IP_EVENT`) و ارسال رویدادها |
| `esp_netif.h` | **`esp_netif/`**: `esp_netif_handlers.c`, `esp_netif_objects.c`, `esp_netif_defaults.c`, `lwip/esp_netif_lwip.c`, `lwip/esp_netif_lwip_defaults.c`, `lwip/netif/wlanif.c`, `lwip/netif/esp_pbuf_ref.c` | پل اتصال و انتقال بافر پکت‌ها بین درایور WiFi و LwIP (`wlanif.c`) |
| `dhcpserver/dhcpserver.h`, `lwip/netif.h`, `lwip/dns.h` | **`lwip/`**: `apps/dhcpserver/dhcpserver.c`, `lwip/src/core/netif.c`, `lwip/src/core/ipv4/dhcp.c`, `port/esp32xx/netif/dhcp_state.c` | سرویس DHCP کلاینت/سرور و مدیریت `netif` |

> یادآوری درباره حالت Hybrid (`ACHAEMENID_HYBRID_ESPIDF=1`): کامپوننت `arduino` داخل ESP-IDF فایل‌های C++ کتابخانه `WiFi` (`4.0.0`) خود را در `libarduino.a` کامپایل می‌کند؛ بنابراین `Hardware/include/WiFi/WiFiGeneric.cpp` در حالت hybrid کامپایل نمی‌شود، اما 4 کامپوننت C داخل `Hardware/components/` لایه مستقیم زیرین پشته WiFi، شبکه و `AsyncTCP` هستند.

---

### 3. هسته سیستم‌عامل (`Hardware/components/freertos/`)
کامپوننت **`freertos/`** (111 فایل از ESP-IDF 6.1.1) کل هسته زمان‌بندی، صف‌ها و پورت Xtensa ESP32-S3 را پوشش می‌دهد:

| بخش | فایل‌های C / اسمبلی در `Hardware/components/freertos/` | نقش در پرفورمنس |
| :--- | :--- | :--- |
| هسته کرنل | `FreeRTOS-Kernel/tasks.c`, `queue.c`, `timers.c`, `list.c`, `event_groups.c`, `stream_buffer.c` | زمان‌بندی تسک‌ها، `xTaskNotifyGive`/`ulTaskNotifyTake`، صف‌های `AsyncTCP`/`LwIP` و قفل‌ها |
| پورت Xtensa S3 | `FreeRTOS-Kernel/portable/xtensa/port.c`, `portasm.S`, `xtensa_init.c`, `port_common.c`, `port_systick.c` | سوئیچ زمینه (Context Switch)، وقفه Tick، `portMUX` و راه‌اندازی هسته‌ها |
| اضافات ESP-IDF و حافظه | `heap_idf.c`, `app_startup.c`, `esp_additions/*.c` | تخصیص حافظه کرنل و رابط‌های تکمیلی IDF (توجه: اگر `CONFIG_FREERTOS_SMP` فعال نباشد، نسخه فعال از `FreeRTOS-Kernel/` کامپایل می‌شود) |

---

## سازگاری با محیط‌ها
- **محیط پیش‌فرض:** `esp32s3_core3` (و `esp32dev_core3`) با **ESP-IDF 6.1.1 / Arduino 4.0.0**.
- **نکته:** این کامپوننت‌ها اختصاصاً متعلق به **ESP-IDF 6.1.1** هستند و با محیط‌های legacy Core v2 (`esp32s3` / `esp32dev` روی IDF 4.4) سازگار نیستند.

