# Admin Panel and Account Controls

## What will change
- Show the Admin Panel link only for the verified, role-authorized `Admin_NbM_1` account; redirect guests and customers from `/admin` to the homepage.
- Organize the dashboard into four sidebar sections: Add New Product, Customize Products, Order History, and Customers & Account Management.
- Require the requested product details and starting stock, support multiple product photos, and retain the existing public catalog refresh.
- Keep precise stock numbers in the admin view while customers see only stock availability; allow size and color stock exceptions.
- Show chronological order records with customer, delivery, item, payment, TRX, and status information; expand customer order details and retain Ban/Unban controls.
- Preserve the existing server-side checks that prevent banned accounts from connecting, spinning, or placing orders.

## Technical approach
- Use the existing Clerk identity mapping, separate admin role, Cloud tables, and row-level security; no new database objects are expected.
- Update the shared identity check and route guard, the existing dashboard and header, and focused identity tests.
- Verify build diagnostics, identity tests, and the relevant signed-in/admin and restricted-route flows.