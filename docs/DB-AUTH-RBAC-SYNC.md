# همگام‌سازی احراز هویت، کنترل دسترسی (RBAC) و داشبورد شخصی بین `Home-Control-Dashboard` و `Home-Control-DB`

این سند مشخصات فنی و قرارداد کامل API برای افزودن احراز هویت امن چندکاربره، سلسله‌مراتب **رئیس سامانه (`owner`) / ناظر (`manager`) / عضو (`member`)**، مجوزهای ریزدانه روی نماها و سخت‌افزار، لاگ نظارتی (`audit_logs`) و ذخیره‌سازی مجزای داشبورد شخصی هر کاربر در ریپازیتوری **`Home-Control-DB`** (Cloudflare Worker + Durable Objects + KV) است.

تمام قراردادها، نام فیلدها، کدهای خطا و ساختار پاسخ‌ها دقیقاً با کلاینت پیاده‌سازی‌شده در داشبورد (`features/auth/services/authClient.ts`، `features/iot/services/cloudflare/api.ts` و `lib/authSessionBridge.ts`) منطبق شده است.

---

## ۱. مدل امنیتی و اصول غیرقابل جعل

1. **یک رئیس سامانه (`owner`) یکتا و غیرقابل جعل:**
   - نقش `owner` **هرگز** از ورودی درخواست `POST /users`، `PATCH /users/:id` یا هدرهای کلاینت پذیرفته نمی‌شود.
   - تنها راه ساخت `owner` اجرای یک‌بارهٔ `POST /auth/bootstrap` در زمانی است که تعداد رکوردهای جدول `users` در SQLite برابر `0` باشد (در داخل تراکنش اتمیک `blockConcurrencyWhile` در Durable Object).
   - پس از ثبت اولیه، `POST /auth/bootstrap` برای همیشه با `409 Conflict` مسدود می‌شود.
   - اگر Secret اختیاری `env.ADMIN_SETUP_KEY` روی Worker تنظیم شده باشد، `GET /auth/status` مقدار `requiresSetupKey: true` برمی‌گرداند و `POST /auth/bootstrap` باید `setupKey` منطبق (با مقایسهٔ Constant-Time) دریافت کند.
   - حساب `owner` قابل حذف، مسدودسازی (`suspended`) یا تنزل نقش نیست؛ و فقط `owner` اجازه دارد حساب بسازد، دسترسی ویرایش کند، کاربر حذف کند، رمز کاربر دیگر را ریست کند یا لاگ نظارتی `/audit` را ببیند.
2. **جداسازی کامل احراز هویت سخت‌افزار ESP32 از کاربران داشبورد:**
   - برد ESP32 برای دریافت کانفیگ متنی (`GET /config/esp`) و اتصال WebSocket (`/ws`) از هدر `X-Device-Token` (یا `Authorization: Device <token>` و برای WebSocket در صورت نیاز کوئری `?device_token=`) با Secret مستقل `env.ESP_DEVICE_KEY` احراز هویت می‌شود.
   - هیچ کاربر غیرسخت‌افزاری داشبورد نباید بتواند به `/config/esp` یا `/test-ws` یا ذخیره تنظیمات کل سیستم (`POST /config`) دسترسی داشته باشد.
3. **ذخیره‌سازی امن رمز عبور و نشست در Cloudflare Worker:**
   - هش رمز عبور با **Web Crypto PBKDF2-SHA256**، تعداد **`100_000` تکرار** (حداکثر سقف استاندارد Runtime در Cloudflare Workers و منطبق با `features/auth/core/crypto.ts`) و Salt تصادفی `16` بایتی (`crypto.getRandomValues`).
   - مقایسهٔ بایتی با تابع **Constant-Time** (XOR تجمعی روی آرایه بایت با طول برابر، بدون `===` مستقیم روی رشته).
   - توکن نشست (`accessToken`) به صورت **32 بایت تصادفی (64 کاراکتر Hex)** تولید می‌شود و فقط **هش `SHA-256`** آن در جدول `sessions` ذخیره می‌شود تا حتی خواندن دیتابیس به نشست فعال منجر نشود. مدت اعتبار پیش‌فرض: `365 روز` (`31_536_000_000 ms`) با تمدید لغزنده (Sliding Expiration) در `GET /me` در صورت باقی‌ماندن کمتر از نیمی از عمر نشست.
   - **محافظت Brute-Force:** ثبت تلاش‌های ناموفق به ازای `username`؛ پس از `5` خطا قفل نمایی `30 * 2^(count - 5)` ثانیه (سقف `300` ثانیه) و بازگرداندن `429` همراه با `{ error, retryAfterSeconds }`.
