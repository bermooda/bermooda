# Customer data: export and erasure

What the shop does when a customer asks for a copy of their data or asks you to delete it. Both are on the customer's page in the admin (**Customers → a customer → GDPR & privacy**) and in the admin API ([api.md](api.md#customers)).

This page describes what the software does. It is not legal advice: which data you must hand over, delete or keep, and for how long, depends on where you sell. Check that the request comes from the customer before you act on it.

## Export

A JSON file with the customer's profile and consent, addresses, orders (lines, refunds, discounts, shipments), returns, carts, checkouts, reviews, wishlists, stock alerts, store credit, loyalty points, referral code, gift cards, subscriptions, customer groups, companies, quotes, marketing emails, sign-in methods and sessions.

- **Guest records.** Orders, checkouts and stock alerts made without signing in are matched by email, and only when the customer has verified that email (`includesGuestRecords` in the file says so). Anyone can open an account with someone else's address, and the export must not hand them that person's orders.
- **Left out because they give access:** passwords, cart and session tokens, two-factor secrets and the full code of a gift card (the last four characters are there).
- **Your own notes are in it:** order notes, and the reasons you gave for refunds and store credit. Read the file before you send it.

## Before you erase

Erasing cannot be undone, and the address and email of open orders go too.

1. Ship or cancel open orders, and finish returns and refunds.
2. End running subscriptions. Erasing does not end them, here or at the payment provider.
3. Settle store credit and loyalty points. The balances stay on the books, but nobody can sign in to spend them.

## What erasing does

It covers the customer's own records and guest records with the same email, whether or not the email is verified.

| Data                                                                                | What happens                                                                                                                                                    |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Profile                                                                             | Emptied; the email becomes `erased-<customer id>@anonymized.invalid`                                                                                            |
| Password, linked accounts, two-factor, sessions, pending password resets            | Deleted: the customer is signed out and cannot sign in again                                                                                                    |
| Addresses, wishlists, reviews, stock alerts, customer group and company memberships | Deleted                                                                                                                                                         |
| Orders                                                                              | Kept for your accounts. Email, addresses (except the country) and order notes are removed; amounts, products, VAT ID and payment reference stay                 |
| Refunds, returns, store credit                                                      | Kept, without the reason text                                                                                                                                   |
| Loyalty points, referrals, subscriptions                                            | Kept; they point to the anonymised customer                                                                                                                     |
| Shipments                                                                           | Kept with the tracking number, which you need for claims with the carrier                                                                                       |
| Quotes and companies                                                                | Kept, as they belong to the company; quote notes are removed                                                                                                    |
| Carts, checkouts, gift cards                                                        | Detached from the customer; email, addresses and VAT ID of checkouts are removed. A gift card can still be spent with its code                                  |
| Marketing and abandoned cart emails sent                                            | Kept for the figures, without the email                                                                                                                         |
| Audit log, webhook deliveries                                                       | Kept; names, emails, phone numbers and similar fields of entries about the customer are replaced by `[erased]`. A delivery that is sent again has the same gaps |
| Stored payment provider events                                                      | Kept without their content                                                                                                                                      |
| Stored CSV exports (**Reports**)                                                    | The customer's row is removed from customer exports, their email from order exports                                                                             |

A customer who comes back signs up as a new customer. A CSV import skips erased customers, so an old export does not bring the data back.

## What you have to do elsewhere

Erasing changes the shop's database only. Look after the rest yourself:

- the payment provider, the email service, carriers, and whatever receives your webhooks
- CSV and JSON files you downloaded, and database backups
- server logs, and the job queue's file (`QUEUE_DATABASE_PATH`), which holds recently sent emails and events
- data that plugins store (`PluginData` and their own services): ask the plugin's author
- text you wrote elsewhere, such as a CMS page that names the customer

## For developers

`app/core/gdpr/export.server.js` and `erase.server.js` do the work. A new table or column that points to a customer or holds personal data needs a decision: the first test in `app/core/gdpr/erase.test.server.js` fails until it has one, and another fills every such table and checks that nothing is left after the erasure.
