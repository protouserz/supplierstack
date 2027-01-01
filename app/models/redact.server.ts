import prisma from "../db.server";

export async function redactShopRecords(shop: string) {
  await prisma.$transaction([
    prisma.session.deleteMany({ where: { shop } }),
    prisma.catalogImport.deleteMany({ where: { shop } }),
    prisma.supplier.deleteMany({ where: { shop } }),
    prisma.productModel.deleteMany({ where: { shop } }),
    prisma.shopProfile.deleteMany({ where: { shop } }),
  ]);
}