4. **داشبورد شخصی مجزا برای هر کاربر:**
   - پیکربندی سخت‌افزار مشترک خانه/شرکت (گروه‌ها، پین‌ها، سگمنت‌ها، تجهیزات ترکیبی، قوانین و اتوماسیون‌ها) همچنان در `DASH_KV` (`main_config`) و `MyDurableObject` نگه داشته می‌شود.
   - تنظیمات شخصی هر کاربر شامل تم، فونت، حالت نمایش (`grid` / `canvas` / `trellis` / `spatial`)، ترتیب شخصی گروه‌ها و سگمنت‌ها، و شخصی‌سازی کارت‌ها در جدول `user_preferences` به ازای `user_id` ذخیره می‌شوند و با `GET/PUT /me/preferences` همگام‌سازی می‌شوند.
5. **بسته‌های اشتراکی تنظیمات محلی:**
   - کاربر می‌تواند زیرمجموعهٔ قابل‌انتقالی از تم، رنگ‌ها، چیدمان گروه‌ها و قطعات، شخصی‌سازی سگمنت‌ها/گروه‌ها و طرح‌های ذخیره‌شدهٔ Trellis را با یک عنوان منتشر کند.
   - رکوردها در جدول `shared_personalizations` با مالک، عنوان یکتا به‌ازای هر مالک، زمان ایجاد/به‌روزرسانی و JSON محدودشده ذخیره می‌شوند؛ کاربران واردشدهٔ همان محیط فهرست و دریافت دارند، اما فقط مالک می‌تواند رکورد خود را حذف کند.
   - اطلاعات پروفایل، آیکون‌ها و فایل‌های شخصی، تنظیمات گفتار، وضعیت دستگاه، اتوماسیون‌ها و پیکربندی ESP32/MQTT وارد بسته نمی‌شوند؛ حداکثر بدنه و snapshot برابر ۱۲۸ کیلوبایت است.

---

## ۲. تغییرات لازم در `wrangler.jsonc` و Secrets

در `Home-Control-DB/wrangler.jsonc`، آخرین migration فعلی `"v3"` است. باید `AuthDurableObject` با SQLite به عنوان migration `"v4"` و binding جدید اضافه شود:

```jsonc
{
  "migrations": [
    { "new_sqlite_classes": ["MyDurableObject"], "tag": "v1" },
    { "new_sqlite_classes": ["WebSocketHub"], "tag": "v2" },
    { "deleted_classes": ["WebSocketHub"], "tag": "v3" },
    { "new_sqlite_classes": ["AuthDurableObject"], "tag": "v4" }
  ],
  "durable_objects": {
    "bindings": [
      { "class_name": "MyDurableObject", "name": "MY_DURABLE_OBJECT" },
      { "class_name": "AuthDurableObject", "name": "AUTH_DURABLE_OBJECT" }
    ]
  }
}
```

### Secrets جدید (از طریق `wrangler secret put`)
- `ADMIN_SETUP_KEY` *(اختیاری اما توصیه‌شده برای محیط عمومی)*: کلید محافظت از ثبت‌نام اولیهٔ `owner`.
- `ESP_DEVICE_KEY` *(اختیاری برای سازگاری تدریجی یا الزامی در تولید)*: توکن اختصاصی برد ESP32 برای `/config/esp` و `/ws`.

در `worker-configuration.d.ts` (یا `bun run cf-typegen` / `npx wrangler types`):
- `AUTH_DURABLE_OBJECT: DurableObjectNamespace`
- `ADMIN_SETUP_KEY?: string`
- `ESP_DEVICE_KEY?: string`

---

## ۳. به‌روزرسانی حیاتی CORS (`src/utils/cors.ts`)

