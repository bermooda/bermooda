# Email Templates

This directory contains the email templates and send helpers for the application.
Templates are `remix/component` components (the root `tsconfig.json` sets the
JSX runtime), rendered to HTML by `renderEmail` in
`#/emails/render.server`.

Transport defaults to the **built-in Nodemailer (SMTP)** provider, configured via
`email.smtp` in `bermooda.config.js`. When `email.smtp` is omitted, Nodemailer
uses its defaults (`localhost:587`, no auth). You can optionally enable **one**
email provider plugin under **Admin → Plugins** (Resend, SendGrid, Amazon SES,
or a custom plugin) to replace Nodemailer as the active transport. Templates
render to HTML via `renderEmail`, then call `#/libs/email`.

## Choosing a provider

1. **Default (Nodemailer):** set `email.fromNoReply` (and optionally `email.smtp`)
   in `bermooda.config.js`. No plugin required.
2. **ESP plugin:** open **Admin → Plugins → Email providers**, enter credentials
   in the plugin settings form (API keys are encrypted at rest), and click
   **Activate** on exactly one transport. Activating another deactivates the
   current one; disabling the plugin falls back to Nodemailer.

## Custom providers via plugins

```js
import { definePlugin, defineProvider } from '#/core/plugins/index.server';

export const pluginManifest = definePlugin({
  providers: {
    postmark: defineProvider('email', {
      name: 'Postmark',
      async send({ from, to, subject, html, text }) {
        return { success: true };
      },
    }),
  },
});
```

## Available Templates

- **Welcome**: Sent to users after they sign up via google
- **Welcome / Verify Email**: Sent to users after they use the default signup
- Shop templates under `shop/` (order confirmation, shipping, refunds, etc.)

## How to Use

Import the individual functions from the `index` file in `emails`:

```js
import { sendWelcomeEmail } from '#/emails/index.server';

async function handleSignUp(userData) {
  await sendWelcomeEmail({
    email: userData.email,
    name: userData.name,
  });
}
```

## How to Create a New Email Template

1. Create a component in `shop/` (or `templates/` for auth mail): a setup
   function that reads `handle.props` and returns a render function. Render
   `EmailLayout` (it takes the `heading`, `subheading` and the fallback
   `linkUrl`) and build the content from `Card`, `Text` and `EmailButton` in
   `components/layout.jsx`.
2. Add a sending function in `#/emails/index.server` that passes
   `template: YourEmail, props: { … }` to `deliver`.
3. Style with inline `style` strings: mail clients ignore stylesheets. Reuse
   the constants in `components/styles.js`; the `className`s only hook the
   dark-mode rules in `components/layout.jsx`.
4. Add a fixture to `render.test.server.js` and record its snapshot with
   `npm run test -- app/emails --test-update-snapshots`. Review the snapshot diff of every template
   change: it is what mail clients receive.
5. Format money with `formatPrice(cents, currency, locale)` from `#/core/currency/format`, passing the email's `locale` and the order's `currency`. Amounts are integer cents (1/100 of the major unit). See [Prices and currency](../../docs/themes.md#prices-and-currency).
