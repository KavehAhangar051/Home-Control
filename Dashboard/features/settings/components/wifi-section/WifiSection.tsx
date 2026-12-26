import { WifiAccessPointCard } from "./WifiAccessPointCard";
import { WifiNetworksSection } from "./WifiNetworksSection";

export default function WifiSection() {
  return (
    <div className="min-w-0 space-y-fluid-sm">
      <WifiNetworksSection />
      <div className="border-t border-border-color/70 pt-fluid-sm">
        <WifiAccessPointCard />
      </div>
    </div>
  );
}
