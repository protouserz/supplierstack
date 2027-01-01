import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { getOrCreateProfile } from "../models/shop-profile.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const profile = await getOrCreateProfile(session.shop);
  const [suppliers, products, latestImport] = await Promise.all([
    prisma.supplier.count({ where: { shop: session.shop } }),
    prisma.supplierProduct.count({ where: { shop: session.shop } }),
    prisma.catalogImport.findFirst({
      where: { shop: session.shop },
      orderBy: { createdAt: "desc" },
      include: { supplier: true },
    }),
  ]);

  return {
    onboardingDone: profile.onboardingDone,
    suppliers,
    products,
    latestImport: latestImport
      ? {
          fileName: latestImport.fileName,
          status: latestImport.status,
          productCount: latestImport.productCount,
          errorCount: latestImport.errorCount,
          supplierName: latestImport.supplier.name,
        }
      : null,
  };
};

export default function Index() {
  const data = useLoaderData<typeof loader>();

  return (
    <s-page heading="SupplierStack">
      {data.onboardingDone ? (
        <s-button slot="primary-action" href="/app/import" variant="primary">
          Import catalog
        </s-button>
      ) : (
        <s-button slot="primary-action" href="/app/setup" variant="primary">
          Set up your catalog
        </s-button>
      )}

      {data.onboardingDone ? null : (
        <s-banner heading="We save each answer" tone="info">
          <s-paragraph>
            Answer one question at a time. After the last step, import a supplier catalog whenever you are ready.
          </s-paragraph>
        </s-banner>
      )}

      <s-section heading="Catalog">
        <s-paragraph>
          {data.suppliers} supplier{data.suppliers === 1 ? "" : "s"} · {data.products}{" "}
          product{data.products === 1 ? "" : "s"} in the app database
        </s-paragraph>
        {data.latestImport ? (
          <s-paragraph>
            Latest file: {data.latestImport.fileName} from {data.latestImport.supplierName}{" "}
            ({data.latestImport.status}, {data.latestImport.productCount} products
            {data.latestImport.errorCount > 0
              ? `, ${data.latestImport.errorCount} notes`
              : ""}
            )
          </s-paragraph>
        ) : (
          <s-paragraph>No catalog has been imported yet.</s-paragraph>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
