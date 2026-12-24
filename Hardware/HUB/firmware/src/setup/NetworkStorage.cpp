#include "NetworkStorage.h"
#include <NetworkConfigHelper.h>
#include <Preferences.h>
#include <WiFi.h>
#include <Utilities/logging.h>
#include <Optimization/StaticString.h>

Preferences prefs;

bool saveNetworkConfig(const ConfigLoadedEvent& config, bool* outHasSavedWifi) {
  bool wifiChanged = false;
  bool started = prefs.begin("AchaemenidNet", false); // false = read/write
  if (!started) {
    ERROR("[NetworkStorage] Failed to open Preferences");
    return false;
  }

  // Preserve existing WiFi credentials when this event carries no WiFi update.
  // Also retain locally-provisioned Captive Portal Wi-Fi credentials that Cloudflare
  // does not know about so initial get_config never wipes the working router and traps
  // the device back in the Captive Portal loop.
  if (config.hasParsedConfig && config.isWifiProvided()) {
    int prevCount = prefs.getInt("wifiCount", 0);
    if (prevCount < 0) prevCount = 0;
    if (prevCount > 5) prevCount = 5;

    const uint8_t prevPortalMask = prefs.isKey("wifiPortalMask") ? prefs.getUChar("wifiPortalMask", 0) : 0;
    String prevSsid[5];
    String prevPass[5];
    for (int i = 0; i < prevCount; ++i) {
      uniuno::StaticString<8> ssidKey("ssid");
      uniuno::StaticString<8> passKey("pass");
      ssidKey += static_cast<char>('0' + i);
      passKey += static_cast<char>('0' + i);
      prevSsid[i] = prefs.isKey(ssidKey.c_str()) ? prefs.getString(ssidKey.c_str(), "") : "";
      prevPass[i] = prefs.isKey(passKey.c_str()) ? prefs.getString(passKey.c_str(), "") : "";
    }

    String mergedSsid[5];
    String mergedPass[5];
    int mergedCount = 0;
    uint8_t mergedPortalMask = 0;

    const int serverCount = config.wifiCount > 5 ? 5 : (config.wifiCount < 0 ? 0 : config.wifiCount);
    for (int i = 0; i < serverCount && mergedCount < 5; ++i) {
      if (config.wifi[i].ssid[0] == '\0') continue;
      bool dup = false;
      for (int k = 0; k < mergedCount; ++k) {
        if (mergedSsid[k] == config.wifi[i].ssid) {
          dup = true;
          break;
        }
      }
      if (!dup) {
        mergedSsid[mergedCount] = config.wifi[i].ssid;
        mergedPass[mergedCount] = config.wifi[i].password;
        ++mergedCount;
      }
    }

    const String activeStaSsid = (WiFi.status() == WL_CONNECTED) ? WiFi.SSID() : String();
    for (int j = 0; j < prevCount; ++j) {
      if ((prevPortalMask & static_cast<uint8_t>(1U << j)) == 0 || prevSsid[j].length() == 0) {
        continue;
      }
      bool alreadyInServer = false;
      for (int k = 0; k < mergedCount; ++k) {
        if (mergedSsid[k] == prevSsid[j]) {
          alreadyInServer = true;
          break;
        }
      }
      if (alreadyInServer) continue;

      if (mergedCount < 5) {
        mergedSsid[mergedCount] = prevSsid[j];
        mergedPass[mergedCount] = prevPass[j];
        mergedPortalMask |= static_cast<uint8_t>(1U << mergedCount);
        ++mergedCount;
      } else if (activeStaSsid.length() > 0 && activeStaSsid == prevSsid[j]) {
        mergedSsid[4] = prevSsid[j];
        mergedPass[4] = prevPass[j];
        mergedPortalMask |= static_cast<uint8_t>(1U << 4);
      }
    }

    if (prevCount != mergedCount) {
      wifiChanged = true;
      prefs.putInt("wifiCount", mergedCount);
    }
    for (int i = 0; i < mergedCount; ++i) {
      uniuno::StaticString<8> ssidKey("ssid");
      uniuno::StaticString<8> passKey("pass");
      ssidKey += static_cast<char>('0' + i);
      passKey += static_cast<char>('0' + i);

      if (i >= prevCount || prevSsid[i] != mergedSsid[i]) {
        wifiChanged = true;
        prefs.putString(ssidKey.c_str(), mergedSsid[i]);
        INFOF(FMT_COMPILE("[NetworkStorage] Updated WiFi SSID slot {:d}."), i + 1);
      }
      if (i >= prevCount || prevPass[i] != mergedPass[i]) {
        wifiChanged = true;
        prefs.putString(passKey.c_str(), mergedPass[i]);
        INFO("[NetworkStorage] Updated WiFi password.");
      }
    }
    for (int i = mergedCount; i < 5; ++i) {
      uniuno::StaticString<8> ssidKey("ssid");
      uniuno::StaticString<8> passKey("pass");
      ssidKey += static_cast<char>('0' + i);
      passKey += static_cast<char>('0' + i);
      if (prefs.isKey(ssidKey.c_str())) {
        wifiChanged = true;
        prefs.remove(ssidKey.c_str());
      }
      if (prefs.isKey(passKey.c_str())) {
        wifiChanged = true;
        prefs.remove(passKey.c_str());
      }
    }
    if (!prefs.isKey("wifiPortalMask") || prevPortalMask != mergedPortalMask) {
      prefs.putUChar("wifiPortalMask", mergedPortalMask);
    }
  }

  if (config.hasParsedConfig && config.isApProvided()) {
    const bool prevApConfigured = prefs.getBool("apConfigured", false);
    const bool nextApConfigured = config.isApValid();
    if (prevApConfigured != nextApConfigured) {
      prefs.putBool("apConfigured", nextApConfigured);
    }
    if (nextApConfigured) {
      const char* nextApSsid = config.getApSsid();
      const char* nextApPass = config.getApPassword();
      const String prevApSsid = prefs.getString("apSsid", "");
      const String prevApPass = prefs.getString("apPass", "");
      if (prevApSsid != nextApSsid) {
        prefs.putString("apSsid", nextApSsid);
        INFOF(FMT_COMPILE("[NetworkStorage] Updated custom AP SSID: '{}'"), nextApSsid);
      }
      if (prevApPass != nextApPass) {
        prefs.putString("apPass", nextApPass);
        INFO("[NetworkStorage] Updated custom AP password.");
      }
    } else {
      if (prefs.isKey("apSsid")) prefs.remove("apSsid");
      if (prefs.isKey("apPass")) prefs.remove("apPass");
      if (prevApConfigured) {
        INFO("[NetworkStorage] Cleared custom AP config (reverted to MAC default).");
      }
    }
  }

  if (config.hasParsedConfig && config.isMdnsProvided()) {
    const char* nextMdns = config.getMdnsHost();
    const String prevMdns = prefs.getString("mdnsHost", "");
    if (nextMdns[0] == '\0') {
      if (prevMdns.length() > 0) {
        prefs.remove("mdnsHost");
        INFO("[NetworkStorage] Reset custom mDNS hostname to default.");
      }
    } else if (prevMdns != nextMdns) {
      prefs.putString("mdnsHost", nextMdns);
      INFOF(FMT_COMPILE("[NetworkStorage] Updated mDNS hostname: '{}'"), nextMdns);
    }
  }

  // Save MQTT
  if (config.mqtt.valid) {
    String currentHost = prefs.getString("mqHost", "");
    if (currentHost != config.mqtt.host) {
      prefs.putString("mqHost", config.mqtt.host);
      INFOF(FMT_COMPILE("[NetworkStorage] MQTT Host updated: '{}' -> '{}'"), currentHost.c_str(), config.mqtt.host);
    }

    String currentTopic = prefs.getString("mqTopic", "");
    if (currentTopic != config.mqtt.baseTopic) {
      prefs.putString("mqTopic", config.mqtt.baseTopic);
      INFOF(FMT_COMPILE("[NetworkStorage] MQTT Topic updated: '{}' -> '{}'"), currentTopic.c_str(),
            config.mqtt.baseTopic);
    }

    int currentPort = prefs.getInt("mqPort", -1);
    if (currentPort != config.mqtt.port) {
      prefs.putInt("mqPort", config.mqtt.port);
    }

    int currentQos = prefs.getInt("mqQos", -1);
    if (currentQos != config.mqtt.qos) {
      prefs.putInt("mqQos", config.mqtt.qos);
    }

    String currentUser = prefs.getString("mqUser", "");
    if (currentUser != config.mqtt.user) {
      if (config.mqtt.user[0] == '\0')
        prefs.remove("mqUser");
      else
        prefs.putString("mqUser", config.mqtt.user);
    }

    String currentPass = prefs.getString("mqPass", "");
    if (currentPass != config.mqtt.password) {
      if (config.mqtt.password[0] == '\0')
        prefs.remove("mqPass");
      else
        prefs.putString("mqPass", config.mqtt.password);
    }

    if (!prefs.getBool("mqValid", false)) {
      prefs.putBool("mqValid", true);
    }
  }

  if (outHasSavedWifi != nullptr) {
    *outHasSavedWifi = (prefs.getInt("wifiCount", 0) > 0);
  }
  prefs.end();
  INFO("Network configuration saved to NVS (Preferences)");
  return wifiChanged;
}

