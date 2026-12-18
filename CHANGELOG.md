# What's new

Newest first. Add `[critical]` after the version title to force everyone to update.

## 0.13.4 — 2026-12-18
- Settings > Users & teams: the boss can now give a staff login a "New temporary password" on that person's page, as for agents. The new password shows once on his screen; the old one stops working, and the person must choose a new password at the next login. Use it for logins whose address has no mailbox (for example the warehouse logins). It is not shown on the boss's own login or on another boss login: those use "Send password reset".

## 0.13.3 — 2026-12-18
- Products (staff app): products with the same name in different weights now share one card with one picture and "2 sizes". Each size has its own line (weight, price, stock, VAT); tap a line to open that size. On a product's page, "Sizes" at the top switches between the sizes in the same window. Each size keeps its own price, stock and photo.

## 0.13.2 — 2026-12-18
- Shop: products with the same name in different weights (for example Wagyu-Style Cubes 500 g and 1 kg) now share one card with one picture. The card says how many sizes there are and the lowest price ("From …"). Open it, tap the size under "Choose a size" (the smallest is chosen first), and tap "Add to cart". Each size keeps its own price, stock and code. This is on the customer's shop, the shop before login, and the agent's New order and Products pages.

## 0.13.1 — 2026-12-18
- Stock in: a new choice "Ready packs" for packs that are already packed (packed by hand before the app, or bought packed). Choose the product, type the "Packs received" (whole packs), the batch no. and the dates, and save. The packs count at once, with no approval, and the packaging stock does not change. Packs made from raw meat are still made in Pack meat. The warehouse, the office and the boss can use it.

## 0.13.0 — 2026-12-18
- Pack meat: a new tab in Stock, for the warehouse, the office and the boss. Choose a raw batch, the weight taken out, the product to make (its pack weight comes from the product) and the number of packs; the screen shows "Up to N packs fit", the waste and what goes "Back to raw stock". The packaging for each pack (for example vacuum bag, label, sticker) is listed with what is in stock, and "Save packing" stays off while any packaging is short. One save takes the meat out of the raw batch, takes the packaging from stock, and makes a new batch of packs with its batch no. and the "Expiry date of the packs" (the warehouse types it in; it has no default). "Recent packing" lists every packing with its packaging.
- Raw meat and sauce: "Stock in" now takes raw meat and sauce by weight in kg ("Weight received (kg)"), and packaging materials. Packs of meat and sauce are no longer stocked in: they are made in Pack meat, together with their packaging.
- Price of raw meat: only the boss types and sees the "Price per kg (only you see this)", at Stock in and on the Batches page ("Save price"). The value of raw stock in the reports is shown to the boss only.
- Stock page: three parts, raw meat and sauce in kg, "Packed meat & sauces" in packs and kg, and packaging with a "Used today" column.
- Products: the new page "Raw meat & sauce" lists the raw items. On a product, "Cut from (raw meat or sauce)" links it to its raw item, and the packaging recipe has two parts: "When the meat is packed" (used in Pack meat) and "When an order is packed" (used at "Mark Packed", for example a carton box or an ice pack). The existing recipes are now in the first part.
- Office staff can now also use Pack meat, Stock in and Adjust; large adjustments still wait for the boss.

## 0.12.0 — 2026-12-18
- Custom packaging: packaging can now be made to a customer's request, in the staff app, by the boss and office staff. No extra cost: the price does not change.
- A customer's usual packaging: on a customer's page, the new part "Usual packaging" sets the packaging of a product for this customer (choose a product, then "Change packaging"). Each material has an amount for a number of packs, for example 1 large vacuum bag per pack, or 1 carton box for every 20 packs, and a "How to pack" note. Every new order of this customer uses it. "Back to standard" goes back to the product's own packaging recipe.
- This order only: on an order's page, the new part "Packaging" shows what each product will be packed in, with the amounts for the quantity ordered, and "Change packaging" changes it for this order only, until packing starts. "Back to usual" goes back.
- Marks: "Standard", "Customer's packaging" or "Changed · This order only", with who changed it and who approved it.
- The boss approves: a change made by office staff waits for the boss, who is told and decides with "Approve" or "Reject" (on the order or customer page, or from "Packaging changes to approve" on the home page). The boss's own changes apply at once. While a change waits, the warehouse sees "The packaging waits for the boss — do not pack yet" and the order cannot start packing.
- Packing: "Start packing" copies the packaging onto the order. The packing screen shows the "Changed" mark and the "How to pack" note. "Mark Packed" now takes the packaging stock from the ticked list, so a recipe changed after packing started no longer changes what is taken from stock.
- Fixed: a product with a packaging recipe could not be packed as 0 (the order could not be marked packed).

