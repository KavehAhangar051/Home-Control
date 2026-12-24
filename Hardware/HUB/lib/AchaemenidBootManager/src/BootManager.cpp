#include "BootManager.h"
#include "CaptivePortalHelper.h"
#include <NetworkConfigHelper.h>
#include <Utilities/logging.h>
#include <ConfigApplier.h>
#include <AppEvents.h>
#include <AchaemenidWebSocketClient.h>
#include <Timer/Optimization/TimerAsm.h>
#include <Preferences.h>
#include <Utilities/modern_format.h>
#include <RadioCoordinator.h>
#include <WiFi.h>
#include <ESPmDNS.h>
#include <memory>
#include <new>

// In Arduino-ESP32 Core v3+, ESPmDNS.h wraps MDNSResponder and `extern MDNSResponder MDNS;`
// inside `#ifdef CONFIG_MDNS_MAX_INTERFACES` (which only includes <mdns.h> -> ESP_MDNS_H_ when active).
// Guard against environments where ESPmDNS.h is Core v3 while sdkconfig.h lacks CONFIG_MDNS_MAX_INTERFACES.
#ifdef UNIUNO_NATIVE_TEST
#define ACHAEMENID_MDNS_BACKEND_ARDUINO 1
#elif defined(ESP_ARDUINO_VERSION_MAJOR) && (ESP_ARDUINO_VERSION_MAJOR >= 3)
#ifdef CONFIG_MDNS_MAX_INTERFACES
#define ACHAEMENID_MDNS_BACKEND_ARDUINO 1
#elif defined(CONFIG_MDNS_MAX_SERVICES)
#include <mdns.h>
#define ACHAEMENID_MDNS_BACKEND_IDF 1
#endif
#else
#ifdef ESP_MDNS_H_
#define ACHAEMENID_MDNS_BACKEND_ARDUINO 1
#elif defined(CONFIG_MDNS_MAX_SERVICES)
#include <mdns.h>
#define ACHAEMENID_MDNS_BACKEND_IDF 1
#endif
#endif

namespace {

// Static SoftAP network configuration for deterministic captive portal DNS & gateway
const IPAddress kSoftApIp(192, 168, 4, 1);
const IPAddress kSoftApGateway(192, 168, 4, 1);
const IPAddress kSoftApSubnet(255, 255, 255, 0);

constexpr unsigned long kProvisioningIdleCheckIntervalMs = 1000UL;

} // namespace

BootManager::BootManager()
    : lastConnectedCheckCycle_(0), hotPollGate_(POLL_GATE_IDLE), state_(BootState::CONNECT_WIFI), networkReady_(false),
      hasSavedWifiNetworks_(false), provisioningServerStarted_(false), provisioningRoutesRegistered_(false),
      dnsServerStarted_(false), mdnsStarted_(false), lastReconnectAttempt_(0), provisioningLastActivityMs_(0),
      lastProvisioningIdleCheckMs_(0), ctx_{}, wifiFut_(uniuno::Future<void, void>::resolve()) {
  initMdnsIdentity();
}

BootManager::~BootManager() {
  bootTaskHandle_.cancel();
  monitorTaskHandle_.cancel();
  restartTaskHandle_.cancel();
#if defined(ESP32) && !defined(UNIUNO_NATIVE_TEST)
  if (wifiEventRegistered_) {
    WiFi.removeEvent(wifiDisconnectEventId_);
    wifiEventRegistered_ = false;
    wifiDisconnectEventId_ = 0U;
  }
#endif
}

void BootManager::initMdnsIdentity() {
  char rawHostBuf[40];
  rawHostBuf[0] = '\0';
  Preferences prefs;
  if (prefs.begin("AchaemenidNet", true)) {
#ifdef ESP32
    prefs.getString("mdnsHost", rawHostBuf, sizeof(rawHostBuf));
#else
    const String customHost = prefs.getString("mdnsHost", "");
    if (customHost.length() > 0) {
      uniuno::net_config::copySafeString(rawHostBuf, sizeof(rawHostBuf), customHost.c_str());
    }
#endif
    prefs.end();
  }

  const char* rawHost = (rawHostBuf[0] != '\0') ? rawHostBuf : uniuno::captive_portal::kDefaultMdnsHostname;
  const size_t hostLen = uniuno::captive_portal::normalizeMdnsHostname(rawHost, mdnsHostname_, sizeof(mdnsHostname_));
  uniuno::captive_portal::buildMdnsFqdnFromNormalized(mdnsHostname_, hostLen, mdnsFqdn_, sizeof(mdnsFqdn_));
  uniuno::captive_portal::buildPortalUrlFromFqdn(mdnsFqdn_, portalUrl_, sizeof(portalUrl_));
}

void BootManager::refreshMdnsIdentity() {
  char prevHostname[33];
  uniuno::net_config::copySafeString(prevHostname, sizeof(prevHostname), mdnsHostname_);
  initMdnsIdentity();
  if (strcmp(prevHostname, mdnsHostname_) != 0 && mdnsStarted_) {
    startMdnsResponder(state_ == BootState::PROVISIONING);
  }
}

bool BootManager::startMdnsResponder(bool apMode) {
#ifdef ACHAEMENID_MDNS_BACKEND_ARDUINO
  if (mdnsStarted_) {
    MDNS.end();
    mdnsStarted_ = false;
  }

  if (!MDNS.begin(mdnsHostname_)) {
    WARNINGF(FMT_COMPILE("[mDNS] Failed to start mDNS responder for '{}'."), mdnsFqdn_);
    return false;
  }

  mdnsStarted_ = true;
  MDNS.setInstanceName(apMode ? "Achaemenid Wi-Fi Setup" : "Achaemenid IoT Node");
  MDNS.addService("http", "tcp", 80);
  MDNS.addService("ws", "tcp", 81);
  MDNS.addServiceTxt("ws", "tcp", "app", "home-control");

  INFOF(FMT_COMPILE("[mDNS] Responder active at {} ({} mode)"), portalUrl_, apMode ? "AP" : "STA");
  return true;
#elif defined(ACHAEMENID_MDNS_BACKEND_IDF)
  if (mdnsStarted_) {
    mdns_free();
    mdnsStarted_ = false;
  }

  if (mdns_init() != ESP_OK || mdns_hostname_set(mdnsHostname_) != ESP_OK) {
    WARNINGF(FMT_COMPILE("[mDNS] Failed to start ESP-IDF mDNS responder for '{}'."), mdnsFqdn_);
    return false;
  }

  mdnsStarted_ = true;
  mdns_instance_name_set(apMode ? "Achaemenid Wi-Fi Setup" : "Achaemenid IoT Node");
  mdns_service_add(nullptr, "_http", "_tcp", 80, nullptr, 0);
  mdns_service_add(nullptr, "_ws", "_tcp", 81, nullptr, 0);
  mdns_service_txt_item_set("_ws", "_tcp", "app", "home-control");

  INFOF(FMT_COMPILE("[mDNS] ESP-IDF responder active at {} ({} mode)"), portalUrl_, apMode ? "AP" : "STA");
  return true;
#else
  (void)apMode;
  WARNINGF(FMT_COMPILE("[mDNS] ESPmDNS disabled in current sdkconfig (CONFIG_MDNS_MAX_INTERFACES missing); Captive "
                       "Portal DNS still resolves {}."),
           mdnsFqdn_);
  return false;
#endif
}

