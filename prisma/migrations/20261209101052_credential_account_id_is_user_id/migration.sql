-- better-auth >= 1.7 signs in with email and password only when the credential
-- account's accountId is the user's id. bermooda's first-admin onboarding and
-- the seed stored the email there, which locks those users out after the
-- upgrade. Point every credential account at its owner's id. A row is skipped
-- when another credential row already uses that id (unique on providerId +
-- accountId).

-- Admin and staff users
UPDATE "Account"
SET "accountId" = "userId"
WHERE "providerId" = 'credential'
  AND "accountId" <> "userId"
  AND NOT EXISTS (
    SELECT 1 FROM "Account" AS "other"
    WHERE "other"."providerId" = 'credential'
      AND "other"."accountId" = "Account"."userId"
  );

-- Customers
UPDATE "CustomerAccount"
SET "accountId" = "customerId"
WHERE "providerId" = 'credential'
  AND "accountId" <> "customerId"
  AND NOT EXISTS (
    SELECT 1 FROM "CustomerAccount" AS "other"
    WHERE "other"."providerId" = 'credential'
      AND "other"."accountId" = "CustomerAccount"."customerId"
  );