## 0.11.2 — 2026-12-18
- Saved once: every save now carries a key of its own, and the server saves the same key only once. If the same save reaches the server twice (a weak connection, a second tap), it is saved once. This holds in all three apps, for orders, payments, payment proofs, stock in, stock adjustments, addresses and every other save.
- Weak connection: when a save gets no answer because the connection was lost, the page now stays as it is, with everything typed, and shows "No internet connection. Please try again." Tap the button again: if the first try had already been saved, it is not saved a second time. Before, the staff app showed an error page and what was typed was lost.

## 0.11.1 — 2026-12-17
- Double taps: every button and form that saves was checked against a double tap, in all three apps. A second tap while something is being saved does nothing: it is saved once.
- Six buttons that could still be tapped a second time are now switched off while they work: "Undo" in the "saved" message, "Send reset link" and "Send the code again" on the login pages, "Apply" for a voucher code (one tap is counted as one try), and "Make default" and "Remove" for an address in the order app.
- "Are you sure?" boxes: the box now stays open, with its buttons switched off, until the save has ended. Before, on a phone, a double tap on the confirm button could open another page under the box.
- Order app: "Place order" now stays switched off until the page of the new order opens.

## 0.11.0 — 2026-12-17
- Product photos: a product can now keep several photos. On a product's page (staff app, Products), the new part "Product photos" shows every photo saved for the product. The one marked "In use" is the photo customers and staff see.
- "Add a photo" saves a new photo and uses it at once. The earlier photos are not deleted: they stay saved, and "Use this photo" goes back to any of them. Every change is in the product's change history and can be undone.
- Photos can be JPG, PNG or WebP, up to 10 MB, and can be chosen from the phone's gallery. Owner and Office can add and choose photos; Warehouse can look.
- Fixed: an order whose paid products add up to ₱0 (for example only a product priced ₱0) could sometimes be refused with "Something went wrong". It is now priced like any other order.

## 0.10.3 — 2026-12-17
- Pack weight everywhere: every place that names a product now shows its pack weight after the name (for example "Rib Eye Steak · 1 kg"). Added in this version, staff app: the home page ("Low stock" and "Batches expiring soon"), Stock (changes waiting for approval, Batches, Movements, Stock count), the title of a product's page, the free sauce packs, Reports (By product, Stock value, Spoilage / waste) and their Excel file, Trash and Delete requests, Commission rules, an employee's monthly purchase limits, and the message when a product cannot be ordered. Notifications: low stock, batch about to expire, packed quantity changed. Order app and agent app: the "added to cart" message.
- Report "By product": a product sold in two pack weights now has one row for each weight.
- Fixed: the notification "Packed quantity changed" showed the ordered and the packed quantity as dates. It now shows the two numbers.

## 0.10.2 — 2026-12-17
- Orders: every order line now shows the pack weight after the product name (for example "Wagyu-Style Cubes · 1 kg"). Staff app: the order page, the picking list, the delivery receipt, the packing list and packing screen, the delivery list and the summary on New order. Order app: the cart, the order page and the receipt. Agent app: the cart and the order page.
- An order keeps the weight its product had when the order was made, like its name and price. Changing a product's weight later does not change old orders, packing lists or receipts.
- A product with no weight saved shows none.

## 0.10.1 — 2026-12-17
- Products: each product now shows its pack weight beside the price (for example "500 g" or "1 kg"), so the same product in two pack sizes can be told apart and the price compared with the weight. Staff app: Products, New order and Edit order, Stock, Stock in and Adjust, Prices, a customer's special prices and discussed prices, Vouchers and Commission rules. Agent app: the discussed-price boxes.
- The shop for customers and agents already showed the weight; a pack of 1,000 grams or more now reads in kilos ("1 kg" instead of "1000 g").
- The weight comes from "Pack weight (grams)" on the product's page. A product with no weight saved shows none.

## 0.10.0 — 2026-12-17
- Orders: office staff can give free sauce packs with an order. On the order's page in the staff app, the new part "Free sauce packs" has two choices, "No sauce" and "Give sauce packs"; when giving, type how many packs of each sauce. The same part is in the "New order" and "Edit order" forms. Packs can be given, changed or removed while the order is New or Confirmed.
- The packs are free: the order's total, VAT and agent commission do not change. They are counted from the sauce stock: held as soon as they are saved, listed on the picking list, and taken out of stock when the order is packed. The part shows each sauce's free stock and warns when the number typed is higher.
- Customers and agents see the free packs on the order; only office staff can give them. Products → Categories: the Owner chooses which category can be given free, with the box "Free sauce packs" (already ticked for Sauces).

## 0.9.9 — 2026-12-17
- Master Control: a person given Master Control can no longer change their own access. The levels and hidden-field switches of the access they hold are shown as text, with a note; only the Owner can change them. Before, they could raise the levels of their own access. They can still change every other access, and the Owner is not limited.
- Change history: there is no "Roll back" button for changes to one's own access. Settings → Users: on one's own page the personal access boxes are replaced by the same note.