کد فعلی `Home-Control-DB` فقط `GET, POST, OPTIONS` را مجاز می‌کند. داشبورد از متدهای `PUT`, `PATCH`, `DELETE` نیز استفاده می‌کند؛ در نتیجه Preflight مرورگر بدون این تغییر رد خواهد شد:

```ts
export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Accept, X-Device-Token",
  "Access-Control-Max-Age": "86400",
} as const;
```

همهٔ پاسخ‌های خطای `401`، `403`، `409` و `429` نیز باید از `withCors(jsonResponse(...))` عبور کنند و هدر `Cache-Control: no-store, private` داشته باشند.

---

## ۴. اسکیمای SQLite در `AuthDurableObject`

یک نمونهٔ واحد از `AuthDurableObject` با نام ثابت `"auth_registry"` ساخته شود (`env.AUTH_DURABLE_OBJECT.getByName("auth_registry")`).

```sql
CREATE TABLE IF NOT EXISTS workspace_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'member')),
  status TEXT NOT NULL CHECK (status IN ('active', 'suspended')),
  profile_json TEXT NOT NULL,
  permissions_json TEXT NOT NULL,
  password_hash_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_login_at INTEGER
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id TEXT PRIMARY KEY,
  preferences_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS shared_personalizations (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(owner_user_id, title)
);

CREATE INDEX IF NOT EXISTS idx_shared_personalizations_owner
  ON shared_personalizations(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_shared_personalizations_updated
  ON shared_personalizations(updated_at DESC);

CREATE TABLE IF NOT EXISTS failed_login_attempts (
  username TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  locked_until INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  timestamp INTEGER NOT NULL,
  actor_user_id TEXT,
  actor_username TEXT NOT NULL,
  actor_display_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  allowed INTEGER NOT NULL CHECK (allowed IN (0, 1)),
  detail TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs(timestamp DESC);
```

نکات عملیاتی در SQLite DO:
- هنگام `PRAGMA foreign_keys = ON;` در `constructor` فعال شود و منقضی‌شدن `sessions` به‌صورت دوره‌ای پاکسازی گردد.
- در `audit_logs` می‌توانی سقف نگه‌داری بگذاری؛ مثلاً فقط `1000` رکورد آخر را نگه داری یا رکوردهای قدیمی‌تر را پاک کنی. داشبورد فعلاً `GET /audit?limit=150` را می‌خواند.

---

## ۵. ساختار TypeScript و JSON استاندارد اشیاء

این تایپ‌ها باید ۱۰۰٪ با `features/auth/types.ts` در داشبورد یکسان باشند:

```ts
export type UserRole = "owner" | "manager" | "member";
export type UserAccountStatus = "active" | "suspended";
export type WorkspaceAccessView =
  | "home"
  | "analytics"
  | "modules"
  | "lighting"
  | "automations"
  | "settings";
export type DeviceAccessMode = "all" | "allowlist" | "denylist";

export interface DeviceAccessPolicy {
  mode: DeviceAccessMode;
  groups: string[];
  segmentIds: string[];
  compositeDeviceIds: string[];
}

export interface UserPermissions {
  allowedViews: WorkspaceAccessView[];
  deviceAccess: DeviceAccessPolicy;
  canControlOutputs: boolean;
  canExecuteMacros: boolean;
  canUseVoiceCommands: boolean;
  canEditHardwareConfig: boolean;
}

export interface UserAccountProfile {
  firstName: string;
  lastName: string;
  displayName: string;
  age: number | null;
  gender: "" | "female" | "male" | "non-binary" | "prefer-not-to-say";
  avatarDataUrl: string | null;
}

export interface AuthUser {
  id: string;
  username: string;
  role: UserRole;
  status: UserAccountStatus;
  profile: UserAccountProfile;
  permissions: UserPermissions;
  createdAt: number;
  updatedAt: number;
  lastLoginAt: number | null;
}
```

> **مهم:** هرگز فیلدهای `passwordHash` یا `tokenHash` در هیچ پاسخ API برگردانده نشوند.
> برای `role === "owner"`، تابع نرمال‌سازی سرور (`normalizeUserPermissions`) باید همیشه همهٔ `allowedViews` (`home`, `analytics`, `modules`, `lighting`, `automations`, `settings`)، `deviceAccess.mode: "all"` و تمام پرچم‌های `can*` را `true` برگرداند.
> برای نقش‌های غیراز `owner`، `"home"` همیشه به `allowedViews` اضافه می‌شود و بقیهٔ نماها از لیست مجاز اعتبارسنجی می‌شوند.

