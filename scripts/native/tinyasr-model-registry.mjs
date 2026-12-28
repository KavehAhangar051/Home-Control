import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

function withPackage(packageName, source) {
    return source.replaceAll("__PACKAGE__", packageName);
}

const TINY_ASR_MODEL_DESCRIPTOR = `package __PACKAGE__;

public final class TinyAsrModelDescriptor {
    private final String id;
    private final String displayName;
    private final String fileName;
    private final String license;
    private final String defaultLanguage;
    private final long expectedSizeBytes;
    private final String expectedSha256;
    private final boolean userSelectableCustom;

    public TinyAsrModelDescriptor(
            String id,
            String displayName,
            String fileName,
            String license,
            String defaultLanguage,
            long expectedSizeBytes,
            String expectedSha256,
            boolean userSelectableCustom
    ) {
        this.id = id == null ? "" : id;
        this.displayName = displayName == null ? "" : displayName;
        this.fileName = fileName == null ? "" : fileName;
        this.license = license == null ? "" : license;
        this.defaultLanguage = (defaultLanguage == null || defaultLanguage.trim().isEmpty())
                ? "fa"
                : defaultLanguage.trim();
        this.expectedSizeBytes = expectedSizeBytes;
        this.expectedSha256 = expectedSha256 == null ? "" : expectedSha256.trim().toLowerCase(java.util.Locale.US);
        this.userSelectableCustom = userSelectableCustom;
    }

    public String id() {
        return id;
    }

    public String displayName() {
        return displayName;
    }

    public String fileName() {
        return fileName;
    }

    public String license() {
        return license;
    }

    public String defaultLanguage() {
        return defaultLanguage;
    }

    public long expectedSizeBytes() {
        return expectedSizeBytes;
    }

    public String expectedSha256() {
        return expectedSha256;
    }

    public boolean hasPinnedSha256() {
        return !expectedSha256.isEmpty();
    }

    public boolean isUserSelectableCustom() {
        return userSelectableCustom;
    }
}
`;