void BootManager::stopMdnsResponder() {
#ifdef ACHAEMENID_MDNS_BACKEND_ARDUINO
  if (mdnsStarted_) {
    MDNS.end();
    mdnsStarted_ = false;
  }
#elif defined(ACHAEMENID_MDNS_BACKEND_IDF)
  if (mdnsStarted_) {
    mdns_free();
    mdnsStarted_ = false;
  }
#else
  mdnsStarted_ = false;
#endif
}

bool BootManager::hasSavedWifiCredentials() const {
  Preferences prefs;
  if (!prefs.begin("AchaemenidNet", true)) {
    return false;
  }
  int count = prefs.getInt("wifiCount", 0);
  if (count > 5) count = 5;
  bool hasValid = false;
  char keyBuf[8] = {'s', 's', 'i', 'd', '0', '\0', '\0', '\0'};
  for (int i = 0; i < count; ++i) {
    keyBuf[4] = static_cast<char>('0' + i);
#ifdef ESP32
    char ssidBuf[36];
    ssidBuf[0] = '\0';
    if (prefs.getString(keyBuf, ssidBuf, sizeof(ssidBuf)) > 0) {
      for (const char* p = ssidBuf; *p != '\0'; ++p) {
        if (*p != ' ' && *p != '\t' && *p != '\r' && *p != '\n') {
          hasValid = true;
          break;
        }
      }
      if (hasValid) break;
    }
#else
    String ssid = prefs.getString(keyBuf, "");
    ssid.trim();
    if (ssid.length() > 0) {
      hasValid = true;
      break;
    }
#endif
  }
  prefs.end();
  return hasValid;
}

void BootManager::touchProvisioningActivity() {
  provisioningLastActivityMs_ = millis();
}

void BootManager::beginWifiConnectAttempt(bool initialBoot) {
  if (!networkReady_ || ctx_.network == nullptr) return;

  WiFi.setHostname(mdnsHostname_);
  setBootState(initialBoot ? BootState::CONNECT_WIFI : BootState::RECONNECTING);
  wifiFut_ = ctx_.network->connectAsync();

  if (bootTaskHandle_) {
    bootTaskHandle_.cancel();
  }
  if (ctx_.executor != nullptr) {
    bootTaskHandle_ =
        ctx_.executor->executeRawEventDriven(&BootManager::bootTaskThunk, this, uniuno::TaskPriority::Background);
    bootTaskHandle_.scheduleAfter(50);
  }
}

uniuno::AsyncState BootManager::bootTaskThunk(void* ctx) {
  auto* self = static_cast<BootManager*>(ctx);
  if (UNLIKELY(self == nullptr)) return uniuno::AsyncState::Resolved;
  return self->pollBootTaskStep();
}

uniuno::AsyncState BootManager::pollBootTaskStep() {
  auto res = bootPollFn();
  if (res.is_pending()) {
    bootTaskHandle_.scheduleAfter(50);
    return uniuno::AsyncState::Pending;
  }
  if (UNLIKELY(res.is_rejected())) {
    bootErrorFn(*res.get_error());
    return uniuno::AsyncState::Rejected;
  }
  return uniuno::AsyncState::Resolved;
}

uniuno::AsyncResult<void> BootManager::bootPollFn() {
  if (state_ == BootState::PROVISIONING) {
    if (monitorTaskHandle_.isValid()) {
      return uniuno::AsyncResult<void>::resolve();
    }
    if (dnsServerStarted_ && dnsServer_) {
      dnsServer_->processNextRequest();
    }
    if (provisioningServer_) {
      provisioningServer_->handleClient();
    }
    return uniuno::AsyncResult<void>::pending();
  }

  if (state_ == BootState::CONNECT_WIFI || state_ == BootState::RECONNECTING) {
    auto res = wifiFut_.poll();
    if (UNLIKELY(res.is_rejected())) {
      if (state_ == BootState::CONNECT_WIFI) {
        // Initial boot (or idle AP auto-recovery): all saved APs failed -> launch Captive Portal AP
        WARNING("[Boot] Saved WiFi networks failed. Starting Captive Portal provisioning AP.");
        startProvisioningPortal();
        return uniuno::AsyncResult<void>::resolve();
      }
      // Runtime disconnect: temporary router drop. Do NOT plunge into setup AP!
      WARNING("[Network] Reconnection attempt failed. Will retry saved networks.");
      lastConnectedCheckCycle_ = uniuno::asm_opt::get_cpu_cycle_count();
      setBootState(BootState::DONE); // Reset state so monitor task / loop() can retry after backoff
      return uniuno::AsyncResult<void>::resolve();
    }
    if (LIKELY(res.is_resolved())) {
      IPAddress ip = WiFi.localIP();
      INFOF(FMT_COMPILE("[Boot] WiFi connected (IP: {:d}.{:d}.{:d}.{:d}). Starting mDNS & network services."), ip[0],
            ip[1], ip[2], ip[3]);
      startMdnsResponder(false);
      // Local WebSocket server, MQTT, and Cloudflare WS all subscribe to NetworkStatusEvent{true}.
      NetworkStatusEvent netEvt{true};
      if (ctx_.eventBus != nullptr) {
        ctx_.eventBus->dispatch(netEvt);
      } else if (ctx_.startLocalWebSocketServer) {
        ctx_.startLocalWebSocketServer();
      }
      lastConnectedCheckCycle_ = uniuno::asm_opt::get_cpu_cycle_count();
      setBootState(BootState::DONE);
      return uniuno::AsyncResult<void>::resolve();
    }
  }
  return uniuno::AsyncResult<void>::pending();
}

void BootManager::restartFn() {
  ESP.restart();
}

uniuno::AsyncState BootManager::restartTaskThunk(void*) {
  ESP.restart();
  return uniuno::AsyncState::Resolved;
}

void BootManager::scheduleRestartAsync(uint32_t delayMs) {
  if (ctx_.executor != nullptr) {
    restartTaskHandle_.cancel();
    restartTaskHandle_ =
        ctx_.executor->executeRawEventDriven(&BootManager::restartTaskThunk, nullptr, uniuno::TaskPriority::Background);
    if (restartTaskHandle_.isValid()) {
      restartTaskHandle_.scheduleAfter(delayMs);
      return;
    }
  }
  if (ctx_.appTimer != nullptr) {
    ctx_.appTimer->setTimeout(uniuno::makeStaticFunction(&BootManager::restartFn), delayMs);
    return;
  }
  delay(delayMs);
  ESP.restart();
}

