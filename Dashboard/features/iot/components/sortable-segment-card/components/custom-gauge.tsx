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
import type { AnalogGaugeTone, AnalogGaugeThreshold } from "@/features/iot/utils/analogInput";

const tones: AnalogGaugeTone[] = ["neutral", "accent", "warning", "danger", "success"];

const toneColors: Record<AnalogGaugeTone, string> = {
  accent: "var(--primary)",
  success: "var(--success)",
  warning: "var(--warning)",
  danger: "var(--destructive)",
  neutral: "var(--muted-foreground)",
};

interface CustomGaugeProps {
  value: number;
  min: number;
  max: number;
  title: string;
  unit: string;
  decimals: number;
  startAngle: number;
  endAngle: number;
  tickCount: number;
  cutoffs: AnalogGaugeThreshold[];
  activeTone?: AnalogGaugeTone;
  animationsEnabled?: boolean;
}

export function CustomGauge({
  value,
  min,
  max,
  title,
  unit,
  decimals,
  startAngle,
  endAngle,
  tickCount,
  cutoffs,
  activeTone,
  animationsEnabled = true,
}: CustomGaugeProps) {
  const zones = [
    ...cutoffs.map((cutoff, index) => ({
      to: cutoff.value,
      color: toneColors[tones[index] ?? "accent"],
    })),
    { to: max, color: toneColors[tones[cutoffs.length] ?? "success"] },
  ];

  const activeColor = activeTone
    ? toneColors[activeTone]
    : zoneColor(zones, value, "var(--primary)");

  return (
    <Gauge
      fit="content"
      role="img"
      aria-label={`${title}: ${value.toFixed(decimals)} ${unit}`}
      value={value}
      min={min}
      max={max}
      startAngle={startAngle}
      endAngle={endAngle}
      radius={200}
      padding={56}
      transition={
        animationsEnabled ? { type: "spring", visualDuration: 0.5, bounce: 0.1 } : undefined
      }
    >
      <GaugeTrack width={16} color="var(--muted)" opacity={1} cap="round" offset={0} />
      <GaugeZones zones={zones} width={6} offset={-20} gap={1} cap="butt" opacity={0.9} />
      <GaugeArc width={16} color={activeColor} opacity={1} cap="round" offset={0} />
      {tickCount > 0 ? (
        <GaugeTicks
          count={tickCount}
          length={6}
          width={1.5}
          color="var(--muted-foreground)"
          offset={-34}
          cap="round"
          opacity={0.5}
        />
      ) : null}
      <GaugeDot radius={5} color={activeColor} opacity={1} offset={-54} />
      <GaugeValue
        x={0}
        y={0}
        fontSize={84}
        color="var(--foreground)"
        font="rounded"
        weight="semibold"
        decimals={decimals}
      />
      <GaugeText
        x={0}
        y={68}
        fontSize={28}
        color="var(--muted-foreground)"
        font="sans"
        weight="medium"
      >
        {unit}
      </GaugeText>
      <GaugeText
        x={0}
        y={-72}
        fontSize={22}
        color="var(--muted-foreground)"
        font="sans"
        weight="medium"
      >
        {title}
      </GaugeText>
    </Gauge>
  );
}

interface CompactAnalogGaugeProps {
  value: number;
  min: number;
  max: number;
  ariaLabel: string;
  isAlertHigh?: boolean;
  animationsEnabled?: boolean;
  className?: string;
}

export function CompactAnalogGauge({
  value,
  min,
  max,
  ariaLabel,
  isAlertHigh = false,
  animationsEnabled = true,
  className,
}: CompactAnalogGaugeProps) {
  return (
    <Gauge
      fit="content"
      role="img"
      aria-label={ariaLabel}
      value={value}
      min={min}
      max={max}
      startAngle={90}
      endAngle={270}
      radius={40}
      padding={10}
      transition={
        animationsEnabled ? { type: "spring", visualDuration: 0.45, bounce: 0.1 } : undefined
      }
      className={className}
    >
      <GaugeTrack width={8} color="var(--border-color)" opacity={1} cap="round" />
      <GaugeArc
        width={8}
        color={isAlertHigh ? "var(--accent3)" : "var(--success)"}
        opacity={1}
        cap="round"
      />
    </Gauge>
  );
}
