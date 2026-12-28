import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

function withPackage(packageName, source) {
    return source.replaceAll("__PACKAGE__", packageName);
}

const PERFORMANCE_PRESET = `package __PACKAGE__;

public enum PerformancePreset {
    AUTO,
    FASTEST,
    BALANCED,
    LOW_POWER
}
`;

const DEVICE_CAPABILITIES = `package __PACKAGE__;

public final class DeviceCapabilities {
    private final boolean arm64;
    private final boolean dotProd;
    private final boolean i8mm;
    private final int totalCores;
    private final int bigCoreCount;
    private final long totalRamMb;
    private final boolean powerSaveMode;
    private final int thermalStatus;

    public DeviceCapabilities(
            boolean arm64,
            boolean dotProd,
            boolean i8mm,
            int totalCores,
            int bigCoreCount,
            long totalRamMb,
            boolean powerSaveMode,
            int thermalStatus
    ) {
        this.arm64 = arm64;
        this.dotProd = dotProd;
        this.i8mm = i8mm;
        this.totalCores = Math.max(1, totalCores);
        this.bigCoreCount = Math.max(0, Math.min(this.totalCores, bigCoreCount));
        this.totalRamMb = Math.max(0L, totalRamMb);
        this.powerSaveMode = powerSaveMode;
        this.thermalStatus = Math.max(0, thermalStatus);
    }

    public boolean isArm64() {
        return arm64;
    }

    public boolean hasDotProd() {
        return dotProd;
    }

    public boolean hasI8mm() {
        return i8mm;
    }

    public int totalCores() {
        return totalCores;
    }

    public int bigCoreCount() {
        return bigCoreCount;
    }

    public long totalRamMb() {
        return totalRamMb;
    }

    public boolean isPowerSaveMode() {
        return powerSaveMode;
    }

    public int thermalStatus() {
        return thermalStatus;
    }

    public String socTier() {
        if (!arm64) {
            return "legacy_arm32";
        }
        if ((dotProd || i8mm) && totalRamMb >= 6144L && bigCoreCount >= 3) {
            return "flagship";
        }
        if (totalRamMb > 0L && totalRamMb < 3072L) {
            return "budget";
        }
        return "midrange";
    }
}
`;

const DEVICE_COMPUTE_PROFILE = `package __PACKAGE__;

public final class DeviceComputeProfile {
    private final PerformancePreset preset;
    private final String socTier;
    private final int alwaysOnThreads;
    private final int pttThreads;
    private final int alwaysOnBeam;
    private final int pttBeam;
    private final boolean lowCpu;
    private final boolean pinToBigCores;
    private final long maxWakeWindowMs;
    private final long commandWindowMs;
    private final int benchmarkedThreads;

    public DeviceComputeProfile(
            PerformancePreset preset,
            String socTier,
            int alwaysOnThreads,
            int pttThreads,
            int alwaysOnBeam,
            int pttBeam,
            boolean lowCpu,
            boolean pinToBigCores,
            long maxWakeWindowMs,
            long commandWindowMs,
            int benchmarkedThreads
    ) {
        this.preset = preset == null ? PerformancePreset.AUTO : preset;
        this.socTier = socTier == null ? "midrange" : socTier;
        this.alwaysOnThreads = clamp(alwaysOnThreads, 1, 6);
        this.pttThreads = clamp(pttThreads, 1, 6);
        this.alwaysOnBeam = clamp(alwaysOnBeam, 1, 4);
        this.pttBeam = clamp(pttBeam, 1, 4);
        this.lowCpu = lowCpu;
        this.pinToBigCores = pinToBigCores;
        this.maxWakeWindowMs = Math.max(1200L, maxWakeWindowMs);
        this.commandWindowMs = Math.max(2500L, commandWindowMs);
        this.benchmarkedThreads = Math.max(0, Math.min(6, benchmarkedThreads));
    }

    public PerformancePreset preset() {
        return preset;
    }

    public String socTier() {
        return socTier;
    }

    public int alwaysOnThreads() {
        return alwaysOnThreads;
    }

    public int pttThreads() {
        return pttThreads;
    }

    public int alwaysOnBeam() {
        return alwaysOnBeam;
    }

    public int pttBeam() {
        return pttBeam;
    }

    public boolean lowCpu() {
        return lowCpu;
    }

    public boolean pinToBigCores() {
        return pinToBigCores;
    }

    public long maxWakeWindowMs() {
        return maxWakeWindowMs;
    }

    public long commandWindowMs() {
        return commandWindowMs;
    }

    public int benchmarkedThreads() {
        return benchmarkedThreads;
    }

    private static int clamp(int value, int min, int max) {
        return Math.max(min, Math.min(max, value));
    }
}
`;