void BootManager::bootErrorFn(uniuno::Error e) {
  ERRORF(FMT_COMPILE("[Boot] Critical Failure: {}. Restarting in 5s..."), (const char*)e);
  scheduleRestartAsync(5000U);
}

void BootManager::sendCaptiveRedirect() {
  if (!provisioningServer_) return;
  provisioningServer_->sendHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  provisioningServer_->sendHeader("Pragma", "no-cache");
  provisioningServer_->sendHeader("Expires", "-1");
  provisioningServer_->sendHeader("Location", portalUrl_, true);
  provisioningServer_->send(302, "text/plain", "");
}

void BootManager::handlePortalRoot() {
  if (!provisioningServer_) return;
  touchProvisioningActivity();

  String host = provisioningServer_->hostHeader();
  String uri = provisioningServer_->uri();
  if (uniuno::captive_portal::shouldRedirectToCaptivePortal(host.c_str(), uri.c_str(), mdnsFqdn_,
                                                            uniuno::captive_portal::kDefaultApIp)) {
    sendCaptiveRedirect();
    return;
  }

  // Load previously saved SSIDs (read-only) so the user can see/edit them cleanly
  String savedSsids[5];
  int savedCount = 0;
  Preferences prefs;
  if (prefs.begin("AchaemenidNet", true)) {
    savedCount = prefs.getInt("wifiCount", 0);
    if (savedCount > 5) savedCount = 5;
    char keyBuf[16];
    for (int i = 0; i < savedCount; ++i) {
      uniuno::fmt_util::format_bounded(keyBuf, sizeof(keyBuf), FMT_COMPILE("ssid{}"), i);
      savedSsids[i] = prefs.getString(keyBuf, "");
    }
    prefs.end();
  }

  char escapedBuf[192];
  String html;
  html.reserve(6144);
  html += F(
      "<!doctype html><html lang='fa' dir='rtl'><head>"
      "<meta charset='utf-8'>"
      "<meta name='viewport' content='width=device-width,initial-scale=1'>"
      "<title>تنظیمات وای‌فای هخامنشی</title>"
      "<style>"
      ":root{--bg:#0f172a;--card:#1e293b;--border:#334155;--text:#f8fafc;--muted:#94a3b8;--accent:#38bdf8;--accent2:#"
      "0284c7;--ok:#22c55e;}"
      "*{box-sizing:border-box}"
      "body{margin:0;padding:18px 12px 36px;font:15px/1.6 system-ui,-apple-system,Segoe "
      "UI,Tahoma,sans-serif;background:var(--bg);color:var(--text)}"
      "main{max-width:560px;margin:0 auto;background:var(--card);border:1px solid "
      "var(--border);border-radius:16px;padding:20px;box-shadow:0 16px 40px rgba(0,0,0,.35)}"
      "h1{margin:0 0 6px;font-size:20px}"
      ".sub{margin:0 0 16px;color:var(--muted);font-size:13px}"
      ".meta{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px;font-size:12px;color:var(--muted)}"
      ".tag{background:#0f172a;border:1px solid var(--border);border-radius:8px;padding:5px 10px;direction:ltr}"
      ".scan-box{background:#0f172a;border:1px solid var(--border);border-radius:12px;padding:12px;margin-bottom:18px}"
      ".row{display:flex;justify-content:space-between;align-items:center;gap:8px}"
      ".btn{cursor:pointer;border:0;border-radius:9px;padding:10px "
      "14px;font-size:14px;font-weight:600;color:#fff;background:var(--accent2)}"
      ".btn:disabled{opacity:.6;cursor:wait}"
      ".btn-full{width:100%;padding:13px;font-size:15px;margin-top:8px;background:linear-gradient(135deg,#0284c7,#"
      "0ea5e9)}"
      ".net-list{margin-top:10px;display:grid;gap:6px;max-height:220px;overflow:auto}"
      ".net-item{display:flex;justify-content:space-between;align-items:center;padding:8px "
      "10px;border-radius:8px;background:#1e293b;border:1px solid "
      "var(--border);cursor:pointer;text-align:left;color:var(--text);width:100%}"
      ".net-item:hover{border-color:var(--accent)}"
      ".net-ssid{font-weight:600;direction:ltr;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:70%}"
      ".net-rssi{font-size:12px;color:var(--muted);direction:ltr}"
      ".slot{border:1px solid var(--border);border-radius:12px;padding:12px;margin-bottom:10px;background:#162032}"
      ".slot-title{font-size:13px;font-weight:700;color:var(--accent);margin:0 0 8px}"
      "label{display:block;font-size:12px;color:var(--muted);margin-bottom:4px}"
      "input{width:100%;padding:10px 11px;margin-bottom:10px;border-radius:8px;border:1px solid "
      "var(--border);background:#0f172a;color:var(--text);font-size:14px;direction:ltr}"
      "input:focus{outline:none;border-color:var(--accent)}"
      ".hint{font-size:12px;color:var(--muted);margin:6px 0 0}"
      ".pass-row{display:flex;gap:6px;align-items:center;margin-bottom:10px}"
      ".pass-row input{margin-bottom:0;flex:1}"
      ".eye-btn{cursor:pointer;border:1px solid var(--border);border-radius:8px;padding:10px "
      "10px;background:#0f172a;color:var(--muted);font-size:12px;white-space:nowrap}"
      "</style></head><body><main>"
      "<h1>مدیریت وای‌فای دستگاه</h1>"
      "<p class='sub'>تا ۵ شبکه وای‌فای وارد کنید؛ ESP32 به‌صورت خودکار به "
      "اولین شبکه در دسترس متصل می‌شود.</p>"
      "<div class='meta'><span class='tag'>");

  size_t pos = 0;
  uniuno::captive_portal::appendHtmlEscaped(escapedBuf, sizeof(escapedBuf), pos, portalUrl_);
  html += escapedBuf;
  html += F("</span><span class='tag'>AP: ");

  pos = 0;
  uniuno::captive_portal::appendHtmlEscaped(escapedBuf, sizeof(escapedBuf), pos, apSsid_.c_str());
  html += escapedBuf;
  html +=
      F("</span></div>"
        "<div class='scan-box'>"
        "<div class='row'><strong style='font-size:14px'>شبکه‌های وای‌فای اطراف</strong>"
        "<button type='button' id='scanBtn' class='btn' onclick='scanWifi()'>اسکن شبکه‌ها</button></div>"
        "<div id='scanStatus' class='hint'>برای مشاهده شبکه‌های نزدیک، روی «اسکن "
        "شبکه‌ها» بزنید و روی نام شبکه کلیک کنید.</div>"
        "<div id='netList' class='net-list'></div></div>"
        "<form method='POST' action='/save'>");

  for (int i = 0; i < 5; ++i) {
    char numBuf[8];
    uniuno::fmt_util::format_bounded(numBuf, sizeof(numBuf), FMT_COMPILE("{}"), i);
    html += F("<div class='slot'><div class='slot-title'>شبکه ");
    html += (i + 1);
    html += F("</div><label for='ssid");
    html += numBuf;
    html += F("'>نام شبکه (SSID)</label><input id='ssid");
    html += numBuf;
    html += F("' name='ssid");
    html += numBuf;
    html += F("' maxlength='32' autocomplete='off' placeholder='MyWiFi' value='");
    if (savedSsids[i].length() > 0) {
      pos = 0;
      uniuno::captive_portal::appendHtmlEscaped(escapedBuf, sizeof(escapedBuf), pos, savedSsids[i].c_str());
      html += escapedBuf;
    }
    html += F("'><label for='pass");
    html += numBuf;
    html += F("'>رمز عبور (خالی برای شبکه باز، یا حداقل ۸ کاراکتر)</label><div class='pass-row'><input id='pass");
    html += numBuf;
    html += F("' name='pass");
    html += numBuf;
    html += F("' type='password' maxlength='63' autocomplete='new-password' placeholder='••••••••'><button "
              "type='button' class='eye-btn' onclick='togglePass(\"pass");
    html += numBuf;
    html += F("\",this)'>نمایش</button></div></div>");
  }

  html += F("<div class='slot'><div class='slot-title'>نام محلی دستگاه (mDNS)</div>"
            "<label for='mdnsHost'>آدرس محلی (بدون .local — پیش‌فرض: achaemenid)</label>"
            "<input id='mdnsHost' name='mdnsHost' maxlength='32' autocomplete='off' placeholder='achaemenid' value='");
  pos = 0;
  uniuno::captive_portal::appendHtmlEscaped(escapedBuf, sizeof(escapedBuf), pos, mdnsHostname_);
  html += escapedBuf;
  html += F("'><div class='hint'>پس از اتصال، دستگاه از طریق <code>http://&lt;name&gt;.local/</code> در دسترس خواهد "
            "بود.</div></div>"
            "<button type='submit' class='btn btn-full'>ذخیره و اتصال به وای‌فای</button>"
            "</form>"
            "<script>");
  html += F("function togglePass(id,btn){var e=document.getElementById(id);if(!e)return;var "
            "s=e.type==='password';e.type=s?'text':'password';btn.textContent=s?'مخفی':'نمایش';}"
            "function fillSsid(name){"
            "for(var i=0;i<5;i++){var "
            "el=document.getElementById('ssid'+i);if(el&&el.value.trim()===''){el.value=name;document.getElementById('"
            "pass'+i).focus();return;}}"
            "var f=document.getElementById('ssid0');if(f){f.value=name;document.getElementById('pass0').focus();}}"
            "function scanWifi(){"
            "var "
            "btn=document.getElementById('scanBtn'),st=document.getElementById('scanStatus'),list=document."
            "getElementById('netList');"
            "btn.disabled=true;st.textContent='در حال جستجوی شبکه‌های "
            "وای‌فای...';list.innerHTML='';"
            "fetch('/scan').then(function(r){return r.json();}).then(function(d){"
            "if(d.scanning){setTimeout(scanWifi,600);return;}"
            "btn.disabled=false;if(!d.networks||!d.networks.length){st.textContent='هیچ شبکه‌ای پیدا "
            "نشد.';return;}"
            "st.textContent=d.networks.length+' شبکه پیدا شد؛ برای انتخاب روی نام آن کلیک کنید:';"
            "d.networks.forEach(function(n){"
            "var b=document.createElement('button');b.type='button';b.className='net-item';"
            "b.onclick=function(){fillSsid(n.ssid);};"
            "var s1=document.createElement('span');s1.className='net-ssid';s1.textContent=n.ssid;"
            "var s2=document.createElement('span');s2.className='net-rssi';s2.textContent=(n.open?'Open ':'WPA "
            "')+n.rssi+' dBm';"
            "b.appendChild(s1);b.appendChild(s2);list.appendChild(b);});"
            "}).catch(function(){btn.disabled=false;st.textContent='خطا در اسکن شبکه‌ها. دوباره "
            "تلاش کنید.';});}"
            "</script></main></body></html>");

  provisioningServer_->sendHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  provisioningServer_->send(200, "text/html; charset=utf-8", html);
}

