import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { Form, redirect, useActionData, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { supplierFileTypeLabel } from "../models/catalog-import.server";
import { getOrCreateProfile } from "../models/shop-profile.server";
import { isFileType } from "../models/catalog.types";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const profile = await getOrCreateProfile(session.shop);
  const suppliers = await prisma.supplier.findMany({
    where: { shop: session.shop },
    orderBy: { name: "asc" },
    include: { _count: { select: { products: true } } },
  });
  return {
    onboardingDone: profile.onboardingDone,
    suppliers: suppliers.map((supplier) => ({
      id: supplier.id,
      name: supplier.name,
      fileType: supplierFileTypeLabel(supplier),
      products: supplier._count.products,
      syncMode: supplier.syncMode,
      autoSync: supplier.autoSync,
      feedUrl: supplier.feedUrl,
    })),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  const name = String(form.get("name") || "").trim();
  const fileType = String(form.get("fileType") || "either");
  if (!name) return { error: "Enter a supplier name." };
  if (!isFileType(fileType)) return { error: "Choose a file type." };
  const existing = await prisma.supplier.findUnique({
    where: { shop_name: { shop: session.shop, name } },
  });
  if (existing) return { error: "A supplier with that name already exists." };
  const supplier = await prisma.supplier.create({
    data: { shop: session.shop, name, fileType },
  });
  return redirect(`/app/suppliers/${supplier.id}`);
};

export default function Suppliers() {
  const data = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();

  return (
    <s-page heading="Suppliers">
      {!data.onboardingDone ? (
        <s-banner heading="Finish setup first" tone="info">
          <s-paragraph>
            The setup questions create the product model these suppliers import into.
          </s-paragraph>
          <s-link href="/app/setup">Continue setup</s-link>
        </s-banner>
      ) : null}
      <s-section heading="Your suppliers">
        {data.suppliers.length === 0 ? (
          <s-paragraph>No suppliers yet.</s-paragraph>
        ) : (
          data.suppliers.map((supplier) => (
            <s-paragraph key={supplier.id}>
              <s-link href={`/app/suppliers/${supplier.id}`}>{supplier.name}</s-link>
              {" · "}
              {supplier.fileType}
              {" · "}
              {supplier.products} product{supplier.products === 1 ? "" : "s"}
              {" · "}
              {supplier.syncMode === "price_inventory"
                ? "Prices & stock only"
                : supplier.syncMode === "create_only"
                  ? "Create-only"
                  : "Full sync"}
              {supplier.autoSync && supplier.feedUrl ? " · Auto feed" : ""}
            </s-paragraph>
          ))
        )}
      </s-section>
      <s-section heading="Add a supplier">
        {actionData?.error ? (
          <s-banner heading="Could not add supplier" tone="critical">
            <s-paragraph>{actionData.error}</s-paragraph>
          </s-banner>
        ) : null}
        <Form method="post">
          <s-stack direction="block" gap="base">
            <s-text-field label="Name" name="name" />
            <s-select label="Catalog file" name="fileType" value="either">
              <s-option value="either">Auto-detect (CSV, XML, 832, 846)</s-option>
              <s-option value="csv">CSV</s-option>
              <s-option value="xml">XML</s-option>
              <s-option value="edi832">X12 832</s-option>
              <s-option value="edi846">X12 846</s-option>
            </s-select>
            <s-button type="submit" variant="primary">
              Add supplier
            </s-button>
          </s-stack>
        </Form>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