---

## ۶. جدول کامل Endpointهای احراز هویت، مدیریت کاربران و شخصی‌سازی

همهٔ مسیرهای محافظت‌شده هدر `Authorization: Bearer <accessToken>` را می‌خوانند. در صورت نبود توکن، نامعتبر بودن، انقضا، یا `status === "suspended"` باید وضعیت `401 Unauthorized` (یا برای کاربر مسدود در لاگین `403`) برگردانده شود تا داشبورد به صفحهٔ ورود برگردد.

| متد و مسیر | سطح دسترسی | بدنهٔ ورودی | پاسخ موفق (`2xx`) | خطاهای کلیدی |
| :--- | :--- | :--- | :--- | :--- |
| `GET /auth/status` | عمومی | — | `{ authEnabled: true, initialized: boolean, workspaceName: string, requiresSetupKey: boolean }` | `500` |
| `POST /auth/bootstrap` | عمومی (فقط وقتی `users = 0`) | `{ workspaceName, displayName, username, password, setupKey? }` | `201`: `{ accessToken, expiresAt, user }` | `400` اعتبارسنجی، `403` کلید راه‌اندازی اشتباه، `409` قبلاً راه‌اندازی شده |
| `POST /auth/login` | عمومی | `{ username, password }` | `200`: `{ accessToken, expiresAt, user }` | `401` نام کاربری/رمز اشتباه، `403` کاربر مسدود، `429` `{ error, retryAfterSeconds }` |
| `POST /auth/logout` | کاربر احراز‌شده | — | `200`: `{ ok: true }` | در صورت نبود توکن هم می‌تواند `200` بدهد |
| `POST /auth/password` | کاربر فعال | `{ currentPassword, newPassword }` | `200`: `{ ok: true }` (نشست‌های دیگر این کاربر باطل شوند) | `400` رمز ضعیف، `401` نشست/رمز فعلی اشتباه |
| `GET /me` | کاربر فعال | — | `200`: `{ user: AuthUser }` | `401` |
| `PUT /me/profile` | کاربر فعال | `{ firstName, lastName, age, gender, avatarDataUrl }` | `200`: `{ user: AuthUser }` | `400`, `401` |
| `GET /me/preferences` | کاربر فعال | — | `200`: `{ preferences: UserPreferencesSnapshot \| null }` | `401` |
| `PUT /me/preferences` | کاربر فعال | `UserPreferencesSnapshot` (version: `1`) | `200`: `{ ok: true }` | `400`, `401` |
| `GET /me/shared-personalizations` | کاربر فعال | — | `200`: `{ personalizations: SharedPersonalizationSummary[] }` | `401` |
| `POST /me/shared-personalizations` | کاربر فعال | `{ title, snapshot }` | `201`: `{ personalization: SharedPersonalizationSummary }` | `400`، `409` عنوان تکراری، `413` بیش از ۱۲۸ کیلوبایت، `401` |
| `GET /me/shared-personalizations/:id` | کاربر فعال | — | `200`: `{ personalization: SharedPersonalizationRecord }` | `401`, `404` |
| `DELETE /me/shared-personalizations/:id` | فقط مالک همان بسته | — | `200`: `{ ok: true }` | `401`, `404` (شناسه ناموجود یا متعلق به کاربر دیگر) |