const DEVICE_COMPUTE_PROFILE_RESOLVER = `package __PACKAGE__;

public final class DeviceComputeProfileResolver {
    // Speaking windows are strictly safety fuses against a stuck mic or endless TV
    // broadcast, never a speed/battery dial. Every preset and SoC tier shares the
    // exact same generous limits so FASTEST never cuts off the user mid-sentence.
    public static final long UNIFORM_MAX_WAKE_WINDOW_MS = 2500L;
    public static final long UNIFORM_COMMAND_WINDOW_MS = 6000L;

    private DeviceComputeProfileResolver() {
    }

    public static DeviceComputeProfile resolve(
            DeviceCapabilities caps,
            PerformancePreset requestedPreset,
            int benchmarkedThreads
    ) {
        DeviceCapabilities safeCaps = caps == null
                ? new DeviceCapabilities(true, false, false, 4, 0, 4096L, false, 0)
                : caps;
        PerformancePreset preset = requestedPreset == null ? PerformancePreset.AUTO : requestedPreset;
        String tier = safeCaps.socTier();
        boolean thermalThrottled = safeCaps.thermalStatus() >= 2;
        boolean powerConstrained = safeCaps.isPowerSaveMode() || thermalThrottled;
        boolean heterogeneous = safeCaps.bigCoreCount() >= 2 && safeCaps.bigCoreCount() < safeCaps.totalCores();
        int usableBig = safeCaps.bigCoreCount() > 0 ? safeCaps.bigCoreCount() : safeCaps.totalCores();
        int maxSafeThreads = Math.min(6, Math.max(1, usableBig));

        int alwaysOnThreads;
        int pttThreads;
        int alwaysOnBeam = 1;
        int pttBeam = 1;
        boolean lowCpu = false;
        long maxWakeWindowMs = UNIFORM_MAX_WAKE_WINDOW_MS;
        long commandWindowMs = UNIFORM_COMMAND_WINDOW_MS;

        if ("flagship".equals(tier)) {
            alwaysOnThreads = Math.min(4, maxSafeThreads);
            pttThreads = Math.min(4, maxSafeThreads);
            // Beam 2 only costs capture-time decode (episodic); idle stays VAD-gated.
            alwaysOnBeam = 2;
            pttBeam = (preset == PerformancePreset.BALANCED || preset == PerformancePreset.AUTO) ? 2 : 1;
        } else if ("midrange".equals(tier)) {
            // Reserve 1 big core for OS/UI/AudioRecord when 4+ big cores exist (e.g. Snapdragon 680 4xA73).
            alwaysOnThreads = usableBig >= 4 ? 3 : Math.min(2, maxSafeThreads);
            pttThreads = Math.min(4, maxSafeThreads);
            // Beam 2 only costs CPU during VAD-triggered captures (never in
            // standby), so it buys recognition accuracy almost for free.
            alwaysOnBeam = 2;
            // PTT is user-initiated and short: beam 2 buys accuracy for ~free.
            pttBeam = 2;
        } else if ("budget".equals(tier)) {
            alwaysOnThreads = Math.min(2, maxSafeThreads);
            pttThreads = Math.min(3, maxSafeThreads);
            alwaysOnBeam = 1;
            pttBeam = 2;
        } else {
            alwaysOnThreads = Math.min(2, maxSafeThreads);
            pttThreads = Math.min(2, maxSafeThreads);
            alwaysOnBeam = 1;
            pttBeam = 1;
            lowCpu = true;
        }

        // Benchmarked threads are clamped to 1..6 and then to the usable big-core count.
        if (benchmarkedThreads >= 1 && !powerConstrained) {
            int bench = Math.min(6, benchmarkedThreads);
            alwaysOnThreads = Math.min(maxSafeThreads, bench);
            pttThreads = Math.min(maxSafeThreads, Math.max(bench, pttThreads));
        }

        if (preset == PerformancePreset.FASTEST && !powerConstrained) {
            // Tune decode compute only; never shrink wake/command speaking windows.
            alwaysOnThreads = Math.min(4, maxSafeThreads);
            pttThreads = Math.min(6, maxSafeThreads);
            alwaysOnBeam = 1;
            pttBeam = 1;
            lowCpu = false;
        } else if (preset == PerformancePreset.LOW_POWER || powerConstrained) {
            alwaysOnThreads = Math.min(2, maxSafeThreads);
            pttThreads = Math.min(2, maxSafeThreads);
            alwaysOnBeam = 1;
            pttBeam = 1;
            lowCpu = true;
        }

        return new DeviceComputeProfile(
                preset,
                tier,
                alwaysOnThreads,
                pttThreads,
                alwaysOnBeam,
                pttBeam,
                lowCpu,
                heterogeneous,
                maxWakeWindowMs,
                commandWindowMs,
                benchmarkedThreads
        );
    }
}
`;