const TINY_ASR_MODEL_REGISTRY = `package __PACKAGE__;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public final class TinyAsrModelRegistry {
    public static final String ID_PERSIAN_LOMBALO = "persian-lombalo";
    public static final String ID_UPSTREAM_EN_FA = "tinyasr-en-fa-upstream";
    public static final String ID_SHENAVA_RIZEH_V16 = "shenava-rizeh-v1.6";
    public static final String ID_CUSTOM_TZF = "custom-tzf";

    // Verified: SHA-256 of models/en-fa.tzf decompressed from the pinned upstream tarball b96f6cd1 (34619127 bytes).
    private static final String UPSTREAM_EN_FA_SHA256 =
            "35464d05b0f542c898a1194fb7d5abcb99f2743760abcf4dc48934e08a0583c8";
    // Verified: SHA-256 of Reza2kn/Shenava-Rizeh-v1.6 shenava-rizeh-v1.6.tzf (34619127 bytes, TZF3).
    private static final long SHENAVA_RIZEH_V16_SIZE_BYTES = 34619127L;
    private static final String SHENAVA_RIZEH_V16_SHA256 =
            "df181fd7664592c013d0b8346f41331be16c50ddc7ddea8c38bbc3abe9965fc1";

    private static final List<TinyAsrModelDescriptor> MODELS = buildRegistry();

    private TinyAsrModelRegistry() {
    }

    private static List<TinyAsrModelDescriptor> buildRegistry() {
        List<TinyAsrModelDescriptor> list = new ArrayList<>();
        list.add(new TinyAsrModelDescriptor(
                ID_PERSIAN_LOMBALO,
                "Persian Lombalo (en-fa.tzf)",
                TinyAsrModelSpec.MODEL_FILE,
                "GPL-3.0-or-later",
                TinyAsrModelSpec.DEFAULT_LANGUAGE,
                TinyAsrModelSpec.EXPECTED_SIZE_BYTES,
                TinyAsrModelSpec.EXPECTED_SHA256,
                false
        ));
        list.add(new TinyAsrModelDescriptor(
                ID_UPSTREAM_EN_FA,
                "TinyASR Upstream en-fa (TZF3)",
                "en-fa-upstream.tzf",
                "GPL-3.0-or-later",
                "fa",
                34619127L,
                UPSTREAM_EN_FA_SHA256,
                false
        ));
        list.add(new TinyAsrModelDescriptor(
                ID_SHENAVA_RIZEH_V16,
                "Shenava Rizeh v1.6 (fa, TZF3)",
                "shenava-rizeh-v1.6.tzf",
                "GPL-3.0",
                "fa",
                SHENAVA_RIZEH_V16_SIZE_BYTES,
                SHENAVA_RIZEH_V16_SHA256,
                false
        ));
        list.add(new TinyAsrModelDescriptor(
                ID_CUSTOM_TZF,
                "Custom TZF3 Model (A/B Test)",
                "custom-asr.tzf",
                "custom",
                "fa",
                -1L,
                "",
                true
        ));
        return Collections.unmodifiableList(list);
    }

    public static List<TinyAsrModelDescriptor> all() {
        return MODELS;
    }

    public static TinyAsrModelDescriptor findById(String modelId) {
        if (modelId == null || modelId.trim().isEmpty()) {
            return null;
        }
        String key = modelId.trim();
        for (int i = 0; i < MODELS.size(); i++) {
            TinyAsrModelDescriptor item = MODELS.get(i);
            if (item.id().equals(key)) {
                return item;
            }
        }
        return null;
    }

    public static TinyAsrModelDescriptor getOrDefault(String modelId) {
        TinyAsrModelDescriptor found = findById(modelId);
        return found != null ? found : MODELS.get(0);
    }

    public static boolean hasTzf3Magic(byte[] bytes) {
        if (bytes == null || bytes.length < 4) {
            return false;
        }
        return bytes[0] == 'T' && bytes[1] == 'Z' && bytes[2] == 'F' && bytes[3] == '3';
    }

    public static void validateAsrBytes(TinyAsrModelDescriptor descriptor, byte[] modelBytes) {
        if (descriptor == null) {
            throw new TinyAsrUnavailableException("asr_model_unknown", "Unknown ASR model descriptor");
        }
        if (modelBytes == null || modelBytes.length == 0) {
            throw new TinyAsrUnavailableException("asr_model_missing", "TinyASR model payload is missing or empty");
        }
        if (!hasTzf3Magic(modelBytes)) {
            throw new TinyAsrUnavailableException("asr_model_format_invalid", "File is not a valid TZF3 model");
        }
        TinyAsrModelSpec.verifyModelBytes(
                modelBytes,
                descriptor.expectedSizeBytes(),
                descriptor.hasPinnedSha256() ? descriptor.expectedSha256() : null
        );
    }
}
`;

const TINY_ASR_ACTIVE_MODEL_STORE = `package __PACKAGE__;

import android.content.Context;
import android.content.SharedPreferences;

public final class TinyAsrActiveModelStore {
    private static final String PREFS_NAME = "home_control_active_asr_model";
    private static final String KEY_MODEL_ID = "active_model_id";

    private TinyAsrActiveModelStore() {
    }

    public static String loadActiveModelId(Context context) {
        if (context == null) {
            return TinyAsrModelRegistry.ID_PERSIAN_LOMBALO;
        }
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_MODEL_ID, TinyAsrModelRegistry.ID_PERSIAN_LOMBALO);
            return TinyAsrModelRegistry.getOrDefault(raw).id();
        } catch (RuntimeException ignored) {
            return TinyAsrModelRegistry.ID_PERSIAN_LOMBALO;
        }
    }

    public static TinyAsrModelDescriptor saveActiveModelId(Context context, String modelId) {
        TinyAsrModelDescriptor descriptor = TinyAsrModelRegistry.findById(modelId);
        if (descriptor == null) {
            throw new TinyAsrUnavailableException("asr_model_unknown", "Unsupported model id: " + modelId);
        }
        if (context != null) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putString(KEY_MODEL_ID, descriptor.id()).apply();
        }
        return descriptor;
    }
}
`;

