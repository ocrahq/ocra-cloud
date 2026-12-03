import ChevronDown from "lucide-react/icons/chevron-down";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/menu";
import {
  type AutoReviewRepoView,
  SHIP_LEVELS,
  type ShipLevel,
  type ShipRepoView,
} from "../../../src/shared/index.js";
import { api } from "../api.js";
import { ActionError, useAction } from "../ui.js";
import { adminsOnly, useShipAdmin } from "./admin.js";
import { LEVEL } from "./levels.js";

/** Saves a change of a repository's Ship settings. */
export const putRepoShip = (id: string, change: Partial<ShipRepoView>) =>
  api<ShipRepoView>(`/auto-review/repos/${encodeURIComponent(id)}/ship`, {
    method: "PUT",
    body: JSON.stringify(change),
  });

/** How far ocra goes on a repository in Ship mode, chosen from a menu that explains each level. */
export function LevelMenu(props: { r: AutoReviewRepoView; onChanged: () => void }) {
  const [level, setLevel] = useState(props.r.ship.level);
  const admin = useShipAdmin();
  const save = useAction((next: ShipLevel) => putRepoShip(props.r.id, { level: next }));
  const change = async (next: ShipLevel) => {
    const before = level;
    setLevel(next);
    const saved = await save.run(next);
    setLevel(saved?.level ?? before);
    if (saved) props.onChanged();
  };
  return (
    <div className="profile-menu">
      <Menu>
        <MenuTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={save.busy}
              disabled={!admin.may(props.r)}
              title={admin.known && !admin.may(props.r) ? adminsOnly(props.r) : undefined}
            />
          }
          aria-label={`Ship level of ${props.r.fullName}: ${LEVEL[level].name}`}
        >
          {LEVEL[level].name}
          <ChevronDown size={14} aria-hidden="true" />
        </MenuTrigger>
        <MenuPopup align="start">
          <MenuRadioGroup value={level} onValueChange={(next) => change(next as ShipLevel)}>
            {SHIP_LEVELS.map((l) => (
              <MenuRadioItem key={l} value={l} className="profile-item" closeOnClick>
                <span className="strong">{LEVEL[l].name}</span>
                <span className="subtle small">{LEVEL[l].says}</span>
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuPopup>
      </Menu>
      {save.error !== null && <ActionError what="change the level" error={save.error} />}
    </div>
  );
}