const DEVICE_HARDWARE_PROBE = `package __PACKAGE__;

import android.app.ActivityManager;
import android.content.Context;
import android.os.Build;
import android.os.PowerManager;
import java.io.BufferedReader;
import java.io.FileReader;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public final class DeviceHardwareProbe {
    private DeviceHardwareProbe() {
    }

    public static DeviceCapabilities probe(Context context) {
        boolean arm64 = isArm64Abi();
        CpuFeatureFlags flags = readCpuFeatures();
        CoreTopology topology = readCoreTopology();
        long totalRamMb = readTotalRamMb(context);
        boolean powerSave = false;
        int thermal = 0;
        if (context != null) {
            try {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    powerSave = pm.isPowerSaveMode();
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        thermal = pm.getCurrentThermalStatus();
                    }
                }
            } catch (RuntimeException ignored) {
            }
        }
        return new DeviceCapabilities(
                arm64,
                flags.dotProd,
                flags.i8mm,
                topology.totalCores,
                topology.bigCoreCount,
                totalRamMb,
                powerSave,
                thermal
        );
    }

    private static boolean isArm64Abi() {
        String[] abis = Build.SUPPORTED_ABIS;
        if (abis == null) {
            return false;
        }
        for (int i = 0; i < abis.length; i++) {
            if ("arm64-v8a".equals(abis[i])) {
                return true;
            }
        }
        return false;
    }

    private static final class CpuFeatureFlags {
        final boolean dotProd;
        final boolean i8mm;

        CpuFeatureFlags(boolean dotProd, boolean i8mm) {
            this.dotProd = dotProd;
            this.i8mm = i8mm;
        }
    }

    private static CpuFeatureFlags readCpuFeatures() {
        boolean dotProd = false;
        boolean i8mm = false;
        BufferedReader reader = null;
        try {
            reader = new BufferedReader(new FileReader("/proc/cpuinfo"));
            String line;
            while ((line = reader.readLine()) != null) {
                String lower = line.toLowerCase(Locale.US);
                if (lower.startsWith("features")) {
                    if (lower.contains("asimddp") || lower.contains("dotprod")) {
                        dotProd = true;
                    }
                    if (lower.contains("i8mm")) {
                        i8mm = true;
                    }
                }
            }
        } catch (IOException ignored) {
        } finally {
            closeQuietly(reader);
        }
        return new CpuFeatureFlags(dotProd, i8mm);
    }

    private static final class CoreTopology {
        final int totalCores;
        final int bigCoreCount;

        CoreTopology(int totalCores, int bigCoreCount) {
            this.totalCores = totalCores;
            this.bigCoreCount = bigCoreCount;
        }
    }

    private static CoreTopology readCoreTopology() {
        int fallbackCores = Math.max(1, Runtime.getRuntime().availableProcessors());
        List<Long> freqs = new ArrayList<>();
        long maxFreq = 0L;
        for (int cpu = 0; cpu < 64; cpu++) {
            String freqPath = "/sys/devices/system/cpu/cpu" + cpu + "/cpufreq/cpuinfo_max_freq";
            String raw = readSingleLine(freqPath);
            if (raw == null) {
                continue;
            }
            try {
                long khz = Long.parseLong(raw.trim());
                if (khz > 0L) {
                    freqs.add(Long.valueOf(khz));
                    if (khz > maxFreq) {
                        maxFreq = khz;
                    }
                }
            } catch (NumberFormatException ignored) {
            }
        }
        if (freqs.isEmpty() || maxFreq <= 0L) {
            return new CoreTopology(fallbackCores, 0);
        }
        int big = 0;
        for (int i = 0; i < freqs.size(); i++) {
            if (freqs.get(i).longValue() * 10L >= maxFreq * 9L) {
                big++;
            }
        }
        return new CoreTopology(Math.max(fallbackCores, freqs.size()), big);
    }

    private static long readTotalRamMb(Context context) {
        if (context == null) {
            return 0L;
        }
        try {
            ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            if (am == null) {
                return 0L;
            }
            ActivityManager.MemoryInfo info = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(info);
            return Math.max(0L, info.totalMem / (1024L * 1024L));
        } catch (RuntimeException ignored) {
            return 0L;
        }
    }

    private static String readSingleLine(String filePath) {
        BufferedReader reader = null;
        try {
            reader = new BufferedReader(new FileReader(filePath));
            return reader.readLine();
        } catch (IOException ignored) {
            return null;
        } finally {
            closeQuietly(reader);
        }
    }

    private static void closeQuietly(BufferedReader reader) {
        if (reader != null) {
            try {
                reader.close();
            } catch (IOException ignored) {
            }
        }
    }
}
`;

