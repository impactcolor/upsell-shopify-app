import assert from "node:assert/strict";

import jwt from "jsonwebtoken";

process.env.SHOPIFY_API_KEY = "test-api-key";
process.env.SHOPIFY_API_SECRET = "test-api-secret";
process.env.SHOPIFY_APP_URL = "https://example.test";

const { signPostPurchaseChangeset } =
  await import("../app/models/post-purchase-offer.server.js");

const selection = ({
  shop = "quality-test.myshopify.com",
  referenceId = "purchase-reference",
  maxQuantity = 2,
  exactQuantity = false,
  bundleChanges,
  sourceVariantId,
  purchasedLineProperties,
  change = {
    type: "add_variant",
    variantId: 123,
    quantity: 1,
    discount: {
      value: 15,
      valueType: "percentage",
      title: "15% off",
    },
  },
}: {
  shop?: string;
  referenceId?: string;
  maxQuantity?: number;
  exactQuantity?: boolean;
  bundleChanges?: unknown;
  sourceVariantId?: unknown;
  purchasedLineProperties?: unknown;
  change?: unknown;
} = {}) =>
  jwt.sign(
    {
      shop,
      referenceId,
      maxQuantity,
      exactQuantity,
      bundleChanges,
      sourceVariantId,
      purchasedLineProperties,
      change,
    },
    process.env.SHOPIFY_API_SECRET!,
    {
      algorithm: "HS256",
      audience: "post-purchase-selection",
      expiresIn: "15m",
    },
  );

const changeset = signPostPurchaseChangeset({
  shop: "quality-test.myshopify.com",
  referenceId: "purchase-reference",
  selectionToken: selection(),
  quantity: 2,
});
const verified = jwt.verify(changeset, process.env.SHOPIFY_API_SECRET!) as {
  iss: string;
  iat: number;
  sub: string;
  changes: Array<{ type: string; variantId: number; quantity: number }>;
};
assert.equal(verified.iss, "test-api-key");
assert.equal(typeof verified.iat, "number");
assert.equal(verified.sub, "purchase-reference");
assert.deepEqual(verified.changes, [
  {
    type: "add_variant",
    variantId: 123,
    quantity: 2,
    discount: {
      value: 15,
      valueType: "percentage",
      title: "15% off",
    },
  },
]);

const personalizedChangeset = signPostPurchaseChangeset({
  shop: "quality-test.myshopify.com",
  referenceId: "purchase-reference",
  selectionToken: selection({
    sourceVariantId: "gid://shopify/ProductVariant/456",
    purchasedLineProperties: [
      { key: "Custom Text", value: "S" },
      { key: "Custom Text Two", value: "MARTINEZ" },
      { key: "_private", value: "do not copy" },
    ],
  }),
  quantity: 1,
});
const personalizedVerified = jwt.verify(
  personalizedChangeset,
  process.env.SHOPIFY_API_SECRET!,
) as {
  changes: Array<{
    type: string;
    namespace?: string;
    key?: string;
    value?: string;
    valueType?: string;
  }>;
};
assert.equal(personalizedVerified.changes.length, 2);
assert.deepEqual(personalizedVerified.changes[1], {
  type: "set_metafield",
  namespace: "upsell",
  key: "personalization",
  value: JSON.stringify({
    version: 1,
    upsell: true,
    sourceVariantId: "456",
    offerVariantId: "123",
    properties: [
      { key: "Custom Text", value: "S" },
      { key: "Custom Text Two", value: "MARTINEZ" },
    ],
  }),
  valueType: "json_string",
});

const blankPersonalizationChangeset = signPostPurchaseChangeset({
  shop: "quality-test.myshopify.com",
  referenceId: "purchase-reference",
  selectionToken: selection({
    purchasedLineProperties: [{ key: "Custom Text", value: "" }],
  }),
  quantity: 1,
});
const blankPersonalizationVerified = jwt.verify(
  blankPersonalizationChangeset,
  process.env.SHOPIFY_API_SECRET!,
) as { changes: Array<{ type: string }> };
assert.equal(blankPersonalizationVerified.changes.length, 1);

assert.throws(() =>
  signPostPurchaseChangeset({
    shop: "other-shop.myshopify.com",
    referenceId: "purchase-reference",
    selectionToken: selection(),
    quantity: 1,
  }),
);
assert.throws(() =>
  signPostPurchaseChangeset({
    shop: "quality-test.myshopify.com",
    referenceId: "purchase-reference",
    selectionToken: selection({ maxQuantity: 3, exactQuantity: true }),
    quantity: 2,
  }),
);
const exactBundleChanges = [
  {
    type: "add_variant",
    variantId: 123,
    quantity: 3,
    discount: {
      value: 15,
      valueType: "fixed_amount",
      title: "$19.99 each",
    },
  },
];
const bundleChangeset = signPostPurchaseChangeset({
  shop: "quality-test.myshopify.com",
  referenceId: "purchase-reference",
  selectionToken: selection({
    maxQuantity: 3,
    exactQuantity: true,
    bundleChanges: exactBundleChanges,
  }),
  quantity: 3,
});
const verifiedBundle = jwt.verify(
  bundleChangeset,
  process.env.SHOPIFY_API_SECRET!,
) as { changes: Array<{ quantity: number }> };
assert.deepEqual(
  verifiedBundle.changes.map((change) => change.quantity),
  [3],
);
assert.throws(() =>
  signPostPurchaseChangeset({
    shop: "quality-test.myshopify.com",
    referenceId: "other-purchase",
    selectionToken: selection(),
    quantity: 1,
  }),
);
for (const quantity of [0, 3, 1.5]) {
  assert.throws(() =>
    signPostPurchaseChangeset({
      shop: "quality-test.myshopify.com",
      referenceId: "purchase-reference",
      selectionToken: selection(),
      quantity,
    }),
  );
}
assert.throws(() =>
  signPostPurchaseChangeset({
    shop: "quality-test.myshopify.com",
    referenceId: "purchase-reference",
    selectionToken: `${selection()}tampered`,
    quantity: 1,
  }),
);
assert.throws(() =>
  signPostPurchaseChangeset({
    shop: "quality-test.myshopify.com",
    referenceId: "purchase-reference",
    selectionToken: selection({ change: { type: "remove_line" } }),
    quantity: 1,
  }),
);

console.log("Post-purchase security tests passed");
