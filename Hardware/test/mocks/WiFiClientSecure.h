#pragma once

class WiFiClientSecure {
public:
    void setInsecure() {}
    void setHandshakeTimeout(unsigned long) {}
    void setTimeout(unsigned long) {}
    void stop() {}
};