void BootManager::handleWifiScan() {
  if (!provisioningServer_) return;
  touchProvisioningActivity();

  int16_t n = WiFi.scanComplete();
  if (n == WIFI_SCAN_FAILED) {
    n = WiFi.scanNetworks(true, false);
    if (n == WIFI_SCAN_RUNNING) {
      uniuno::RadioCoordinator::instance().setWifiScanning(true);
      provisioningServer_->sendHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
      provisioningServer_->send(200, "application/json; charset=utf-8", "{\"scanning\":true,\"networks\":[]}");
      return;
    }
    uniuno::RadioCoordinator::instance().setWifiScanning(false);
    if (n < 0) {
      provisioningServer_->sendHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
      provisioningServer_->send(200, "application/json; charset=utf-8", "{\"scanning\":false,\"networks\":[]}");
      return;
    }
  } else if (n == WIFI_SCAN_RUNNING) {
    uniuno::RadioCoordinator::instance().setWifiScanning(true);
    provisioningServer_->sendHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    provisioningServer_->send(200, "application/json; charset=utf-8", "{\"scanning\":true,\"networks\":[]}");
    return;
  } else {
    uniuno::RadioCoordinator::instance().setWifiScanning(false);
  }

  // Deduplicate by SSID keeping strongest RSSI (max 15 entries to keep heap small)
  struct ScanEntry {
    String ssid;
    int32_t rssi = 0;
    bool open = false;
  };
  ScanEntry entries[15];
  int count = 0;

  for (int i = 0; i < n; ++i) {
    String ssid = WiFi.SSID(i);
    ssid.trim();
    if (ssid.length() == 0) continue;
    int32_t rssi = WiFi.RSSI(i);
    bool isOpen = (WiFi.encryptionType(i) == WIFI_AUTH_OPEN);

    int existingIdx = -1;
    for (int j = 0; j < count; ++j) {
      if (entries[j].ssid == ssid) {
        existingIdx = j;
        break;
      }
    }
    if (existingIdx >= 0) {
      if (rssi > entries[existingIdx].rssi) {
        entries[existingIdx].rssi = rssi;
        entries[existingIdx].open = isOpen;
      }
    } else if (count < 15) {
      entries[count++] = {ssid, rssi, isOpen};
    }
  }
  WiFi.scanDelete();

  // Sort strongest signal first (simple insertion sort on <=15 items)
  for (int i = 1; i < count; ++i) {
    ScanEntry key = entries[i];
    int j = i - 1;
    while (j >= 0 && entries[j].rssi < key.rssi) {
      entries[j + 1] = entries[j];
      --j;
    }
    entries[j + 1] = key;
  }

  String json;
  json.reserve(1024);
  json += F("{\"scanning\":false,\"networks\":[");
  char escaped[128];
  for (int i = 0; i < count; ++i) {
    if (i > 0) json += ',';
    size_t pos = 0;
    uniuno::captive_portal::appendJsonEscaped(escaped, sizeof(escaped), pos, entries[i].ssid.c_str());
    json += F("{\"ssid\":\"");
    json += escaped;
    json += F("\",\"rssi\":");
    json += entries[i].rssi;
    json += F(",\"open\":");
    json += entries[i].open ? F("true") : F("false");
    json += '}';
  }
  json += F("]}");

  provisioningServer_->sendHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  provisioningServer_->send(200, "application/json; charset=utf-8", json);
}

