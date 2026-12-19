#ifndef I_AUX_NODE_STORAGE_H
#define I_AUX_NODE_STORAGE_H

#include <AchaemenidConfigProtocol.h>

class AuxNodeManager;

namespace uniuno {

/**
 * @brief Persistence interface for registered auxiliary ESP nodes (MAC addresses & metadata).
 */
class IAuxNodeStorage {
public:
  virtual ~IAuxNodeStorage() = default;
  virtual void saveAuxNodes(const ParseResult& parsed) = 0;
  /** Save registered auxiliary nodes directly without allocating a MAX_SEGMENTS ParseResult buffer. */
  virtual void saveAuxNodes(const AuxNodeManager& auxNodes) = 0;
  virtual bool loadAuxNodes(ParseResult& out) = 0;
  /** Lightweight load into ConfigHeaderResult without allocating a 124KB ParseResult. */
  virtual bool loadAuxNodes(ConfigHeaderResult& out) = 0;
};

} // namespace uniuno

#endif // I_AUX_NODE_STORAGE_H