| `GET /users` | فقط `owner` | — | `200`: `{ users: AuthUser[] }` | `401`, `403` (ثبت در `audit_logs`) |
| `POST /users` | فقط `owner` | `{ displayName, username, password, role: "manager"\|"member", permissions? }` | `201`: `{ user: AuthUser }` | `400`, `401`, `403` (از جمله تلاش برای ساخت `owner`), `409` نام کاربری تکراری |
| `PATCH /users/:id` | فقط `owner` | `{ displayName?, role?, status?, permissions? }` | `200`: `{ user: AuthUser }` | `400`, `401`, `403` (ارتقا به `owner` یا تعلیق/کاهش نقش `owner`), `404` |
| `DELETE /users/:id` | فقط `owner` | — | `200`: `{ ok: true }` | `401`, `403` (حذف خود یا `owner`), `404` |
| `POST /users/:id/reset-password` | فقط `owner` | `{ newPassword }` | `200`: `{ ok: true }` (باطل‌کردن نشست‌های کاربر هدف) | `400`, `401`, `403`, `404` |
| `GET /audit?limit=150` | فقط `owner` | — | `200`: `{ entries: AuditLogEntry[] }` | `401`, `403` |

در endpointهای بستهٔ اشتراکی، Worker عنوان ۲ تا ۸۰ نویسه و نسخهٔ snapshot را بررسی می‌کند و فقط کلیدهای مجاز ظاهر/چیدمان را نگه می‌دارد. بدنهٔ POST پیش از parse به ۱۲۸ کیلوبایت محدود می‌شود؛ یکتایی عنوان در محدودهٔ هر مالک اعمال می‌شود و مالکیت حذف در Durable Object دوباره بررسی می‌شود.

### قوانین اعتبارسنجی یکسان با داشبورد
- **`username`:** `trim().toLowerCase()` و تطابق با `/^[a-z0-9._-]{3,32}$/`
- **`password`:** طول `8..128` کاراکتر، شامل حداقل یک حرف (`/A-Za-z\u0600-\u06FF/`) و حداقل یک رقم (`/\d/`)
- **پاسخ خطا:** همیشه با کلید `{ error: "متن فارسی قابل نمایش به کاربر" }` (و برای قفل ورود `retryAfterSeconds?: number`).

---

## ۷. اعمال کنترل دسترسی (RBAC) روی مسیرهای موجود IoT

پس از راه‌اندازی اولیه (`initialized === true`)، تمام مسیرهای IoT در `src/index.ts` و route handlerها باید **قبل از اجرا در سرور** اعتبارسنجی شوند:

1. **`GET /config`**
   - نیازمند نشست فعال کاربر (`Bearer token`).
   - خواندن `main_config` از `DASH_KV` و hydrate کردن وضعیت خروجی‌ها از DO (مطابق رفتار فعلی).
   - **پاکسازی و فیلتر سمت سرور برای کاربران غیراز `owner`:**
     - فیلتر `segments_definition` (و فیلدهای مشابه مثل `segments`) بر اساس `deviceAccess` (`all` / `allowlist` / `denylist` روی `group` و `id`).
     - فیلتر `compositeDevices` بر اساس `deviceAccess` روی `group` و `id`.
     - فیلتر `groups` فقط به گروه‌های مجاز.
     - اگر `permissions.canExecuteMacros === false`: لیست `macros` خالی (`[]`) برگردانده شود؛ در غیر این صورت ماکروهایی که اکشن `http` بدون `canEditHardwareConfig` یا اکشن روی پین غیرمجاز دارند حذف شوند.
     - اگر `permissions.canEditHardwareConfig === false`: فیلدهای حساس پیکربندی شبکه/بروکر (مثل `mqttPass`, `mqttUser`, `wifi_pass`, `worker_url` یا آرایه `automations` در صورت عدم دسترسی به ماژول‌ها/اتوماسیون) در پاسخ نمایش داده نشوند یا برای ویرایش قفل بمانند.
2. **`POST /config`**
   - فقط کاربر با `role === "owner"` یا `permissions.canEditHardwareConfig === true` مجاز است (`403` + ثبت `access.denied` برای سایرین).
   - نکته: تنظیمات شخصی داشبورد کاربر (`themePreset`، چیدمان کارت‌ها، فونت و...) دیگر از طریق `POST /config` مشترک ذخیره نمی‌شوند بلکه از طریق `PUT /me/preferences` در `AuthDurableObject` ذخیره می‌گردند.
3. **`GET /config/esp`**
   - مجاز **فقط** اگر:
     - هدر `X-Device-Token` یا `Authorization: Device <key>` برابر `env.ESP_DEVICE_KEY` باشد، **یا**
     - توکن `Bearer` متعلق به کاربر با `role === "owner"` یا `canEditHardwareConfig === true` باشد.
   - در غیر این صورت `401` / `403`.