void BootManager::handlePortalStatus() {
  touchProvisioningActivity();
  char escapedAp[128];
  size_t pos = 0;
  uniuno::captive_portal::appendJsonEscaped(escapedAp, sizeof(escapedAp), pos, apSsid_.c_str());

  String json;
  json.reserve(256);
  json += F("{\"mode\":\"provisioning\",\"mdns\":\"");
  json += mdnsFqdn_;
  json += F("\",\"url\":\"");
  json += portalUrl_;
  json += F("\",\"apSsid\":\"");
  json += escapedAp;
  json += F("\",\"ip\":\"");
  json += WiFi.softAPIP().toString();
  json += F("\",\"clients\":");
  json += static_cast<int>(WiFi.softAPgetStationNum());
  json += '}';

  provisioningServer_->sendHeader("Cache-Control", "no-store");
  provisioningServer_->send(200, "application/json; charset=utf-8", json);
}

void BootManager::handleSaveWifi() {
  if (!provisioningServer_) return;
  touchProvisioningActivity();

  // Load previously saved credentials so leaving password blank on an existing SSID preserves it
  String prevSsids[5];
  String prevPasses[5];
  int prevCount = 0;
  uint8_t prevPortalMask = 0;
  {
    Preferences readPrefs;
    if (readPrefs.begin("AchaemenidNet", true)) {
      prevCount = readPrefs.getInt("wifiCount", 0);
      if (prevCount < 0) prevCount = 0;
      if (prevCount > 5) prevCount = 5;
      prevPortalMask = readPrefs.isKey("wifiPortalMask") ? readPrefs.getUChar("wifiPortalMask", 0) : 0;
      char prevKey[16];
      for (int i = 0; i < prevCount; ++i) {
        uniuno::fmt_util::format_bounded(prevKey, sizeof(prevKey), FMT_COMPILE("ssid{}"), i);
        prevSsids[i] = readPrefs.isKey(prevKey) ? readPrefs.getString(prevKey, "") : "";
        uniuno::fmt_util::format_bounded(prevKey, sizeof(prevKey), FMT_COMPILE("pass{}"), i);
        prevPasses[i] = readPrefs.isKey(prevKey) ? readPrefs.getString(prevKey, "") : "";
      }
      readPrefs.end();
    }
  }

  String ssids[5];
  String passwords[5];
  int count = 0;
  uint8_t nextPortalMask = 0;

  char keyBuf[16];
  for (int i = 0; i < 5; ++i) {
    uniuno::fmt_util::format_bounded(keyBuf, sizeof(keyBuf), FMT_COMPILE("ssid{}"), i);
    String ssid = provisioningServer_->arg(keyBuf);
    uniuno::fmt_util::format_bounded(keyBuf, sizeof(keyBuf), FMT_COMPILE("pass{}"), i);
    const String enteredPassword = provisioningServer_->arg(keyBuf);
    String password = enteredPassword;
    ssid.trim();
    if (ssid.length() == 0) continue;

    bool isPortalNetwork = true;
    for (int j = 0; j < prevCount; ++j) {
      if (prevSsids[j] == ssid) {
        if (password.length() == 0 && prevPasses[j].length() > 0) {
          password = prevPasses[j];
        }
        const bool prevWasPortal = (prevPortalMask & static_cast<uint8_t>(1U << j)) != 0;
        const bool passUnchanged = (enteredPassword.length() == 0) || (enteredPassword == prevPasses[j]);
        if (!prevWasPortal && passUnchanged) {
          isPortalNetwork = false;
        }
        break;
      }
    }

    if (!uniuno::captive_portal::isValidWifiCredential(ssid.c_str(), password.c_str())) {
      provisioningServer_->send(
          400, "text/html; charset=utf-8",
          "<!doctype html><html lang='fa' dir='rtl'><meta charset='utf-8'>"
          "<body style='font-family:sans-serif;padding:24px;background:#0f172a;color:#f8fafc'>"
          "<h2>خطا در اطلاعات شبکه</h2>"
          "<p>طول نام شبکه (حداکثر ۳۲ کاراکتر) یا رمز عبور (خالی یا بین ۸ تا ۶۳ کاراکتر) نامعتبر است.</p>"
          "<p><a href='/' style='color:#38bdf8'>بازگشت به فرم</a></p></body></html>");
      return;
    }
    if (isPortalNetwork) {
      nextPortalMask |= static_cast<uint8_t>(1U << count);
    }
    ssids[count] = ssid;
    passwords[count] = password;
    ++count;
  }

  if (count == 0) {
    provisioningServer_->send(400, "text/html; charset=utf-8",
                              "<!doctype html><html lang='fa' dir='rtl'><meta charset='utf-8'>"
                              "<body style='font-family:sans-serif;padding:24px;background:#0f172a;color:#f8fafc'>"
                              "<h2>حداقل یک شبکه وارد کنید</h2>"
                              "<p><a href='/' style='color:#38bdf8'>بازگشت به فرم</a></p></body></html>");
    return;
  }

  Preferences prefs;
  if (!prefs.begin("AchaemenidNet", false)) {
    provisioningServer_->send(500, "text/plain; charset=utf-8", "Could not open network storage.");
    return;
  }

  String rawMdns = provisioningServer_->arg("mdnsHost");
  rawMdns.trim();
  if (rawMdns.length() > 0) {
    char cleanMdns[33];
    uniuno::captive_portal::normalizeMdnsHostname(rawMdns.c_str(), cleanMdns, sizeof(cleanMdns));
    prefs.putString("mdnsHost", cleanMdns);
  }

  prefs.putInt("wifiCount", count);
  prefs.putUChar("wifiPortalMask", nextPortalMask);
  for (int i = 0; i < count; ++i) {
    uniuno::fmt_util::format_bounded(keyBuf, sizeof(keyBuf), FMT_COMPILE("ssid{}"), i);
    prefs.putString(keyBuf, ssids[i]);
    uniuno::fmt_util::format_bounded(keyBuf, sizeof(keyBuf), FMT_COMPILE("pass{}"), i);
    prefs.putString(keyBuf, passwords[i]);
  }
  for (int i = count; i < 5; ++i) {
    uniuno::fmt_util::format_bounded(keyBuf, sizeof(keyBuf), FMT_COMPILE("ssid{}"), i);
    if (prefs.isKey(keyBuf)) prefs.remove(keyBuf);
    uniuno::fmt_util::format_bounded(keyBuf, sizeof(keyBuf), FMT_COMPILE("pass{}"), i);
    if (prefs.isKey(keyBuf)) prefs.remove(keyBuf);
  }
  prefs.end();

  INFOF(FMT_COMPILE("[Provisioning] Saved {:d} Wi-Fi network(s) to NVS. Restarting..."), count);

  provisioningServer_->sendHeader("Cache-Control", "no-store");
  provisioningServer_->send(
      200, "text/html; charset=utf-8",
      "<!doctype html><html lang='fa' dir='rtl'><head><meta charset='utf-8'>"
      "<meta name='viewport' content='width=device-width,initial-scale=1'>"
      "<title>تنظیمات ذخیره شد</title></head>"
      "<body style='font-family:system-ui,sans-serif;padding:28px;background:#0f172a;color:#f8fafc;text-align:center'>"
      "<h2 style='color:#22c55e'>تنظیمات وای‌فای با موفقیت ذخیره شد</h2>"
      "<p>دستگاه در حال راه‌اندازی مجدد و اتصال به شبکه وای‌فای "
      "شماست...</p>"
      "</body></html>");

  scheduleRestartAsync(600U);
}

