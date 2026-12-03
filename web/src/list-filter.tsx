import ListFilter from "lucide-react/icons/list-filter";
import X from "lucide-react/icons/x";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "@/components/ui/menu";

/** One way a list can be narrowed; "" is any value. */
export type FilterDimension = {
  key: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
};

const valueLabel = (d: FilterDimension) =>
  d.options.find((o) => o.value === d.value)?.label ?? d.value;

/**
 * A list's less used filters behind one button, and each one set as a chip
 * that clears it: the toolbar stays one line until something is narrowed.
 */
export function FilterMenu(props: {
  dimensions: FilterDimension[];
  onChange: (key: string, value: string) => void;
}) {
  const { dimensions, onChange } = props;
  const active = dimensions.filter((d) => d.value !== "");
  const radio = (d: FilterDimension) => (
    <MenuRadioGroup value={d.value} onValueChange={(v) => onChange(d.key, String(v))}>
      <MenuRadioItem value="" closeOnClick>
        Any
      </MenuRadioItem>
      {d.options.map((o) => (
        <MenuRadioItem key={o.value} value={o.value} closeOnClick>
          {o.label}
        </MenuRadioItem>
      ))}
    </MenuRadioGroup>
  );
  return (
    <>
      <Menu>
        <MenuTrigger
          render={<Button variant="ghost" size="sm" className="filter-trigger" />}
          aria-label={active.length ? `Filter, ${active.length} set` : "Filter"}
        >
          <ListFilter aria-hidden="true" />
          Filter
          {active.length > 0 && <span className="count">{active.length}</span>}
        </MenuTrigger>
        <MenuPopup align="start">
          {dimensions.length === 1 && dimensions[0] ? (
            <MenuGroup>
              <MenuGroupLabel>{dimensions[0].label}</MenuGroupLabel>
              {radio(dimensions[0])}
            </MenuGroup>
          ) : (
            dimensions.map((d) => (
              <MenuSub key={d.key}>
                <MenuSubTrigger>
                  {d.label}
                  {d.value !== "" && <span className="filter-set">{valueLabel(d)}</span>}
                </MenuSubTrigger>
                <MenuSubPopup>{radio(d)}</MenuSubPopup>
              </MenuSub>
            ))
          )}
          {active.length > 1 && (
            <>
              <MenuSeparator />
              <MenuItem
                onClick={() => {
                  for (const d of active) onChange(d.key, "");
                }}
              >
                Clear filters
              </MenuItem>
            </>
          )}
        </MenuPopup>
      </Menu>
      {active.map((d) => (
        <span key={d.key} className="filter-chip">
          <span className="muted">{d.label}</span>
          <span className="filter-chip-value">{valueLabel(d)}</span>
          <button
            type="button"
            aria-label={`Clear ${d.label.toLowerCase()}`}
            onClick={() => onChange(d.key, "")}
          >
            <X size={12} aria-hidden="true" />
          </button>
        </span>
      ))}
    </>
  );
}