const DEVICE_COMPUTE_PROFILE_STORE = `package __PACKAGE__;

import android.content.Context;
import android.content.SharedPreferences;

public final class DeviceComputeProfileStore {
    private static final String PREFS_NAME = "home_control_compute_profile";
    private static final String KEY_PRESET = "preset";
    private static final String KEY_BENCHMARKED_THREADS = "benchmarked_threads";

    private DeviceComputeProfileStore() {
    }

    public static PerformancePreset loadPreset(Context context) {
        if (context == null) {
            return PerformancePreset.AUTO;
        }
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_PRESET, PerformancePreset.AUTO.name());
            return parsePreset(raw);
        } catch (RuntimeException ignored) {
            return PerformancePreset.AUTO;
        }
    }

    public static void savePreset(Context context, PerformancePreset preset) {
        if (context == null) {
            return;
        }
        PerformancePreset safe = preset == null ? PerformancePreset.AUTO : preset;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_PRESET, safe.name()).apply();
    }

    public static int loadBenchmarkedThreads(Context context) {
        if (context == null) {
            return 0;
        }
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            return Math.max(0, Math.min(6, prefs.getInt(KEY_BENCHMARKED_THREADS, 0)));
        } catch (RuntimeException ignored) {
            return 0;
        }
    }

    public static void saveBenchmarkedThreads(Context context, int threads) {
        if (context == null) {
            return;
        }
        int safe = Math.max(0, Math.min(6, threads));
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putInt(KEY_BENCHMARKED_THREADS, safe).apply();
    }

    public static PerformancePreset parsePreset(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return PerformancePreset.AUTO;
        }
        try {
            return PerformancePreset.valueOf(raw.trim().toUpperCase(java.util.Locale.US));
        } catch (IllegalArgumentException ignored) {
            return PerformancePreset.AUTO;
        }
    }
}
`;