## 0.9.8 — 2026-12-17
- Inactive agents: when the boss sets an agent to Inactive, the agent app is closed for that agent at once. After logging in, every page shows "Agent portal closed" and nothing else. Before, an Inactive agent could still see his pages without changing anything. Setting the agent back to Active opens the agent app again at once.
- Staff app: the agent form says this under Status.

## 0.9.7 — 2026-12-17
- Resigned agents: the agent app is closed for an agent as soon as the last working day is over. After logging in, every page shows "Agent portal closed" and nothing else. Before, a resigned agent could still see statements and payouts for 60 days. On the last working day itself nothing changes.
- Staff app: the "Mark resigned" box now says this. In Settings → General, the box "Resigned agent read-only days" is removed because it is no longer used.

## 0.9.6 — 2026-12-16
- Agent app: discussed prices. When adding a customer, the agent can type the price agreed with the customer for each product. For customers he already has, the new "Discussed prices" button on My customers does the same. Each price waits for approval; until then the customer keeps the price shown.
- Staff app: the boss approves discussed prices on the customer's page: approve each one, type another price, reject it, or approve all at once. An approved price becomes that customer's special price. Other staff can see the waiting prices but cannot decide them, and a new customer with discussed prices can be approved only by the boss. Home and the Customers list show when prices are waiting.
- The agent is told when his prices are decided, and sees "approved" or "not approved" beside each product.

## 0.9.5 — 2026-12-16
- Notification bell: a new notification now shows at once. Before, the bell's live connection did not start on a freshly opened page, so notifications showed up to 30 seconds late. The staff orders list also refreshes at once when a new order comes in.
- Boss in the agent app or the order app: his language choice and "set a new password" are saved again (this stopped working in 0.9.2; the staff app was not affected).
- Master Control → View by access: the message shown when nobody has that access yet now follows the chosen language.

## 0.9.4 — 2026-12-16
- English: a person's type (Owner, Office staff, Warehouse …) is now called "Access" everywhere (Users, Sign-up requests, Master Control, change history, Trash, messages). In Master Control the tabs are now "Access levels" (the grid) and "Access" (the list). Tagalog is unchanged.

## 0.9.3 — 2026-12-16
- Chinese (简体 and 繁體): the word is now 权限 / 權限 ("access") everywhere, instead of 角色. In Master Control, the grid of access levels is now called 权限级别 / 權限級別, so the two tabs stay different. English and Tagalog are unchanged.

## 0.9.2 — 2026-12-16
- Agent app: new "Products" page in the menu. Every product with the stock available right now and the regular price, so agents can tell their customers what is available. The stock updates by itself. To order, the agent uses New order as before.
- Staff app: the "Admin" access is removed (nobody had it). The Owner can still give one person Master Control in Master Control → that person's access. Such a person cannot change Owner accounts, make someone an Owner, or change their own access.
- The "Office / sales staff" access is now called "Office staff". What it can do is unchanged.
- All apps: the names of the app's own access types (Owner, Office staff, Warehouse, HR …) now show in the chosen language. An access name the boss typed himself stays as typed.

## 0.9.1 — 2026-12-15
- Staff app, Settings → What's new: the update notes now show in the chosen language (English, 简体中文, 繁體中文, Tagalog), older versions included.

## 0.9.0 — 2026-12-15
- Staff app, HR: new "Salary list" part. HR makes the list for a month (monthly-salary staff) or for a week (per-day staff, Monday to Sunday), types the days worked for each per-day person (half days as .5), and sends it to the boss. The app shows rate × days and the total.
- The boss is told and opens the list: Approve, or Send back with a note of what to fix. A sent or approved list is locked. After paying, HR marks it released with the date paid; the boss is told. Only HR and the boss can see it.
- All apps in Chinese or Tagalog: page titles in the browser tab, messages when a save is refused, the change history (field names, yes/no, "System"), the "Back" link, times (Chinese: 18:05) and storage places now follow the chosen language.

## 0.8.3 — 2026-12-15
- All apps: notifications (the bell and phone alerts) now show in each person's own language (English, 简体中文, 繁體中文, Tagalog), also the ones already received. Order status words are translated too.
- Staff app, HR on a computer: the HR parts (Employees, Attendance, Leaves, Disciplinary records, Salary & government, Agent check-ins) are now in the left menu under HR. On phones they stay as buttons on top.

## 0.8.2 — 2026-12-15
- Staff app, agent page: new "New temporary password" button for an agent who has a login. The password shows once on the boss's screen; the agent must choose a new one at the next login. The old password stops working.
- Temporary passwords for new agent and staff logins are easier to read and type: "Sf-" and 10 small letters and digits, without look-alike characters.

