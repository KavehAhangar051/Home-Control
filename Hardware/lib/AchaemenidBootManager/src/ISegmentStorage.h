#pragma once

#include <ConfigTypes.h>

class PinManager;

namespace uniuno {

class ISegmentStorage {
public:
  virtual ~ISegmentStorage() = default;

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
};

} // namespace uniuno
