import { describe, expect, it } from "vitest";
import { buildProductModel } from "./category-presets";
import { parseEdi846 } from "./edi846";
import { mapRawRow, proposeFieldMap } from "./field-map";

const edi846 = [
  "ISA*00*          *00*          *ZZ*SUPPLIER       *ZZ*STORE          *260928*1800*U*00401*000000001*0*T*>~",
  "GS*IN*SUPPLIER*STORE*20260928*1800*1*X*004010~",
  "ST*846*0001~",
  "BIA*00*IB*0001*20260928~",
  "N1*SU*Acme Pet Supply~",
  "LIN*1*UP*012345678905*VN*PET-CHK-5~",
  "PID*F****Chicken Dog Food~",
  "QTY*33*24~",
  "QTY*17*30~",
  "LIN*2*UP*099999999999*VN*PET-CHK-15~",
  "PID*F****Chicken Dog Food 15lb~",
  "QTY*33*0~",
  "CTT*2~",
  "SE*12*0001~",
  "GE*1*1~",
  "IEA*1*000000001~",
].join("\n");

describe("parseEdi846", () => {
  it("reads inventory quantities and line identifiers", () => {
    const parsed = parseEdi846(edi846);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]?.values).toMatchObject({
      "LIN.UP": "012345678905",
      "LIN.VN": "PET-CHK-5",
      PID: "Chicken Dog Food",
      "QTY.33": "24",
      "QTY.17": "30",
      "N1.supplier": "Acme Pet Supply",
    });
    expect(parsed.rows[1]?.values["QTY.33"]).toBe("0");
  });

  it("maps quantities when inventory import is enabled", () => {
    const parsed = parseEdi846(edi846);
    const model = buildProductModel({
      category: "pet",
      enabledAxes: [],
      customAxis: "",
      identifier: "both",
    });
    const fieldMap = proposeFieldMap(parsed.sourceKeys, model);
    expect(fieldMap["QTY.33"]).toBe("inventoryQuantity");
    expect(fieldMap["LIN.UP"]).toBe("barcode");
    expect(fieldMap["LIN.VN"]).toBe("sku");

    const row = mapRawRow(
      parsed.rows[0],
      fieldMap,
      { priceSource: "retail", markupPercent: null },
      "import",
    );
    // 846 has no price; mapping fails safely instead of creating a $0 product.
    expect(row.error).toMatch(/No price/i);

    const withPrice = mapRawRow(
      { values: { ...parsed.rows[0].values, PRICE: "24.99" } },
      { ...fieldMap, PRICE: "retail" },
      { priceSource: "retail", markupPercent: null },
      "import",
    );
    expect(withPrice.row?.inventoryQuantity).toBe(24);
    expect(withPrice.row?.barcode).toBe("012345678905");
  });

  it("rejects an 832 payload", () => {
    const parsed = parseEdi846("ISA*00*~ST*832*0001~LIN*1*UP*1~");
    expect(parsed.rows).toEqual([]);
    expect(parsed.errors[0]).toMatch(/846/);
  });
});
