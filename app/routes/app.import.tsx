import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { Form, redirect, useActionData, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { createCatalogPreview } from "../models/catalog-import.server";
import { getOrCreateProfile, getProductModel } from "../models/shop-profile.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const profile = await getOrCreateProfile(session.shop);
  const suppliers = await prisma.supplier.findMany({
    where: { shop: session.shop },
    orderBy: { name: "asc" },
  });
  const requested = new URL(request.url).searchParams.get("supplier");
  return {
    onboardingDone: profile.onboardingDone,
    supplierId: suppliers.some((supplier) => supplier.id === requested)
      ? requested
      : suppliers[0]?.id || "",
    suppliers: suppliers.map((supplier) => ({ id: supplier.id, name: supplier.name })),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const profile = await getOrCreateProfile(session.shop);
  const model = await getProductModel(session.shop);
  if (!profile.onboardingDone || !model) {
    return { error: "Finish setup before importing a catalog." };
  }
  const form = await request.formData();
  const supplierId = String(form.get("supplierId") || "");
  const pasted = String(form.get("catalog") || "");
  const file = form.get("file");
  let text = pasted;
  let fileName = "pasted-catalog.txt";
  if (file instanceof File && file.size > 0) {
    text = await file.text();
    fileName = file.name || fileName;
  }
  if (!text.trim()) return { error: "Upload a catalog file or paste its contents." };
  const created = await createCatalogPreview({
    shop: session.shop,
    supplierId,
    fileName,
    text,
    profile,
    model,
  });
  if (created.error || !created.importId) {
    return { error: created.error || "Could not read that catalog." };
  }
  return redirect(`/app/import/${created.importId}`);
};

export default function ImportCatalog() {
  const data = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();

  return (
    <s-page heading="Import catalog">
      {!data.onboardingDone ? (
        <s-banner heading="Finish setup first" tone="info">
          <s-paragraph>
            Setup chooses the product model. Import maps a supplier file onto that model.
          </s-paragraph>
          <s-link href="/app/setup">Continue setup</s-link>
        </s-banner>
      ) : null}
      <s-section heading="Supplier file">
        <s-paragraph>
          Upload CSV, XML, X12 832 price catalogs, or X12 846 inventory advice. You will confirm
          the field map, see a change preview, and review safety checks before products are saved.
        </s-paragraph>
        <s-paragraph>
          Files up to 15 MB / 25,000 rows are supported. Any file name works. Supplier images,
          descriptions, tags, and multiple image URLs are detected automatically.
        </s-paragraph>
        {actionData?.error ? (
          <s-banner heading="Could not read the catalog" tone="critical">
            <s-paragraph>{actionData.error}</s-paragraph>
          </s-banner>
        ) : null}
        {data.suppliers.length === 0 ? (
          <s-paragraph>
            <s-link href="/app/suppliers">Add a supplier</s-link> before importing.
          </s-paragraph>
        ) : (
          <Form method="post" encType="multipart/form-data">
            <s-stack direction="block" gap="base">
              <s-select label="Supplier" name="supplierId" value={data.supplierId || ""}>
                {data.suppliers.map((supplier) => (
                  <s-option key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </s-option>
                ))}
              </s-select>
              <label htmlFor="catalog-file">
                Catalog file
                <input
                  id="catalog-file"
                  type="file"
                  name="file"
                  accept=".csv,.tsv,.txt,.xml,.edi,.x12,.832,.846"
                />
              </label>
              <label htmlFor="catalog-paste">
                Or paste the file
                <textarea id="catalog-paste" name="catalog" rows={8} />
              </label>
              <s-button type="submit" variant="primary">
                Preview map
              </s-button>
            </s-stack>
          </Form>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