void loadNetworkConfig(String ssid[5], String pass[5], int& count, MqttConfig& mqttConfig) {
  mqttConfig.reset();
  // Open writable: stale broker settings must be migrated instead of silently
  // overriding the current firmware defaults forever.
  bool started = prefs.begin("AchaemenidNet", false);
  if (!started) {
    WARNING("[NetworkStorage] Preferences empty or failed to open");
    count = 0;
    return;
  }

  count = prefs.getInt("wifiCount", 0);
  if (count < 0) count = 0;
  if (count > 5) count = 5;

  for (int i = 0; i < count; i++) {
    uniuno::StaticString<8> ssidKey("ssid");
    uniuno::StaticString<8> passKey("pass");
    ssidKey += static_cast<char>('0' + i);
    passKey += static_cast<char>('0' + i);

    ssid[i] = prefs.getString(ssidKey.c_str(), "");
    pass[i] = prefs.getString(passKey.c_str(), "");
    INFOF(FMT_COMPILE("[NetworkStorage] Stored WiFi network {:d} - SSID: '{}' (passLen={:d})"), i + 1, ssid[i].c_str(),
          static_cast<unsigned int>(pass[i].length()));
  }

  bool mqValid = prefs.getBool("mqValid", false);
  if (mqValid) {
    String host = prefs.getString("mqHost", "");
    String topic = prefs.getString("mqTopic", "");
    // Avoid noisy NOT_FOUND errors on devices upgraded from firmware versions
    // that did not persist MQTT credentials.
    String user = prefs.isKey("mqUser") ? prefs.getString("mqUser", "") : "";
    String mqPass = prefs.isKey("mqPass") ? prefs.getString("mqPass", "") : "";
    int port = uniuno::net_config::sanitizeMqttPort(prefs.getInt("mqPort", uniuno::net_config::kDefaultMqttPort));
    int qos = uniuno::net_config::sanitizeMqttQos(prefs.getInt("mqQos", uniuno::net_config::kDefaultMqttQos));

    // One-time migration: the previous public EMQX endpoint was persisted in NVS.
    // NVS currently wins over ProjectConfig.h, so changing compile-time defaults
    // alone can never move an already-provisioned device to mqtty.
    // Invalidate only the known legacy EMQX configuration and let main.cpp apply
    // the current broker defaults. Preserve Wi-Fi and all device configuration.
    if (host == "broker.emqx.io" || port == 1883) {
      WARNINGF(FMT_COMPILE("[NetworkStorage] Migrating legacy MQTT endpoint '{}:{:d}' to firmware defaults."),
               host.c_str(), port);
      prefs.remove("mqHost");
      prefs.remove("mqPort");
      prefs.remove("mqUser");
      prefs.remove("mqPass");
      prefs.remove("mqTopic");
      prefs.remove("mqQos");
      prefs.remove("mqValid");
      prefs.end();
      mqttConfig.reset();
      return;
    }

    char normalizedTopic[64] = {0};
    if (uniuno::net_config::isValidMqttHost(host.c_str()) &&
        uniuno::net_config::normalizeMqttBaseTopic(topic.c_str(), normalizedTopic, sizeof(normalizedTopic))) {
      uniuno::net_config::copySafeString(mqttConfig.host, sizeof(mqttConfig.host), host.c_str());
      uniuno::net_config::copySafeString(mqttConfig.baseTopic, sizeof(mqttConfig.baseTopic), normalizedTopic);
      uniuno::net_config::copySafeString(mqttConfig.user, sizeof(mqttConfig.user), user.c_str());
      uniuno::net_config::copySafeString(mqttConfig.password, sizeof(mqttConfig.password), mqPass.c_str());
      mqttConfig.port = port;
      mqttConfig.qos = qos;
      mqttConfig.valid = true;

      INFOF(FMT_COMPILE("[NetworkStorage] Stored MQTT Config - Host: '{}', Port: {:d}, Topic: '{}', QOS: {:d}"),
            mqttConfig.host, mqttConfig.port, mqttConfig.baseTopic, mqttConfig.qos);
    } else {
      mqttConfig.valid = false;
      WARNING("[NetworkStorage] Stored MQTT config in NVS is invalid; ignoring.");
    }
  } else {
    mqttConfig.valid = false;
    INFO("[NetworkStorage] No valid MQTT config stored.");
  }

  prefs.end();
  INFOF(FMT_COMPILE("[NetworkStorage] Loaded {:d} WiFi networks and MQTT config from NVS"), count);
}