4. **`POST /pins/:pin` و `GET /pins/:pin`**
   - نیازمند نشست فعال (`Bearer token`).
   - برای `POST /pins/:pin`:
     - بررسی `user.permissions.canControlOutputs === true` (برای غیراز `owner`).
     - استخراج لیست `segments_definition` و `compositeDevices` از `DASH_KV` (`main_config`).
     - تطبیق پین با منطق دقیقاً هم‌ارز `canControlPinForUser` در `features/auth/core/permissions.ts`:
       - هر سگمنتِ دارای `seg.pin === String(pinId)` باید طبق `deviceAccess` مجاز باشد.
       - اگر سگمنت عضو یک `CompositeDevice` است (`device.memberSegmentIds.includes(seg.id)`), آن دستگاه ترکیبی نیز باید طبق `deviceAccess` مجاز باشد.
     - اگر پین در حالت `allowlist` یا `denylist` برای این کاربر ممنوع باشد (مثلاً رلهٔ در ورودی برای حساب «فرزند»): بازگرداندن `403` همراه با `{ ack: false, error: "شما مجوز کنترل این تجهیز را ندارید." }` و ثبت رکورد `access.denied` در `audit_logs`.
     - در صورت مجاز بودن و موفقیت: ثبت رکورد `device.pin_updated` در `audit_logs` با `target: "pin:" + pinId` و جزئیات مقدار جدید.
5. **`POST /pins/batch`**
   - ابتدا **تمام** آیتم‌های `body.actions` برای `canControlPinForUser` بررسی شوند؛ اگر حتی **یک پین** غیرمجاز باشد، **کل دسته** با `403` رد شده و `access.denied` ثبت شود (جلوگیری از دور زدن محدودیت از طریق ماکرو یا درخواست batch).
   - در صورت موفقیت: ثبت `device.macro_executed` یا `device.pin_updated` در `audit_logs`.
6. **`GET /dashboard` و `POST /dashboard`**
   - نیازمند نشست فعال (`401` برای درخواست ناشناس).
7. **`GET /ws` و `/test-ws`**
   - برای `/test-ws`: فقط `owner` با `Bearer token` (`403` برای غیرمالک).
   - برای `/ws`: اگر `env.ESP_DEVICE_KEY` تعریف شده است، بررسی توکن دستگاه (`X-Device-Token` / `Authorization: Device ...` / `?device_token=`) پیش از انتقال به `stub.fetch(request)`.

---

## ۸. راهنمای تست و استقرار روی `Home-Control-DB`

پس از اعمال تغییرات در `Home-Control-DB`:
1. اجرای `npx wrangler types` (یا `bun run cf-typegen`) و `npm run typecheck`.
2. در تست محلی (`npx wrangler dev`):
   - بررسی `GET /auth/status` -> `initialized: false`.
   - فراخوانی `POST /auth/bootstrap` با اولین حساب `owner`.
   - تلاش مجدد برای `POST /auth/bootstrap` -> دریافت `409`.
   - ایجاد یک کاربر `member` با `deviceAccess: { mode: "denylist", groups: ["حیاط"], segmentIds: ["seg-front-door"], compositeDeviceIds: [] }` توسط `owner`.
   - تلاش برای `POST /pins/<front-door-pin>` با توکن `member` -> دریافت `403` و مشاهدهٔ رخداد `access.denied` در `GET /audit` توسط `owner`.
   - ذخیره و بازیابی `PUT /me/preferences` و `GET /me/preferences` به‌صورت مجزا برای هر کاربر.
3. قبل از `wrangler deploy`، در صورت نیاز secretها را ست کن:
   ```bash
   npx wrangler secret put ADMIN_SETUP_KEY
   npx wrangler secret put ESP_DEVICE_KEY
   ```

---

## ۹. پرامپت آماده برای هوش مصنوعی در ریپازیتوری `Home-Control-DB`

می‌توانی متن زیر را همراه با فایل `docs/DB-AUTH-RBAC-SYNC.md` به هوش مصنوعی مسئول مخزن `Home-Control-DB` بدهی:

