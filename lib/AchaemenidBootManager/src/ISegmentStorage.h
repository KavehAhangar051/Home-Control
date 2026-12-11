#pragma once

#include <ConfigTypes.h>

class PinManager;

namespace uniuno {

class ISegmentStorage {
public:
  virtual ~ISegmentStorage() = default;

  using SegmentCallback = void (*)(const SegmentConfig& segment, void* userData);

  /**
   * @brief Save segment configuration.
   * @param parsed The parsed configuration result.
   */
  virtual bool saveSegmentConfig(const ParseResult& parsed) = 0;

  /** Save the live PinManager registry without allocating a MAX_SEGMENTS ParseResult snapshot. */
  virtual bool saveSegmentConfig(const PinManager& pinManager) = 0;

  /**
   * @brief Load segment configuration.
   * @param out The output configuration result.
   * @return true if successful and data was loaded.
   */
  virtual bool loadSegmentConfig(ParseResult& out) = 0;

  /**
   * @brief Stream validated segments from NVS one at a time without allocating a MAX_SEGMENTS ParseResult buffer.
   */
  virtual bool loadSegmentConfig(SegmentCallback onSegment, void* userData) = 0;
};

} // namespace uniuno