const DEVICE_COMPUTE_PROFILE_TEST = `package __PACKAGE__;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class DeviceComputeProfileTest {
    @Test
    public void midrangeSnapdragon680SelectsBalancedPttBeamAndPinnedBigCores() {
        DeviceCapabilities redmiNote11 = new DeviceCapabilities(
                true, false, false, 8, 4, 4096L, false, 0
        );
        DeviceComputeProfile profile = DeviceComputeProfileResolver.resolve(
                redmiNote11, PerformancePreset.AUTO, 0
        );
        assertEquals("midrange", profile.socTier());
        assertEquals(3, profile.alwaysOnThreads());
        assertEquals(4, profile.pttThreads());
        assertEquals(2, profile.alwaysOnBeam());
        assertEquals(2, profile.pttBeam());
        assertFalse(profile.lowCpu());
        assertTrue(profile.pinToBigCores());
    }

    @Test
    public void flagshipWithDotProdAndI8mmGetsHigherBalancedPttBeam() {
        DeviceCapabilities flagship = new DeviceCapabilities(
                true, true, true, 8, 4, 12288L, false, 0
        );
        DeviceComputeProfile balanced = DeviceComputeProfileResolver.resolve(
                flagship, PerformancePreset.AUTO, 0
        );
        assertEquals("flagship", balanced.socTier());
        assertEquals(4, balanced.alwaysOnThreads());
        assertEquals(2, balanced.alwaysOnBeam());
        assertEquals(2, balanced.pttBeam());
        assertFalse(balanced.lowCpu());
        assertTrue(balanced.pinToBigCores());
    }

    @Test
    public void thermalAndPowerSaveOverrideFastestPreset() {
        DeviceCapabilities hotFlagship = new DeviceCapabilities(
                true, true, true, 8, 4, 12288L, false, 2
        );
        DeviceComputeProfile throttled = DeviceComputeProfileResolver.resolve(
                hotFlagship, PerformancePreset.FASTEST, 4
        );
        assertEquals(2, throttled.alwaysOnThreads());
        assertEquals(1, throttled.alwaysOnBeam());
        assertEquals(1, throttled.pttBeam());
        assertTrue(throttled.lowCpu());

        DeviceCapabilities powerSave = new DeviceCapabilities(
                true, false, false, 8, 4, 6144L, true, 0
        );
        assertTrue(DeviceComputeProfileResolver.resolve(powerSave, PerformancePreset.AUTO, 3).lowCpu());
    }

    @Test
    public void legacyArm32AndLowRamStayConservative() {
        DeviceCapabilities arm32 = new DeviceCapabilities(
                false, false, false, 4, 0, 2048L, false, 0
        );
        DeviceComputeProfile arm32Profile = DeviceComputeProfileResolver.resolve(
                arm32, PerformancePreset.AUTO, 0
        );
        assertEquals("legacy_arm32", arm32Profile.socTier());
        assertEquals(2, arm32Profile.alwaysOnThreads());
        assertEquals(1, arm32Profile.alwaysOnBeam());
        assertTrue(arm32Profile.lowCpu());
        assertFalse(arm32Profile.pinToBigCores());

        DeviceCapabilities budget = new DeviceCapabilities(
                true, false, false, 8, 2, 2048L, false, 0
        );
        DeviceComputeProfile budgetProfile = DeviceComputeProfileResolver.resolve(
                budget, PerformancePreset.AUTO, 0
        );
        assertEquals("budget", budgetProfile.socTier());
        assertEquals(2, budgetProfile.alwaysOnThreads());
    }

    @Test
    public void benchmarkedThreadsApplyWhenSafeAndAreClamped() {
        DeviceCapabilities caps = new DeviceCapabilities(
                true, false, false, 8, 4, 6144L, false, 0
        );
        DeviceComputeProfile bench2 = DeviceComputeProfileResolver.resolve(
                caps, PerformancePreset.AUTO, 2
        );
        assertEquals(2, bench2.alwaysOnThreads());
        DeviceComputeProfile benchOver = DeviceComputeProfileResolver.resolve(
                caps, PerformancePreset.AUTO, 12
        );
        assertEquals(4, benchOver.alwaysOnThreads());
    }

    @Test
    public void speakingWindowsStayUniformAcrossAllPresetsAndTiers() {
        DeviceCapabilities flagship = new DeviceCapabilities(
                true, true, true, 8, 4, 12288L, false, 0
        );
        DeviceCapabilities budget = new DeviceCapabilities(
                true, false, false, 8, 2, 2048L, false, 0
        );
        for (PerformancePreset preset : PerformancePreset.values()) {
            DeviceComputeProfile f = DeviceComputeProfileResolver.resolve(flagship, preset, 0);
            DeviceComputeProfile b = DeviceComputeProfileResolver.resolve(budget, preset, 0);
            assertEquals(DeviceComputeProfileResolver.UNIFORM_MAX_WAKE_WINDOW_MS, f.maxWakeWindowMs());
            assertEquals(DeviceComputeProfileResolver.UNIFORM_COMMAND_WINDOW_MS, f.commandWindowMs());
            assertEquals(DeviceComputeProfileResolver.UNIFORM_MAX_WAKE_WINDOW_MS, b.maxWakeWindowMs());
            assertEquals(DeviceComputeProfileResolver.UNIFORM_COMMAND_WINDOW_MS, b.commandWindowMs());
        }
    }
}
`;

const COMPUTE_PROFILE_SOURCES = [
    ["PerformancePreset.java", PERFORMANCE_PRESET],
    ["DeviceCapabilities.java", DEVICE_CAPABILITIES],
    ["DeviceComputeProfile.java", DEVICE_COMPUTE_PROFILE],
    ["DeviceComputeProfileResolver.java", DEVICE_COMPUTE_PROFILE_RESOLVER],
    ["DeviceHardwareProbe.java", DEVICE_HARDWARE_PROBE],
    ["DeviceComputeProfileStore.java", DEVICE_COMPUTE_PROFILE_STORE],
];

export async function prepareDeviceComputeProfile(sourceDirectory, packageName) {
    await mkdir(sourceDirectory, { recursive: true });
    for (const [fileName, template] of COMPUTE_PROFILE_SOURCES) {
        await writeFile(path.join(sourceDirectory, fileName), withPackage(packageName, template));
    }
}

export async function prepareDeviceComputeProfileUnitTests(testDirectory, packageName) {
    await mkdir(testDirectory, { recursive: true });
    await writeFile(
        path.join(testDirectory, "DeviceComputeProfileTest.java"),
        withPackage(packageName, DEVICE_COMPUTE_PROFILE_TEST),
    );
}