## 0.8.1 — 2026-12-15
- Staff app: "Are you sure?" questions (suspend or reject a customer, change agent, remove a login, archive a voucher, deactivate a user, roll back a change) now open in the app's own box instead of the browser's, so they also work inside the Android app.

## 0.8.0 — 2026-12-15
- Agent app: agents can add a new customer (My customers → Add customer). The customer waits for Sunny Foods to approve it and set its payment terms and prices; after that the agent can order for it. The office is told about each new customer.
- Agent app: agents can change the contact details of their own customers (name, contact person, phone, email, and the address when allowed). Payment terms, prices and status stay with Sunny Foods.
- Agent app, New order: each product shows the stock available right now (warehouse stock minus what open orders hold, updated every 30 seconds) and the regular price.
- Agent app: "Ranking this month" removed from the home page (and its switch from Master Control).
- All apps: a refused save no longer empties the form; what was typed stays there.
- All apps: a new login made by staff must set a new password before anything else opens.
- Staff app, Add agent: the referral code made from the name no longer clashes with another agent's (it adds -2, -3).
- Staff app, Settings → General: saving works again when "Free delivery over" is left empty.

## 0.7.1 — 2026-12-15
- Agent check-in: the saved location is now more exact. The app waits a few seconds for the phone's GPS instead of saving the first, rough answer. For the best result use a phone with Location (GPS) on.

## 0.7.0 — 2026-12-15
- Agent app: new Check in / Check out button on the home page. Each tap saves the time and the phone's location. Only the boss and HR can see it (staff app: HR → Agent check-ins, with a map link for each place).
- The boss login now also works in the agent app and the order app. The boss first chooses his own agent record and his own customer record in the staff app ("This agent is me" / "Use my boss login for this customer"); in those apps he then works as that agent or customer, with real orders.
- Privacy text: new paragraph about the agent check-in location.

## 0.6.0 — 2026-12-15
- New HR part in the staff app, for HR and the boss only: employee list, attendance (time in / time out per day, Excel file per month), leaves with the service incentive leave balance, disciplinary records with the signed copy (photo or PDF), salary history, and government amounts (SSS, PhilHealth, Pag-IBIG, withholding tax, government loans, 13th month pay).
- New "HR" access. Only the boss can give it. Other staff, Admin included, cannot open the HR part or see its history.
- A person with an HR account cannot see or change their own salary, government amounts or disciplinary records; only the boss can.

## 0.5.2 — 2026-12-15
- Staff app: a single outside email address can be allowed to hold a staff account when the boss asks for it (for example a boss whose mailbox is at a sister company). Everyone else still needs a @sunnyfoods.com.ph email.

## 0.5.1 — 2026-12-07
- Staff app: only @sunnyfoods.com.ph emails can sign up or be given a staff account. Agents and customers can still use any email.

## 0.5.0 — 2026-12-03
- Products: choose "With VAT" or "No VAT" right next to the price. The screen shows what the customer pays and the VAT inside it.
- Deliveries: choose a staff driver or type a hired driver (name, mobile, car, plate number). An order cannot be sent out without the driver's name, mobile and plate.
- Customers see their driver's name, mobile, car and plate number once the order is sent out. The printed receipt shows the driver too.

## 0.4.0 — 2026-12-01
- Short packing: when fewer packs are sent than ordered, the bill and the delivery receipt now follow what was packed. The boss and the customer are told.
- Order cut-off: customers and agents ordering after the cut-off time (12:00 noon) get one more day before delivery. Change it in Settings → General.
- Warehouse can hand over pickup orders. Payment is still recorded by the office.
- Reminder when a new order is still not confirmed after 30 minutes.
- "Pay first" rule for bank transfer / GCash / Maya orders below ₱5,000: no packing, sending out or hand-over until the payment is verified. Change the amount in Settings → General.
- A new credit order from a customer with an overdue bill is flagged to the boss.

## 0.3.0 — 2026-12-01
- New "Get the Android app" page (link on every login page and in Settings): download the Staff, Order or Agent app, with its version and install steps. Inside the app it shows when a newer version is ready.
- New app icons with the Sunny Foods sun (STAFF, ORDER and AGENT labels).

## 0.2.0 — 2026-11-26
- Customers can log in with Google, Facebook, their mobile number (text code) or email (code) — no password needed. New customers fill in their business details once.
- Staff and agents can sign up themselves in their app. They confirm their email with a 6-digit code and wait for the boss to approve.
- New "Sign-up requests" page for the boss: approve (pick the access) or reject.

## 0.1.0 — 2026-11-25
- First full build of the Sunny Foods app: Staff app, Customer ordering portal and Agent portal.
- Orders, packing checklist, deliveries, payments, stock with batches (oldest expiry first).
- Prices per customer, employee rates, vouchers, agent commissions and payouts.
- Master Control for access, Trash with restore, change history, 4 languages.
