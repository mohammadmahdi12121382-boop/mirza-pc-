# میرزا · Mirza

**فارسی** · [English below](#english)

میرزا یک برنامهٔ دسکتاپ (ویندوز) متن‌باز برای استفاده از سرویس پروکسی موزیلا با حساب فایرفاکس است.
رابط کاربری تازه با تم نارنجی، حالت شب/روز و فارسی/انگلیسی؛ موتور شبکه همان موتور Go متن‌بازِ پروژهٔ
[`armanlife/firefox-vpn-client`](https://github.com/armanlife/firefox-vpn-client) (GPL-3.0) است (بدون تغییر رفتاری).

## رفتار موتور

موتور شبکه **دقیقاً همان موتور اصلی** است و هیچ رفتاری در آن تغییر نکرده (رله‌ها، ذخیرهٔ حساب، موتور WARP، چرخش حساب‌ها و غیره مثل نسخهٔ اصلی). فقط رابط کاربری، نام و برند «میرزا» و ساخت نصب‌کننده تازه است. جزئیات در [NOTICE.md](NOTICE.md).

## ساخت و نصب

1. این پوشه را در یک مخزن GitHub بگذار و در `core/internal/update/update.go` عبارت `OWNER` را با نام کاربری خودت عوض کن.
2. یک تگ بزن: `git tag v1.0.1 && git push --tags` (یا اجرای دستی workflow با گزینهٔ publish).
3. GitHub Actions روی ویندوز می‌سازد و `Mirza-Setup-1.0.1.exe` به‌همراه `SHA256SUMS.txt` را در Releases می‌گذارد.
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
[`armanlife/firefox-vpn-client`](https://github.com/armanlife/firefox-vpn-client) (GPL-3.0). The engine's behaviour is unchanged from the original; only the interface, the Mirza name/branding and the installer build are new.

**Build:** put this folder in a GitHub repository, `OWNER` in `core/internal/update/update.go` is already set to this repository;
push a tag like `v1.0.0`; GitHub Actions builds `Mirza-Setup-<version>.exe` and `SHA256SUMS.txt` into Releases.
**UI preview:** `cd desktop && npm run dev:ui`.

Licence: GPL-3.0-or-later — see [NOTICE.md](NOTICE.md). Not affiliated with Mozilla.
