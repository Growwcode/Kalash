# KalasPOS — Keyboard Shortcuts & Mouse-Free Guide

Operate the entire Cashier POS terminal (`apps/cashier-web`) directly from the keyboard without a mouse.

> **Tip:** Press **`F1`** (or **`?`**) anywhere in the POS to view this shortcut reference in-app.

---

## 1. Global & Navigation Shortcuts

| Key | Action | Notes |
| --- | --- | --- |
| `F1` / `?` | Open / close Keyboard Shortcuts help | `?` works when not typing in an input |
| `F2` / `Alt + N` | **New Order** | Resets draft context and opens Table View |
| `Ctrl + K` | Focus top **Bill / Order / Table** search | Press `Enter` to jump to the matching order or bill |
| `Alt + 1` | **Table View** | Switch to `/tables` |
| `Alt + 2` | **Order & Billing** | Switch to `/billing` |
| `Alt + 3` | **Active & Hold Orders** | Switch to `/active` |
| `Alt + 4` | **Live Kitchen KOTs** | Switch to `/kots` |
| `Alt + 5` | **Menu Management** | Switch to `/menu` |
| `Alt + 6` | **Bills, Dues & Refunds** | Switch to `/reprints` |
| `Alt + M` | Expand / collapse left sidebar | Works across all POS screens |
| `Alt + R` | Refresh live POS data | Reloads tables, orders, bills, and KOTs |
| `Esc` | Close active modal / exit Cart focus | Closes top-most popup cleanly |

---

## 2. Table View (`/tables`)

| Key | Action |
| --- | --- |
| `↑` `↓` `←` `→` | Move highlight across table tiles |
| `Enter` / `Space` | Open highlighted table in Order & Billing (or resume its active order) |
| `C` | Open **Select Chairs** modal on a multi-chair table |
| `N` | Start **Dine In (NA)** order (no table assigned) |
| `D` | Start **Delivery** order |
| `P` | Start **Pick Up** order |
| `[` / `]` | Switch between floor areas (`All Areas`, `Ground Floor`, etc.) |

---

## 3. Order & Billing (`/billing`)

### Searching, Categories, Menu & Cart Flow
One unified **Search Bar (`F3`)** searches both **Item Names** and **Short Codes** (e.g., `TGN` + `Enter`).

| Key | Action |
| --- | --- |
| `F3` / `/` | Focus unified **Search Item / Short Code** bar (`Enter` adds exact short code or first item) |
| `←` from Search / left edge | Jump left into **Categories** rail (`↑`/`↓` switches category, `→` returns to Search, `Enter` jumps to items) |
| `→` from Search | Jump right onto **Dine In** in the Cart panel (`←` returns to Search) |
| `→` from right edge of Menu | Jump right into the **Cart & Settlement Panel** |
| `↓` from Search | Jump down into **Menu Items** grid (`↑` from top row returns to Search) |
| `PageUp` / `PageDown` | Quick-switch **Menu Categories** anywhere (or `Alt + ↑` / `Alt + ↓`) |
| `↑` `↓` `←` `→` | Navigate menu item cards |
| `Enter` / `Space` | Add highlighted item (picks first variant if item has variants) |
| `1` – `4` | Pick **Variant 1–4** directly on a focused item (e.g., `1` Regular, `2` Platter) |
| `A` | Open **+ Addons** modal on focused item |

### Cart & Settlement Panel (`→` from Search or `Alt + C`)
Press **`→`** from Search (lands on **Dine In**) or **`Alt + C`** (jumps directly to Cart Items) to navigate **all controls** on the right-hand panel using `↑ ↓ ← →` + `Enter` / `Space`:
- **Order Type:** `Dine In` · `Delivery` · `Pick Up`
- **Order Meta:** `Table (NA)` · `Guest` · `Pax` · `Note` · `Waiter` · `+ New Order`
- **Cart Items:** Saved DB items + New Cached items (`+` / `-` / `Delete`)
- **Settlement & Actions:** `Discount / Split` · `Complimentary` · `Cash / UPI / Card / Due / Other / Part` · `It's Paid / Loyalty / Send Feedback SMS` · `Save / Paid & Print / Save & eBill / KOT / Hold`

| Key | Action |
| --- | --- |
| `↑` `↓` `←` `→` | Move highlight across Order Modes, Table/Guest/Pax/Note/Waiter, Cart Rows, Pay Modes, Checkboxes & Action Buttons |
| `Enter` / `Space` | Select mode/pay mode, open modal, toggle checkbox, trigger action button, or `+1` on a cart item |
| `+` / `=` | Increase quantity by `1` on a cart item row |
| `-` / `_` | Decrease quantity by `1` on a cart item row |
| `Delete` / `Backspace` | Remove / discard selected item row |
| `←` from left edge / `Esc` / `F3` | Exit back to Menu or Search Item |

### Order Info, Payment Mode & Modals
| Key | Action |
| --- | --- |
| `Alt + T` | Switch / pick Table (`Table View`) |
| `Alt + Q` | Cycle Order Type (`Dine In → Delivery → Pick Up`) |
| `Alt + Y` | Cycle Pay Mode (`Cash → UPI → Card → Due → Other → Part`) |
| `Alt + G` | Open **Guest / Delivery Details** modal |
| `Alt + P` | Open **Guest Count (Pax)** modal (`Enter` saves) |
| `Alt + O` | Open **Special Order Note** modal |
| `Alt + W` | Open **Assign Waiter** modal (`Enter` saves) |
| `Alt + D` | Open **Discount / Split** modal (`Enter` applies) |

### Billing Actions
| Key | Action |
| --- | --- |
| `F6` | **KOT** — Send order / new cached items to Kitchen |
| `F7` | **Hold** — Park order on Hold |
| `F8` | **Save** — Save / update order in DB (keeps order open on screen) |
| `F9` / `Ctrl + Enter` | **Paid & Print** — Settle payment, print receipt, and clear cart for next bill |
| `F10` | **Save & eBill** — Generate bill and download eBill |

---

## 4. Addons Modal & Popups

| Key | Action |
| --- | --- |
| `Tab` / `Shift + Tab` | Move between addon options and action buttons |
| `Enter` / `Space` | Select / unselect focused addon option |
| `Ctrl + Enter` | Confirm & add selected extra(s) (`+ Add Extra`) |
| `Esc` | Cancel & close modal |

---

## 5. Typical Mouse-Free Billing Flow

1. Press **`F2`** to view tables → use **Arrow Keys** to highlight a table → press **`Enter`** (or press **`N` / `D` / `P`** for No-Table / Delivery / Pick Up).
2. Type item name in **Search Item (`F3`)** and press **`Enter`**, or type Short Code in **`F4`** + **`Enter`**, or use **Arrow Keys** + **`1`–`4`** for variants.
3. Need to change qty? Press **`Alt + C`**, pick row with **`↑`/`↓`**, adjust with **`+` / `-` / `Delete`**, press **`Esc`** to continue adding.
4. Set pay mode with **`Alt + Y`** (Cash / UPI / Card / Due / Other / Part) and optional discount with **`Alt + D`**.
5. Press **`F8`** to Save, **`F6`** to send KOT to Kitchen, or **`F9`** (`Ctrl + Enter`) for **Paid & Print**.