void BootManager::ensureProvisioningServers() {
  if (!provisioningServer_) {
    provisioningServer_.reset(new WebServer(80));
  }
  if (!dnsServer_) {
    dnsServer_.reset(new DNSServer());
  }
}

void BootManager::registerCaptivePortalRoutes() {
  if (provisioningRoutesRegistered_) return;
  ensureProvisioningServers();

  provisioningServer_->on("/", HTTP_GET, [this] { this->handlePortalRoot(); });
  provisioningServer_->on("/scan", HTTP_GET, [this] { this->handleWifiScan(); });
  provisioningServer_->on("/status", HTTP_GET, [this] { this->handlePortalStatus(); });
  provisioningServer_->on("/save", HTTP_POST, [this] { this->handleSaveWifi(); });
  provisioningServer_->on("/favicon.ico", HTTP_GET, [this] {
    if (provisioningServer_) provisioningServer_->send(204, "text/plain", "");
  });

  // Explicit OS Captive Portal connectivity probes (Android, iOS/macOS, Windows, Firefox/Linux)
  auto probeHandler = [this] {
    this->touchProvisioningActivity();
    this->sendCaptiveRedirect();
  };
  provisioningServer_->on("/generate_204", HTTP_ANY, probeHandler);
  provisioningServer_->on("/gen_204", HTTP_ANY, probeHandler);
  provisioningServer_->on("/hotspot-detect.html", HTTP_ANY, probeHandler);
  provisioningServer_->on("/library/test/success.html", HTTP_ANY, probeHandler);
  provisioningServer_->on("/success.html", HTTP_ANY, probeHandler);
  provisioningServer_->on("/connecttest.txt", HTTP_ANY, probeHandler);
  provisioningServer_->on("/ncsi.txt", HTTP_ANY, probeHandler);
  provisioningServer_->on("/redirect", HTTP_ANY, probeHandler);
  provisioningServer_->on("/fwlink", HTTP_ANY, probeHandler);
  provisioningServer_->on("/canonical.html", HTTP_ANY, probeHandler);
  provisioningServer_->on("/success.txt", HTTP_ANY, probeHandler);
  provisioningServer_->on("/check_network_status.txt", HTTP_ANY, probeHandler);

  // Catch-all: redirect any unknown path or hijacked domain straight to http://achaemenid.local/
  provisioningServer_->onNotFound([this] {
    this->touchProvisioningActivity();
    this->sendCaptiveRedirect();
  });

  provisioningRoutesRegistered_ = true;
}

void BootManager::startProvisioningPortal() {
  if (provisioningServerStarted_) return;
  if (bootTaskHandle_) {
    bootTaskHandle_.cancel();
  }

  stopMdnsResponder();

  WiFi.disconnect(false, false);
  WiFi.mode(WIFI_AP_STA);
  WiFi.softAPsetHostname(mdnsHostname_);
  if (!WiFi.softAPConfig(kSoftApIp, kSoftApGateway, kSoftApSubnet)) {
    WARNING("[Provisioning] WiFi.softAPConfig returned false; continuing with default AP IP.");
  }

  String mac = WiFi.macAddress();
  mac.replace(":", "");
  String suffix = mac.substring(mac.length() > 6 ? mac.length() - 6 : 0);
  String defaultApSsid = "Achaemenid-" + suffix;
  String defaultApPassword = "Setup-" + suffix;
  apSsid_ = defaultApSsid;
  String apPassword = defaultApPassword;

  Preferences apPrefs;
  if (apPrefs.begin("AchaemenidNet", true)) {
    if (apPrefs.getBool("apConfigured", false)) {
      String customSsid = apPrefs.getString("apSsid", "");
      String customPass = apPrefs.getString("apPass", "");
      if (uniuno::net_config::isValidSoftApCredential(customSsid.c_str(), customPass.c_str())) {
        apSsid_ = customSsid;
        apPassword = customPass;
      } else {
        WARNING("[Provisioning] Stored custom AP credentials in NVS are invalid; falling back to default MAC AP.");
      }
    }
    apPrefs.end();
  }

  if (!WiFi.softAP(apSsid_.c_str(), apPassword.c_str())) {
    if (apSsid_ != defaultApSsid) {
      WARNING("[Provisioning] Custom softAP failed; retrying with default MAC AP.");
      apSsid_ = defaultApSsid;
      apPassword = defaultApPassword;
      if (!WiFi.softAP(apSsid_.c_str(), apPassword.c_str())) {
        ERROR("[Provisioning] Could not start setup access point.");
        return;
      }
    } else {
      ERROR("[Provisioning] Could not start setup access point.");
      return;
    }
  }

  // Print the exact credentials passed to WiFi.softAP so users can join the device AP.
  // The password is intentionally visible on Serial for local provisioning.
  const String apIp = WiFi.softAPIP().toString();
  Serial.println();
  Serial.println("========== HOME-CONTROL ACCESS POINT ==========");
  uniuno::fmt_util::serialPrintf("[AP] SSID: %s\n", apSsid_.c_str());
  uniuno::fmt_util::serialPrintf("[AP] Password: %s\n", apPassword.c_str());
  uniuno::fmt_util::serialPrintf("[AP] IP Address: %s\n", apIp.c_str());
  uniuno::fmt_util::serialPrintf("[AP] WebSocket: ws://%s:81\n", apIp.c_str());
  uniuno::fmt_util::serialPrintf("[AP] Setup Portal: http://%s/\n", apIp.c_str());
  Serial.println("================================================");
  Serial.println();

  ensureProvisioningServers();

  // Start wildcard DNS server (UDP 53) so every OS captive check & achaemenid.local resolve to AP IP
  dnsServer_->setErrorReplyCode(DNSReplyCode::NoError);
  dnsServer_->setTTL(uniuno::captive_portal::kDnsTtlSeconds);
  dnsServerStarted_ = dnsServer_->start(uniuno::captive_portal::kDnsPort, "*", WiFi.softAPIP());
  if (!dnsServerStarted_) {
    WARNING("[Provisioning] Failed to start Captive Portal DNS server on UDP/53.");
  }

  // Start ESPmDNS responder so mDNS-capable clients (iOS/macOS/Windows/Android) resolve achaemenid.local
  startMdnsResponder(true);

  registerCaptivePortalRoutes();
  provisioningServer_->begin();
  provisioningServerStarted_ = true;
  // Start local WebSocket even when the phone connects directly to the ESP32 SoftAP.
  if (ctx_.startLocalWebSocketServer) ctx_.startLocalWebSocketServer();
  lastConnectedCheckCycle_ = uniuno::asm_opt::get_cpu_cycle_count();
  setBootState(BootState::PROVISIONING);

  touchProvisioningActivity();
  lastProvisioningIdleCheckMs_ = provisioningLastActivityMs_;

  INFOF(FMT_COMPILE("[Provisioning] Access point '{}' started. Captive Portal active at {} ({})"), apSsid_.c_str(),
        portalUrl_, WiFi.softAPIP().toString().c_str());
}

