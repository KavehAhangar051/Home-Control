#ifndef ACHAEMENID_CONFIG_PROTOCOL_H
#define ACHAEMENID_CONFIG_PROTOCOL_H

#include "IConfigParser.h"

namespace uniuno {

/**
 * @class AchaemenidConfigProtocol
 * @brief پروتکل متنی مقاوم (Robust Key-Value Protocol) برای تبادل تنظیمات بین سرور و
 * سخت‌افزار
 */
class AchaemenidConfigProtocol : public IConfigParser {
public:
  using SegmentCallback = void (*)(const SegmentConfig& segment, void* userData);

  // تجزیه رشته متنی Key=Value دریافتی از /config/esp به صورت Zero-Allocation
  bool parse(const char* payload, ParseResult& outResult) override;

  // Streaming parser using a single transient SegmentConfig instead of a full MAX_SEGMENTS ParseResult buffer.
  bool parseStream(const char* payload, ConfigHeaderResult* outHeader, SegmentCallback onSegment = nullptr,
                   void* userData = nullptr);

  // چاپ نتیجه تحلیل در سریال (برای دیباگ)
  void printResult(const ParseResult* result);

private:
  // تبدیل رشته پین به عدد صحیح
  int parsePinNumber(const char* pinStr);
};

namespace rule_codec {

bool parseBinaryRuleUpdate(const uint8_t* payload, size_t len, int& outInputPin, RuleConfig& outRule);
bool parseBinaryRuleUpdateV2(const uint8_t* payload, size_t len, int& outInputPin, RuleConfig& outRule);
bool parseBinaryAnalogRangeUpdate(const uint8_t* payload, size_t len, int& outInputPin, RuleConfig& outRule);

} // namespace rule_codec

} // namespace uniuno

#endif // ACHAEMENID_CONFIG_PROTOCOL_H
