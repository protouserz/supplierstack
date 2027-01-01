import { describe, expect, it } from "vitest";
import { parseEdi888 } from "./edi888";

const edi888 = [
  "ISA*00*          *00*          *ZZ*SUPPLIER       *ZZ*STORE          *261231*1200*U*00401*000000009*0*T*>~",
  "GS*IN*SUPPLIER*STORE*20261231*1200*1*X*004010~",
  "ST*888*0001~",
  "G08*1*1~",
  "N1*SU*Acme Supply~",
  "LIN*1*UP*012345678905*VN*ITEM-100~",
  "PID*F****Maintenance Item~",
  "CTP**RES*19.99~",
  "QTY*33*42~",
  "REF*PG*GROUP-1~",
  "SE*11*0001~",
  "GE*1*1~",
  "IEA*1*000000009~",
].join("");

describe("parseEdi888", () => {
  it("reads X12 888 item maintenance line items and quantities", () => {
    const parsed = parseEdi888(edi888);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]?.values).toMatchObject({
      "LIN.UP": "012345678905",
      "LIN.VN": "ITEM-100",
      "N1.supplier": "Acme Supply",
      PID: "Maintenance Item",
      "CTP.RES": "19.99",
      "QTY.33": "42",
      "REF.PG": "GROUP-1",
    });
  });

  it("rejects an 832 payload", () => {
    const parsed = parseEdi888(
      "ISA*00*~ST*832*0001~LIN*1*UP*1~SE*2*0001~",
    );
    expect(parsed.rows).toEqual([]);
    expect(parsed.errors[0]).toMatch(/888/);
  });
});