void BootManager::stopProvisioningPortal() {
  if (dnsServerStarted_ && dnsServer_) {
    dnsServer_->stop();
    dnsServerStarted_ = false;
  }
  if (provisioningServerStarted_ && provisioningServer_) {
    provisioningServer_->stop();
    provisioningServerStarted_ = false;
  }
  provisioningRoutesRegistered_ = false;
  provisioningServer_.reset();
  dnsServer_.reset();
  stopMdnsResponder();
  WiFi.scanDelete();
  uniuno::RadioCoordinator::instance().setWifiScanning(false);
  WiFi.softAPdisconnect(true);
  WiFi.mode(WIFI_STA);
}

void BootManager::pollProvisioningIdleCheck() {
  const unsigned long now = millis();
  if (static_cast<uint32_t>(now - lastProvisioningIdleCheckMs_) >= kProvisioningIdleCheckIntervalMs) {
    lastProvisioningIdleCheckMs_ = now;
    const uint8_t clients = WiFi.softAPgetStationNum();
    if (clients > 0) {
      provisioningLastActivityMs_ = now;
    } else if (uniuno::captive_portal::shouldAutoRetrySavedWifiFromProvisioning(
                   hasSavedWifiNetworks_, clients, now, provisioningLastActivityMs_,
                   uniuno::captive_portal::kDefaultProvisioningIdleRetryMs)) {
      INFO("[Provisioning] No clients connected for 3m. Retrying saved Wi-Fi networks...");
      stopProvisioningPortal();
      beginWifiConnectAttempt(true);
    }
  }
}

uniuno::AsyncState BootManager::monitorTaskThunk(void* ctx) {
  auto* self = static_cast<BootManager*>(ctx);
  if (LIKELY(self != nullptr)) {
    self->pollMonitorStep();
  }
  return uniuno::AsyncState::Pending;
}

void BootManager::pollMonitorStep() {
  const uint8_t gate = hotPollGate_;
  if (LIKELY(gate == POLL_GATE_MONITOR_WIFI)) {
    lastConnectedCheckCycle_ = uniuno::asm_opt::get_cpu_cycle_count();
    if (LIKELY(ctx_.network != nullptr && ctx_.network->isConnected())) {
#if defined(ESP32) && !defined(UNIUNO_NATIVE_TEST)
      // Sleep at 0% CPU when Wi-Fi disconnect event hook is active; wake instantly on disconnect.
      if (!wifiEventRegistered_) {
        monitorTaskHandle_.scheduleAfter(500);
      }
#else
      monitorTaskHandle_.scheduleAfter(500);
#endif
      return;
    }

    const unsigned long now = millis();
    if (!uniuno::asm_opt::is_timer_expired(now, lastReconnectAttempt_ + 5000)) {
      const uint32_t remainingMs = static_cast<uint32_t>((lastReconnectAttempt_ + 5000UL) - now);
      monitorTaskHandle_.scheduleAfter(remainingMs > 5000U ? 500U : (remainingMs < 50U ? 50U : remainingMs));
      return;
    }

    lastReconnectAttempt_ = now;
    if (ctx_.eventBus != nullptr) {
      NetworkStatusEvent netDownEvt{false};
      ctx_.eventBus->dispatch(netDownEvt);
    }
    WARNING("[Network] WiFi disconnected. Retrying saved networks.");
    beginWifiConnectAttempt(false);
    return;
  }

  if (UNLIKELY(gate == POLL_GATE_PROVISIONING)) {
    if (dnsServerStarted_ && dnsServer_) {
      dnsServer_->processNextRequest();
    }
    if (provisioningServer_) {
      provisioningServer_->handleClient();
    }
    pollProvisioningIdleCheck();
    if (hotPollGate_ == POLL_GATE_PROVISIONING) {
      monitorTaskHandle_.scheduleAfter(2);
    }
  }
}

/**
 * @brief High-performance non-blocking loop for network monitoring and provisioning.
 * Kept for standalone / unit-test compatibility; production firmware runs BootManager
 * directly inside the unified Executor via `monitorTaskHandle_` (0% idle CPU).
 */
HOT_PATH void BootManager::loop() {
  const uint8_t gate = hotPollGate_;
  if (LIKELY(gate == POLL_GATE_MONITOR_WIFI)) {
    // 4-cycle CCOUNT hardware throttle: check WiFi status once every 500ms without calling millis()
    if (LIKELY(
            !uniuno::asm_opt::is_cycle_interval_elapsed(lastConnectedCheckCycle_, uniuno::asm_opt::ms_to_cycles(500)))) {
      return;
    }

    if (LIKELY(ctx_.network->isConnected())) return;

    const unsigned long now = millis();
    if (!uniuno::asm_opt::is_timer_expired(now, lastReconnectAttempt_ + 5000)) return;

    lastReconnectAttempt_ = now;
    WARNING("[Network] WiFi disconnected. Retrying saved networks.");
    beginWifiConnectAttempt(false);
    return;
  }

  if (UNLIKELY(gate == POLL_GATE_PROVISIONING)) {
    if (dnsServerStarted_ && dnsServer_) {
      dnsServer_->processNextRequest();
    }
    if (provisioningServer_) {
      provisioningServer_->handleClient();
    }

#if defined(__XTENSA__) || defined(ESP32)
    // Reuse lastConnectedCheckCycle_ as a 3-cycle 1000ms CCOUNT gate (zero extra RAM,
    // eliminates ~100,000 millis() calls/sec during captive portal operation).
    if (LIKELY(
            !uniuno::asm_opt::is_cycle_interval_elapsed(lastConnectedCheckCycle_, uniuno::asm_opt::ms_to_cycles(1000)))) {
      return;
    }
#endif

    pollProvisioningIdleCheck();
  }
}

