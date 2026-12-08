// app/ui/storefront/head.jsx
// Meta tags and JSON-LD of storefront pages, from the `metaTags` and `jsonLd`
// the page functions in `#/core/storefront` return (`buildMeta` in
// `#/core/seo/index.server`).

import { unsafeHTML } from 'remix/component';

import { serializeJsonLd } from '#/core/seo/input/index.js';

/**
 * @typedef {{ title?: string, name?: string, property?: string, content?: string, tagName?: 'link', rel?: string, href?: string, hrefLang?: string }} MetaTag
 */

/**
 * The `title` entry of `metaTags`, if any.
 *
 * @param {MetaTag[] | undefined} metaTags
 * @returns {string | undefined}
 */
export function metaTitle(metaTags) {
  return metaTags?.find((tag) => typeof tag.title === 'string')?.title;
}

/**
 * `<meta>` and `<link>` elements for every entry but the title (`Document`
 * renders that), then one JSON-LD script per item.
 *
 * @param {import('remix/component').Handle<{
 *   metaTags?: MetaTag[],
 *   jsonLd?: unknown,
 * }>} handle
 */
export function StorefrontHead(handle) {
  return () => {
    const { metaTags = [], jsonLd } = handle.props;
    const items =
      jsonLd == null ? [] : Array.isArray(jsonLd) ? jsonLd : [jsonLd];
    return (
      <>
        {metaTags.map((tag, index) => {
          if (tag.tagName === 'link') {
            return (
              <link
                key={`link-${index}`}
                rel={tag.rel}
                href={tag.href}
                hreflang={tag.hrefLang}
              />
            );
          }
          if (tag.name) {
            return (
              <meta
                key={`name-${index}`}
                name={tag.name}
                content={tag.content}
              />
            );
          }
          if (tag.property) {
            return (
              <meta
                key={`property-${index}`}
                property={tag.property}
                content={tag.content}
              />
            );
          }
          return null;
        })}
        {items.map((item, index) => (
          <script
            key={`ld-${index}`}
            type="application/ld+json"
            innerHTML={unsafeHTML(serializeJsonLd(item))}
          />
        ))}
      </>
    );
  };
}
