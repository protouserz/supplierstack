import { mapTargetOptions } from "../models/category-presets";
import type { FieldMap, ProductModelDefinition } from "../models/catalog.types";

export function FieldMapFields({
  sourceKeys,
  fieldMap,
  model,
}: {
  sourceKeys: string[];
  fieldMap: FieldMap;
  model: ProductModelDefinition;
}) {
  const targets = mapTargetOptions(model);
  if (sourceKeys.length === 0) {
    return (
      <s-paragraph>
        Import a catalog to detect columns. Saved mappings appear here after the first file.
      </s-paragraph>
    );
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
          <s-option value="">Ignore</s-option>
          {targets.map((target) => (
            <s-option key={target.value} value={target.value}>
              {target.label}
            </s-option>
          ))}
        </s-select>
      ))}
    </s-stack>
  );
}