/**
 * @brief Loads NVS aux nodes, HW modules, and segments using streaming callbacks
 * so only one ~2.5KB SegmentConfig scratch buffer is allocated instead of a ~124KB ParseResult.
 */
__attribute__((noinline)) void BootManager::loadOfflineConfigFromNvs() const {
  INFO("[Boot] Booting up... Loading config from NVS immediately.");

  int restoredAuxNodes = 0;
  int restoredHwModules = 0;
  if (ctx_.auxNodeStorage != nullptr || ctx_.hwModuleStorage != nullptr) {
    std::unique_ptr<ConfigHeaderResult> header(new (std::nothrow) ConfigHeaderResult());
    if (!header) {
      ERROR("[Boot] Out of heap memory allocating NVS metadata buffer.");
      return;
    }

    if (ctx_.auxNodeStorage != nullptr && ctx_.auxNodeManager != nullptr) {
      header->reset();
      if (ctx_.auxNodeStorage->loadAuxNodes(*header)) {
        ctx_.auxNodeManager->clearAllNodes();
        for (int i = 0; i < header->auxNodeCount; ++i) {
          const AuxNodeConfig& node = header->auxNodes[i];
          if (!node.valid) continue;
          ctx_.auxNodeManager->upsertNode(node.nodeId, node.mac, node.pinCapacity, node.chipType, node.name);
        }
        restoredAuxNodes = ctx_.auxNodeManager->getActiveCount();
        ctx_.auxNodeManager->printStatus();
        if (restoredAuxNodes > 0 && ctx_.eventBus != nullptr) {
          AuxNodesBootstrappedEvent auxEvt{restoredAuxNodes};
          ctx_.eventBus->dispatch(auxEvt);
        }
      }
    }

    if (ctx_.hwModuleStorage != nullptr && ctx_.hwModuleManager != nullptr) {
      header->reset();
      if (ctx_.hwModuleStorage->loadHwModules(*header)) {
        ctx_.hwModuleManager->clearAllModules();
        for (int i = 0; i < header->hwModuleCount; ++i) {
          const HwModuleConfig& mod = header->hwModules[i];
          if (!mod.valid) continue;
          ctx_.hwModuleManager->upsertModule(mod);
        }
        restoredHwModules = ctx_.hwModuleManager->getActiveCount();
        ctx_.hwModuleManager->printStatus();
      }
    }
  }

  struct BootApplyContext {
    PinManager* pinManager;
    AuxNodeManager* auxNodeManager;
    HwModuleManager* hwModuleManager;
    int applied;
  };

  BootApplyContext applyCtx{ctx_.pinManager, ctx_.auxNodeManager, ctx_.hwModuleManager, 0};
  auto onBootSegment = [](const SegmentConfig& seg, void* userData) {
    auto* ctx = static_cast<BootApplyContext*>(userData);
    if (ctx == nullptr) return;
    if (ConfigApplier::applySegment(seg, ctx->pinManager, ctx->auxNodeManager, ctx->hwModuleManager)) {
      ++ctx->applied;
    }
  };

  bool loadedSegments = false;
  if (ctx_.segmentStorage != nullptr) {
    if (ctx_.hwModuleManager != nullptr) ctx_.hwModuleManager->beginBatch();
    loadedSegments = ctx_.segmentStorage->loadSegmentConfig(onBootSegment, &applyCtx);
    if (ctx_.hwModuleManager != nullptr) ctx_.hwModuleManager->endBatch();
  }

  if (loadedSegments) {
    ctx_.pinManager->printStatus();
    *ctx_.configLoadedFlag = true;

    Serial.println("==========================================");
    Serial.println("  Instant Boot — Config loaded from NVS   ");
    Serial.println("==========================================");

    ConfigLoadedEvent evt;
    evt.pinCount = applyCtx.applied;
    if (ctx_.eventBus != nullptr) {
      ctx_.eventBus->dispatch(evt);
    }
  } else if (restoredAuxNodes > 0 || restoredHwModules > 0) {
    INFOF(FMT_COMPILE(
              "[Boot] Restored {:d} auxiliary ESP node(s) and {:d} HW module(s) from NVS; no segments configured yet."),
          restoredAuxNodes, restoredHwModules);
  } else {
    WARNING("[Boot] NVS empty or storage unavailable. No configuration loaded. Please push config.");
  }
}

void BootManager::startBootSequenceAsync(const BootContext& ctx) {
  ctx_ = ctx;
  networkReady_ = (ctx_.network != nullptr);
  if (monitorTaskHandle_.isValid()) {
    monitorTaskHandle_.cancel();
  }
  if (ctx_.executor != nullptr) {
    monitorTaskHandle_ =
        ctx_.executor->executeRawEventDriven(&BootManager::monitorTaskThunk, this, uniuno::TaskPriority::Background);
  }
#if defined(ESP32) && !defined(UNIUNO_NATIVE_TEST)
  if (!wifiEventRegistered_ && monitorTaskHandle_.isValid()) {
    // Wake Core 1 monitorTaskHandle_ directly from Core 0 Wi-Fi event task on STA disconnect
    // (TaskHandle::wake() is 100% IRAM & cross-core atomic), eliminating 500ms connected polling.
    wifiDisconnectEventId_ = static_cast<size_t>(WiFi.onEvent(
        [this](WiFiEvent_t, WiFiEventInfo_t) {
          if (this->hotPollGate_ == POLL_GATE_MONITOR_WIFI) {
            this->monitorTaskHandle_.wake();
          }
        },
        ARDUINO_EVENT_WIFI_STA_DISCONNECTED));
    wifiEventRegistered_ = true;
  }
#endif
  syncHotPollGate();

  initMdnsIdentity();

  // بارگذاری بلافاصله تنظیمات از NVS در یک فریم استک مجزا (آزادسازی ۴.۵KB استک قبل از
  // راه‌اندازی WiFi)
  loadOfflineConfigFromNvs();

  hasSavedWifiNetworks_ = hasSavedWifiCredentials();
  if (!hasSavedWifiNetworks_) {
    WARNING("[BootManager] No saved WiFi networks in NVS. Launching Captive Portal immediately.");
    startProvisioningPortal();
    return;
  }

  INFOF(FMT_COMPILE("[BootManager] Starting WiFi connection (mDNS hostname: {})..."), mdnsFqdn_);
  beginWifiConnectAttempt(true);
}
