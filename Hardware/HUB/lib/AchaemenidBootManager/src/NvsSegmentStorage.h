#ifndef NVS_SEGMENT_STORAGE_H
#define NVS_SEGMENT_STORAGE_H

#include "ISegmentStorage.h"
#include <Preferences.h>

namespace uniuno {

class NvsSegmentStorage : public ISegmentStorage {
public:
  NvsSegmentStorage() = default;
  ~NvsSegmentStorage() override = default;

  bool saveSegmentConfig(const ParseResult& parsed) override;
  bool saveSegmentConfig(const PinManager& pinManager) override;
  bool loadSegmentConfig(ParseResult& out) override;
  bool loadSegmentConfig(SegmentCallback onSegment, void* userData) override;
};

} // namespace uniuno

#endif // NVS_SEGMENT_STORAGE_H
