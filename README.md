# میرزا · Mirza

**فارسی** · [English below](#english)

میرزا یک برنامهٔ دسکتاپ (ویندوز) متن‌باز برای استفاده از سرویس پروکسی موزیلا با حساب فایرفاکس است.
رابط کاربری تازه با تم نارنجی، حالت شب/روز و فارسی/انگلیسی؛ موتور شبکه همان موتور Go متن‌بازِ پروژهٔ
[`armanlife/firefox-vpn-client`](https://github.com/armanlife/firefox-vpn-client) (GPL-3.0) است که برای امنیت بیشتر اصلاح شده.

## تفاوت‌های امنیتی با پروژهٔ اصلی

| موضوع | پروژهٔ اصلی | میرزا |
|---|---|---|
| رمز حساب فایرفاکس | رمزنگاری‌شده روی دیسک نگه‌داری می‌شود (کلید کنار فایل) | **هرگز ذخیره نمی‌شود**؛ فقط توکن ورود |
| رله‌های مشترک | پیش‌فرض روشن؛ فهرستشان از ریپوی نویسندهٔ اصلی دانلود می‌شود | **خاموش**؛ فهرست راه دور حذف شد |
| به‌روزرسانی خودکار | از ریپوی نویسندهٔ اصلی | **غیرفعال** تا وقتی کلید امضای خودت را بسازی |
| موتور WARP (باینری شخص ثالث) | همراه نسخهٔ منتشرشده | **در ساخت گنجانده نمی‌شود** |
| پروفایل خصوصی ساخت (CI) | ممکن است | حذف شد |
| پل رابط ↔ موتور | — | کوکی نشست، بررسی Host/Origin، توکن موتور هرگز به صفحه نمی‌رسد (تست: `npm test`) |

## ساخت و نصب

1. این پوشه را در یک مخزن GitHub بگذار و در `core/internal/update/update.go` عبارت `OWNER` را با نام کاربری خودت عوض کن.
2. یک تگ بزن: `git tag v1.0.0 && git push --tags`.
3. GitHub Actions روی ویندوز می‌سازد و `Mirza-Setup-1.0.0.exe` به‌همراه `SHA256SUMS.txt` را در Releases می‌گذارد.
4. فایل setup را دانلود و نصب کن. نصب برای همان کاربر است و دسترسی ادمین نمی‌خواهد (فقط حالت «تونل کامل» یک بار تأیید ادمین می‌خواهد).

برای دیدن رابط بدون موتور: `cd desktop && npm run dev:ui` و باز کردن `http://127.0.0.1:5173`.

## ساختار

```
core/      موتور Go (کپی اصلاح‌شدهٔ پروژهٔ اصلی، GPL-3.0)
desktop/   پوستهٔ Electron + رابط (ui/) + پل امن (src/bridge.js)
.github/   ساخت خودکار نصب‌کنندهٔ ویندوز
```

## مجوز و حقوق

GPL-3.0-or-later. جزئیات و اعتبارها در [NOTICE.md](NOTICE.md). میرزا به موزیلا وابسته نیست و حجم و شرایط استفاده را موزیلا تعیین می‌کند.

---

## English

Mirza is an open-source Windows desktop client for Mozilla's proxy service, signed in with a Firefox account.
It has a new orange interface (night/day, Persian/English) on top of the Go engine of
[`armanlife/firefox-vpn-client`](https://github.com/armanlife/firefox-vpn-client) (GPL-3.0), hardened:
the account password is never stored, third-party shared relays and the remote relay list are off,
auto-update is disabled until you create your own signing key, and the third-party WARP binary is not bundled.

**Build:** put this folder in a GitHub repository, `OWNER` in `core/internal/update/update.go` is already set to this repository;
push a tag like `v1.0.0`; GitHub Actions builds `Mirza-Setup-<version>.exe` and `SHA256SUMS.txt` into Releases.
**UI preview:** `cd desktop && npm run dev:ui`.

Licence: GPL-3.0-or-later — see [NOTICE.md](NOTICE.md). Not affiliated with Mozilla.