const TINY_ASR_MODEL_REGISTRY_TEST = `package __PACKAGE__;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.Test;

public class TinyAsrModelRegistryTest {
    @Test
    public void registryContainsUniqueSafeSideBySideModelFiles() {
        List<TinyAsrModelDescriptor> all = TinyAsrModelRegistry.all();
        assertTrue(all.size() >= 4);
        Set<String> ids = new HashSet<>();
        Set<String> files = new HashSet<>();
        for (int i = 0; i < all.size(); i++) {
            TinyAsrModelDescriptor d = all.get(i);
            assertTrue(TinyAsrModelSpec.isSafeFileName(d.fileName()));
            assertTrue(ids.add(d.id()));
            assertTrue(files.add(d.fileName()));
            assertEquals("fa", d.defaultLanguage());
        }
        assertNotNull(TinyAsrModelRegistry.findById(TinyAsrModelRegistry.ID_PERSIAN_LOMBALO));
        assertNotNull(TinyAsrModelRegistry.findById(TinyAsrModelRegistry.ID_SHENAVA_RIZEH_V16));
        assertNotNull(TinyAsrModelRegistry.findById(TinyAsrModelRegistry.ID_CUSTOM_TZF));
        assertNull(TinyAsrModelRegistry.findById("non-existent-model"));
    }

    @Test
    public void rejectsNonTzf3PayloadsAndAcceptsUnpinnedValidTzf3() {
        TinyAsrModelDescriptor shenava = TinyAsrModelRegistry.findById(TinyAsrModelRegistry.ID_SHENAVA_RIZEH_V16);
        byte[] garbage = "NOT_A_TZF_FILE".getBytes(StandardCharsets.UTF_8);
        try {
            TinyAsrModelRegistry.validateAsrBytes(shenava, garbage);
            fail("Expected format rejection for non-TZF3 payload");
        } catch (TinyAsrUnavailableException expected) {
            assertEquals("asr_model_format_invalid", expected.errorCode());
        }

        byte[] tzf3Stub = "TZF3-valid-test-payload".getBytes(StandardCharsets.UTF_8);
        TinyAsrModelRegistry.validateAsrBytes(TinyAsrModelRegistry.findById(TinyAsrModelRegistry.ID_CUSTOM_TZF), tzf3Stub);
    }

    @Test
    public void persianLombaloRemainsStrictlyPinnedToSizeAndSha256() {
        TinyAsrModelDescriptor lombalo = TinyAsrModelRegistry.findById(TinyAsrModelRegistry.ID_PERSIAN_LOMBALO);
        assertTrue(lombalo.hasPinnedSha256());
        assertEquals(TinyAsrModelSpec.EXPECTED_SIZE_BYTES, lombalo.expectedSizeBytes());
        assertEquals(TinyAsrModelSpec.EXPECTED_SHA256, lombalo.expectedSha256());
        assertFalse(TinyAsrModelRegistry.hasTzf3Magic("TZF2".getBytes(StandardCharsets.UTF_8)));
        assertTrue(TinyAsrModelRegistry.hasTzf3Magic("TZF3".getBytes(StandardCharsets.UTF_8)));
    }
}
`;

const MODEL_REGISTRY_SOURCES = [
    ["TinyAsrModelDescriptor.java", TINY_ASR_MODEL_DESCRIPTOR],
    ["TinyAsrModelRegistry.java", TINY_ASR_MODEL_REGISTRY],
    ["TinyAsrActiveModelStore.java", TINY_ASR_ACTIVE_MODEL_STORE],
];

export async function prepareTinyAsrModelRegistry(sourceDirectory, packageName) {
    await mkdir(sourceDirectory, { recursive: true });
    for (const [fileName, template] of MODEL_REGISTRY_SOURCES) {
        await writeFile(path.join(sourceDirectory, fileName), withPackage(packageName, template));
    }
}

export async function prepareTinyAsrModelRegistryUnitTests(testDirectory, packageName) {
    await mkdir(testDirectory, { recursive: true });
    await writeFile(
        path.join(testDirectory, "TinyAsrModelRegistryTest.java"),
        withPackage(packageName, TINY_ASR_MODEL_REGISTRY_TEST),
    );
}
