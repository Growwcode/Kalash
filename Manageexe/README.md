# Kalas Management Desktop (`.exe`)

Separate Electron wrapper for `../management` (Hotel Admin, Manager, Cashier POS, Kitchen Display).
Zero code duplication — builds `../management/dist` and bundles it inside the Windows `.exe`.

## Commands

```powershell
cd D:\Fprojects\Kalas\Manageexe
npm install          # First time only (~200-250 MB)
npm run dev          # Build management + open desktop app locally
npm run build:exe    # Build Windows Installer (.exe) & Portable (.exe) in ./release/
```

## Output Files (`./release/`)

- `Kalas Management-Setup-1.0.0-x64.exe` — Windows Installer (Desktop + Start Menu shortcut)
- `Kalas Management-Portable-1.0.0-x64.exe` — Portable single `.exe` (no install needed)

## Automatic Local PC Backup

While logged in, the desktop app automatically saves business data (JSON + Excel-ready CSV) into **`Documents\KalasData\<HotelName>\`**:

- **`Latest\`** — Always-current snapshot of all data
- **`Backups\YYYY-MM-DD\`** — Daily history from day 1 (safe across app updates & uninstalls)
- **Stored datasets:** Menu categories & items, floor sections & tables, staff (no passwords!), orders, bills, payments, cash shifts, expenses, stock register, customers, feedback, coupons, settings & audit logs
- **Auto-runs:** Right after login, ~10s after any save/edit/delete, every 15 minutes, and before closing the app
- **Menu options:** `File → Backup Data Now` (`Ctrl + Shift + B`) & `File → Open Local Data Folder`
- **Security:** Passwords, `JWT_SECRET`, `MONGODB_URI`, and login tokens are **never** written to disk.

## Changing Backend Server URL

Inside the desktop app, press **`Ctrl + ,`** or click **`File → Backend Server URL...`** and enter your live or LAN backend URL (e.g. `http://localhost:8080`, `http://192.168.1.10:8080`, or `https://api.yourhotel.com`). Saved locally per PC — no rebuild needed.
