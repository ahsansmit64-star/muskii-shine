# Storefront, Product Editor, and Inventory Updates

## What will change
- Keep Clerk sign-in and sign-up active, accept valid sessions from the production site and verified `*.lovable.app` preview origins, and retain the verified Admin_NbM_1 email, username, and role checks.
- Make size and shape choices optional per product; show selectors only when an admin configures choices, and let universal sets go straight to cart.
- Give the product editor populated live details, stock, a store preview, and per-photo removal/addition; save only changed fields and confirm deletion.
- Show all product photos in a storefront gallery, keep sold-out items visible, disable purchase at zero stock, and refresh availability after inventory changes.
- Deduct tracked stock atomically for COD and transfer orders, requiring TRX IDs for manual transfers and retaining Approve/Reject payment controls.

## Technical approach
- Preserve the existing Clerk-to-Cloud identity exchange and server-side authorization. Validate request origins against the exact production host, the exact local development host, or an HTTPS subdomain ending in `.lovable.app` before passing the origin to Clerk token verification.
- Add an admin-managed public catalog override for the existing built-in products, optional configured shapes for custom products, and a service-only database order function that locks and deducts tracked stock in the same transaction as order creation.
- Reuse existing product inventory, payment statuses, and admin controls; avoid exposing exact stock counts to storefront customers.
- Add focused tests for optional variant visibility and stock availability, then verify diagnostics and the signed-in order/admin flows.