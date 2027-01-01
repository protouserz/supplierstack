import { mapTargetOptions } from "../models/category-presets";
import type { FieldMap, ProductModelDefinition } from "../models/catalog.types";
import { useI18n } from "../i18n/I18nProvider";
import { attrLabel } from "../i18n/labels";
import type { MessageKey } from "../i18n/en";

const TARGET_KEYS: Record<string, MessageKey> = {
  title: "fieldMap.target.title",
  vendor: "fieldMap.target.vendor",
  sku: "fieldMap.target.sku",
  barcode: "fieldMap.target.barcode",
  retail: "fieldMap.target.retail",
  cost: "fieldMap.target.cost",
  map: "fieldMap.target.map",
  inventoryQuantity: "fieldMap.target.inventoryQuantity",
  parentKey: "fieldMap.target.parentKey",
  descriptionHtml: "fieldMap.target.descriptionHtml",
  productType: "fieldMap.target.productType",
  tags: "fieldMap.target.tags",
  imageUrl: "fieldMap.target.imageUrl",
};

export function FieldMapFields({
  sourceKeys,
  fieldMap,
  model,
}: {
  sourceKeys: string[];
  fieldMap: FieldMap;
  model: ProductModelDefinition;
}) {
  const { t, messages } = useI18n();
  const targets = mapTargetOptions(model);
  if (sourceKeys.length === 0) {
    return <s-paragraph>{t("fieldMap.intro")}</s-paragraph>;
  }

  function targetLabel(target: { value: string; label: string }) {
    if (target.value.startsWith("axis:")) {
      const key = target.value.slice(5);
      const axis = model.axes.find((entry) => entry.key === key);
      return t("fieldMap.target.axis", {
        label: attrLabel(messages, key, axis?.label ?? key),
      });
    }
    if (target.value.startsWith("metafield:")) {
      const key = target.value.slice(10);
      const metafield = model.metafields.find((entry) => entry.key === key);
      return attrLabel(messages, key, metafield?.name ?? key);
    }
    const messageKey = TARGET_KEYS[target.value];
    return messageKey ? t(messageKey) : target.label;
  }

  return (
    <s-stack direction="block" gap="base">
      {sourceKeys.map((source) => (
        <s-select
          key={source}
          label={source}
          name={`map.${source}`}
          value={fieldMap[source] || ""}
        >
          <s-option value="">{t("fieldMap.ignore")}</s-option>
          {targets.map((target) => (
            <s-option key={target.value} value={target.value}>
              {targetLabel(target)}
            </s-option>
          ))}
        </s-select>
      ))}
    </s-stack>
  );
}
