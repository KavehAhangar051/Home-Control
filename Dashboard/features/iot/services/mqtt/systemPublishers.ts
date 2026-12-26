import { publishMqttCommand } from "./client";
import { V2_PRESENCE_OFF_FRAME, V2_PRESENCE_ON_FRAME } from "./wireV2";

export const publishPresence = (isVisible: boolean) => {
  const presenceBuf = isVisible ? V2_PRESENCE_ON_FRAME : V2_PRESENCE_OFF_FRAME;

  publishMqttCommand(presenceBuf, `Published presence: ${isVisible}`);
};