> «ریپازیتوری `Home-Control-DB` را دقیقاً مطابق سند `DB-AUTH-RBAC-SYNC.md` به‌روزرسانی کن. نکات کلیدی:
> ۱) در `wrangler.jsonc` migration `"v4"` را برای `AuthDurableObject` با SQLite و binding `AUTH_DURABLE_OBJECT` اضافه کن.
> ۲) در `src/utils/cors.ts` متدهای `PUT, PATCH, DELETE` و هدر `X-Device-Token` را اضافه کن.
> ۳) کلاس `AuthDurableObject` را با جداول SQLite (`workspace_meta`, `users`, `sessions`, `user_preferences`, `failed_login_attempts`, `audit_logs`), هش PBKDF2-SHA256 (`100_000` iterations, salt 16B, constant-time compare)، توکن SHA-256 و قفل Brute-Force بساز و هرگز اجازه نده کاربری جز اولین `POST /auth/bootstrap` نقش `owner` بگیرد.
> ۴) تمام مسیرهای `/auth/*`, `/me*`, `/users*`, `/audit` را دقیقاً با ساختار JSON همین سند پیاده کن و کنترل دسترسی RBAC را در `/config`, `/config/esp`, `/pins/:pin`, `/pins/batch`, `/dashboard`, `/ws`, `/test-ws` اعمال و در `audit_logs` ثبت کن.
> ۵) در پایان `wrangler types` و `tsc --noEmit` را اجرا و خطاها را برطرف کن.»


---

## ۱۰. ورود آفلاین حساب Cloudflare روی همان دستگاه

داشبورد پس از یک ورود موفق آنلاین، نسخهٔ محلیِ حداقلی از هویت همان کاربر را برای ورود آفلاین روی همان مرورگر یا نصب نگه می‌دارد:

- نام کاربری، شناسه، نقش، مجوزها و اطلاعات نمایشی کاربر از پاسخ معتبر Worker گرفته می‌شوند.
- رمز عبور خام و توکن Bearer سرور ذخیره نمی‌شوند؛ فقط هش مستقل PBKDF2-SHA256 با salt تصادفی در خزانهٔ محلی نگه‌داری می‌شود.
- دادهٔ ورود آفلاین هر Worker در کلید ذخیره‌سازی جداگانه قرار می‌گیرد تا تغییر Worker باعث استفاده از حساب متعلق به سرور دیگری نشود.
- هنگام قطع شبکه، احراز هویت محلی فقط حسابی را می‌پذیرد که قبلاً روی این دستگاه آنلاین وارد شده است. تلاش ناموفق و قفل موقت ورود نیز مانند خزانهٔ محلی اعمال می‌شود.
- هنگام ورود آنلاین مجدد هر کاربر، اطلاعات همان حساب از پاسخ معتبر Worker تازه‌سازی می‌شود؛ همچنین وقتی رئیس سامانه فهرست کاربران را دریافت می‌کند، حساب‌های کش‌شدهٔ همان Worker با فهرست معتبر تطبیق داده می‌شوند. حذف یا تعلیق حساب و تغییر مجوزها پس از دریافت این داده‌ها روی نسخهٔ آفلاین همان دستگاه اعمال می‌شود.
- ورود آفلاین به معنی تمدید نشست Cloudflare نیست. توکن محلی فقط برای اجرای رابط و دسترسی محلی دستگاه استفاده می‌شود و برای APIهای محافظت‌شدهٔ Worker اعتبار ندارد. عملیات نیازمند Cloudflare تا بازگشت اتصال در دسترس نیستند؛ کنترل مستقیم ESP32 باید از مسیر شبکهٔ محلی موجود انجام شود.
- چون در حالت قطع ارتباط امکان پرس‌وجو از سرور وجود ندارد، تعلیق یا حذف حساب و تغییر مجوزی که روی سرور انجام شده ولی هنوز به این دستگاه نرسیده است، تا همگام‌سازی بعدی قابل تشخیص نیست. سرور همچنان مرجع نهایی مجوز تمام درخواست‌های آنلاین باقی می‌ماند.

این قابلیت فقط برای حسابی فعال می‌شود که حداقل یک‌بار با موفقیت به همان Worker وارد شده باشد؛ ثبت نخستین حساب و ورود اول همچنان نیازمند ارتباط آنلاین هستند.

