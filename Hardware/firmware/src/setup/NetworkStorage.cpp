#include "NetworkStorage.h"
#include <NetworkConfigHelper.h>
#include <Preferences.h>
#include <Utilities/logging.h>
#include <Optimization/StaticString.h>

Preferences prefs;

bool saveNetworkConfig(const ConfigLoadedEvent& config) {
  bool wifiChanged = false;
  bool started = prefs.begin("AchaemenidNet", false); // false = read/write
  if (!started) {
    ERROR("[NetworkStorage] Failed to open Preferences");
    return false;
  }

  // Preserve existing WiFi credentials when this event carries no WiFi update.
  // This is important for the boot-time ConfigLoadedEvent restored from NVS.
  if (config.hasParsedConfig && config.parsed != nullptr && config.parsed->wifiProvided) {
    int wifiCount = config.wifiCount > 5 ? 5 : (config.wifiCount < 0 ? 0 : config.wifiCount);
    int currentCount = prefs.getInt("wifiCount", 0);
    if (currentCount != wifiCount) {
      wifiChanged = true;
      prefs.putInt("wifiCount", wifiCount);
    }
    for (int i = 0; i < wifiCount; i++) {
      uniuno::StaticString<8> ssidKey("ssid");
      uniuno::StaticString<8> passKey("pass");
      ssidKey += static_cast<char>('0' + i);
      passKey += static_cast<char>('0' + i);

      String currentSsid = prefs.getString(ssidKey.c_str(), "");
      String currentPass = prefs.getString(passKey.c_str(), "");
      if (currentSsid != config.wifi[i].ssid) {
        wifiChanged = true;
        prefs.putString(ssidKey.c_str(), config.wifi[i].ssid);
        INFOF("[NetworkStorage] Updated WiFi SSID slot %d.", i + 1);
      }
      if (currentPass != config.wifi[i].password) {
        wifiChanged = true;
        prefs.putString(passKey.c_str(), config.wifi[i].password);
        INFO("[NetworkStorage] Updated WiFi password.");
      }
    }
    for (int i = wifiCount; i < 5; ++i) {
      uniuno::StaticString<8> ssidKey("ssid");
      uniuno::StaticString<8> passKey("pass");
      ssidKey += static_cast<char>('0' + i);
      passKey += static_cast<char>('0' + i);
      if (prefs.isKey(ssidKey.c_str()) || prefs.isKey(passKey.c_str())) wifiChanged = true;
      prefs.remove(ssidKey.c_str());
      prefs.remove(passKey.c_str());
    }
  }

  if (config.hasParsedConfig && config.parsed != nullptr && config.parsed->apProvided) {
    const bool prevApConfigured = prefs.getBool("apConfigured", false);
    const bool nextApConfigured = config.parsed->apValid;
    if (prevApConfigured != nextApConfigured) {
      prefs.putBool("apConfigured", nextApConfigured);
    }
    if (nextApConfigured) {
      const String prevApSsid = prefs.getString("apSsid", "");
      const String prevApPass = prefs.getString("apPass", "");
      if (prevApSsid != config.parsed->apSsid) {
        prefs.putString("apSsid", config.parsed->apSsid);
        INFOF("[NetworkStorage] Updated custom AP SSID: '%s'", config.parsed->apSsid);
      }
      if (prevApPass != config.parsed->apPassword) {
        prefs.putString("apPass", config.parsed->apPassword);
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

  if (config.hasParsedConfig && config.parsed != nullptr && config.parsed->mdnsProvided) {
    const String prevMdns = prefs.getString("mdnsHost", "");
    if (config.parsed->mdnsHost[0] == '\0') {
      if (prevMdns.length() > 0) {
        prefs.remove("mdnsHost");
        INFO("[NetworkStorage] Reset custom mDNS hostname to default.");
      }
    } else if (prevMdns != config.parsed->mdnsHost) {
      prefs.putString("mdnsHost", config.parsed->mdnsHost);
      INFOF("[NetworkStorage] Updated mDNS hostname: '%s'", config.parsed->mdnsHost);
    }
  }

  // Save MQTT
  if (config.mqtt.valid) {
    String currentHost = prefs.getString("mqHost", "");
    if (currentHost != config.mqtt.host) {
      prefs.putString("mqHost", config.mqtt.host);
      INFOF("[NetworkStorage] MQTT Host updated: '%s' -> '%s'", currentHost.c_str(), config.mqtt.host);
    }

    String currentTopic = prefs.getString("mqTopic", "");
    if (currentTopic != config.mqtt.baseTopic) {
      prefs.putString("mqTopic", config.mqtt.baseTopic);
      INFOF("[NetworkStorage] MQTT Topic updated: '%s' -> '%s'", currentTopic.c_str(), config.mqtt.baseTopic);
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
    INFOF("[NetworkStorage] Stored WiFi network %d - SSID: '%s'", i + 1, ssid[i].c_str());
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
      WARNINGF("[NetworkStorage] Migrating legacy MQTT endpoint '%s:%d' to firmware "
               "defaults.", host.c_str(), port);
      prefs.remove("mqValid");
      prefs.remove("mqHost");
      prefs.remove("mqPort");
      prefs.remove("mqUser");
      prefs.remove("mqPass");
      prefs.remove("mqTopic");
      prefs.remove("mqQos");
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

      INFOF("[NetworkStorage] Stored MQTT Config - Host: '%s', Port: %d, Topic: '%s', QOS: %d", mqttConfig.host,
            mqttConfig.port, mqttConfig.baseTopic, mqttConfig.qos);
    } else {
      mqttConfig.valid = false;
      WARNING("[NetworkStorage] Stored MQTT config in NVS is invalid; ignoring.");
    }
  } else {
    mqttConfig.valid = false;
    INFO("[NetworkStorage] No valid MQTT config stored.");
  }

  prefs.end();
  INFOF("[NetworkStorage] Loaded %d WiFi networks and MQTT config from NVS", count);
}
