import {
  Gauge,
  GaugeArc,
  GaugeDot,
  GaugeText,
  GaugeTicks,
  GaugeTrack,
  GaugeValue,
  GaugeZones,
  zoneColor,
} from "@/components/gauge";

const zones = [
  { to: 10, color: "var(--muted-foreground)" },
  { to: 26, color: "var(--primary)" },
  { to: 40, color: "var(--foreground)" },
];

export function CustomGauge({
  value,
  animationsEnabled = true,
}: {
  value: number;
  animationsEnabled?: boolean;
}) {
  return (
    <Gauge
      role="img"
      aria-label={`LM35 temperature: ${value.toFixed(1)} °C`}
      value={value}
      min={-20}
      max={40}
      startAngle={40}
      endAngle={320}
      radius={200}
      padding={56}
      transition={
        animationsEnabled
          ? { type: "spring", visualDuration: 0.5, bounce: 0.1 }
          : undefined
      }
    >
      <GaugeTrack
        width={16}
        color="var(--muted)"
        opacity={1}
        cap="round"
        offset={0}
      />
      <GaugeZones
        zones={zones}
        width={6}
        offset={-20}
        gap={1}
        cap="butt"
        opacity={0.9}
      />
      <GaugeArc
        width={16}
        color={zoneColor(zones, value, "var(--primary)")}
        opacity={1}
        cap="round"
        offset={0}
      />
      <GaugeTicks
        count={60}
        length={6}
        width={1.5}
        color="var(--muted-foreground)"
        offset={-34}
        cap="round"
        opacity={0.5}
      />
      <GaugeDot
        radius={5}
        color="var(--foreground)"
        opacity={1}
        offset={-54}
      />
      <GaugeValue
        x={0}
        y={0}
        fontSize={84}
        color="var(--foreground)"
        font="rounded"
        weight="semibold"
        decimals={1}
      />
      <GaugeText
        x={0}
        y={68}
        fontSize={28}
        color="var(--muted-foreground)"
        font="sans"
        weight="medium"
      >
        °C
      </GaugeText>
      <GaugeText
        x={0}
        y={-72}
        fontSize={22}
        color="var(--muted-foreground)"
        font="sans"
        weight="medium"
      >
        Cabin
      </GaugeText>
    </Gauge>
  );
}