**محدودیت امنیتی ذخیره‌سازی:** خزانهٔ مرورگر از لایهٔ key/value برنامه (عمدتاً IndexedDB، با سازوکارهای سازگاری/بازیابی محلی) استفاده می‌کند؛ این داده‌ها در برابر اسکریپت مخرب همان مبدأ یا دسترسی کامل به دستگاه مانند Android Keystore/iOS Keychain محافظت سخت‌افزاری ندارند. رمز خام و توکن Worker ذخیره نمی‌شوند. هش ورود آفلاین برای تجربهٔ محلی است و نباید جایگزین کنترل دسترسی سمت Worker در درخواست‌های آنلاین شود.

---

## ۱۱. بازیابی امن نشست ماندگار در وب و اپلیکیشن موبایل

پس از یک‌بار ورود موفق، داشبورد یک بلیت نشست رمزنگاری‌شده و ماندگار روی دستگاه نگه‌داری می‌کند تا در مراجعه‌های بعدی، باز کردن زبانه‌های جدید، بستن مرورگر و اجرای مجدد اپلیکیشن Capacitor دیگر نام کاربری و رمز عبور مطالبه نشود (تا زمان خروج دستی یا باطل‌شدن نشست):

- آدرس Worker از key/value محلی hydrate می‌شود و پیش از بررسی وضعیت احراز هویت در حافظهٔ Worker config همگام می‌گردد؛ رابط ورود هنگام بررسی و بازیابی نشست نمایش داده نمی‌شود.
- بلیت شامل backend، شناسهٔ کاربر، bearer اصلی و `expiresAt` است. ciphertext بلیت در object store مستقل `tickets` از پایگاه‌دادهٔ IndexedDB (`home-control-auth-keys`) ذخیره می‌شود و کلید AES-GCM غیرقابل‌استخراج در object store `keys` همان پایگاه‌داده نگه‌داری می‌گردد؛ آدرس نرمال‌شدهٔ Worker به‌عنوان AAD بلیت را به همان endpoint می‌بندد. هیچ رمز عبور یا توکن خامی وارد `localStorage`، `sessionStorage`، خزانهٔ key/value، فایل پشتیبان یا پیام‌های broadcast نمی‌شود. بلیت‌های قدیمی `sessionStorage` در اولین اجرا به‌طور خودکار به IndexedDB منتقل و پاک می‌شوند.
- نشست Cloudflare پس از پاسخ موفق و معتبر `GET /me` از همان Worker (که زمان `expiresAt` جدید را در صورت تمدید لغزنده برمی‌گرداند) بازگردانی می‌شود و بلیت رمزنگاری‌شده با مهلت تازه به‌روزرسانی می‌گردد. در قطعی شبکه یا حالت آفلاین (`offlineFallback`)، اگر بلیت معتبر منقضی‌نشده برای همان Worker وجود داشته باشد و کاربر فعال پیش‌تر روی دستگاه کش شده باشد، نشست محلی از روی حساب کش‌شده فعال می‌شود بدون آنکه بلیت Cloudflare اصلی بازنویسی گردد. `/auth/status` و پاسخ خطای سرور به‌تنهایی مجوز دسترسی Cloudflare نیستند.
- در خزانهٔ محلی، فهرست محدود نشست‌ها فقط SHA-256 bearer و مهلت انقضای آن (`365 روز` با تمدید لغزنده در `restoreSession`) را ذخیره می‌کند؛ bearer خام در هیچ‌یک از مخازن JSON ذخیره نمی‌شود.
- خروج دستی (`logout`)، باطل‌شدن توکن در سرور، حذف یا تعلیق کاربر، تغییر نشانی Worker و پاسخ‌های async قدیمی نشست را پاک یا رد می‌کنند و رخداد ورود/خروج بدون ارسال هیچ توکنی از طریق `BroadcastChannel` بین زبانه‌های باز همگام می‌شود.
- اگر IndexedDB یا WebCrypto در دسترس نباشد، ورود جاری فقط در حافظه باقی می‌ماند. این رمزگذاری جلوی اجرای مخرب اسکریپت same-origin را نمی‌گیرد.
